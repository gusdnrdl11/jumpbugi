"""Private custom-format dump and isolated restore verification for PostgreSQL 16.

backup: existing app venv + DATABASE_URL from a root-owned EnvironmentFile.
verify ARCHIVE: root or postgres; local peer admin; creates/drops ONLY a fresh
jumpbugi_restore_check_<uuid> database, and never restores into the live DB.
"""
from __future__ import annotations

import argparse
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import uuid


DIRECTORY = Path('/var/lib/jumpbugi-backups')
PG_BIN = Path('/usr/lib/postgresql/16/bin')
MANAGED_BY = 'jumpbugi.database_backup.v1'
MIN_FREE_BYTES = 1_000_000_000
RETENTION_DAYS = 7
MIN_BACKUPS = 2
ARCHIVE_NAME = re.compile(r'jumpbugi-(\d{8}T\d{6}Z)-[0-9a-f]{32}\.dump')


def safe_environment():
    # Avoid inherited libpq settings that could redirect the restore admin client.
    return {key: value for key, value in os.environ.items()
            if not key.startswith('PG') and key != 'DATABASE_URL'}


def checked_run(arguments, **options):
    result = subprocess.run(arguments, check=False, stderr=subprocess.PIPE, **options)
    if result.returncode:
        # Do not print stderr: libpq diagnostics can include connection metadata.
        raise RuntimeError('PostgreSQL utility failed; inspect private server diagnostics.')
    return result


