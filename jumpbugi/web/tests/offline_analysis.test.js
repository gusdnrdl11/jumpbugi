import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { LocalServerSync, CLOUD_API_BASE, CLOUD_PENDING_KEY, MAX_PENDING_RUNS,
  OFFLINE_ANALYSIS_MODE, RETRY_BASE_MS } from '../src/api.js';

const player = { player_id: '20000000-0000-4000-8000-000000000001', nickname: '분석부기' };
const captureKey = CLOUD_PENDING_KEY + '.capture';
const statusKey = CLOUD_PENDING_KEY + '.status';
const payload = (id, score = 1) => ({ ...player, run_id: id, score, survival_time: score,
  game_version: '0.1.0', played_at: '2026-12-03T00:00:00.000Z',
  death_obstacle: 'sj.png', max_speed: 1, device_type: 'desktop' });
const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status,
  json: async () => structuredClone(body) });

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
}

function fixture(t, { storage = new MemoryStorage(), online = false, server, ...options } = {}) {
  const api = server ?? {
    calls: [], rows: new Map(), analysis: new Map(), starts: new Set(), supported: true,
    async fetch(url, options) {
      const path = new URL(url).pathname;
      const body = options.body === undefined ? undefined : JSON.parse(options.body);
      this.calls.push({ path, body });
      if (path === '/api/health') return response({ api_version: this.supported ? '0.2.0' : '0.1.0',
        capabilities: this.supported ? ['offline_analysis_v1'] : [] });
      if (path === '/api/players') return response(body, 201);
      if (path === '/api/run-start') {
        this.starts.add(body.run_id);
        return response({ run_id: body.run_id }, 201);
      }
      if (path === '/api/runs') {
        if (body.collection_mode === OFFLINE_ANALYSIS_MODE) {
          const { collection_mode, ...run } = body;
          assert.equal(this.starts.has(run.run_id), false);
          const previous = this.analysis.get(run.run_id);
          if (previous) assert.deepEqual(previous, run);
          this.analysis.set(run.run_id, run);
          return response({ ...body, verification_status: 'unverified_offline',
            ranking_eligible: false, prize_eligible: false }, previous ? 200 : 201);
        }
        if (!this.starts.has(body.run_id)) return response({ detail: 'A valid server run start is required.' }, 422);
        this.rows.set(body.run_id, body);
        return response(body, 201);
      }
      assert.equal(path, '/api/leaderboard');
      return response({ items: [...this.rows.values()] });
    },
  };
  const timers = new Map();
  let nextTimer = 0;
  const sync = new LocalServerSync({ enabled: true, cloud: true, apiBase: CLOUD_API_BASE,
    storage, identity: { ...player }, crypto: webcrypto, online,
    fetch: (url, init) => api.fetch(url, init), logger: { debug() {}, warn() {} },
    schedule: (callback, delay) => { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    cancel: id => timers.delete(id), ...options });
  t.after(() => sync.dispose());
  return { sync, api, storage, timers };
}

test('explicit offline mode is captured before gameplay and every non-best result uploads without changing originals', async t => {
  const { sync, api, storage } = fixture(t);
  const originals = [];
  for (const score of [35, 1, 10]) {
    const id = sync.beginRun();
    assert.deepEqual(JSON.parse(storage.getItem(captureKey))[id], {
      player_id: player.player_id, collection_mode: OFFLINE_ANALYSIS_MODE,
    }, 'The mode exists durably before the result is created');
    const run = payload(id, score);
    originals.push(run);
    await sync.submit(run);
  }
  assert.equal(api.calls.length, 0);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), originals);
  await sync.setOnline(true);
  assert.deepEqual([...api.analysis.values()], originals);
  assert.equal(api.rows.size, 0);
  assert.equal(api.starts.size, 0);
  assert.equal(api.calls.filter(call => call.path === '/api/health').length, 1);
  assert.deepEqual(sync.snapshot.leaderboard, []);
  assert.equal(sync.snapshot.state, 'saved');
  assert.equal(sync.snapshot.saveIssue, null);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), []);
  assert.deepEqual(JSON.parse(storage.getItem(captureKey)), {});
});

