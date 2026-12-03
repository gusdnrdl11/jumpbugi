"""Apply only the approved offline analytics backend to the existing Oracle app.

Send via SSH stdin to the existing app venv as root, prefixed by PAYLOAD_B64.
The JSON payload contains reviewed source bytes, old LF hashes, one fresh verified
backup directory/report hash and protected-policy hash/metadata baselines. No secrets
belong in the payload. This tool never changes environment/systemd/nginx/firewall
files and never restores or deletes database data. Only jumpbugi is restarted.
"""
import ast
import base64
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shlex
import shutil
import stat
import subprocess
import sys
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

ORIGIN = "https://gusdnrdl11.github.io"
ENVIRONMENT = Path("/etc/jumpbugi/backend.env")
RELEASES = Path("/opt/jumpbugi-beta")
BACKUPS = Path("/var/backups/jumpbugi")
LATCH = Path("/var/lib/dev-lab-guard/blocked")
MIN_FREE = 1_000_000_000
BACKUP_MAX_AGE = 3600
TABLES = {"players": "player_id", "runs": "run_id", "player_credentials": "player_id", "run_starts": "run_id"}
CRITICAL = ("nginx.service", "postgresql@16-main.service", "ssh.service")
ACTIVE = ("jumpbugi.service", *CRITICAL, "vnstat.service", "dev-lab-guard.timer",
          "dev-lab-monitor.timer", "jumpbugi-backup.timer")
POLICIES = (
    "/etc/jumpbugi/backend.env", "/etc/jumpbugi/guard.env", "/usr/local/sbin/dev-lab-guard.py",
    "/usr/local/libexec/jumpbugi/traffic_guard.py", "/usr/local/libexec/jumpbugi/database_backup.py",
    "/home/ubuntu/server-monitor/monitor.py", "/etc/vnstat.conf", "/etc/nginx/nginx.conf",
    "/etc/nginx/conf.d/jumpbugi-limits.conf", "/etc/nginx/sites-available/jumpbugi",
    "/etc/iptables/rules.v4", "/etc/iptables/rules.v6", "/etc/systemd/system/jumpbugi.service",
    "/etc/systemd/system/dev-lab-guard.service", "/etc/systemd/system/dev-lab-guard-failure.service",
    "/etc/systemd/system/dev-lab-guard.timer", "/etc/systemd/system/dev-lab-monitor.service",
    "/etc/systemd/system/dev-lab-monitor.timer", "/etc/systemd/system/jumpbugi-backup.service",
    "/etc/systemd/system/jumpbugi-backup.timer",
)
POLICY_DIRECTORIES = ("/etc/systemd/system/jumpbugi.service.d", "/etc/systemd/system/nginx.service.d",
                      "/etc/letsencrypt/renewal-hooks/deploy")
MARKER = "-- Offline analytics is deliberately separate"
SHA = re.compile(r"[0-9a-f]{64}")
POLICY_MODE = re.compile(r"0o[0-7]{3,4}")


def require(condition, message="Deployment safety check failed"):
    if not condition:
        raise RuntimeError(message)


def digest_bytes(body):
    return hashlib.sha256(body).hexdigest()


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def lf_digest(body):
    return digest_bytes(body.replace(b"\r\n", b"\n"))


def canonical_name(value, parent):
    require(isinstance(value, str) and "\\" not in value)
    path = PurePosixPath(value)
    require(path.is_absolute() and ".." not in path.parts and str(path) == value)
    require(path.parent == PurePosixPath(parent))
    return value


def sql_without_comments(text):
    require("/*" not in text and "*/" not in text, "Unreviewed SQL comment form")
    return re.sub(r"(?m)--[^\n]*", "", text).strip()


