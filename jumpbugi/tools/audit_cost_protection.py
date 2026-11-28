"""Read-only Ubuntu cost/traffic/storage audit; no configuration or DB writes.

Run under the existing app venv as root for a complete server audit. Output
contains selected metrics only, never environment values, DB names, credentials,
OCIDs, metadata/user-data dumps, SQL rows, log contents or raw command errors.
Offline guard tests execute existing source with strict AST checks and fake
subprocess/Path objects; they never invoke live vnStat or systemctl.
"""
from __future__ import annotations

import argparse
import ast
from datetime import datetime, timezone
import importlib.util
import json
import operator
import os
from pathlib import Path
import re
import shlex
import shutil
import subprocess
import sys
from types import SimpleNamespace
import urllib.request


GUARD = '/usr/local/sbin/dev-lab-guard.py'
LATCH = '/var/lib/dev-lab-guard/blocked'
INTERFACE = 'enp0s6'
MONITOR = Path('/home/ubuntu/server-monitor')


def command(arguments, timeout=10):
    return subprocess.run(arguments, capture_output=True, text=True, timeout=timeout,
                          env={**os.environ, 'LC_ALL': 'C'}, check=False)


def probe(function):
    try:
        return function()
    except Exception as error:
        return {'available': False, 'error_type': type(error).__name__}


