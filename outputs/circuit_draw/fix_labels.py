#!/usr/bin/env python3
"""Post-routing label placer: moves colliding labels until qa_collisions = 0.

Implements ARCHITECTURE.md §5: labels are placed AFTER routing (the rendered
SVG's wires + symbol bboxes are the fixed obstacle field), candidate offsets
are searched outward from the current position, the nearest clearing offset
wins, and anything that cannot be cleared is reported by name (never silent).

Outputs/updates label_overrides.json consumed by build_projects.js:
  { "<project>": { "devices": { "<id>": {"x":..,"y":..} },      # absolute labelOff
                   "texts":   { "<txt_N>": {"x":..,"y":..} } } # absolute position }

Run order:  build_projects.js  ->  fix_labels.py  ->  build_projects.js  ->  qa_collisions.py
(usually one or two fix rounds converge).

Usage: fix_labels.py [--projects vshunt,la4440] [--radius 160] [--step 4]
"""
import argparse
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from qa_collisions import analyze, text_box, boxes_overlap, seg_box_distance
from qa_drafting import PIN_OFFSETS, TETHER_DEV, TETHER_FREE


def box_gap(lx, ly, label, pins, anchor):
    """Gap between the measured label box and the device pin-field bbox."""
    from qa_collisions import text_box
    if not pins:
        return 0.0
    bx0 = min(px for px, _ in pins); bx1 = max(px for px, _ in pins)
    by0 = min(py for _, py in pins); by1 = max(py for _, py in pins)
    lb = text_box(lx, ly, label, 30, anchor)
    if not lb:
        return 0.0
    dx = max(bx0 - lb[2], 0.0, lb[0] - bx1)
    dy = max(by0 - lb[3], 0.0, lb[1] - by1)
    return math.hypot(dx, dy)


def _rp(px, py, rot):
    if rot == 90:  return -py, px
    if rot == 270: return py, -px
    if rot == 180: return -px, -py
    return px, py


def tether_ok(mapped_i, off_x, off_y, label, anchor="middle"):
    """Hard cap: label box within 60px of its part (label-to-part gap).
    Pin offsets are rotated into the world frame first — a rot-270 device's
    pin field is horizontal, and the gap must be measured against that."""
    if mapped_i is None:
        return True
    if mapped_i[0] == "device":
        dev = mapped_i[1]
        pins = PIN_OFFSETS.get(dev.get("type"), [(0, 0)])
        rot = dev.get("rot", 0)
        pins = [_rp(px, py, rot) for px, py in pins]
        return box_gap(off_x, off_y, label, pins, anchor) <= TETHER_FREE
    return math.hypot(off_x, off_y) <= TETHER_FREE

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
TOOLS = ROOT / "tools" / "circuit-draw" / "projects"
OVR = HERE / "label_overrides.json"
SPECS = HERE / "label_specs.json"


def load(p):
    return json.loads(Path(p).read_text())


def effective_off(dev, specs):
    if isinstance(dev.get("labelOff"), dict):
        return dict(dev["labelOff"])
    spec = specs.get(dev["type"]) or specs.get("__default")
    return {"x": spec["off"][0], "y": spec["off"][1]}


def source_map(project, specs):
    """(x, y) int -> ('device', dev, effective_off) | ('text', txt)."""
    m = {}
    for d in project["devices"]:
        off = effective_off(d, specs)
        m[(int(d["x"] + off["x"]), int(d["y"] + off["y"]))] = ("device", d, off)
    for t in project["texts"]:
        m[(int(t["x"]), int(t["y"]))] = ("text", t)
    return m


def violations_of(i, texts, wires, symbols, vb, half, sym_infl, clr, margin):
    """Return list of classes this text currently violates."""
    b = texts[i]["box"]
    hits = []
    vx, vy, vw, vh = vb
    for j in range(len(texts)):
        if j != i and boxes_overlap(b, texts[j]["box"], clr):
            hits.append("a")
            break
    for (p, q) in wires:
        if seg_box_distance((p, q), (b[0] - half, b[1] - half, b[2] + half, b[3] + half)) <= 0:
            hits.append("b")
            break
    for sb in symbols:
        if boxes_overlap(b, (sb[0] - sym_infl, sb[1] - sym_infl, sb[2] + sym_infl, sb[3] + sym_infl), clr):
            hits.append("c")
            break
    if b[0] < vx + margin or b[1] < vy + margin or b[2] > vx + vw - margin or b[3] > vy + vh - margin:
        hits.append("d")
    return hits


