#!/usr/bin/env python3
"""Live editor: JSON on the left, service-manual sheet + QA result on the right."""
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import qa  # noqa: E402
import tidy  # noqa: E402
from render import render  # noqa: E402

PAGE = """<!doctype html><meta charset=utf-8><title>Text to Circuit</title>
<style>body{margin:0;display:flex;flex-direction:column;height:100vh;font:14px system-ui;background:#e9ebee}
header{display:flex;gap:8px;align-items:center;padding:8px 12px;background:#17202b;color:#fff}
main{flex:1;display:flex;min-height:0}textarea{width:34%;border:0;padding:10px;font:12px monospace;resize:horizontal}
#view{flex:1;overflow:auto;padding:12px}#view img{max-width:100%;background:#fff;box-shadow:0 1px 6px #0004}
#view.zoom img{max-width:none}#status{margin-left:auto;white-space:pre-wrap;max-width:55%}
button,select,a{font:inherit;padding:4px 10px}a{color:#9cf}</style>
<header><b>Text to Circuit</b><select id=pick></select><button id=go>Render</button>
<button id=zoom>Actual size</button><a id=dl download="sheet.svg">Download SVG</a><span id=status></span></header>
<main><textarea id=src spellcheck=false></textarea><div id=view><img id=img alt="schematic"></div></main>
<script>
const $=id=>document.getElementById(id);let url;
async function draw(){const r=await fetch('render',{method:'POST',body:$('src').value});const j=await r.json();
 $('status').textContent=j.status;$('status').style.color=j.ok?'#7e7':'#f99';if(!j.svg)return;
 URL.revokeObjectURL(url);url=URL.createObjectURL(new Blob([j.svg],{type:'image/svg+xml'}));$('img').src=url;$('dl').href=url}
async function load(){$('src').value=await (await fetch('spec/'+$('pick').value)).text();draw()}
$('go').onclick=draw;$('pick').onchange=load;$('zoom').onclick=()=>$('view').classList.toggle('zoom');
fetch('specs').then(r=>r.json()).then(n=>{for(const s of n)$('pick').add(new Option(s,s));load()});
</script>"""


def specs():
    return {p.stem: p for p in sorted((HERE / "specs").glob("*.json"))}


class Handler(BaseHTTPRequestHandler):
    def reply(self, body, kind="application/json"):
        data = body.encode()
        self.send_response(200)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = self.path.split("?")[0].strip("/")
        if not path:
            self.reply(PAGE, "text/html")
        elif path == "specs":
            self.reply(json.dumps(list(specs())))
        elif path.startswith("spec/") and path[5:] in specs():
            self.reply(specs()[path[5:]].read_text(encoding="utf-8"), "text/plain")
        else:
            self.send_error(404)

    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", 0))
            if size > 200_000:
                raise ValueError("spec too large")
            spec = json.loads(self.rfile.read(size))
            if max(spec["sheet"]) > 400 or len(spec["parts"]) > 200:
                raise ValueError("sheet or part count too large")
            svg = render(spec)
            bad = {k: v for k, v in {**qa.check(svg, spec), **tidy.check(svg)}.items() if v}
            waived = [k for k in ("crossing", "uneven-grounds") if spec.get("large") and bad.pop(k, None)]
            status = "QA FAIL: " + json.dumps(bad)[:300] if bad else "QA PASS"
            if waived:                              # same allowance as build.py, but say so
                status += f" (large sheet, allowed: {', '.join(waived)})"
            self.reply(json.dumps({"ok": not bad, "status": status, "svg": svg}))
        except Exception as e:  # show the author what is wrong with the spec
            self.reply(json.dumps({"ok": False, "status": f"{type(e).__name__}: {e}"}))


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8700), Handler).serve_forever()
