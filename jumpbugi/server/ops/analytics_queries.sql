-- Jumpbugi analytics: SELECT-only examples for jumpbugi_analytics_ro.
-- Target: existing Oracle PostgreSQL database jumpbugi, schema public.
-- Run each result query separately in DBeaver. No credentials/start data used.
-- Ranking UUIDs are not people/browser IDs: nickname changes create new UUIDs.
-- All daily/weekly calendar boundaries below use Asia/Seoul explicitly.
-- Daily/week/cohort activity uses server received_at; client played_at remains
-- available for diagnostics and the production leaderboard tie order.

-- 1. Confirm this connection's server version, database, user and endpoint.
SELECT version() AS postgresql_version, current_database() AS database_name,
       current_user AS connected_role, inet_server_addr() AS server_address,
       inet_server_port() AS server_port;

-- 2. Analysis tables visible to this role; these are the two permitted tables.
SELECT table_schema, table_name, table_type
FROM information_schema.tables
WHERE table_schema = 'public' AND table_name IN ('players', 'runs')
ORDER BY table_name;

-- 3. Total stored plays and ranking UUIDs represented by those plays.
SELECT COUNT(*) AS play_count, COUNT(DISTINCT player_id) AS active_ranking_uuids,
       MIN(played_at) AS first_played_at, MAX(played_at) AS last_played_at,
       MAX(received_at) AS latest_received_at
FROM public.runs;

-- 4. Play counts, including registered UUIDs with no result.
SELECT p.player_id, p.nickname, p.created_at, COUNT(r.run_id) AS play_count,
       MIN(r.played_at) AS first_played_at, MAX(r.played_at) AS last_played_at
FROM public.players AS p
LEFT JOIN public.runs AS r ON r.player_id = p.player_id
GROUP BY p.player_id, p.nickname, p.created_at
ORDER BY play_count DESC, p.player_id;

-- 5. Latest received results: keep historical and registered nicknames distinct.
SELECT r.run_id, r.player_id, p.nickname AS registered_nickname,
       r.nickname AS played_nickname, r.score, r.survival_time,
       r.game_version, r.played_at, r.received_at, r.death_obstacle,
       r.max_speed, r.device_type
FROM public.runs AS r JOIN public.players AS p USING (player_id)
ORDER BY r.received_at DESC, r.run_id ASC
LIMIT 100;

-- 6. Best per UUID, with exactly the production leaderboard's tie order.
WITH best AS (
    SELECT DISTINCT ON (player_id) *
    FROM public.runs
    ORDER BY player_id, score DESC, survival_time DESC, played_at ASC, run_id ASC
)
SELECT ROW_NUMBER() OVER (
           ORDER BY b.score DESC, b.survival_time DESC, b.played_at ASC, b.run_id ASC
       ) AS position,
       b.player_id, p.nickname, b.run_id, b.nickname AS played_nickname,
       b.score, b.survival_time, b.played_at
FROM best AS b JOIN public.players AS p USING (player_id)
ORDER BY position;

-- 7. KST daily activity and ranking-user creation, including empty days.
WITH created AS (
    SELECT (created_at AT TIME ZONE 'Asia/Seoul')::date AS day_kst,
           COUNT(*) AS created_ranking_uuids
    FROM public.players GROUP BY 1
), activity AS (
    SELECT (received_at AT TIME ZONE 'Asia/Seoul')::date AS day_kst,
           COUNT(*) AS play_count, COUNT(DISTINCT player_id) AS active_ranking_uuids
    FROM public.runs GROUP BY 1
), limits AS (
    SELECT MIN(day_kst) AS first_day, MAX(day_kst) AS last_day
    FROM (SELECT day_kst FROM created UNION ALL SELECT day_kst FROM activity) AS dates
), calendar AS (
    SELECT day::date AS day_kst
    FROM limits CROSS JOIN LATERAL
         generate_series(first_day::timestamp, last_day::timestamp, INTERVAL '1 day') AS day
)
SELECT c.day_kst, COALESCE(n.created_ranking_uuids, 0) AS created_ranking_uuids,
       COALESCE(a.play_count, 0) AS play_count,
       COALESCE(a.active_ranking_uuids, 0) AS active_ranking_uuids
FROM calendar AS c LEFT JOIN created AS n USING (day_kst)
LEFT JOIN activity AS a USING (day_kst)
ORDER BY c.day_kst;