def verify_migration_shape(schema, migration):
    require(schema.count(MARKER) == migration.count(MARKER) == 1)
    addition = (MARKER + schema.split(MARKER, 1)[1]).strip()
    require(migration.count(addition) == 1, "Migration/source DDL must match exactly")
    prefix, suffix = migration.split(addition, 1)
    require(sql_without_comments(suffix) ==
            "GRANT SELECT ON TABLE public.play_analysis TO jumpbugi_analytics_ro;\nCOMMIT;",
            "Only the approved view SELECT grant may follow new DDL")
    require("current_database() <> 'jumpbugi'" in prefix and "SET LOCAL ROLE jumpbugi" in prefix)
    prefix_tokens = re.sub(r"'(?:''|[^'])*'", "''", sql_without_comments(prefix))
    require(not re.search(r"\b(GRANT|REVOKE|INSERT|UPDATE|DELETE|TRUNCATE|DROP|ALTER|CREATE|CALL|EXECUTE|COPY)\b",
                          prefix_tokens, re.IGNORECASE),
            "Unreviewed operation in migration preflight")
    statements = [value.strip() for value in sql_without_comments(addition).split(";") if value.strip()]
    prefixes = ("CREATE TABLE IF NOT EXISTS run_ingest_registry (",
                "CREATE TABLE IF NOT EXISTS offline_analysis_runs (",
                "CREATE INDEX IF NOT EXISTS offline_analysis_player_history",
                "CREATE INDEX IF NOT EXISTS offline_analysis_received",
                "CREATE OR REPLACE VIEW play_analysis AS")
    require(len(statements) == len(prefixes)
            and all(statement.startswith(expected) for statement, expected in zip(statements, prefixes)),
            "Only the approved new tables/indexes/view may be created")
    require(not re.search(r"(?im)^\s*(DROP|TRUNCATE|DELETE|UPDATE|ALTER|GRANT|REVOKE|INSERT)\b", addition))


def decode_payload(encoded):
    require(isinstance(encoded, str) and 0 < len(encoded) <= 2_000_000)
    value = json.loads(base64.b64decode(encoded, validate=True))
    require(isinstance(value, dict) and set(value) == {
        "files", "expected_prior_lf_sha256", "backup_directory", "backup_verification_sha256",
        "policy_sha256", "policy_metadata"})
    require(set(value["files"]) == {"main.py", "schema.sql", "migration.sql"})
    files = {name: base64.b64decode(body, validate=True) for name, body in value["files"].items()}
    require(all(0 < len(body) <= 300_000 and b"\x00" not in body for body in files.values()))
    require(set(value["expected_prior_lf_sha256"]) == {"main.py", "schema.sql"})
    require(all(isinstance(sha, str) and SHA.fullmatch(sha) for sha in value["expected_prior_lf_sha256"].values()))
    require(isinstance(value["backup_verification_sha256"], str) and SHA.fullmatch(value["backup_verification_sha256"]))
    canonical_name(value["backup_directory"], str(BACKUPS))
    require(re.fullmatch(r"verified-\d{8}T\d{6}Z-[0-9a-f]{32}", PurePosixPath(value["backup_directory"]).name))
    require(isinstance(value["policy_sha256"], dict) and len(value["policy_sha256"]) <= 64)
    require(all(isinstance(path, str) and (sha is None or isinstance(sha, str) and SHA.fullmatch(sha))
                for path, sha in value["policy_sha256"].items()))
    require(isinstance(value["policy_metadata"], dict)
            and set(value["policy_metadata"]) == set(value["policy_sha256"]))
    for path, info in value["policy_metadata"].items():
        if value["policy_sha256"][path] is None:
            require(info is None)
        else:
            require(isinstance(info, dict) and set(info) == {"uid", "gid", "mode"})
            require(all(type(info[key]) is int and info[key] >= 0 for key in ("uid", "gid")))
            require(isinstance(info["mode"], str) and POLICY_MODE.fullmatch(info["mode"]))
    ast.parse(files["main.py"].decode("utf-8"))
    schema = files["schema.sql"].decode("utf-8").replace("\r\n", "\n")
    migration = files["migration.sql"].decode("utf-8").replace("\r\n", "\n")
    verify_migration_shape(schema, migration)
    value["decoded_files"] = files
    return value


