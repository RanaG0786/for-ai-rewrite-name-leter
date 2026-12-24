"""Make drawing specs from the lab's circuits (lab_circuits.json) plus hand-chosen positions
(layouts/<name>.json). The nets come from the simulated circuit, so a drawing cannot differ from it.

Layout keys:
  circuit   lab circuit id
  sheet, title, notes, stages, wires, net_labels, large   copied to the spec
  at        {ref: [x, y, rot, flip]} position of every drawn part
  drop      parts that exist only for the simulation (sources, test loads)
  replace   {ref: {type, value, pins: {pin: node}, params}} change or add a drawn part
  values    {ref: text} value text shown on the sheet
  rails     {node: [flag name, "power"|"negative"|"ground"] or null to draw a wire}
  ports     {ref: [node, x, y, rot, label]} connectors
  tags      {node: [[pin, pin], [pin]]} split a long net into named off-page groups;
            every group needs a port in "ports" with the same node written node~index
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
KIND = {"R": "resistor", "C": "capacitor", "L": "inductor", "D": "diode", "OPAMP": "opamp"}
PINS = {"R": ("1", "2"), "C": ("1", "2"), "L": ("1", "2"), "D": ("A", "K"), "Q": ("C", "B", "E"),
        "OPAMP": ("in+", "in-", "out")}
PNP = {"2N5401", "BD140", "2SA1943"}
UNITS = {"R": "Ω", "C": "F", "L": "H"}


def si(value, unit):
    for scale, prefix in ((1e6, "M"), (1e3, "k"), (1, ""), (1e-6, "µ"), (1e-9, "n"), (1e-12, "p")):
        if value >= scale * 0.999:
            return f"{round(value / scale, 3):g}{prefix}{unit}"
    return f"{value:g}{unit}"


def variant(layout, circuits):
    """A hand-made sheet (specs/<base>.json) with the values another lab circuit changes."""
    spec = json.loads((HERE / "specs" / f"{layout['base']}.json").read_text(encoding="utf-8"))
    old = {p["ref"]: p["value"] for p in circuits[layout["from"]]}
    new = {p["ref"]: p["value"] for p in circuits[layout["circuit"]]}
    for part in spec["parts"]:
        ref = part["ref"]
        if ref in new and new[ref] != old[ref]:
            kind = "R" if ref.startswith("R") else "C"
            part["value"] = si(float(new[ref]), UNITS[kind])
    spec.pop("source", None)
    spec.update(title=layout["title"], notes=layout["notes"], lab=layout["circuit"])
    return spec


def build(layout, circuits):
    if "base" in layout:
        return variant(layout, circuits)
    parts = {p["ref"]: dict(p) for p in circuits[layout["circuit"]]}
    drawn, pins = [], {}
    for ref in layout.get("drop", []):
        parts.pop(ref)
    for ref, rep in layout.get("replace", {}).items():
        parts.pop(ref, None)
    for ref, p in parts.items():
        t = p["type"]
        if t not in PINS:
            raise ValueError(f"{ref}: lab part type {t} needs a 'replace' or 'drop' entry")
        kind = KIND.get(t)
        if t == "Q":
            kind = "pnp" if p["value"] in PNP else "npn"
        if t == "C" and p["value"].endswith("u") and float(p["value"][:-1]) >= 4:
            kind = "capacitor_polar"
        if t == "D" and p["value"].startswith("ZENER"):
            kind = "zener"
        value = layout.get("values", {}).get(ref, p["value"] + UNITS.get(t, ""))
        drawn.append({"ref": ref, "type": kind, "value": value})
        for pin, node in zip(PINS[t], p["nodes"]):
            pins[f"{ref}.{pin}"] = node
    for ref, rep in layout.get("replace", {}).items():
        item = {"ref": ref, "type": rep["type"], "value": rep.get("value", "")}
        for key in ("params", "label"):
            if key in rep:
                item[key] = rep[key]
        drawn.append(item)
        for pin, node in rep["pins"].items():
            pins[f"{ref}.{pin}"] = node
    for item in drawn:
        x, y, *rest = layout["at"][item["ref"]]
        item["at"] = [x, y]
        if rest and rest[0]:
            item["rot"] = rest[0]
        if len(rest) > 1 and rest[1]:
            item["flip"] = True
    for ref, (node, x, y, rot, label) in layout.get("ports", {}).items():
        drawn.append({"ref": ref, "type": "port", "value": label, "at": [x, y], "rot": rot, "label": " "})
        pins[f"{ref}.1"] = node

    groups = {}
    for node, split in layout.get("tags", {}).items():
        for i, group in enumerate(split):
            for pin in group:
                if pins.get(pin) != node:
                    raise ValueError(f"tags: {pin} is not on node {node}")
                groups[pin] = f"{node}~{i}"
    rails = layout.get("rails", {})
    rails = {"0": ["GND", "ground"], **rails}
    rails = {node: flag for node, flag in rails.items() if flag}     # null: draw it as a wire
    nets, flags = {}, {}
    for pin, node in pins.items():
        net = groups.get(pin, node)
        if node in layout.get("tags", {}) and "~" not in net:
            raise ValueError(f"tags: {pin} on node {node} is in no group")
        if net in rails:
            flags[rails[net][0]] = rails[net][1]
            net = rails[net][0]
        nets.setdefault(net, []).append(pin)
    wires = {(rails[n][0] if n in rails else n): w for n, w in layout.get("wires", {}).items()}
    spec = {"title": layout["title"], "sheet": layout["sheet"], "parts": drawn, "flags": flags, "nets": nets}
    for key in ("notes", "stages", "net_labels", "large", "leads"):
        if key in layout:
            spec[key] = layout[key]
    if wires:
        spec["wires"] = wires
    spec["lab"] = layout["circuit"]
    return spec


def specs():
    circuits = json.loads((HERE / "lab_circuits.json").read_text(encoding="utf-8"))
    for path in sorted((HERE / "layouts").glob("*.json")):
        layout = json.loads(path.read_text(encoding="utf-8"))
        yield path.stem, build(layout, circuits)


def text(spec):
    return json.dumps(spec, ensure_ascii=False, indent=1) + "\n"


if __name__ == "__main__":
    for name, spec in specs():
        (HERE / "specs" / f"{name}.json").write_text(text(spec), encoding="utf-8")
        print(name, len(spec["parts"]), "parts")
