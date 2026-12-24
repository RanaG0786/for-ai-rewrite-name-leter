# Amplifier project: preamp, power stage, supplies and a virtual lab

Everything here is **simulated or calculated. Nothing has been built or measured on a bench.**
Do not build the mains-powered parts without a qualified person.

## Start here

```bash
cd lab
npm ci
node server.mjs        # then open http://localhost:8800
```

The virtual lab draws and tests every circuit in the project: frequency response, controls, waveforms,
distortion, power, noise, impedance, loop-gain stability, safe operating area, temperature, part
tolerance, fault injection, pass/fail targets, revision comparison and an automatic value search.
See [docs/LAB_GUIDE.md](docs/LAB_GUIDE.md).

## What is where

| Folder or file | What it is |
|---|---|
| `lab/` | The virtual lab (browser app and tests) |
| `text2circuit/` | Circuit description to drawing, checks and service manuals. Current drawing tool. |
| `docs/` | Research, design notes and calculations |
| `tool_tests/` | Independent checkers, earlier revisions of netlists, research and survey scripts |
| `examples/`, `schematic_generator/`, `build_*.py`, `gen_schematic.py`, `schematic_qa.py`, `outputs/` | Earlier drawing generator and its outputs. Kept for history. |
| `uploads/` | Original files from the owner. Do not edit. |
| `AGENTS.md`, `INSPECTION.md`, `PROJECT_STATUS.md` | Rules and work log for assistants |

## Circuits and their state

| Circuit | Latest | State (simulation only) |
|---|---|---|
| V-SHUNT preamp | Rev C | Meets every claim that can be calculated except signal-to-noise above 110 dB. Values not yet in the drawings or manuals. |
| Phono (RIAA) stage | first version | Within 0.33 dB of the curve. No drawing. |
| 50 W class AB power amplifier | Rev B | Output inductor and current limiter; stable with capacitive loads. No drawing. |
| LA4440 booster | Rev B | Bias corrected. Audio figures depend on unknown transformers. |
| ±35 V and ±15 V supplies | first version | No mains side, fuse or soft start. |
| Speaker delay and DC protection | first version | No drawing. |

## Documents

* [Lab guide](docs/LAB_GUIDE.md) and [lab research](docs/LAB_RESEARCH.md)
* [Service manual and datasheet survey](docs/SERVICE_MANUAL_SURVEY.md): what is still missing
* [Amplifier research](docs/AMPLIFIER_RESEARCH.md), [Revision B changes](docs/REVISION_B.md), [V-SHUNT calculations](docs/V-SHUNT_CALCULATIONS.md)
* [Tools tried](docs/APP_TESTS.md) and [similar projects](docs/SIMILAR_PROJECTS.md)

## Tests

```bash
cd lab && node --test test/all.test.mjs     # several minutes
```
