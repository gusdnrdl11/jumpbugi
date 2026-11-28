"""Host safety regressions using temporary files and no real host commands."""
from contextlib import ExitStack
import hashlib
import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace
import tempfile
import unittest
from unittest.mock import call, patch


SPEC = importlib.util.spec_from_file_location(
    'finalize_beta_host_under_test', Path(__file__).with_name('finalize_beta_host.py'))
host = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(host)


class FinalizeHostSafetyTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix='jumpbugi-host-safety-')
        self.addCleanup(self.temporary.cleanup)
        self.directory = Path(self.temporary.name)
        self.latch = self.directory / 'blocked'
        self.latch.write_bytes(b'{"reason":"maintenance_test"}\n')
        self.report = self.directory / 'verification.json'
        self.report.write_text(json.dumps({
            'test_boot_id': 'same-test-boot',
            'test_latch_sha256': hashlib.sha256(self.latch.read_bytes()).hexdigest(),
        }), encoding='utf-8')
        self.boot = self.directory / 'boot-id'
        self.boot.write_text('same-test-boot\n', encoding='utf-8')
        self.patches = ExitStack()
        self.addCleanup(self.patches.close)
        self.patches.enter_context(patch.object(host, 'LATCH', self.latch))
        self.patches.enter_context(patch.object(host, 'REPORT', self.report))
        self.patches.enter_context(patch.object(host, 'require_backup', return_value=self.directory))
        # Simulate the privilege gate; no elevated process is created. Directory
        # fsync has no portable Windows equivalent, so only that syscall group
        # is mocked. Latch deletion/recreation uses real temporary files.
        for name, value in (('geteuid', 0), ('umask', 0), ('open', 123456),
                            ('fsync', None), ('close', None), ('fchmod', None)):
            self.patches.enter_context(patch.object(host.os, name, return_value=value, create=True))
        self.patches.enter_context(patch.object(host.os, 'O_DIRECTORY', 0, create=True))
        self.patches.enter_context(patch.object(
            host, 'Path', side_effect=lambda value: self.boot
            if str(value) == '/proc/sys/kernel/random/boot_id' else Path(value)))
        # Any accidentally unmocked process invocation is a test failure.
        self.patches.enter_context(patch.object(
            host.subprocess, 'run', side_effect=AssertionError('Real host commands are forbidden.')))
        self.services = self.patches.enter_context(patch.object(
            host, 'services', side_effect=AssertionError('No live service inspection is permitted.')))
        self.guard = self.patches.enter_context(patch.object(host, 'guard'))
        self.command = self.patches.enter_context(patch.object(host, 'run'))

    def invoke(self, step):
        with patch.object(host.sys, 'argv', ['finalize_beta_host.py', step,
                                           '--backup-dir', str(self.directory)]):
            host.main()

    def test_failed_start_and_failed_guard_restore_latch_and_attempt_both_stops(self):
        def guard(*arguments):
            if arguments == ('--check-recovery',):
                return {'recovery_ready': True}
            if arguments == ('--emergency-stop',):
                raise RuntimeError('Simulated guard failure.')
            self.fail('Unexpected guard command.')

        def command(arguments, **kwargs):
            if arguments == ['systemctl', 'start', 'jumpbugi', 'nginx']:
                self.assertFalse(self.latch.exists(), 'The failure must occur after unlatching.')
                raise RuntimeError('Simulated systemctl start failure.')
            return SimpleNamespace(returncode=0, stdout='')

        self.guard.side_effect = guard
        self.command.side_effect = command
        with self.assertRaisesRegex(RuntimeError, 'Recovery failed'):
            self.invoke('recover')

        self.assertEqual(json.loads(self.latch.read_text())['reason'], 'recovery_failure')
        self.assertEqual(self.guard.call_args_list,
                         [call('--check-recovery'), call('--emergency-stop')])
        self.assertIn(call(['systemctl', 'stop', 'nginx', 'jumpbugi'], check=False),
                      self.command.call_args_list)
        self.services.assert_not_called()

    def test_blocked_check_refuses_same_boot_before_any_service_start(self):
        original_latch = self.latch.read_bytes()
        with self.assertRaisesRegex(RuntimeError, 'actual reboot'):
            self.invoke('blocked-check')

        self.assertEqual(self.latch.read_bytes(), original_latch)
        self.command.assert_not_called()
        self.guard.assert_not_called()
        self.services.assert_not_called()
        self.assertNotIn('blocked-check', json.loads(self.report.read_text()))


if __name__ == '__main__':
    unittest.main()
