"""Analyze local DBeaver CSV snapshots; never connects to a database or network.

Export the explicit players/runs SELECTs in server/ops/analytics_queries.sql.
Optional play_analysis.csv adds separate collection reports; it never changes
the existing official-run best/weekly/retention outputs.
UUIDs identify ranking users, not people/browsers; nickname changes create UUIDs.
CSV/analysis outputs are private snapshots and never update automatically.
Daily/week/cohort activity uses server received_at in KST, not client played_at.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timedelta, timezone
import json
import math
from pathlib import Path
from uuid import UUID

import pandas as pd

PROJECT = Path(__file__).resolve().parents[1]
TIMEZONE = "Asia/Seoul"
PLAYER_COLUMNS = ["player_id", "nickname", "created_at"]
RUN_COLUMNS = ["run_id", "player_id", "nickname", "score", "survival_time",
               "game_version", "played_at", "death_obstacle", "max_speed",
               "device_type", "received_at"]
ANALYSIS_COLUMNS = RUN_COLUMNS + ["collection_mode", "verification_status",
                                  "ranking_eligible", "prize_eligible"]
ANALYSIS_STATUSES = ("verified_online", "ranked_legacy", "unverified_offline")
ORDER = ["score", "survival_time", "played_at", "run_id"]
ASCENDING = [False, False, True, True]


def read_csv(path: Path, columns: list[str]) -> pd.DataFrame:
    frame = pd.read_csv(path, dtype="string", keep_default_na=False, encoding="utf-8-sig")
    if set(frame.columns) != set(columns):
        raise ValueError(f"{path.name}: expected exactly the documented export columns")
    return frame[columns].copy()


def timestamps(values: pd.Series, column: str) -> pd.Series:
    try:
        parsed = values.map(pd.Timestamp)
        if any(pd.isna(value) or value.tzinfo is None for value in parsed):
            raise ValueError("Missing timezone")
        return pd.to_datetime(values, utc=True, format="mixed", errors="raise")
    except (ValueError, TypeError, OverflowError) as error:
        raise ValueError(f"{column}: timestamps must include a valid timezone offset") from error


def validate(players: pd.DataFrame, runs: pd.DataFrame) -> None:
    for frame, columns in ((players, ["player_id"]), (runs, ["player_id", "run_id"])):
        for column in columns:
            try:
                canonical = frame[column].map(lambda value: str(UUID(value)))
            except (ValueError, TypeError, AttributeError) as error:
                raise ValueError(f"{column}: invalid UUID") from error
            if not canonical.eq(frame[column]).all():
                # PostgreSQL exports canonical UUID text. Keep accepted text exact.
                raise ValueError(f"{column}: use canonical PostgreSQL UUID text")
    if players.player_id.duplicated().any() or runs.run_id.duplicated().any():
        raise ValueError("Duplicate player_id or run_id; export each row exactly once")
    if not runs.player_id.isin(players.player_id).all():
        raise ValueError("A run UUID is missing from players.csv; export a consistent snapshot")
    for frame in (players, runs):
        if not frame.nickname.str.strip().str.len().between(1, 40).all():
            raise ValueError("nickname: invalid empty or oversized value")
    if not runs.game_version.str.len().between(1, 40).all():
        raise ValueError("game_version: invalid value")
    if not runs.score.str.fullmatch(r"[0-9]+").all():
        raise ValueError("score: expected a non-negative integer")
    scores = [int(value) for value in runs.score]
    if any(value > 9007199254740991 for value in scores):
        raise ValueError("score: exceeds the database's supported bounds")
    runs["score"] = pd.Series(scores, index=runs.index, dtype="int64")
    for column, maximum in (("survival_time", 315360000), ("max_speed", 1000000)):
        try:
            values = pd.to_numeric(runs[column], errors="raise").astype("float64")
        except (ValueError, TypeError) as error:
            raise ValueError(f"{column}: expected finite non-negative numbers") from error
        if not values.map(math.isfinite).all() or not values.between(0, maximum).all():
            raise ValueError(f"{column}: outside the database's supported bounds")
        runs[column] = values
    if not runs.device_type.isin(["desktop", "mobile"]).all():
        raise ValueError("device_type: expected desktop or mobile")
    runs["death_obstacle"] = runs.death_obstacle.replace(
        {"": pd.NA, "\\N": pd.NA, "[NULL]": pd.NA, "NULL": pd.NA})
    if not runs.death_obstacle.dropna().str.len().le(100).all():
        raise ValueError("death_obstacle: value exceeds 100 characters")
    players["created_at"] = timestamps(players.created_at, "created_at")
    runs["played_at"] = timestamps(runs.played_at, "played_at")
    runs["received_at"] = timestamps(runs.received_at, "received_at")


def ranked(frame: pd.DataFrame, players: pd.DataFrame, weekly: bool = False) -> pd.DataFrame:
    prefix = ["week_start_kst"] if weekly else []
    ordered = frame.sort_values(prefix + ORDER, ascending=[True] * len(prefix) + ASCENDING,
                                kind="stable").drop_duplicates(prefix + ["player_id"])
    result = ordered[RUN_COLUMNS + prefix].rename(columns={"nickname": "played_nickname"})
    result = result.merge(players[["player_id", "nickname"]], on="player_id", how="left", validate="many_to_one")
    result["position"] = (result.groupby("week_start_kst").cumcount() + 1
                          if weekly else range(1, len(result) + 1))
    return result[prefix + ["position", "player_id", "nickname", "run_id", "played_nickname"]
                  + [column for column in RUN_COLUMNS if column not in {"player_id", "run_id", "nickname"}]]


def collection_reports(path: Path, players: pd.DataFrame, runs: pd.DataFrame,
                       snapshot_at: str | None = None):
    """Validate a separate union export and report claims without ranking them."""
    records = read_csv(path, ANALYSIS_COLUMNS)
    base = records[RUN_COLUMNS].copy()
    validate(players.copy(), base)
    for column in RUN_COLUMNS:
        records[column] = base[column]
    if not records.verification_status.isin(ANALYSIS_STATUSES).all():
        raise ValueError("verification_status: unknown analysis status")
    if not records.collection_mode.isin(["online", "offline_unverified"]).all():
        raise ValueError("collection_mode: unknown collection mode")
    if not records.ranking_eligible.isin(["true", "false"]).all():
        raise ValueError("ranking_eligible: use the documented lowercase SQL boolean export")
    if not records.prize_eligible.isin(["", "false"]).all():
        raise ValueError("prize_eligible: ranked eligibility is unknown; unverified must be false")
    offline = records.verification_status.eq("unverified_offline")
    if (not records.collection_mode.eq("offline_unverified").eq(offline).all()
            or not records.ranking_eligible.eq("false").eq(offline).all()
            or not records.prize_eligible.eq("false").eq(offline).all()):
        raise ValueError("Analysis status, mode and eligibility flags disagree")
    # A consistent export includes every ranked row once and preserves its payload.
    # Do not silently combine exports taken at incompatible snapshots.
    ranked_source = records.loc[~offline, RUN_COLUMNS].sort_values("run_id").reset_index(drop=True)
    official_source = runs[RUN_COLUMNS].sort_values("run_id").reset_index(drop=True)
    if (not ranked_source.empty or not official_source.empty) and not ranked_source.equals(official_source):
        raise ValueError("play_analysis.csv ranked rows differ from runs.csv; export a consistent snapshot")
    if snapshot_at:
        end = timestamps(pd.Series([snapshot_at]), "snapshot_at").iloc[0]
        if not records.empty and end < records.received_at.max():
            raise ValueError("snapshot_at precedes collected server timestamps")
    records["ranking_eligible"] = records.ranking_eligible.eq("true")
    records["prize_eligible"] = pd.Series(
        [False if value == "false" else pd.NA for value in records.prize_eligible],
        index=records.index, dtype="boolean")
    records["day_kst"] = records.received_at.dt.tz_convert(TIMEZONE).dt.strftime("%Y-%m-%d")
    grouped = records.groupby(["verification_status", "collection_mode", "ranking_eligible"], dropna=False)
    by_status = grouped.agg(record_count=("run_id", "size"),
        active_ranking_uuids=("player_id", "nunique"),
        reported_average_score=("score", "mean"), reported_maximum_score=("score", "max"),
        first_played_at=("played_at", "min"), latest_received_at=("received_at", "max")).reset_index()
    daily = records.groupby(["day_kst", "verification_status"]).agg(
        record_count=("run_id", "size"), active_ranking_uuids=("player_id", "nunique")).reset_index()
    per_user = records.groupby(["player_id", "verification_status"]).agg(
        record_count=("run_id", "size"), first_played_at=("played_at", "min"),
        last_played_at=("played_at", "max"), latest_received_at=("received_at", "max")).reset_index()
    per_user = per_user.merge(players[["player_id", "nickname"]].rename(
        columns={"nickname": "registered_nickname"}), on="player_id", how="left", validate="many_to_one")
    tables = {"analysis_by_status": by_status, "analysis_daily": daily,
              "analysis_per_user": per_user,
              "analysis_records": records[ANALYSIS_COLUMNS].sort_values(["received_at", "run_id"])}
    metadata = {"record_count": len(records), "ranked_record_count": int((~offline).sum()),
        "unverified_record_count": int(offline.sum()),
        "status_counts": {status: int(records.verification_status.eq(status).sum()) for status in ANALYSIS_STATUSES},
        "trust_scope": "unverified_offline records are client claims, not verified plays or prize/ranking results",
        "legacy_scope": "ranked_legacy preserves existing ranked rows without retroactive verification",
        "official_outputs_unchanged": True, "date_basis": "received_at", "snapshot_not_live": True}
    return tables, metadata


def analyze(players_path: Path, runs_path: Path, snapshot_at: str | None = None,
            play_analysis_path: Path | None = None):
    players = read_csv(players_path, PLAYER_COLUMNS)
    runs = read_csv(runs_path, RUN_COLUMNS)
    validate(players, runs)
    end = timestamps(pd.Series([snapshot_at]), "snapshot_at").iloc[0] if snapshot_at else runs.received_at.max()
    if snapshot_at and ((not runs.empty and end < runs.received_at.max())
                        or (not players.empty and end < players.created_at.max())):
        raise ValueError("snapshot_at precedes server-generated data timestamps; check the export timestamp")
    end_day = None if pd.isna(end) else end.tz_convert(TIMEZONE).date()
    runs["day_kst"] = runs.received_at.dt.tz_convert(TIMEZONE).dt.strftime("%Y-%m-%d")
    runs["week_start_kst"] = (runs.received_at.dt.tz_convert(TIMEZONE).dt.tz_localize(None)
                              .dt.to_period("W-SUN").dt.start_time.dt.strftime("%Y-%m-%d"))
    created = players.created_at.dt.tz_convert(TIMEZONE).dt.strftime("%Y-%m-%d").value_counts()
    activity = runs.groupby("day_kst").agg(play_count=("run_id", "size"),
        active_ranking_uuids=("player_id", "nunique"), average_score=("score", "mean"),
        total_survival_seconds=("survival_time", "sum"))
    dates = sorted(set(created.index) | set(activity.index))
    calendar = pd.Index(pd.date_range(dates[0], dates[-1]).strftime("%Y-%m-%d"), name="day_kst") if dates else pd.Index([], name="day_kst")
    daily = activity.reindex(calendar)
    daily["created_ranking_uuids"] = created.reindex(calendar, fill_value=0)
    for column in ("play_count", "active_ranking_uuids", "created_ranking_uuids"):
        daily[column] = daily[column].fillna(0).astype("int64")
    daily["total_survival_seconds"] = daily.total_survival_seconds.fillna(0)
    daily = daily.reset_index()

    best = ranked(runs, players)
    counts = runs.groupby("player_id").agg(play_count=("run_id", "size"),
        first_played_at=("played_at", "min"), last_played_at=("played_at", "max"))
    per_user = players.merge(counts, on="player_id", how="left", validate="one_to_one")
    per_user["play_count"] = per_user.play_count.fillna(0).astype("int64")
    per_user = per_user.merge(best[["player_id", "run_id", "score", "survival_time"]].rename(
        columns={"run_id": "best_run_id", "score": "best_score", "survival_time": "best_survival_time"}),
        on="player_id", how="left", validate="one_to_one").sort_values("player_id")
    per_user["best_score"] = per_user.best_score.astype("Int64")

    weekly = ranked(runs, players, weekly=True)
    previous = weekly[["week_start_kst", "player_id", "position"]].rename(columns={"position": "previous_week_position"})
    previous["week_start_kst"] = (pd.to_datetime(previous.week_start_kst) + pd.Timedelta(days=7)).dt.strftime("%Y-%m-%d")
    weekly = weekly.merge(previous, on=["week_start_kst", "player_id"], how="left", validate="one_to_one")
    weekly["previous_week_position"] = weekly.previous_week_position.astype("Int64")
    weekly["position_change"] = (weekly.previous_week_position - weekly.position).astype("Int64")

    cohort_rows = []
    active_days = {player: set(group.day_kst) for player, group in runs.groupby("player_id")}
    cohorts = {}
    for player, days in active_days.items():
        cohorts.setdefault(min(days), []).append(player)
    for day, users in sorted(cohorts.items()):
        first = pd.Timestamp(day).date()
        row = {"cohort_day_kst": day, "cohort_ranking_uuids": len(users)}
        for delay in (1, 7):
            target = first + timedelta(days=delay)
            # The observation/export day is still partial; only closed days count.
            eligible = end_day is not None and target < end_day
            returned = sum(str(target) in active_days[player] for player in users)
            row.update({f"eligible_d{delay}": len(users) if eligible else 0,
                        f"returned_d{delay}": returned if eligible else None,
                        f"d{delay}_rate": returned / len(users) if eligible else None})
        cohort_rows.append(row)
    retention = pd.DataFrame(cohort_rows, columns=["cohort_day_kst", "cohort_ranking_uuids",
        "eligible_d1", "returned_d1", "d1_rate", "eligible_d7", "returned_d7", "d7_rate"])
    patterns = runs.groupby(["device_type", "death_obstacle"], dropna=False).agg(
        play_count=("run_id", "size"), active_ranking_uuids=("player_id", "nunique"),
        average_score=("score", "mean"), maximum_score=("score", "max"),
        average_survival_seconds=("survival_time", "mean"), maximum_speed=("max_speed", "max"))
    patterns = patterns.reset_index().sort_values(["play_count", "device_type", "death_obstacle"],
                                                ascending=[False, True, True], na_position="last")
    summary = pd.DataFrame([{"play_count": len(runs), "registered_ranking_uuids": len(players),
        "active_ranking_uuids": runs.player_id.nunique(),
        "registered_uuids_without_runs": int((per_user.play_count == 0).sum()),
        "first_played_at": runs.played_at.min(), "last_played_at": runs.played_at.max(),
        "latest_received_at": runs.received_at.max()}])
    metadata = {"timezone": TIMEZONE, "date_basis": "received_at", "snapshot_not_live": True,
        "analyzed_at_utc": datetime.now(timezone.utc).isoformat(),
        "snapshot_at_utc": end.isoformat() if snapshot_at else None,
        "retention_observed_through_kst": str(end_day) if end_day else None,
        "observation_end_basis": "provided snapshot_at" if snapshot_at else "latest received_at; export time unknown, conservative lower bound",
        "identity_scope": "ranking UUIDs, not people or browsers; nickname changes create new UUIDs",
        "retention_scope": "first observed server receipt within exported history; exact KST D1/D7 return; partial observation day excluded",
        "weekly_scope": "best received within each KST Monday-Sunday week, not cumulative ranking history"}
    tables = {"summary": summary, "daily": daily, "per_user": per_user, "best": best,
              "retention": retention, "weekly": weekly, "patterns": patterns}
    if play_analysis_path is not None:
        collection_tables, collection_metadata = collection_reports(play_analysis_path, players, runs, snapshot_at)
        tables.update(collection_tables)
        metadata["combined_analysis"] = collection_metadata
    return tables, metadata


def write_outputs(tables, metadata, output_dir: Path):
    output_dir.mkdir(parents=True, exist_ok=True)
    for name, frame in tables.items():
        frame.to_csv(output_dir / f"{name}.csv", index=False, encoding="utf-8-sig")
    bundle = {"metadata": metadata, "tables": {
        name: json.loads(frame.to_json(orient="records", date_format="iso")) for name, frame in tables.items()}}
    (output_dir / "summary.json").write_text(json.dumps(bundle, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--players", type=Path, required=True)
    parser.add_argument("--runs", type=Path, required=True)
    parser.add_argument("--play-analysis", type=Path,
                        help="Optional separate play_analysis.csv from the same snapshot; never changes official outputs")
    parser.add_argument("--output-dir", type=Path, default=PROJECT / "output/analytics")
    parser.add_argument("--snapshot-at", help="Known export time with timezone, e.g. 2026-12-02T23:00:00+09:00")
    arguments = parser.parse_args()
    try:
        tables, metadata = analyze(arguments.players, arguments.runs, arguments.snapshot_at, arguments.play_analysis)
        write_outputs(tables, metadata, arguments.output_dir)
    except (ValueError, OSError, pd.errors.ParserError) as error:
        # Do not echo CSV rows, nicknames, UUIDs or source paths on failure.
        print(json.dumps({"passed": False, "error_type": type(error).__name__,
                          "message": "Check export columns, UUIDs, timestamps with offsets and numeric bounds."}))
        return 1
    print(json.dumps({"passed": True, "snapshot_not_live": True,
                      "play_count": int(tables["summary"].iloc[0].play_count),
                      "files_written": len(tables) + 1, "timezone": TIMEZONE}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
