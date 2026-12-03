-- Approved additive migration for Oracle database jumpbugi/public.
-- No existing row, column, role, PUBLIC ACL, policy, or owner is changed.
-- Run with psql -X -v ON_ERROR_STOP=1 as an administrator able to SET ROLE jumpbugi.
-- New objects belong to the unchanged application owner; only view SELECT is granted.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';
SET LOCAL search_path = public, pg_catalog;
DO $$
DECLARE target text;
BEGIN
    IF current_database() <> 'jumpbugi' THEN
        RAISE EXCEPTION 'Expected database jumpbugi; refusing migration';
    END IF;
    FOREACH target IN ARRAY ARRAY['players','runs','player_credentials','run_starts'] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                       JOIN pg_roles r ON r.oid=c.relowner
                       WHERE n.nspname='public' AND c.relname=target
                         AND c.relkind='r' AND r.rolname='jumpbugi') THEN
            RAISE EXCEPTION 'Existing application object missing or unexpected owner';
        END IF;
    END LOOP;
    FOREACH target IN ARRAY ARRAY['run_ingest_registry','offline_analysis_runs','play_analysis'] LOOP
        IF to_regclass('public.' || target) IS NOT NULL THEN
            RAISE EXCEPTION 'New analytics object already exists; inspect instead of rerunning';
        END IF;
    END LOOP;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='jumpbugi_analytics_ro')
       OR NOT has_schema_privilege('jumpbugi', 'public', 'CREATE') THEN
        RAISE EXCEPTION 'Expected application/analytics roles and schema permissions';
    END IF;
END
$$;
SET LOCAL ROLE jumpbugi;
-- Offline analytics is deliberately separate from the official ranking source.
-- The registry fixes a UUID's route even when online validation later fails.
CREATE TABLE IF NOT EXISTS run_ingest_registry (
    run_id UUID PRIMARY KEY,
    player_id UUID NOT NULL REFERENCES players (player_id),
    collection_mode TEXT NOT NULL CHECK (collection_mode IN ('online', 'offline_unverified')),
    first_received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    verified_at TIMESTAMPTZ,
    validation_policy TEXT,
    UNIQUE (run_id, player_id, collection_mode),
    CHECK ((verified_at IS NULL) = (validation_policy IS NULL)),
    CHECK (collection_mode = 'online' OR verified_at IS NULL)
);

CREATE TABLE IF NOT EXISTS offline_analysis_runs (
    run_id UUID PRIMARY KEY,
    player_id UUID NOT NULL,
    nickname TEXT NOT NULL CHECK (char_length(btrim(nickname)) BETWEEN 1 AND 40),
    score BIGINT NOT NULL CHECK (score BETWEEN 0 AND 9007199254740991),
    survival_time DOUBLE PRECISION NOT NULL CHECK (survival_time BETWEEN 0 AND 315360000),
    game_version TEXT NOT NULL CHECK (char_length(btrim(game_version)) BETWEEN 1 AND 40),
    played_at TIMESTAMPTZ NOT NULL,
    death_obstacle TEXT CHECK (char_length(death_obstacle) <= 100),
    max_speed DOUBLE PRECISION NOT NULL CHECK (max_speed BETWEEN 0 AND 1000000),
    device_type TEXT NOT NULL CHECK (device_type IN ('desktop', 'mobile')),
    received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    collection_mode TEXT NOT NULL DEFAULT 'offline_unverified'
        CHECK (collection_mode = 'offline_unverified'),
    FOREIGN KEY (run_id, player_id, collection_mode)
        REFERENCES run_ingest_registry (run_id, player_id, collection_mode)
);
CREATE INDEX IF NOT EXISTS offline_analysis_player_history
    ON offline_analysis_runs (player_id, played_at DESC, run_id);
CREATE INDEX IF NOT EXISTS offline_analysis_received
    ON offline_analysis_runs (received_at, run_id);

-- A normal view does not duplicate plays. Existing ranked rows without new
-- verification evidence stay legacy; retries never retroactively certify them.
CREATE OR REPLACE VIEW play_analysis AS
SELECT r.run_id, r.player_id, r.nickname, r.score, r.survival_time,
       r.game_version, r.played_at, r.death_obstacle, r.max_speed,
       r.device_type, r.received_at, 'online'::text AS collection_mode,
       CASE WHEN i.verified_at IS NOT NULL THEN 'verified_online'::text
            ELSE 'ranked_legacy'::text END AS verification_status,
       TRUE AS ranking_eligible, NULL::boolean AS prize_eligible
FROM runs r LEFT JOIN run_ingest_registry i
  ON i.run_id = r.run_id AND i.player_id = r.player_id AND i.collection_mode = 'online'
UNION ALL
SELECT r.run_id, r.player_id, r.nickname, r.score, r.survival_time,
       r.game_version, r.played_at, r.death_obstacle, r.max_speed,
       r.device_type, r.received_at, r.collection_mode,
       'unverified_offline'::text AS verification_status,
       FALSE AS ranking_eligible, FALSE AS prize_eligible
FROM offline_analysis_runs r;

-- Keep existing SELECT on players/runs and all existing role settings unchanged.
-- No raw table, credential, registry, write, ownership or future-object grant.
GRANT SELECT ON TABLE public.play_analysis TO jumpbugi_analytics_ro;
COMMIT;
