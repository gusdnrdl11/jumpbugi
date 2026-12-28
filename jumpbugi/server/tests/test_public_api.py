"""Public API boundary checks and isolated PostgreSQL ownership/timing checks."""
from datetime import datetime, timedelta, timezone
import hashlib
import json
import os
import re
import unittest
from unittest.mock import MagicMock, patch
from uuid import uuid4

from fastapi import HTTPException
from fastapi.testclient import TestClient
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

from server.main import GAME_BONUS_LIMITS, RunInput, create_app, public_origins, validate_public_run


ORIGIN = "https://gusdnrdl11.github.io"
# Test fixtures only, unrelated to any real browser credential.
TOKEN = "ab" * 32
OTHER_TOKEN = "cd" * 32


class PublicBoundaryTests(unittest.TestCase):
    def client(self):
        return self.enterContext(TestClient(create_app("", public_mode=True, allowed_origins=[ORIGIN])))

    def test_requires_exact_https_origins_without_paths_or_wildcards(self):
        for value in ("", "*", "https://*.github.io", ORIGIN + "/jumpbugi/", ORIGIN + "/",
                      "http://example.com", "https://user@example.com", ORIGIN + "?x=1", "null"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                public_origins(value)
        self.assertEqual(public_origins(ORIGIN + "," + ORIGIN), [ORIGIN])

    def test_exact_preflight_and_boundary_errors_have_cors_for_allowed_origin(self):
        client = self.client()
        headers = {"Origin": ORIGIN, "Access-Control-Request-Method": "POST",
                   "Access-Control-Request-Headers": "authorization,content-type"}
        response = client.options("/api/players", headers=headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["access-control-allow-origin"], ORIGIN)
        self.assertNotIn("access-control-allow-credentials", response.headers)
        response = client.options("/api/players", headers=dict(headers, Origin=ORIGIN + ".evil.example"))
        self.assertEqual(response.status_code, 400)
        self.assertNotIn("access-control-allow-origin", response.headers)
        response = client.get("/api/health", headers={"Origin": ORIGIN})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.headers["access-control-allow-origin"], ORIGIN)
        denied = client.get("/api/health", headers={"Origin": "https://evil.example"})
        self.assertEqual(denied.status_code, 403)
        self.assertNotIn("access-control-allow-origin", denied.headers)

    def test_public_mode_serves_neither_game_files_nor_openapi(self):
        client = self.client()
        for path in ("/", "/index.html", "/src/app.js", "/docs", "/redoc", "/openapi.json"):
            self.assertEqual(client.get(path).status_code, 404)
        self.assertEqual(client.post("/api/players/", json={}).status_code, 404)

    def test_json_and_real_body_limits_are_applied_before_validation(self):
        client = self.client()
        self.assertEqual(client.post("/api/players", content="{}").status_code, 415)
        response = client.post("/api/players", content=b"x" * 4097,
                               headers={"Content-Type": "application/json", "Origin": ORIGIN})
        self.assertEqual(response.status_code, 413)
        self.assertEqual(response.headers["access-control-allow-origin"], ORIGIN)
        response = client.post("/api/players", content=iter([b"x" * 2048, b"x" * 2049]),
                               headers={"Content-Type": "application/json"})
        self.assertEqual(response.status_code, 413)
        self.assertEqual(client.get("/api/health?" + "x" * 1025).status_code, 414)

    def test_peer_rate_limit_ignores_forwarded_header_spoofing(self):
        client = self.client()
        for index in range(180):
            response = client.get("/api/health", headers={"X-Forwarded-For": f"192.0.2.{index}"})
            self.assertEqual(response.status_code, 503)
        response = client.get("/api/health", headers={"Origin": ORIGIN})
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers["retry-after"], "60")
        self.assertEqual(response.headers["access-control-allow-origin"], ORIGIN)

    def test_invalid_unicode_is_rejected_before_database_encoding(self):
        client = self.client()
        body = {"player_id": str(uuid4()), "nickname": "Test Bugi", "run_id": str(uuid4()),
                "score": 0, "survival_time": 0.25, "game_version": "0.1.0",
                "played_at": datetime.now(timezone.utc).isoformat(), "max_speed": 1,
                "death_obstacle": "hsucat.png", "device_type": "desktop"}
        for field in ("nickname", "game_version", "death_obstacle"):
            response = client.post("/api/runs", content=json.dumps(dict(body, **{field: "\ud800bad"})),
                                   headers={"Content-Type": "application/json"})
            self.assertEqual(response.status_code, 422)

    def test_score_contracts_keep_legacy_bounds_and_separate_parry_rules(self):
        now = datetime.now(timezone.utc)
        body = {"player_id": str(uuid4()), "nickname": "Score Bugi", "run_id": str(uuid4()),
                "score": 41, "survival_time": 1, "game_version": "0.1.0",
                "played_at": now.isoformat(), "max_speed": 1, "death_obstacle": "sj.png"}
        self.assertEqual(GAME_BONUS_LIMITS, {"0.1.0": 10, "0.2.0": 20})
        validate_public_run(RunInput(**body), now)
        with self.assertRaises(HTTPException) as rejected:
            validate_public_run(RunInput(**dict(body, score=61)), now)
        self.assertEqual(rejected.exception.status_code, 422)
        validate_public_run(RunInput(**dict(body, score=81, game_version="0.2.0")), now)
        for changes in ({"score": 91}, {"score": 82}, {"score": 0}, {"max_speed": 1.18},
                        {"game_version": "future"}, {"death_obstacle": "unknown"},
                        {"played_at": (now - timedelta(days=8)).isoformat()}):
            with self.subTest(changes=changes), self.assertRaises(HTTPException) as rejected:
                validate_public_run(RunInput(**(body | {"game_version": "0.2.0"} | changes)), now)
            self.assertEqual(rejected.exception.status_code, 422)

    def test_health_advertises_parry_support_independently_of_offline_collection(self):
        # Only database availability is stubbed. Exercise the real route and
        # public/local mode logic without connecting to an application database.
        for public, offline in ((True, True), (True, False), (False, True)):
            with self.subTest(public=public, offline=offline), patch('server.main.psycopg.connect'):
                app = create_app('postgresql://unused.invalid/test', public_mode=public,
                                 allowed_origins=[ORIGIN], offline_analysis_enabled=offline)
                with TestClient(app) as client:
                    response = client.get('/api/health')
                self.assertEqual(response.status_code, 200)
                health = response.json()
                self.assertEqual(health['supported_game_versions'], ['0.1.0', '0.2.0'])
                self.assertIn('parry_scoring_v1', health['capabilities'])
                self.assertEqual('offline_analysis_v1' in health['capabilities'], public and offline)

    def test_local_parry_route_checks_aggregates_without_changing_legacy_local_or_duplicate_ack(self):
        # A tiny in-memory SQL boundary keeps this route test independent of
        # application data. The real model, endpoint and validator all execute.
        now = datetime.now(timezone.utc)
        clock = [now]
        rows = {}
        connection = MagicMock()
        connection.__enter__.return_value = connection

        def execute(statement, values=None, **_options):
            cursor = MagicMock()
            result = None
            if statement.startswith('SELECT clock_timestamp()'):
                result = {'now': clock[0]}
            elif statement.startswith('SELECT * FROM runs WHERE run_id'):
                result = rows.get(values[0])
            elif statement.startswith('SELECT player_id FROM players'):
                result = {'player_id': values[0]}
            elif statement.startswith('INSERT INTO runs '):
                result = dict(values)
                rows[result['run_id']] = result
            cursor.fetchone.return_value = result
            return cursor

        connection.execute.side_effect = execute
        body = {'player_id': str(uuid4()), 'nickname': 'Route Bugi', 'run_id': str(uuid4()),
                'score': 81, 'survival_time': 1, 'game_version': '0.2.0',
                'played_at': now.isoformat(), 'death_obstacle': 'sj.png', 'max_speed': 1}
        with patch('server.main.psycopg.connect', return_value=connection):
            with TestClient(create_app('postgresql://unused.invalid/test', public_mode=False)) as client:
                self.assertEqual(client.post('/api/runs', json=body).status_code, 201)
                self.assertEqual(len(rows), 1)
                for changes in ({'score': 91}, {'score': 82}, {'max_speed': 1.18},
                                {'played_at': (now - timedelta(days=8)).isoformat()}):
                    invalid = body | {'run_id': str(uuid4())} | changes
                    with self.subTest(changes=changes):
                        self.assertEqual(client.post('/api/runs', json=invalid).status_code, 422)
                        self.assertEqual(len(rows), 1, 'Rejected new rules must not insert a run')
                # Existing local 0.1.0 fixtures were intentionally permissive.
                legacy = body | {'run_id': str(uuid4()), 'game_version': '0.1.0',
                                 'score': 91, 'max_speed': 1.18}
                self.assertEqual(client.post('/api/runs', json=legacy).status_code, 201)
                self.assertEqual(len(rows), 2)
                # A valid stored original remains acknowledgeable after seven
                # days; validation must not rewrite or reject an idempotent ACK.
                clock[0] = now + timedelta(days=8)
                duplicate = client.post('/api/runs', json=body)
                self.assertEqual(duplicate.status_code, 200)
                self.assertEqual(duplicate.json()['score'], 81)
                self.assertEqual(len(rows), 2)


