"""Print each query with its match count and top repositories (one line each)."""
import json
from pathlib import Path
d = json.loads((Path(__file__).parent / "github_results.json").read_text(encoding="utf-8"))
print(len(d), "searches;", sum(not v["total"] for v in d.values()), "with no match;",
      len({r["repo"] for v in d.values() for r in v["top"]}), "different repositories")
for q, v in d.items():
    print(f"## {q} [{v['total']}] " + " | ".join(f"{r['repo']} {r['stars']}* {r['licence']} {r['pushed'][:4]}: {r['about'][:60]}" for r in v["top"][:3]))
