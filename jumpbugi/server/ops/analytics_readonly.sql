-- APPROVAL REQUIRED: proposal for the existing Oracle database "jumpbugi".
-- No password literal. No existing role, PUBLIC ACL, owner or table is changed.
-- PUBLIC currently grants TEMPORARY: session temporary objects remain possible.
-- This proposal denies writes/creation of permanent application objects.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
    IF current_database() <> 'jumpbugi' THEN
        RAISE EXCEPTION 'Expected database jumpbugi; refusing role creation';
    END IF;
END
$$;

-- Fails atomically if a role with this name already exists.
CREATE ROLE jumpbugi_analytics_ro
    NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT
    NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 3;

GRANT CONNECT ON DATABASE jumpbugi TO jumpbugi_analytics_ro;
GRANT USAGE ON SCHEMA public TO jumpbugi_analytics_ro;
GRANT SELECT ON TABLE public.players, public.runs TO jumpbugi_analytics_ro;

ALTER ROLE jumpbugi_analytics_ro SET default_transaction_read_only = on;
ALTER ROLE jumpbugi_analytics_ro SET statement_timeout = '15s';
ALTER ROLE jumpbugi_analytics_ro SET lock_timeout = '2s';
ALTER ROLE jumpbugi_analytics_ro SET idle_in_transaction_session_timeout = '60s';
ALTER ROLE jumpbugi_analytics_ro SET search_path = pg_catalog, public, pg_temp;
COMMIT;

-- Separate operator step, only after the above SQL is approved:
-- In an interactive psql terminal use: \password jumpbugi_analytics_ro
-- Then activate the same new role: ALTER ROLE jumpbugi_analytics_ro LOGIN;
-- Never put a plaintext password in SQL files, arguments or DBeaver SQL history.
