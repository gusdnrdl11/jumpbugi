"""Real-browser offline collection/SQL verification; loopback by default.

--live-approved explicitly uses the published Pages/Oracle API and adds only
labelled QA records. No production DDL, row changes/deletes or restarts here.
Evidence, browser profiles and synthetic CSV/dumps stay in ignored output/.
"""
from __future__ import annotations

from datetime import datetime, timezone
from contextlib import nullcontext
import argparse
import base64
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from threading import Thread
from uuid import uuid4
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from fastapi.testclient import TestClient
import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo
from psycopg.rows import dict_row
from server.local import BIN, configuration, connection_info
from server.main import create_app

ORIGIN = 'https://gusdnrdl11.github.io'


def runtime_fingerprints():
    return {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest() for name in (
        'server/main.py', 'server/schema.sql', 'web/src/api.js', 'web/src/app.js',
        'web/src/storage.js', 'web/index.html', 'web/release.json')}


def export_and_analyze(url, schema, output):
    queries = (ROOT / 'server/ops/analytics_queries.sql').read_text(encoding='utf-8')
    inputs = output / 'synthetic-csv-input'
    inputs.mkdir()
    with psycopg.connect(url) as connection:
        connection.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
        snapshot_at = connection.execute('SELECT clock_timestamp()').fetchone()[0].isoformat()
        for number, name in ((1,'players'),(2,'runs'),(3,'play_analysis')):
            match = re.search(r'-- CSV export ' + str(number) + r':[\s\S]*?\n(SELECT[\s\S]+?);', queries)
            assert match, 'CSV query marker missing'
            query = match.group(1).replace('public.', '"' + schema + '".')
            with (inputs / (name + '.csv')).open('wb') as destination:
                with connection.cursor().copy('COPY (' + query + ') TO STDOUT WITH (FORMAT CSV, HEADER TRUE)') as copy:
                    for block in copy:
                        destination.write(block)
    interpreter = os.environ.get('JUMPBUGI_ANALYTICS_PYTHON') or shutil.which('python')
    assert interpreter, 'Select a Python environment with existing Pandas via JUMPBUGI_ANALYTICS_PYTHON'
    destination = output / 'synthetic-csv-analysis'
    result = subprocess.run([interpreter, '-B', str(ROOT/'tools/analyze_play_csv.py'),
        '--players', str(inputs/'players.csv'), '--runs', str(inputs/'runs.csv'),
        '--play-analysis', str(inputs/'play_analysis.csv'), '--snapshot-at', snapshot_at,
        '--output-dir', str(destination)], capture_output=True, text=True, timeout=60,
        creationflags=subprocess.CREATE_NO_WINDOW)
    if result.returncode:
        raise RuntimeError('Synthetic real-view CSV analysis failed; inspect ignored test evidence')
    summary = json.loads((destination/'summary.json').read_text(encoding='utf-8'))
    assert int(summary['tables']['summary'][0]['play_count']) == 24
    assert len(summary['tables']['analysis_records']) == 45
    return {'passed':True,'same_read_only_snapshot':True,'inputs':3,
            'output_files':len(list(destination.iterdir())),
            'official_rows':24,'combined_rows':45,'unverified_rows':21}


def build_browser_probe(output):
    # Reuse the established CDP profile, interception, touch/click and natural
    # collision helpers. Fail loudly if that tool changes its integration seam.
    source = (ROOT / 'tools/verify_offline_sync.mjs').read_text(encoding='utf-8')
    source = source[:source.index('\ntry {\n  for (const browser of browsers)')]
    source = source.replace("const project = fileURLToPath(new URL('../', import.meta.url));",
                            'const project = ' + json.dumps(str(ROOT)) + ';')
    source = source.replace("const output = path.join(webRoot, '.qa', 'offline-sync', runTag);",
                            'const output = process.env.OFFLINE_QA_OUTPUT;')
    source = source.replace("const pendingKey = 'jumpbugi.web.v1.cloud-pending';",
                            "const pendingKey = 'jumpbugi.web.v1.cloud-pending';\nconst live = process.env.OFFLINE_QA_LIVE === '1';")
    source = source.replace("        assert.equal(request.method, 'GET', 'Candidate assets are read only');",
                            "        assert.equal(request.method, 'GET', 'Candidate assets are read only');\n"
                            "        if(live) { await send('Fetch.continueRequest', {requestId}); result.asset_requests++; return; }")
    source = source.replace("if (address.origin !== apiOrigin || !address.pathname.startsWith('/api/'))",
                            "if (address.origin !== apiOrigin || !address.pathname.startsWith('/api/'))")
    start = source.index('      // Reports record method/path only')
    marker = "      throw new Error('Unexpected mocked API request');"
    end = source.index(marker, start) + len(marker)
    scenario = (ROOT / 'tools/verify_offline_analysis.mjs').read_text(encoding='utf-8')
    proxy = scenario.split('// API_PROXY_BEGIN\n', 1)[1].split('// API_PROXY_END', 1)[0]
    trailer = scenario.split('// SCENARIOS_BEGIN\n', 1)[1]
    source = source[:start] + proxy + source[end:] + trailer
    destination = output / 'probe.mjs'
    destination.write_text(source, encoding='utf-8')
    return destination