test('offline capture and original UUID survive reload and response loss retries the same classified record', async t => {
  const first = fixture(t);
  const run = payload(first.sync.beginRun());
  await first.sync.submit(run);
  first.sync.dispose();
  const realFetch = first.api.fetch.bind(first.api);
  let lost = false;
  first.api.fetch = async (url, options) => {
    const saved = await realFetch(url, options);
    if (!lost && new URL(url).pathname === '/api/runs') {
      lost = true;
      throw new TypeError('Response lost after insert');
    }
    return saved;
  };
  const restored = fixture(t, { server: first.api, storage: first.storage, online: true });
  await restored.sync.retry();
  assert.equal(restored.sync.snapshot.pendingCount, 1);
  assert.equal(first.api.analysis.size, 1);
  assert.ok(JSON.parse(first.storage.getItem(captureKey))[run.run_id]);
  await restored.sync.retry();
  const posts = first.api.calls.filter(call => call.path === '/api/runs');
  assert.equal(posts.length, 2);
  assert.deepEqual(posts[0].body, { ...run, collection_mode: OFFLINE_ANALYSIS_MODE });
  assert.deepEqual(posts[1].body, posts[0].body);
  assert.equal(restored.sync.snapshot.pendingCount, 0);
  assert.equal(first.api.analysis.size, 1);
});

test('older healthy API defers offline records without POST or terminal rejection and automatic retry discovers support', async t => {
  const { sync, api, storage, timers } = fixture(t);
  const run = payload(sync.beginRun());
  await sync.submit(run);
  api.supported = false;
  await sync.setOnline(true);
  assert.equal(api.calls.some(call => call.path === '/api/runs'), false);
  assert.equal(sync.snapshot.rejectedCount, 0);
  assert.equal(sync.snapshot.retryableCount, 1);
  assert.equal(sync.snapshot.retryScheduled, true);
  assert.equal([...timers.values()][0].delay, RETRY_BASE_MS);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [run]);
  api.supported = true;
  const timer = [...timers.values()][0];
  timers.clear();
  timer.callback();
  await sync.inFlight;
  assert.equal(sync.snapshot.pendingCount, 0);
  assert.deepEqual(api.analysis.get(run.run_id), run);
});

test('unsupported analysis does not block a valid online record and a failed online start never falls back', async t => {
  const { sync, api } = fixture(t);
  const offline = payload(sync.beginRun());
  await sync.submit(offline);
  api.supported = false;
  await sync.setOnline(true);
  const online = payload(sync.beginRun());
  await sync.submit(online);
  assert.deepEqual(api.rows.get(online.run_id), online);
  assert.equal(sync.snapshot.pendingCount, 1);
  const realFetch = api.fetch.bind(api);
  api.fetch = async (url, options) => new URL(url).pathname === '/api/run-start'
    ? response({ detail: 'Rejected start' }, 422) : realFetch(url, options);
  const rejected = payload(sync.beginRun());
  await sync.submit(rejected);
  assert.equal(api.analysis.has(rejected.run_id), false);
  assert.ok(api.calls.some(call => call.path === '/api/runs' && call.body.run_id === rejected.run_id
    && !Object.hasOwn(call.body, 'collection_mode')));
  assert.equal(sync.held.get(rejected.run_id).reason, 'missing_start');
});

test('legacy held missing-start records are never reclassified even alongside new offline results', async t => {
  const storage = new MemoryStorage();
  const legacy = payload(webcrypto.randomUUID());
  storage.setItem(CLOUD_PENDING_KEY, JSON.stringify([legacy]));
  storage.setItem(statusKey, JSON.stringify({ [legacy.run_id]: { state: 'rejected', reason: 'missing_start', status: 422 } }));
  const originalStatus = JSON.parse(storage.getItem(statusKey))[legacy.run_id];
  const { sync, api } = fixture(t, { storage });
  const fresh = payload(sync.beginRun());
  await sync.submit(fresh);
  await sync.setOnline(true);
  await sync.retry({ manual: true });
  assert.equal(api.calls.some(call => call.path === '/api/runs' && call.body.run_id === legacy.run_id), false);
  assert.deepEqual(api.analysis.get(fresh.run_id), fresh);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [legacy]);
  assert.deepEqual(JSON.parse(storage.getItem(statusKey))[legacy.run_id], originalStatus);
});

