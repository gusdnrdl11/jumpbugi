"""Read-only Oracle release, data-preservation and backup evidence.

Pipe through SSH stdin to the existing app venv as root. This tool only reads
files, systemd properties and one PostgreSQL REPEATABLE READ / READ ONLY snapshot.
It never starts services, creates backups, restores/deletes data or prints DSNs,
environment values, raw diagnostic errors, UUIDs, credentials or player rows.
Row fingerprints are private audit evidence; keep the JSON report out of Git.
"""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import stat
import subprocess
import sys


EXPECTED_ORIGIN = "https://gusdnrdl11.github.io"
ENVIRONMENT = Path("/etc/jumpbugi/backend.env")
BACKUPS = Path("/var/lib/jumpbugi-backups")
TABLES = {"players": "player_id", "runs": "run_id",
          "player_credentials": "player_id", "run_starts": "run_id"}
ANALYSIS_TABLES = {"offline_analysis_runs": "run_id", "run_ingest_registry": "run_id",
                   "play_analysis": "run_id"}
UNITS = (
    "jumpbugi.service", "nginx.service", "postgresql@16-main.service",
    "ssh.service", "vnstat.service", "dev-lab-guard.timer",
    "dev-lab-guard.service", "dev-lab-monitor.timer",
    "jumpbugi-backup.timer", "jumpbugi-backup.service",
    "snap.certbot.renew.timer",
)
POLICIES = (
    "/etc/jumpbugi/backend.env", "/etc/jumpbugi/guard.env",
    "/usr/local/sbin/dev-lab-guard.py",
    "/usr/local/libexec/jumpbugi/traffic_guard.py",
    "/usr/local/libexec/jumpbugi/database_backup.py",
    "/home/ubuntu/server-monitor/monitor.py", "/etc/vnstat.conf",
    "/etc/nginx/nginx.conf", "/etc/nginx/conf.d/jumpbugi-limits.conf",
    "/etc/nginx/sites-available/jumpbugi", "/etc/iptables/rules.v4",
    "/etc/iptables/rules.v6", "/etc/systemd/system/jumpbugi.service",
    "/etc/systemd/system/dev-lab-guard.service",
    "/etc/systemd/system/dev-lab-guard-failure.service",
    "/etc/systemd/system/dev-lab-guard.timer",
    "/etc/systemd/system/dev-lab-monitor.service",
    "/etc/systemd/system/dev-lab-monitor.timer",
    "/etc/systemd/system/jumpbugi-backup.service",
    "/etc/systemd/system/jumpbugi-backup.timer",
)
POLICY_DIRECTORIES = (
    "/etc/systemd/system/jumpbugi.service.d",
    "/etc/systemd/system/nginx.service.d",
    "/etc/letsencrypt/renewal-hooks/deploy",
)
ARCHIVE_NAME = re.compile(r"jumpbugi-\d{8}T\d{6}Z-[0-9a-f]{32}\.dump")


