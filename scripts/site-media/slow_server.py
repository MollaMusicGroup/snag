import os, pathlib
HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
DEMO = HERE / 'demo'
# Demo server for the recording: serves the demo pages and slows down stream segments so progress is visible.
import http.server, functools, time, os, sys
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.split('?')[0].endswith(('.ts', '.m4s', '.aac')): time.sleep(1.2)
        return super().do_GET()
os.chdir(DEMO)
http.server.ThreadingHTTPServer(('127.0.0.1', 8798), H).serve_forever()