@unittest.skipUnless(os.environ.get("TEST_DATABASE_URL"), "TEST_DATABASE_URL is not set")
class PublicApiIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base_url = os.environ["TEST_DATABASE_URL"]
        cls.schema_name = "jumpbugi_public_test_" + uuid4().hex
        with psycopg.connect(cls.base_url, autocommit=True) as connection:
            connection.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(cls.schema_name)))
        cls.addClassCleanup(cls.drop_test_schema)
        cls.database_url = make_conninfo(cls.base_url, options=f"-c search_path={cls.schema_name}")

    @classmethod
    def drop_test_schema(cls):
        if not re.fullmatch(r"jumpbugi_public_test_[0-9a-f]{32}", cls.schema_name):
            raise RuntimeError("Refusing cleanup of an unexpected schema.")
        with psycopg.connect(cls.base_url, autocommit=True) as connection:
            connection.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(cls.schema_name)))

    def setUp(self):
        self.client = self.enterContext(TestClient(create_app(
            self.database_url, public_mode=True, allowed_origins=[ORIGIN])))
        self.player_id = str(uuid4())
        self.headers = {"Authorization": "Bearer " + TOKEN, "Origin": ORIGIN}
        self.register(self.player_id)

    def register(self, player_id, nickname="Public Bugi", headers=None):
        return self.client.post("/api/players", json={"player_id": player_id, "nickname": nickname},
                                headers=self.headers if headers is None else headers)

    def payload(self, **changes):
        body = {"player_id": self.player_id, "nickname": "Public Bugi", "run_id": str(uuid4()),
                "score": 0, "survival_time": 0.25, "game_version": "0.1.0",
                "played_at": datetime.now(timezone.utc).isoformat(),
                "death_obstacle": "hsucat.png", "max_speed": 1, "device_type": "desktop"}
        body.update(changes)
        return body

    def start(self, body, headers=None):
        return self.client.post("/api/run-start", json={"player_id": body["player_id"], "run_id": body["run_id"]},
                                headers=self.headers if headers is None else headers)

    def post(self, body, headers=None):
        return self.client.post("/api/runs", json=body, headers=self.headers if headers is None else headers)

    def test_credentials_are_hashed_and_registration_and_private_history_require_owner(self):
        self.assertEqual(self.client.get("/api/health").json(),
                         {"status": "ok", "database": "ok", "mode": "public", "api_version": "0.2.0",
                          "capabilities": ["offline_analysis_v1", "parry_scoring_v1"],
                          "supported_game_versions": ["0.1.0", "0.2.0"]})
        response = self.register(self.player_id, "Changed Bugi")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(set(response.json()), {"player_id", "nickname", "created_at"})
        for headers in ({"Origin": ORIGIN}, {"Authorization": "Bearer " + OTHER_TOKEN}):
            self.assertEqual(self.register(self.player_id, "Attacker", headers).status_code, 401)
            self.assertEqual(self.client.get("/api/runs", params={"player_id": self.player_id},
                                             headers=headers).status_code, 401)
        with psycopg.connect(self.database_url) as connection:
            stored = connection.execute("SELECT token_hash FROM player_credentials WHERE player_id = %s",
                                        (self.player_id,)).fetchone()[0]
            self.assertEqual(stored, hashlib.sha256(TOKEN.encode("ascii")).hexdigest())
            self.assertNotEqual(stored, TOKEN)
            self.assertEqual(connection.execute("SELECT nickname FROM players WHERE player_id = %s",
                                                (self.player_id,)).fetchone()[0], "Changed Bugi")

    def test_legacy_players_are_locked_without_claiming_or_changing_history(self):
        legacy_id = str(uuid4())
        with psycopg.connect(self.database_url) as connection:
            connection.execute("INSERT INTO players (player_id, nickname) VALUES (%s, %s)", (legacy_id, "Legacy Bugi"))
        self.assertEqual(self.register(legacy_id, "Attacker").status_code, 403)
        self.assertEqual(self.client.get("/api/runs", params={"player_id": legacy_id}, headers=self.headers).status_code, 403)
        with psycopg.connect(self.database_url) as connection:
            self.assertEqual(connection.execute("SELECT nickname FROM players WHERE player_id = %s",
                                                (legacy_id,)).fetchone()[0], "Legacy Bugi")
            self.assertIsNone(connection.execute("SELECT 1 FROM player_credentials WHERE player_id = %s",
                                                  (legacy_id,)).fetchone())

    def test_run_start_is_bound_to_owner_and_is_idempotent_without_resetting_time(self):
        body = self.payload()
        first = self.start(body)
        self.assertEqual(first.status_code, 201)
        self.assertEqual(set(first.json()), {"run_id", "started_at"})
        again = self.start(body)
        self.assertEqual(again.status_code, 200)
        self.assertEqual(first.json(), again.json())
        other_id = str(uuid4())
        headers = {"Authorization": "Bearer " + OTHER_TOKEN}
        self.assertEqual(self.register(other_id, headers=headers).status_code, 201)
        self.assertEqual(self.start(dict(body, player_id=other_id), headers).status_code, 409)
        self.assertEqual(self.start(body, headers).status_code, 401)

    def test_missing_start_instant_long_run_and_expired_start_are_rejected(self):
        body = self.payload()
        self.assertEqual(self.post(body).status_code, 422)
        self.assertEqual(self.start(body).status_code, 201)
        long_run = dict(body, score=60, survival_time=60, max_speed=1.07 ** 2)
        self.assertEqual(self.post(long_run).status_code, 422)
        with psycopg.connect(self.database_url) as connection:
            connection.execute("UPDATE run_starts SET started_at = CURRENT_TIMESTAMP - INTERVAL '8 days' WHERE run_id = %s",
                               (body["run_id"],))
        self.assertEqual(self.post(body).status_code, 422)

    def test_valid_results_and_retries_preserve_historical_nickname_and_current_leaderboard(self):
        body = self.payload(nickname="Older Bugi")
        self.assertEqual(self.start(body).status_code, 201)
        self.assertEqual(self.register(self.player_id, "Current Bugi").status_code, 200)
        self.assertEqual(self.post(body).status_code, 201)
        self.assertEqual(self.post(body).status_code, 200)
        self.assertEqual(self.post(dict(body, nickname="Current Bugi")).status_code, 409)
        history = self.client.get("/api/runs", params={"player_id": self.player_id}, headers=self.headers).json()["items"]
        self.assertEqual([(row["run_id"], row["nickname"]) for row in history], [(body["run_id"], "Older Bugi")])
        board = self.client.get("/api/leaderboard?limit=100").json()["items"]
        self.assertEqual(next(row["nickname"] for row in board if row["player_id"] == self.player_id), "Current Bugi")

    def test_delayed_queue_submission_accepts_real_elapsed_time_and_old_acknowledgement_retries(self):
        body = self.payload(score=75, survival_time=35.25, max_speed=1.07,
                            played_at=(datetime.now(timezone.utc) - timedelta(days=1)).isoformat())
        self.assertEqual(self.start(body).status_code, 201)
        with psycopg.connect(self.database_url) as connection:
            connection.execute("UPDATE run_starts SET started_at = CURRENT_TIMESTAMP - INTERVAL '1 day 1 minute' WHERE run_id = %s",
                               (body["run_id"],))
        self.assertEqual(self.post(body).status_code, 201)
        with psycopg.connect(self.database_url) as connection:
            connection.execute("UPDATE run_starts SET started_at = CURRENT_TIMESTAMP - INTERVAL '8 days' WHERE run_id = %s",
                               (body["run_id"],))
        self.assertEqual(self.post(body).status_code, 200)

    def test_impossible_aggregate_values_are_rejected_without_record_insertion(self):
        body = self.payload()
        self.start(body)
        invalid = [{"score": 1}, {"score": 100000}, {"score": -1}, {"max_speed": 1.75},
                   {"game_version": "forged"}, {"death_obstacle": "invented"}, {"survival_time": 21601},
                   {"played_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()},
                   {"played_at": (datetime.now(timezone.utc) - timedelta(days=8)).isoformat()}]
        for changes in invalid:
            with self.subTest(changes=changes):
                self.assertEqual(self.post(dict(body, **changes)).status_code, 422)
        self.assertEqual(self.client.get("/api/runs", params={"player_id": self.player_id}, headers=self.headers).json(), {"items": []})

    def test_new_ranking_uuid_keeps_prior_player_history_and_best_independent(self):
        original = self.payload(score=10)
        self.assertEqual(self.start(original).status_code, 201)
        self.assertEqual(self.post(original).status_code, 201)
        with psycopg.connect(self.database_url) as connection:
            old_player = connection.execute("SELECT * FROM players WHERE player_id = %s", (self.player_id,)).fetchone()
            old_run = connection.execute("SELECT * FROM runs WHERE run_id = %s", (original["run_id"],)).fetchone()
            old_credential = connection.execute("SELECT * FROM player_credentials WHERE player_id = %s", (self.player_id,)).fetchone()

        new_id = str(uuid4())
        new_headers = {"Authorization": "Bearer " + OTHER_TOKEN, "Origin": ORIGIN}
        self.assertEqual(self.register(new_id, "Next Bugi", new_headers).status_code, 201)
        self.assertEqual(self.client.get("/api/runs", params={"player_id": new_id}, headers=new_headers).json(), {"items": []})
        next_run = self.payload(player_id=new_id, nickname="Next Bugi")
        self.assertEqual(self.post(next_run, new_headers).status_code, 422, "Offline start validation remains enforced")
        self.assertEqual(self.start(next_run, new_headers).status_code, 201)
        self.assertEqual(self.post(next_run, new_headers).status_code, 201)
        self.assertEqual(self.post(next_run, new_headers).status_code, 200)
        self.assertEqual(self.client.get("/api/runs", params={"player_id": self.player_id}, headers=new_headers).status_code, 401)

        # Identical nicknames are labels, never a database identity key.
        same_name_id = str(uuid4())
        self.assertEqual(self.register(same_name_id, "Public Bugi", new_headers).status_code, 201)
        board = self.client.get("/api/leaderboard?limit=100").json()["items"]
        self.assertEqual(next(row["score"] for row in board if row["player_id"] == self.player_id), 10)
        self.assertEqual(next(row["score"] for row in board if row["player_id"] == new_id), 0)
        self.assertEqual(next(row["nickname"] for row in board if row["player_id"] == self.player_id), "Public Bugi")
        with psycopg.connect(self.database_url) as connection:
            self.assertEqual(connection.execute("SELECT * FROM players WHERE player_id = %s", (self.player_id,)).fetchone(), old_player)
            self.assertEqual(connection.execute("SELECT * FROM runs WHERE run_id = %s", (original["run_id"],)).fetchone(), old_run)
            self.assertEqual(connection.execute("SELECT * FROM player_credentials WHERE player_id = %s", (self.player_id,)).fetchone(), old_credential)
            self.assertEqual(connection.execute("SELECT COUNT(*) FROM runs WHERE player_id = %s", (new_id,)).fetchone()[0], 1)
            self.assertEqual(connection.execute("SELECT COUNT(*) FROM players WHERE nickname = %s AND player_id IN (%s, %s)",
                                               ("Public Bugi", self.player_id, same_name_id)).fetchone()[0], 2)


if __name__ == "__main__":
    unittest.main()
