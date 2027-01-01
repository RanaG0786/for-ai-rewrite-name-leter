import { pinoutEntries } from './model.js';
import { LIBRARY_SCALE, libraryBounds, libraryPoint, variantForPart } from './tscircuit.js';

export const GEOMETRY_EPSILON = 1e-6;

export function mirrorScale(mirror = false) {
  if (mirror === undefined || mirror === null || mirror === false) return { x: 1, y: 1 };
  if (mirror === true || mirror === 'x' || mirror === 'horizontal') return { x: -1, y: 1 };
  if (mirror === 'y' || mirror === 'vertical') return { x: 1, y: -1 };
  if (mirror === 'both') return { x: -1, y: -1 };
  return null;
}

export function mirrorPoint(point, mirror = false) {
  const scale = mirrorScale(mirror);
  return scale ? { x: point.x * scale.x, y: point.y * scale.y } : { x: NaN, y: NaN };
}

export function rotatePoint(point, rotation = 0) {
  const numeric = Number(rotation);
  if (!Number.isFinite(numeric)) return { x: NaN, y: NaN };
  const angle = ((numeric % 360) + 360) % 360;
  if (angle === 90) return { x: -point.y, y: point.x };
  if (angle === 180) return { x: -point.x, y: -point.y };
  if (angle === 270) return { x: point.y, y: -point.x };
  if (angle === 0) return { x: point.x, y: point.y };
  const radians = angle * Math.PI / 180;
  const cosine = Math.cos(radians), sine = Math.sin(radians);
  return { x: point.x * cosine - point.y * sine, y: point.x * sine + point.y * cosine };
}

// Shared geometry for user-defined IC and connector boxes. The pin names come
// from the supplied pin table; their positions are generated, not guessed.
export function boxGeometry(part) {
  const entries = pinoutEntries(part) || [];
  const leftCount = Math.ceil(entries.length / 2);
  const rightCount = Math.floor(entries.length / 2);
  const rows = Math.max(1, leftCount, rightCount);
  const width = 120;
  const height = Math.max(80, rows * 28 + 20);
  const pins = {}, edges = {};
  const place = (sideEntries, side) => {
    const externalX = side === 'left' ? -width / 2 - 20 : width / 2 + 20;
    const edgeX = side === 'left' ? -width / 2 : width / 2;
    sideEntries.forEach((entry, index) => {
      const y = (index - (sideEntries.length - 1) / 2) * 28;
      pins[entry.name] = { x: externalX, y };
      edges[entry.name] = { x: edgeX, y };
    });
  };
  place(entries.slice(0, leftCount), 'left');
  place(entries.slice(leftCount), 'right');
  return { width, height, entries, pins, edges };
}

// Conservative local bounds for the artwork body, excluding external pin
// leads. A rectangular bound is intentional: it is safer to reject a questionable
// route than to let a wire cross an uncertain symbol.
const BODY_BOUNDS = {
  resistor: [-35, 35, -12, 12],
  capacitor: [-10, 10, -23, 23],
  capacitor_polar: [-10, 10, -23, 23],
  inductor: [-35, 37, -9, 9],
  diode: [-15, 22, -22, 22],
  led: [-32, 32, -45, 45],
  zener: [-22, 22, -29, 29],
  battery: [-12, 12, -26, 26],
  dc_source: [-28, 28, -28, 28],
  ac_source: [-28, 28, -28, 28],
  current_source: [-28, 28, -28, 28],
  microphone: [-28, 52, -28, 28],
  switch: [-29, 29, -22, 22],
  fuse: [-35, 35, -15, 15],
  speaker: [-28, 28, -28, 28],
  potentiometer: [-35, 35, -20, 12],
  npn: [-12, 45, -45, 45],
  pnp: [-12, 45, -45, 45],
  nmos: [-12, 45, -45, 45],
  pmos: [-12, 45, -45, 45],
  jfet: [-20, 45, -45, 45],
  opamp: [-55, 60, -45, 45],
  bridge: [-45, 45, -45, 45],
  transformer: [-35, 35, -48, 48],
  transformer_ct: [-35, 35, -48, 48],
  relay: [-55, 55, -35, 35],
  testpoint: [-12, 12, -12, 12],
  port: [-12, 12, -12, 12],
};

export function isTerminalPart(part) {
  return part?.type === 'testpoint' || part?.type === 'port';
}

// Ground and supply ports are schematic markers, not enclosed symbol bodies.
// Ordinary testpoints and ports still have a visible circle that wires must
// not cross, even though they have only one electrical pin.
export function isSchematicMarker(part) {
  return part?.type === 'port' && !variantForPart(part) && ['ground', 'supply'].includes(part.properties?.symbol);
}

