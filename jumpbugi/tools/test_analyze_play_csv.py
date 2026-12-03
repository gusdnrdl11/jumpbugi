"""Synthetic local CSV tests; no database, credentials or production fixtures."""
import json
from pathlib import Path
import tempfile
import unittest

import pandas as pd

from analyze_play_csv import PLAYER_COLUMNS, RUN_COLUMNS, analyze, write_outputs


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


class CsvAnalysisTests(unittest.TestCase):
    def files(self, players, runs):
        directory = Path(self.enterContext(tempfile.TemporaryDirectory()))
        players_path, runs_path = directory / "players.csv", directory / "runs.csv"
        pd.DataFrame(players, columns=PLAYER_COLUMNS).to_csv(players_path, index=False, encoding="utf-8-sig")
        pd.DataFrame(runs, columns=RUN_COLUMNS).to_csv(runs_path, index=False, encoding="utf-8-sig")
        return players_path, runs_path, directory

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


if __name__ == "__main__":
    unittest.main()
