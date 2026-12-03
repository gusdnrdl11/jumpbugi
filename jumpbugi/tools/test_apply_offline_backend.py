"""Pure safety checks for the bounded deployer; no SSH, services or DB access."""
import base64
from copy import deepcopy
import json
from pathlib import Path, PurePosixPath
import stat
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import apply_offline_backend as deploy

ROOT = Path(__file__).resolve().parents[1]
DIRECTORY = '/var/backups/jumpbugi/verified-20261204T000000Z-' + 'a' * 32


def candidate_payload():
    files = {'main.py': ROOT / 'server/main.py', 'schema.sql': ROOT / 'server/schema.sql',
             'migration.sql': ROOT / 'server/ops/offline_analytics_migration.sql'}
    return {'files': {name: base64.b64encode(path.read_bytes()).decode('ascii') for name, path in files.items()},
            'expected_prior_lf_sha256': {'main.py': 'a' * 64, 'schema.sql': 'b' * 64},
            'backup_directory': DIRECTORY, 'backup_verification_sha256': 'c' * 64,
            'policy_sha256': {'/home/ubuntu/server-monitor/monitor.py': 'd' * 64,
                              '/usr/local/libexec/jumpbugi/traffic_guard.py': None},
            'policy_metadata': {'/home/ubuntu/server-monitor/monitor.py': {'uid': 1001, 'gid': 1001, 'mode': '0o664'},
                                '/usr/local/libexec/jumpbugi/traffic_guard.py': None}}


def encode(value):
    return base64.b64encode(json.dumps(value).encode('utf-8')).decode('ascii')


def backup_report():
    archive = DIRECTORY + '/database/qa.dump'
    return {'status': 'ok', 'backup_directory': DIRECTORY,
            'live_counts_before': {'players': 36, 'runs': 177},
            'live_counts_after': {'players': 36, 'runs': 177},
            'service_identities_unchanged': True, 'database_archive': {'path': archive},
            'restore': {'status': 'ok', 'sha256_verified': True, 'identity_checked_before_drop': True,
                        'temporary_database_deleted': True, 'archive': PurePosixPath(archive).name,
                        'public_table_counts': {'players': 36, 'runs': 177, 'run_starts': 178}}}


