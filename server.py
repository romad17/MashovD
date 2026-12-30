"""Local dashboard for Mashov. Run:  python server.py   (standard library only).

Why a server: browsers block a local HTML page from calling web.mashov.info
directly (CORS), so this relays the few calls the page needs. It listens on
127.0.0.1 only, talks only to web.mashov.info, keeps the session in memory and
never writes your password or data to disk.
"""
import json, os, re, threading, webbrowser
import urllib.request, urllib.error
from http.cookiejar import CookieJar
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

UPSTREAM = "https://web.mashov.info/api/"
PORT = int(os.environ.get("MASHOV_PORT", "8765"))
HERE = Path(__file__).resolve().parent
ALLOWED = {
    "GET": re.compile(r"^(schools|bells|students/[0-9a-fA-F-]{36}/(grades|behave|homework|timetable))$"),
    "POST": re.compile(r"^(login|login/mfa/send|login/mfa/verify)$"),
}
lock = threading.Lock()
jar, csrf = CookieJar(), [""]
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):      # keep IDs out of the console
        pass

    def send(self, status, body, ctype="application/json", reason=None):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if reason:
            self.send_header("Reason", reason)
        self.end_headers()
        self.wfile.write(body)

    def local_only(self):
        # Rejects other hostnames pointed at this machine (DNS rebinding)
        return self.headers.get("Host") in (f"127.0.0.1:{PORT}", f"localhost:{PORT}")

    def do_GET(self):
        if not self.local_only():
            return self.send(403, b"{}")
        if self.path in ("/", "/index.html"):
            return self.send(200, (HERE / "index.html").read_bytes(), "text/html; charset=utf-8")
        self.relay("GET")

    def do_POST(self):
        if not self.local_only():
            return self.send(403, b"{}")
        self.relay("POST")

    def relay(self, method):
        path = self.path[len("/api/"):] if self.path.startswith("/api/") else ""
        # The custom header stops other websites from driving this relay
        if self.headers.get("X-Local-App") != "1" or not ALLOWED[method].match(path):
            return self.send(404, b"{}")
        data = None
        if method == "POST":
            data = self.rfile.read(min(int(self.headers.get("Content-Length", 0)), 20000))
        req = urllib.request.Request(UPSTREAM + path, data=data, method=method)
        req.add_header("Accept", "application/json")
        req.add_header("User-Agent", self.headers.get("User-Agent", "mashov-local"))
        if data is not None:
            req.add_header("Content-Type", "application/json")
        with lock:
            if path == "login":        # new sign-in, forget the old session
                jar.clear()
                csrf[0] = ""
            if csrf[0]:
                req.add_header("X-Csrf-Token", csrf[0])
        try:
            with opener.open(req, timeout=30) as r:
                csrf[0] = r.headers.get("X-Csrf-Token") or csrf[0]
                self.send(r.status, r.read())
        except urllib.error.HTTPError as e:
            self.send(e.code, e.read() or b"{}", reason=e.headers.get("Reason"))
        except Exception as e:
            self.send(502, json.dumps({"message": str(e)}).encode())


if __name__ == "__main__":
    url = f"http://127.0.0.1:{PORT}/"
    print("Mashov dashboard:", url, "(Ctrl+C to stop)")
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    if not os.environ.get("MASHOV_NO_BROWSER"):
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
