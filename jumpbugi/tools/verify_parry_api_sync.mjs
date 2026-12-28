// Real LocalServerSync -> loopback FastAPI -> disposable PostgreSQL checks.
// Launched by verify_parry_api_compat.py. Never contact the official API.
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { LocalServerSync, CLOUD_PENDING_KEY, CLOUD_API_BASE } from '../web/src/api.js';

const base = new URL(process.argv[2]);
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname));
assert.equal(base.protocol, 'http:');
class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}
const checks = [];
async function check(name, action) { await action(); checks.push({ name, passed: true }); }
function fixture({ online = true } = {}) {
  const storage = new MemoryStorage();
  const identity = { player_id: webcrypto.randomUUID(), nickname: 'Sync QA' };
  const state = { calls: [], rows: [], auth: null, oldHealth: false, loseNextAck: false };
  const fetchLocal = async (url, options = {}) => {
    const original = new URL(url, CLOUD_API_BASE);
    assert.equal(original.origin, CLOUD_API_BASE, 'all app API calls must be redirected locally');
    const address = new URL(original.pathname + original.search, base);
    assert.equal(address.origin, base.origin);
    const headers = new Headers(options.headers);
    headers.set('Origin', 'https://gusdnrdl11.github.io');
    if (headers.has('Authorization')) state.auth = headers.get('Authorization');
    state.calls.push({ path: original.pathname, method: options.method ?? 'GET' });
    const response = await fetch(address, { ...options, headers });
    if (original.pathname === '/api/health' && state.oldHealth)
      return new Response(JSON.stringify({ status: 'ok', api_version: '0.2.0', capabilities: ['offline_analysis_v1'] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (original.pathname === '/api/runs' && options.method === 'POST') {
      const body = await response.clone().json();
      state.rows.push({ status: response.status, body });
      if (state.loseNextAck && response.ok) { state.loseNextAck = false; throw new TypeError('Synthetic lost ACK'); }
    }
    return response;
  };
  const create = (isOnline = true) => new LocalServerSync({
    enabled: true, cloud: true, apiBase: CLOUD_API_BASE, identity, storage, crypto: webcrypto,
    fetch: fetchLocal, online: isOnline, logger: { debug() {}, warn() {} },
    schedule: () => ({ unref() {} }), cancel() {},
  });
  const round = async (sync, version = '0.2.0') => {
    const id = sync.beginRun({ gameVersion: version });
    await sync.runStarts.get(id);
    return { ...identity, run_id: id, game_version: version,
      score: version === '0.2.0' ? 21 : 11, survival_time: 1,
      played_at: new Date().toISOString(), death_obstacle: 'sj.png', max_speed: 1, device_type: 'desktop' };
  };
  const history = async () => {
    const response = await fetch(new URL('/api/runs?player_id=' + identity.player_id, base),
      { headers: { Authorization: state.auth, Origin: 'https://gusdnrdl11.github.io' } });
    assert.equal(response.status, 200);
    return (await response.json()).items;
  };
  return { storage, identity, state, create, round, history, sync: create(online) };
}
const queued = f => JSON.parse(f.storage.getItem(CLOUD_PENDING_KEY) || '[]');
const startCount = f => f.state.calls.filter(c => c.path === '/api/run-start').length;

await check('both-version-online-storage-and-ranking', async () => {
  const f = fixture();
  try {
    for (const version of ['0.1.0', '0.2.0']) await f.sync.submit(await f.round(f.sync, version));
    assert.deepEqual(new Set((await f.history()).map(r => r.game_version)), new Set(['0.1.0', '0.2.0']));
    assert.equal(queued(f).length, 0);
    const board = await (await fetch(new URL('/api/leaderboard?limit=100', base))).json();
    const best = board.items.find(r => r.player_id === f.identity.player_id);
    assert.equal(best.score, 21);
    assert.equal(best.game_version, '0.2.0');
  } finally { f.sync.dispose(); }
});

await check('lost-ack-reload-and-idempotent-retransmission', async () => {
  const f = fixture(); let restored;
  try {
    const run = await f.round(f.sync);
    f.state.loseNextAck = true;
    await f.sync.submit(run);
    assert.deepEqual(queued(f), [run]);
    assert.equal((await f.history()).length, 1);
    const received = f.state.rows.at(-1).body.received_at;
    f.sync.dispose(); restored = f.create();
    await restored.retry();
    assert.equal(queued(f).length, 0);
    assert.equal((await f.history()).length, 1);
    assert.equal(f.state.rows.at(-1).status, 200);
    assert.equal(f.state.rows.at(-1).body.received_at, received);
    assert.equal(startCount(f), 1);
  } finally { f.sync.dispose(); restored?.dispose(); }
});

for (const version of ['0.1.0', '0.2.0']) {
  await check('offline-reload-reconnect-rank-exclusion-' + version, async () => {
    const f = fixture({ online: false }); let restored;
    try {
      const run = await f.round(f.sync, version);
      await f.sync.submit(run);
      assert.deepEqual(queued(f), [run]);
      assert.equal(f.state.calls.length, 0);
      f.sync.dispose(); restored = f.create(false);
      await restored.setOnline(true);
      assert.equal(queued(f).length, 0);
      const saved = f.state.rows.at(-1);
      assert.equal(saved.status, 201);
      assert.equal(saved.body.game_version, version);
      assert.equal(saved.body.run_id, run.run_id);
      assert.equal(saved.body.verification_status, 'unverified_offline');
      assert.equal(saved.body.ranking_eligible, false);
      assert.equal(saved.body.prize_eligible, false);
      assert.equal(startCount(f), 0);
      assert.equal((await f.history()).length, 0);
      const board = await (await fetch(new URL('/api/leaderboard?limit=100', base))).json();
      assert.equal(board.items.some(r => r.player_id === f.identity.player_id), false);
    } finally { f.sync.dispose(); restored?.dispose(); }
  });
}

await check('confirmed-start-capability-loss-and-recovery', async () => {
  const f = fixture();
  try {
    const run = await f.round(f.sync);
    assert.equal(startCount(f), 1);
    f.state.oldHealth = true;
    await f.sync.submit(run);
    assert.deepEqual(queued(f), [run]);
    assert.equal(f.state.rows.length, 0);
    f.state.oldHealth = false;
    await f.sync.retry();
    assert.equal(queued(f).length, 0);
    assert.equal((await f.history()).length, 1);
    assert.equal(startCount(f), 1);
  } finally { f.sync.dispose(); }
});

await check('unsupported-original-preserved-while-legacy-and-fresh-rounds-save', async () => {
  const f = fixture();
  try {
    f.state.oldHealth = true;
    const withheld = await f.round(f.sync);
    await f.sync.submit(withheld);
    assert.equal(startCount(f), 0);
    await f.sync.submit(await f.round(f.sync, '0.1.0'));
    assert.deepEqual(queued(f), [withheld]);
    f.state.oldHealth = false;
    await f.sync.retry();
    assert.deepEqual(queued(f), [withheld]);
    await f.sync.submit(await f.round(f.sync));
    assert.deepEqual(queued(f), [withheld]);
    assert.equal((await f.history()).length, 2);
    assert.equal(startCount(f), 2, 'never fabricate a start for the withheld original');
  } finally { f.sync.dispose(); }
});

console.log(JSON.stringify({ passed: true, checks, production_requests: 0,
  transport: 'real-loopback-http', storage: 'MemoryStorage', real_browser: false }));