-- 8. UUID retention: first observed receipt, exact D1/D7 calendar-day return.
-- current_date is avoided because the database session may use another timezone.
-- Here the live query's observation date is statement_timestamp() in KST.
-- If only filtered history is available, this is first receipt within that history.
-- A target day must be strictly before observation day to be fully observed.
WITH active_days AS (
    SELECT DISTINCT player_id, (received_at AT TIME ZONE 'Asia/Seoul')::date AS day_kst
    FROM public.runs
), first_days AS (
    SELECT player_id, MIN(day_kst) AS cohort_day_kst FROM active_days GROUP BY player_id
), users AS (
    SELECT f.player_id, f.cohort_day_kst,
           EXISTS (SELECT 1 FROM active_days AS a WHERE a.player_id = f.player_id
                   AND a.day_kst = f.cohort_day_kst + 1) AS returned_d1,
           EXISTS (SELECT 1 FROM active_days AS a WHERE a.player_id = f.player_id
                   AND a.day_kst = f.cohort_day_kst + 7) AS returned_d7
    FROM first_days AS f
), cohorts AS (
    SELECT cohort_day_kst, COUNT(*) AS cohort_ranking_uuids,
           COUNT(*) FILTER (WHERE returned_d1) AS returned_d1,
           COUNT(*) FILTER (WHERE returned_d7) AS returned_d7,
           (statement_timestamp() AT TIME ZONE 'Asia/Seoul')::date AS observed_through_kst
    FROM users GROUP BY cohort_day_kst
)
SELECT cohort_day_kst, cohort_ranking_uuids, observed_through_kst,
       CASE WHEN cohort_day_kst + 1 < observed_through_kst THEN returned_d1 END AS returned_d1,
       CASE WHEN cohort_day_kst + 1 < observed_through_kst
            THEN returned_d1::numeric / cohort_ranking_uuids END AS d1_rate,
       CASE WHEN cohort_day_kst + 7 < observed_through_kst THEN returned_d7 END AS returned_d7,
       CASE WHEN cohort_day_kst + 7 < observed_through_kst
            THEN returned_d7::numeric / cohort_ranking_uuids END AS d7_rate
FROM cohorts ORDER BY cohort_day_kst;

-- 9. Per-week best rankings; this is NOT cumulative/all-time ranking history.
-- A previous position is compared only with the immediately preceding KST week.
WITH week_runs AS (
    SELECT r.*, date_trunc('week', received_at AT TIME ZONE 'Asia/Seoul')::date AS week_start_kst
    FROM public.runs AS r
), best AS (
    SELECT DISTINCT ON (week_start_kst, player_id) * FROM week_runs
    ORDER BY week_start_kst, player_id, score DESC, survival_time DESC, played_at ASC, run_id ASC
), ranked AS (
    SELECT b.*, ROW_NUMBER() OVER (PARTITION BY week_start_kst
        ORDER BY score DESC, survival_time DESC, played_at ASC, run_id ASC) AS position
    FROM best AS b
)
SELECT cur.week_start_kst, cur.position, cur.player_id, p.nickname,
       cur.run_id, cur.score, cur.survival_time,
       prev.position AS previous_week_position,
       prev.position - cur.position AS position_change
FROM ranked AS cur JOIN public.players AS p USING (player_id)
LEFT JOIN ranked AS prev ON prev.player_id = cur.player_id
    AND prev.week_start_kst = cur.week_start_kst - 7
ORDER BY cur.week_start_kst, cur.position;

-- 10. Device/obstacle patterns. NULL obstacle is retained as its own group.
SELECT device_type, death_obstacle, COUNT(*) AS play_count,
       COUNT(DISTINCT player_id) AS active_ranking_uuids,
       AVG(score) AS average_score, MAX(score) AS maximum_score,
       AVG(survival_time) AS average_survival_seconds, MAX(max_speed) AS maximum_speed
FROM public.runs GROUP BY device_type, death_obstacle
ORDER BY play_count DESC, device_type, death_obstacle NULLS LAST;

-- CSV export 1: save this result as players.csv (UTF-8, column headers enabled).
SELECT player_id, nickname,
       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
FROM public.players ORDER BY player_id;

-- CSV export 2: save this result as runs.csv, not the joined/renamed display query.
-- Preserve timestamp timezone offsets and use an empty value for SQL NULL.
-- The exported files are snapshots, not a live connection or automatic sync.
SELECT run_id, player_id, nickname, score, survival_time, game_version,
       to_char(played_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS played_at,
       death_obstacle, max_speed, device_type,
       to_char(received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS received_at
FROM public.runs ORDER BY received_at, run_id;

-- 11. Collected records by trust status; this is not a count of proven plays.
-- Available only after the separately approved offline-analysis migration.
-- ranked_legacy retains existing ranking rows without retroactive verification.
SELECT verification_status, collection_mode, ranking_eligible,
       COUNT(*) AS collected_record_count,
       COUNT(DISTINCT player_id) AS active_ranking_uuids
FROM public.play_analysis
GROUP BY verification_status, collection_mode, ranking_eligible
ORDER BY verification_status;

-- CSV export 3: optional play_analysis.csv, UTF-8 with headers and empty SQL NULL.
-- Keep players.csv/runs.csv exports above unchanged. Export all three from one
-- consistent read-only snapshot if they will be analyzed together.
-- Unverified records never enter the official best/ranking CSV outputs.
SELECT run_id, player_id, nickname, score, survival_time, game_version,
       to_char(played_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS played_at,
       death_obstacle, max_speed, device_type,
       to_char(received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS received_at,
       collection_mode, verification_status, ranking_eligible::text AS ranking_eligible,
       prize_eligible::text AS prize_eligible
FROM public.play_analysis ORDER BY received_at, run_id;