def probe(function):
    try:
        return function()
    except Exception as error:
        # Exception messages and subprocess diagnostics may contain secrets.
        return {"available": False, "error_type": type(error).__name__}


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def metadata(path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return {"exists": False}
    return {"exists": True, "regular_file": stat.S_ISREG(info.st_mode),
            "directory": stat.S_ISDIR(info.st_mode),
            "symlink": stat.S_ISLNK(info.st_mode), "mode": oct(stat.S_IMODE(info.st_mode)),
            "uid": info.st_uid, "gid": info.st_gid, "bytes": info.st_size}


def fingerprint(path):
    result = metadata(path)
    if result.get("regular_file"):
        result["sha256"] = sha256(path)
    return result


def private_environment():
    result = {}
    for line in ENVIRONMENT.read_text(encoding="utf-8").splitlines():
        key, separator, value = line.partition("=")
        if separator and key.strip() in {
                "DATABASE_URL", "JUMPBUGI_PUBLIC", "JUMPBUGI_ALLOWED_ORIGINS"}:
            if key.strip() in result:
                raise ValueError("Duplicate private assignment")
            pieces = shlex.split(value, comments=True)
            if len(pieces) != 1:
                raise ValueError("Unsupported private assignment")
            result[key.strip()] = pieces[0]
    return result


def public_configuration(environment):
    origins = [value.strip() for value in
               environment.get("JUMPBUGI_ALLOWED_ORIGINS", "").split(",") if value.strip()]
    exact = origins == [EXPECTED_ORIGIN]
    return {"public_mode": environment.get("JUMPBUGI_PUBLIC") == "1",
            "database_setting_present": bool(environment.get("DATABASE_URL")),
            "expected_origin": EXPECTED_ORIGIN,
            "allowed_origins_match_exactly": exact,
            "allowed_origin_count": len(origins)}


def service_properties(unit):
    properties = ("LoadState", "ActiveState", "SubState", "UnitFileState", "MainPID",
                  "Result", "ExecMainStatus", "WorkingDirectory", "User", "Group",
                  "NextElapseUSecRealtime", "LastTriggerUSec", "ExecMainStartTimestamp")
    process = subprocess.run(
        ["systemctl", "show", unit, *["--property=" + name for name in properties]],
        capture_output=True, text=True, timeout=10, check=False,
        env={**os.environ, "LC_ALL": "C"})
    if process.returncode:
        return {"available": False, "exit_code": process.returncode}
    values = dict(line.split("=", 1) for line in process.stdout.splitlines() if "=" in line)
    return {key: value for key, value in values.items() if key in properties}


def deployed_sources(services):
    directory = services["jumpbugi.service"].get("WorkingDirectory", "")
    if (not directory.startswith("/opt/jumpbugi-beta/")
            and directory != "/home/ubuntu/projects/jumpbugi/jumpbugi"):
        return {"available": False, "working_directory_expected": False}
    result = {"working_directory": directory, "files": {}}
    for name in ("server/main.py", "server/schema.sql"):
        path = Path(directory) / name
        info = fingerprint(path)
        if info.get("regular_file"):
            body = path.read_bytes().replace(b"\r\n", b"\n")
            info["sha256_lf"] = hashlib.sha256(body).hexdigest()
        result["files"][name] = info
    return result


def policy_fingerprints():
    paths = {Path(name) for name in POLICIES}
    for name in POLICY_DIRECTORIES:
        directory = Path(name)
        if directory.is_dir() and not directory.is_symlink():
            paths.update(path for path in directory.iterdir() if path.suffix in {".conf", ".sh"})
    return {str(path): probe(lambda path=path: fingerprint(path))
            for path in sorted(paths, key=str)}


def database_snapshot(environment):
    import psycopg
    from psycopg import sql

    with psycopg.connect(
            environment["DATABASE_URL"], connect_timeout=5,
            options="-c default_transaction_read_only=on -c statement_timeout=5000 "
                    "-c lock_timeout=2000 -c timezone=UTC") as connection:
        connection.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        result = {"available": True, "server_version_num": connection.info.server_version,
                  "read_only": connection.execute("SHOW transaction_read_only").fetchone()[0],
                  "isolation": connection.execute("SHOW transaction_isolation").fetchone()[0],
                  "tables": {}}
        present_analysis = {name: primary for name, primary in ANALYSIS_TABLES.items()
                            if connection.execute('SELECT to_regclass(%s)', ('public.' + name,)).fetchone()[0]}
        result['analysis_objects_complete'] = len(present_analysis) == len(ANALYSIS_TABLES)
        for table, primary in {**TABLES, **present_analysis}.items():
            cursor = connection.execute(sql.SQL(
                "SELECT {primary}::text, row_to_json(t)::text FROM public.{table} AS t "
                "ORDER BY {primary}").format(primary=sql.Identifier(primary), table=sql.Identifier(table)))
            rows = {}
            digest = hashlib.sha256()
            for identifier, content in cursor:
                key = hashlib.sha256((table + ":" + identifier).encode("utf-8")).hexdigest()
                value = hashlib.sha256(content.encode("utf-8")).hexdigest()
                rows[key] = value
                digest.update((key + ":" + value + "\n").encode("ascii"))
            result["tables"][table] = {"count": len(rows), "sha256": digest.hexdigest(),
                                         "row_fingerprints": rows}
        return result


def latest_backup():
    result = {"directory": metadata(BACKUPS), "backup_started": False,
              "restoration_performed": False, "files_deleted": False}
    if not result["directory"].get("directory") or result["directory"].get("symlink"):
        return result
    result["free_bytes"] = shutil.disk_usage(BACKUPS).free
    archives = sorted((path for path in BACKUPS.iterdir() if ARCHIVE_NAME.fullmatch(path.name)),
                      key=lambda path: path.name, reverse=True)
    result["archive_count"] = len(archives)
    if not archives:
        return result
    archive = archives[0]
    manifest = archive.with_suffix(".json")
    result["latest_archive_name"] = archive.name
    result["archive"] = fingerprint(archive)
    result["manifest"] = fingerprint(manifest)
    if not (result["archive"].get("regular_file") and result["manifest"].get("regular_file")):
        result["verified_managed_pair"] = False
        return result
    data = json.loads(manifest.read_text(encoding="utf-8"))
    counts = data.get("public_table_counts", {})
    result["manifest_table_counts"] = {
        name: value for name, value in counts.items()
        if name in TABLES and type(value) is int and value >= 0} if isinstance(counts, dict) else {}
    result["verified_managed_pair"] = (
        data.get("managed_by") == "jumpbugi.database_backup.v1"
        and data.get("archive") == archive.name
        and data.get("compression") == "gzip:6"
        and data.get("integrity_verified") is True
        and data.get("sha256") == result["archive"]["sha256"])
    return result


def main():
    if os.name != "posix" or os.geteuid() != 0:
        raise RuntimeError("Read-only audit requires the existing app venv as root")
    environment = private_environment()
    services = {unit: probe(lambda unit=unit: service_properties(unit)) for unit in UNITS}
    report = {"at_utc": datetime.now(timezone.utc).isoformat(), "read_only": True,
              "public_configuration": public_configuration(environment), "services": services,
              "deployed_sources": probe(lambda: deployed_sources(services)),
              "policy_files": probe(policy_fingerprints),
              "guard_latch": probe(lambda: fingerprint(Path("/var/lib/dev-lab-guard/blocked"))),
              "database": probe(lambda: database_snapshot(environment)),
              "backups": probe(latest_backup)}
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report["database"].get("available") else 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(json.dumps({"audit_failed": True, "error_type": type(error).__name__, "read_only": True}))
        sys.exit(1)
