"""Synthetic local CSV tests; no database, credentials or production fixtures."""
import json
from pathlib import Path
import tempfile
import unittest

import pandas as pd

from analyze_play_csv import ANALYSIS_COLUMNS, PLAYER_COLUMNS, RUN_COLUMNS, analyze, write_outputs


A = "00000000-0000-4000-8000-000000000001"
B = "00000000-0000-4000-8000-000000000002"
C = "00000000-0000-4000-8000-000000000003"


def player(player_id, nickname="동명부기", created_at="2026-11-29T00:00:00Z"):
    return dict(player_id=player_id, nickname=nickname, created_at=created_at)


def run(number, player_id=A, score=10, played_at="2026-11-29T00:00:00Z", **changes):
    row = dict(run_id=f"00000000-0000-4000-8000-{number:012d}", player_id=player_id,
        nickname="플레이당시", score=score, survival_time=5.0, game_version="0.1.0",
        played_at=played_at, death_obstacle=None, max_speed=1.0,
        device_type="desktop", received_at=played_at)
    row.update(changes)
    return row


def analysis_run(record, status="ranked_legacy", **changes):
    offline = status == "unverified_offline"
    result = {**record, "collection_mode": "offline_unverified" if offline else "online",
              "verification_status": status, "ranking_eligible": "false" if offline else "true",
              "prize_eligible": "false" if offline else ""}
    result.update(changes)
    return result