def crowd_fails(i, texts, air=6.0):
    """True when label i sits closer than `air` px to any other text (crowding)."""
    b = texts[i]["box"]
    for j in range(len(texts)):
        if j == i:
            continue
        o = texts[j]["box"]
        dx = max(b[0] - o[2], o[0] - b[2], 0.0)
        dy = max(b[1] - o[3], o[1] - b[3], 0.0)
        if dx == 0.0 and dy == 0.0:
            return True
        if (dx * dx + dy * dy) ** 0.5 < air - 1e-9:
            return True
    return False


def candidates(radius, step):
    pts = []
    r2 = radius * radius
    for dx in range(-radius, radius + 1, step):
        for dy in range(-radius, radius + 1, step):
            if dx == 0 and dy == 0:
                continue
            d2 = dx * dx + dy * dy
            if d2 <= r2:
                # horizontal-first: same row wins, then shortest, then |dx|
                pts.append((abs(dy), d2, abs(dx), dx, dy))
    pts.sort()
    return [(dx, dy) for _, _, _, dx, dy in pts]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--projects", default="vshunt,la4440")
    ap.add_argument("--radius", type=int, default=160)
    ap.add_argument("--step", type=int, default=4)
    ap.add_argument("--max-passes", type=int, default=10)
    a = ap.parse_args()

    specs = load(SPECS)
    overrides = load(OVR) if OVR.exists() else {}
    cands = candidates(a.radius, a.step)
    unresolved_all = []

    for key in a.projects.split(","):
        key = key.strip()
        svg = HERE / f"{key}.svg"
        project = load(TOOLS / f"{key}.json")
        src = source_map(project, specs)

        res = analyze(str(svg))
        items = res["items"]
        texts, wires, symbols = items["texts"], items["wires"], items["symbols"]
        vb, clr, margin = res["viewBox"], items["clearance"], items["margin"]
        half = items["stroke"] / 2 + clr
        sym_infl = 3.0 + clr

        # map every rendered text to its JSON source
        mapped = []
        for t in texts:
            keypos = (int(round(t["x"])), int(round(t["y"])))
            s = src.get(keypos)
            if s is None:
                unresolved_all.append(f'{key}: UNMAPPED text "{t["s"]}" @ {keypos}')
                mapped.append(None)
            else:
                mapped.append(s)

        def tether_fails(i):
            """True when the label violates the label-to-part gap right now."""
            m = mapped[i]
            if m is None:
                return False
            t = texts[i]
            anc = (specs.get(m[1].get("type")) or {}).get("anchor", "middle") \
                if m[0] == "device" else "start"
            if m[0] == "device":
                off = m[2]
                # current offset = source offset + cumulative move this run
                ox = off["x"] + moved_delta[i][0]
                oy = off["y"] + moved_delta[i][1]
            else:
                ox, oy = moved_delta[i]
            return not tether_ok(m, ox, oy, t["s"], anc)

        def record(s, dx, dy):
            if s is None:
                return
            kind, obj = s[0], s[1]
            ov = overrides.setdefault(key, {"devices": {}, "texts": {}})
            if kind == "device":
                off = s[2]
                ov["devices"][obj["id"]] = {"x": int(off["x"] + dx), "y": int(off["y"] + dy)}
            else:
                ov.setdefault("texts", {})[obj["id"]] = {
                    "x": int(obj["x"] + dx), "y": int(obj["y"] + dy)}

        moved_delta = [ (0, 0) for _ in texts ]   # cumulative per text this run

        for pcount in range(a.max_passes):
            bad = [i for i in range(len(texts))
                   if mapped[i] is not None
                   and (violations_of(i, texts, wires, symbols, vb, half, sym_infl, clr, margin)
                        or tether_fails(i)
                        or crowd_fails(i, texts))]
            if not bad:
                break
            progressed = False
            for i in bad:
                # re-check (earlier moves in this pass may have fixed it)
                if mapped[i] is None or not (
                        violations_of(i, texts, wires, symbols, vb, half, sym_infl, clr, margin)
                        or tether_fails(i)
                        or crowd_fails(i, texts)):
                    continue
                t = texts[i]
                need_text_air = crowd_fails(i, texts)
                found = None
                # two-stage search: prefer spots with +6px air, accept tight last
                for extra in (6.0, 0.0):
                  for dx, dy in cands:
                    if found is not None:
                        break
                    nb = (t["box"][0] + dx, t["box"][1] + dy, t["box"][2] + dx, t["box"][3] + dy)
                    clr_e = clr + extra
                    if need_text_air:
                        clr_e = max(clr_e, 6.0)
                    ok = True
                    for j in range(len(texts)):
                        if j != i and boxes_overlap(nb, texts[j]["box"], clr_e):
                            ok = False
                            break
                    if ok:
                        for (p, q) in wires:
                            if seg_box_distance((p, q), (nb[0] - half - extra, nb[1] - half - extra,
                                                         nb[2] + half + extra, nb[3] + half + extra)) <= 0:
                                ok = False
                                break
                    if ok:
                        for sb in symbols:
                            if boxes_overlap(nb, (sb[0] - sym_infl, sb[1] - sym_infl,
                                                  sb[2] + sym_infl, sb[3] + sym_infl), clr_e):
                                ok = False
                                break
                    if ok:
                        vx, vy, vw, vh = vb
                        if not (nb[0] >= vx + margin and nb[1] >= vy + margin
                                and nb[2] <= vx + vw - margin and nb[3] <= vy + vh - margin):
                            ok = False
                    if ok:
                        # tether: never throw the label off its part
                        m = mapped[i]
                        lab_s = t["s"]
                        anc = (specs.get(m[1].get("type")) or {}).get("anchor", "middle") \
                            if m is not None and m[0] == "device" else "start"
                        if m is not None and m[0] == "device":
                            base = m[2]
                            if not tether_ok(m, base["x"] + dx, base["y"] + dy, lab_s, anc):
                                ok = False
                        elif m is not None:
                            md = moved_delta[i]
                            if not tether_ok(m, md[0] + dx, md[1] + dy, lab_s, anc):
                                ok = False
                    if ok:
                        found = (dx, dy)
                        break
                  if found is not None:
                      break
                if found is None:
                    unresolved_all.append(
                        f'{key}: NO CLEAR SPOT for "{t["s"]}" @ ({t["x"]:.0f},{t["y"]:.0f}) '
                        f'within {a.radius}px')
                    continue
                dx, dy = found
                t["box"] = (t["box"][0] + dx, t["box"][1] + dy,
                            t["box"][2] + dx, t["box"][3] + dy)  # noqa: E201
                t["x"] += dx
                t["y"] += dy
                moved_delta[i] = (moved_delta[i][0] + dx, moved_delta[i][1] + dy)
                record(mapped[i], *moved_delta[i])
                progressed = True
            if not progressed:
                break

        # final state
        bad = [i for i in range(len(texts))
               if mapped[i] is not None
               and (violations_of(i, texts, wires, symbols, vb, half, sym_infl, clr, margin)
                    or tether_fails(i)
                    or crowd_fails(i, texts))]
        print(f"{key}: moved {sum(1 for d in moved_delta if d != (0,0))} labels, "
              f"remaining violations: {len(bad)}")
        for i in bad:
            unresolved_all.append(f'{key}: STILL VIOLATING "{texts[i]["s"]}" @ '
                                  f'({texts[i]["x"]:.0f},{texts[i]["y"]:.0f})')

    if unresolved_all:
        print("\n".join("  ! " + u for u in unresolved_all))
        OVR.write_text(json.dumps(overrides, indent=1))
        print(f"wrote {OVR} (partial) — re-run build + qa")
        sys.exit(1)
    OVR.write_text(json.dumps(overrides, indent=1))
    print(f"wrote {OVR}")


if __name__ == "__main__":
    main()