def remote_test_snapshot(player_ids):
    # Query only this tool's registered QA UUIDs. Private configuration never
    # leaves Oracle and request bearer values are not logged or persisted.
    source = '''import json, shlex
from pathlib import Path
import psycopg
from psycopg.rows import dict_row
private={}
for line in Path('/etc/jumpbugi/backend.env').read_text().splitlines():
 key,sep,value=line.partition('=')
 if sep and key.strip()=='DATABASE_URL': private[key.strip()]=shlex.split(value,comments=True)[0]
result={}
with psycopg.connect(private['DATABASE_URL'],row_factory=dict_row,options='-c default_transaction_read_only=on -c statement_timeout=5000 -c timezone=UTC') as c:
 c.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
 for label,table in [('runs','runs'),('players','players'),('starts','run_starts'),('offline','offline_analysis_runs'),('registry','run_ingest_registry'),('analysis','play_analysis')]:
  result[label]=c.execute('SELECT * FROM public.'+table+' WHERE player_id = ANY(%s::uuid[])',(QA_IDS,)).fetchall()
print(json.dumps(result,default=str))
'''
    source = 'QA_IDS = ' + repr(sorted(player_ids)) + '\n' + source
    ssh = Path(os.environ['WINDIR']) / 'System32/OpenSSH/ssh.exe'
    result = subprocess.run([str(ssh), '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes',
        'ubuntu@140.83.82.104', 'sudo -n /home/ubuntu/projects/jumpbugi/jumpbugi/.venv/bin/python -B -'],
        input=source.encode('utf-8'), capture_output=True, timeout=30,
        creationflags=subprocess.CREATE_NO_WINDOW)
    if result.returncode:
        raise RuntimeError('QA-only remote SELECT failed; private diagnostics suppressed')
    return json.loads(result.stdout)


def fingerprint(url):
    result = {}
    with psycopg.connect(url) as conn:
        conn.execute('SET TRANSACTION READ ONLY')
        for table in ('players', 'runs', 'player_credentials', 'run_starts'):
            if conn.execute('SELECT to_regclass(%s)', ('public.' + table,)).fetchone()[0] is None:
                result[table] = {'exists': False}
                continue
            row = conn.execute(sql.SQL(
                "SELECT count(*), md5(coalesce(string_agg(row_to_json(t)::text, '' "
                "ORDER BY row_to_json(t)::text), '')) FROM public.{} t"
            ).format(sql.Identifier(table))).fetchone()
            result[table] = {'count': row[0], 'fingerprint': row[1]}
    return result


