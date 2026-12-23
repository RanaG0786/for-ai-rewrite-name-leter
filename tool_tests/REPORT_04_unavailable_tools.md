# Tools 4 & 5: unavailable / environment-blocked (honest record)

## Tool 4: `doee-hc/schematic` — **NOT AVAILABLE (404)**

- Claimed by earlier research: "Language-neutral JSON in → ELK layout → SVG / .drawio + web viewer."
- Verified 2026-12-23: `git clone` → *Repository not found*; `gh api repos/doee-hc/schematic` → **HTTP 404**.
- The user `doee-hc` exists (7 public repos) but has **no `schematic` repo** (checked `gh search repos --owner doee-hc`).
- A web search still surfaces a GitHub result for it → likely deleted, renamed, or made private after indexing.
- **Verdict: cannot be tested. Do not trust any earlier claims about it until the repo is reachable again.**

## Tool 5: `MatthewFreestone/netlist_viewer` — **EXISTS, but environment-blocked**

- GitHub repo: exists (last pushed 2026-09-09), MIT, "Visualize SPICE netlists as interactive circuit diagrams."
- `pip install netlist_viewer` → **"from versions: none"** on this sandbox's Python 3.11.2
  (project requires `>=3.12`; README says 3.13+). With `--ignore-requires-python --no-deps`
  the package installs, but its core modules use **Python 3.12 syntax**
  (`type NodeReference = str | int` in `core_types.py`) → `SyntaxError` on 3.11 at import;
  their own pytest suite fails at collection for the same reason.
- Getting Python ≥3.12 here is impossible: standalone builds live on
  `objects.githubusercontent.com` (blocked by sandbox allowlist, curl exit 35),
  python.org is not allowlisted, no root/`sudo`, and no dev headers
  (`openssl`, `zlib`, `libffi`…) to build CPython from the GitHub source tarball.
- **Verdict: UNTESTED due to environment (Python 3.11 vs required 3.12+), not a tool defect.**
  The "interactive Qt viewer" claim remains unverified. Minor doc inconsistency noted:
  README says 3.13+, pyproject says >=3.12.
