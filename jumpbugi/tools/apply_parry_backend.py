"""Approved single-file API update, with PG16 clone verification and guarded recovery.

Execute as root through SSH stdin, prefixed by PAYLOAD_B64 and HELPER_SOURCE_B64.
Reuse the repository's reviewed deployment helpers without invoking its migration.
Only the generated clone receives QA writes. No new migration/GRANT is applied.
The app retains its existing idempotent schema initialization on normal startup.
"""
import argparse
import ast
import base64
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import signal
import socket
import subprocess
import sys
import time
import types
from uuid import uuid4
from urllib.request import urlopen

ALLOWED = {'server/main.py', 'server/schema.sql', 'web/index.html',
           'server/ops/offline_analytics_migration.sql',
           *('server/tests/' + name + '.py' for name in
             ('test_api', 'test_public_api', 'test_offline_analysis', 'test_parry_compatibility'))}
OLD_SHA = '9b1dfeb17466c9a34aad5686bc0e24e4abafa075a9688b527091d15f03d42488'
NEW_SHA = 'a6da980ca7d25ffdc9be82c34264413918fddc8ffce7471fd0231a853aa196de'
SCHEMA_SHA = 'f5a10a8946a3745a3e331482ba5414251d715fd42e2273e5950c025c477c3b59'
CLONE = re.compile(r'jumpbugi_parry_clone_[0-9a-f]{32}')


def require(value, message='Bounded parry deployment check failed'):
    if not value:
        raise RuntimeError(message)


def payload(encoded):
    value = json.loads(base64.b64decode(encoded, validate=True))
    require(isinstance(value, dict) and re.fullmatch(r'[0-9a-f]{40}', value.get('commit', '')))
    require(set(value.get('files', {})) == ALLOWED)
    value['decoded'] = {name: base64.b64decode(body, validate=True) for name, body in value['files'].items()}
    require(all(0 < len(body) < 200_000 and b'\0' not in body for body in value['decoded'].values()))
    require(lf_sha(value['decoded']['server/main.py']) == NEW_SHA)
    require(lf_sha(value['decoded']['server/schema.sql']) == SCHEMA_SHA)
    ast.parse(value['decoded']['server/main.py'])
    return value


def lf_sha(body):
    return hashlib.sha256(body.replace(b'\r\n', b'\n')).hexdigest()


def helpers():
    module = types.ModuleType('reviewed_deployment_helpers')
    exec(compile(base64.b64decode(HELPER_SOURCE_B64, validate=True), 'apply_offline_backend.py', 'exec'), module.__dict__)
    module.TABLES.update(offline_analysis_runs='run_id', run_ingest_registry='run_id', play_analysis='run_id')
    return module


def full_snapshot(h, url):
    import psycopg
    data = h.database_snapshot(url)
    with psycopg.connect(url, connect_timeout=5, options='-c default_transaction_read_only=on') as connection:
        data['all_object_acls'] = connection.execute(
            "SELECT c.relname,c.relowner,c.relacl::text FROM pg_class c "
            "JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' "
            "AND c.relname=ANY(%s) ORDER BY c.relname", (list(h.TABLES),)).fetchall()
    return data


def preserved(h, before, after):
    require(h.existing_preserved(before, after), 'Existing row changed or disappeared')
    for key in ('roles','memberships','acl','database_acl','schema_acl','all_object_acls'):
        require(json.dumps(before[key], sort_keys=True) == json.dumps(after[key], sort_keys=True), 'Role or ACL changed')


def pg(statement, database='postgres'):
    require(database == 'postgres' or CLONE.fullmatch(database))
    environment = {k:v for k,v in os.environ.items() if not k.startswith('PG')}
    environment.update(PGHOST='/var/run/postgresql', PGPORT='5432', PGUSER='postgres', PGCONNECT_TIMEOUT='5')
    result = subprocess.run(['/usr/sbin/runuser','-u','postgres','--','/usr/lib/postgresql/16/bin/psql',
                             '-X','-A','-t','-v','ON_ERROR_STOP=1','--dbname',database],
                            input=statement.encode(), capture_output=True, env=environment, timeout=45)
    require(result.returncode == 0, 'Clone administrative command failed')
    return result.stdout.decode().strip()


def process_identity(pid):
    path = Path('/proc') / str(pid)
    if not path.exists():
        return None
    fields = (path / 'stat').read_text().split(') ', 1)[1].split()
    return {'start': fields[19], 'state': fields[0], 'cwd': str((path / 'cwd').resolve())}


