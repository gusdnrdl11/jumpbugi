import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { LocalServerSync, CLOUD_PENDING_KEY, PENDING_KEY, CLOUD_API_BASE } from '../src/api.js';

class MemoryStorage {
  constructor() { this.data = new Map(); }
  getItem(key) { return this.data.get(key) ?? null; }
  setItem(key, value) { this.data.set(key, String(value)); }
}
const identity = { player_id: '30000000-0000-4000-8000-000000000001', nickname: '패링부기' };
const response = (body, status = 200) => ({ ok: status < 400, status,
  json: async () => structuredClone(body) });
const supportedHealth = () => ({ api_version: '0.2.0',
  supported_game_versions: ['0.1.0', '0.2.0'],
  capabilities: ['offline_analysis_v1', 'parry_scoring_v1'] });
const payload = (run_id = webcrypto.randomUUID(), game_version = '0.2.0') => ({ ...identity,
  run_id, game_version, score: 21, survival_time: 1,
  played_at: '2026-12-28T00:00:00.000Z', death_obstacle: 'sj.png', max_speed: 1, device_type: 'desktop' });

function backend() {
  const api = { health: supportedHealth(), healthStatus: 200, failHealth: 0,
    calls: [], starts: new Set(), rows: new Map(), analysis: new Map() };
  api.fetch = async (url, options) => {
    const path = new URL(url, CLOUD_API_BASE).pathname;
    const body = options.body === undefined ? undefined : JSON.parse(options.body);
    api.calls.push({ path, body });
    if (path === '/api/health') {
      if (api.failHealth-- > 0) throw new TypeError('Probe interrupted');
      return response(api.health, api.healthStatus);
    }
    if (path === '/api/players') return response(body, 201);
    if (path === '/api/run-start') {
      api.starts.add(body.run_id);
      return response({ run_id: body.run_id }, 201);
    }
    if (path === '/api/runs') {
      if (body.collection_mode === 'offline_unverified') {
        const { collection_mode, ...original } = body;
        api.analysis.set(original.run_id, original);
        return response({ ...body, verification_status: 'unverified_offline',
          ranking_eligible: false, prize_eligible: false }, 201);
      }
      api.rows.set(body.run_id, body);
      return response(body, 201);
    }
    assert.equal(path, '/api/leaderboard');
    return response({ items: [] });
  };
  return api;
}

function client(t, api, { cloud = true, storage = new MemoryStorage(), ...options } = {}) {
  const sync = new LocalServerSync({ enabled: true, cloud, apiBase: cloud ? CLOUD_API_BASE : '',
    identity: { ...identity }, storage, crypto: webcrypto, fetch: api.fetch,
    logger: { debug() {}, warn() {} }, schedule: () => ({ unref() {} }), cancel() {}, ...options });
  t.after(() => sync.dispose());
  return { sync, storage };
}

async function round(sync, version = '0.2.0') {
  const id = sync.beginRun({ gameVersion: version });
  await sync.runStarts.get(id);
  return payload(id, version);
}

test('a supported parry round confirms capability before start and submits its original 20-point reward', async t => {
  const api = backend();
  const { sync, storage } = client(t, api);
  const run = await round(sync);
  await sync.submit(run);
  assert.deepEqual(api.rows.get(run.run_id), run);
  assert.equal(api.calls[0].path, '/api/health');
  assert.ok(api.calls.findIndex(c => c.path === '/api/run-start') > 0);
  assert.equal(sync.snapshot.pendingCount, 0);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), []);
});

test('explicit old-server starts remain online originals after reload without fabricated starts or offline fallback', async t => {
  const api = backend();
  api.health = { api_version: '0.2.0', capabilities: ['offline_analysis_v1'] };
  const { sync, storage } = client(t, api);
  const run = await round(sync);
  await sync.submit(run);
  assert.equal(api.starts.size, 0);
  assert.equal(api.rows.size, 0);
  assert.equal(api.analysis.size, 0);
  assert.equal(sync.snapshot.rejectedCount, 0);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [run]);
  const capture = JSON.parse(storage.getItem(CLOUD_PENDING_KEY + '.capture.run.' + run.run_id));
  assert.equal(capture.collection_mode, 'online');
  assert.equal(capture.parry_start_supported, false);
  sync.dispose();
  api.health = supportedHealth();
  const restored = client(t, api, { storage }).sync;
  await restored.retry();
  assert.equal(api.starts.size, 0);
  assert.equal(api.rows.size, 0);
  assert.equal(api.analysis.size, 0);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [run]);
  const fresh = await round(restored);
  await restored.submit(fresh);
  assert.deepEqual(api.rows.get(fresh.run_id), fresh);
  assert.equal(restored.snapshot.pendingCount, 1);
});

