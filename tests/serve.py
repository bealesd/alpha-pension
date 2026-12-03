"""Serve the repo over HTTP with caching disabled, so edited JS/CSS is always reloaded by the test pages.

Usage (from the repo root): python tests/serve.py [port]
"""
import functools
import http.server
import os
import sys

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5501
    handler = functools.partial(NoCacheHandler, directory=REPO_ROOT)
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as server:
        print(f"Serving {REPO_ROOT} at http://127.0.0.1:{port} (no-cache)")
        server.serve_forever()