def sql_without_psql_meta(body):
    lines = body.decode("utf-8").splitlines()
    require(lines.count("\\set ON_ERROR_STOP on") == 1)
    require(all(not line.lstrip().startswith("\\") or line == "\\set ON_ERROR_STOP on" for line in lines))
    return "\n".join(line for line in lines if line != "\\set ON_ERROR_STOP on") + "\n"


def root_path(path, *, directory=False, private=False):
    require(path.is_absolute() and path.resolve(strict=True) == path, "Canonical non-symlink path required")
    info = path.lstat()
    require(info.st_uid == 0 and not info.st_mode & 0o022, "Root-owned protected path required")
    require(stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode))
    if private:
        require(stat.S_IMODE(info.st_mode) == (0o700 if directory else 0o600))
    return info


def verify_backup_report(report, directory):
    restore = report.get("restore", {})
    require(report.get("status") == "ok" and report.get("backup_directory") == str(directory))
    before = report.get("live_counts_before")
    require(isinstance(before, dict) and set(before) == {"players", "runs"}
            and all(type(number) is int and number >= 0 for number in before.values()))
    require(before == report.get("live_counts_after"))
    require(report.get("service_identities_unchanged") is True)
    require(restore.get("status") == "ok" and restore.get("sha256_verified") is True
            and restore.get("identity_checked_before_drop") is True and restore.get("temporary_database_deleted") is True,
            "Verified isolated restore is required")
    restored_counts = restore.get("public_table_counts")
    require(isinstance(restored_counts, dict)
            and all(restored_counts.get(table) == number for table, number in before.items()),
            "Restored counts must match the live backup baseline")
    archive_path = report.get("database_archive", {}).get("path")
    require(isinstance(archive_path, str)
            and restore.get("archive") in {archive_path, PurePosixPath(archive_path).name},
            "Restore verification must identify the same database archive")


def verify_backup(payload):
    directory = Path(payload["backup_directory"])
    root_path(BACKUPS, directory=True, private=True)
    root_path(directory, directory=True, private=True)
    evidence = directory / "verification.json"
    info = root_path(evidence, private=True)
    require(0 <= time.time() - info.st_mtime <= BACKUP_MAX_AGE, "A freshly verified backup is required")
    require(digest(evidence) == payload["backup_verification_sha256"])
    report = json.loads(evidence.read_text(encoding="utf-8"))
    verify_backup_report(report, directory)
    for key in ("configuration_archive", "database_archive"):
        item = report[key]
        archive = Path(item["path"])
        require(archive.is_relative_to(directory) and archive != directory)
        root_path(archive, private=True)
        require(SHA.fullmatch(item["sha256"]) and digest(archive) == item["sha256"])
    require(shutil.disk_usage(directory).free >= MIN_FREE)
    return directory


def command(arguments):
    # Call sites below are fixed systemctl show/restart/stop operations only.
    result = subprocess.run(arguments, capture_output=True, text=True, timeout=45,
                            env={**os.environ, "LC_ALL": "C"})
    require(result.returncode == 0, "Approved service operation failed")
    return result.stdout


def services():
    result = {}
    for name in ACTIVE:
        raw = command(["systemctl", "show", name, "-p", "ActiveState", "-p", "MainPID",
                       "-p", "WorkingDirectory", "-p", "User", "-p", "Group"])
        result[name] = dict(line.split("=", 1) for line in raw.splitlines() if "=" in line)
    require(all(info.get("ActiveState") == "active" for info in result.values()))
    return result


def release_directory(info):
    raw = info["WorkingDirectory"]
    canonical_name(raw, str(RELEASES))
    require(info.get("User") == "ubuntu")
    directory = Path(raw)
    root_path(RELEASES, directory=True)
    root_path(directory, directory=True)
    root_path(directory / "server", directory=True)
    return directory