test('an interrupted health probe preserves the existing possibly-reached server start policy', async t => {
  const api = backend();
  api.failHealth = 1;
  const { sync } = client(t, api);
  const run = await round(sync);
  assert.equal(api.starts.has(run.run_id), true);
  await sync.submit(run);
  assert.deepEqual(api.rows.get(run.run_id), run);
});

test('an explicitly offline parry original waits for support and later uses only the unverified analysis route', async t => {
  const api = backend();
  api.health = { api_version: '0.2.0', capabilities: ['offline_analysis_v1'] };
  const { sync, storage } = client(t, api, { online: false });
  const run = await round(sync);
  await sync.submit(run);
  assert.equal(api.calls.length, 0);
  await sync.setOnline(true);
  assert.equal(api.calls.some(c => c.path === '/api/runs'), false);
  assert.equal(sync.snapshot.rejectedCount, 0);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [run]);
  api.health = supportedHealth();
  await sync.retry();
  assert.deepEqual(api.analysis.get(run.run_id), run);
  assert.equal(api.rows.size, 0);
  assert.equal(api.starts.size, 0);
  assert.equal(sync.snapshot.pendingCount, 0);
});

test('a rollback after a confirmed start defers a parry result and preserves its real start for recovery', async t => {
  const api = backend();
  const { sync, storage } = client(t, api);
  const run = await round(sync);
  api.health = { api_version: '0.2.0', capabilities: ['offline_analysis_v1'] };
  await sync.submit(run);
  assert.equal(api.starts.has(run.run_id), true);
  assert.equal(api.rows.has(run.run_id), false);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [run]);
  api.health = supportedHealth();
  await sync.retry();
  assert.deepEqual(api.rows.get(run.run_id), run);
  assert.equal(api.calls.filter(c => c.path === '/api/run-start').length, 1);
});

test('local API mode applies the new capability gate while keeping its payload and pending ownership unchanged', async t => {
  const api = backend();
  api.health = { api_version: '0.2.0', capabilities: [] };
  const { sync, storage } = client(t, api, { cloud: false });
  const run = payload();
  await sync.submit(run);
  assert.equal(api.rows.size, 0);
  assert.deepEqual(JSON.parse(storage.getItem(PENDING_KEY)), [run]);
  api.health = supportedHealth();
  await sync.retry();
  assert.deepEqual(api.rows.get(run.run_id), run);
  assert.equal(api.starts.size, 0);
});

test('a parry capability without the exact supported game version, or vice versa, cannot send a new round', async t => {
  for (const health of [
    { api_version: '0.2.0', capabilities: ['parry_scoring_v1'] },
    { api_version: '0.2.0', supported_game_versions: ['0.1.0', '0.2.0'], capabilities: [] },
    { api_version: '0.1.0', supported_game_versions: ['0.2.0'], capabilities: ['parry_scoring_v1'] },
  ]) {
    const api = backend();
    api.health = health;
    const { sync } = client(t, api);
    const run = await round(sync);
    await sync.submit(run);
    assert.equal(api.starts.size, 0);
    assert.equal(api.rows.size, 0);
    assert.equal(sync.snapshot.pendingCount, 1);
    assert.equal(sync.snapshot.rejectedCount, 0);
  }
});

test('a deferred parry round does not block a legacy round or add a capability probe to the legacy start', async t => {
  const api = backend();
  api.health = { api_version: '0.2.0', capabilities: ['offline_analysis_v1'] };
  const { sync } = client(t, api);
  const pending = await round(sync);
  await sync.submit(pending);
  const before = api.calls.filter(c => c.path === '/api/health').length;
  const legacy = await round(sync, '0.1.0');
  assert.equal(api.calls.filter(c => c.path === '/api/health').length, before);
  await sync.submit(legacy);
  assert.deepEqual(api.rows.get(legacy.run_id), legacy);
  assert.equal(api.rows.has(pending.run_id), false);
  assert.equal(sync.snapshot.pendingCount, 1);
});
