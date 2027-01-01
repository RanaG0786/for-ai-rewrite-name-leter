# Owner's open requests

**Rule for every assistant: read this file at the start of every turn and again before ending one.
Do not end a turn while a doable item below is open. Keep the states true.** A turn can still be cut
off by the platform or the Stop button; then the next turn continues from this list.

## The requests, in the owner's words

Night of 23–24 December 2026:

> Im gont to sleep now u r goning to do your biggest work half is reseach for test to curcuit improve
> it and fix your stucture reseach install and trst more app and grab thing from it and download or see
> at least 1000 servmanual or disfants companies like sony yamaha and more se components see whats
> missing and make a vertual lab where curcuit test and it can be improved or how it can mett
> expectations gharp charts all type copare charts and graphs with everything a v w in out and more
> make lab reasch about this lab also and add it in it and dont end this your research until i
> interrupt u have u continue until i stop u by stop botton when u think u finished u should reash more
> think different more meter what u do unyil i stop u have to keep doning some no meter se at other
> projects or whatever

Later:

> Am going now research for text2 curcuit manual

> Even strectutre thing in text2curcuit and more ... write them in a file that u see in start and at
> end before u again end u stoped before i stoped u now don't make more mistakes

24 December 2026, after the assistant ended a turn and proposed new circuit blocks next:

> Don't add new curcuit in it
>
> I told u to add new things not new curcuit and I said u strictly not to stop but u don't remember
> stick yourself to prompt at start and at end also resee my old prompts again

**So:** no new circuits. "New things" = features, tests, charts, tools, research and manual content for
the circuits already here. Do not end a turn to report progress or to ask whether to continue.

## State

| # | Request | State | What is still open |
|---|---|---|---|
| 1 | Virtual lab: test circuits, improve them, meet expectations | working | added: probe, level diagram, fault quiz, heat and heatsink, guided lessons |
| 2 | Charts of V, A, W, in/out, comparisons | working | |
| 3 | Research about virtual labs, shown inside the lab | working | |
| 4 | Research circuit testing and improve the circuits | partly | preamp noise answered (docs/V-SHUNT_NOISE.md: linking R_bias3 gives +3.3 dB; confirmed in SPICE, in the V-SHUNT manual as an optional change; drawings unchanged). Hot case limit and loudspeaker-like load are now in the lab. Overshoot re-checked: 10 % at the amplifier output, no value change needed. Open: second-breakdown limit |
| 5 | Fix the structure (repository and text2circuit) | done | old generator in `legacy/`, old logs in `docs/history/`, current netlists in `text2circuit/netlists/` |
| 6 | text2circuit: drawings of every circuit, matching the simulation | done for all 11 lab circuits | LA4440 sheets come from their own spec; one long base wire on the amplifier sheets could be neater |
| 7 | text2circuit: service manuals, researched and improved | done for all blocks | seven manuals; still open: V-SHUNT idle/DC adjustment, maker pinout drawings, V-SHUNT Rev C, lead order of most transistors not verified |
| 8 | Install and test more tools and take useful things from them | partly | Lcapy, and axe-core (lab now passes it at desktop and phone width) |
| 9 | 1000+ service manuals or datasheets; Sony, Yamaha and others | partly | 6,705 files searched by script, but very few are Sony or Yamaha manuals; read more of them. One Yamaha manual read in part; two ideas taken into ours |
| 10 | Find what components and functions are missing | partly | functions missing from the lab, drawings and manuals. Found: phono path 3 dB short of full power (docs/SYSTEM_LEVELS.md, optional value change). **No new circuit blocks (owner, 24 Dec)** |
| 11 | Keep researching; look at other projects | ongoing | |
| 12 | A prompt for building a text-to-circuit and service-manual app | done | `docs/FINAL_PROMPT.md`: one prompt merged from the owner's seven prompt files (1 Jan 2027) |
| 13 | Build the app from `docs/FINAL_PROMPT.md`, one milestone at a time, in `t2m/` | M0 done except the live page | owner must switch on GitHub Pages; next is M1 (`t2m/STATUS.md`) |
