# Drawing inspection: read this before and after every change to a drawing

A build PASS only means the checks found nothing. It does not mean the sheet looks right.

## Steps (all of them, every time)

1. `./text2circuit/run.sh` must show PASS on every sheet.
2. `text2circuit/.venv/bin/python text2circuit/inspect_views.py` cuts numbered views:
   each whole sheet plus one close-up per part (57 today).
3. **Open every view**, at least 50 in total. If a change leaves fewer than 50, look at the
   whole sheets again, asking a different question below each time.
4. Fix, rebuild, and open the changed views again.
5. Report what was found, what was fixed and what is still open. Never say "no mistakes";
   say "none found in N views".

## Questions for each view

Wires
- Is any step or bend unnecessary? Could it be one straight line?
- Is one signal drawn as two lines side by side?
- Are dots crowded? Does any wire pass close to a symbol or label it does not belong to?

Structure
- Are matching parts in the same rows and columns? Are the two halves of a push-pull mirrored?
- Does one stage's row run into the next stage, looking like one series chain?
- Does signal go left to right, supply up, ground down? State every exception to the user.

Symbols and text
- Grounds level? Supply symbols labelled the same way on every sheet?
- Is each name next to (IC: inside) its own part, with no doubt which part it belongs to?
- Any internal code name (`NODE_A`) printed? Any table columns touching?

## Mistakes already made, and the fix

| Mistake | Fix | Guard |
|---|---|---|
| Small steps and needless L-bends | Align pins; give trunk paths in `wires` | `dogleg` |
| Wires crossing | Move parts or re-route | `crossing` |
| Dots packed into a knot | One junction per rail | `crowded-dots` |
| One signal as two parallel upright lines | One bus | `double-bus` |
| Grounds nearly but not quite level | Same height (`leads`) | `uneven-grounds` |
| Label over a wire or symbol; part off the page | Move it | `qa.py` |
| Stage row ran straight into the next stage | Start the stage from the signal output | eye |
| Push-pull halves stepped instead of mirrored | `flip` the bottom half | eye |
| Internal net name printed | Remove from `net_labels` | eye |
| Parts-list columns touching | Width follows longest value | eye |
| IC name outside its box | Drawn centred inside | renderer |
| Ground squeezed between wire and transformer | Move the transformer out | eye |
| One part drawn on top of another, build still PASS | Move apart | `symbol-overlap` |
| A part's name closer to another part | Move apart | `label-nearer-other-part` |
| Supply label beside the bar on one sheet only | Leave room above the bar | eye |

## How these slipped through

- Looked only at the whole sheet, where small faults are invisible.
- Stopped when the checks passed.
- Fixed only the spot the user pointed at and did not look for the same fault elsewhere.
- A fix created a new fault (the stage chain) and the result was not inspected again.

New mistake found: add a row above, and add a check in `tidy.py` if a program can detect it.
