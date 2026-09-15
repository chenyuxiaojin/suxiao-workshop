"""Serve the local weekly-report tool using only Python's standard library."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.request import urlopen
import sys
import webbrowser

ROOT = Path(__file__).resolve().parent / "dist"
HOST, PORT = "127.0.0.1", 43827
URL = f"http://{HOST}:{PORT}/"
IDENTITY = b"suxiao-weekly-report-v1"


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        if self.path == "/_suxiao_health":
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(IDENTITY)
        else:
            super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def list_directory(self, path):
        self.send_error(404)

    def log_message(self, format, *args):
        pass


def main():
    try:
        server = ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError:
        try:
            with urlopen(URL + "_suxiao_health", timeout=2) as response:
                existing = response.read(100) == IDENTITY
        except Exception:
            existing = False
        if existing:
            print("速效工坊已在运行：" + URL, flush=True)
            if "--no-open" not in sys.argv:
                webbrowser.open(URL)
            return
        print("无法启动：本机地址已被其他程序占用。请释放 43827 端口后重试。", flush=True)
        sys.exit(1)
    print("速效工坊已就绪：" + URL, flush=True)
    print("使用期间请保留此窗口。按 Control+C 可停止。", flush=True)
    if "--no-open" not in sys.argv:
        webbrowser.open(URL)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
