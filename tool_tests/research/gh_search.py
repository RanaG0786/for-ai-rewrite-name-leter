"""Run one GitHub repository search per line of queries.txt and save the top results.

  python3 tool_tests/research/gh_search.py      (uses the gh CLI; 30 searches per minute allowed)
"""
import json
import subprocess
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
out, path = {}, HERE / "github_results.json"
if path.exists():
    out = json.loads(path.read_text(encoding="utf-8"))
queries = [q for q in (HERE / "queries.txt").read_text(encoding="utf-8").splitlines() if q]
for i, q in enumerate(queries):
    if q in out:
        continue
    for attempt in range(3):
        r = subprocess.run(["gh", "api", "-X", "GET", "search/repositories", "-f", f"q={q}", "-f", "sort=stars",
                            "-f", "per_page=5"], capture_output=True, text=True)
        if r.returncode == 0:
            d = json.loads(r.stdout)
            out[q] = {"total": d["total_count"], "top": [
                {"repo": x["full_name"], "stars": x["stargazers_count"], "about": (x["description"] or "")[:160],
                 "licence": (x["license"] or {}).get("spdx_id"), "pushed": x["pushed_at"][:10]} for x in d["items"]]}
            break
        time.sleep(30)
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(i + 1, len(queries), q, out.get(q, {}).get("total", "FAILED"), flush=True)
    time.sleep(2.2)