class PayloadTests(unittest.TestCase):
    def setUp(self):
        # The deployer runs only on Linux; validate its POSIX wire paths while
        # running these pure tests from the Windows development environment.
        self.enterContext(patch.object(deploy, 'BACKUPS', PurePosixPath('/var/backups/jumpbugi')))

    def test_reviewed_sources_and_existing_monitor_metadata_are_accepted(self):
        result = deploy.decode_payload(encode(candidate_payload()))
        self.assertEqual(set(result['decoded_files']), {'main.py', 'schema.sql', 'migration.sql'})
        self.assertEqual(result['policy_metadata']['/home/ubuntu/server-monitor/monitor.py']['uid'], 1001)

    def test_documented_stdin_payload_prefix_compiles(self):
        source = (ROOT / 'tools/apply_offline_backend.py').read_text(encoding='utf-8')
        compile('PAYLOAD_B64 = "fixture"\n' + source, '<approved-stdin-deployer>', 'exec')

    def test_source_and_backup_path_scope_is_fixed(self):
        for path in (DIRECTORY + '/nested', DIRECTORY + '/../else', '/tmp/' + Path(DIRECTORY).name,
                     DIRECTORY.replace('/verified-', '/bad-')):
            value = candidate_payload()
            value['backup_directory'] = path
            with self.subTest(path=path), self.assertRaises(RuntimeError):
                deploy.decode_payload(encode(value))
        value = candidate_payload()
        value['files']['/etc/jumpbugi/backend.env'] = value['files'].pop('main.py')
        with self.assertRaises(RuntimeError):
            deploy.decode_payload(encode(value))

    def test_hash_and_metadata_baselines_must_have_matching_paths_and_types(self):
        for change in ('missing', 'unknown', 'bad_uid', 'bad_mode', 'missing_file_metadata'):
            value = candidate_payload()
            if change == 'missing':
                value['policy_metadata'].pop('/home/ubuntu/server-monitor/monitor.py')
            elif change == 'unknown':
                value['policy_metadata']['/tmp/unapproved'] = None
            elif change == 'bad_uid':
                value['policy_metadata']['/home/ubuntu/server-monitor/monitor.py']['uid'] = True
            elif change == 'bad_mode':
                value['policy_metadata']['/home/ubuntu/server-monitor/monitor.py']['mode'] = '664'
            else:
                value['policy_metadata']['/usr/local/libexec/jumpbugi/traffic_guard.py'] = {'uid': 0, 'gid': 0, 'mode': '0o644'}
            with self.subTest(change=change), self.assertRaises(RuntimeError):
                deploy.decode_payload(encode(value))

    def test_crlf_is_normalized_without_modifying_existing_schema(self):
        schema = (ROOT / 'server/schema.sql').read_text(encoding='utf-8')
        original = schema.split(deploy.MARKER, 1)[0].encode('utf-8')
        self.assertTrue(deploy.existing_schema_compatible(schema.replace('\n', '\r\n').encode('utf-8'), original))
        self.assertFalse(deploy.existing_schema_compatible(schema.replace('score BIGINT', 'score INTEGER', 1).encode(), original))
        value = candidate_payload()
        for name in ('schema.sql', 'migration.sql'):
            raw = base64.b64decode(value['files'][name]).replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
            value['files'][name] = base64.b64encode(raw).decode('ascii')
        deploy.decode_payload(encode(value))

    def test_migration_extra_grants_or_data_changes_are_refused(self):
        schema = (ROOT / 'server/schema.sql').read_text(encoding='utf-8')
        original = (ROOT / 'server/ops/offline_analytics_migration.sql').read_text(encoding='utf-8')
        variants = (original + 'GRANT SELECT ON TABLE public.player_credentials TO jumpbugi_analytics_ro;\n',
                    original.replace('SET LOCAL ROLE jumpbugi;',
                                     'GRANT SELECT ON TABLE public.runs TO PUBLIC;\nSET LOCAL ROLE jumpbugi;'),
                    original.replace('COMMIT;', 'DELETE FROM public.runs;\nCOMMIT;'))
        for migration in variants:
            with self.subTest(migration=migration[-100:]), self.assertRaises(RuntimeError):
                deploy.verify_migration_shape(schema, migration)

    def test_psql_meta_cannot_include_an_external_file_or_command(self):
        self.assertEqual(deploy.sql_without_psql_meta(b'\\set ON_ERROR_STOP on\nBEGIN;\nCOMMIT;\n'), 'BEGIN;\nCOMMIT;\n')
        for meta in ('\\i /tmp/extra.sql', '\\! id', '\\set unexpected value'):
            with self.subTest(meta=meta), self.assertRaises(RuntimeError):
                deploy.sql_without_psql_meta(('\\set ON_ERROR_STOP on\n' + meta + '\n').encode())


class BackupAndPolicyTests(unittest.TestCase):
    def test_verified_backup_must_identify_the_exact_restored_archive_and_counts(self):
        deploy.verify_backup_report(backup_report(), PurePosixPath(DIRECTORY))
        for change in ('bad_count', 'missing_count', 'other_archive', 'not_deleted', 'services_changed'):
            report = backup_report()
            if change == 'bad_count':
                report['restore']['public_table_counts']['runs'] -= 1
            elif change == 'missing_count':
                report['restore'].pop('public_table_counts')
            elif change == 'other_archive':
                report['restore']['archive'] += '.other'
            elif change == 'not_deleted':
                report['restore']['temporary_database_deleted'] = False
            else:
                report['service_identities_unchanged'] = False
            with self.subTest(change=change), self.assertRaises(RuntimeError):
                deploy.verify_backup_report(report, PurePosixPath(DIRECTORY))

    def test_policy_ownership_is_preserved_instead_of_reassigned(self):
        payload = candidate_payload()
        with patch.object(deploy, 'policy_snapshot', return_value=(payload['policy_sha256'], payload['policy_metadata'])):
            deploy.verify_policies(payload)
        changed = deepcopy(payload['policy_metadata'])
        changed['/home/ubuntu/server-monitor/monitor.py']['uid'] = 0
        with patch.object(deploy, 'policy_snapshot', return_value=(payload['policy_sha256'], changed)):
            with self.assertRaises(RuntimeError):
                deploy.verify_policies(payload)

    def test_policy_snapshot_accepts_existing_nonroot_monitor_and_detects_midread_change(self):
        info = SimpleNamespace(st_dev=1, st_ino=2, st_mode=stat.S_IFREG | 0o664,
                               st_uid=1001, st_gid=1001, st_size=3, st_mtime_ns=4)
        path = Mock()
        path.__str__ = Mock(return_value='/home/ubuntu/server-monitor/monitor.py')
        path.exists.return_value = path.is_absolute.return_value = True
        path.resolve.return_value = path
        path.lstat.return_value = info
        with patch.object(deploy, 'POLICIES', ('monitor',)), patch.object(deploy, 'POLICY_DIRECTORIES', ()), \
                patch.object(deploy, 'Path', return_value=path), patch.object(deploy, 'digest', return_value='d' * 64):
            hashes, metadata = deploy.policy_snapshot()
            self.assertEqual(metadata[str(path)], {'uid': 1001, 'gid': 1001, 'mode': '0o664'})
            path.lstat.side_effect = [info, SimpleNamespace(**{**vars(info), 'st_mode': stat.S_IFREG | 0o644})]
            with self.assertRaises(RuntimeError):
                deploy.policy_snapshot()


