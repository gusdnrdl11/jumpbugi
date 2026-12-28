"""Offline ingestion checks against an isolated, disposable PostgreSQL schema."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
import unittest
from uuid import uuid4

from fastapi.testclient import TestClient
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo
from psycopg.rows import dict_row

from server.main import create_app

ORIGIN = "https://gusdnrdl11.github.io"
TOKEN = "56" * 32
OTHER_TOKEN = "78" * 32


class OfflineSchemaContractTests(unittest.TestCase):
    def test_production_migration_is_guarded_additive_and_uses_identical_new_objects(self):
        directory = Path(__file__).resolve().parents[1]
        schema = (directory / "schema.sql").read_text(encoding="utf-8")
        migration = (directory / "ops/offline_analytics_migration.sql").read_text(encoding="utf-8")
        new_objects = "-- Offline analytics is deliberately separate" + schema.split(
            "-- Offline analytics is deliberately separate", 1)[1]
        self.assertIn(new_objects.strip(), migration)
        self.assertIn("current_database() <> 'jumpbugi'", migration)
        self.assertIn("r.rolname='jumpbugi'", migration)
        self.assertIn("SET LOCAL ROLE jumpbugi", migration)
        self.assertIn("GRANT SELECT ON TABLE public.play_analysis TO jumpbugi_analytics_ro", migration)
        self.assertNotRegex(migration, r"(?im)^\s*(DROP|TRUNCATE|DELETE|UPDATE|ALTER ROLE|ALTER TABLE)\b")
        self.assertNotIn("GRANT SELECT ON ALL", migration)


@unittest.skipUnless(os.environ.get("TEST_DATABASE_URL"), "TEST_DATABASE_URL is not set")
class OfflineAnalysisIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base_url = os.environ["TEST_DATABASE_URL"]
        cls.schema_name = "jumpbugi_offline_test_" + uuid4().hex
        with psycopg.connect(cls.base_url, autocommit=True) as connection:
            connection.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(cls.schema_name)))
            cls.schema_oid = connection.execute(
                "SELECT oid FROM pg_namespace WHERE nspname=%s", (cls.schema_name,)).fetchone()[0]
        cls.addClassCleanup(cls.drop_test_schema)
        cls.database_url = make_conninfo(cls.base_url, options=f"-c search_path={cls.schema_name}")

    @classmethod
    def drop_test_schema(cls):
        if not re.fullmatch(r"jumpbugi_offline_test_[0-9a-f]{32}", cls.schema_name):
            raise RuntimeError("Refusing unexpected cleanup target")
        with psycopg.connect(cls.base_url, autocommit=True) as connection:
            identity = connection.execute("SELECT oid FROM pg_namespace WHERE nspname=%s",
                                          (cls.schema_name,)).fetchone()
            if identity != (cls.schema_oid,):
                raise RuntimeError("Temporary schema identity changed")
            connection.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(cls.schema_name)))

    def setUp(self):
        self.client = self.enterContext(TestClient(create_app(
            self.database_url, public_mode=True, allowed_origins=[ORIGIN])))
        self.player_id = str(uuid4())
        self.headers = {"Authorization": "Bearer " + TOKEN, "Origin": ORIGIN}
        self.assertEqual(self.client.post("/api/players", json={"player_id": self.player_id,
                         "nickname": "Offline QA"}, headers=self.headers).status_code, 201)

    def payload(self, **changes):
        body = {"player_id": self.player_id, "nickname": "Offline QA", "run_id": str(uuid4()),
                "score": 0, "survival_time": 0.25, "game_version": "0.1.0",
                "played_at": (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat(),
                "death_obstacle": "hsucat.png", "max_speed": 1, "device_type": "desktop"}
        body.update(changes)
        return body

    def post(self, body, headers=None):
        return self.client.post("/api/runs", json=body, headers=self.headers if headers is None else headers)

    def offline(self, body):
        return self.post(dict(body, collection_mode="offline_unverified"))

    def start(self, body):
        return self.client.post("/api/run-start", json={"player_id": body["player_id"], "run_id": body["run_id"]},
                                headers=self.headers)

    def rows(self, query, parameters=()):
        with psycopg.connect(self.database_url, row_factory=dict_row) as connection:
            return connection.execute(query, parameters).fetchall()

    def test_offline_history_and_non_best_plays_are_separate_rank_excluded_and_idempotent(self):
        online = self.payload()
        self.assertEqual(self.start(online).status_code, 201)
        self.assertEqual(self.post(online).status_code, 201)
        before = self.client.get("/api/leaderboard?limit=100").json()
        first = self.payload(score=20, survival_time=0.5, nickname="Historical QA", device_type="mobile")
        second = self.payload(score=10, nickname="Historical QA", device_type="mobile")
        one = self.offline(first)
        two = self.offline(second)
        self.assertEqual(one.status_code, 201, one.text)
        self.assertEqual(two.status_code, 201, two.text)
        self.assertFalse(one.json()["ranking_eligible"])
        self.assertFalse(one.json()["prize_eligible"])
        self.assertEqual(one.json()["verification_status"], "unverified_offline")
        self.assertGreater(datetime.fromisoformat(one.json()["received_at"]), datetime.fromisoformat(first["played_at"]))
        self.assertEqual(self.client.post("/api/players", json={"player_id": self.player_id,
                         "nickname": "Current QA"}, headers=self.headers).status_code, 200)
        retry = self.offline(first)
        self.assertEqual(retry.status_code, 200)
        self.assertEqual(retry.json(), one.json(), "Retry preserves the first receive time and original nickname")
        self.assertEqual(self.offline(dict(first, score=30)).status_code, 409)
        history = self.client.get("/api/runs", params={"player_id": self.player_id}, headers=self.headers).json()["items"]
        self.assertEqual([row["run_id"] for row in history], [online["run_id"]])
        board = self.client.get("/api/leaderboard?limit=100").json()
        old = next(row for row in before["items"] if row["player_id"] == self.player_id)
        new = next(row for row in board["items"] if row["player_id"] == self.player_id)
        self.assertEqual(old["score"], new["score"])
        self.assertEqual(len(self.rows("SELECT * FROM offline_analysis_runs WHERE player_id=%s", (self.player_id,))), 2)

    def test_failed_online_business_validation_and_missing_start_cannot_downgrade(self):
        bad = self.payload(score=1)
        self.assertEqual(self.post(bad).status_code, 422)
        self.assertEqual(self.offline(dict(bad, score=0)).status_code, 409)
        missing = self.payload()
        self.assertEqual(self.post(missing).status_code, 422)
        self.assertEqual(self.offline(missing).status_code, 409)
        marked = self.rows("SELECT collection_mode, verified_at FROM run_ingest_registry WHERE run_id=%s", (missing["run_id"],))[0]
        self.assertEqual(marked, {"collection_mode": "online", "verified_at": None})
        self.assertEqual(self.start(missing).status_code, 201)
        self.assertEqual(self.post(missing).status_code, 201, "Original online route can still recover validly")

    def test_owned_invalid_online_shape_is_reserved_without_polluting_from_bad_credentials(self):
        for changes in ({"score": -1}, {"score": True}, {"played_at": "not-a-time"},
                        {"game_version": "x" * 41}, {"survival_time": "1"}, {"unknown": 1}):
            with self.subTest(changes=changes):
                body = self.payload()
                self.assertEqual(self.post(dict(body, **changes)).status_code, 422)
                self.assertEqual(self.offline(body).status_code, 409)
        body = self.payload()
        bad_headers = {"Authorization": "Bearer " + OTHER_TOKEN, "Origin": ORIGIN}
        self.assertEqual(self.post(dict(body, score=-1), bad_headers).status_code, 422)
        self.assertEqual(self.rows("SELECT * FROM run_ingest_registry WHERE run_id=%s", (body["run_id"],)), [])
        self.assertEqual(self.offline(body).status_code, 201, "An attacker cannot reserve another owner's ID")

    def test_invalid_offline_data_keeps_all_original_shape_range_and_time_guards(self):
        for changes in ({"score": -1}, {"score": 1}, {"score": True}, {"max_speed": 1.75},
                        {"game_version": "forged"}, {"death_obstacle": "invented"},
                        {"survival_time": 21601}, {"survival_time": "1"},
                        {"played_at": (datetime.now(timezone.utc) - timedelta(days=8)).isoformat()},
                        {"played_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()}):
            with self.subTest(changes=changes):
                body = self.payload(**changes)
                self.assertEqual(self.offline(body).status_code, 422)
                self.assertEqual(self.rows("SELECT * FROM offline_analysis_runs WHERE run_id=%s", (body["run_id"],)), [])
        body = dict(self.payload(), collection_mode="offline_unverified", score=float("nan"))
        response = self.client.post("/api/runs", content=json.dumps(body),
                                    headers={**self.headers, "Content-Type": "application/json"})
        self.assertEqual(response.status_code, 422)

    def test_offline_claim_prevents_online_start_and_official_result(self):
        body = self.payload()
        self.assertEqual(self.offline(body).status_code, 201)
        self.assertEqual(self.start(body).status_code, 409)
        self.assertEqual(self.post(body).status_code, 409)
        self.assertEqual(self.rows("SELECT * FROM runs WHERE run_id=%s", (body["run_id"],)), [])
        self.assertEqual(self.rows("SELECT * FROM run_starts WHERE run_id=%s", (body["run_id"],)), [])

    def test_concurrent_identical_offline_submissions_store_once(self):
        body = self.payload()
        with ThreadPoolExecutor(max_workers=2) as workers:
            responses = list(workers.map(lambda _: self.offline(body), range(2)))
        self.assertEqual(sorted(r.status_code for r in responses), [200, 201])
        self.assertEqual(responses[0].json(), responses[1].json())
        self.assertEqual(len(self.rows("SELECT * FROM offline_analysis_runs WHERE run_id=%s", (body["run_id"],))), 1)

    def test_concurrent_online_start_and_offline_submission_fix_one_route(self):
        body = self.payload()
        with ThreadPoolExecutor(max_workers=2) as workers:
            start = workers.submit(self.start, body)
            offline = workers.submit(self.offline, body)
            responses = [start.result(), offline.result()]
        self.assertEqual(sorted(r.status_code for r in responses), [201, 409])
        route = self.rows("SELECT collection_mode FROM run_ingest_registry WHERE run_id=%s", (body["run_id"],))[0]["collection_mode"]
        starts = len(self.rows("SELECT * FROM run_starts WHERE run_id=%s", (body["run_id"],)))
        analysis = len(self.rows("SELECT * FROM offline_analysis_runs WHERE run_id=%s", (body["run_id"],)))
        self.assertEqual((starts, analysis), (1, 0) if route == "online" else (0, 1))

    def test_view_distinguishes_legacy_without_retroactive_certification(self):
        legacy = self.payload(nickname="Legacy Name")
        with psycopg.connect(self.database_url) as connection:
            connection.execute("INSERT INTO runs (run_id,player_id,nickname,score,survival_time,game_version,played_at,death_obstacle,max_speed,device_type) "
                               "VALUES (%(run_id)s,%(player_id)s,%(nickname)s,%(score)s,%(survival_time)s,%(game_version)s,%(played_at)s,%(death_obstacle)s,%(max_speed)s,%(device_type)s)", legacy)
        before = self.rows("SELECT * FROM runs WHERE run_id=%s", (legacy["run_id"],))[0]
        self.assertEqual(self.post(legacy).status_code, 200)
        self.assertEqual(self.rows("SELECT * FROM runs WHERE run_id=%s", (legacy["run_id"],))[0], before)
        online, offline = self.payload(), self.payload()
        self.assertEqual(self.start(online).status_code, 201)
        self.assertEqual(self.post(online).status_code, 201)
        self.assertEqual(self.offline(offline).status_code, 201)
        rows = {str(row["run_id"]): row for row in self.rows("SELECT * FROM play_analysis WHERE player_id=%s", (self.player_id,))}
        self.assertEqual(rows[legacy["run_id"]]["verification_status"], "ranked_legacy")
        self.assertEqual(rows[online["run_id"]]["verification_status"], "verified_online")
        self.assertEqual(rows[offline["run_id"]]["verification_status"], "unverified_offline")
        self.assertTrue(rows[online["run_id"]]["ranking_eligible"])
        self.assertIsNone(rows[online["run_id"]]["prize_eligible"])
        self.assertFalse(rows[offline["run_id"]]["ranking_eligible"])
        self.assertFalse(rows[offline["run_id"]]["prize_eligible"])
        self.assertEqual(self.rows("SELECT is_updatable FROM information_schema.views WHERE table_schema=current_schema() AND table_name='play_analysis'")[0]["is_updatable"], "NO")

    def test_new_user_uuid_and_identical_names_never_mix_offline_ownership(self):
        first = self.payload()
        self.assertEqual(self.offline(first).status_code, 201)
        before = self.rows("SELECT * FROM offline_analysis_runs WHERE run_id=%s", (first["run_id"],))[0]
        other_id = str(uuid4())
        other_headers = {"Authorization": "Bearer " + OTHER_TOKEN, "Origin": ORIGIN}
        self.assertEqual(self.client.post("/api/players", json={"player_id": other_id, "nickname": "Offline QA"}, headers=other_headers).status_code, 201)
        second = self.payload(player_id=other_id, collection_mode="offline_unverified")
        self.assertEqual(self.post(second, other_headers).status_code, 201)
        self.assertEqual(self.post(dict(first, player_id=other_id, collection_mode="offline_unverified"), other_headers).status_code, 409)
        self.assertEqual(self.post(second).status_code, 401)
        self.assertEqual(self.rows("SELECT * FROM offline_analysis_runs WHERE run_id=%s", (first["run_id"],))[0], before)

    def test_legacy_server_start_without_registry_cannot_use_analysis_route(self):
        body = self.payload()
        with psycopg.connect(self.database_url) as connection:
            connection.execute("INSERT INTO run_starts(run_id,player_id) VALUES (%s,%s)", (body["run_id"], body["player_id"]))
        self.assertEqual(self.offline(body).status_code, 409)
        self.assertEqual(self.post(body).status_code, 201)

    def test_collection_disable_preserves_route_guards_and_online_service(self):
        stored = self.payload()
        self.assertEqual(self.offline(stored).status_code, 201)
        before = self.rows("SELECT * FROM offline_analysis_runs WHERE run_id=%s", (stored["run_id"],))[0]
        with TestClient(create_app(self.database_url, public_mode=True, allowed_origins=[ORIGIN],
                                   offline_analysis_enabled=False)) as disabled:
            self.assertEqual(disabled.get("/api/health").json()["capabilities"], ["parry_scoring_v1"])
            start = {"player_id": self.player_id, "run_id": stored["run_id"]}
            self.assertEqual(disabled.post("/api/run-start", json=start, headers=self.headers).status_code, 409)
            self.assertEqual(disabled.post("/api/runs", json=stored, headers=self.headers).status_code, 409)
            pending = dict(self.payload(), collection_mode="offline_unverified")
            self.assertEqual(disabled.post("/api/runs", json=pending, headers=self.headers).status_code, 503)
            fresh = self.payload()
            self.assertEqual(disabled.post("/api/run-start", json={"player_id": self.player_id,
                "run_id": fresh["run_id"]}, headers=self.headers).status_code, 201)
            self.assertEqual(disabled.post("/api/runs", json=fresh, headers=self.headers).status_code, 201)
        self.assertEqual(self.rows("SELECT * FROM offline_analysis_runs WHERE run_id=%s", (stored["run_id"],))[0], before)
        self.assertEqual(self.rows("SELECT * FROM run_ingest_registry WHERE run_id=%s", (pending["run_id"],)), [])

    def test_low_disk_pauses_only_new_analysis_but_acknowledges_exact_saved_retries(self):
        saved = self.payload()
        accepted = self.offline(saved)
        self.assertEqual(accepted.status_code, 201)
        pending = dict(self.payload(), collection_mode="offline_unverified")
        with TestClient(create_app(self.database_url, public_mode=True, allowed_origins=[ORIGIN],
                                   offline_disk_free=lambda: 999_999_999)) as low_disk:
            response = low_disk.post("/api/runs", json=pending, headers=self.headers)
            self.assertEqual(response.status_code, 503)
            retry = low_disk.post("/api/runs", json=dict(saved, collection_mode="offline_unverified"), headers=self.headers)
            self.assertEqual(retry.status_code, 200)
            self.assertEqual(retry.json(), accepted.json())
            changed = dict(saved, collection_mode="offline_unverified", score=10)
            self.assertEqual(low_disk.post("/api/runs", json=changed, headers=self.headers).status_code, 409)
            online = self.payload()
            self.assertEqual(low_disk.post("/api/run-start", json={"player_id": self.player_id,
                "run_id": online["run_id"]}, headers=self.headers).status_code, 201)
            self.assertEqual(low_disk.post("/api/runs", json=online, headers=self.headers).status_code, 201)
        self.assertEqual(self.rows("SELECT * FROM run_ingest_registry WHERE run_id=%s", (pending["run_id"],)), [])
        self.assertEqual(self.rows("SELECT * FROM offline_analysis_runs WHERE run_id=%s", (pending["run_id"],)), [])
        self.assertEqual(self.post(pending).status_code, 201, "Pending original saves when admission recovers")

    def test_offline_and_online_share_the_same_request_and_body_limits(self):
        body = dict(self.payload(), collection_mode="offline_unverified")
        response = self.client.post("/api/runs", content=json.dumps(dict(body, padding="x" * 4096)),
                                    headers={**self.headers, "Content-Type": "application/json"})
        self.assertEqual(response.status_code, 413)
        self.assertEqual(self.offline(self.payload()).status_code, 201)
        # Registration already consumed one write in a different bucket, while
        # the oversized POST above and accepted offline POST share writes.
        for _ in range(58):
            response = self.post(self.payload(score=-1))
            self.assertEqual(response.status_code, 422)
        response = self.offline(self.payload())
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers["retry-after"], "60")


if __name__ == "__main__":
    unittest.main()
