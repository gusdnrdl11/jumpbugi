"""Bounded loopback verification of the existing production Nginx connection cap.

Run through SSH stdin on the host with read access to Nginx config/error log.
No configuration changes, reloads, complete request bodies, API credentials,
database access, or external test traffic. At most 11 HTTP/1.1 requests are held
for less than seven seconds, then every socket is closed unconditionally.
"""
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import socket
import ssl
import subprocess
import threading
import time
import uuid


PUBLIC_HOST = "140.83.82.104"
SOURCE_LOOPBACK = "127.0.0.2"
ERROR_LOG = Path("/var/log/nginx/jumpbugi-error.log")
ZONE = "jumpbugi_connections"
HOLD_COUNT = 10
GAP_SECONDS = 0.32
MAX_SECONDS = 7.0


def status_header(connection, timeout):
    connection.settimeout(timeout)
    data = bytearray()
    while len(data) < 4096 and b"\r\n\r\n" not in data:
        try:
            part = connection.recv(min(1024, 4096 - len(data)))
        except (socket.timeout, ssl.SSLWantReadError):
            break
        if not part:
            raise RuntimeError("A held request closed before the probe")
        data.extend(part)
    if not data:
        return None, 0
    match = re.match(rb"HTTP/1\.[01] (\d{3})\b", data)
    if match is None:
        raise RuntimeError("Unexpected bounded response header")
    return int(match.group(1)), len(data)


def main():
    report = {"at_utc": datetime.now(timezone.utc).isoformat(), "passed": False,
              "scope": "production Nginx over loopback TLS, not OCI network controls",
              "source_loopback": SOURCE_LOOPBACK,
              "maximum_simultaneous_connections": 11, "maximum_duration_seconds": MAX_SECONDS,
              "request_start_gap_seconds": GAP_SECONDS, "external_test_requests": 0,
              "configuration_changes": False, "service_restarts": False,
              "complete_bodies_sent": 0, "api_credentials_used": False,
              "database_connections_by_tool": 0, "requests_sent": 0,
              "request_application_bytes_sent": 0, "response_application_bytes_read": 0}
    connections = []
    timer = None
    started = None
    expired = threading.Event()

    def close_all():
        for connection in tuple(connections):
            try:
                connection.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            try:
                connection.close()
            except OSError:
                pass

    def deadline():
        expired.set()
        close_all()

    try:
        config = subprocess.run(["/usr/sbin/nginx", "-T"], capture_output=True,
                                text=True, timeout=5, check=False)
        if config.returncode:
            raise RuntimeError("Existing Nginx config cannot be inspected")
        lines = [line.strip() for line in config.stdout.splitlines()
                 if line.strip() and not line.lstrip().startswith("#")]
        required = [f"limit_conn {ZONE} 10;", "limit_conn_status 429;",
                    "proxy_request_buffering on;", "client_body_timeout 10s;",
                    f"error_log {ERROR_LOG} warn;"]
        if not all(line in lines for line in required):
            raise RuntimeError("Required existing safety directives are not confirmed")
        if any(re.match(r"(?:proxy_request_buffering\s+off|limit_conn_dry_run\s+on|auth_request\s+)", line)
               for line in lines):
            raise RuntimeError("Existing config requires a different safety review")
        report["existing_safety_directives_confirmed"] = required
        initial_log = ERROR_LOG.stat()
        marker = "connection-check-" + uuid.uuid4().hex
        payload = (f"POST /api/players?{marker} HTTP/1.1\r\n"
                   f"Host: {PUBLIC_HOST}\r\nContent-Type: application/json\r\n"
                   "Content-Length: 4\r\nConnection: close\r\n\r\n{").encode("ascii")
        context = ssl.create_default_context()
        context.set_alpn_protocols(["http/1.1"])
        started = time.monotonic()
        timer = threading.Timer(MAX_SECONDS, deadline)
        timer.daemon = True
        timer.start()
        sent_at = None
        holds = 0
        first_response = None
        for index in range(HOLD_COUNT + 1):
            if sent_at is not None:
                delay = GAP_SECONDS - (time.monotonic() - sent_at)
                if delay > 0:
                    time.sleep(delay)
            if expired.is_set() or time.monotonic() - started > MAX_SECONDS - 1.2:
                raise RuntimeError("Bounded preparation deadline reached")
            raw = socket.create_connection(("127.0.0.1", 443), timeout=0.5,
                                           source_address=(SOURCE_LOOPBACK, 0))
            connections.append(raw)
            secure = context.wrap_socket(raw, server_hostname=PUBLIC_HOST)
            connections[-1] = secure
            secure.settimeout(0.5)
            secure.sendall(payload)
            sent_at = time.monotonic()
            report["requests_sent"] += 1
            report["request_application_bytes_sent"] += len(payload)
            code, length = status_header(secure, 0.03 if index < HOLD_COUNT else 0.8)
            report["response_application_bytes_read"] += length
            if index < HOLD_COUNT:
                if code is not None:
                    raise RuntimeError("A request was rejected before ten requests were held")
                holds += 1
            else:
                first_response = code
        report.update(held_requests_before_probe=holds, eleventh_request_status=first_response)
        # End every hold before collecting evidence; do not fill or retry bodies.
        close_all()
        report["connection_hold_elapsed_seconds"] = round(time.monotonic() - started, 4)
        if timer:
            timer.cancel()
        time.sleep(0.08)
        latest_log = ERROR_LOG.stat()
        if latest_log.st_ino != initial_log.st_ino or latest_log.st_size < initial_log.st_size:
            raise RuntimeError("Error log rotated during the bounded check")
        with ERROR_LOG.open("rb") as stream:
            stream.seek(initial_log.st_size)
            suffix = stream.read(65537)
        if len(suffix) > 65536:
            raise RuntimeError("New log suffix exceeds the bounded evidence size")
        matching = [line for line in suffix.decode("utf-8", errors="replace").splitlines()
                    if marker in line and f"client: {SOURCE_LOOPBACK}" in line]
        connection_rejections = sum(f'limiting connections by zone "{ZONE}"' in line for line in matching)
        rate_rejections = sum("limiting requests" in line for line in matching)
        report.update(connection_rejection_log_events=connection_rejections,
                      request_rate_rejection_log_events=rate_rejections,
                      body_bytes_per_request=1, declared_body_bytes_per_request=4,
                      all_test_sockets_closed=all(connection.fileno() == -1 for connection in connections),
                      deadline_triggered=expired.is_set(),
                      upstream_not_reached_basis="proxy_request_buffering on; every request body remained 1/4 bytes")
        report["passed"] = (holds == 10 and first_response == 429
                            and connection_rejections == 1 and rate_rejections == 0
                            and report["all_test_sockets_closed"] and not expired.is_set())
    except Exception as error:
        report["error_type"] = type(error).__name__
        if isinstance(error, RuntimeError):
            report["bounded_failure_reason"] = str(error)
    finally:
        if timer:
            timer.cancel()
        close_all()
        report["all_test_sockets_closed"] = all(connection.fileno() == -1 for connection in connections)
        if started is not None:
            report["total_check_elapsed_seconds"] = round(time.monotonic() - started, 4)
    print(json.dumps(report, indent=2))
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