test('invalid capture metadata cannot rewrite a legacy permanent rejection status', async t => {
  const storage = new MemoryStorage();
  const run = payload(webcrypto.randomUUID());
  const original = { state: 'rejected', reason: 'missing_start', status: 422 };
  storage.setItem(CLOUD_PENDING_KEY, JSON.stringify([run]));
  storage.setItem(statusKey, JSON.stringify({ [run.run_id]: original }));
  storage.setItem(captureKey, JSON.stringify({ [run.run_id]: { collection_mode: 'unknown' } }));
  const { sync, api } = fixture(t, { storage, online: true });
  await sync.retry({ manual: true });
  assert.deepEqual(JSON.parse(storage.getItem(statusKey))[run.run_id], original);
  assert.equal(api.calls.some(call => call.path === '/api/runs'), false);
});

test('unknown capture metadata remains intact and cannot be submitted as online or offline', async t => {
  const storage = new MemoryStorage();
  const run = payload(webcrypto.randomUUID());
  const unknown = { player_id: player.player_id, collection_mode: 'unknown_future_mode', marker: 'preserve' };
  storage.setItem(CLOUD_PENDING_KEY, JSON.stringify([run]));
  storage.setItem(captureKey, JSON.stringify({ [run.run_id]: unknown }));
  const { sync, api } = fixture(t, { storage, online: true });
  await sync.retry();
  await sync.retry({ manual: true });
  assert.equal(api.calls.some(call => call.path === '/api/runs'), false);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [run]);
  assert.deepEqual(JSON.parse(storage.getItem(captureKey))[run.run_id], unknown);
  assert.equal(sync.held.get(run.run_id).reason, 'capture_unavailable');
});

test('capture-only storage failure preserves a durable terminal hold across reload rather than defaulting to online', async t => {
  const storage = new MemoryStorage();
  const write = storage.setItem.bind(storage);
  storage.setItem = (key, value) => {
    if (key === captureKey || key.startsWith(captureKey + '.run.')) throw new Error('Metadata quota denied');
    write(key, value);
  };
  const first = fixture(t, { storage });
  const run = payload(first.sync.beginRun());
  await first.sync.submit(run);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [run]);
  assert.equal(JSON.parse(storage.getItem(statusKey))[run.run_id].reason, 'capture_unavailable');
  first.sync.dispose();
  storage.setItem = write;
  const restored = fixture(t, { server: first.api, storage, online: true });
  await restored.sync.retry({ manual: true });
  assert.equal(first.api.calls.some(call => call.path === '/api/runs'), false);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [run]);
});

test('loss of a new offline or online mode after reload holds the original instead of treating it as legacy', async t => {
  for (const online of [false, true]) {
    const first = fixture(t, { online });
    const run = payload(first.sync.beginRun());
    await first.sync.runStarts.get(run.run_id);
    await first.sync.setOnline(false);
    await first.sync.submit(run);
    first.sync.dispose();
    // Remove both the canonical mode and the shared mirror. The independent
    // per-run origin survives and proves this UUID is not an unmarked legacy.
    first.storage.setItem(first.sync.captureEntryKey(run.run_id), 'null');
    first.storage.setItem(captureKey, '{}');
    const restored = fixture(t, { server: first.api, storage: first.storage, online: true });
    await restored.sync.retry({ manual: true });
    assert.equal(first.api.calls.some(call => call.path === '/api/runs'), false);
    assert.deepEqual(JSON.parse(first.storage.getItem(CLOUD_PENDING_KEY)), [run]);
    assert.equal(restored.sync.held.get(run.run_id).reason, 'capture_unavailable');
  }
});

test('interleaved tabs cannot lose per-run modes even when shared mirrors lose both updates', async t => {
  const storage = new MemoryStorage();
  const a = fixture(t, { storage });
  const b = fixture(t, { storage, server: a.api });
  const write = storage.setItem.bind(storage);
  let interleave = true, bId;
  storage.setItem = (key, value) => {
    if (key === captureKey && interleave) {
      interleave = false;
      bId = b.sync.beginRun();
    }
    write(key, value);
  };
  const aId = a.sync.beginRun();
  assert.ok(bId);
  assert.notEqual(aId, bId);
  const runs = [payload(aId), payload(bId)];
  await a.sync.submit(runs[0]);
  await b.sync.submit(runs[1]);
  a.sync.dispose(); b.sync.dispose();
  // Worst-case shared-object lost updates cannot destroy UUID-specific keys.
  write(captureKey, '{}');
  write(statusKey, '{}');
  const restored = fixture(t, { storage, server: a.api, online: true });
  await restored.sync.retry();
  assert.deepEqual(new Set([...a.api.analysis.keys()]), new Set([aId, bId]));
  assert.equal(a.api.rows.size, 0);
  assert.equal(restored.sync.snapshot.pendingCount, 0);
  assert.ok(a.api.calls.filter(call => call.path === '/api/runs')
    .every(call => call.body.collection_mode === OFFLINE_ANALYSIS_MODE));
});

