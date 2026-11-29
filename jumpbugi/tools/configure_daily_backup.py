"""Install/check the approved daily backup job via SSH stdin and reviewed payload.

PAYLOAD_B64 contains repository files only. PREFLIGHT is the non-secret baseline.
No app configuration, firewall, cost policy, live schema or live rows are changed.
The existing backup verify() restores only to its own fresh temporary database.
"""
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timezone
import base64
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from uuid import uuid4


VENV = '/home/ubuntu/projects/jumpbugi/jumpbugi/.venv/bin/python'
SCRIPT = Path('/usr/local/libexec/jumpbugi/database_backup.py')
BACKUPS = Path('/var/lib/jumpbugi-backups')
TARGETS = {
    'database_backup.py': SCRIPT,
    'jumpbugi-backup.service.example': Path('/etc/systemd/system/jumpbugi-backup.service'),
    'jumpbugi-backup.timer.example': Path('/etc/systemd/system/jumpbugi-backup.timer'),
}


def run(arguments, timeout=30):
    result = subprocess.run(arguments, capture_output=True, text=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError('Approved command failed: ' + Path(arguments[0]).name)
    return result.stdout


def digest(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def load_tool():
    spec = importlib.util.spec_from_file_location('daily_backup_installed', SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def units():
    result = {}
    for name in ('jumpbugi-backup.timer', 'jumpbugi-backup.service', 'nginx.service', 'jumpbugi.service',
                 'postgresql@16-main.service', 'ssh.service', 'dev-lab-guard.timer', 'dev-lab-monitor.timer'):
        value = run(['systemctl', 'show', name, '-p', 'LoadState', '-p', 'ActiveState', '-p', 'SubState',
                     '-p', 'UnitFileState', '-p', 'Result', '-p', 'ExecMainStatus', '-p', 'MainPID',
                     '-p', 'NextElapseUSecRealtime', '-p', 'LastTriggerUSec', '-p', 'ExecMainStartTimestamp'])
        result[name] = dict(line.split('=', 1) for line in value.splitlines() if '=' in line)
    return result


def live_counts():
    import psycopg
    source = None
    for line in Path('/etc/jumpbugi/backend.env').read_text().splitlines():
        key, separator, value = line.partition('=')
        if separator and key.strip() == 'DATABASE_URL':
            source = shlex.split(value, comments=True)[0]
    if not source:
        raise RuntimeError('Private application configuration is unavailable')
    with psycopg.connect(source, connect_timeout=5,
                         options='-c default_transaction_read_only=on -c statement_timeout=3000') as connection:
        return {name: connection.execute('SELECT count(*) FROM ' + name).fetchone()[0]
                for name in ('players', 'runs', 'player_credentials', 'run_starts')}


def protected_files_unchanged():
    before = PREFLIGHT['protected_config_hashes']
    return all((digest(path) if Path(path).is_file() else None) == value for path, value in before.items())


def archive_summary(module):
    result = []
    for archive in sorted(BACKUPS.glob('*.dump')):
        valid = module.valid_managed_backup(archive)
        info = archive.stat()
        manifest_info = archive.with_suffix('.json').stat()
        result.append({'archive': archive.name, 'bytes': info.st_size, 'mode': oct(info.st_mode & 0o777),
                       'manifest_mode': oct(manifest_info.st_mode & 0o777), 'uid': info.st_uid,
                       'sha256_verified': valid is not None,
                       'created_at': valid[0].isoformat() if valid else None,
                       'compression': valid[1]['compression'] if valid else None,
                       'public_table_counts': valid[1]['public_table_counts'] if valid else None})
    return result


def policy_tests(payload):
    # Real symlinks and deletion fixtures live only inside this fresh /tmp tree.
    with tempfile.TemporaryDirectory(prefix='jumpbugi-backup-tests-') as temporary:
        root = Path(temporary).resolve()
        operations = root / 'server' / 'ops'
        operations.mkdir(parents=True)
        for name in ('database_backup.py', 'test_database_backup.py'):
            (operations / name).write_bytes(base64.b64decode(payload[name]))
        sys.path.insert(0, str(operations))
        output = io.StringIO()
        try:
            suite = unittest.defaultTestLoader.discover(str(operations), pattern='test_database_backup.py')
            with redirect_stdout(output), redirect_stderr(output):
                result = unittest.TextTestRunner(stream=output, verbosity=1).run(suite)
        finally:
            sys.path.remove(str(operations))
        report = {'tests_run': result.testsRun, 'failures': len(result.failures),
                  'errors': len(result.errors), 'skipped': len(result.skipped),
                  'passed': result.wasSuccessful(), 'temporary_fixtures_only': True}
        if not result.wasSuccessful():
            raise RuntimeError('Linux backup policy tests did not pass')
        return report


def install():
    payload = json.loads(base64.b64decode(PAYLOAD_B64))
    if set(payload) != set(TARGETS) | {'test_database_backup.py'}:
        raise RuntimeError('Unexpected daily-backup payload')
    before_units = units()
    if before_units['jumpbugi-backup.service']['ActiveState'] == 'active':
        raise RuntimeError('Existing backup is active; do not replace its code')
    if not protected_files_unchanged():
        raise RuntimeError('Protected baseline changed before installation')
    if BACKUPS.is_symlink() or shutil.disk_usage('/var/lib').free < 1_000_000_000:
        raise RuntimeError('Daily-backup target or disk headroom is unsafe')
    test_result = policy_tests(payload)
    before_counts = live_counts()
    now = datetime.now(timezone.utc)
    evidence = Path('/var/backups/jumpbugi') / ('auto-backup-install-' + now.strftime('%Y%m%dT%H%M%SZ') + '-' + uuid4().hex)
    evidence.mkdir(mode=0o700)
    # These directories contain public executable code, not private dump data.
    # mkdir under the private installer umask would otherwise produce 0700 and
    # prevent the ubuntu service from reaching its root-owned 0644 script.
    for directory in (Path('/usr/local/libexec'), SCRIPT.parent):
        if directory.is_symlink():
            raise RuntimeError('Refusing a symlink executable directory')
        directory.mkdir(exist_ok=True)
        if directory.stat().st_uid != 0:
            raise RuntimeError('Executable directories must remain root owned')
        directory.chmod(0o755)
    installed = []
    for name, destination in TARGETS.items():
        if destination.is_symlink() or destination.parent.is_symlink():
            raise RuntimeError('Refusing a symlink installation target')
        destination.parent.mkdir(parents=True, exist_ok=True)
        if destination.exists():
            previous = evidence / (name + '.previous')
            previous.write_bytes(destination.read_bytes())
            previous.chmod(0o600)
        source = base64.b64decode(payload[name]).replace(b'\r\n', b'\n')
        if name.endswith('.py'):
            compile(source, str(destination), 'exec')
        temporary = destination.with_name(destination.name + '.install-tmp')
        with temporary.open('xb') as stream:
            stream.write(source)
            stream.flush()
            os.fsync(stream.fileno())
        temporary.chmod(0o644)
        temporary.replace(destination)
        installed.append({'path': str(destination), 'sha256': digest(destination)})
    run(['systemd-analyze', 'verify', str(TARGETS['jumpbugi-backup.service.example']),
         str(TARGETS['jumpbugi-backup.timer.example'])])
    run(['systemctl', 'daemon-reload'])
    run(['systemctl', 'start', 'jumpbugi-backup.service'], timeout=610)
    module = load_tool()
    archives = archive_summary(module)
    if not archives or not all(row['sha256_verified'] for row in archives):
        raise RuntimeError('A verified compressed service backup is required')
    selected = BACKUPS / archives[-1]['archive']
    restore_output = io.StringIO()
    with redirect_stdout(restore_output):
        module.verify(selected)
    restore = json.loads(restore_output.getvalue())
    if not restore.get('temporary_database_deleted') or not restore.get('identity_checked_before_drop'):
        raise RuntimeError('Fresh backup restore cleanup did not complete')
    run(['systemctl', 'enable', '--now', 'jumpbugi-backup.timer'])
    after_units = units()
    after_counts = live_counts()
    journal = run(['journalctl', '-u', 'jumpbugi-backup.service', '-n', '40', '-o', 'json', '--no-pager'])
    events = []
    for line in journal.splitlines():
        try:
            row = json.loads(json.loads(line).get('MESSAGE', ''))
            if row.get('event') == 'backup':
                events.append({key: row.get(key) for key in ('event', 'status', 'compression', 'sha256_verified', 'free_bytes', 'retention', 'stage', 'error_type') if key in row})
        except (ValueError, TypeError):
            continue
    stable_units = ('nginx.service', 'jumpbugi.service', 'postgresql@16-main.service', 'ssh.service')
    identities_unchanged = all(before_units[name]['MainPID'] == after_units[name]['MainPID'] for name in stable_units)
    report = {'status': 'ok', 'at_utc': now.isoformat(), 'operation': 'install-and-verify',
              'linux_policy_tests': test_result, 'installation_evidence_directory': str(evidence),
              'installed': installed, 'units': after_units, 'archives': archives, 'restore': restore,
              'live_counts_before': before_counts, 'live_counts_after': after_counts,
              'live_counts_unchanged': before_counts == after_counts,
              'app_service_identities_unchanged': identities_unchanged,
              'protected_files_unchanged': protected_files_unchanged(),
              'journal_events': events, 'free_bytes': shutil.disk_usage(BACKUPS).free,
              'new_cloud_resources_created': False,
              'next_run_explanation': 'OnCalendar 04:00 Asia/Seoul; first scheduled wall-clock execution not yet observed'}
    if (not identities_unchanged or not report['protected_files_unchanged']
            or after_units['jumpbugi-backup.timer']['ActiveState'] != 'active'
            or after_units['jumpbugi-backup.timer']['UnitFileState'] != 'enabled'
            or after_units['jumpbugi-backup.service']['ExecMainStatus'] != '0'
            or not any(row.get('status') == 'ok' for row in events)):
        raise RuntimeError('Daily-backup installation verification failed')
    (evidence / 'verification.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(report, indent=2))


def status():
    # SSH may be ready while PostgreSQL and the API are still in normal startup.
    # Observe readiness without starting/restarting or overriding any guard.
    deadline = time.monotonic() + 45
    required = ('nginx.service', 'jumpbugi.service', 'postgresql@16-main.service', 'ssh.service',
                'jumpbugi-backup.timer', 'dev-lab-guard.timer', 'dev-lab-monitor.timer')
    current_units = units()
    while any(current_units[name]['ActiveState'] != 'active' for name in required):
        if time.monotonic() >= deadline:
            raise RuntimeError('Post-reboot services have not reached their normal active state')
        time.sleep(1)
        current_units = units()
    module = load_tool()
    report = {'status': 'ok', 'operation': 'post-reboot-read-only-check',
              'at_utc': datetime.now(timezone.utc).isoformat(), 'units': current_units,
              'boot_id': Path('/proc/sys/kernel/random/boot_id').read_text().strip(),
              'rebooted': Path('/proc/sys/kernel/random/boot_id').read_text().strip() != PREFLIGHT['boot_id'],
              'protected_files_unchanged': protected_files_unchanged(),
              'archives': archive_summary(module), 'live_counts': live_counts(),
              'free_bytes': shutil.disk_usage(BACKUPS).free}
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    try:
        os.umask(0o077)
        if os.geteuid() != 0:
            raise RuntimeError('Root is required for the approved backup setup')
        {'install': install, 'status': status}[sys.argv[1]]()
    except Exception as error:
        print(json.dumps({'status': 'failed', 'error_type': type(error).__name__,
                          'detail': str(error) if isinstance(error, RuntimeError) else 'Private operation failed; no credentials printed'}))
        raise SystemExit(1)