def stop_clone_api(state):
    identity = process_identity(state['pid'])
    if not identity or identity['state'] == 'Z':
        return
    require(identity['start'] == state['process_start'] and identity['cwd'] == state['directory'])
    os.kill(state['pid'], signal.SIGTERM)
    for _ in range(60):
        identity = process_identity(state['pid'])
        if not identity or identity['state'] == 'Z':
            return
        time.sleep(.1)
    require(identity['start'] == state['process_start'] and identity['cwd'] == state['directory'])
    os.kill(state['pid'], signal.SIGKILL)


def cleanup_clone(state):
    name = state['database']
    require(CLONE.fullmatch(name))
    stop_clone_api(state)
    oid = pg("SELECT oid FROM pg_database WHERE datname='" + name + "';")
    if not oid:
        return
    require(oid == str(state['database_oid']), 'Clone identity changed; refusing DROP')
    pg('DROP DATABASE "' + name + '";')
    require(pg("SELECT count(*) FROM pg_database WHERE datname='" + name + "';") == '0')


def read_state(h, raw):
    path = Path(raw)
    require(path.name == 'parry-stage.json' and path.parent.parent == Path('/opt/jumpbugi-beta'))
    require(re.fullmatch(r'parry-compat-[0-9a-f]{32}', path.parent.name))
    h.root_path(path, private=True)
    state = json.loads(path.read_text())
    require(state['directory'] == str(path.parent) and CLONE.fullmatch(state['database']))
    return path, state


def verify_browser_results(h, state, browser):
    """Read the exact synthetic browser results before removing the owned clone."""
    require(browser.get('passed') and len(browser.get('runs',[])) == 2)
    require(pg("SELECT oid FROM pg_database WHERE datname='" + state['database'] + "';") == str(state['database_oid']))
    import psycopg
    from psycopg.conninfo import make_conninfo
    url = make_conninfo(h.private_database_url(),dbname=state['database'])
    with psycopg.connect(url,connect_timeout=5,options='-c default_transaction_read_only=on') as connection:
        for run in browser['runs']:
            row = connection.execute('SELECT to_jsonb(t) FROM public.runs t WHERE run_id=%s',(run['run_id'],)).fetchone()
            require(row is not None)
            for name,value in run.items():
                if name == 'played_at':
                    require(datetime.fromisoformat(row[0][name].replace('Z','+00:00'))
                            == datetime.fromisoformat(value.replace('Z','+00:00')))
                else:
                    require(row[0][name] == value)
            eligibility = connection.execute('SELECT verification_status,ranking_eligible FROM public.play_analysis '
                                             'WHERE run_id=%s',(run['run_id'],)).fetchone()
            require(eligibility == ('verified_online',True))
    result = {'direct_sql_rows_matched':2,'analysis_verified_online':2,'read_only':True}
    h.write_private(Path(state['directory']) / ('browser-sql-' + uuid4().hex + '.json'),result)
    return result