test('two stale tabs preserve mode, use idempotent analysis retries and preserve another users capture metadata', async t => {
  const storage = new MemoryStorage();
  const foreignId = webcrypto.randomUUID();
  const foreign = { player_id: webcrypto.randomUUID(), collection_mode: OFFLINE_ANALYSIS_MODE };
  storage.setItem(captureKey, JSON.stringify({ [foreignId]: foreign }));
  const original = fixture(t, { storage });
  const run = payload(original.sync.beginRun());
  await original.sync.submit(run);
  const second = fixture(t, { storage, server: original.api, online: true });
  await original.sync.setOnline(true);
  assert.deepEqual(JSON.parse(storage.getItem(captureKey)), { [foreignId]: foreign });
  await second.sync.retry();
  const posts = original.api.calls.filter(call => call.path === '/api/runs');
  assert.equal(posts.length, 2);
  assert.ok(posts.every(call => call.body.collection_mode === OFFLINE_ANALYSIS_MODE));
  assert.equal(original.api.analysis.size, 1);
  assert.deepEqual(JSON.parse(storage.getItem(captureKey)), { [foreignId]: foreign });
});

test('classification or original-field mismatches in ACK cannot remove the offline original', async t => {
  for (const change of [{ verification_status: 'verified_online' }, { ranking_eligible: true },
    { prize_eligible: true }, { collection_mode: 'online' }, { score: 999 }]) {
    const { sync, api, storage } = fixture(t);
    const realFetch = api.fetch.bind(api);
    api.fetch = async (url, options) => {
      const saved = await realFetch(url, options);
      return new URL(url).pathname === '/api/runs' ? response({ ...await saved.json(), ...change }) : saved;
    };
    const run = payload(sync.beginRun());
    await sync.submit(run);
    await sync.setOnline(true);
    assert.equal(sync.snapshot.state, 'error');
    assert.equal(sync.snapshot.lastSavedRunId, null);
    assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [run]);
    assert.ok(JSON.parse(storage.getItem(captureKey))[run.run_id]);
  }
});

test('analysis transport failures retain original backoff and stop the batch before more writes', async t => {
  const { sync, api, timers } = fixture(t);
  const runs = [];
  for (let i = 0; i < 2; i++) { const run = payload(sync.beginRun()); runs.push(run); await sync.submit(run); }
  const realFetch = api.fetch.bind(api);
  api.fetch = async (url, options) => new URL(url).pathname === '/api/health'
    ? response({ detail: 'Busy' }, 503) : realFetch(url, options);
  await sync.setOnline(true);
  assert.equal(api.calls.some(call => call.path === '/api/runs'), false);
  assert.equal(api.calls.some(call => call.path === '/api/leaderboard'), false);
  assert.equal(sync.snapshot.pendingCount, 2);
  assert.equal(sync.snapshot.retryScheduled, true);
  assert.equal([...timers.values()][0].delay, RETRY_BASE_MS);
});

test('the existing active queue limit applies to offline analysis without evicting older records', async t => {
  const { sync, storage, api } = fixture(t);
  const runs = [];
  for (let i = 0; i < MAX_PENDING_RUNS + 1; i++) {
    const run = payload(sync.beginRun());
    runs.push(run);
    await sync.submit(run);
  }
  assert.equal(sync.snapshot.pendingCount, MAX_PENDING_RUNS);
  assert.equal(sync.snapshot.localOnlyCount, 1);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), runs.slice(0, MAX_PENDING_RUNS));
  assert.equal(Object.hasOwn(JSON.parse(storage.getItem(captureKey)), runs.at(-1).run_id), false);
  assert.equal(api.calls.length, 0);
});