def policy_snapshot():
    paths = {Path(name) for name in POLICIES}
    for raw in POLICY_DIRECTORIES:
        directory = Path(raw)
        if directory.exists():
            root_path(directory, directory=True)
            paths.update(path for path in directory.iterdir() if path.suffix in {".conf", ".sh"})
    hashes, metadata = {}, {}
    for path in sorted(paths):
        if path.exists() or path.is_symlink():
            # The existing monitor is deliberately ubuntu-owned. Preserve its
            # reviewed identity/mode rather than changing operational policies
            # merely to satisfy a blanket root-ownership assumption.
            require(path.is_absolute() and path.resolve(strict=True) == path)
            before = path.lstat()
            require(stat.S_ISREG(before.st_mode) and not stat.S_ISLNK(before.st_mode))
            hashes[str(path)] = digest(path)
            after = path.lstat()
            require(all(getattr(before, key) == getattr(after, key)
                        for key in ("st_dev", "st_ino", "st_mode", "st_uid", "st_gid", "st_size", "st_mtime_ns")))
            metadata[str(path)] = {"uid": before.st_uid, "gid": before.st_gid,
                                   "mode": oct(stat.S_IMODE(before.st_mode))}
        else:
            hashes[str(path)] = metadata[str(path)] = None
    return hashes, metadata


def verify_policies(payload):
    hashes, metadata = policy_snapshot()
    require(hashes == payload["policy_sha256"] and metadata == payload["policy_metadata"],
            "Protected policy content or metadata baseline changed")


def existing_schema_compatible(candidate, original):
    candidate = candidate.decode("utf-8").replace("\r\n", "\n")
    original = original.decode("utf-8").replace("\r\n", "\n")
    return candidate.count(MARKER) == 1 and candidate.split(MARKER, 1)[0].strip() == original.strip()


def private_database_url():
    root_path(ENVIRONMENT, private=True)
    fields = {}
    for line in ENVIRONMENT.read_text(encoding="utf-8").splitlines():
        key, separator, value = line.partition("=")
        if separator and key.strip() in {"DATABASE_URL", "JUMPBUGI_PUBLIC", "JUMPBUGI_ALLOWED_ORIGINS"}:
            require(key.strip() not in fields)
            parts = shlex.split(value, comments=True)
            require(len(parts) == 1)
            fields[key.strip()] = parts[0]
    require(fields.get("JUMPBUGI_PUBLIC") == "1" and fields.get("JUMPBUGI_ALLOWED_ORIGINS") == ORIGIN)
    from psycopg.conninfo import conninfo_to_dict
    parsed = conninfo_to_dict(fields["DATABASE_URL"])
    require(parsed.get("host") in {"127.0.0.1", "localhost"} and parsed.get("port", "5432") == "5432"
            and parsed.get("dbname") == "jumpbugi" and parsed.get("user") == "jumpbugi")
    return fields["DATABASE_URL"]


