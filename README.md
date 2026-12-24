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
| `legacy/` | The first drawing generator, its netlists and outputs. Not used by anything current. |
| `uploads/` | Original files from the owner. Do not edit. |
| `TASKS.md`, `AGENTS.md`, `INSPECTION.md`, `PROJECT_STATUS.md` | Owner's open requests, rules and work log for assistants |

## Circuits and their state

All have a drawing in `text2circuit/sheets/`. Manuals are in `text2circuit/manual/pdf/`.

| Circuit | Latest | Manual | State (simulation only) |
|---|---|---|---|
| V-SHUNT preamp | Rev C | covers Rev A and B | Rev C meets every claim that can be calculated except signal-to-noise above 110 dB. |
| Phono (RIAA) stage | first version | PH-1 | Within 0.33 dB of the curve. |
| 50 W class AB power amplifier | Rev B | AB50-B | Output inductor and current limiter; stable with capacitive loads. |
| LA4440 booster | Rev B | LA4440-PP | Bias corrected. Audio figures depend on unknown transformers. |
| ±35 V and ±15 V supplies | first version | PSU-35, PSU-15 | No soft start. |
| Speaker delay and DC protection | first version | SP-1 | |

## Documents

* [Lab guide](docs/LAB_GUIDE.md) and [lab research](docs/LAB_RESEARCH.md)
* [Service manual and datasheet survey](docs/SERVICE_MANUAL_SURVEY.md): what is still missing
* [Amplifier research](docs/AMPLIFIER_RESEARCH.md), [Revision B changes](docs/REVISION_B.md), [V-SHUNT calculations](docs/V-SHUNT_CALCULATIONS.md), [V-SHUNT noise](docs/V-SHUNT_NOISE.md)
* [Tools tried](docs/APP_TESTS.md) and [similar projects](docs/SIMILAR_PROJECTS.md)

## Tests

```bash
cd lab && node --test test/all.test.mjs     # several minutes
```
