"""Local server with HTTP range support. Run from the folder that holds both `pipelines` and `terraform`."""
import http.server, os, re, sys
class H(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
    def do_GET(self):
        m = re.match(r"bytes=(\d+)-(\d+)", self.headers.get("Range", ""))
        p = self.translate_path(self.path)
        if not m or not os.path.isfile(p): return super().do_GET()
        n = os.path.getsize(p); a = int(m[1]); b = min(int(m[2]), n - 1)
        self.send_response(206); self.send_header("Content-Range", f"bytes {a}-{b}/{n}")
        self.send_header("Content-Length", str(b - a + 1)); self.end_headers()
        with open(p, "rb") as f:
            f.seek(a); self.wfile.write(f.read(b - a + 1))
if __name__ == "__main__":
    http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8123), H).serve_forever()
