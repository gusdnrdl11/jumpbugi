import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { PlayerStore, GAME_VERSION } from '../src/storage.js';
import { BrowserServerSync, CLOUD_API_BASE, CLOUD_PENDING_KEY } from '../src/api.js';

class MemoryStorage {
  constructor() { this.data = new Map(); }
  getItem(key) { return this.data.get(key) ?? null; }
  setItem(key, value) { this.data.set(key, String(value)); }
}
const response = (value, status = 200) => ({ ok: status < 400, status,
  json: async () => structuredClone(value) });

function server() {
  const api = { players: new Map(), starts: new Map(), rows: new Map(), analysis: new Map(), calls: [], failResults: false };
  api.fetch = async (url, options) => {
    const path = new URL(url).pathname;
    const body = options.body ? JSON.parse(options.body) : undefined;
    const bearer = options.headers?.Authorization;
    api.calls.push({ path, body: structuredClone(body), bearer });
    if (path === '/api/health') return response({ api_version: '0.2.0',
      capabilities: ['offline_analysis_v1', 'parry_scoring_v1'], supported_game_versions: ['0.1.0', '0.2.0'] });
    if (path === '/api/players') {
      assert.equal(Object.hasOwn(body, 'browser_id'), false, 'Browser ID stays local');
      const old = api.players.get(body.player_id);
      if (old) assert.equal(bearer, old.bearer, 'Each UUID retains its own credential');
      api.players.set(body.player_id, { ...body, bearer });
      return response(body, 201);
    }
    if (body) assert.equal(bearer, api.players.get(body.player_id)?.bearer);
    if (path === '/api/run-start') {
      api.starts.set(body.run_id, body.player_id);
      return response({ run_id: body.run_id });
    }
    if (path === '/api/runs') {
      if (api.failResults) throw new TypeError('Network interrupted');
      if (body.collection_mode === 'offline_unverified') {
        assert.equal(api.starts.has(body.run_id), false);
        const { collection_mode, ...run } = body;
        if (api.analysis.has(run.run_id)) assert.deepEqual(api.analysis.get(run.run_id), run);
        api.analysis.set(run.run_id, run);
        return response({ ...body, verification_status: 'unverified_offline', ranking_eligible: false, prize_eligible: false }, 201);
      }
      if (api.starts.get(body.run_id) !== body.player_id) {
        return response({ detail: 'A valid server run start is required.' }, 422);
      }
      if (api.rows.has(body.run_id)) assert.deepEqual(api.rows.get(body.run_id), body);
      api.rows.set(body.run_id, structuredClone(body));
      return response(body, 201);
    }
    assert.equal(path, '/api/leaderboard');
    return response({ items: [...api.rows.values()].map(row => ({ ...row,
      nickname: api.players.get(row.player_id).nickname })) });
  };
  return api;
}

function sync(store, api, online = true) {
  return new BrowserServerSync({ enabled: true, cloud: true, apiBase: CLOUD_API_BASE,
    identity: store.identity, profiles: store.profiles, storage: store.storage,
    fetch: api.fetch, crypto: webcrypto, online,
    schedule: () => ({ unref() {} }), cancel() {}, logger: { debug() {}, warn() {} } });
}

async function run(store, client, score = 1) {
  const run_id = client.beginRun({ gameVersion: GAME_VERSION });
  await client.active.runStarts.get(run_id);
  return store.recordRun({ run_id, score, survival_time: score, death_obstacle: 'sj.png' });
}

test('offline nickname switch preserves A pending ownership and sends B only to unverified analysis after reload', async t => {
  const storage = new MemoryStorage();
  const store = new PlayerStore(storage);
  const api = server();
  const first = sync(store, api);
  t.after(() => first.dispose());
  await first.retry();
  const a = { ...store.identity };
  const browser = store.browserId;
  const previous = await run(store, first, 1993);
  await first.setOnline(false);
  await first.submit(previous);
  store.setNickname('점프왕');
  const b = { ...store.identity };
  await first.syncIdentity(store.identity);
  const next = await run(store, first, 3);
  await first.submit(next);
  assert.notEqual(a.player_id, b.player_id);
  assert.equal(store.best, 3);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [previous, next]);
  first.dispose();

  const reloaded = new PlayerStore(storage);
  const restored = sync(reloaded, api, false);
  t.after(() => restored.dispose());
  assert.equal(reloaded.browserId, browser);
  assert.deepEqual(reloaded.identity, b);
  assert.deepEqual(reloaded.profiles.find(row => row.player_id === a.player_id), a);
  await restored.setOnline(true);
  assert.deepEqual(api.rows.get(previous.run_id), previous);
  assert.equal(api.rows.has(next.run_id), false, 'No server start is fabricated for the offline round');
  assert.deepEqual(api.analysis.get(next.run_id), next);
  assert.equal(api.players.get(a.player_id).nickname, a.nickname);
  assert.equal(api.players.get(b.player_id).nickname, b.nickname);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), []);
  assert.equal(restored.snapshot.rejectedCount, 0);
  const registration = api.calls.findIndex(call => call.path === '/api/players' && call.body.player_id === b.player_id);
  const submission = api.calls.findIndex(call => call.path === '/api/runs' && call.body.run_id === next.run_id);
  assert.ok(registration >= 0 && submission > registration);
  const attempts = api.calls.filter(call => call.path === '/api/runs' && call.body.run_id === next.run_id).length;
  await restored.retry({ manual: true });
  assert.equal(api.calls.filter(call => call.path === '/api/runs' && call.body.run_id === next.run_id).length, attempts);
  assert.deepEqual(reloaded.results.find(row => row.run_id === previous.run_id), previous);
});

