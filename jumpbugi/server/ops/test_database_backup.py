"""Backup deletion and failure boundaries; uses only private local fixtures."""
from contextlib import nullcontext, redirect_stderr, redirect_stdout
from datetime import datetime, timedelta, timezone
import hashlib
import io
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import MagicMock, patch
import uuid

import database_backup as backup


NOW = datetime(2026, 11, 29, 12, tzinfo=timezone.utc)
SECRET = 'private-database-test-secret-do-not-log'


class BackupPolicyTests(unittest.TestCase):
    def setUp(self):
        # All recursive TemporaryDirectory cleanup stays inside this workspace.
        output = Path(__file__).resolve().parents[2] / 'output'
        output.mkdir(exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(prefix='backup-policy-', dir=output)
        self.root = Path(self.temporary.name).resolve()
        self.root.relative_to(output.resolve())
        self.addCleanup(self.temporary.cleanup)
        self.directory = self.root / 'backups'
        self.directory.mkdir(mode=0o700)
        self.directory_patch = patch.object(backup, 'DIRECTORY', self.directory)
        self.directory_patch.start()
        self.addCleanup(self.directory_patch.stop)

    def pair(self, created, *, data=b'PGDMP-private-fixture', **changes):
        stamp = created.strftime('%Y%m%dT%H%M%SZ')
        archive = self.directory / f'jumpbugi-{stamp}-{uuid.uuid4().hex}.dump'
        archive.write_bytes(data)
        manifest = {
            'managed_by': backup.MANAGED_BY, 'created_at': created.isoformat(),
            'archive': archive.name, 'sha256': hashlib.sha256(data).hexdigest(),
            'public_table_counts': {'players': 2, 'runs': 3},
            'compression': 'gzip:6', 'integrity_verified': True,
        }
        manifest.update(changes)
        archive.with_suffix('.json').write_text(json.dumps(manifest), encoding='utf-8')
        return archive

    def protect_two(self):
        return [self.pair(NOW - timedelta(days=day)) for day in (0, 1)]

    def assert_pair_exists(self, archive):
        self.assertTrue(archive.exists())
        self.assertTrue(archive.with_suffix('.json').exists())

    def mocked_backup(self, *, utility_failure=None):
        """Patch DB/utility boundaries while exercising real file publication."""
        psycopg = ModuleType('psycopg')
        sql = ModuleType('psycopg.sql')
        sql.SQL = MagicMock()
        sql.Identifier = MagicMock()
        conninfo = ModuleType('psycopg.conninfo')
        conninfo.conninfo_to_dict = lambda source: {
            'host': '127.0.0.1', 'dbname': 'fixture', 'user': 'fixture', 'password': SECRET,
        }
        connection = MagicMock()
        connection.execute.side_effect = [
            MagicMock(), MagicMock(), MagicMock(fetchone=lambda: ('snapshot-fixture',)),
            MagicMock(fetchall=lambda: [('players',), ('runs',)]),
            MagicMock(fetchone=lambda: (2,)), MagicMock(fetchone=lambda: (3,)),
        ]
        psycopg.connect = MagicMock()
        psycopg.connect.return_value.__enter__.return_value = connection
        psycopg.sql = sql
        # Only the Windows directory permission representation is simulated.
        original_stat = Path.stat

        def private_directory(path, *args, **kwargs):
            result = original_stat(path, *args, **kwargs)
            if path == self.directory:
                values = list(result)
                values[0] = stat.S_IFDIR | 0o700
                return os.stat_result(values)
            return result

        calls = []

        def utility(arguments, **options):
            calls.append(list(arguments))
            name = Path(arguments[0]).name
            if utility_failure and utility_failure(arguments):
                raise RuntimeError(SECRET)
            if name == 'pg_dump':
                Path(arguments[arguments.index('--file') + 1]).write_bytes(b'PGDMP-consistent-fixture')
            return SimpleNamespace(returncode=0, stdout=b'')

        from contextlib import ExitStack
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(patch.dict(sys.modules, {
            'psycopg': psycopg, 'psycopg.sql': sql, 'psycopg.conninfo': conninfo,
        }))
        stack.enter_context(patch.dict(os.environ, {'DATABASE_URL': SECRET}))
        stack.enter_context(patch.object(Path, 'stat', private_directory))
        stack.enter_context(patch.object(backup.os, 'umask'))
        stack.enter_context(patch.object(backup, 'backup_lock', return_value=nullcontext()))
        free = stack.enter_context(patch.object(backup, 'check_free_space', return_value=2_000_000_000))
        run = stack.enter_context(patch.object(backup, 'checked_run', side_effect=utility))
        return SimpleNamespace(calls=calls, free=free, run=run, psycopg=psycopg)

    def test_retention_deletes_only_before_seven_days_and_preserves_boundary(self):
        self.protect_two()
        boundary = self.pair(NOW - timedelta(days=7))
        expired = self.pair(NOW - timedelta(days=7, seconds=1))
        result = backup.prune_backups(NOW)
        self.assertEqual(result, {'deleted': 1, 'retained': 3})
        self.assert_pair_exists(boundary)
        self.assertFalse(expired.exists())
        self.assertFalse(expired.with_suffix('.json').exists())

    def test_two_latest_verified_pairs_survive_even_when_all_are_expired(self):
        newest = self.pair(NOW - timedelta(days=8))
        second = self.pair(NOW - timedelta(days=9))
        oldest = self.pair(NOW - timedelta(days=10))
        self.assertEqual(backup.prune_backups(NOW), {'deleted': 1, 'retained': 2})
        self.assert_pair_exists(newest)
        self.assert_pair_exists(second)
        self.assertFalse(oldest.exists())

    def test_unmanaged_incomplete_and_noncanonical_files_are_never_deleted(self):
        self.protect_two()
        unmanaged = self.pair(NOW - timedelta(days=12), managed_by='another-tool')
        orphan_dump = self.pair(NOW - timedelta(days=13))
        orphan_dump.with_suffix('.json').unlink()
        orphan_json = self.pair(NOW - timedelta(days=14))
        orphan_json.unlink()
        odd = self.pair(NOW - timedelta(days=15))
        renamed = odd.with_name('operator-snapshot.dump')
        odd.rename(renamed)
        odd.with_suffix('.json').rename(renamed.with_suffix('.json'))
        partial = self.directory / 'jumpbugi-old.partial'
        partial.write_bytes(b'keep')
        before = {path.name: path.read_bytes() for path in self.directory.iterdir()}
        self.assertEqual(backup.prune_backups(NOW)['deleted'], 0)
        self.assertEqual(before, {path.name: path.read_bytes() for path in self.directory.iterdir()})
        self.assert_pair_exists(unmanaged)

    def test_corrupt_archive_and_manifest_are_not_retention_candidates(self):
        self.protect_two()
        corrupted = self.pair(NOW - timedelta(days=12))
        corrupted.write_bytes(b'truncated-or-corrupt')
        malformed = self.pair(NOW - timedelta(days=13))
        malformed.with_suffix('.json').write_text('{not json', encoding='utf-8')
        wrong_name = self.pair(NOW - timedelta(days=14), archive='../outside.dump')
        for archive in (corrupted, malformed, wrong_name):
            self.assertIsNone(backup.valid_managed_backup(archive))
        self.assertEqual(backup.prune_backups(NOW)['deleted'], 0)
        for archive in (corrupted, malformed, wrong_name):
            self.assert_pair_exists(archive)

    def test_symlink_archive_cannot_delete_an_external_fixture(self):
        self.protect_two()
        archive = self.pair(NOW - timedelta(days=12))
        external = self.root / 'external.dump'
        external.write_bytes(archive.read_bytes())
        archive.unlink()
        try:
            archive.symlink_to(external)
        except OSError as error:
            self.skipTest(f'Creating local test symlinks is unavailable: {type(error).__name__}')
        self.assertIsNone(backup.valid_managed_backup(archive))
        self.assertEqual(backup.prune_backups(NOW)['deleted'], 0)
        self.assertTrue(archive.is_symlink())
        self.assertEqual(external.read_bytes(), b'PGDMP-private-fixture')

    def test_symlink_manifest_cannot_delete_an_external_fixture(self):
        self.protect_two()
        archive = self.pair(NOW - timedelta(days=12))
        manifest = archive.with_suffix('.json')
        external = self.root / 'external.json'
        external.write_bytes(manifest.read_bytes())
        manifest.unlink()
        try:
            manifest.symlink_to(external)
        except OSError as error:
            self.skipTest(f'Creating local test symlinks is unavailable: {type(error).__name__}')
        content = external.read_bytes()
        self.assertIsNone(backup.valid_managed_backup(archive))
        self.assertEqual(backup.prune_backups(NOW)['deleted'], 0)
        self.assertTrue(manifest.is_symlink())
        self.assertEqual(external.read_bytes(), content)
        self.assertTrue(archive.exists())

    def test_symlink_protection_is_enforced_without_platform_link_privileges(self):
        self.protect_two()
        archive = self.pair(NOW - timedelta(days=12))
        manifest = archive.with_suffix('.json')
        original_is_symlink = Path.is_symlink
        for link in (archive, manifest):
            with self.subTest(link=link.suffix):
                with patch.object(Path, 'is_symlink', lambda path: path == link or original_is_symlink(path)):
                    self.assertIsNone(backup.valid_managed_backup(archive))
                    self.assertEqual(backup.prune_backups(NOW)['deleted'], 0)
                self.assert_pair_exists(archive)

    def test_free_space_requires_one_billion_bytes_with_an_exact_boundary(self):
        for free, accepted in [(999_999_999, False), (1_000_000_000, True)]:
            with self.subTest(free=free), patch.object(backup.shutil, 'disk_usage', return_value=SimpleNamespace(free=free)):
                if accepted:
                    self.assertEqual(backup.check_free_space(), free)
                else:
                    with self.assertRaises(RuntimeError):
                        backup.check_free_space()

    def test_dump_failure_never_prunes_existing_backups(self):
        old = self.pair(NOW - timedelta(days=12))
        self.mocked_backup(utility_failure=lambda args: Path(args[0]).name == 'pg_dump')
        with patch.object(backup, 'prune_backups') as prune, self.assertRaises(RuntimeError):
            backup.backup()
        prune.assert_not_called()
        self.assert_pair_exists(old)
        self.assertEqual(list(self.directory.glob('*.partial')), [])

    def test_initial_space_failure_never_connects_or_prunes(self):
        old = self.pair(NOW - timedelta(days=12))
        boundary = self.mocked_backup()
        boundary.free.side_effect = RuntimeError('Insufficient free space')
        with patch.object(backup, 'prune_backups') as prune, self.assertRaises(RuntimeError):
            backup.backup()
        boundary.psycopg.connect.assert_not_called()
        boundary.run.assert_not_called()
        prune.assert_not_called()
        self.assert_pair_exists(old)

    def test_full_restore_decode_failure_never_prunes(self):
        old = self.pair(NOW - timedelta(days=12))
        self.mocked_backup(utility_failure=lambda args: Path(args[0]).name == 'pg_restore' and '--list' not in args)
        with patch.object(backup, 'prune_backups') as prune, self.assertRaises(RuntimeError):
            backup.backup()
        prune.assert_not_called()
        self.assert_pair_exists(old)

    def test_post_dump_space_failure_never_prunes(self):
        old = self.pair(NOW - timedelta(days=12))
        boundary = self.mocked_backup()
        boundary.free.side_effect = [2_000_000_000, RuntimeError('Insufficient free space')]
        with patch.object(backup, 'prune_backups') as prune, self.assertRaises(RuntimeError):
            backup.backup()
        prune.assert_not_called()
        self.assert_pair_exists(old)

    def test_manifest_publish_failure_never_prunes(self):
        old = self.pair(NOW - timedelta(days=12))
        self.mocked_backup()
        with patch.object(backup, 'atomic_manifest', side_effect=OSError('write failed')):
            with patch.object(backup, 'prune_backups') as prune, self.assertRaises(OSError):
                backup.backup()
        prune.assert_not_called()
        self.assert_pair_exists(old)

    def test_success_verifies_compression_checksum_and_publication_before_pruning(self):
        boundary = self.mocked_backup()
        captured = []

        def prune(now):
            pairs = list(self.directory.glob('*.dump'))
            self.assertEqual(len(pairs), 1)
            archive = pairs[0]
            result = backup.valid_managed_backup(archive)
            self.assertIsNotNone(result, 'retention must run after a complete valid manifest is published')
            captured.append(result[1])
            return {'deleted': 0, 'retained': 1}

        output = io.StringIO()
        with patch.object(backup, 'prune_backups', side_effect=prune), redirect_stdout(output), redirect_stderr(output):
            backup.backup()
        self.assertEqual(len(captured), 1)
        self.assertEqual(captured[0]['public_table_counts'], {'players': 2, 'runs': 3})
        dump = next(args for args in boundary.calls if Path(args[0]).name == 'pg_dump')
        self.assertIn('--compress=gzip:6', dump)
        restores = [args for args in boundary.calls if Path(args[0]).name == 'pg_restore']
        self.assertTrue(any('--list' in args for args in restores))
        self.assertTrue(any('--list' not in args and '--file' in args for args in restores))
        self.assertNotIn(SECRET, output.getvalue())
        self.assertGreaterEqual(boundary.free.call_count, 2)

    def test_utility_error_does_not_disclose_private_stderr(self):
        output = io.StringIO()
        result = SimpleNamespace(returncode=1, stdout=b'', stderr=SECRET.encode())
        with patch.object(backup.subprocess, 'run', return_value=result):
            with redirect_stdout(output), redirect_stderr(output), self.assertRaises(RuntimeError) as caught:
                backup.checked_run(['pg_dump'])
        self.assertNotIn(SECRET, str(caught.exception) + output.getvalue())

    def test_failure_log_records_stage_without_connection_or_exception_details(self):
        self.mocked_backup(utility_failure=lambda args: Path(args[0]).name == 'pg_dump')
        stdout, stderr = io.StringIO(), io.StringIO()
        with redirect_stdout(stdout), redirect_stderr(stderr), self.assertRaises(RuntimeError):
            backup.backup()
        self.assertEqual(stdout.getvalue(), '')
        event = json.loads(stderr.getvalue())
        self.assertEqual(event, {'event': 'backup', 'status': 'failed', 'stage': 'dump', 'error_type': 'RuntimeError'})
        self.assertNotIn(SECRET, stderr.getvalue())

    def test_environment_cannot_redirect_an_admin_restore_connection(self):
        with patch.dict(os.environ, {'PGHOST': SECRET, 'PGPASSWORD': SECRET, 'DATABASE_URL': SECRET, 'LANG': 'C'}, clear=True):
            self.assertEqual(backup.safe_environment(), {'LANG': 'C'})


if __name__ == '__main__':
    unittest.main()
