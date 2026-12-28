"""Legacy/parry contracts against a test PostgreSQL schema, never production."""
from datetime import datetime, timedelta, timezone
import os
import re
import unittest
from uuid import uuid4

from fastapi.testclient import TestClient
import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo
from psycopg.rows import dict_row

from server.main import create_app

ORIGIN = 'https://gusdnrdl11.github.io'
TOKEN = '34' * 32  # Synthetic fixture only.


@unittest.skipUnless(os.environ.get('TEST_DATABASE_URL'), 'TEST_DATABASE_URL is not set')
class ParryCompatibilityIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base_url = os.environ['TEST_DATABASE_URL']
        cls.schema_name = 'jumpbugi_parry_test_' + uuid4().hex
        with psycopg.connect(cls.base_url, autocommit=True) as connection:
            connection.execute(sql.SQL('CREATE SCHEMA {}').format(sql.Identifier(cls.schema_name)))
            cls.schema_oid = connection.execute('SELECT oid FROM pg_namespace WHERE nspname=%s',
                                                (cls.schema_name,)).fetchone()[0]
        cls.addClassCleanup(cls.drop_schema)
        cls.database_url = make_conninfo(cls.base_url, options=f'-c search_path={cls.schema_name}')

    @classmethod
    def drop_schema(cls):
        if not re.fullmatch(r'jumpbugi_parry_test_[0-9a-f]{32}', cls.schema_name):
            raise RuntimeError('Refusing unexpected schema cleanup')
        with psycopg.connect(cls.base_url, autocommit=True) as connection:
            if connection.execute('SELECT oid FROM pg_namespace WHERE nspname=%s',
                                  (cls.schema_name,)).fetchone() != (cls.schema_oid,):
                raise RuntimeError('Test schema identity changed')
            connection.execute(sql.SQL('DROP SCHEMA {} CASCADE').format(sql.Identifier(cls.schema_name)))

    def setUp(self):
        self.client = self.enterContext(TestClient(create_app(
            self.database_url, public_mode=True, allowed_origins=[ORIGIN])))
        self.player_id = str(uuid4())
        self.headers = {'Authorization': 'Bearer ' + TOKEN, 'Origin': ORIGIN}
        self.assertEqual(self.client.post('/api/players', json={
            'player_id': self.player_id, 'nickname': 'Compat QA'}, headers=self.headers).status_code, 201)

    def payload(self, version, **changes):
        return {'player_id': self.player_id, 'nickname': 'Compat QA', 'run_id': str(uuid4()),
                'score': 41 if version == '0.1.0' else 81, 'survival_time': 1,
                'game_version': version, 'played_at': datetime.now(timezone.utc).isoformat(),
                'death_obstacle': 'sj.png', 'max_speed': 1, 'device_type': 'desktop', **changes}

    def rows(self, query, values=()):
        with psycopg.connect(self.database_url, row_factory=dict_row) as connection:
            return connection.execute(query, values).fetchall()

    def start(self, body, client=None):
        return (client or self.client).post('/api/run-start', json={
            'player_id': body['player_id'], 'run_id': body['run_id']}, headers=self.headers)

    def post(self, body, client=None):
        return (client or self.client).post('/api/runs', json=body, headers=self.headers)

    def test_both_versions_save_online_survive_restart_and_share_official_ranking(self):
        health = self.client.get('/api/health').json()
        self.assertEqual(health['supported_game_versions'], ['0.1.0', '0.2.0'])
        self.assertIn('parry_scoring_v1', health['capabilities'])
        bodies = [self.payload(version) for version in ('0.1.0', '0.2.0')]
        for body in bodies:
            self.assertEqual(self.start(body).status_code, 201)
            self.assertEqual(self.post(body).status_code, 201)
            before = self.rows('SELECT * FROM runs WHERE run_id=%s', (body['run_id'],))
            self.assertEqual(self.post(body).status_code, 200)
            self.assertEqual(self.rows('SELECT * FROM runs WHERE run_id=%s', (body['run_id'],)), before)
        with TestClient(create_app(self.database_url, public_mode=True, allowed_origins=[ORIGIN])) as restarted:
            history = restarted.get('/api/runs', params={'player_id': self.player_id},
                                    headers=self.headers).json()['items']
            self.assertEqual({r['game_version'] for r in history}, {'0.1.0', '0.2.0'})
            best = next(row for row in restarted.get('/api/leaderboard?limit=100').json()['items']
                        if row['player_id'] == self.player_id)
            self.assertEqual((best['score'], best['game_version']), (81, '0.2.0'))
        policies = self.rows('SELECT validation_policy FROM run_ingest_registry WHERE player_id=%s',
                             (self.player_id,))
        self.assertEqual({r['validation_policy'] for r in policies},
                         {'public-aggregate-v1', 'public-aggregate-parry-v1'})

    def test_online_and_offline_keep_each_version_score_and_time_guards(self):
        for version, cap in (('0.1.0', 41), ('0.2.0', 81)):
            for offline in (False, True):
                for changes in ({'score': cap + 10}, {'score': cap + 1}, {'max_speed': 1.18},
                                {'game_version': 'future'},
                                {'played_at': (datetime.now(timezone.utc) - timedelta(days=8)).isoformat()}):
                    with self.subTest(version=version, offline=offline, changes=changes):
                        body = self.payload(version, **changes)
                        if offline:
                            body['collection_mode'] = 'offline_unverified'
                        else:
                            self.assertEqual(self.start(body).status_code, 201)
                        self.assertEqual(self.post(body).status_code, 422)
                        for table in ('runs', 'offline_analysis_runs'):
                            self.assertEqual(self.rows(f'SELECT run_id FROM {table} WHERE run_id=%s',
                                                       (body['run_id'],)), [])

    def test_both_versions_offline_retries_are_exact_and_never_enter_ranking(self):
        before = self.client.get('/api/leaderboard?limit=100').json()
        for version in ('0.1.0', '0.2.0'):
            body = self.payload(version, collection_mode='offline_unverified')
            first = self.post(body)
            self.assertEqual(first.status_code, 201)
            self.assertFalse(first.json()['ranking_eligible'])
            self.assertFalse(first.json()['prize_eligible'])
            self.assertEqual(first.json()['verification_status'], 'unverified_offline')
            retry = self.post(body)
            self.assertEqual(retry.status_code, 200)
            self.assertEqual(retry.json(), first.json())
            self.assertEqual(self.post(body | {'score': body['score'] - 10}).status_code, 409)
            self.assertEqual(self.start(body).status_code, 409)
            online = {key: value for key, value in body.items() if key != 'collection_mode'}
            self.assertEqual(self.post(online).status_code, 409)
        self.assertEqual(self.client.get('/api/leaderboard?limit=100').json(), before)
        self.assertEqual(self.rows('SELECT * FROM runs WHERE player_id=%s', (self.player_id,)), [])
        self.assertEqual(len(self.rows('SELECT * FROM offline_analysis_runs WHERE player_id=%s',
                                       (self.player_id,))), 2)

    def test_failed_online_versions_cannot_be_reclassified_as_offline(self):
        for version in ('0.1.0', '0.2.0'):
            body = self.payload(version, score=1)
            self.assertEqual(self.post(body).status_code, 422)
            repaired = body | {'score': 11, 'collection_mode': 'offline_unverified'}
            self.assertEqual(self.post(repaired).status_code, 409)
            marker = self.rows('SELECT collection_mode, verified_at FROM run_ingest_registry WHERE run_id=%s',
                               (body['run_id'],))[0]
            self.assertEqual(marker, {'collection_mode': 'online', 'verified_at': None})

    def test_parry_collection_pause_and_low_disk_keep_online_and_exact_ack(self):
        body = self.payload('0.2.0', collection_mode='offline_unverified')
        stored = self.post(body)
        self.assertEqual(stored.status_code, 201)
        with TestClient(create_app(self.database_url, public_mode=True, allowed_origins=[ORIGIN],
                                   offline_disk_free=lambda: 999_999_999)) as low:
            self.assertEqual(self.post(body, low).json(), stored.json())
            self.assertEqual(self.post(self.payload('0.2.0', collection_mode='offline_unverified'), low).status_code, 503)
            for version in ('0.1.0', '0.2.0'):
                online = self.payload(version)
                self.assertEqual(self.start(online, low).status_code, 201)
                self.assertEqual(self.post(online, low).status_code, 201)
        with TestClient(create_app(self.database_url, public_mode=True, allowed_origins=[ORIGIN],
                                   offline_analysis_enabled=False)) as paused:
            health = paused.get('/api/health').json()
            self.assertEqual(health['capabilities'], ['parry_scoring_v1'])
            self.assertEqual(health['supported_game_versions'], ['0.1.0', '0.2.0'])
            self.assertEqual(self.post(self.payload('0.2.0', collection_mode='offline_unverified'), paused).status_code, 503)
            for version in ('0.1.0', '0.2.0'):
                online = self.payload(version)
                self.assertEqual(self.start(online, paused).status_code, 201)
                self.assertEqual(self.post(online, paused).status_code, 201)

    def test_missing_start_elapsed_limit_and_ownership_apply_to_parry(self):
        body = self.payload('0.2.0')
        self.assertEqual(self.post(body).status_code, 422)
        self.assertEqual(self.start(body).status_code, 201)
        too_long = body | {'score': 60, 'survival_time': 60, 'max_speed': 1.07 ** 2}
        self.assertEqual(self.post(too_long).status_code, 422)
        wrong = self.client.post('/api/runs', json=body,
                                 headers={'Authorization': 'Bearer ' + '99' * 32, 'Origin': ORIGIN})
        self.assertEqual(wrong.status_code, 401)
        self.assertEqual(self.post(body).status_code, 201)

    def test_local_mode_retains_legacy_policy_and_validates_new_parry_contract(self):
        with TestClient(create_app(self.database_url, public_mode=False)) as local:
            legacy = self.payload('0.1.0', score=91, max_speed=1.18)
            self.assertEqual(self.post(legacy, local).status_code, 201)
            before = self.rows('SELECT * FROM runs WHERE run_id=%s', (legacy['run_id'],))
            self.assertEqual(self.post(self.payload('0.2.0', score=91), local).status_code, 422)
            self.assertEqual(self.post(self.payload('0.2.0'), local).status_code, 201)
            self.assertEqual(self.rows('SELECT * FROM runs WHERE run_id=%s', (legacy['run_id'],)), before)