def database_snapshot(url):
    import psycopg
    from psycopg import sql
    with psycopg.connect(url, connect_timeout=5,
            options="-c default_transaction_read_only=on -c statement_timeout=5000 -c lock_timeout=2000 -c timezone=UTC") as connection:
        connection.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        rows = {}
        for table, key in TABLES.items():
            cursor = connection.execute(sql.SQL("SELECT {}::text, row_to_json(t)::text FROM public.{} t ORDER BY {}").format(
                sql.Identifier(key), sql.Identifier(table), sql.Identifier(key)))
            rows[table] = {digest_bytes((table + ":" + identifier).encode()): digest_bytes(content.encode())
                           for identifier, content in cursor}
        roles = connection.execute(
            "SELECT rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls,"
            "rolconnlimit,md5(coalesce(rolconfig::text,'')) FROM pg_roles "
            "WHERE rolname IN ('jumpbugi','jumpbugi_analytics_ro') ORDER BY rolname").fetchall()
        memberships = connection.execute(
            "SELECT roleid,member,grantor,admin_option FROM pg_auth_members WHERE roleid IN "
            "(SELECT oid FROM pg_roles WHERE rolname IN ('jumpbugi','jumpbugi_analytics_ro')) OR member IN "
            "(SELECT oid FROM pg_roles WHERE rolname IN ('jumpbugi','jumpbugi_analytics_ro')) ORDER BY roleid,member,grantor").fetchall()
        acl = connection.execute(
            "SELECT c.relname,c.relowner,c.relacl::text FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace "
            "WHERE n.nspname='public' AND c.relname IN ('players','runs','player_credentials','run_starts') ORDER BY c.relname").fetchall()
        global_acl = connection.execute(
            "SELECT datdba,datacl::text FROM pg_database WHERE datname=current_database()").fetchall()
        schema_acl = connection.execute("SELECT nspowner,nspacl::text FROM pg_namespace WHERE nspname='public'").fetchall()
    return {"rows": rows, "roles": roles, "memberships": memberships, "acl": acl,
            "database_acl": global_acl, "schema_acl": schema_acl}


def existing_preserved(before, after):
    return all(all(after["rows"].get(table, {}).get(key) == value for key, value in rows.items())
               for table, rows in before["rows"].items())


def verify_objects(url):
    import psycopg
    with psycopg.connect(url, connect_timeout=5) as connection:
        connection.execute("SET TRANSACTION READ ONLY")
        owners = connection.execute(
            "SELECT c.relname,c.relkind,r.rolname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace "
            "JOIN pg_roles r ON r.oid=c.relowner WHERE n.nspname='public' "
            "AND c.relname IN ('run_ingest_registry','offline_analysis_runs','play_analysis') ORDER BY c.relname").fetchall()
        require(owners == [("offline_analysis_runs", "r", "jumpbugi"), ("play_analysis", "v", "jumpbugi"),
                           ("run_ingest_registry", "r", "jumpbugi")])
        allowed = connection.execute("SELECT has_table_privilege('jumpbugi_analytics_ro','public.play_analysis','SELECT')").fetchone()[0]
        require(allowed)
        for table in ("run_ingest_registry", "offline_analysis_runs", "play_analysis"):
            for operation in ("INSERT", "UPDATE", "DELETE", "TRUNCATE", "TRIGGER", "REFERENCES"):
                require(not connection.execute("SELECT has_table_privilege('jumpbugi_analytics_ro',%s,%s)",
                                                ("public." + table, operation)).fetchone()[0])
            if table != "play_analysis":
                require(not connection.execute("SELECT has_table_privilege('jumpbugi_analytics_ro',%s,'SELECT')",
                                                ("public." + table,)).fetchone()[0])
        counts = {table: connection.execute("SELECT count(*) FROM public." + table).fetchone()[0]
                  for table in ("run_ingest_registry", "offline_analysis_runs", "play_analysis")}
    return {"owners_expected": True, "reader_view_select_only": True, "counts": counts}


def offline_claims_empty(url):
    import psycopg
    with psycopg.connect(url, connect_timeout=5) as connection:
        connection.execute("SET TRANSACTION READ ONLY")
        for table in ("run_ingest_registry", "offline_analysis_runs"):
            if connection.execute("SELECT to_regclass(%s)", ("public." + table,)).fetchone()[0] is not None:
                suffix = " WHERE collection_mode='offline_unverified'" if table == "run_ingest_registry" else ""
                if connection.execute("SELECT count(*) FROM public." + table + suffix).fetchone()[0]:
                    return False
    return True


