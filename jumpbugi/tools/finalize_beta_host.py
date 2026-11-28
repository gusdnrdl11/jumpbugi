"""Approved, bounded host steps. Run as root via SSH stdin with PAYLOAD_B64.

No OCI resources, billing policies, SSH settings or live database rows are changed.
--protect installs reviewed protection; --block exercises real web stops;
--blocked-check verifies the persistent latch; --recover requires healthy telemetry.
"""
import argparse
import base64
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shlex
import subprocess
import sys
import time

LATCH = Path('/var/lib/dev-lab-guard/blocked')
GUARD = '/usr/local/sbin/dev-lab-guard.py'
REPORT = Path('/var/lib/dev-lab-guard/beta-verification.json')


def run(args, *, check=True, timeout=45, data=None):
    result = subprocess.run(args, input=data, text=True, capture_output=True, timeout=timeout)
    if check and result.returncode:
        raise RuntimeError('Command failed: ' + Path(args[0]).name)
    return result


def active(unit):
    return run(['systemctl', 'is-active', unit], check=False).stdout.strip()


def write(path, data, mode=0o644):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.is_symlink():
        raise RuntimeError('Refusing to overwrite a symlink.')
    temporary = path.with_name(path.name + '.beta-tmp')
    with temporary.open('wb') as stream:
        os.fchmod(stream.fileno(), mode)
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())
    temporary.replace(path)


def require_backup(directory):
    base = Path(directory).resolve(strict=True)
    if (base.parent != Path('/var/backups/jumpbugi') or base.stat().st_uid != 0
            or base.stat().st_mode & 0o077):
        raise RuntimeError('An existing private verified backup is required.')
    report = json.loads((base / 'verification.json').read_text())
    if report.get('status') != 'ok' or not report['restore']['temporary_database_deleted']:
        raise RuntimeError('Backup restore verification is required.')
    return base


def guard(*args):
    env = dict(os.environ, DEV_LAB_INTERFACE='enp0s6', DEV_LAB_WARN_BYTES='5000000000',
               DEV_LAB_STOP_BYTES='10000000000', DEV_LAB_MAX_AGE_SECONDS='600', DEV_LAB_MAX_ERRORS='3')
    result = subprocess.run(['/usr/bin/python3', GUARD, *args], env=env,
                            text=True, capture_output=True, timeout=35)
    if result.returncode:
        raise RuntimeError('Guard check failed; services remain protected.')
    return json.loads(result.stdout) if result.stdout.strip() else {}


def services():
    return {unit: active(unit) for unit in ('nginx', 'jumpbugi', 'ssh', 'postgresql@16-main')}