def stage(h, data, backup, live):
    from psycopg.conninfo import make_conninfo
    import psycopg
    directory = Path('/opt/jumpbugi-beta') / ('parry-compat-' + uuid4().hex)
    directory.mkdir(mode=0o755)
    directory.chmod(0o755)
    globals()['CURRENT_STAGE_DIRECTORY'] = str(directory)
    for name, body in data['decoded'].items():
        path = directory / name
        path.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
        for parent in path.parents:
            if parent == directory:
                break
            parent.chmod(0o755)
        path.write_bytes(body)
        path.chmod(0o644)
    name = 'jumpbugi_parry_clone_' + uuid4().hex
    pg('CREATE DATABASE "' + name + '" OWNER jumpbugi TEMPLATE template0;')
    state = {'directory':str(directory), 'database':name, 'database_oid':int(pg(
        "SELECT oid FROM pg_database WHERE datname='" + name + "';")), 'pid':0, 'commit':data['commit']}
    try:
        archive = Path(json.loads((backup / 'verification.json').read_text())['database_archive']['path'])
        with archive.open('rb') as stream:
            result = subprocess.run(['/usr/sbin/runuser','-u','postgres','--','/usr/lib/postgresql/16/bin/pg_restore',
                                     '--exit-on-error','--dbname',name], stdin=stream, capture_output=True, timeout=120)
        require(result.returncode == 0, 'Clone restore with existing ownership/ACL failed')
        url = make_conninfo(live, dbname=name)
        cloned = full_snapshot(h, url)
        manifest = json.loads(archive.with_suffix('.json').read_text())
        require(all(len(cloned['rows'][table]) == count for table,count in manifest['public_table_counts'].items()))
        environment = {**os.environ, 'DATABASE_URL':url, 'TEST_DATABASE_URL':url, 'JUMPBUGI_PUBLIC':'0',
                       'PYTHONDONTWRITEBYTECODE':'1', 'JUMPBUGI_OFFLINE_ANALYSIS':'1',
                       'JUMPBUGI_ALLOWED_ORIGINS':h.ORIGIN}
        with (directory / 'sql-tests.txt').open('wb') as log:
            tested = subprocess.run([sys.executable,'-B','-m','unittest',
                'server.tests.test_api','server.tests.test_public_api','server.tests.test_offline_analysis',
                'server.tests.test_parry_compatibility','-v'], cwd=directory, env=environment,
                stdout=log, stderr=log, user='ubuntu', group='ubuntu', extra_groups=[], timeout=180)
        log_text = (directory / 'sql-tests.txt').read_text()
        require(tested.returncode == 0 and 'Ran 52 tests' in log_text and '\nOK\n' in log_text)
        preserved(h, cloned, full_snapshot(h, url))
        with socket.socket() as listener:
            listener.bind(('127.0.0.1', 0)); port = listener.getsockname()[1]
        environment['JUMPBUGI_PUBLIC'] = '1'
        with (directory / 'http.log').open('wb') as log:
            child = subprocess.Popen([sys.executable,'-B','-m','uvicorn','server.main:app',
                '--host','127.0.0.1','--port',str(port),'--no-access-log'],cwd=directory,env=environment,
                stdin=subprocess.DEVNULL,stdout=log,stderr=log,user='ubuntu',group='ubuntu',extra_groups=[],start_new_session=True)
        identity = process_identity(child.pid)
        state.update(pid=child.pid,process_start=identity['start'],port=port)
        for _ in range(100):
            try:
                with urlopen(f'http://127.0.0.1:{port}/api/health', timeout=2) as response:
                    health = json.load(response)
                if health.get('status') == 'ok':
                    break
            except OSError:
                pass
            require(child.poll() is None, 'Clone API exited')
            time.sleep(.1)
        else:
            raise RuntimeError('Clone API did not become ready')
        h.write_private(directory / 'cloned-before.json', cloned)
        state.update(sql_tests=52,sql_passed=True,backup_directory=str(backup),ready=True)
        h.write_private(directory / 'parry-stage.json', state)
        return {'status':'ok','stage_state':str(directory / 'parry-stage.json'), 'port':port,
                'postgresql_major':16,'sql_tests':52,'clone_counts':{k:len(v) for k,v in cloned['rows'].items()}}
    except Exception:
        if state['pid']:
            stop_clone_api(state)
        require(pg("SELECT oid FROM pg_database WHERE datname='" + name + "';") == str(state['database_oid']))
        pg('DROP DATABASE "' + name + '";')
        raise


def runtime(h):
    result = h.verify_runtime()
    status, health, _ = h.probe('/api/health')
    require(status == 200 and health.get('supported_game_versions') == ['0.1.0','0.2.0']
            and 'parry_scoring_v1' in health.get('capabilities', []))
    return {**result, 'supported_game_versions':health['supported_game_versions'], 'parry_scoring_v1':True}


