"""
MailShield AI - Real Browser Popup UI Integration Test Runner
Executes popup_ui_test.html inside Google Chrome V8 engine.
"""

import json
import os
import subprocess
import sys
import threading
import socket
import time
import tempfile
import shutil
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import re

def find_free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]

def wait_for_server(port, timeout=5.0):
    start = time.time()
    while time.time() - start < timeout:
        try:
            with socket.create_connection(('127.0.0.1', port), timeout=0.2):
                return True
        except (socket.error, ConnectionRefusedError):
            time.sleep(0.05)
    return False

sys.path.insert(0, os.path.dirname(__file__))
from test_harness import find_chrome_executable, build_chrome_headless_cmd

WORKSPACE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

class QuietHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        pass

def run_popup_ui_integration():
    print("=" * 65)
    print("EXECUTING REAL CHROME POPUP UI INTEGRATION TESTS")
    print("=" * 65)

    chrome_path = find_chrome_executable()

    port = find_free_port()
    ThreadingHTTPServer.allow_reuse_address = True
    server = ThreadingHTTPServer(("127.0.0.1", port), lambda *args: QuietHandler(*args, directory=WORKSPACE_DIR))
    server_thread = threading.Thread(target=server.serve_forever, daemon=True)
    server_thread.start()

    if not wait_for_server(port):
        raise RuntimeError(f"Local test server failed to bind/listen on port {port}")
    print(f"  [*] Local test server running on http://127.0.0.1:{port}/")

    test_url = f"http://127.0.0.1:{port}/tests/popup_ui_test.html"
    temp_user_data = tempfile.mkdtemp(prefix="mailshield_popup_ui_")

    cmd = build_chrome_headless_cmd(chrome_path, test_url, user_data_dir=temp_user_data)

    try:
        proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=25, check=True)
        output = proc.stdout

        match = re.search(r'<pre id="test-results">([\s\S]*?)</pre>', output)
        if not match or not match.group(1).strip():
            print("ERROR: Test results block not found or empty in Chrome output. Raw output:")
            print(output[:1500])
            sys.exit(1)

        raw_json = match.group(1).strip()
        data = json.loads(raw_json)

        print("\nPopup UI Test Breakdown (Headless Chrome Native Execution):")
        for rec in data.get("records", []):
            status = rec.get("status")
            desc = rec.get("description")
            if status == "PASS":
                print(f"  [PASS] {desc}")
            else:
                print(f"  [FAIL] {desc} - {rec.get('detail')}")

        console_errs = data.get("consoleErrors", [])
        if console_errs:
            print("\n  [!] Console Errors Detected:")
            for ce in console_errs:
                print(f"      -> {ce}")

        print("-" * 65)
        print(f"Total UI Tests: {data.get('total')} | Passed: {data.get('passed')} | Failed: {data.get('failed')}")
        print("-" * 65)

        if data.get("failed", 0) > 0:
            print(">> Popup UI Integration Tests: FAILED")
            sys.exit(1)
        else:
            print(">> Popup UI Integration Tests: 100% PASSED")

    finally:
        server.shutdown()
        server.server_close()
        shutil.rmtree(temp_user_data, ignore_errors=True)

if __name__ == "__main__":
    run_popup_ui_integration()