def number_expression(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return node.value
    if isinstance(node, ast.BinOp) and type(node.op) in (ast.Mult, ast.Pow, ast.Add):
        operation = {ast.Mult: operator.mul, ast.Pow: operator.pow, ast.Add: operator.add}[type(node.op)]
        return operation(number_expression(node.left), number_expression(node.right))
    raise ValueError('Not a numeric constant expression')


def guard_summary(source):
    tree = ast.parse(source)
    constants = {}
    for node in tree.body:
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id in ('WARNING_LIMIT', 'BLOCK_LIMIT'):
                    constants[target.id] = number_expression(node.value)
    strings = {node.value for node in ast.walk(tree)
               if isinstance(node, ast.Constant) and isinstance(node.value, str)}
    return {'source_bytes': len(source.encode()), 'threshold_bytes': constants,
            'checks_updated_timestamp': 'updated' in strings and 'timestamp' in strings,
            'checks_json_version': 'jsonversion' in strings,
            'exception_handler_count': sum(isinstance(node, ast.ExceptHandler) for node in ast.walk(tree)),
            'references_existing_latch': LATCH in strings,
            'indexes_first_interface': any(isinstance(node, ast.Subscript)
                and ast.unparse(node) == "data['interfaces'][0]" for node in ast.walk(tree))}


def offline_guard_tests(source):
    """Mocks are installed BEFORE the actual source imports or main() execute."""
    tree = ast.parse(source)
    approved_imports = {'subprocess', 'json', 'datetime', 'pathlib'}
    approved_calls = {'Path', 'main', 'next', 'print', 'RuntimeError',
                      'subprocess.check_output', 'subprocess.run', 'json.loads',
                      'datetime.now', 'LOCK_FILE.exists', 'LOCK_FILE.touch'}
    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            modules = [alias.name for alias in node.names] if isinstance(node, ast.Import) else [node.module]
            if any(module not in approved_imports for module in modules):
                return {'executed': False, 'reason': 'Guard imports changed; review before mock execution.'}
        if isinstance(node, ast.Call) and ast.unparse(node.func) not in approved_calls:
            return {'executed': False, 'reason': 'Guard call structure changed; review before mock execution.'}
    now = datetime.now(timezone.utc)
    results = []
    scenarios = [
        ('below_warning', 4_999_999_999, False, False, False),
        ('warning_boundary', 5_000_000_000, False, False, False),
        ('block_boundary', 10_000_000_000, False, False, False),
        ('latched_below_warning', 1, True, False, False),
        ('vnstat_command_failure', 1, False, True, False),
        ('missing_current_month', 1, False, False, True),
        ('stale_measurement', 1, False, False, False),
    ]
    for name, tx, latched, fail_command, missing_month in scenarios:
        events, prints = [], []
        document = {'vnstatversion': '2.12', 'jsonversion': '2', 'interfaces': [{
            'name': INTERFACE, 'updated': {'timestamp': now.timestamp() - (3600 if name == 'stale_measurement' else 1)},
            'traffic': {'month': [] if missing_month else [
                {'date': {'year': now.year, 'month': now.month}, 'tx': tx, 'rx': 0}]}}]}

        class FakePath:
            def __init__(self, value):
                if value != LATCH:
                    raise RuntimeError('Unexpected filesystem target blocked by offline harness')

            def exists(self):
                return latched

            def touch(self):
                events.append({'action': 'touch_latch'})

        def check_output(arguments, **kwargs):
            if arguments != ['vnstat', '-i', INTERFACE, '--json']:
                raise RuntimeError('Unexpected command blocked by offline harness')
            if fail_command:
                raise subprocess.CalledProcessError(1, ['vnstat'])
            return json.dumps(document)

        def fake_run(arguments, **kwargs):
            # Record every proposed action, without invoking subprocess.run.
            events.append({'action': 'command', 'arguments': list(arguments)})
            return SimpleNamespace(returncode=0)

        modules = {'subprocess': SimpleNamespace(check_output=check_output, run=fake_run),
                   'json': json, 'datetime': sys.modules['datetime'],
                   'pathlib': SimpleNamespace(Path=FakePath)}

        def restricted_import(module, *args, **kwargs):
            if module not in modules:
                raise RuntimeError('Unexpected import blocked by offline harness')
            return modules[module]

        namespace = {'__name__': '__main__', '__builtins__': {
            '__import__': restricted_import, 'next': next, 'RuntimeError': RuntimeError,
            'print': lambda *values, **kwargs: prints.append(' '.join(map(str, values))),
        }}
        failure = None
        try:
            exec(compile(tree, '<mocked-existing-guard>', 'exec'), namespace)
        except Exception as error:
            failure = type(error).__name__
        commands = [item['arguments'] for item in events if item['action'] == 'command']
        results.append({'scenario': name, 'exception_type': failure, 'proposed_commands': commands,
                        'would_touch_latch': any(item['action'] == 'touch_latch' for item in events),
                        'warning_printed': any(text.startswith('WARNING:') for text in prints),
                        'normal_printed': any(text == 'NORMAL' for text in prints)})
    block = next(row for row in results if row['scenario'] == 'block_boundary')
    failure = next(row for row in results if row['scenario'] == 'vnstat_command_failure')
    return {'executed': True, 'live_commands_executed': 0,
            'ten_gb_stops_only_nginx_and_jumpbugi': block['proposed_commands'] == [['systemctl', 'stop', 'nginx', 'jumpbugi']],
            'vnstat_failure_proposes_service_stop': bool(failure['proposed_commands']),
            'scenarios': results}


def system_units():
    results = {}
    properties = ['ActiveState', 'SubState', 'Result', 'ExecMainStatus', 'UnitFileState',
                  'LastTriggerUSec', 'NextElapseUSecRealtime', 'TimersMonotonic',
                  'ExecMainStartTimestamp', 'ExecMainExitTimestamp']
    for unit in ['dev-lab-monitor.timer', 'dev-lab-monitor.service', 'dev-lab-guard.timer',
                 'dev-lab-guard.service', 'nginx.service', 'jumpbugi.service', 'vnstat.service',
                 'ssh.service', 'ssh.socket', 'postgresql@16-main.service']:
        response = command(['systemctl', 'show', unit, *[f'--property={key}' for key in properties]])
        values = dict(line.split('=', 1) for line in response.stdout.splitlines() if '=' in line)
        results[unit] = {key: values.get(key) for key in properties if values.get(key)}
        results[unit]['query_ok'] = response.returncode == 0
        if unit.endswith('.timer'):
            # Only report numeric time directives; never emit full unit contents.
            configuration = command(['systemctl', 'cat', unit])
            results[unit]['safe_timer_directives'] = [line.strip()
                for line in configuration.stdout.splitlines()
                if re.fullmatch(r'\s*(OnBootSec|OnUnitActiveSec|AccuracySec|RandomizedDelaySec)\s*=\s*[\d.]+\s*(us|ms|s|sec|min|m|h|d)?\s*', line)]
        if unit in ('nginx.service', 'jumpbugi.service'):
            text = command(['systemctl', 'cat', unit]).stdout
            results[unit]['expected_persistent_latch_condition'] = (
                'ConditionPathExists=!' + LATCH in text.splitlines())
    return results


def network_usage():
    response = command(['vnstat', '-i', INTERFACE, '--json'])
    if response.returncode:
        return {'available': False, 'exit_code': response.returncode}
    document = json.loads(response.stdout)
    now = datetime.now(timezone.utc)
    item = next(item for item in document['interfaces'] if item['name'] == INTERFACE)
    row = next(row for row in item['traffic']['month']
               if row['date']['year'] == now.year and row['date']['month'] == now.month)
    return {'available': True, 'interface': INTERFACE, 'vnstat_version': document.get('vnstatversion'),
            'json_version': document.get('jsonversion'), 'month_utc': now.strftime('%Y-%m'),
            'month_tx_bytes': row['tx'], 'month_rx_bytes': row['rx'],
            'measurement_age_seconds': round(now.timestamp() - item['updated']['timestamp'], 2)}


def directory_bytes(location):
    response = command(['du', '-sb', '--', location], timeout=15)
    return int(response.stdout.split()[0]) if response.returncode == 0 else None


def storage_metrics():
    usage = shutil.disk_usage('/')
    fs = os.statvfs('/')
    sizes = {location: directory_bytes(location) for location in [
        '/var/log/nginx', '/var/log/journal', '/var/log/postgresql', '/var/lib/vnstat',
        '/var/lib/postgresql/16/main', '/var/lib/postgresql/16/main/pg_wal',
        '/var/lib/jumpbugi-backups', '/var/backups/jumpbugi', str(MONITOR)]}
    block_result = command(['lsblk', '-bnd', '--json', '--output', 'NAME,SIZE,TYPE'])
    blocks = json.loads(block_result.stdout).get('blockdevices', []) if block_result.returncode == 0 else []
    return {'root_total_bytes': usage.total, 'root_used_bytes': usage.used,
            'root_free_bytes': usage.free, 'inodes_total': fs.f_files, 'inodes_free': fs.f_favail,
            'directory_bytes': sizes, 'physical_blocks': [
                {key: block.get(key) for key in ('name', 'size', 'type')} for block in blocks],
            'growth_rate': 'Single read-only snapshot; no storage growth rate inferred.'}


def private_database_url():
    # Never source shell code or emit the line/value. Supports ordinary one-line
    # systemd EnvironmentFile assignments; ambiguous formats fail without echoing.
    for line in Path('/etc/jumpbugi/backend.env').read_text().splitlines():
        if re.match(r'^\s*DATABASE_URL\s*=', line):
            value = line.split('=', 1)[1].strip()
            parts = shlex.split(value, comments=False, posix=True)
            if len(parts) == 1:
                return parts[0]
            raise ValueError('Unsupported private environment assignment format')
    raise ValueError('Required private configuration entry absent')


def database_metrics():
    import psycopg
    from psycopg import sql
    from psycopg.rows import dict_row

    with psycopg.connect(private_database_url(), row_factory=dict_row, autocommit=True,
                         connect_timeout=3, options='-c default_transaction_read_only=on -c statement_timeout=3000') as connection:
        result = {'available': True, 'read_only': connection.execute('SHOW transaction_read_only').fetchone()['transaction_read_only'],
                  'database_bytes': connection.execute('SELECT pg_database_size(current_database()) AS bytes').fetchone()['bytes']}
        rows = connection.execute("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename LIMIT 50").fetchall()
        counts = {}
        for row in rows:
            name = row['tablename']
            counts[name] = probe(lambda name=name: connection.execute(
                sql.SQL('SELECT count(*) AS rows, pg_total_relation_size(%s) AS bytes FROM public.{}').format(sql.Identifier(name)),
                ('public.' + '"' + name.replace('"', '""') + '"',)).fetchone())
        result['public_tables'] = counts
        result['wal_files_bytes'] = probe(lambda: connection.execute('SELECT sum(size)::bigint AS bytes FROM pg_ls_waldir()').fetchone()['bytes'])
        result['statistics'] = connection.execute(
            'SELECT xact_commit,xact_rollback,tup_inserted,tup_updated,tup_deleted,temp_bytes,deadlocks,stats_reset '
            'FROM pg_stat_database WHERE datname=current_database()').fetchone()
        result['storage_settings'] = connection.execute(
            "SELECT name,setting,unit FROM pg_settings WHERE name IN ('max_wal_size','min_wal_size',"
            "'archive_mode','wal_level','logging_collector','log_rotation_age','log_rotation_size') ORDER BY name").fetchall()
        return result


def log_retention():
    unit = command(['systemctl', 'cat', 'dev-lab-monitor.service']).stdout
    output_modes = []
    unit_paths = []
    for line in unit.splitlines():
        match = re.fullmatch(r'Standard(?:Output|Error)=(journal|inherit|append:(/[^\n]+)|file:(/[^\n]+))', line.strip())
        if match:
            output_modes.append(match.group(1).split(':', 1)[0])
            for value in (match.group(2), match.group(3)):
                if value:
                    location = Path(value)
                    unit_paths.append({'path': value, 'exists': location.is_file(),
                                       'bytes': location.stat().st_size if location.is_file() else None})
    journal_lines = command(['journalctl', '-u', 'dev-lab-monitor.service', '-n', '40', '--no-pager', '-o', 'json'])
    metric_entries = []
    metric_text_entries = 0
    latest_metric_text_us = None
    for line in journal_lines.stdout.splitlines():
        try:
            entry = json.loads(line)
            if (entry.get('SYSLOG_IDENTIFIER') != 'systemd'
                    and re.search(r'cpu|memory|ram|disk|network|rx|tx', entry['MESSAGE'], re.I)):
                metric_text_entries += 1
                latest_metric_text_us = entry.get('__REALTIME_TIMESTAMP')
            message = json.loads(entry['MESSAGE'])
            if isinstance(message, dict) and any(re.search(r'cpu|memory|ram|disk|network|rx|tx', key, re.I) for key in message):
                metric_entries.append(entry.get('__REALTIME_TIMESTAMP'))
        except (ValueError, KeyError, TypeError):
            pass
    rotation = {}
    for location in [Path('/etc/logrotate.conf'), *sorted(Path('/etc/logrotate.d').glob('*'))]:
        if not location.is_file():
            continue
        text = location.read_text(errors='replace')
        directives = []
        for line in text.splitlines():
            line = line.strip()
            if re.fullmatch(r'(daily|weekly|monthly|yearly|compress|delaycompress|dateext|missingok|notifempty|copytruncate)', line):
                directives.append(line)
            elif re.fullmatch(r'(rotate|maxage|minage|size|minsize|maxsize)\s+[\d.kKmMgG]+', line):
                directives.append(line)
        if location.name in ('logrotate.conf', 'nginx', 'postgresql-common') or str(MONITOR) in text:
            rotation[str(location)] = {'safe_directives': directives,
                                       'references_monitor_directory': str(MONITOR) in text}
    journal = command(['systemd-analyze', 'cat-config', 'systemd/journald.conf'])
    allowed = {'Storage', 'SystemMaxUse', 'SystemKeepFree', 'SystemMaxFileSize', 'RuntimeMaxUse',
               'RuntimeKeepFree', 'MaxRetentionSec', 'MaxFileSec'}
    journal_settings = {}
    for line in journal.stdout.splitlines():
        if '=' in line and not line.lstrip().startswith('#'):
            key, value = line.strip().split('=', 1)
            if key in allowed:
                journal_settings[key] = value
    journal_usage = command(['journalctl', '--disk-usage'])
    files = []
    if MONITOR.is_dir():
        visited = 0
        for base, directories, names in os.walk(MONITOR, followlinks=False):
            directories[:] = [name for name in directories if not name.startswith('.') and name != '__pycache__']
            for name in names:
                visited += 1
                if visited > 2000:
                    break
                if Path(name).suffix.lower() in ('.csv', '.log', '.jsonl'):
                    location = Path(base) / name
                    if location.is_symlink():
                        continue
                    stat = location.stat()
                    files.append({'relative_path': str(location.relative_to(MONITOR)), 'bytes': stat.st_size,
                                  'modified_at': datetime.fromtimestamp(stat.st_mtime, timezone.utc).isoformat()})
            if visited > 2000:
                break
    return {'monitor_explicit_output_modes': output_modes,
            'monitor_unit_output_files': unit_paths,
            'monitor_recent_json_metric_entries': len(metric_entries),
            'monitor_recent_text_metric_entries': metric_text_entries,
            'monitor_latest_text_metric_realtime_us': latest_metric_text_us,
            'monitor_latest_metric_realtime_us': metric_entries[-1] if metric_entries else None,
            'logrotate': rotation, 'journal_explicit_limits': journal_settings,
            'journal_disk_usage': journal_usage.stdout.strip() if journal_usage.returncode == 0 else None,
            'monitor_log_files': sorted(files, key=lambda item: item['modified_at'], reverse=True)[:50],
            'monitor_output_paths': probe(monitor_output_paths),
            'monitor_rotation_rule_found': any(item['references_monitor_directory'] for item in rotation.values())}


def monitor_output_paths():
    """Resolve only static CSV/log paths from AST; do not execute the monitor."""
    script = MONITOR / 'monitor.py'
    tree = ast.parse(script.read_text())
    values = {'__file__': str(script)}
    working = command(['systemctl', 'show', 'dev-lab-monitor.service', '--value', '--property=WorkingDirectory']).stdout.strip()
    working_directory = Path(working) if working.startswith('/') else Path('/')

    def resolve(node):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            return node.value
        if isinstance(node, ast.Name) and node.id in values:
            return values[node.id]
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div):
            return Path(resolve(node.left)) / resolve(node.right)
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
            return str(resolve(node.left)) + str(resolve(node.right))
        if isinstance(node, ast.Attribute) and node.attr == 'parent':
            return Path(resolve(node.value)).parent
        if isinstance(node, ast.Call):
            name = ast.unparse(node.func)
            if name in ('Path', 'pathlib.Path') and len(node.args) == 1:
                return Path(resolve(node.args[0]))
            if name == 'Path.home' and not node.args:
                return Path('/home/ubuntu')  # Actual monitor service User=ubuntu.
            if name == 'os.path.join':
                return os.path.join(*(str(resolve(arg)) for arg in node.args))
            if isinstance(node.func, ast.Attribute) and node.func.attr in ('resolve', 'absolute') and not node.args:
                return Path(resolve(node.func.value)).absolute()
        raise ValueError('Dynamic or unsupported output path')

    assignments = [node for node in ast.walk(tree) if isinstance(node, (ast.Assign, ast.AnnAssign))]
    for _ in range(4):
        for node in assignments:
            targets = node.targets if isinstance(node, ast.Assign) else [node.target]
            for target in targets:
                if isinstance(target, ast.Name):
                    try:
                        values[target.id] = resolve(node.value)
                    except (ValueError, TypeError, AttributeError):
                        pass
    candidates = set()
    for value in values.values():
        location = Path(value)
        if location.suffix.lower() in ('.csv', '.log', '.jsonl'):
            candidates.add(location if location.is_absolute() else working_directory / location)
        # A date-based filename can be dynamic while its containing log directory
        # is static. Enumerate only immediate metric files of that exact directory.
        if location.is_absolute() and len(location.parts) > 3 and location.is_dir():
            for suffix in ('*.csv', '*.log', '*.jsonl'):
                candidates.update(list(location.glob(suffix))[:100])
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            value = node.value
            if '\n' not in value and Path(value).suffix.lower() in ('.csv', '.log', '.jsonl'):
                location = Path(value)
                candidates.add(location if location.is_absolute() else working_directory / location)
    results = []
    for location in sorted(candidates, key=str):
        item = {'path': str(location), 'exists': location.is_file()}
        if item['exists']:
            stat = location.stat()
            item.update(bytes=stat.st_size, modified_at=datetime.fromtimestamp(stat.st_mtime, timezone.utc).isoformat())
        results.append(item)
    return results


