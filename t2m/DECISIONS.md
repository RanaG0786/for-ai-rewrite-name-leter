# Decisions

- The app lives in `t2m/`; the older app in this repository is reference only.
- All work stays on the one session branch (`arena/80825fcf-for-ai-rewrite-name-leter`), with no
  separate branch or pull request per milestone.
- Versions are pinned exactly.
- elkjs: licence EPL-2.0. Its output carries an internal `$H` counter that changes between runs;
  remove it before saving or comparing (needed for D4).
- ngspice `getError()` also returns harmless lines starting "Note:". M1 must not treat those as
  failures. A run that cannot finish throws instead.