def policy(value):
    return '\n'.join(line for line in value.splitlines() if line and not line.startswith('#'))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('step', choices=['baseline', 'db-check', 'protect', 'block', 'telemetry-block', 'blocked-check', 'recover', 'status'])
    parser.add_argument('--backup-dir', required=True)
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise RuntimeError('Root is required.')
    os.umask(0o077)
    backup = require_backup(args.backup_dir)
    report = json.loads(REPORT.read_text()) if REPORT.exists() else {}
    now = datetime.now(timezone.utc).isoformat()
    result = {'step': args.step, 'at': now}
    if args.step in ('baseline', 'db-check'):
        import psycopg
        settings = {}
        for line in Path('/etc/jumpbugi/backend.env').read_text().splitlines():
            name, separator, value = line.partition('=')
            if separator and name.strip() == 'DATABASE_URL':
                settings['dsn'] = shlex.split(value, comments=True)[0]
        with psycopg.connect(settings['dsn'], connect_timeout=5) as connection:
            connection.execute('SET TRANSACTION READ ONLY')
            current = {}
            for table, key in (('players', 'player_id'), ('runs', 'run_id')):
                rows = connection.execute('SELECT row_to_json(t) FROM ' + table + ' t').fetchall()
                current[table] = {row[0][key]: hashlib.sha256(json.dumps(row[0], sort_keys=True).encode()).hexdigest()
                                  for row in rows}
            baseline_file = backup / 'original-row-digests.json'
            if args.step == 'baseline':
                if baseline_file.exists():
                    raise RuntimeError('Refusing to overwrite an original-row baseline.')
                write(baseline_file, (json.dumps(current) + '\n').encode(), 0o600)
                result['counts'] = {name: len(rows) for name, rows in current.items()}
            else:
                baseline = json.loads(baseline_file.read_text())
                result['original_rows_unchanged'] = all(
                    current.get(table, {}).get(key) == digest
                    for table, rows in baseline.items() for key, digest in rows.items())
                if not result['original_rows_unchanged']:
                    raise RuntimeError('Original database rows changed; stop deployment.')
                result['counts'] = {name: len(rows) for name, rows in current.items()}
                expected = globals().get('EXPECTED_RUNS_B64')
                result['browser_runs'] = []
                if expected:
                    for item in json.loads(base64.b64decode(expected)):
                        rows = connection.execute('SELECT row_to_json(r) FROM runs r WHERE run_id = %s',
                                                  (item['run_id'],)).fetchall()
                        matched = len(rows) == 1 and all(rows[0][0].get(key) == value
                            for key, value in item.items() if key != 'played_at')
                        # PostgreSQL and JS serialize UTC offsets differently.
                        if matched and 'played_at' in item:
                            matched = datetime.fromisoformat(rows[0][0]['played_at']) == datetime.fromisoformat(item['played_at'].replace('Z', '+00:00'))
                        result['browser_runs'].append({'run_id': item['run_id'], 'exactly_one_matching_row': matched})
                        if not matched:
                            raise RuntimeError('Browser result does not match its database row.')
    elif args.step == 'protect':
        if LATCH.exists():
            raise RuntimeError('An existing latch must be investigated before installation.')
        payload = json.loads(base64.b64decode(PAYLOAD_B64))
        mapping = {
            'traffic_guard.py': GUARD,
            'dev-lab-guard.service.example': '/etc/systemd/system/dev-lab-guard.service',
            'dev-lab-guard-failure.service.example': '/etc/systemd/system/dev-lab-guard-failure.service',
            'guard.env.example': '/etc/jumpbugi/guard.env',
            'certbot-guarded-reload.sh.example': '/etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh',
        }
        run(['systemctl', 'stop', 'dev-lab-guard.timer'])
        try:
            for name, destination in mapping.items():
                data = base64.b64decode(payload['server/ops/' + name])
                if name == 'dev-lab-guard.service.example':
                    data = data.replace(b'/usr/local/libexec/jumpbugi/traffic_guard.py', GUARD.encode())
                write(destination, data, 0o600 if name.endswith('.env.example') else
                      0o755 if name.endswith(('.py', '.sh.example')) else 0o644)
            # Keep both existing drop-ins; add the same known persistent latch.
            for unit in ('nginx', 'jumpbugi'):
                write(f'/etc/systemd/system/{unit}.service.d/beta-guard.conf',
                      b'[Unit]\nConditionPathExists=!/var/lib/dev-lab-guard/blocked\n')
            # IPv4 and Oracle InstanceServices rules remain byte-for-byte intact.
            before4 = run(['iptables-save']).stdout
            v6 = '''*filter
:INPUT DROP [0:0]
:FORWARD DROP [0:0]
:OUTPUT ACCEPT [0:0]
-A INPUT -i lo -j ACCEPT
-A INPUT -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT
-A INPUT -p ipv6-icmp -j ACCEPT
-A INPUT -p tcp -m conntrack --ctstate NEW --dport 22 -j ACCEPT
-A INPUT -p tcp -m conntrack --ctstate NEW --dport 80 -j ACCEPT
-A INPUT -p tcp -m conntrack --ctstate NEW --dport 443 -j ACCEPT
COMMIT
'''
            # Refuse to replace unexpected IPv6 rules; current audited baseline was empty.
            current6 = run(['ip6tables-save']).stdout
            actual_rules = [line for line in current6.splitlines() if line.startswith('-A ')]
            if actual_rules:
                raise RuntimeError('Unexpected IPv6 policy; inspect before replacing.')
            run(['ip6tables-restore', '--test'], data=v6)
            run(['ip6tables-restore'], data=v6)
            write('/etc/iptables/rules.v6', run(['ip6tables-save']).stdout.encode(), 0o600)
            if policy(run(['iptables-save']).stdout) != policy(before4):
                raise RuntimeError('IPv4 policy changed unexpectedly.')
            run(['systemctl', 'daemon-reload'])
            run(['systemctl', 'reset-failed', 'dev-lab-guard.service', 'dev-lab-guard-failure.service'], check=False)
            result['guard'] = guard()
            if result['guard'].get('action') not in ('ok', 'warn'):
                raise RuntimeError('Telemetry must be healthy before continuing.')
            result['ipv4_preserved'] = True
            result['ipv6_default_drop'] = True
        finally:
            run(['systemctl', 'start', 'dev-lab-guard.timer'])
    elif args.step in ('block', 'telemetry-block'):
        if LATCH.exists():
            raise RuntimeError('Existing latch is not a new test latch.')
        report['test_boot_id'] = Path('/proc/sys/kernel/random/boot_id').read_text().strip()
        result['before'] = services()
        if any(value != 'active' for value in result['before'].values()):
            raise RuntimeError('Baseline services must be active before the real stop test.')
        if args.step == 'block':
            guard('--emergency-stop')
        else:
            # Exercise real collector failure, without altering counters, limits,
            # the vnStat database or its daemon. The override exists only in /run.
            override = Path('/run/systemd/system/dev-lab-guard.service.d/beta-telemetry-test.conf')
            fixture_env = Path('/run/jumpbugi-beta-telemetry-test.env')
            if override.exists() or fixture_env.exists():
                raise RuntimeError('Unexpected runtime test files already exist.')
            run(['systemctl', 'stop', 'dev-lab-guard.timer'])
            try:
                good = guard()
                if good.get('action') not in ('ok', 'warn'):
                    raise RuntimeError('Start the failure test from healthy real telemetry.')
                write(fixture_env, b'DEV_LAB_INTERFACE=jumpbugi_missing\n', 0o600)
                write(override, b'[Service]\nEnvironmentFile=/run/jumpbugi-beta-telemetry-test.env\n')
                run(['systemctl', 'daemon-reload'])
                result['consecutive_errors'] = []
                for expected in (1, 2, 3):
                    run(['systemctl', 'start', 'dev-lab-guard.service'])
                    state = json.loads(Path('/var/lib/dev-lab-guard/state.json').read_text())
                    result['consecutive_errors'].append(state['errors'])
                    if state['errors'] != expected or LATCH.exists() != (expected == 3):
                        raise RuntimeError('Collector failure did not follow the fixed three-error policy.')
            finally:
                if override.exists():
                    override.unlink()
                if fixture_env.exists():
                    fixture_env.unlink()
                run(['systemctl', 'daemon-reload'])
                run(['systemctl', 'start', 'dev-lab-guard.timer'])
        if not LATCH.exists():
            raise RuntimeError('Real stop did not persist the latch.')
        report['test_latch_sha256'] = hashlib.sha256(LATCH.read_bytes()).hexdigest()
        result['after'] = services()
        if (result['after']['nginx'] == 'active' or result['after']['jumpbugi'] == 'active'
                or result['after']['ssh'] != 'active' or result['after']['postgresql@16-main'] != 'active'):
            raise RuntimeError('Real stop must affect only the public web services.')
    elif args.step == 'blocked-check':
        if (not LATCH.exists() or hashlib.sha256(LATCH.read_bytes()).hexdigest()
                != report.get('test_latch_sha256')):
            raise RuntimeError('The exact test latch was not preserved.')
        result['rebooted'] = Path('/proc/sys/kernel/random/boot_id').read_text().strip() != report['test_boot_id']
        if not result['rebooted']:
            raise RuntimeError('This verification requires an actual reboot while latched.')
        # systemctl may exit zero when a Condition skips start; verify actual states.
        run(['systemctl', 'start', 'nginx', 'jumpbugi'], check=False)
        result['services'] = services()
        if result['services']['nginx'] == 'active' or result['services']['jumpbugi'] == 'active':
            raise RuntimeError('A latched public service restarted.')
        if result['services']['ssh'] != 'active' or result['services']['postgresql@16-main'] != 'active':
            raise RuntimeError('SSH and database must remain active while web is blocked.')
        result['hook'] = run(['/etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh']).returncode
    elif args.step == 'recover':
        # Only remove this invocation's exact maintenance-test latch, after good data.
        if (not LATCH.exists() or hashlib.sha256(LATCH.read_bytes()).hexdigest()
                != report.get('test_latch_sha256')):
            raise RuntimeError('Refusing to remove an unknown protection latch.')
        result['guard'] = guard('--check-recovery')
        if not result['guard'].get('recovery_ready'):
            raise RuntimeError('Recovery requires healthy telemetry and TX below the block limit.')
        run(['/usr/sbin/nginx', '-t'])
        # The user approved this bounded block/reboot/recovery exercise.
        try:
            LATCH.unlink()
            fd = os.open(LATCH.parent, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
            run(['systemctl', 'reset-failed', 'nginx', 'jumpbugi'], check=False)
            run(['systemctl', 'start', 'jumpbugi', 'nginx'])
            result['services'] = services()
            if any(value != 'active' for value in result['services'].values()):
                raise RuntimeError('Recovery did not start every required service.')
        except Exception:
            try:
                guard('--emergency-stop')
            except Exception:
                try:
                    if not LATCH.exists():
                        write(LATCH, b'{"reason":"recovery_failure"}\n', 0o600)
                finally:
                    run(['systemctl', 'stop', 'nginx', 'jumpbugi'], check=False)
            raise RuntimeError('Recovery failed; protection stop was attempted.')
    else:
        result.update(services=services(), latched=LATCH.exists(), guard=guard('--check-recovery'))
    report[args.step] = result
    write(REPORT, (json.dumps(report, indent=2) + '\n').encode(), 0o600)
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(json.dumps({'status': 'failed', 'error_type': type(error).__name__,
                          'detail': str(error) if isinstance(error, RuntimeError) else 'Inspect private host state.'}))
        sys.exit(1)
