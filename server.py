#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Trickcal Chibi Go! Web Server & Asset Proxy
Runs local web server at http://localhost:8080 with built-in CORS proxy and Crawler API.
"""

import os
import sys
import json
import socket
import mimetypes
import urllib.parse
import webbrowser
import threading
from http.server import HTTPServer, SimpleHTTPRequestHandler
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

# Ensure UTF-8 output
if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
WEB_DIR = os.path.join(ROOT_DIR, "web")
DOWNLOADS_DIR = os.path.join(ROOT_DIR, "downloads")
INDEX_FILE = os.path.join(ROOT_DIR, "characters_index.json")
DEFAULT_PORT = 8080

# Import crawler logic if available
sys.path.insert(0, ROOT_DIR)
import trickcal_crawler

session = trickcal_crawler.create_session()


class TrickcalHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)

    def end_headers(self):
        # Enable CORS for all responses
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Range, Authorization")
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        query = urllib.parse.parse_qs(parsed.query)

        # 1. API: List Characters
        if path == "/api/characters":
            self.handle_api_characters()
            return

        # 2. API: Download Character
        if path == "/api/download":
            char_name = query.get("char", [""])[0]
            self.handle_api_download(char_name)
            return

        # 3. API: Rescan Roster
        if path == "/api/rescan":
            self.handle_api_rescan()
            return

        # 4. Built-in CORS Asset Proxy
        if path == "/proxy":
            target_url = query.get("url", [""])[0]
            self.handle_proxy(target_url)
            return

        # 5. Root -> serve web/index.html
        if path == "/" or path == "/index.html":
            self.path = "/web/index.html"
            return super().do_GET()

        # 6. Web static files
        if not path.startswith("/web/") and not path.startswith("/downloads/"):
            # Check if file exists in web folder
            potential_web = os.path.join(WEB_DIR, path.lstrip("/"))
            if os.path.exists(potential_web) and not os.path.isdir(potential_web):
                self.path = "/web/" + path.lstrip("/")
                return super().do_GET()

        return super().do_GET()

    def handle_api_characters(self):
        """Return full characters list with local download status."""
        if not os.path.exists(INDEX_FILE):
            # Try to scan if missing
            try:
                trickcal_crawler.scan_all_characters(max_workers=6)
            except Exception as e:
                self.send_error_json(f"Failed to scan characters: {e}")
                return

        try:
            with open(INDEX_FILE, "r", encoding="utf-8") as f:
                characters = json.load(f)

            # Check download status
            status_map = trickcal_crawler.get_download_status()
            for c in characters:
                c["is_downloaded"] = status_map.get(c["name"], False)
                folder_name = trickcal_crawler.sanitize_folder_name(c["name"])
                c["local_folder"] = folder_name if c["is_downloaded"] else None

            self.send_json({"success": True, "count": len(characters), "characters": characters})
        except Exception as e:
            self.send_error_json(str(e))

    def handle_api_download(self, char_name: str):
        """Trigger asset download for a single character."""
        if not char_name:
            self.send_error_json("Missing 'char' parameter")
            return

        if not os.path.exists(INDEX_FILE):
            self.send_error_json("Characters index not found")
            return

        with open(INDEX_FILE, "r", encoding="utf-8") as f:
            characters = json.load(f)

        target = next((c for c in characters if c["name"].lower() == char_name.lower()), None)
        if not target:
            self.send_error_json(f"Character '{char_name}' not found")
            return

        try:
            meta = trickcal_crawler.download_character_assets(target, session)
            self.send_json({"success": True, "message": f"Downloaded {char_name}", "meta": meta})
        except Exception as e:
            self.send_error_json(f"Download failed: {e}")

    def handle_api_rescan(self):
        """Trigger re-scanning of the roster."""
        try:
            chars = trickcal_crawler.scan_all_characters(max_workers=8)
            self.send_json({"success": True, "count": len(chars)})
        except Exception as e:
            self.send_error_json(f"Scan failed: {e}")

    def handle_proxy(self, target_url: str):
        """Proxy remote requests to bypass CORS restrictions for WebGL texture loading."""
        if not target_url or not target_url.startswith("http"):
            self.send_error_json("Invalid proxy target URL")
            return

        try:
            headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
                "Referer": "https://lootandwaifus.com/"
            }
            resp = session.get(target_url, headers=headers, timeout=20, stream=True)
            self.send_response(resp.status_code)

            # Determine content type
            content_type = resp.headers.get("Content-Type", "")
            if not content_type or content_type == "text/plain":
                guessed, _ = mimetypes.guess_type(target_url)
                if guessed:
                    content_type = guessed
                elif ".skel" in target_url:
                    content_type = "application/octet-stream"
                elif ".atlas" in target_url:
                    content_type = "text/plain; charset=utf-8"
                elif ".png" in target_url:
                    content_type = "image/png"
                elif ".webp" in target_url:
                    content_type = "image/webp"

            self.send_header("Content-Type", content_type)
            if "Content-Length" in resp.headers:
                self.send_header("Content-Length", resp.headers["Content-Length"])

            self.end_headers()

            # Stream response body
            for chunk in resp.iter_content(chunk_size=65536):
                if chunk:
                    self.wfile.write(chunk)
        except Exception as e:
            print(f"[!] Proxy error for {target_url}: {e}")
            try:
                self.send_error(502, f"Proxy failed: {e}")
            except Exception:
                pass

    def send_json(self, data: dict, status: int = 200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_error_json(self, message: str, status: int = 400):
        self.send_json({"success": False, "error": message}, status=status)

    def log_message(self, format, *args):
        # Silence routine asset logs to keep console clean
        msg = format % args
        if " 200 " not in msg and " 304 " not in msg:
            super().log_message(format, *args)


def find_available_port(start_port: int = DEFAULT_PORT) -> int:
    """Find an available port starting from start_port."""
    for port in range(start_port, start_port + 50):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    return start_port


def main():
    port = find_available_port(DEFAULT_PORT)
    server_address = ("127.0.0.1", port)

    print("=" * 60)
    print("  ⭐ Trickcal Chibi Go! Spine Hub & Playground ⭐")
    print(f"  🚀 Server running at: http://localhost:{port}")
    print(f"  📁 Web root: {WEB_DIR}")
    print(f"  💾 Downloads: {DOWNLOADS_DIR}")
    print("=" * 60)

    httpd = HTTPServer(server_address, TrickcalHandler)

    # Open browser automatically after a short delay
    def open_browser():
        time.sleep(1.0)
        webbrowser.open(f"http://localhost:{port}")

    threading.Thread(target=open_browser, daemon=True).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n[*] Shutting down server...")
        httpd.server_close()


if __name__ == "__main__":
    main()
