"""Approved backup/restore step only; no service/firewall/API changes.

Run on Oracle as root with the existing app venv. The caller prepends
BACKUP_SOURCE_B64 with the repository database_backup.py, never secret values.
"""
import base64
from contextlib import redirect_stdout
from datetime import datetime, timezone
import hashlib
import io
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import types
from uuid import uuid4

import psycopg


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def counts(source):
    with psycopg.connect(source, connect_timeout=5) as connection:
        connection.execute("SET TRANSACTION READ ONLY")
        return {name: connection.execute("SELECT count(*) FROM " + name).fetchone()[0]
                for name in ("players", "runs")}


def services():
    result = {}
    for unit in ("nginx", "jumpbugi", "postgresql@16-main", "ssh"):
        read = subprocess.run(["systemctl", "show", unit, "-p", "MainPID", "-p", "ActiveState"],
                              capture_output=True, text=True, check=True, timeout=10)
        result[unit] = dict(line.split("=", 1) for line in read.stdout.splitlines() if "=" in line)
    return result


def main():
    if os.geteuid() != 0:
        raise RuntimeError("Root is required for the approved private backup step.")
    os.umask(0o077)
    private = {}
    for line in Path("/etc/jumpbugi/backend.env").read_text().splitlines():
        key, sep, value = line.partition("=")
        if sep and key.strip() == "DATABASE_URL":
            private[key.strip()] = shlex.split(value, comments=True)[0]
    source = private["DATABASE_URL"]
    before, active_before = counts(source), services()
    expected = globals().get('EXPECTED_BASELINE', {"players": 2, "runs": 3})
    if (not isinstance(expected, dict) or set(expected) != {'players', 'runs'}
            or any(type(value) is not int or value < 0 for value in expected.values()) or before != expected):
        raise RuntimeError("Live baseline changed; review before any backup operation.")
    base = Path("/var/backups/jumpbugi")
    base.mkdir(mode=0o700, parents=True, exist_ok=True)
    if base.is_symlink() or base.stat().st_mode & 0o077 or base.stat().st_uid != 0:
        raise RuntimeError("Backup parent must be private and root owned.")
    free_before = shutil.disk_usage(base).free
    if free_before < 1_000_000_000:
        raise RuntimeError("Insufficient disk headroom for the approved backup.")
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    directory = base / ("verified-" + stamp + "-" + uuid4().hex)
    directory.mkdir(mode=0o700)
    config = directory / "config.tar.gz"
    paths = ["etc/nginx", "etc/systemd/system/jumpbugi.service",
             "etc/systemd/system/jumpbugi.service.d", "etc/systemd/system/nginx.service.d",
             "etc/systemd/system/dev-lab-guard.service", "etc/systemd/system/dev-lab-guard.timer",
             "etc/systemd/system/dev-lab-monitor.service", "etc/systemd/system/dev-lab-monitor.timer",
             "usr/local/sbin/dev-lab-guard.py", "home/ubuntu/server-monitor/monitor.py",
             "etc/iptables", "etc/jumpbugi", "etc/letsencrypt"]
    optional = ["etc/systemd/system/dev-lab-guard-failure.service"]
    paths.extend(name for name in optional if (Path('/') / name).exists())
    process = subprocess.run(["tar", "-czf", str(config), "-C", "/", *paths],
                             stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, timeout=60)
    if process.returncode:
        raise RuntimeError("Private configuration archive could not be completed.")
    config.chmod(0o600)
    with config.open("rb") as stream:
        config_sha = hashlib.file_digest(stream, "sha256").hexdigest()
    # Validate that the configuration archive itself is readable without exposing names/contents.
    check = subprocess.run(["tar", "-tzf", str(config)], capture_output=True, timeout=30)
    if check.returncode:
        raise RuntimeError("Configuration archive integrity check failed.")
    module = types.ModuleType("approved_backup_tool")
    exec(compile(base64.b64decode(BACKUP_SOURCE_B64), "database_backup.py", "exec"), module.__dict__)
    module.DIRECTORY = directory / "database"
    os.environ["DATABASE_URL"] = source
    with redirect_stdout(io.StringIO()):
        module.backup()
    archives = list(module.DIRECTORY.glob("*.dump"))
    if len(archives) != 1:
        raise RuntimeError("Unexpected backup archive count.")
    dump = archives[0]
    evidence = io.StringIO()
    with redirect_stdout(evidence):
        module.verify(dump)
    restore = json.loads(evidence.getvalue())
    after, active_after = counts(source), services()
    if after != before or active_after != active_before:
        raise RuntimeError("Live counts or service identities changed; inspect before continuing.")
    if digest(config) != config_sha:
        raise RuntimeError("Configuration archive checksum changed during verification.")
    report = {
        "status": "ok", "backup_directory": str(directory),
        "configuration_archive": {"path": str(config), "bytes": config.stat().st_size,
                                  "mode": oct(config.stat().st_mode & 0o777), "sha256": config_sha},
        "database_archive": {"path": str(dump), "bytes": dump.stat().st_size,
                             "mode": oct(dump.stat().st_mode & 0o777), "sha256": digest(dump)},
        "disk_free_before_bytes": free_before, "disk_free_after_bytes": shutil.disk_usage(base).free,
        "live_counts_before": before, "live_counts_after": after,
        "service_identities_unchanged": True, "restore": restore,
        "new_cloud_resources_created": False,
    }
    (directory / "verification.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(json.dumps({"status": "failed", "error_type": type(error).__name__,
                          "detail": "Private backup check failed; no secrets printed. Inspect owned artifacts before retry."}))
        sys.exit(1)