def atomic_source(path, body, info):
    temporary = path.with_name("." + path.name + ".offline-" + uuid4().hex)
    descriptor = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        with os.fdopen(descriptor, "wb") as stream:
            stream.write(body)
            stream.flush()
            os.fchown(stream.fileno(), info.st_uid, info.st_gid)
            os.fchmod(stream.fileno(), stat.S_IMODE(info.st_mode))
            os.fsync(stream.fileno())
        os.replace(temporary, path)
        parent = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(parent)
        finally:
            os.close(parent)
    finally:
        temporary.unlink(missing_ok=True)


def probe(path, *, origin=ORIGIN):
    request = Request("http://127.0.0.1:8000" + path, headers={"Origin": origin})
    try:
        response = urlopen(request, timeout=5)
    except HTTPError as error:
        response = error
    with response:
        return response.status, json.loads(response.read(8192)), response.headers


def verify_runtime(*, require_offline=True):
    for _ in range(30):
        try:
            status, health, headers = probe("/api/health")
            if status == 200:
                break
        except OSError:
            pass
        time.sleep(0.5)
    else:
        raise RuntimeError("Updated backend did not become healthy")
    require(health.get("status") == health.get("database") == "ok" and health.get("mode") == "public")
    if require_offline:
        require(health.get("api_version") == "0.2.0"
                and "offline_analysis_v1" in health.get("capabilities", []))
    require(headers.get("access-control-allow-origin") == ORIGIN)
    status, board, headers = probe("/api/leaderboard?limit=5")
    require(status == 200 and isinstance(board.get("items"), list) and headers.get("access-control-allow-origin") == ORIGIN)
    require(probe("/api/health", origin="https://invalid.example")[0] == 403)
    return {"health_020_and_capability" if require_offline else "prior_health_verified": True,
            "database_ok": True, "exact_cors": True,
            "leaderboard_read_ok": True, "foreign_origin_rejected": True}


def rollback_sources(url, paths, originals, information):
    # Freeze admissions BEFORE the offline-claims gate. Checking while the new
    # process is running would race with a last-second offline insert/claim and
    # could launch a registry-unaware old backend over protected records.
    command(["systemctl", "stop", "jumpbugi.service"])
    state = command(["systemctl", "show", "jumpbugi.service", "-p", "ActiveState", "-p", "MainPID"])
    state = dict(line.split("=", 1) for line in state.splitlines() if "=" in line)
    require(state.get("ActiveState") in {"inactive", "failed"} and state.get("MainPID") == "0",
            "Backend must be stopped before evaluating source rollback")
    require(offline_claims_empty(url), "Offline routes exist; registry-aware recovery is required")
    for name, path in paths.items():
        atomic_source(path, originals[name], information[name])
    if LATCH.exists() or LATCH.is_symlink():
        return "prior_sources_restored_service_stopped_guard_blocked"
    command(["systemctl", "restart", "jumpbugi.service"])
    verify_runtime(require_offline=False)
    return "prior_sources_restored_no_offline_claims_runtime_verified"


def write_private(path, value):
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
        json.dump(value, stream, indent=2, default=str)
        stream.write("\n")
        stream.flush()
        os.fsync(stream.fileno())


