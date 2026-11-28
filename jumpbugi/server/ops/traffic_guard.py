"""vnStat v2 guard; test with --fixture FILE --dry-run (never stops services).

Persistent quota/error latch is intentionally never removed by this program.
No database, SSH, instance, firewall, or network-interface stop actions exist.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time


STATE_DIR = Path('/var/lib/dev-lab-guard')
SERVICES = ('nginx.service', 'jumpbugi.service')
WARNING_LIMIT = 5_000_000_000
BLOCK_LIMIT = 10_000_000_000
MAX_AGE_SECONDS = 600
MAX_ERRORS = 3


def validate_previous(previous):
    """A damaged guard state must fail the process, never reset consumption."""
    if not isinstance(previous, dict):
        raise ValueError('Guard state must be an object.')
    errors = previous.get('errors', 0)
    if isinstance(errors, bool) or not isinstance(errors, int) or errors < 0:
        raise ValueError('Guard error count is invalid.')
    if 'month' in previous or 'tx' in previous:
        month, tx = previous.get('month'), previous.get('tx')
        if not isinstance(month, str) or len(month) != 7:
            raise ValueError('Guard month is invalid.')
        if datetime.strptime(month, '%Y-%m').strftime('%Y-%m') != month:
            raise ValueError('Guard month is invalid.')
        if isinstance(tx, bool) or not isinstance(tx, int) or tx < 0:
            raise ValueError('Guard saved TX is invalid.')


def monthly_tx(document, interface, now, max_age=600):
    """Reject unknown versions/units, stale clocks, and an absent current month."""
    if str(document.get('jsonversion')) != '2':
        raise ValueError('Unsupported vnStat JSON version; expected byte-based v2.')
    matches = [item for item in document['interfaces'] if item['name'] == interface]
    if len(matches) != 1:
        raise ValueError('Configured interface is missing or duplicated.')
    item = matches[0]
    timestamp = item['updated']['timestamp']
    if isinstance(timestamp, bool) or not isinstance(timestamp, (int, float)):
        raise ValueError('Invalid vnStat update timestamp.')
    if not -60 <= now.timestamp() - timestamp <= max_age:
        raise ValueError('vnStat data is stale or the system clock is inconsistent.')
    rows = [row for row in item['traffic']['month']
            if row['date']['year'] == now.year and row['date']['month'] == now.month]
    if len(rows) != 1:
        raise ValueError('The current UTC calendar month is missing or duplicated.')
    value = rows[0]['tx']
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError('Monthly TX must be a nonnegative integer number of bytes.')
    return value


def assess(document, interface, previous, now, *, warn_bytes=WARNING_LIMIT,
           stop_bytes=BLOCK_LIMIT, max_age=MAX_AGE_SECONDS, max_errors=MAX_ERRORS):
    if (not 0 < warn_bytes < stop_bytes or warn_bytes > WARNING_LIMIT
            or stop_bytes > BLOCK_LIMIT or not 1 <= max_errors <= MAX_ERRORS
            or not 1 <= max_age <= MAX_AGE_SECONDS):
        raise ValueError('Invalid or weakened guard thresholds.')
    validate_previous(previous)
    month = now.strftime('%Y-%m')
    state = dict(previous)
    state.update(checked_at=now.isoformat())
    try:
        tx = monthly_tx(document, interface, now, max_age)
        if previous.get('month', month) > month:
            raise ValueError('The guard month moved backwards; investigate the clock.')
        if previous.get('month') == month and tx < previous.get('tx', 0):
            raise ValueError('Current-month TX decreased; investigate a counter reset.')
    except (AttributeError, KeyError, TypeError, ValueError) as error:
        state['errors'] = previous.get('errors', 0) + 1
        state['reason'] = 'telemetry_error'
        state['detail'] = str(error)
        return state, 'block' if state['errors'] >= max_errors else 'error'
    state.update(month=month, tx=tx, errors=0, reason='quota' if tx >= stop_bytes else 'healthy')
    state.pop('detail', None)
    return state, 'block' if tx >= stop_bytes else 'warn' if tx >= warn_bytes else 'ok'


def atomic_json(path, value, mode=0o600):
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent,
                                         prefix=path.name + '.', delete=False) as output:
            temporary = Path(output.name)
            json.dump(value, output, sort_keys=True)
            output.write('\n')
            output.flush()
            os.fsync(output.fileno())
        temporary.chmod(mode)
        temporary.replace(path)
        # fsync(file) alone does not make the new directory entry durable after
        # a crash. Linux is the deployment target; portable policy tests run on
        # Windows without opening directories as file descriptors.
        if os.name == 'posix':
            directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)
    finally:
        if temporary and temporary.exists():
            temporary.unlink()


def stop_public_services(reason):
    """Try both stops even if writing a persistent latch fails (e.g. full disk)."""
    failure = None
    try:
        STATE_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
        # systemd's root manager checks ConditionPathExists; service users do not
        # need read/traverse access to the existing private guard directory.
        if not (STATE_DIR / 'blocked').exists():
            atomic_json(STATE_DIR / 'blocked', {'reason': reason, 'at': time.time()}, 0o600)
    except OSError as error:
        failure = error
    result = subprocess.run(['/usr/bin/systemctl', 'stop', *SERVICES],
                            check=False, timeout=20, capture_output=True)
    if failure or result.returncode:
        raise RuntimeError('Public-service stop/latch failed; manual intervention required.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--fixture', type=Path)
    parser.add_argument('--emergency-stop', action='store_true')
    parser.add_argument('--check-recovery', action='store_true',
                        help='Read live telemetry and saved state without clearing the latch.')
    args = parser.parse_args()
    if args.fixture and not args.dry_run:
        parser.error('--fixture is only permitted with --dry-run')
    if args.check_recovery and (args.dry_run or args.fixture or args.emergency_stop):
        parser.error('--check-recovery cannot be combined with other modes')
    if args.emergency_stop:
        if args.dry_run:
            print(json.dumps({'action': 'would_block', 'services': SERVICES}))
        else:
            stop_public_services('guard_process_failure')
        return

    interface = os.environ.get('DEV_LAB_INTERFACE', '')
    if not interface or interface.startswith('REPLACE_'):
        raise ValueError('Set DEV_LAB_INTERFACE to the verified public interface.')
    thresholds = {
        'warn_bytes': int(os.environ.get('DEV_LAB_WARN_BYTES', '5000000000')),
        'stop_bytes': int(os.environ.get('DEV_LAB_STOP_BYTES', '10000000000')),
        'max_age': int(os.environ.get('DEV_LAB_MAX_AGE_SECONDS', '600')),
        'max_errors': int(os.environ.get('DEV_LAB_MAX_ERRORS', '3')),
    }
    # vnStat's calendar boundaries follow the daemon's timezone. Confirm that the
    # host/vnstat daemon is UTC before adopting this template; TZ here is not enough.
    now = datetime.now(timezone.utc)
    previous = {}
    lock = None
    if not args.dry_run and not args.check_recovery:
        import fcntl  # Linux only; pure functions/tests remain portable.
        STATE_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
        lock = (STATE_DIR / 'guard.lock').open('a')
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if (STATE_DIR / 'blocked').exists():
            stop_public_services('existing_latch')
            print(json.dumps({'action': 'blocked', 'reason': 'existing_latch'}))
            return
        if (STATE_DIR / 'state.json').exists():
            previous = json.loads((STATE_DIR / 'state.json').read_text(encoding='utf-8'))
    elif args.check_recovery and (STATE_DIR / 'state.json').exists():
        previous = json.loads((STATE_DIR / 'state.json').read_text(encoding='utf-8'))
    try:
        if args.fixture:
            document = json.loads(args.fixture.read_text(encoding='utf-8'))
        else:
            result = subprocess.run(['/usr/bin/vnstat', '--json', 'm', '-i', interface],
                                    capture_output=True, text=True, timeout=8, check=True)
            document = json.loads(result.stdout)
    except (OSError, subprocess.SubprocessError, ValueError):
        # Do not replace unknown consumption with zero on command/JSON failures.
        document = {}
    state, action = assess(document, interface, previous, now, **thresholds)
    if args.check_recovery:
        ready = action in ('ok', 'warn')
        print(json.dumps({'action': 'recovery_check', 'recovery_ready': ready,
                          'latched': (STATE_DIR / 'blocked').exists(), **state}))
        return 0 if ready else 1
    if not args.dry_run:
        atomic_json(STATE_DIR / 'state.json', state)
        if action == 'block':
            stop_public_services(state['reason'])
    print(json.dumps({'action': 'would_' + action if args.dry_run else action, **state}))


if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception:
        # Never print arbitrary subprocess output, environment or tracebacks.
        # OnFailure on the installed service provides the emergency stop/latch.
        print('Traffic guard failed; check the service and failure-handler units.', file=sys.stderr)
        sys.exit(1)