def apply(h, data, backup, live, state):
    require(state.get('sql_passed') and state['commit'] == data['commit'])
    proof = data.get('verification', {})
    require(proof.get('javascript_http',{}).get('passed') and len(proof['javascript_http'].get('checks',[])) == 6)
    require(proof.get('browser',{}).get('passed') and len(proof['browser'].get('runs',[])) == 2)
    before_services = h.services()
    directory = h.release_directory(before_services['jumpbugi.service'])
    path = directory / 'server/main.py'
    info = h.root_path(path)
    original = path.read_bytes()
    require(lf_sha(original) == OLD_SHA and lf_sha((directory / 'server/schema.sql').read_bytes()) == SCHEMA_SHA)
    require(not h.LATCH.exists() and not h.LATCH.is_symlink())
    h.verify_policies(data)
    before = full_snapshot(h, live)
    clone_url = __import__('psycopg.conninfo',fromlist=['make_conninfo']).make_conninfo(live,dbname=state['database'])
    clone_before = json.loads((Path(state['directory']) / 'cloned-before.json').read_text())
    clone_after = full_snapshot(h, clone_url)
    preserved(h, clone_before, clone_after)
    import psycopg
    with psycopg.connect(clone_url) as connection:
        for run in proof['browser']['runs']:
            row = connection.execute('SELECT player_id::text,nickname,score,game_version,device_type FROM runs WHERE run_id=%s',
                                     (run['run_id'],)).fetchone()
            require(row == tuple(run[k] for k in ('player_id','nickname','score','game_version','device_type')))
    preimage = backup / 'parry-source-preimage'
    preimage.mkdir(mode=0o700)
    h.write_private(preimage / 'release.json', {'candidate_commit':data['commit'],
        'operator_tool_commit':data.get('operator_commit',data['commit']),'before_lf_sha256':OLD_SHA,
        'after_lf_sha256':NEW_SHA,'working_directory':str(directory),'schema_lf_sha256':SCHEMA_SHA})
    descriptor = os.open(preimage / 'main.py',os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600)
    with os.fdopen(descriptor,'wb') as stream:
        stream.write(original); stream.flush(); os.fsync(stream.fileno())
    report = {'status':'failed','new_schema_migration':False,'existing_schema_initialization_unchanged':True,
              'live_qa_writes':0,'source_commit':data['commit'],'operator_tool_commit':data.get('operator_commit',data['commit']),
              'working_directory':str(directory),'backup_directory':str(backup),'source_backup':str(preimage)}
    changed = False
    try:
        require(path.read_bytes() == original)
        changed = True
        h.atomic_source(path,data['decoded']['server/main.py'],info)
        require(not h.LATCH.exists() and not h.LATCH.is_symlink())
        h.command(['systemctl','restart','jumpbugi.service'])
        report['runtime'] = runtime(h)
        after = full_snapshot(h,live)
        preserved(h,before,after)
        h.verify_policies(data)
        after_services = h.services()
        require(all(before_services[name]['MainPID'] == after_services[name]['MainPID'] for name in h.CRITICAL))
        require(before_services['jumpbugi.service']['MainPID'] != after_services['jumpbugi.service']['MainPID'])
        require(all(before_services['jumpbugi.service'][key] == after_services['jumpbugi.service'][key]
                    for key in ('WorkingDirectory','User','Group')))
        require(lf_sha((directory / 'server/schema.sql').read_bytes()) == SCHEMA_SHA)
        require(lf_sha(path.read_bytes()) == NEW_SHA)
        h.write_private(backup / 'parry-preservation.json',{'before':before,'after':after})
        report.update(status='ok',existing_7_objects_preserved=True,roles_and_acls_preserved=True,
            protected_policy_files_unchanged=True,nginx_pg_ssh_pids_unchanged=True,
            only_jumpbugi_restarted=True,source_lf_sha256=NEW_SHA,
            table_counts_after={k:len(v) for k,v in after['rows'].items()})
    except Exception as error:
        report['error_type'] = type(error).__name__
        if changed:
            # The exact prior image already supports the ingest registry. Never
            # restore data, remove routes, or lift the traffic guard during recovery.
            h.atomic_source(path,original,info)
            if not h.LATCH.exists() and not h.LATCH.is_symlink():
                h.command(['systemctl','restart','jumpbugi.service']); h.verify_runtime()
                report['rollback'] = 'exact_registry_aware_source_restored'
            else:
                h.command(['systemctl','stop','jumpbugi.service'])
                report['rollback'] = 'exact_source_restored_guard_kept_service_stopped'
    report['at_utc'] = datetime.now(timezone.utc).isoformat()
    h.write_private(backup / ('parry-apply-' + uuid4().hex + '.json'),report)
    return report


def main():
    require(os.name == 'posix' and os.geteuid() == 0)
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument('step',choices=['stage','apply','cleanup'])
    args = parser.parse_args()
    h = helpers(); data = payload(PAYLOAD_B64)
    if args.step == 'cleanup':
        _,state = read_state(h,data['stage_state'])
        verification = data.get('verification',{}).get('browser')
        matched = verify_browser_results(h,state,verification) if verification else {}
        cleanup_clone(state)
        result = {'status':'ok','clone_api_stopped':True,'clone_deleted_identity_checked':True,**matched}
    else:
        backup = h.verify_backup(data); live = h.private_database_url()
        require(not h.LATCH.exists() and not h.LATCH.is_symlink()); h.verify_policies(data)
        if args.step == 'stage':
            result = stage(h,data,backup,live)
        else:
            _,state = read_state(h,data['stage_state']); result = apply(h,data,backup,live,state)
    print(json.dumps(result,indent=2))
    return 0 if result['status'] == 'ok' else 1


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except Exception as error:
        print(json.dumps({'status':'failed','error_type':type(error).__name__, 'live_database_restored':False,
                          'stage_directory':globals().get('CURRENT_STAGE_DIRECTORY')}))
        sys.exit(1)
