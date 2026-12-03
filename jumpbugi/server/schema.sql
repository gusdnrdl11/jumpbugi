-- Local PostgreSQL schema. Initialization only; no destructive migrations.
CREATE TABLE IF NOT EXISTS players (
    player_id UUID PRIMARY KEY,
    nickname TEXT NOT NULL CHECK (char_length(btrim(nickname)) BETWEEN 1 AND 40),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS runs (
    run_id UUID PRIMARY KEY,
    player_id UUID NOT NULL REFERENCES players (player_id),
    nickname TEXT NOT NULL CHECK (char_length(btrim(nickname)) BETWEEN 1 AND 40),
    score BIGINT NOT NULL CHECK (score BETWEEN 0 AND 9007199254740991),
    survival_time DOUBLE PRECISION NOT NULL CHECK (survival_time BETWEEN 0 AND 315360000),
    game_version TEXT NOT NULL CHECK (char_length(btrim(game_version)) BETWEEN 1 AND 40),
    played_at TIMESTAMPTZ NOT NULL,
    death_obstacle TEXT CHECK (char_length(death_obstacle) <= 100),
    max_speed DOUBLE PRECISION NOT NULL CHECK (max_speed BETWEEN 0 AND 1000000),
    device_type TEXT NOT NULL CHECK (device_type IN ('desktop', 'mobile')),
    received_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS runs_player_history
    ON runs (player_id, played_at DESC, run_id);
CREATE INDEX IF NOT EXISTS runs_player_best
    ON runs (player_id, score DESC, survival_time DESC, played_at, run_id);

-- Additive public-mode ownership. Legacy players intentionally have no row:
-- a publicly visible UUID is not sufficient proof to claim an existing player.
CREATE TABLE IF NOT EXISTS player_credentials (
    player_id UUID PRIMARY KEY REFERENCES players (player_id),
    token_hash TEXT NOT NULL CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Server time anchors for aggregate plausibility checks, not gameplay replay.
CREATE TABLE IF NOT EXISTS run_starts (
    run_id UUID PRIMARY KEY,
    player_id UUID NOT NULL REFERENCES players (player_id),
    started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS run_starts_expiration ON run_starts (started_at);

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
