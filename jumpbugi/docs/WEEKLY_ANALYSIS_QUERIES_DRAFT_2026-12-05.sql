-- DESIGN DRAFT ONLY. Not executable against the current production schema.
-- Requires the five proposed safe snapshot views and separate SELECT approval.
-- See WEEKLY_OPERATIONS_DESIGN_2026-12-05.md, sections 6 and 9.
-- No DDL, GRANT, credential query, original-table write or nickname export.
-- DBeaver parameter: :week_id (UUID). Run all exports on one connection.
-- Do not confuse the collection snapshot with the prize ranking snapshot.
-- Use a fresh export UUID folder each time; metadata/winners change at finalization.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

-- 01 weekly_metadata.csv. Zero rows => not ready / wrong UUID: stop export.
SELECT week_id, previous_week_id,
       to_char(starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS starts_at,
       to_char(cutoff_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cutoff_at,
       to_char(maintenance_entered_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS maintenance_entered_at,
       to_char(snapshot_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS snapshot_created_at,
       to_char(finalized_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS finalized_at,
       policy_version, snapshot_hash, finalization_hash, snapshot_ready
FROM public.weekly_analysis_weeks
WHERE week_id = CAST(:week_id AS uuid) AND snapshot_ready;

-- 02 weekly_summary.csv. Counts are collected records and ranking UUIDs, not people.
SELECT CAST(:week_id AS uuid) AS week_id, COUNT(*) AS collected_plays,
       COUNT(DISTINCT player_id) AS active_ranking_ids,
       COUNT(*) FILTER (WHERE verification_status = 'verified_online') AS verified_plays,
       COUNT(*) FILTER (WHERE verification_status = 'ranked_legacy') AS legacy_plays,
       COUNT(*) FILTER (WHERE verification_status = 'unverified_offline') AS unverified_plays,
       COUNT(*) FILTER (WHERE prize_eligible) AS prize_eligible_plays,
       COUNT(*) FILTER (WHERE NOT prize_eligible) AS prize_excluded_plays
FROM public.weekly_analysis_rows WHERE week_id = CAST(:week_id AS uuid);

-- 03 weekly_new_ids.csv. Includes newly registered UUIDs with zero plays.
SELECT CAST(:week_id AS uuid) AS week_id, COUNT(*) AS newly_registered_ids
FROM public.weekly_analysis_players WHERE week_id = CAST(:week_id AS uuid);

-- 04 weekly_per_id.csv. Scores remain separated by trust status in query 05.
SELECT week_id, player_id, COUNT(*) AS collected_plays,
       COUNT(*) FILTER (WHERE verification_status = 'verified_online') AS verified_plays,
       COUNT(*) FILTER (WHERE verification_status = 'ranked_legacy') AS legacy_plays,
       COUNT(*) FILTER (WHERE verification_status = 'unverified_offline') AS unverified_plays,
       COUNT(*) FILTER (WHERE prize_eligible) AS prize_eligible_plays
FROM public.weekly_analysis_rows WHERE week_id = CAST(:week_id AS uuid)
GROUP BY week_id, player_id ORDER BY collected_plays DESC, player_id;

-- 05 weekly_metrics.csv. Include empty trust groups; empty averages/medians = NULL.
WITH statuses(verification_status) AS (
    VALUES ('verified_online'), ('ranked_legacy'), ('unverified_offline')
), r AS (
    SELECT * FROM public.weekly_analysis_rows WHERE week_id = CAST(:week_id AS uuid)
)
SELECT CAST(:week_id AS uuid) AS week_id, s.verification_status,
       COUNT(r.run_id) AS collected_plays, MAX(r.score) AS maximum_score,
       AVG(r.score) AS average_score,
       AVG(r.survival_time) AS average_survival_seconds,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY r.survival_time) AS median_survival_seconds
FROM statuses s LEFT JOIN r USING (verification_status)
GROUP BY s.verification_status ORDER BY s.verification_status;

-- 06 weekly_daily.csv. Include zero-count dates, respecting half-open [S,C).
WITH w AS (
    SELECT * FROM public.weekly_analysis_weeks
    WHERE week_id = CAST(:week_id AS uuid) AND snapshot_ready
), days AS (
    SELECT generate_series(
        (starts_at AT TIME ZONE 'Asia/Seoul')::date::timestamp,
        ((cutoff_at - INTERVAL '1 microsecond') AT TIME ZONE 'Asia/Seoul')::date::timestamp,
        INTERVAL '1 day')::date AS day_kst FROM w
), statuses(verification_status) AS (
    VALUES ('verified_online'), ('ranked_legacy'), ('unverified_offline')
)
SELECT CAST(:week_id AS uuid) AS week_id, d.day_kst, s.verification_status,
       COUNT(r.run_id) AS collected_plays, COUNT(DISTINCT r.player_id) AS active_ranking_ids
FROM days d CROSS JOIN statuses s LEFT JOIN public.weekly_analysis_rows r
  ON r.week_id = CAST(:week_id AS uuid) AND r.verification_status = s.verification_status
 AND (r.admitted_at AT TIME ZONE 'Asia/Seoul')::date = d.day_kst
GROUP BY d.day_kst, s.verification_status ORDER BY d.day_kst, s.verification_status;

-- 07 weekly_hourly.csv. Hour-of-day over this week, not a claimed device-local hour.
WITH hours AS (SELECT generate_series(0,23) AS hour_kst),
statuses(verification_status) AS (
    VALUES ('verified_online'), ('ranked_legacy'), ('unverified_offline')
)
SELECT CAST(:week_id AS uuid) AS week_id, h.hour_kst, s.verification_status,
       COUNT(r.run_id) AS collected_plays
FROM hours h CROSS JOIN statuses s LEFT JOIN public.weekly_analysis_rows r
  ON r.week_id = CAST(:week_id AS uuid) AND r.verification_status = s.verification_status
 AND EXTRACT(HOUR FROM r.admitted_at AT TIME ZONE 'Asia/Seoul')::integer = h.hour_kst
GROUP BY h.hour_kst, s.verification_status ORDER BY h.hour_kst, s.verification_status;

-- 08 weekly_devices.csv. Self-reported device, proportion of plays within status.
WITH statuses(verification_status) AS (
    VALUES ('verified_online'), ('ranked_legacy'), ('unverified_offline')
), devices(device_type) AS (VALUES ('desktop'), ('mobile')),
counts AS (
    SELECT s.verification_status, d.device_type, COUNT(r.run_id) AS collected_plays
    FROM statuses s CROSS JOIN devices d LEFT JOIN public.weekly_analysis_rows r
      ON r.week_id = CAST(:week_id AS uuid) AND r.verification_status = s.verification_status
     AND r.device_type = d.device_type
    GROUP BY s.verification_status, d.device_type
)
SELECT CAST(:week_id AS uuid) AS week_id, *,
       collected_plays::numeric / NULLIF(SUM(collected_plays) OVER (
           PARTITION BY verification_status), 0) AS device_play_ratio
FROM counts ORDER BY verification_status, device_type;

-- 09 weekly_retention.csv. Previous active IDs as denominator, no person-level claim.
-- Different schedules/policies are exposed for comparison, not silently normalized.
WITH w AS (
    SELECT cur.week_id, prev.week_id AS previous_week_id,
           cur.policy_version, prev.policy_version AS previous_policy_version,
           EXTRACT(EPOCH FROM cur.cutoff_at-cur.starts_at) AS collection_window_seconds,
           EXTRACT(EPOCH FROM prev.cutoff_at-prev.starts_at) AS previous_collection_window_seconds
    FROM public.weekly_analysis_weeks cur LEFT JOIN public.weekly_analysis_weeks prev
      ON prev.week_id = cur.previous_week_id AND prev.snapshot_ready
    WHERE cur.week_id = CAST(:week_id AS uuid) AND cur.snapshot_ready
), scopes(scope) AS (VALUES ('all_collected'), ('verified_online')),
prev_ids AS (
    SELECT DISTINCT s.scope, r.player_id FROM w CROSS JOIN scopes s
    JOIN public.weekly_analysis_rows r ON r.week_id = w.previous_week_id
      AND (s.scope = 'all_collected' OR r.verification_status = 'verified_online')
), cur_ids AS (
    SELECT DISTINCT s.scope, r.player_id FROM w CROSS JOIN scopes s
    JOIN public.weekly_analysis_rows r ON r.week_id = w.week_id
      AND (s.scope = 'all_collected' OR r.verification_status = 'verified_online')
)
SELECT w.*, s.scope,
       COUNT(p.player_id) AS previous_active_ids,
       COUNT(c.player_id) AS returned_ids,
       COUNT(c.player_id)::numeric / NULLIF(COUNT(p.player_id),0) AS previous_week_return_ratio
FROM w CROSS JOIN scopes s LEFT JOIN prev_ids p ON p.scope = s.scope
LEFT JOIN cur_ids c ON c.scope = p.scope AND c.player_id = p.player_id
GROUP BY w.week_id, w.previous_week_id, w.policy_version, w.previous_policy_version,
         w.collection_window_seconds, w.previous_collection_window_seconds, s.scope
ORDER BY s.scope;

-- 10 weekly_trust.csv. Legacy is separate and is not retroactively verified.
WITH statuses(verification_status) AS (
    VALUES ('verified_online'), ('ranked_legacy'), ('unverified_offline')
), counts AS (
    SELECT s.verification_status, COUNT(r.run_id) AS collected_plays
    FROM statuses s LEFT JOIN public.weekly_analysis_rows r
      ON r.week_id = CAST(:week_id AS uuid) AND r.verification_status = s.verification_status
    GROUP BY s.verification_status
)
SELECT CAST(:week_id AS uuid) AS week_id, *,
       collected_plays::numeric / NULLIF(SUM(collected_plays) OVER (),0) AS trust_play_ratio
FROM counts ORDER BY verification_status;

-- 11 weekly_ranking.csv. Frozen prize ranking; first three are provisional candidates.
-- Final winners may differ after documented operator review; query 12 is authoritative.
SELECT week_id, position, player_id, run_id, score, survival_time,
       to_char(admitted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS admitted_at,
       position <= 3 AS initial_top_three_candidate
FROM public.weekly_analysis_ranking WHERE week_id = CAST(:week_id AS uuid)
ORDER BY position;

-- 12 weekly_winners.csv. Empty before finalization or if no eligible winners.
-- Query 01 finalized_at/finalization_hash distinguishes these cases, even with zero winners.
SELECT week_id, prize_slot, snapshot_position, player_id, run_id,
       to_char(finalized_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS finalized_at
FROM public.weekly_analysis_winners WHERE week_id = CAST(:week_id AS uuid)
ORDER BY prize_slot;

-- 13 weekly_suspects.csv. Exploratory flags, not proof or automatic disqualification.
-- Thresholds belong to versioned review policy. No rejected request payloads collected.
WITH r AS (
    SELECT * FROM public.weekly_analysis_rows WHERE week_id = CAST(:week_id AS uuid)
), bounds AS (
    SELECT verification_status, COUNT(*) AS sample_size,
           percentile_cont(0.99) WITHIN GROUP (ORDER BY score) AS p99_score
    FROM r GROUP BY verification_status
), outliers AS (
    SELECT r.week_id, r.player_id, r.run_id, r.verification_status,
           'above_status_p99_sample_ge_30'::text AS reason_code
    FROM r JOIN bounds b USING (verification_status)
    WHERE b.sample_size >= 30 AND r.score > b.p99_score
), repeats AS (
    SELECT player_id, verification_status, score, survival_time, max_speed, device_type,
           death_obstacle, game_version
    FROM r GROUP BY player_id, verification_status, score, survival_time, max_speed,
                    device_type, death_obstacle, game_version
    HAVING COUNT(*) >= 10
)
SELECT * FROM outliers
UNION ALL
SELECT r.week_id, r.player_id, r.run_id, r.verification_status,
       'same_id_summary_repeated_ge_10'::text AS reason_code
FROM r JOIN repeats t ON t.player_id = r.player_id
 AND t.verification_status = r.verification_status AND t.score = r.score
 AND t.survival_time = r.survival_time AND t.max_speed = r.max_speed
 AND t.device_type = r.device_type AND t.game_version = r.game_version
 AND t.death_obstacle IS NOT DISTINCT FROM r.death_obstacle
ORDER BY player_id, run_id, reason_code;

-- 14 weekly_rows.csv. Minimal frozen input for separate weekly Pandas/Power BI work.
-- Preserve existing players.csv/runs.csv/play_analysis.csv contracts separately.
SELECT week_id, run_id, player_id, score, survival_time, game_version,
       to_char(played_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS played_at,
       to_char(received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS received_at,
       to_char(admitted_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS admitted_at,
       device_type, death_obstacle, max_speed, verification_status,
       prize_eligible, exclusion_reason
FROM public.weekly_analysis_rows WHERE week_id = CAST(:week_id AS uuid)
ORDER BY admitted_at, run_id;

COMMIT;