def nginx_limits():
    response = command(['nginx', '-T'])
    allowed = {'limit_req_zone', 'limit_req', 'limit_conn_zone', 'limit_conn',
               'client_max_body_size', 'limit_req_status', 'limit_conn_status', 'limit_rate', 'limit_rate_after'}
    limits = []
    for line in response.stdout.splitlines():
        stripped = line.strip()
        if stripped and stripped.split()[0] in allowed:
            limits.append(stripped)
    return {'configuration_valid': response.returncode == 0, 'limit_directives': limits,
            'configuration_mentions_query_bearing_request_logging': bool(re.search(r'\$(request|request_uri)\b', response.stdout))}


def oracle_metadata():
    request = urllib.request.Request('http://169.254.169.254/opc/v2/instance/',
                                     headers={'Authorization': 'Bearer Oracle'})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    with opener.open(request, timeout=3) as response:
        raw = response.read(262145)
    if len(raw) > 262144:
        raise ValueError('Metadata response exceeds audit limit')
    document = json.loads(raw)
    config = document.get('shapeConfig', {})
    return {'metadata_available': True, **{key: document.get(key) for key in
            ('shape', 'canonicalRegionName', 'region')},
            'shapeConfig': {key: config.get(key) for key in ('ocpus', 'memoryInGB', 'memoryInGBs')}}