class RollbackTests(unittest.TestCase):
    def setup_mocks(self, *, empty=True, state='ActiveState=inactive\nMainPID=0\n', latch=False):
        events = []

        def command(arguments):
            events.append(arguments[:])
            return state if arguments[1] == 'show' else ''

        def claims(_url):
            events.append('claims')
            return empty

        self.enterContext(patch.object(deploy, 'command', side_effect=command))
        self.enterContext(patch.object(deploy, 'offline_claims_empty', side_effect=claims))
        atomic = self.enterContext(patch.object(deploy, 'atomic_source'))
        runtime = self.enterContext(patch.object(deploy, 'verify_runtime'))
        marker = self.enterContext(patch.object(deploy, 'LATCH'))
        marker.exists.return_value = latch
        marker.is_symlink.return_value = False
        return events, atomic, runtime

    def test_backend_is_frozen_before_claim_gate_and_prior_runtime_is_checked(self):
        events, atomic, runtime = self.setup_mocks()
        result = deploy.rollback_sources('private-not-emitted', {'main.py': 'path'}, {'main.py': b'old'}, {'main.py': 'info'})
        self.assertEqual(events[:3], [['systemctl', 'stop', 'jumpbugi.service'],
                                     ['systemctl', 'show', 'jumpbugi.service', '-p', 'ActiveState', '-p', 'MainPID'], 'claims'])
        atomic.assert_called_once_with('path', b'old', 'info')
        runtime.assert_called_once_with(require_offline=False)
        self.assertEqual(events[-1], ['systemctl', 'restart', 'jumpbugi.service'])
        self.assertIn('runtime_verified', result)

    def test_any_offline_claim_blocks_old_source_restoration_and_restart(self):
        events, atomic, runtime = self.setup_mocks(empty=False)
        with self.assertRaises(RuntimeError):
            deploy.rollback_sources('private', {'main.py': 'path'}, {'main.py': b'old'}, {'main.py': 'info'})
        atomic.assert_not_called()
        runtime.assert_not_called()
        self.assertFalse(any(isinstance(event, list) and event[1] == 'restart' for event in events))

    def test_failed_stop_verification_prevents_even_the_claim_gate(self):
        events, atomic, runtime = self.setup_mocks(state='ActiveState=active\nMainPID=123\n')
        with self.assertRaises(RuntimeError):
            deploy.rollback_sources('private', {}, {}, {})
        self.assertNotIn('claims', events)
        atomic.assert_not_called()

    def test_existing_guard_latch_is_never_bypassed_during_safe_source_rollback(self):
        events, atomic, runtime = self.setup_mocks(latch=True)
        result = deploy.rollback_sources('private', {'main.py': 'path'}, {'main.py': b'old'}, {'main.py': 'info'})
        atomic.assert_called_once()
        runtime.assert_not_called()
        self.assertIn('guard_blocked', result)
        self.assertFalse(any(isinstance(event, list) and event[1] == 'restart' for event in events))

    def test_old_health_is_accepted_only_for_verified_safe_rollback(self):
        headers = {'access-control-allow-origin': deploy.ORIGIN}

        def probe(path, *, origin=deploy.ORIGIN):
            if origin != deploy.ORIGIN:
                return 403, {}, {}
            if path == '/api/health':
                return 200, {'status': 'ok', 'database': 'ok', 'mode': 'public'}, headers
            return 200, {'items': []}, headers

        with patch.object(deploy, 'probe', side_effect=probe):
            self.assertTrue(deploy.verify_runtime(require_offline=False)['prior_health_verified'])
            with self.assertRaises(RuntimeError):
                deploy.verify_runtime()


if __name__ == '__main__':
    unittest.main()