def verify_local_dump(base, schema, output):
    """Restore only the disposable schema into a new, OID-checked local DB."""
    config = configuration()
    admin = connection_info(config, admin=True)
    restore_name = 'jumpbugi_offline_restore_' + uuid4().hex
    role_name = 'jumpbugi_offline_ro_' + uuid4().hex
    environment = {key:value for key,value in os.environ.items() if not key.startswith('PG')}
    environment.update(PGHOST='127.0.0.1', PGPORT=str(config['port']), PGUSER='jumpbugi',
                       PGPASSWORD=config['password'], PGDATABASE='jumpbugi_local')
    archive = output / 'synthetic-test-schema.dump'

    def command(arguments):
        result = subprocess.run([str(BIN / arguments[0]), *arguments[1:]], env=environment,
            capture_output=True, timeout=90, creationflags=subprocess.CREATE_NO_WINDOW)
        if result.returncode:
            raise RuntimeError('Local dump/restore utility failed; private diagnostics suppressed')

    command(['pg_dump.exe', '--format=custom', '--no-owner', '--no-privileges',
             '--schema=' + schema, '--file=' + str(archive)])
    checksum = hashlib.sha256(archive.read_bytes()).hexdigest()
    command(['pg_restore.exe', '--list', str(archive)])
    command(['pg_restore.exe', '--file=' + os.devnull, str(archive)])
    created_db = created_role = False
    try:
        with psycopg.connect(admin, autocommit=True) as connection:
            connection.execute(sql.SQL('CREATE DATABASE {} OWNER jumpbugi TEMPLATE template0').format(sql.Identifier(restore_name)))
            database_oid = connection.execute('SELECT oid FROM pg_database WHERE datname=%s', (restore_name,)).fetchone()[0]
            created_db = True
            connection.execute(sql.SQL('CREATE ROLE {} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS').format(sql.Identifier(role_name)))
            role_oid = connection.execute('SELECT oid FROM pg_roles WHERE rolname=%s', (role_name,)).fetchone()[0]
            created_role = True
        command(['pg_restore.exe', '--exit-on-error', '--no-owner', '--no-privileges',
                 '--dbname=' + restore_name, str(archive)])
        restored = make_conninfo(base, dbname=restore_name)
        counts = {}
        for database_url in (base, restored):
            current = {}
            with psycopg.connect(database_url, options='-c timezone=UTC') as connection:
                connection.execute('SET TRANSACTION READ ONLY')
                for table in ('players','runs','player_credentials','run_starts','offline_analysis_runs','run_ingest_registry','play_analysis'):
                    row = connection.execute(sql.SQL("SELECT count(*), md5(coalesce(string_agg(row_to_json(t)::text,'' ORDER BY row_to_json(t)::text),'')) FROM {}.{} t").format(sql.Identifier(schema),sql.Identifier(table))).fetchone()
                    current[table] = {'count':row[0], 'fingerprint':row[1]}
            if not counts:
                counts = current
            else:
                assert counts == current, 'Restored synthetic rows/view differ'
        with psycopg.connect(restored) as connection:
            connection.execute(sql.SQL('GRANT USAGE ON SCHEMA {} TO {}').format(sql.Identifier(schema),sql.Identifier(role_name)))
            for table in ('players','runs','play_analysis'):
                connection.execute(sql.SQL('GRANT SELECT ON TABLE {}.{} TO {}').format(sql.Identifier(schema),sql.Identifier(table),sql.Identifier(role_name)))
        denied = []
        with psycopg.connect(make_conninfo(admin, dbname=restore_name), autocommit=True) as connection:
            connection.execute(sql.SQL('SET ROLE {}').format(sql.Identifier(role_name)))
            assert connection.execute(sql.SQL('SELECT count(*) FROM {}.play_analysis').format(sql.Identifier(schema))).fetchone()[0] == counts['play_analysis']['count']
            for table in ('offline_analysis_runs','run_ingest_registry','player_credentials','run_starts'):
                try:
                    connection.execute(sql.SQL('SELECT * FROM {}.{} LIMIT 0').format(sql.Identifier(schema),sql.Identifier(table)))
                except psycopg.Error as error:
                    assert error.sqlstate == '42501'
                    denied.append(table + ':SELECT')
                else:
                    raise AssertionError('Unexpected raw table SELECT')
            for table in ('players','runs','offline_analysis_runs','run_ingest_registry','play_analysis'):
                for action in ('INSERT','UPDATE','DELETE','TRUNCATE','TRIGGER'):
                    assert not connection.execute('SELECT has_table_privilege(%s,%s)', (schema+'.'+table,action)).fetchone()[0]
            for statement in ('EXPLAIN INSERT INTO {}.offline_analysis_runs DEFAULT VALUES',
                              'EXPLAIN UPDATE {}.offline_analysis_runs SET score=score WHERE false',
                              'EXPLAIN DELETE FROM {}.offline_analysis_runs WHERE false',
                              'CREATE TABLE {}.forbidden_qa_write (id integer)'):
                try:
                    connection.execute(sql.SQL(statement).format(sql.Identifier(schema)))
                except psycopg.Error as error:
                    assert error.sqlstate == '42501'
                    denied.append(statement.split()[0] + ':' + statement.split()[1])
                else:
                    raise AssertionError('Unexpected test reader write')
        assert hashlib.sha256(archive.read_bytes()).hexdigest() == checksum
        return {'passed':True,'checksum_verified':True,'restored_counts':{key:value['count'] for key,value in counts.items()},
                'all_rows_and_view_exact':True,'view_select':True,'denied_checks':denied,
                'temporary_db_role_cleanup':True}
    finally:
        with psycopg.connect(admin, autocommit=True) as connection:
            if created_db:
                assert re.fullmatch(r'jumpbugi_offline_restore_[0-9a-f]{32}',restore_name)
                assert connection.execute('SELECT oid FROM pg_database WHERE datname=%s',(restore_name,)).fetchone() == (database_oid,)
                connection.execute(sql.SQL('DROP DATABASE {}').format(sql.Identifier(restore_name)))
            if created_role:
                assert connection.execute('SELECT oid FROM pg_roles WHERE rolname=%s',(role_name,)).fetchone() == (role_oid,)
                connection.execute(sql.SQL('DROP ROLE {}').format(sql.Identifier(role_name)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--live-approved', action='store_true')
    args = parser.parse_args()
    live = args.live_approved
    sources_before = runtime_fingerprints()
    base = connection_info(configuration())
    parsed = conninfo_to_dict(base)
    assert parsed['host'] == '127.0.0.1' and parsed['dbname'] == 'jumpbugi_local'
    before = fingerprint(base) if not live else None
    schema = 'jumpbugi_offline_qa_' + uuid4().hex
    if not live:
        with psycopg.connect(base, autocommit=True) as conn:
            conn.execute(sql.SQL('CREATE SCHEMA {}').format(sql.Identifier(schema)))
            oid = conn.execute('SELECT oid FROM pg_namespace WHERE nspname=%s', (schema,)).fetchone()[0]
    url = make_conninfo(base, options=f'-c search_path={schema}')
    report = {'mode': 'published-web-and-Oracle-QA-only' if live else 'isolated-local-postgresql-public-api',
              'database': 'jumpbugi' if live else parsed['dbname'],
              'schema': 'public' if live else schema,
              'existing_public_before': before, 'started_at': datetime.now(timezone.utc).isoformat()}
    output = ROOT / 'output' / ('offline-analysis-' + ('live-' if live else 'local-') + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ'))
    output.mkdir()
    app = create_app(url, public_mode=True, allowed_origins=[ORIGIN]) if not live else None
    server = None
    qa_ids = set()
    api_calls = []
    try:
        with (TestClient(app) if app else nullcontext()) as client:
            if not live:
                assert client.get('/api/health').status_code == 200

            class Handler(BaseHTTPRequestHandler):
                def log_message(self, *_args):
                    pass

                def do_GET(self):
                    self.route()

                def do_POST(self):
                    self.route()

                def do_OPTIONS(self):
                    self.route()

                def route(self):
                    try:
                        if self.path == '/qa/snapshot' and self.command == 'GET':
                            if live:
                                data = remote_test_snapshot(qa_ids)
                            else:
                                data = {}
                                with psycopg.connect(url, row_factory=dict_row) as conn:
                                    conn.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
                                    for label, table in (('runs','runs'),('players','players'),('starts','run_starts'),
                                                         ('offline','offline_analysis_runs'),('registry','run_ingest_registry'),('analysis','play_analysis')):
                                        data[label] = conn.execute(sql.SQL('SELECT * FROM {}').format(sql.Identifier(table))).fetchall()
                            body = json.dumps(data, default=str).encode()
                            self.send_response(200)
                            self.send_header('Content-Type', 'application/json')
                        else:
                            assert self.path.split('?')[0] in {
                                '/api/health', '/api/players', '/api/run-start', '/api/runs', '/api/leaderboard'}
                            size = int(self.headers.get('Content-Length', 0))
                            assert size <= 4096
                            headers = {key: self.headers[key] for key in ('Authorization', 'Content-Type', 'Origin',
                                'Access-Control-Request-Method', 'Access-Control-Request-Headers') if key in self.headers}
                            payload = self.rfile.read(size)
                            if payload and self.path == '/api/players':
                                qa_ids.add(json.loads(payload)['player_id'])
                            if live:
                                request = Request('https://140.83.82.104' + self.path,
                                    data=payload if self.command == 'POST' else None, headers=headers, method=self.command)
                                try:
                                    response = urlopen(request, timeout=15)
                                except HTTPError as error:
                                    response = error
                                body = response.read(65536)
                                status = response.status
                                response_headers = response.headers
                            else:
                                response = client.request(self.command, self.path, content=payload, headers=headers)
                                body, status, response_headers = response.content, response.status_code, response.headers
                            api_calls.append({'method': self.command, 'path': self.path.split('?')[0], 'status': status})
                            self.send_response(status)
                            for key, value in response_headers.items():
                                if key.lower() in {'content-type', 'access-control-allow-origin',
                                    'access-control-allow-methods', 'access-control-allow-headers', 'retry-after'}:
                                    self.send_header(key, value)
                        self.send_header('Content-Length', str(len(body)))
                        self.end_headers()
                        self.wfile.write(body)
                    except Exception as error:
                        self.send_response(500)
                        self.end_headers()
                        self.wfile.write(type(error).__name__.encode())

            server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
            server.daemon_threads = True
            Thread(target=server.serve_forever, daemon=True).start()
            environment = {**os.environ, 'OFFLINE_QA_BRIDGE': f'http://127.0.0.1:{server.server_port}',
                           'OFFLINE_QA_OUTPUT': str(output), 'OFFLINE_QA_LIVE': '1' if live else '0'}
            probe = build_browser_probe(output)
            result = subprocess.run(['node', str(probe)], cwd=ROOT,
                env=environment, text=True, capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW)
            report['browser_exit_code'] = result.returncode
            report['browser_summary'] = result.stdout
            # Only an error type is emitted, never a DSN or raw credential.
            if result.stderr:
                (output / 'browser-stderr.txt').write_text(result.stderr, encoding='utf-8')
            browser = json.loads((output / 'report.json').read_text(encoding='utf-8'))
            if live:
                data = remote_test_snapshot(qa_ids)
                rows, players, offline = data['runs'], data['players'], data['offline']
            else:
                with psycopg.connect(url, row_factory=dict_row) as conn:
                    conn.execute('SET TRANSACTION READ ONLY')
                    rows = conn.execute('SELECT * FROM runs ORDER BY received_at, run_id').fetchall()
                    players = conn.execute('SELECT * FROM players ORDER BY player_id').fetchall()
                    offline = conn.execute('SELECT * FROM offline_analysis_runs ORDER BY received_at, run_id').fetchall()
            report['actual_postgresql_rows'] = rows
            report['actual_postgresql_players'] = players
            report['actual_postgresql_offline_rows'] = offline
            report['counts'] = {'before_qa_runs': 0, 'after_qa_runs': len(rows),
                                'after_qa_offline': len(offline), 'qa_players': len(players)}
            report['production_requests'] = len(api_calls) if live else 0
            report['production_writes'] = sum(c['method']=='POST' and c['status']==201 for c in api_calls) if live else 0
            report['passed'] = result.returncode == 0 and browser['passed']
            if report['passed'] and not live:
                report['passed'] = False
                report['backup_restore_readonly'] = verify_local_dump(base, schema, output)
                report['csv_analysis'] = export_and_analyze(url, schema, output)
                report['passed'] = report['backup_restore_readonly']['passed'] and report['csv_analysis']['passed']
            report['sources_before'] = sources_before
            report['sources_after'] = runtime_fingerprints()
            report['sources_unchanged'] = report['sources_before'] == report['sources_after']
            report['passed'] = report['passed'] and report['sources_unchanged']
    finally:
        if server:
            server.shutdown()
            server.server_close()
        if not live:
            report['existing_public_after'] = fingerprint(base)
            report['existing_public_unchanged'] = report['existing_public_after'] == before
            assert report['existing_public_unchanged']
            assert re.fullmatch(r'jumpbugi_offline_qa_[0-9a-f]{32}', schema)
            with psycopg.connect(base, autocommit=True) as conn:
                current = conn.execute('SELECT oid FROM pg_namespace WHERE nspname=%s', (schema,)).fetchone()
                assert current == (oid,)
                conn.execute(sql.SQL('DROP SCHEMA {} CASCADE').format(sql.Identifier(schema)))
            report['own_temporary_schema_removed'] = True
        report['finished_at'] = datetime.now(timezone.utc).isoformat()
        (output / 'database-report.json').write_text(json.dumps(report, indent=2, default=str), encoding='utf-8')
    print(json.dumps({key: report.get(key) for key in ('passed', 'counts', 'existing_public_unchanged',
          'own_temporary_schema_removed', 'production_requests', 'production_writes')}, indent=2))
    print('Evidence:', output)
    return 0 if report.get('passed') else 1


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as error:
        print('Isolated verification failed:', type(error).__name__)
        sys.exit(1)