def main():
    require(os.name == "posix" and os.geteuid() == 0, "Existing app venv/root is required")
    os.umask(0o077)
    report = {"status": "failed", "stage": "payload", "database_restored": False,
              "database_rows_deleted": False, "paid_resources_created": False}
    backup = None
    originals, information, paths = {}, {}, {}
    sources_changed = False
    url = None
    try:
        payload = decode_payload(globals().get("PAYLOAD_B64"))
        report["stage"] = "preflight"
        backup = verify_backup(payload)
        require(not LATCH.exists() and not LATCH.is_symlink() and shutil.disk_usage("/").free >= MIN_FREE)
        before_services = services()
        directory = release_directory(before_services["jumpbugi.service"])
        verify_policies(payload)
        url = private_database_url()
        before = database_snapshot(url)
        report["before"] = before
        for name in ("main.py", "schema.sql"):
            path = directory / "server" / name
            information[name] = root_path(path)
            originals[name] = path.read_bytes()
            paths[name] = path
            require(lf_digest(originals[name]) == payload["expected_prior_lf_sha256"][name])
        require(existing_schema_compatible(payload["decoded_files"]["schema.sql"], originals["schema.sql"]),
                "Existing schema initialization changed")
        source_backup = backup / "offline-source-preimage"
        source_backup.mkdir(mode=0o700)
        for name, body in originals.items():
            descriptor = os.open(source_backup / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
            with os.fdopen(descriptor, "wb") as stream:
                stream.write(body)
                stream.flush()
                os.fsync(stream.fileno())
        report["source_backup"] = str(source_backup)
        report["working_directory"] = str(directory)
        report["stage"] = "additive_migration"
        import psycopg
        with psycopg.connect(url, connect_timeout=5, autocommit=True) as connection:
            connection.execute(sql_without_psql_meta(payload["decoded_files"]["migration.sql"]), prepare=False)
        report["migration_applied"] = True
        report["objects"] = verify_objects(url)
        verify_policies(payload)
        require(not LATCH.exists() and not LATCH.is_symlink())
        report["stage"] = "atomic_sources"
        for name in ("main.py", "schema.sql"):
            require(paths[name].read_bytes() == originals[name])
            atomic_source(paths[name], payload["decoded_files"][name], information[name])
            sources_changed = True
        report["stage"] = "restart_only_jumpbugi"
        command(["systemctl", "restart", "jumpbugi.service"])
        report["runtime"] = verify_runtime()
        report["stage"] = "postflight"
        after = database_snapshot(url)
        report["after"] = after
        require(existing_preserved(before, after), "Existing row changed or disappeared")
        require(all(before[key] == after[key] for key in ("roles", "memberships", "acl", "database_acl", "schema_acl")))
        verify_policies(payload)
        require(not LATCH.exists() and not LATCH.is_symlink())
        after_services = services()
        require(all(before_services[name]["MainPID"] == after_services[name]["MainPID"] for name in CRITICAL))
        app_before, app_after = before_services["jumpbugi.service"], after_services["jumpbugi.service"]
        require(app_after["WorkingDirectory"] == app_before["WorkingDirectory"] and app_after["User"] == app_before["User"]
                and app_after["Group"] == app_before["Group"] and app_after["MainPID"] != app_before["MainPID"])
        report.update(status="ok", stage="complete", existing_rows_preserved=True, roles_and_existing_acls_unchanged=True,
                      policy_files_unchanged=True, nginx_postgresql_ssh_pids_unchanged=True,
                      source_lf_sha256={name: lf_digest(path.read_bytes()) for name, path in paths.items()})
    except Exception as error:
        report["error_type"] = type(error).__name__
        if sources_changed:
            try:
                require(url is not None)
                report["source_rollback"] = rollback_sources(url, paths, originals, information)
            except Exception:
                # Retain registry-aware code and every new row. Never restore a
                # pre-feature binary when an offline route may already exist.
                report["source_rollback"] = "not_performed_guarded_recovery_required"
                report["backend_may_be_stopped_for_safety"] = True
        else:
            report["source_rollback"] = "not_needed_sources_unchanged"
    report["at_utc"] = datetime.now(timezone.utc).isoformat()
    if backup is not None:
        destination = backup / ("offline-apply-" + uuid4().hex + ".json")
        write_private(destination, report)
        report_path = str(destination)
    else:
        report_path = None
    public = {key: value for key, value in report.items() if key not in {"before", "after"}}
    public["private_report"] = report_path
    if "after" in report:
        public["table_counts_after"] = {table: len(rows) for table, rows in report["after"]["rows"].items()}
    print(json.dumps(public, indent=2))
    return 0 if report["status"] == "ok" else 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(json.dumps({"status": "failed", "error_type": type(error).__name__,
                          "database_restored": False, "database_rows_deleted": False}))
        sys.exit(1)
