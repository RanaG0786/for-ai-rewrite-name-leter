// Turns untrusted JSON into a Circuit, or explains exactly what is wrong. Nothing is filled in by guess.
import { EVIDENCE, GOAL_KINDS, PART_TYPES, isGround, isSemiconductor, natural, pinsOf } from "./model.ts";
import type { Circuit, Evidence, Finding, Goal, Net, Part, PartType } from "./model.ts";
import { parseValue } from "./units.ts";

type Obj = Record<string, unknown>;
export interface Result { circuit?: Circuit; findings: Finding[] }

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
// Any printable text on one line. Every output escapes it, and SPICE uses numbered nodes.
const NAME = /^[^\s\u0000-\u001f\u007f\u2028\u2029][^\u0000-\u001f\u007f\u2028\u2029]*$/;
const BOARD_ID = /^[^\s/\u0000-\u001f\u007f\u2028\u2029][^/\u0000-\u001f\u007f\u2028\u2029]*$/; // "/" joins board/net
const REF = /^[A-Za-z][A-Za-z0-9_]*$/;

export function validate(input: unknown): Result {
  const findings: Finding[] = [];
  const err = (code: string, where: string, message: string, fix: string) =>
    findings.push({ code, severity: "error", where, message, fix });

  const object = (v: unknown, where: string, known: string[]): Obj => {
    if (!isObj(v)) { err("SCHEMA", where, "must be an object { }", "write it as { ... }"); return {}; }
    for (const key of Object.keys(v))
      if (!known.includes(key))
        err("UNKNOWN_FIELD", `${where}.${key}`, `unknown field "${key}"`, `remove it; allowed: ${known.join(", ")}`);
    return v;
  };
  const list = (v: unknown, where: string, optional = false): unknown[] => {
    if (v === undefined && optional) return [];
    if (Array.isArray(v)) return v;
    err("SCHEMA", where, "must be a list [ ]", `add "${where}": [ ... ]`);
    return [];
  };
  const text = (v: unknown, where: string, pattern = NAME): string => {
    if (typeof v === "string" && pattern.test(v) && v.length <= 200) return v;
    err("SCHEMA", where, v === undefined ? "is missing" : `"${String(v)}" is not allowed here`,
      "write one line of up to 200 characters");
    return "";
  };
  const evidence = (v: unknown, where: string): Evidence => {
    if (EVIDENCE.includes(v as Evidence)) return v as Evidence;
    err("SCHEMA", where, "evidence is missing or unknown", `use one of ${EVIDENCE.join(", ")}`);
    return "UNCONFIRMED";
  };

  const root = object(input, "circuit", ["meta", "boards", "parts", "nets", "no_connect", "goals", "questions"]);
  const meta = object(root.meta, "meta", ["title", "rev"]);

  const boards = list(root.boards, "boards").map((raw, i) => {
    const b = object(raw, `boards[${i}]`, ["id", "sheets"]);
    const sheets = list(b.sheets, `boards[${i}].sheets`).map((s, j) => text(s, `boards[${i}].sheets[${j}]`));
    return { id: text(b.id, `boards[${i}].id`, BOARD_ID), sheets };
  });
  const board = (v: unknown, where: string): string => {
    const id = text(v, where);
    if (id && !boards.some((b) => b.id === id))
      err("NO_BOARD", where, `board "${id}" does not exist`, "add it to boards or correct the name");
    return id;
  };

  const refused = new Set<string>(); // connectors whose mate has been reported already
  const badMate = (ref: string, mate: unknown) =>
    err("BAD_MATE", `${ref}.mate`, `mate must be the ref of another connector, such as J2, not "${String(mate).slice(0, 80)}"`,
      'remove it if nothing plugs in; a description goes in "purpose"');

  const parts: Part[] = [];
  const seenRefs = new Map<string, string>();
  list(root.parts, "parts").forEach((raw, i) => {
    const at = `parts[${i}]`;
    const p = object(raw, at,
      ["ref", "board", "sheet", "type", "value", "ac_V", "pin_count", "mate", "pin_table", "model", "zener_V", "position", "state", "rating", "block", "purpose", "evidence"]);
    const ref = text(p.ref, `${at}.ref`, REF);
    const type = p.type as PartType;
    if (!Object.hasOwn(PART_TYPES, String(p.type))) {
      err("UNKNOWN_TYPE", `${at}.type`, `unknown part type "${String(p.type)}" (${ref})`,
        `use one of ${Object.keys(PART_TYPES).join(", ")}; other types come in a later milestone`);
      return;
    }
    const other = seenRefs.get(ref.toUpperCase());
    if (other) err("DUPLICATE_REF", `${at}.ref`, `"${ref}" is already used by ${other}`, "give each part its own ref");
    seenRefs.set(ref.toUpperCase(), at);

    const part: Part = {
      ref, type, value: null, rating: {}, evidence: evidence(p.evidence, `${at}.evidence`),
      board: board(p.board, `${at}.board`), sheet: text(p.sheet, `${at}.sheet`),
    };
    const home = boards.find((b) => b.id === part.board);
    if (home && part.sheet && !home.sheets.includes(part.sheet))
      err("NO_SHEET", `${at}.sheet`, `board "${home.id}" has no sheet "${part.sheet}"`, "add the sheet to the board");

    const base = PART_TYPES[type].base;
    const semi = isSemiconductor(type);
    for (const [k, only] of [["model", semi], ["zener_V", type === "zener"], ["position", type === "potentiometer"], ["state", type === "switch"]] as const)
      if (p[k] !== undefined && !only) err("SCHEMA", `${at}.${k}`, `a ${type} has no ${k}`, "remove it");
    if (p.pin_table !== undefined && type !== "ic") err("SCHEMA", `${at}.pin_table`, "only an ic has a pin_table", "remove it");
    if (type === "ic") {
      for (const k of ["pin_count", "mate"])
        if (p[k] !== undefined) err("SCHEMA", `${at}.${k}`, `only connectors have ${k}`, "remove it");
      if (p.value === undefined)
        err("MISSING_VALUE", `${at}.value`, `${ref} has no value`, 'write the part number, for example "NE555", or "UNKNOWN"');
      else part.device = text(p.value, `${at}.value`);
      const table = isObj(p.pin_table) ? Object.entries(p.pin_table) : [];
      if (table.length < 2 || table.length > 200 || !table.every(([n, name]) => /^[1-9]\d{0,2}$/.test(n) && typeof name === "string" && NAME.test(name) && name.length <= 20))
        err("SCHEMA", `${at}.pin_table`, `${ref} needs a pin_table of 2 to 200 pins, number: name`, 'write for example {"1": "GND", "2": "TRIG"}, copied from the datasheet');
      else part.pinTable = Object.fromEntries(table) as Record<string, string>;
    } else if (semi) {
      for (const k of ["pin_count", "mate"])
        if (p[k] !== undefined) err("SCHEMA", `${at}.${k}`, `only connectors have ${k}`, "remove it");
      if (p.value === undefined)
        err("MISSING_VALUE", `${at}.value`, `${ref} has no value`, 'write the part number, for example "1N4148", or "UNKNOWN"');
      else part.device = text(p.value, `${at}.value`);
      if (p.model !== undefined) {
        if (p.model === "generic") part.generic = true;
        else err("SCHEMA", `${at}.model`, 'the only model so far is "generic"', 'write "generic" or remove it');
      }
      if (p.zener_V !== undefined) {
        const v = parseValue(p.zener_V, "V");
        if (v.ok && v.value > 0) part.zenerV = v.value;
        else err("BAD_VALUE", `${at}.zener_V`, `${ref}: zener_V is a voltage above zero`, 'write for example "5.1 V"');
      }
    } else if (type === "switch") {
      for (const k of ["pin_count", "mate", "value"])
        if (p[k] !== undefined) err("SCHEMA", `${at}.${k}`, `a switch has no ${k}`, "remove it");
      if (p.state === "open" || p.state === "closed") part.state = p.state;
      else err("SCHEMA", `${at}.state`, `${ref}: say if the switch is open or closed`, 'write "state": "open" or "closed"');
    } else if (base === null) {
      if (p.value !== undefined) err("SCHEMA", `${at}.value`, "a connector has no value", "remove it");
      if (Number.isInteger(p.pin_count) && (p.pin_count as number) >= 1 && (p.pin_count as number) <= 200)
        part.pinCount = p.pin_count as number;
      else err("SCHEMA", `${at}.pin_count`, "connector needs pin_count 1 to 200", "add pin_count");
      if (typeof p.mate === "string" && REF.test(p.mate) && p.mate.length <= 200) part.mate = p.mate;
      else if (p.mate !== undefined) { badMate(ref, p.mate); refused.add(ref); }
    } else {
      for (const k of ["pin_count", "mate"])
        if (p[k] !== undefined) err("SCHEMA", `${at}.${k}`, `only connectors have ${k}`, "remove it");
      if (p.value === undefined)
        err("MISSING_VALUE", `${at}.value`, `${ref} has no value`, 'add the value, or "UNKNOWN" if nobody knows it');
      else if (p.value !== "UNKNOWN") {
        const v = parseValue(p.value, base);
        if (!v.ok) err("BAD_VALUE", `${at}.value`, `${ref}: ${v.why}`, "write for example 4k7, 100n, 9 V");
        else if (v.value <= 0 && base !== "V" && base !== "A")
          err("BAD_VALUE", `${at}.value`, `${ref}: value must be above zero`, "correct the value");
        else part.value = v.value;
      }
    }
    if (type === "potentiometer") {
      if (typeof p.position === "number" && p.position >= 0 && p.position <= 1) part.position = p.position;
      else err("SCHEMA", `${at}.position`, `${ref}: position is a number from 0 to 1`, 'write where the knob is, for example "position": 0.5');
    }
    if (p.ac_V !== undefined) {
      if (type === "vsource" && typeof p.ac_V === "number" && p.ac_V > 0) part.acV = p.ac_V;
      else err("SCHEMA", `${at}.ac_V`, "ac_V is a number above zero, on a vsource only", "correct or remove it");
    }
    if (p.rating !== undefined) {
      const r = object(p.rating, `${at}.rating`, ["power_W", "voltage_V", "current_A"]);
      for (const [k, v] of Object.entries(r)) {
        if (typeof v === "number" && v > 0) part.rating[k] = v;
        else err("SCHEMA", `${at}.rating.${k}`, "a rating is a number above zero", "correct it");
      }
    }
    if (p.block !== undefined) part.block = text(p.block, `${at}.block`);
    if (p.purpose !== undefined) part.purpose = text(p.purpose, `${at}.purpose`);
    parts.push(part);
  });

  const byRef = new Map(parts.map((p) => [p.ref, p]));
  const used = new Map<string, string>();
  const netNames = new Set<string>();
  const claim = (pin: unknown, where: string, boardId: string | null, owner: string): string => {
    const [ref = "", name = "", extra] = typeof pin === "string" ? pin.split(".") : [];
    const part = byRef.get(ref);
    if (!part || extra !== undefined || !pinsOf(part).includes(name)) {
      err("NO_PIN", where, `pin "${String(pin)}" does not exist`,
        part ? `${ref} has pins ${pinsOf(part).join(", ")}` : "write it as REF.PIN, for example R1.2");
      return "";
    }
    if (boardId && part.board !== boardId)
      err("WRONG_BOARD", where, `${ref} is on board "${part.board}", not "${boardId}"`, "join boards with connectors");
    const key = `${ref}.${name}`;
    const first = used.get(key);
    if (first) err("PIN_TWICE", where, `pin ${key} is already in ${first}`, "keep it in one place only");
    used.set(key, owner);
    return key;
  };

  const nets: Net[] = list(root.nets, "nets").map((raw, i) => {
    const at = `nets[${i}]`;
    const n = object(raw, at, ["name", "board", "pins", "evidence"]);
    const name = text(n.name, `${at}.name`);
    const boardId = board(n.board, `${at}.board`);
    const key = `${boardId}/${name.toUpperCase()}`;
    if (netNames.has(key))
      err("DUPLICATE_NET", `${at}.name`, `net "${name}" appears twice (capitals do not count)`, "merge or rename");
    netNames.add(key);
    const pins = list(n.pins, `${at}.pins`).map((p, j) => claim(p, `${at}.pins[${j}]`, boardId, `net ${name}`));
    if (pins.length === 0) err("EMPTY_NET", `${at}.pins`, `net "${name}" has no pins`, "add pins or remove the net");
    return { name, board: boardId, pins: pins.filter(Boolean).sort(natural), evidence: evidence(n.evidence, `${at}.evidence`) };
  });
  for (const b of boards) {
    const names = nets.filter((n) => n.board === b.id && isGround(n.name)).map((n) => n.name);
    if (names.length > 1)
      err("TWO_GROUNDS", "nets", `board "${b.id}" has two ground nets (${names.join(" and ")})`, "use one net called GND");
  }
  const noConnect = list(root.no_connect, "no_connect", true)
    .map((p, i) => claim(p, `no_connect[${i}]`, null, "no_connect")).filter(Boolean).sort(natural);

  for (const part of parts)
    for (const pin of pinsOf(part))
      if (!used.has(`${part.ref}.${pin}`))
        err("PIN_UNUSED", `${part.ref}.${pin}`, `pin ${part.ref}.${pin} is not connected to anything`,
          "put it in a net, or in no_connect if that is on purpose");

  for (const part of parts) {
    if (part.mate === undefined) continue;
    const other = byRef.get(part.mate);
    if (other?.type !== "connector" || other === part) badMate(part.ref, part.mate);
    else if (!refused.has(other.ref) && (other.mate !== part.ref || other.pinCount !== part.pinCount))
      err("BAD_MATE", `${part.ref}.mate`, `${part.ref} and ${part.mate} do not mate`,
        "both must be connectors with the same pin_count that name each other");
  }

  const goals: Goal[] = list(root.goals, "goals", true).map((raw, i) => {
    const at = `goals[${i}]`;
    const g = object(raw, at, ["net", "board", ...GOAL_KINDS, "tol_pct"]);
    const given = GOAL_KINDS.filter((k) => g[k] !== undefined);
    const kind = given[0] ?? "dc_V";
    if (given.length !== 1)
      err("SCHEMA", at, `a goal needs exactly one of ${GOAL_KINDS.join(", ")}`, "keep one; for two numbers write two goals");
    const target = g[kind];
    if (typeof target !== "number") err("SCHEMA", `${at}.${kind}`, "must be a number", "write a number");
    if (typeof g.tol_pct !== "number" || g.tol_pct <= 0)
      err("SCHEMA", `${at}.tol_pct`, "tolerance is missing", "add tol_pct, for example 1");
    const name = text(g.net, `${at}.net`);
    const found = nets.filter((n) => n.name === name && (g.board === undefined || n.board === g.board));
    if (found.length !== 1)
      err("NO_NET", `${at}.net`, found.length ? `net "${name}" is on several boards` : `no net "${name}"`,
        found.length ? "add board to the goal" : "use a net name from nets");
    return { net: name, board: found[0]?.board ?? "", kind, target: Number(target), tolPct: Number(g.tol_pct) };
  });

  const questions = list(root.questions, "questions", true).map((q, i) => {
    if (typeof q === "string") return q;
    err("SCHEMA", `questions[${i}]`, "a question is text", "write it as text");
    return "";
  });

  const title = text(meta.title, "meta.title");
  const rev = text(meta.rev, "meta.rev");
  if (parts.length === 0) err("NO_PARTS", "parts", "the circuit has no parts", "add parts");
  for (const part of parts)
    if (part.value === null && part.type !== "connector" && part.type !== "ic" && part.type !== "switch" && !isSemiconductor(part.type) && !findings.some((f) => f.message.startsWith(`${part.ref} has no value`) || f.message.startsWith(`${part.ref}:`)))
      findings.push({ code: "UNKNOWN_VALUE", severity: "warning", where: part.ref,
        message: `value of ${part.ref} is UNKNOWN`, fix: "enter the value to simulate" });

  if (findings.some((f) => f.severity === "error")) return { findings };
  // Fixed order, so the same circuit always gives the same bytes, however the input was ordered.
  return {
    findings,
    circuit: {
      meta: { title, rev },
      boards, // the author's order is the order of the pages
      parts: [...parts].sort((a, b) => natural(a.ref, b.ref)),
      nets: [...nets].sort((a, b) => natural(a.board, b.board) || natural(a.name, b.name)),
      noConnect, questions,
      goals: [...goals].sort((a, b) => natural(a.net, b.net) || natural(a.kind, b.kind)),
    },
  };
}