def sync_directory():
    if os.name == 'posix':
        descriptor = os.open(DIRECTORY, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(descriptor)
        finally:
            os.close(descriptor)


def check_free_space():
    free = shutil.disk_usage(DIRECTORY).free
    if free < MIN_FREE_BYTES:
        raise RuntimeError('Less than 1 GB free; resolve backup capacity before retrying.')
    return free


@contextmanager
def backup_lock():
    import fcntl  # The deployed backup job runs on Linux.

    descriptor = os.open(DIRECTORY / '.backup.lock',
                         os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(descriptor, 'a') as lock:
        if not stat.S_ISREG(os.fstat(lock.fileno()).st_mode):
            raise RuntimeError('Backup lock must be a regular file.')
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def atomic_manifest(path, manifest):
    temporary = path.with_suffix('.json.partial')
    try:
        with temporary.open('x', encoding='utf-8') as stream:
            json.dump(manifest, stream, indent=2)
            stream.write('\n')
            stream.flush()
            os.fsync(stream.fileno())
        temporary.chmod(0o600)
        temporary.replace(path)
        sync_directory()
    finally:
        temporary.unlink(missing_ok=True)


def valid_managed_backup(archive):
    """Return a verified managed pair; preserve all unknown or damaged files."""
    archive = Path(archive)
    match = ARCHIVE_NAME.fullmatch(archive.name)
    manifest_path = archive.with_suffix('.json')
    try:
        if (not match or archive.parent.resolve() != DIRECTORY.resolve()
                or archive.is_symlink() or manifest_path.is_symlink()
                or not stat.S_ISREG(archive.stat().st_mode)
                or not stat.S_ISREG(manifest_path.stat().st_mode)):
            return None
        manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
        if (manifest.get('managed_by') != MANAGED_BY
                or manifest.get('archive') != archive.name
                or manifest.get('integrity_verified') is not True
                or manifest.get('compression') != 'gzip:6'
                or not re.fullmatch(r'[0-9a-f]{64}', manifest.get('sha256', ''))):
            return None
        created = datetime.fromisoformat(manifest['created_at'])
        if (created.utcoffset() != timedelta(0)
                or created.strftime('%Y%m%dT%H%M%SZ') != match.group(1)):
            return None
        counts = manifest.get('public_table_counts')
        if not isinstance(counts, dict) or not counts or any(
                not isinstance(name, str) or isinstance(value, bool)
                or not isinstance(value, int) or value < 0 for name, value in counts.items()):
            return None
        with archive.open('rb') as stream:
            checksum = hashlib.file_digest(stream, 'sha256').hexdigest()
        return (created, manifest) if checksum == manifest['sha256'] else None
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        return None


def prune_backups(now):
    """Run under backup_lock only AFTER a new backup passes all integrity checks.

    Only direct, regular, verified managed pairs in DIRECTORY are eligible.
    Never inspect or delete the earlier /var/backups/jumpbugi/verified-* backups.
    """
    if now.tzinfo is None:
        raise ValueError('Retention requires a timezone-aware current time.')
    pairs = []
    for archive in DIRECTORY.iterdir():
        verified = valid_managed_backup(archive)
        if verified and verified[0] <= now:
            pairs.append((verified[0], archive))
    pairs.sort(key=lambda item: (item[0], item[1].name), reverse=True)
    cutoff = now - timedelta(days=RETENTION_DAYS)
    deleted = 0
    for created, archive in pairs[MIN_BACKUPS:]:
        if created < cutoff and valid_managed_backup(archive):
            archive.unlink()
            archive.with_suffix('.json').unlink()
            deleted += 1
    if deleted:
        sync_directory()
    return {'deleted': deleted, 'retained': len(pairs) - deleted}


def backup():
    stage = 'preflight'
    try:
        import psycopg
        from psycopg import sql
        from psycopg.conninfo import conninfo_to_dict

        source = os.environ.get('DATABASE_URL')
        if not source:
            raise RuntimeError('DATABASE_URL must be supplied by the service environment.')
        params = conninfo_to_dict(source)
        mapping = {'host': 'PGHOST', 'hostaddr': 'PGHOSTADDR', 'port': 'PGPORT',
                   'dbname': 'PGDATABASE', 'user': 'PGUSER', 'password': 'PGPASSWORD',
                   'sslmode': 'PGSSLMODE', 'sslrootcert': 'PGSSLROOTCERT',
                   'sslcert': 'PGSSLCERT', 'sslkey': 'PGSSLKEY', 'options': 'PGOPTIONS',
                   'connect_timeout': 'PGCONNECT_TIMEOUT', 'passfile': 'PGPASSFILE',
                   'channel_binding': 'PGCHANNELBINDING', 'service': 'PGSERVICE'}
        if params.keys() - mapping.keys():
            raise RuntimeError('Review unsupported libpq connection options before backup.')
        environment = safe_environment()
        environment.update({mapping[key]: value for key, value in params.items()})
        environment.setdefault('PGCONNECT_TIMEOUT', '5')
        os.umask(0o077)
        DIRECTORY.mkdir(mode=0o700, parents=True, exist_ok=True)
        if (DIRECTORY.is_symlink() or not DIRECTORY.is_dir()
                or DIRECTORY.stat().st_mode & 0o077):
            raise RuntimeError('Backup directory must be a private, nonsymlink directory.')
        stage = 'lock'
        with backup_lock():
            stage = 'free_space'
            check_free_space()
            created = datetime.now(timezone.utc)
            stamp = created.strftime('%Y%m%dT%H%M%SZ')
            archive = DIRECTORY / f'jumpbugi-{stamp}-{uuid.uuid4().hex}.dump'
            partial = archive.with_suffix('.partial')
            completed = False
            try:
                stage = 'snapshot'
                with psycopg.connect(source, connect_timeout=5) as connection:
                    connection.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
                    connection.execute("SET LOCAL statement_timeout = '30s'")
                    snapshot = connection.execute('SELECT pg_export_snapshot()').fetchone()[0]
                    tables = connection.execute(
                        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename"
                    ).fetchall()
                    counts = {name: connection.execute(sql.SQL('SELECT count(*) FROM public.{}').format(
                        sql.Identifier(name))).fetchone()[0] for (name,) in tables}
                    # Keep the exporter transaction open until pg_dump exits.
                    stage = 'dump'
                    checked_run([str(PG_BIN / 'pg_dump'), '--format=custom', '--compress=gzip:6',
                                 '--no-owner', '--no-privileges', '--lock-wait-timeout=10s',
                                 '--snapshot', snapshot, '--file', str(partial)],
                                env=environment, stdout=subprocess.DEVNULL, timeout=240)
                stage = 'integrity'
                partial.chmod(0o600)
                with partial.open('rb+') as stream:
                    checksum = hashlib.file_digest(stream, 'sha256').hexdigest()
                    os.fsync(stream.fileno())
                checked_run([str(PG_BIN / 'pg_restore'), '--list', str(partial)],
                            env=safe_environment(), stdout=subprocess.DEVNULL, timeout=30)
                # Read/decompress the whole archive without connecting to any DB.
                # Listing its table of contents alone does not read table data.
                checked_run([str(PG_BIN / 'pg_restore'), '--file', os.devnull, str(partial)],
                            env=safe_environment(), stdout=subprocess.DEVNULL, timeout=240)
                stage = 'free_space'
                free = check_free_space()
                stage = 'manifest'
                partial.replace(archive)
                manifest = {'managed_by': MANAGED_BY, 'created_at': created.isoformat(),
                            'archive': archive.name, 'sha256': checksum,
                            'compression': 'gzip:6', 'integrity_verified': True,
                            'public_table_counts': counts}
                atomic_manifest(archive.with_suffix('.json'), manifest)
                if valid_managed_backup(archive) is None:
                    raise RuntimeError('Published backup and manifest integrity check failed.')
                completed = True
                stage = 'retention'
                retention = prune_backups(datetime.now(timezone.utc))
                # No DSN, passwords, token hashes, table names or row contents.
                print(json.dumps({'event': 'backup', 'backup': archive.name, 'tables': len(counts),
                                  'status': 'ok', 'compression': 'gzip:6', 'sha256_verified': True,
                                  'free_bytes': free, 'retention': retention}), flush=True)
            finally:
                if not completed:
                    partial.unlink(missing_ok=True)
                    archive.unlink(missing_ok=True)
                    archive.with_suffix('.json').unlink(missing_ok=True)
    except Exception as error:
        print(json.dumps({'event': 'backup', 'status': 'failed', 'stage': stage,
                          'error_type': type(error).__name__}), file=sys.stderr, flush=True)
        raise


def verify(archive):
    # Uses only the system Python standard library. Admin clients connect through
    # Ubuntu's local Unix socket as postgres; the application DSN is never used.
    import pwd

    if os.geteuid() == 0:
        prefix = ['/usr/sbin/runuser', '-u', 'postgres', '--']
    elif pwd.getpwuid(os.geteuid()).pw_name == 'postgres':
        prefix = []
    else:
        raise RuntimeError('Run isolated restore verification as root or postgres.')
    archive = archive.resolve(strict=True)
    manifest = json.loads(archive.with_suffix('.json').read_text(encoding='utf-8'))
    if manifest['archive'] != archive.name:
        raise RuntimeError('Manifest does not belong to the selected archive.')
    with archive.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != manifest['sha256']:
            raise RuntimeError('Archive checksum verification failed.')
    counts = manifest['public_table_counts']
    if not isinstance(counts, dict) or not counts:
        raise RuntimeError('Manifest must contain public table counts.')
    environment = safe_environment()
    environment.update(PGHOST='/var/run/postgresql', PGPORT='5432', PGUSER='postgres',
                       PGDATABASE='postgres', PGCONNECT_TIMEOUT='5')
    database = 'jumpbugi_restore_check_' + uuid.uuid4().hex

    def psql(statement, *, target='postgres'):
        result = checked_run([*prefix, str(PG_BIN / 'psql'), '-X', '-A', '-t',
                              '-v', 'ON_ERROR_STOP=1', '--dbname', target],
                             input=statement.encode(), stdout=subprocess.PIPE,
                             env=environment, timeout=60)
        return result.stdout.decode().strip()

    created = False
    created_oid = None
    try:
        # Only this call's freshly generated name can be created, restored or dropped.
        psql(f'CREATE DATABASE "{database}" TEMPLATE template0;')
        created = True
        created_oid = int(psql(f"SELECT oid FROM pg_database WHERE datname = '{database}';"))
        with archive.open('rb') as stream:
            checked_run([*prefix, str(PG_BIN / 'pg_restore'), '--exit-on-error',
                         '--no-owner', '--no-privileges', '--dbname', database],
                        stdin=stream, stdout=subprocess.DEVNULL, env=environment, timeout=540)
        restored = {}
        for name, expected in counts.items():
            if not isinstance(name, str) or not isinstance(expected, int) or expected < 0:
                raise RuntimeError('Invalid manifest table entry.')
            identifier = '"' + name.replace('"', '""') + '"'
            restored[name] = int(psql(f'SELECT count(*) FROM public.{identifier};', target=database))
        if restored != counts:
            raise RuntimeError('Restored table counts do not match the snapshot manifest.')
    finally:
        if created:
            # Check identity again immediately before cleanup. A recreated DB
            # with the same name must never be dropped by this test process.
            suffix = database.removeprefix('jumpbugi_restore_check_')
            if (database != 'jumpbugi_restore_check_' + uuid.UUID(hex=suffix).hex
                    or created_oid is None
                    or psql(f"SELECT oid FROM pg_database WHERE datname = '{database}';") != str(created_oid)):
                raise RuntimeError('Temporary database identity changed; refusing cleanup.')
            psql(f'DROP DATABASE "{database}";')
            if psql(f"SELECT count(*) FROM pg_database WHERE datname = '{database}';") != '0':
                raise RuntimeError('Temporary database cleanup could not be verified.')
    # Report success only AFTER the isolated database was also removed.
    # No row contents or application connection information are included.
    print(json.dumps({'status': 'ok', 'archive': archive.name,
                      'sha256_verified': True, 'public_table_counts': restored,
                      'temporary_database': database, 'identity_checked_before_drop': True,
                      'temporary_database_deleted': True}))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('backup')
    check = commands.add_parser('verify')
    check.add_argument('archive', type=Path)
    args = parser.parse_args()
    if args.command == 'backup':
        backup()
    else:
        verify(args.archive)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('Database backup/restore verification failed; no connection details are printed.', file=sys.stderr)
        sys.exit(1)