test('valid pending rounds of A and B drain independently with original credentials and payloads', async t => {
  const storage = new MemoryStorage();
  const store = new PlayerStore(storage);
  const api = server();
  const client = sync(store, api);
  t.after(() => client.dispose());
  await client.retry();
  const a = { ...store.identity };
  const previous = await run(store, client, 10);
  api.failResults = true;
  await client.submit(previous);
  store.setNickname('새로운부기');
  await client.syncIdentity(store.identity);
  assert.equal(store.best, 0);
  const b = { ...store.identity };
  const next = await run(store, client, 2);
  await client.submit(next);
  assert.equal(client.snapshot.pendingCount, 2);
  client.dispose();
  api.failResults = false;
  const restored = sync(new PlayerStore(storage), api);
  t.after(() => restored.dispose());
  await restored.retry();
  assert.deepEqual([...api.rows.values()], [previous, next]);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), []);
  assert.equal(api.players.get(a.player_id).nickname, a.nickname);
  assert.equal(api.players.get(b.player_id).nickname, b.nickname);
  assert.notEqual(api.players.get(a.player_id).bearer, api.players.get(b.player_id).bearer);
  assert.deepEqual(new Set(restored.snapshot.leaderboard.map(row => row.player_id)), new Set([a.player_id, b.player_id]));
  restored.clients.get(a.player_id).notify();
  assert.deepEqual(new Set(restored.snapshot.leaderboard.map(row => row.player_id)), new Set([a.player_id, b.player_id]),
    'An old client state notification cannot replace the latest board with its cached board');
});

test('same nicknames never merge users and an unknown queued UUID is never claimed', async t => {
  const storage = new MemoryStorage();
  const store = new PlayerStore(storage);
  const a = { ...store.identity };
  store.setNickname('중간부기');
  store.setNickname(a.nickname);
  const foreign = { player_id: webcrypto.randomUUID(), run_id: webcrypto.randomUUID(), nickname: a.nickname };
  storage.setItem(CLOUD_PENDING_KEY, JSON.stringify([foreign]));
  const api = server();
  const client = sync(store, api);
  t.after(() => client.dispose());
  await client.retry();
  assert.notEqual(store.identity.player_id, a.player_id);
  assert.equal(api.players.size, 1);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [foreign]);
  assert.equal(api.calls.some(call => call.body?.player_id === foreign.player_id), false);
});

test('switching while an A save is in flight cannot register B against A or change the captured result', async t => {
  const storage = new MemoryStorage();
  const store = new PlayerStore(storage);
  const api = server();
  const originalFetch = api.fetch;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  api.fetch = async (url, options) => {
    if (new URL(url).pathname === '/api/runs') await gate;
    return originalFetch(url, options);
  };
  const client = sync(store, api);
  t.after(() => client.dispose());
  await client.retry();
  const a = { ...store.identity };
  const captured = await run(store, client, 9);
  const saving = client.submit(captured);
  store.setNickname('다음부기');
  const changing = client.syncIdentity(store.identity);
  assert.equal(store.best, 0);
  release();
  await Promise.all([saving, changing]);
  assert.deepEqual(api.rows.get(captured.run_id), captured);
  assert.equal(api.players.get(a.player_id).nickname, a.nickname);
  assert.equal(api.players.get(store.identity.player_id).nickname, '다음부기');
  assert.equal(store.currentResults.length, 0);
});

test('a delayed old user board response cannot erase the new users already refreshed ranking', async t => {
  const store = new PlayerStore(new MemoryStorage());
  const api = server();
  const originalFetch = api.fetch;
  let delayBoard = false;
  let release, boardEntered;
  const gate = new Promise(resolve => { release = resolve; });
  const entered = new Promise(resolve => { boardEntered = resolve; });
  api.fetch = async (url, options) => {
    const answer = await originalFetch(url, options);
    if (delayBoard && new URL(url).pathname === '/api/leaderboard') {
      delayBoard = false;
      boardEntered();
      await gate;
    }
    return answer;
  };
  const client = sync(store, api);
  t.after(() => { release(); client.dispose(); });
  await client.retry();
  const original = await run(store, client, 10);
  delayBoard = true;
  const saving = client.submit(original);
  await entered;
  store.setNickname('새랭킹부기');
  await client.syncIdentity(store.identity);
  const next = await run(store, client, 2);
  await client.submit(next);
  assert.equal(client.snapshot.leaderboard.length, 2);
  release();
  await saving;
  assert.deepEqual(new Set(client.snapshot.leaderboard.map(row => row.run_id)), new Set([original.run_id, next.run_id]));
});
