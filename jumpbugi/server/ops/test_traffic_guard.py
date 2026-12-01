"""Portable policy checks; never invoke systemctl or inspect live counters."""
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import MagicMock, patch

import traffic_guard
from traffic_guard import assess


NOW = datetime(2026, 11, 28, 12, tzinfo=timezone.utc)


def fixture(tx=0, *, timestamp=NOW.timestamp(), month=11):
    return {'jsonversion': '2', 'interfaces': [{'name': 'ens3',
            'updated': {'timestamp': timestamp}, 'traffic': {'month': [
                {'date': {'year': 2026, 'month': month}, 'tx': tx}]}}]}


class GuardPolicyTests(unittest.TestCase):
    def test_read_only_audited_vnstat_format_with_synthetic_values(self):
        source = Path(__file__).parent / 'fixtures' / 'vnstat-2.12-format.json'
        document = json.loads(source.read_text(encoding='utf-8'))
        state, action = assess(document, 'enp0s6', {}, NOW)
        self.assertEqual((action, state['tx'], state['month']),
                         ('ok', 4_999_999_999, '2026-11'))

    def test_decimal_threshold_boundaries(self):
        for tx, expected in [(4_999_999_999, 'ok'), (5_000_000_000, 'warn'),
                             (9_999_999_999, 'warn'), (10_000_000_000, 'block')]:
            with self.subTest(tx=tx):
                self.assertEqual(assess(fixture(tx), 'ens3', {}, NOW)[1], expected)

    def test_three_persisted_telemetry_failures_block(self):
        previous = {}
        for expected in ('error', 'error', 'block'):
            previous, action = assess({}, 'ens3', previous, NOW)
            self.assertEqual(action, expected)
        self.assertEqual(previous['errors'], 3)

    def test_recovery_clears_error_count(self):
        previous, _ = assess({}, 'ens3', {}, NOW)
        current, action = assess(fixture(10), 'ens3', previous, NOW)
        self.assertEqual((action, current['errors']), ('ok', 0))

    def test_error_count_survives_a_new_process_state_roundtrip(self):
        previous = {'month': '2026-11', 'tx': 7_000_000_000}
        for document, expected in [(None, 'error'),
                                   (fixture(timestamp=NOW.timestamp() - 601), 'error'),
                                   (fixture(1), 'block')]:
            previous, action = assess(document, 'ens3', json.loads(json.dumps(previous)), NOW)
            self.assertEqual(action, expected)
            self.assertEqual(previous['tx'], 7_000_000_000)

    def test_stale_missing_month_bad_units_and_wrong_interface_are_errors(self):
        unsupported = fixture()
        unsupported['jsonversion'] = '1'
        negative = fixture(-1)
        boolean = fixture(True)
        for document, interface in [(fixture(timestamp=NOW.timestamp() - 601), 'ens3'),
                                    (fixture(month=10), 'ens3'), (unsupported, 'ens3'),
                                    (fixture(), 'wrong'), (negative, 'ens3'), (boolean, 'ens3')]:
            with self.subTest(document=document, interface=interface):
                self.assertEqual(assess(document, interface, {}, NOW)[1], 'error')

    def test_rollback_is_not_treated_as_a_new_quota(self):
        previous = {'month': '2026-11', 'tx': 7_000_000_000}
        self.assertEqual(assess(fixture(1), 'ens3', previous, NOW)[1], 'error')
        december = datetime(2026, 12, 1, tzinfo=timezone.utc)
        state, action = assess(fixture(1, month=12, timestamp=december.timestamp()),
                               'ens3', previous, december)
        self.assertEqual((action, state['tx']), ('ok', 1))

    def test_missing_new_month_does_not_compare_new_counter_to_old_month(self):
        december = datetime(2026, 12, 1, tzinfo=timezone.utc)
        previous = {'month': '2026-11', 'tx': 7_000_000_000}
        after_error, action = assess({}, 'ens3', previous, december)
        self.assertEqual(action, 'error')
        state, action = assess(fixture(1, month=12, timestamp=december.timestamp()),
                               'ens3', after_error, december)
        self.assertEqual((action, state['tx'], state['errors']), ('ok', 1, 0))

    def test_month_boundary_delayed_publication_blocks_after_three_polls(self):
        # A fresh-enough November snapshot can lack December until vnStat saves.
        # These are synthetic timestamps matching the observed guard poll spacing.
        december = datetime(2026, 12, 1, tzinfo=timezone.utc)
        november_tx = 300_000_000
        document = fixture(november_tx, month=11,
                           timestamp=(december - timedelta(seconds=30)).timestamp())
        previous = {'month': '2026-11', 'tx': november_tx, 'errors': 0}
        for number, (seconds, expected) in enumerate(
                [(7, 'error'), (68, 'error'), (129, 'block')], start=1):
            with self.subTest(seconds=seconds):
                previous, action = assess(document, 'ens3',
                                          json.loads(json.dumps(previous)),
                                          december + timedelta(seconds=seconds))
                self.assertEqual((action, previous['errors']), (expected, number))
                self.assertEqual((previous['month'], previous['tx']),
                                 ('2026-11', november_tx))
                self.assertEqual(previous['reason'], 'telemetry_error')
                self.assertIn('current UTC calendar month', previous['detail'])

    def test_month_boundary_publication_within_ninety_seconds_recovers(self):
        # Model publication delays only; this does not run or configure vnStat.
        december = datetime(2026, 12, 1, tzinfo=timezone.utc)
        november_tx = 300_000_000
        for delay, expected_actions in [(60, ['error', 'ok', 'ok']),
                                         (90, ['error', 'error', 'ok'])]:
            with self.subTest(publication_delay_seconds=delay):
                previous = {'month': '2026-11', 'tx': november_tx, 'errors': 0}
                actions = []
                for seconds in (7, 68, 129):
                    published = seconds >= delay
                    timestamp = (december + timedelta(seconds=delay) if published
                                 else december - timedelta(seconds=30)).timestamp()
                    document = fixture(10_000 if published else november_tx,
                                       month=12 if published else 11, timestamp=timestamp)
                    previous, action = assess(document, 'ens3',
                                              json.loads(json.dumps(previous)),
                                              december + timedelta(seconds=seconds))
                    actions.append(action)
                self.assertEqual(actions, expected_actions)
                self.assertEqual((previous['month'], previous['tx'], previous['errors']),
                                 ('2026-12', 10_000, 0))
                self.assertNotIn('detail', previous)
                # A real month change must not relax the existing quota limits.
                now = december + timedelta(seconds=130)
                for tx, expected in [(5_000_000_000, 'warn'), (10_000_000_000, 'block')]:
                    self.assertEqual(assess(fixture(tx, month=12, timestamp=now.timestamp()),
                                            'ens3', previous, now)[1], expected)

    def test_clock_month_rollback_keeps_the_saved_counter_and_blocks(self):
        previous = {'month': '2026-12', 'tx': 7_000_000_000, 'errors': 2}
        state, action = assess(fixture(1), 'ens3', previous, NOW)
        self.assertEqual((action, state['month'], state['tx']),
                         ('block', '2026-12', 7_000_000_000))

    def test_invalid_saved_state_is_never_treated_as_empty_state(self):
        for previous in [[], {'errors': -1}, {'errors': True}, {'errors': '2'},
                         {'month': '2026-11'}, {'tx': 100},
                         {'month': '2026-13', 'tx': 1},
                         {'month': '2026-11', 'tx': -1},
                         {'month': '2026-11', 'tx': True}]:
            with self.subTest(previous=previous), self.assertRaises(ValueError):
                assess(fixture(1), 'ens3', previous, NOW)

    def test_environment_options_cannot_weaken_existing_limits(self):
        for options in [{'warn_bytes': 5_000_000_001},
                        {'stop_bytes': 10_000_000_001},
                        {'max_age': 601}, {'max_errors': 4}]:
            with self.subTest(options=options), self.assertRaises(ValueError):
                assess(fixture(), 'ens3', {}, NOW, **options)

    def test_latch_written_before_only_public_services_are_stopped(self):
        directory = MagicMock()
        saved = {}
        directory.__truediv__.return_value.exists.side_effect = lambda: bool(saved)

        def save(path, value, mode):
            self.assertEqual(mode, 0o600)
            saved.update(value)

        def stopped(arguments, **options):
            self.assertTrue(saved)
            self.assertEqual(arguments, ['/usr/bin/systemctl', 'stop',
                                          'nginx.service', 'jumpbugi.service'])
            return type('Result', (), {'returncode': 0})()

        with patch.object(traffic_guard, 'STATE_DIR', directory), \
                patch.object(traffic_guard, 'atomic_json', side_effect=save), \
                patch.object(traffic_guard.subprocess, 'run', side_effect=stopped):
            traffic_guard.stop_public_services('quota')
            traffic_guard.stop_public_services('existing_latch')
        self.assertEqual(saved['reason'], 'quota')
        directory.mkdir.assert_called_with(mode=0o700, parents=True, exist_ok=True)

    def test_latch_write_failure_still_attempts_service_stop(self):
        directory = MagicMock()
        directory.__truediv__.return_value.exists.return_value = False
        with patch.object(traffic_guard, 'STATE_DIR', directory), \
                patch.object(traffic_guard, 'atomic_json', side_effect=OSError('disk full')), \
                patch.object(traffic_guard.subprocess, 'run') as stopped:
            stopped.return_value.returncode = 0
            with self.assertRaises(RuntimeError):
                traffic_guard.stop_public_services('quota')
            self.assertEqual(stopped.call_args.args[0][-2:], ['nginx.service', 'jumpbugi.service'])

    def test_emergency_dry_run_does_not_write_latch_or_stop_services(self):
        with patch('sys.argv', ['traffic_guard.py', '--emergency-stop', '--dry-run']), \
                patch.object(traffic_guard, 'stop_public_services') as stopped, \
                patch('builtins.print'):
            traffic_guard.main()
            stopped.assert_not_called()

    def recovery_check(self, directory, result, *, now=NOW):
        with patch('sys.argv', ['traffic_guard.py', '--check-recovery']), \
                patch.dict(os.environ, {'DEV_LAB_INTERFACE': 'ens3'}, clear=True), \
                patch.object(traffic_guard, 'STATE_DIR', directory), \
                patch.object(traffic_guard, 'datetime', wraps=datetime) as clock, \
                patch.object(traffic_guard.subprocess, 'run') as command, \
                patch.object(traffic_guard, 'atomic_json') as write, \
                patch('builtins.print') as output:
            clock.now.return_value = now
            if isinstance(result, Exception):
                command.side_effect = result
            else:
                command.return_value.stdout = json.dumps(result)
            status = traffic_guard.main()
            write.assert_not_called()
            self.assertEqual(command.call_count, 1)
            self.assertEqual(command.call_args.args[0][0], '/usr/bin/vnstat')
            return status, json.loads(output.call_args.args[0])

    def test_read_only_recovery_never_clears_the_existing_latch(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory / 'blocked').write_text('quota', encoding='utf-8')
            original = json.dumps({'month': '2026-11', 'tx': 6_000_000_000, 'errors': 3})
            (directory / 'state.json').write_text(original, encoding='utf-8')
            status, report = self.recovery_check(directory, fixture(6_000_000_001))
            self.assertEqual((status, report['recovery_ready'], report['latched']), (0, True, True))
            self.assertEqual((directory / 'blocked').read_text(encoding='utf-8'), 'quota')
            self.assertEqual((directory / 'state.json').read_text(encoding='utf-8'), original)
            self.assertEqual(sorted(path.name for path in directory.iterdir()), ['blocked', 'state.json'])

    def test_month_boundary_recovery_check_preserves_latch_and_saved_state(self):
        now = datetime(2026, 12, 1, 0, 3, tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            latch = json.dumps({'reason': 'telemetry_error', 'at': now.timestamp() - 51})
            original = json.dumps({'month': '2026-11', 'tx': 300_000_000, 'errors': 3})
            (directory / 'blocked').write_text(latch, encoding='utf-8')
            (directory / 'state.json').write_text(original, encoding='utf-8')
            status, report = self.recovery_check(
                directory, fixture(10_000, month=12, timestamp=now.timestamp()), now=now)
            self.assertEqual((status, report['recovery_ready'], report['latched']), (0, True, True))
            self.assertEqual((report['month'], report['tx'], report['errors']),
                             ('2026-12', 10_000, 0))
            self.assertEqual((directory / 'blocked').read_text(encoding='utf-8'), latch)
            self.assertEqual((directory / 'state.json').read_text(encoding='utf-8'), original)
            self.assertEqual(sorted(path.name for path in directory.iterdir()), ['blocked', 'state.json'])

    def test_recovery_rejects_quota_stale_reset_and_command_failure(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory / 'state.json').write_text(json.dumps(
                {'month': '2026-11', 'tx': 7_000_000_000}), encoding='utf-8')
            for result in [fixture(10_000_000_000), fixture(1),
                           fixture(8_000_000_000, timestamp=NOW.timestamp() - 601),
                           subprocess.TimeoutExpired('vnstat', 8)]:
                with self.subTest(result=result):
                    status, report = self.recovery_check(directory, result)
                    self.assertEqual((status, report['recovery_ready']), (1, False))


if __name__ == '__main__':
    unittest.main()