def oracle_access():
    system_sdk = command(['/usr/bin/python3', '-c',
                          'import importlib.util; print(importlib.util.find_spec("oci") is not None)'])
    return {'oci_cli_available': shutil.which('oci') is not None,
            'current_python_oci_sdk_available': importlib.util.find_spec('oci') is not None,
            'system_python_oci_sdk_available': system_sdk.stdout.strip() == 'True' if system_sdk.returncode == 0 else None,
            'ubuntu_oci_config_present': Path('/home/ubuntu/.oci/config').is_file(),
            'root_oci_config_present': Path('/root/.oci/config').is_file(),
            'tenancy_billable_resources_verified': False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline-guard-audit', type=Path,
                        help='Read only the existing guard source field in a saved audit JSON; skip server probes')
    args = parser.parse_args()
    if args.offline_guard_audit:
        source = json.loads(args.offline_guard_audit.read_text(encoding='utf-8-sig'))['guard_sources'][GUARD]
        result = {'guard_ast': guard_summary(source), 'offline_actual_guard': offline_guard_tests(source)}
    else:
        source = Path(GUARD).read_text()
        result = {'audited_at_utc': datetime.now(timezone.utc).isoformat(), 'read_only': True,
                  'guard_ast': probe(lambda: guard_summary(source)),
                  'offline_actual_guard': probe(lambda: offline_guard_tests(source)),
                  'latch_exists': Path(LATCH).exists(),
                  'guard_directory_mode': oct(Path(LATCH).parent.stat().st_mode & 0o777),
                  'latch_filesystem': command(['findmnt', '-n', '-o', 'FSTYPE,TARGET', '-T', str(Path(LATCH).parent)]).stdout.strip(),
                  'units': probe(system_units), 'traffic': probe(network_usage),
                  'storage': probe(storage_metrics), 'database': probe(database_metrics),
                  'logs': probe(log_retention), 'nginx': probe(nginx_limits),
                  'oracle_metadata': probe(oracle_metadata), 'oracle_access': probe(oracle_access)}
    print(json.dumps(result, ensure_ascii=False, indent=2, default=str))


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print(json.dumps({'audit_failed': True, 'error_type': type(error).__name__}))
        sys.exit(1)