class CsvAnalysisTests(unittest.TestCase):
    def files(self, players, runs):
        directory = Path(self.enterContext(tempfile.TemporaryDirectory()))
        players_path, runs_path = directory / "players.csv", directory / "runs.csv"
        pd.DataFrame(players, columns=PLAYER_COLUMNS).to_csv(players_path, index=False, encoding="utf-8-sig")
        pd.DataFrame(runs, columns=RUN_COLUMNS).to_csv(runs_path, index=False, encoding="utf-8-sig")
        return players_path, runs_path, directory

    def analysis_file(self, directory, records):
        path = directory / "play_analysis.csv"
        pd.DataFrame(records, columns=ANALYSIS_COLUMNS).to_csv(path, index=False, encoding="utf-8-sig")
        return path

    def test_same_nickname_does_not_merge_uuids_and_best_matches_server_ties(self):
        records = [run(13, score=20), run(12, score=20, survival_time=6),
                   run(11, score=20, survival_time=6), run(14, B, score=3)]
        p, r, _ = self.files([player(A), player(B), player(C, "미플레이")], records)
        tables, metadata = analyze(p, r)
        self.assertEqual(tables["summary"].iloc[0].play_count, 4)
        self.assertEqual(len(tables["per_user"]), 3)
        self.assertEqual(tables["per_user"].set_index("player_id").loc[A, "play_count"], 3)
        self.assertEqual(tables["per_user"].set_index("player_id").loc[B, "best_score"], 3)
        self.assertEqual(tables["per_user"].set_index("player_id").loc[C, "play_count"], 0)
        self.assertEqual(tables["best"].iloc[0].run_id, records[2]["run_id"])
        self.assertEqual(tables["best"].iloc[0].played_nickname, "플레이당시")
        self.assertEqual(tables["best"].iloc[0].nickname, "동명부기")
        self.assertTrue(metadata["snapshot_not_live"])
        self.assertEqual(metadata["date_basis"], "received_at")

    def test_kst_midnight_and_monday_week_boundaries_are_explicit(self):
        records = [run(10, played_at="2026-11-29T14:59:59Z"),
                   run(11, played_at="2026-11-29T15:00:00Z")]
        p, r, _ = self.files([player(A)], records)
        tables, _ = analyze(p, r)
        days = tables["daily"].set_index("day_kst")
        self.assertEqual(days.loc["2026-11-29", "play_count"], 1)
        self.assertEqual(days.loc["2026-11-30", "play_count"], 1)
        self.assertEqual(list(tables["weekly"].week_start_kst), ["2026-11-23", "2026-11-30"])
        self.assertEqual(tables["weekly"].iloc[1].previous_week_position, 1)

    def test_weekly_rank_is_within_week_and_does_not_skip_missing_calendar_weeks(self):
        records = [run(10, score=99, played_at="2026-11-23T00:00:00Z"),
                   run(11, score=1, played_at="2026-12-07T00:00:00Z"),
                   run(12, B, score=2, played_at="2026-12-07T00:00:00Z")]
        p, r, _ = self.files([player(A), player(B)], records)
        tables, _ = analyze(p, r)
        current = tables["weekly"].query("week_start_kst == '2026-12-07'").set_index("player_id")
        self.assertEqual(current.loc[B, "position"], 1)
        self.assertEqual(current.loc[A, "position"], 2)
        self.assertTrue(pd.isna(current.loc[A, "previous_week_position"]))
        self.assertEqual(current.loc[A, "score"], 1, "All-time score 99 is not imported into this week")

    def test_uuid_retention_reports_observation_censoring(self):
        records = [run(10), run(11, played_at="2026-11-30T00:00:00Z"),
                   run(12, B, played_at="2026-11-30T00:00:00Z")]
        p, r, _ = self.files([player(A), player(B)], records)
        tables, metadata = analyze(p, r)
        cohorts = tables["retention"].set_index("cohort_day_kst")
        self.assertEqual(cohorts.loc["2026-11-29", "eligible_d1"], 0)
        self.assertTrue(pd.isna(cohorts.loc["2026-11-29", "d1_rate"]), "Latest received day is partial")
        self.assertEqual(cohorts.loc["2026-11-30", "eligible_d1"], 0)
        self.assertTrue(pd.isna(cohorts.loc["2026-11-30", "d1_rate"]))
        self.assertTrue(pd.isna(cohorts.loc["2026-11-29", "d7_rate"]))
        self.assertIn("conservative", metadata["observation_end_basis"])
        complete, _ = analyze(p, r, "2026-12-01T00:00:00+09:00")
        complete = complete["retention"].set_index("cohort_day_kst")
        self.assertEqual(complete.loc["2026-11-29", "d1_rate"], 1)
        self.assertEqual(complete.loc["2026-11-29", "eligible_d1"], 1)
        self.assertTrue(pd.isna(complete.loc["2026-11-30", "d1_rate"]))
        partial, _ = analyze(p, r, "2026-12-06T12:00:00+09:00")
        self.assertTrue(pd.isna(partial["retention"].iloc[0].d7_rate))
        later, _ = analyze(p, r, "2026-12-08T00:00:00Z")
        self.assertEqual(later["retention"].iloc[0].d7_rate, 0)

    def test_offline_backlog_uses_receipt_day_and_week_but_preserves_play_time_ties(self):
        records = [run(10, played_at="2026-11-29T14:50:00Z", received_at="2026-11-29T15:05:00Z"),
                   run(11, played_at="2026-11-29T14:55:00Z", received_at="2026-11-29T15:01:00Z")]
        p, r, _ = self.files([player(A)], records)
        tables, metadata = analyze(p, r)
        daily = tables["daily"].set_index("day_kst")
        self.assertEqual(daily.loc["2026-11-29", "play_count"], 0)
        self.assertEqual(daily.loc["2026-11-30", "play_count"], 2)
        self.assertEqual(list(tables["weekly"].week_start_kst), ["2026-11-30"])
        self.assertEqual(tables["retention"].iloc[0].cohort_day_kst, "2026-11-30")
        self.assertEqual(tables["best"].iloc[0].run_id, records[0]["run_id"])
        self.assertEqual(metadata["date_basis"], "received_at")

    def test_empty_exports_and_nullable_obstacle_write_valid_csv_and_json(self):
        p, r, output = self.files([], [])
        tables, metadata = analyze(p, r)
        self.assertEqual(tables["summary"].iloc[0].play_count, 0)
        self.assertTrue(all(frame.empty for name, frame in tables.items() if name != "summary"))
        write_outputs(tables, metadata, output / "analysis")
        self.assertEqual(len(list((output / "analysis").iterdir())), 8)
        parsed = json.loads((output / "analysis/summary.json").read_text(encoding="utf-8"))
        self.assertIsNone(parsed["metadata"]["retention_observed_through_kst"])
        p, r, _ = self.files([player(A)], [])
        tables, _ = analyze(p, r)
        self.assertEqual(tables["per_user"].iloc[0].play_count, 0)
        self.assertTrue(pd.isna(tables["per_user"].iloc[0].best_score))
        p, r, _ = self.files([player(A)], [run(10)])
        tables, _ = analyze(p, r)
        self.assertEqual(tables["patterns"].iloc[0].play_count, 1)
        self.assertTrue(pd.isna(tables["patterns"].iloc[0].death_obstacle))

    def test_invalid_rows_are_rejected_before_analysis(self):
        cases = [([run(10), run(10)], None), ([run(10, score="1.5")], None),
                 ([run(10, score=-1)], None), ([run(10, score=9007199254740992)], None),
                 ([run(10, played_at="not-a-time")], None),
                 ([run(10, played_at="2026-11-29 12:00:00")], None),
                 ([run(10, survival_time="NaN")], None), ([run(10, C)], None),
                 ([run(10)], "2026-11-28T00:00:00Z")]
        for records, snapshot in cases:
            with self.subTest(records=records, snapshot=snapshot):
                p, r, _ = self.files([player(A)], records)
                with self.assertRaises(ValueError):
                    analyze(p, r, snapshot)

    def test_combined_collection_never_changes_official_reports_or_promotes_legacy(self):
        official = [run(10, score=20), run(11, B, score=2)]
        p, r, directory = self.files([player(A), player(B)], official)
        offline = [run(12, B, score=999), run(13, B, score=1), run(14, A, score=1)]
        combined = [analysis_run(official[0]), analysis_run(official[1], "verified_online")]
        combined += [analysis_run(row, "unverified_offline") for row in offline]
        path = self.analysis_file(directory, combined)
        original, original_metadata = analyze(p, r)
        tables, metadata = analyze(p, r, play_analysis_path=path)
        for name, frame in original.items():
            pd.testing.assert_frame_equal(tables[name], frame)
        for key, value in original_metadata.items():
            if key != "analyzed_at_utc":
                self.assertEqual(metadata[key], value)
        self.assertEqual(tables["best"].set_index("player_id").loc[B, "score"], 2)
        self.assertEqual(tables["per_user"].set_index("player_id").loc[B, "play_count"], 1)
        counts = tables["analysis_by_status"].set_index("verification_status")
        self.assertEqual(counts.loc["unverified_offline", "record_count"], 3)
        self.assertEqual(counts.loc["ranked_legacy", "record_count"], 1)
        self.assertEqual(counts.loc["verified_online", "record_count"], 1)
        self.assertEqual(metadata["combined_analysis"]["unverified_record_count"], 3)
        records = tables["analysis_records"]
        self.assertTrue(records.query("verification_status == 'unverified_offline'").prize_eligible.eq(False).all())
        self.assertTrue(records.query("verification_status != 'unverified_offline'").prize_eligible.isna().all())
        self.assertEqual(set(records.nickname), {"플레이당시"})
        self.assertEqual(set(tables["analysis_per_user"].registered_nickname), {"동명부기"})
        self.assertEqual(len(tables["analysis_per_user"]), 4, "UUIDs and statuses remain separate")

    def test_combined_receipt_date_and_original_play_time_are_distinct(self):
        p, r, directory = self.files([player(A)], [run(10)])
        delayed = run(11, played_at="2026-11-29T14:50:00Z", received_at="2026-11-29T15:05:00Z")
        path = self.analysis_file(directory, [analysis_run(run(10)), analysis_run(delayed, "unverified_offline")])
        tables, _ = analyze(p, r, play_analysis_path=path)
        collected = tables["analysis_daily"].query("verification_status == 'unverified_offline'").iloc[0]
        self.assertEqual(collected.day_kst, "2026-11-30")
        row = tables["analysis_records"].query("verification_status == 'unverified_offline'").iloc[0]
        self.assertEqual(row.played_at.isoformat(), "2026-11-29T14:50:00+00:00")
        self.assertEqual(row.received_at.isoformat(), "2026-11-29T15:05:00+00:00")

    def test_combined_empty_export_and_offline_only_user_write_separate_files(self):
        p, r, directory = self.files([], [])
        path = self.analysis_file(directory, [])
        tables, metadata = analyze(p, r, play_analysis_path=path)
        self.assertEqual(metadata["combined_analysis"]["record_count"], 0)
        self.assertEqual(len(tables), 11)
        write_outputs(tables, metadata, directory / "analysis")
        self.assertEqual(len(list((directory / "analysis").iterdir())), 12)
        bundle = json.loads((directory / "analysis/summary.json").read_text(encoding="utf-8"))
        self.assertEqual(bundle["metadata"]["combined_analysis"]["record_count"], 0)
        p, r, directory = self.files([player(B)], [])
        path = self.analysis_file(directory, [analysis_run(run(10, B), "unverified_offline")])
        tables, metadata = analyze(p, r, play_analysis_path=path)
        self.assertTrue(tables["best"].empty)
        self.assertEqual(tables["per_user"].iloc[0].play_count, 0)
        self.assertEqual(metadata["combined_analysis"]["record_count"], 1)

    def test_combined_invalid_status_mode_and_eligibility_are_rejected(self):
        cases = [
            {"verification_status": "verified"}, {"verification_status": ""},
            {"collection_mode": "offline"}, {"collection_mode": "online"},
            {"ranking_eligible": "true"}, {"ranking_eligible": "TRUE"},
            {"ranking_eligible": ""}, {"prize_eligible": "true"},
            {"prize_eligible": ""}, {"verification_status": "verified_online"},
        ]
        for changes in cases:
            with self.subTest(changes=changes):
                p, r, directory = self.files([player(A)], [])
                path = self.analysis_file(directory, [analysis_run(run(10), "unverified_offline", **changes)])
                with self.assertRaises(ValueError):
                    analyze(p, r, play_analysis_path=path)
        p, r, directory = self.files([player(A)], [run(10)])
        path = self.analysis_file(directory, [analysis_run(run(10), prize_eligible="false")])
        with self.assertRaises(ValueError):
            analyze(p, r, play_analysis_path=path)

    def test_combined_duplicates_orphans_ranges_and_missing_timezone_are_rejected(self):
        invalid_records = [
            [run(10), run(10)], [run(10, C)], [run(10, score=-1)],
            [run(10, survival_time="NaN")], [run(10, max_speed=1000001)],
            [run(10, received_at="2026-11-29 12:00:00")],
        ]
        for records in invalid_records:
            with self.subTest(records=records):
                p, r, directory = self.files([player(A)], [])
                path = self.analysis_file(directory, [analysis_run(row, "unverified_offline") for row in records])
                with self.assertRaises(ValueError):
                    analyze(p, r, play_analysis_path=path)

    def test_combined_ranked_payloads_must_match_the_unchanged_runs_export(self):
        cases = [[], [run(10, score=11)], [run(10, nickname="변경이름")],
                 [run(10, received_at="2026-11-30T00:00:00Z")], [run(11)]]
        for records in cases:
            with self.subTest(records=records):
                p, r, directory = self.files([player(A)], [run(10)])
                path = self.analysis_file(directory, [analysis_run(row) for row in records])
                with self.assertRaises(ValueError):
                    analyze(p, r, play_analysis_path=path)

    def test_combined_snapshot_bound_includes_unverified_server_receipt(self):
        p, r, directory = self.files([player(A)], [run(10)])
        later = run(11, received_at="2026-12-01T00:00:00Z")
        path = self.analysis_file(directory, [analysis_run(run(10)), analysis_run(later, "unverified_offline")])
        with self.assertRaises(ValueError):
            analyze(p, r, "2026-11-30T00:00:00Z", path)


if __name__ == "__main__":
    unittest.main()
