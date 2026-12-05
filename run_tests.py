"""
MailShield AI - Automated Test Runner
Executes:
  1. Manifest V3 Integrity & Permissions Audit
  2. Headless Chrome V8 Unit Tests (Sanitizer, EmailModel, GmailExtractor)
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
import urllib.request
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

WORKSPACE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))
from test_harness import find_chrome_executable, build_chrome_headless_cmd

class QuietHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format, *args):
        pass  # Suppress HTTP server noise

def audit_manifest():
    print("=" * 60)
    print("[1/2] AUDITING MANIFEST V3 & PERMISSIONS BOUNDARIES")
    print("=" * 60)

    manifest_path = os.path.join(WORKSPACE_DIR, "manifest.json")
    assert os.path.exists(manifest_path), "manifest.json missing!"

    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    # 1. Manifest version
    assert manifest.get("manifest_version") == 3, f"Expected MV3, got {manifest.get('manifest_version')}"
    print("  [PASS] Manifest version: 3")

    # 2. Minimum Permissions check
    permissions = manifest.get("permissions", [])
    forbidden_permissions = ["<all_urls>", "webRequestBlocking", "cookies", "debugger"]
    for fp in forbidden_permissions:
        assert fp not in permissions, f"Violation: Overly permissive permission requested: {fp}"
    print(f"  [PASS] Permissions are strictly minimal: {permissions}")

    # 3. Host permissions check
    host_permissions = manifest.get("host_permissions", [])
    assert host_permissions == ["https://mail.google.com/*"], f"Host permissions must only be Gmail, got: {host_permissions}"
    print(f"  [PASS] Host permissions scoped strictly to Gmail: {host_permissions}")

    # 4. Verify all referenced files exist on disk
    sw_file = manifest.get("background", {}).get("service_worker")
    assert sw_file and os.path.exists(os.path.join(WORKSPACE_DIR, sw_file)), f"Missing service worker: {sw_file}"
    print(f"  [PASS] Service worker file exists: {sw_file}")

    for cs in manifest.get("content_scripts", []):
        for js_file in cs.get("js", []):
            full_path = os.path.join(WORKSPACE_DIR, js_file)
            assert os.path.exists(full_path), f"Missing content script file: {js_file}"
            print(f"  [PASS] Content script verified: {js_file}")
        for css_file in cs.get("css", []):
            full_path = os.path.join(WORKSPACE_DIR, css_file)
            assert os.path.exists(full_path), f"Missing CSS file: {css_file}"
            print(f"  [PASS] Content CSS verified: {css_file}")

    popup_file = manifest.get("action", {}).get("default_popup")
    assert popup_file and os.path.exists(os.path.join(WORKSPACE_DIR, popup_file)), f"Missing popup: {popup_file}"
    print(f"  [PASS] Popup HTML verified: {popup_file}")

    for size, icon_rel in manifest.get("icons", {}).items():
        assert os.path.exists(os.path.join(WORKSPACE_DIR, icon_rel)), f"Missing icon {size}: {icon_rel}"
        print(f"  [PASS] Icon {size}x{size} verified: {icon_rel}")

    print(">> Manifest V3 Security Audit: 100% PASSED\n")

def run_headless_chrome_tests():
    print("=" * 60)
    print("[2/2] EXECUTING HEADLESS CHROME V8 UNIT TESTS")
    print("=" * 60)

    chrome_path = find_chrome_executable()

    # Spin up temporary local HTTP server to avoid file:// CORS/origin limitations
    port = find_free_port()
    ThreadingHTTPServer.allow_reuse_address = True
    server = ThreadingHTTPServer(("127.0.0.1", port), lambda *args: QuietHandler(*args, directory=WORKSPACE_DIR))
    server_thread = threading.Thread(target=server.serve_forever, daemon=True)
    server_thread.start()

    if not wait_for_server(port):
        raise RuntimeError(f"Local test harness server failed to bind/listen on port {port}")
    print(f"  [*] Local test harness server running on http://127.0.0.1:{port}/")

    test_url = f"http://127.0.0.1:{port}/tests/test_runner.html"
    temp_user_data = tempfile.mkdtemp(prefix="mailshield_v8_unit_")

    # Launch Chrome headless to run the tests and dump DOM
    cmd = build_chrome_headless_cmd(chrome_path, test_url, user_data_dir=temp_user_data)

    try:
        proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=25, check=True)
        output = proc.stdout

        # Extract JSON results from <pre id="test-results">
        match = re.search(r'<pre id="test-results">([\s\S]*?)</pre>', output)
        if not match:
            print("ERROR: Test results block not found in Chrome output. Raw output:")
            print(output[:1000])
            sys.exit(1)

        raw_json = match.group(1).strip()
        data = json.loads(raw_json)

        if "error" in data:
            print(f"\n  [!] FATAL JAVASCRIPT ERROR IN TEST RUNNER: {data.get('error')}")
            if data.get("stack"):
                print(f"      {data.get('stack')}")

        print("\nTest Execution Breakdown:")
        for rec in data.get("records", []):
            status = rec.get("status")
            desc = rec.get("description")
            if status == "PASS":
                print(f"  [PASS] {desc}")
            else:
                print(f"  [FAIL] {desc} - {rec.get('detail')}")

        print("-" * 60)
        print(f"Total: {data.get('total')} | Passed: {data.get('passed')} | Failed: {data.get('failed')}")
        print("-" * 60)

        if data.get("failed", 0) > 0 or not data.get("success"):
            print(">> Chrome V8 Unit Tests: FAILED")
            sys.exit(1)
        else:
            print(">> Chrome V8 Unit Tests: 100% PASSED")

    finally:
        server.shutdown()
        server.server_close()
        shutil.rmtree(temp_user_data, ignore_errors=True)

if __name__ == "__main__":
    try:
        audit_manifest()
        run_headless_chrome_tests()
        print("\n" + "=" * 60)
        print("PHASE 1 AUTOMATED VERIFICATION COMPLETE: ALL SYSTEMS GREEN")
        print("=" * 60)
    except Exception as e:
        print(f"\nFATAL: Automated verification failed: {e}")
        sys.exit(1)
