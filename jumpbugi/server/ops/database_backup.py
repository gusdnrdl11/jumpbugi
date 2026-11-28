"""Private custom-format dump and isolated restore verification for PostgreSQL 16.

backup: existing app venv + DATABASE_URL from a root-owned EnvironmentFile.
verify ARCHIVE: root or postgres; local peer admin; creates/drops ONLY a fresh
jumpbugi_restore_check_<uuid> database, and never restores into the live DB.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import uuid


DIRECTORY = Path('/var/lib/jumpbugi-backups')
PG_BIN = Path('/usr/lib/postgresql/16/bin')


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


def backup():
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
    if DIRECTORY.is_symlink() or DIRECTORY.stat().st_mode & 0o077:
        raise RuntimeError('Backup directory must be a private, nonsymlink directory.')
    if shutil.disk_usage(DIRECTORY).free < 1_000_000_000:
        raise RuntimeError('Less than 1 GB free; resolve backup capacity before retrying.')
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    archive = DIRECTORY / f'jumpbugi-{stamp}-{uuid.uuid4().hex}.dump'
    partial = archive.with_suffix('.partial')
    completed = False
    try:
        with psycopg.connect(source, connect_timeout=5) as connection:
            connection.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
            snapshot = connection.execute('SELECT pg_export_snapshot()').fetchone()[0]
            tables = connection.execute(
                "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename"
            ).fetchall()
            counts = {name: connection.execute(sql.SQL('SELECT count(*) FROM public.{}').format(
                sql.Identifier(name))).fetchone()[0] for (name,) in tables}
            # The exporter transaction stays open until pg_dump exits, so the
            # manifest counts and dump share the exact same MVCC snapshot.
            checked_run([str(PG_BIN / 'pg_dump'), '--format=custom', '--no-owner',
                         '--no-privileges', '--snapshot', snapshot, '--file', str(partial)],
                        env=environment, stdout=subprocess.DEVNULL, timeout=540)
        with partial.open('rb') as stream:
            checksum = hashlib.file_digest(stream, 'sha256').hexdigest()
        checked_run([str(PG_BIN / 'pg_restore'), '--list', str(partial)],
                    env=safe_environment(), stdout=subprocess.DEVNULL, timeout=30)
        partial.replace(archive)
        manifest = {'created_at': datetime.now(timezone.utc).isoformat(),
                    'archive': archive.name, 'sha256': checksum, 'public_table_counts': counts}
        archive.with_suffix('.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
        completed = True
        # Filename and aggregate count only; no DSN, passwords, token hashes or rows.
        print(json.dumps({'backup': archive.name, 'tables': len(counts), 'status': 'ok'}))
    finally:
        if not completed and partial.exists():
            partial.unlink()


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
