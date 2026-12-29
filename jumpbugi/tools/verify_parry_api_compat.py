"""Run real SQL and JS sync checks in a NEW loopback-only PostgreSQL cluster.

Uses existing Windows PostgreSQL binaries. Does not read database.json, connect
to an existing database, download software, install a service or deploy anything.
Run with the existing server test venv; artifacts go under ignored output/.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import faulthandler
import io
import json
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import time
import unittest
from urllib.request import urlopen
from uuid import uuid4

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

ROOT = Path(__file__).resolve().parents[1]
NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)


def available_port():
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0))
        return listener.getsockname()[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--postgres-bin', type=Path, default=Path(os.environ.get('LOCALAPPDATA', ''))
                        / 'JumpBugi/postgresql-18.7-2/pgsql/bin')
    parser.add_argument('--browser-cdp', help='Optional dedicated loopback browser for actual local server-mode UI/SQL checks')
    args = parser.parse_args()
    binary = args.postgres_bin.resolve()
    for name in ('initdb.exe', 'pg_ctl.exe', 'postgres.exe'):
        if not (binary / name).is_file():
            parser.error(f'Missing PostgreSQL executable: {name}; no database was started')
    folder = ROOT / 'output' / ('parry-api-compat-' + uuid4().hex)
    folder.mkdir(parents=True)
    data = folder / 'data'
    data.resolve().relative_to((ROOT / 'output').resolve())
    password_file = folder / 'init-password.txt'
    password = secrets.token_hex(32)
    password_file.write_text(password, encoding='ascii')
    report = {'started_at': datetime.now(timezone.utc).isoformat(), 'passed': False,
              'new_disposable_cluster': True, 'existing_database_connections': 0,
              'production_requests': 0, 'server_stopped': False, 'http_stopped': True,
              'local_http_stopped': True}
    started = False
    api = None
    artifacts = None
    local_api = None
    try:
        def command(arguments, **options):
            return subprocess.run([str(x) for x in arguments], cwd=ROOT, check=True,
                                  capture_output=True, text=True, creationflags=NO_WINDOW,
                                  timeout=120, **options)
        report['postgres_version'] = command([binary / 'postgres.exe', '--version']).stdout.strip()
        print('Initializing a new private test cluster...', flush=True)
        command([binary / 'initdb.exe', '-D', data, '-U', 'parry_qa', '-A', 'scram-sha-256',
                 '--pwfile=' + str(password_file), '--no-locale', '-E', 'UTF8'])
        password_file.unlink()
        pg_port = available_port()
        # pg_ctl starts a persistent child. File streams avoid Windows pipe
        # inheritance keeping subprocess.communicate() open after pg_ctl exits.
        with (folder / 'pg-start.txt').open('w', encoding='utf-8') as start_log:
            subprocess.run([str(binary / 'pg_ctl.exe'), '-D', str(data), '-l', str(folder / 'postgres.log'),
                            '-o', f'-h 127.0.0.1 -p {pg_port}', '-w', 'start'],
                           cwd=ROOT, check=True, stdout=start_log, stderr=start_log,
                           creationflags=NO_WINDOW, timeout=60)
        started = True
        print('New cluster ready; running SQL tests...', flush=True)
        connection_info = make_conninfo(host='127.0.0.1', port=pg_port, dbname='postgres',
                                       user='parry_qa', password=password, connect_timeout=5)
        # Only this process/test subprocess receives these generated credentials.
        os.environ.update(TEST_DATABASE_URL=connection_info, DATABASE_URL=connection_info,
                          JUMPBUGI_PUBLIC='0', PYTHONDONTWRITEBYTECODE='1')
        sys.path.insert(0, str(ROOT))
        suite = unittest.TestLoader().loadTestsFromNames([
            'server.tests.test_api', 'server.tests.test_public_api',
            'server.tests.test_offline_analysis', 'server.tests.test_parry_compatibility'])
        output = io.StringIO()

        class Progress:
            def write(self, value):
                output.write(value)
                sys.stdout.write(value)
                sys.stdout.flush()

            def flush(self):
                sys.stdout.flush()

        with (folder / 'test-trace.txt').open('w', encoding='utf-8') as trace:
            faulthandler.dump_traceback_later(90, repeat=True, file=trace)
            try:
                result = unittest.TextTestRunner(stream=Progress(), verbosity=2).run(suite)
            finally:
                faulthandler.cancel_dump_traceback_later()
        (folder / 'sql-tests.txt').write_text(output.getvalue(), encoding='utf-8')
        report['sql_tests'] = {'ran': result.testsRun, 'failures': len(result.failures),
                               'errors': len(result.errors), 'skipped': len(result.skipped)}
        print(json.dumps(report['sql_tests']), flush=True)
        if not result.wasSuccessful() or result.skipped:
            raise RuntimeError('SQL tests failed or skipped; see ignored sql-tests.txt')
        http_schema = 'jumpbugi_sync_test_' + uuid4().hex
        with psycopg.connect(connection_info) as connection:
            connection.execute(sql.SQL('CREATE SCHEMA {}').format(sql.Identifier(http_schema)))
        api_port = available_port()
        api_url = f'http://127.0.0.1:{api_port}'
        environment = {**os.environ,
                       'DATABASE_URL': make_conninfo(connection_info, options=f'-c search_path={http_schema}'),
                       'JUMPBUGI_PUBLIC': '1', 'JUMPBUGI_OFFLINE_ANALYSIS': '1',
                       'JUMPBUGI_ALLOWED_ORIGINS': 'https://gusdnrdl11.github.io'}
        artifacts = (folder / 'http.log').open('w', encoding='utf-8')
        api = subprocess.Popen([sys.executable, '-B', '-m', 'uvicorn', 'server.main:app',
                                '--host', '127.0.0.1', '--port', str(api_port), '--no-access-log'],
                               cwd=ROOT, env=environment, stdout=artifacts, stderr=artifacts,
                               creationflags=NO_WINDOW)
        report['http_stopped'] = False
        deadline = time.monotonic() + 20
        while True:
            try:
                with urlopen(api_url + '/api/health', timeout=2) as response:
                    health = json.load(response)
                if health.get('status') == 'ok':
                    break
            except OSError:
                pass
            if api.poll() is not None or time.monotonic() > deadline:
                raise RuntimeError('Disposable test API did not become ready')
            time.sleep(0.1)
        print('Checking real JavaScript sync over loopback HTTP...', flush=True)
        sync = command(['node', ROOT / 'tools/verify_parry_api_sync.mjs', api_url])
        report['javascript_http'] = json.loads(sync.stdout)
        assert report['javascript_http']['passed']
        if args.browser_cdp:
            local_port = available_port()
            local_environment = {**environment, 'JUMPBUGI_PUBLIC': '0'}
            local_api = subprocess.Popen([sys.executable, '-B', '-m', 'uvicorn', 'server.main:app',
                                          '--host', '127.0.0.1', '--port', str(local_port), '--no-access-log'],
                                         cwd=ROOT, env=local_environment, stdout=artifacts, stderr=artifacts,
                                         creationflags=NO_WINDOW)
            report['local_http_stopped'] = False
            local_url = f'http://127.0.0.1:{local_port}'
            for _ in range(100):
                try:
                    with urlopen(local_url + '/api/health', timeout=2) as response:
                        if json.load(response).get('status') == 'ok':
                            break
                except OSError:
                    time.sleep(.1)
            else:
                raise RuntimeError('Disposable local browser API did not start')
            browser_folder = folder / 'browser'
            browser = command(['node', ROOT / 'tools/verify_audio_server_ui.mjs', local_url,
                               args.browser_cdp, browser_folder])
            report['local_browser'] = json.loads(browser.stdout)
            browser_evidence = json.loads((browser_folder / 'report.json').read_text(encoding='utf-8'))
            with psycopg.connect(make_conninfo(connection_info, options=f'-c search_path={http_schema}')) as connection:
                for run in browser_evidence['runs']:
                    row = connection.execute('SELECT player_id::text,nickname,score,game_version,device_type '
                                             'FROM runs WHERE run_id=%s', (run['run_id'],)).fetchone()
                    assert row == tuple(run[key] for key in ('player_id','nickname','score','game_version','device_type'))
            report['local_browser']['direct_sql_rows_matched'] = len(browser_evidence['runs'])
        with psycopg.connect(connection_info) as connection:
            remaining = connection.execute("SELECT count(*) FROM pg_namespace WHERE nspname LIKE 'jumpbugi%test_%'").fetchone()[0]
        report['remaining_schemas_after_sql_tests'] = remaining
        # The only remaining schema belongs to the HTTP test in this new cluster.
        assert remaining == 1
        report['passed'] = True
    except Exception as error:
        # Never emit credentials, environment, connection strings or player rows.
        report['failure_type'] = type(error).__name__
        if isinstance(error, subprocess.CalledProcessError):
            (folder / 'failed-command.txt').write_text(error.stdout + error.stderr, encoding='utf-8')
    finally:
        if local_api is not None:
            local_api.terminate()
            try:
                local_api.wait(timeout=15)
            except subprocess.TimeoutExpired:
                local_api.kill()
                local_api.wait(timeout=5)
            report['local_http_stopped'] = True
        if api is not None:
            api.terminate()
            try:
                api.wait(timeout=15)
            except subprocess.TimeoutExpired:
                api.kill()
                api.wait(timeout=5)
            report['http_stopped'] = True
        if artifacts is not None:
            artifacts.close()
        if started:
            stopped = subprocess.run([str(binary / 'pg_ctl.exe'), '-D', str(data), '-m', 'fast', '-w', 'stop'],
                                     capture_output=True, text=True, creationflags=NO_WINDOW, timeout=30)
            report['server_stopped'] = stopped.returncode == 0
        if password_file.exists():
            password_file.unlink()
        report['passed'] = report['passed'] and report['server_stopped'] and report['http_stopped'] and report['local_http_stopped']
        report['finished_at'] = datetime.now(timezone.utc).isoformat()
        (folder / 'report.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
        print(json.dumps({'passed': report['passed'], 'report': str(folder / 'report.json'),
                          'sql_tests': report.get('sql_tests'),
                          'http_checks': len(report.get('javascript_http', {}).get('checks', [])),
                          'server_stopped': report['server_stopped'],
                          'failure_type': report.get('failure_type')}), flush=True)
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