function libraryBodyBounds(variant) {
  const ports = (variant.ports || []).map((port) => libraryPoint(port, variant.center));
  const atPort = (point) => {
    const mapped = libraryPoint(point, variant.center);
    return ports.some((port) => Math.hypot(mapped.x - port.x, mapped.y - port.y) <= 1);
  };
  const points = [];
  for (const primitive of variant.primitives || []) {
    if (primitive.type === 'path') {
      const pathPoints = Array.isArray(primitive.points) ? primitive.points : [];
      // Simple two-point paths ending at a port are external leads, not body.
      if (pathPoints.length === 2 && pathPoints.some(atPort)) continue;
      points.push(...pathPoints.map((point) => libraryPoint(point, variant.center)));
    }
    if (primitive.type === 'circle') {
      const center = libraryPoint(primitive, variant.center), radius = primitive.radius * LIBRARY_SCALE;
      points.push({ x: center.x - radius, y: center.y - radius }, { x: center.x + radius, y: center.y + radius });
    }
  }
  if (!points.length) return null;
  return {
    minX: Math.min(...points.map((point) => point.x)), maxX: Math.max(...points.map((point) => point.x)),
    minY: Math.min(...points.map((point) => point.y)), maxY: Math.max(...points.map((point) => point.y)),
  };
}

export function localPartBody(part) {
  if (!part || isSchematicMarker(part)) return null;
  const variant = variantForPart(part);
  if (variant) {
    const bounds = libraryBodyBounds(variant) || libraryBounds(variant);
    return { minX: bounds.minX, maxX: bounds.maxX, minY: bounds.minY, maxY: bounds.maxY };
  }
  if (['ic', 'ic_unit', 'connector', 'library_symbol'].includes(part.type)) {
    const { width, height } = boxGeometry(part);
    return { minX: -width / 2, maxX: width / 2, minY: -height / 2, maxY: height / 2 };
  }
  const bounds = BODY_BOUNDS[part.type];
  if (!bounds) return null;
  const [minX, maxX, minY, maxY] = bounds;
  return { minX, maxX, minY, maxY };
}

export function placementBody(part, item) {
  const local = localPartBody(part);
  if (!local) return null;
  const scale = mirrorScale(item?.mirror);
  const rotation = Number(item?.rotation ?? 0);
  if (!scale || !Number.isFinite(rotation) || !Number.isFinite(item?.x) || !Number.isFinite(item?.y)) return null;
  const corners = [
    { x: local.minX, y: local.minY }, { x: local.maxX, y: local.minY },
    { x: local.maxX, y: local.maxY }, { x: local.minX, y: local.maxY },
  ].map((point) => {
    const rotated = rotatePoint(mirrorPoint(point, item.mirror), rotation);
    return { x: rotated.x + item.x, y: rotated.y + item.y };
  });
  if (corners.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return null;
  return {
    minX: Math.min(...corners.map((point) => point.x)), maxX: Math.max(...corners.map((point) => point.x)),
    minY: Math.min(...corners.map((point) => point.y)), maxY: Math.max(...corners.map((point) => point.y)),
  };
}

export function pointInBody(point, body) {
  return Boolean(point && body && Number.isFinite(point.x) && Number.isFinite(point.y)
    && point.x > body.minX + GEOMETRY_EPSILON && point.x < body.maxX - GEOMETRY_EPSILON
    && point.y > body.minY + GEOMETRY_EPSILON && point.y < body.maxY - GEOMETRY_EPSILON);
}

function clipSegment(a, b, body) {
  let enter = 0, exit = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const [origin, delta, min, max] of [
    [a.x, dx, body.minX, body.maxX], [a.y, dy, body.minY, body.maxY],
  ]) {
    if (Math.abs(delta) <= GEOMETRY_EPSILON) {
      if (origin < min - GEOMETRY_EPSILON || origin > max + GEOMETRY_EPSILON) return null;
      continue;
    }
    let near = (min - origin) / delta, far = (max - origin) / delta;
    if (near > far) [near, far] = [far, near];
    enter = Math.max(enter, near); exit = Math.min(exit, far);
    if (enter > exit + GEOMETRY_EPSILON) return null;
  }
  enter = Math.max(0, enter); exit = Math.min(1, exit);
  return exit >= enter - GEOMETRY_EPSILON ? { enter, exit } : null;
}

// True only when the segment enters the interior. Touching a boundary is not
// itself a crossing; this keeps pin landings and boundary routes usable.
export function segmentHitsBody(a, b, body) {
  if (!a || !b || !body || !Number.isFinite(a.x) || !Number.isFinite(a.y)
    || !Number.isFinite(b.x) || !Number.isFinite(b.y)) return false;
  const clipped = clipSegment(a, b, body);
  if (!clipped) return false;
  const middle = (clipped.enter + clipped.exit) / 2;
  return pointInBody({ x: a.x + (b.x - a.x) * middle, y: a.y + (b.y - a.y) * middle }, body);
}
