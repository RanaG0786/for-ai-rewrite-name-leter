#!/usr/bin/env python3
"""Static server + project-token loader for Circuit Draw.

Serves the app directory like serve.py, but answers
    GET /project.json?token=<name>
with projects/<name>.json so index.html?project=<name> opens a built circuit
straight in the editor (app.js fetches project.json?token=...).

Usage:  python3 projects_server.py [port]     (default 8642)
"""
import http.server
import os
import re
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        if self.path.startswith("/project.json"):
            m = re.search(r"token=([^&]+)", self.path)
            tok = m.group(1) if m else ""
            if re.fullmatch(r"[A-Za-z0-9_-]+", tok):
                path = os.path.join(ROOT, "projects", tok + ".json")
                if os.path.isfile(path):
                    with open(path, "rb") as f:
                        data = f.read()
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(data)))
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    self.wfile.write(data)
                    return
            self.send_error(404, "unknown project token: " + tok)
            return
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8642
    server = http.server.ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"circuit-draw project server on 0.0.0.0:{port} root={ROOT}")
    server.serve_forever()
