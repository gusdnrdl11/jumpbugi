import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { LocalServerSync, CLOUD_API_BASE, CLOUD_PENDING_KEY, MAX_PENDING_RUNS,
  RETRY_BASE_MS, RETRY_MAX_MS } from '../src/api.js';

const uuid = value => `10000000-0000-4000-8000-${String(value).padStart(12, '0')}`;
const player = { player_id: uuid(1), nickname: '현재부기' };
const result = value => ({ ...player, run_id: uuid(value), nickname: '플레이당시부기',
  score: 35, survival_time: 15, game_version: '0.1.0',
  played_at: '2026-12-01T00:00:00.000Z', death_obstacle: 'sj.png',
  max_speed: 1, device_type: 'desktop' });
const statusKey = CLOUD_PENDING_KEY + '.status';

class MemoryStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
}

function response(body, status = 200, headers = {}) {
  const values = new Map(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), String(value)]));
  return { ok: status >= 200 && status < 300, status,
    headers: { get: name => values.get(name.toLowerCase()) ?? null },
    json: async () => structuredClone(body) };
}

function fakeClock() {
  let current = Date.parse('2026-12-01T00:01:00.000Z');
  let nextId = 0;
  const tasks = new Map();
  return {
    tasks, now: () => current,
    schedule: (callback, delay) => {
      const id = ++nextId;
      tasks.set(id, { callback, delay, at: current + delay });
      return id;
    },
    cancel: id => tasks.delete(id),
    advance: milliseconds => { current += milliseconds; },
    delay: () => { assert.equal(tasks.size, 1, 'Exactly one retry may be scheduled'); return [...tasks.values()][0].delay; },
    async next(sync) {
      assert.equal(tasks.size, 1, 'No parallel automatic retry loops');
      const [id, task] = [...tasks.entries()][0];
      tasks.delete(id);
      current = Math.max(current, task.at);
      task.callback();
      await sync.inFlight;
    },
  };
}

function fakeServer(handler) {
  const calls = [], rows = new Map(), starts = new Set();
  let nickname = player.nickname;
  const server = { calls, rows, starts,
    async fetch(url, options) {
      const parsed = new URL(url);
      assert.equal(parsed.origin, CLOUD_API_BASE, 'Only the configured mock API is used');
      const path = parsed.pathname + parsed.search;
      const body = options.body === undefined ? undefined : JSON.parse(options.body);
      calls.push({ path, method: options.method, body });
      const custom = await handler?.(path, body, server);
      if (custom !== undefined) return custom;
      if (path === '/api/players') { nickname = body.nickname; return response(body, 201); }
      if (path === '/api/run-start') {
        starts.add(body.run_id);
        return response({ run_id: body.run_id, started_at: '2026-12-01T00:00:00Z' }, 201);
      }
      if (path === '/api/runs') {
        const previous = rows.get(body.run_id);
        if (previous) {
          assert.deepEqual(body, previous, 'Retries must preserve the submitted payload');
          return response(previous, 200);
        }
        rows.set(body.run_id, structuredClone(body));
        return response(body, 201);
      }
      if (path === '/api/leaderboard?limit=5') {
        return response({ items: [...rows.values()].map(run => ({ ...run, nickname })) });
      }
      throw new Error('Unexpected mock route');
    },
  };
  return server;
}

function setup(t, { server = fakeServer(), storage = new MemoryStorage(), clock = fakeClock(),
  identity = { ...player }, online = true, logs = [] } = {}) {
  const logger = { debug: (...entry) => logs.push(entry), warn: (...entry) => logs.push(entry) };
  const sync = new LocalServerSync({ enabled: true, cloud: true, apiBase: CLOUD_API_BASE,
    identity, storage, online, fetch: server.fetch, crypto: webcrypto,
    now: clock.now, schedule: clock.schedule, cancel: clock.cancel, logger });
  t.after(() => sync.dispose());
  return { sync, server, storage, clock, logs };
}

const posts = server => server.calls.filter(call => call.path === '/api/runs');

test('offline queue preserves its exact payload and sends automatically after connection restoration', async t => {
  const queued = result(2);
  const fixture = setup(t, { online: false });
  // The server may already have the original start from before disconnection.
  // This client must submit the same ID, never create a replacement start later.
  fixture.server.starts.add(queued.run_id);
  await fixture.sync.submit(queued);
  await fixture.sync.retry();
  assert.equal(fixture.server.calls.length, 0);
  assert.equal(fixture.clock.tasks.size, 0);
  assert.deepEqual(JSON.parse(fixture.storage.getItem(CLOUD_PENDING_KEY)), [queued]);
  assert.equal(fixture.sync.snapshot.offline, true);
  await fixture.sync.setOnline(true);
  assert.deepEqual(fixture.server.calls.map(call => call.path),
    ['/api/players', '/api/runs', '/api/leaderboard?limit=5']);
  assert.deepEqual(posts(fixture.server)[0].body, queued);
  assert.equal(fixture.sync.snapshot.pendingCount, 0);
  assert.equal(fixture.sync.snapshot.leaderboard[0].score, queued.score);
  assert.equal(fixture.server.rows.size, 1);
});

test('a new client restores the original queue and retries with the original run ID', async t => {
  let available = false;
  const server = fakeServer(() => { if (!available) throw new TypeError('Network unavailable'); });
  const first = setup(t, { server });
  const queued = result(3);
  await first.sync.submit(queued);
  assert.deepEqual(JSON.parse(first.storage.getItem(CLOUD_PENDING_KEY)), [queued]);
  first.sync.dispose();
  assert.equal(first.clock.tasks.size, 0);
  available = true;
  const next = setup(t, { server, storage: first.storage });
  await next.sync.retry();
  assert.equal(next.sync.snapshot.pendingCount, 0);
  assert.deepEqual(posts(server)[0].body, queued);
  assert.equal(server.rows.size, 1);
  assert.equal(server.calls.filter(call => call.path === '/api/run-start').length, 0);
});

test('temporary failures use bounded exponential backoff and dispose cancels all scheduled work', async t => {
  const server = fakeServer(path => path === '/api/runs' ? response({ detail: 'Unavailable' }, 503) : undefined);
  const { sync, clock, storage } = setup(t, { server });
  const queued = result(4);
  await sync.submit(queued);
  const expected = [RETRY_BASE_MS, 10000, 20000, 40000, RETRY_MAX_MS, RETRY_MAX_MS];
  for (let index = 0; index < expected.length; index++) {
    assert.equal(clock.delay(), expected[index]);
    if (index + 1 < expected.length) await clock.next(sync);
  }
  assert.equal(sync.snapshot.retryScheduled, true);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [queued]);
  sync.dispose();
  assert.equal(clock.tasks.size, 0);
});

test('429 Retry-After seconds and dates are respected by timers and manual reconnection attempts', async t => {
  for (const format of ['seconds', 'date']) await t.test(format, async subtest => {
    const clock = fakeClock();
    const wait = format === 'seconds' ? 120000 : 90000;
    const header = format === 'seconds' ? '120' : new Date(clock.now() + wait).toUTCString();
    let failures = 1;
    const server = fakeServer(path => path === '/api/runs' && failures-- > 0
      ? response({ detail: 'Too many requests.' }, 429, { 'Retry-After': header }) : undefined);
    const { sync } = setup(subtest, { server, clock });
    await sync.submit(result(format === 'seconds' ? 5 : 6));
    assert.equal(clock.delay(), wait);
    await sync.retry({ manual: true });
    assert.equal(posts(server).length, 1);
    await sync.setOnline(false);
    assert.equal(clock.tasks.size, 0);
    clock.advance(1000);
    await sync.setOnline(true);
    assert.equal(clock.delay(), wait - 1000);
    assert.equal(posts(server).length, 1);
    await clock.next(sync);
    assert.equal(posts(server).length, 2);
    assert.equal(sync.snapshot.pendingCount, 0);
  });
});

test('definite 409 and missing-start 422 are retained and never automatically or manually reposted', async t => {
  for (const rejection of [
    { status: 409, detail: 'Run ID already belongs to a different result.', reason: 'run_conflict' },
    { status: 422, detail: 'A valid server run start is required.', reason: 'missing_start' },
  ]) await t.test(String(rejection.status), async subtest => {
    const server = fakeServer(path => path === '/api/runs' ? response({ detail: rejection.detail }, rejection.status) : undefined);
    const { sync, storage, clock } = setup(subtest, { server });
    const queued = result(rejection.status);
    await sync.submit(queued);
    const original = storage.getItem(CLOUD_PENDING_KEY);
    const held = JSON.parse(storage.getItem(statusKey))[queued.run_id];
    assert.deepEqual(held, { state: 'rejected', status: rejection.status, reason: rejection.reason });
    assert.equal(sync.snapshot.rejectedCount, 1);
    assert.equal(sync.snapshot.retryableCount, 0);
    assert.equal(clock.tasks.size, 0);
    await sync.setOnline(false);
    await sync.setOnline(true);
    await sync.retry({ manual: true });
    sync.dispose();
    const reloaded = setup(subtest, { server, storage });
    await reloaded.sync.retry();
    await reloaded.sync.retry({ manual: true });
    assert.equal(posts(server).length, 1);
    assert.equal(storage.getItem(CLOUD_PENDING_KEY), original);
    assert.deepEqual(JSON.parse(original), [queued]);
    assert.equal(server.calls.filter(call => call.path === '/api/run-start').length, 0);
  });
});

test('healthy startup with previously preserved rejections shows no new save failure', async t => {
  const queued = result(410);
  const storage = new MemoryStorage();
  const originalQueue = JSON.stringify([queued]);
  const originalStatus = JSON.stringify({ [queued.run_id]:
    { state: 'rejected', status: 422, reason: 'missing_start' } });
  storage.setItem(CLOUD_PENDING_KEY, originalQueue);
  storage.setItem(statusKey, originalStatus);
  const { sync, server } = setup(t, { storage });
  await sync.retry();
  assert.equal(sync.snapshot.state, 'saved');
  assert.equal(sync.snapshot.saveIssue, null);
  assert.equal(sync.snapshot.pendingCount, 1);
  assert.equal(sync.snapshot.rejectedCount, 1);
  assert.equal(sync.snapshot.retryableCount, 0);
  assert.equal(posts(server).length, 0);
  assert.equal(storage.getItem(CLOUD_PENDING_KEY), originalQueue);
  assert.equal(storage.getItem(statusKey), originalStatus);
});

test('a new rejection is reported once and a healthy manual refresh preserves it without a sticky warning', async t => {
  const server = fakeServer(path => path === '/api/runs'
    ? response({ detail: 'A valid server run start is required.' }, 422) : undefined);
  const { sync, storage } = setup(t, { server });
  const queued = result(411);
  await sync.submit(queued);
  assert.equal(sync.snapshot.saveIssue, 'rejected');
  const originalQueue = storage.getItem(CLOUD_PENDING_KEY);
  const originalStatus = storage.getItem(statusKey);
  const attempts = posts(server).length;
  await sync.retry({ manual: true });
  assert.equal(sync.snapshot.state, 'saved');
  assert.equal(sync.snapshot.saveIssue, null);
  assert.equal(posts(server).length, attempts, 'A healthy refresh must not repost the old rejection');
  assert.equal(sync.snapshot.rejectedCount, 1);
  assert.equal(storage.getItem(CLOUD_PENDING_KEY), originalQueue);
  assert.equal(storage.getItem(statusKey), originalStatus);
});

test('a later valid result clears an old warning while preserving the rejected record and its metadata', async t => {
  const rejected = result(412), valid = result(413);
  const server = fakeServer((path, body) => path === '/api/runs' && body.run_id === rejected.run_id
    ? response({ detail: 'A valid server run start is required.' }, 422) : undefined);
  const { sync, storage } = setup(t, { server });
  await sync.submit(rejected);
  assert.equal(sync.snapshot.saveIssue, 'rejected');
  const originalStatus = storage.getItem(statusKey);
  await sync.submit(valid);
  assert.equal(sync.snapshot.state, 'saved');
  assert.equal(sync.snapshot.saveIssue, null);
  assert.equal(sync.snapshot.lastSavedRunId, valid.run_id);
  assert.equal(sync.snapshot.pendingCount, 1);
  assert.equal(sync.snapshot.rejectedCount, 1);
  assert.deepEqual(posts(server).map(call => call.body.run_id), [rejected.run_id, valid.run_id]);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [rejected]);
  assert.equal(storage.getItem(statusKey), originalStatus);
});

test('elapsed-time rejection is temporary and can succeed without modifying a run or creating a start', async t => {
  let first = true;
  const server = fakeServer(path => {
    if (path === '/api/runs' && first) {
      first = false;
      return response({ detail: 'Survival time exceeds server elapsed time.' }, 422);
    }
  });
  const { sync, clock, storage } = setup(t, { server });
  const queued = result(7);
  await sync.submit(queued);
  assert.equal(sync.snapshot.rejectedCount, 0);
  assert.equal(sync.snapshot.saveIssue, 'temporary');
  assert.equal(clock.delay(), RETRY_BASE_MS);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [queued]);
  await clock.next(sync);
  assert.equal(sync.snapshot.pendingCount, 0);
  assert.equal(posts(server).length, 2);
  assert.deepEqual(posts(server).map(call => call.body), [queued, queued]);
  assert.equal(server.calls.filter(call => call.path === '/api/run-start').length, 0);
});

test('a temporarily early run does not block later valid records or the refreshed leaderboard', async t => {
  const early = result(70), valid = result(71);
  let elapsedReady = false;
  const server = fakeServer((path, body) => path === '/api/runs'
    && body.run_id === early.run_id && !elapsedReady
    ? response({ detail: 'Survival time exceeds server elapsed time.' }, 422) : undefined);
  const storage = new MemoryStorage();
  storage.setItem(CLOUD_PENDING_KEY, JSON.stringify([early, valid]));
  const { sync, clock } = setup(t, { server, storage });
  await sync.retry();
  assert.deepEqual(posts(server).map(call => call.body.run_id), [early.run_id, valid.run_id]);
  assert.equal(server.rows.size, 1);
  assert.equal(server.rows.has(valid.run_id), true);
  assert.equal(sync.snapshot.lastSavedRunId, valid.run_id);
  assert.equal(sync.snapshot.leaderboard[0].run_id, valid.run_id);
  assert.equal(sync.snapshot.saveIssue, 'temporary');
  assert.equal(sync.snapshot.rejectedCount, 0);
  assert.equal(clock.delay(), RETRY_BASE_MS);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [early]);
  elapsedReady = true;
  await clock.next(sync);
  assert.equal(server.rows.size, 2);
  assert.equal(sync.snapshot.pendingCount, 0);
  assert.deepEqual(posts(server).map(call => call.body), [early, valid, early]);
});

test('service, rate-limit and network failures stop the current batch before more writes or board requests', async t => {
  for (const failure of ['service', 'rate-limit', 'network']) await t.test(failure, async subtest => {
    const server = fakeServer(path => {
      if (path !== '/api/runs') return;
      if (failure === 'network') throw new TypeError('Connection lost');
      return response({ detail: 'Temporarily unavailable' }, failure === 'service' ? 503 : 429);
    });
    const first = result(72), next = result(73);
    const storage = new MemoryStorage();
    storage.setItem(CLOUD_PENDING_KEY, JSON.stringify([first, next]));
    const { sync, clock } = setup(subtest, { server, storage });
    await sync.retry();
    assert.deepEqual(posts(server).map(call => call.body.run_id), [first.run_id]);
    assert.equal(server.calls.some(call => call.path === '/api/leaderboard?limit=5'), false);
    assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [first, next]);
    assert.equal(sync.snapshot.retryableCount, 2);
    assert.equal(sync.snapshot.rejectedCount, 0);
    assert.equal(clock.delay(), RETRY_BASE_MS);
  });
});

test('ambiguous timestamp-window rejection pauses for review rather than claiming permanent invalidity', async t => {
  const server = fakeServer(path => path === '/api/runs'
    ? response({ detail: 'Result timestamp is outside the seven-day submission window.' }, 422) : undefined);
  const { sync, storage, clock } = setup(t, { server });
  const queued = result(8);
  await sync.submit(queued);
  assert.equal(JSON.parse(storage.getItem(statusKey))[queued.run_id].state, 'review');
  assert.equal(clock.tasks.size, 0);
  await sync.retry();
  await sync.setOnline(true);
  assert.equal(posts(server).length, 1);
  sync.dispose();
  const reloaded = setup(t, { server, storage });
  await reloaded.sync.retry();
  assert.equal(posts(server).length, 1);
  await reloaded.sync.retry({ manual: true });
  assert.equal(posts(server).length, 2, 'One explicit review requests one new attempt');
  assert.equal(JSON.parse(storage.getItem(statusKey))[queued.run_id].state, 'review');
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [queued]);
});

test('a response lost after the server commits retries idempotently and refreshes the board', async t => {
  let lost = false;
  const server = fakeServer((path, body, state) => {
    if (path === '/api/runs' && !lost) {
      lost = true;
      state.rows.set(body.run_id, structuredClone(body));
      throw new TypeError('Response lost after commit');
    }
  });
  const { sync, clock } = setup(t, { server });
  const queued = result(9);
  await sync.submit(queued);
  assert.equal(server.rows.size, 1);
  assert.equal(sync.snapshot.pendingCount, 1);
  await clock.next(sync);
  assert.equal(server.rows.size, 1);
  assert.equal(posts(server).length, 2);
  assert.equal(sync.snapshot.pendingCount, 0);
  assert.equal(sync.snapshot.leaderboard[0].run_id, queued.run_id);
});

test('the current nickname is acknowledged before sending the immutable historical run nickname', async t => {
  let acknowledge;
  const gate = new Promise(resolve => { acknowledge = resolve; });
  const server = fakeServer(async (path, body) => {
    if (path === '/api/players') { await gate; return response(body, 201); }
  });
  const { sync } = setup(t, { server });
  const queued = result(10);
  const sending = sync.submit(queued);
  assert.deepEqual(server.calls.map(call => call.path), ['/api/players']);
  acknowledge();
  await sending;
  assert.equal(sync.snapshot.registeredNickname, player.nickname);
  assert.equal(server.calls[0].body.nickname, player.nickname);
  assert.equal(posts(server)[0].body.nickname, queued.nickname);
  assert.deepEqual(posts(server)[0].body, queued);
  assert.equal(sync.snapshot.pendingCount, 0);
});

test('loading or filling a legacy queue preserves foreign, duplicate, unknown and excess raw entries', async t => {
  const own = Array.from({ length: MAX_PENDING_RUNS + 2 }, (_, index) => result(index + 100));
  const foreign = { ...result(300), player_id: uuid(999), nickname: '다른브라우저' };
  const original = JSON.stringify([foreign, own[0], own[0], null, { legacy: 'unrecognized' }, ...own.slice(1)]);
  const storage = new MemoryStorage();
  storage.setItem(CLOUD_PENDING_KEY, original);
  const server = fakeServer(path => path === '/api/players' ? response({}, 503) : undefined);
  const { sync } = setup(t, { storage, server });
  assert.equal(sync.snapshot.pendingCount, own.length);
  await sync.submit(result(400));
  await sync.retry();
  assert.equal(storage.getItem(CLOUD_PENDING_KEY), original);
  assert.equal(posts(server).length, 0);
  assert.equal(sync.snapshot.localOnlyCount, 1);
});

test('an acknowledgement removes only matching results while preserving unrelated legacy entries', async t => {
  const queued = result(500);
  const unrelated = [{ ...result(501), player_id: uuid(998) }, null, { legacy: 'preserve' }];
  const storage = new MemoryStorage();
  storage.setItem(CLOUD_PENDING_KEY, JSON.stringify([unrelated[0], queued, queued, ...unrelated.slice(1)]));
  const { sync } = setup(t, { storage });
  await sync.retry();
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), unrelated);
  assert.equal(sync.snapshot.pendingCount, 0);
});

test('legacy optional defaults in the acknowledgement do not alter the submitted payload or block success', async t => {
  const legacy = { ...result(502) };
  for (const key of ['death_obstacle', 'max_speed', 'device_type']) delete legacy[key];
  Object.freeze(legacy);
  const original = JSON.stringify(legacy);
  const server = fakeServer((path, body) => path === '/api/runs'
    ? response({ ...body, death_obstacle: null, max_speed: 1, device_type: 'desktop' }, 201) : undefined);
  const { sync, storage } = setup(t, { server });
  await sync.submit(legacy);
  assert.equal(posts(server).length, 1);
  assert.deepEqual(posts(server)[0].body, legacy);
  for (const key of ['death_obstacle', 'max_speed', 'device_type']) {
    assert.equal(Object.hasOwn(posts(server)[0].body, key), false);
  }
  assert.equal(JSON.stringify(legacy), original);
  assert.equal(sync.snapshot.lastSavedRunId, legacy.run_id);
  assert.equal(sync.snapshot.pendingCount, 0);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), []);
});

test('matching IDs with a different acknowledged score cannot remove pending or unrelated raw records', async t => {
  const queued = result(503);
  const foreign = { ...result(504), player_id: uuid(997) };
  const storage = new MemoryStorage();
  const original = JSON.stringify([foreign, queued, { legacy: 'preserve unchanged' }, null]);
  storage.setItem(CLOUD_PENDING_KEY, original);
  const server = fakeServer((path, body) => path === '/api/runs'
    ? response({ ...body, score: body.score + 1 }, 201) : undefined);
  const { sync } = setup(t, { storage, server });
  await sync.retry();
  assert.equal(posts(server).length, 1);
  assert.deepEqual(posts(server)[0].body, queued);
  assert.equal(sync.snapshot.state, 'error');
  assert.equal(sync.snapshot.lastSavedRunId, null);
  assert.equal(sync.snapshot.pendingCount, 1);
  assert.equal(storage.getItem(CLOUD_PENDING_KEY), original);
});

test('fifty preserved rejections do not block a later valid round or mutate the old records', async t => {
  const held = Array.from({ length: MAX_PENDING_RUNS }, (_, index) => result(index + 600));
  const storage = new MemoryStorage();
  storage.setItem(CLOUD_PENDING_KEY, JSON.stringify(held));
  storage.setItem(statusKey, JSON.stringify(Object.fromEntries(held.map(run => [run.run_id,
    { state: 'rejected', status: 422, reason: 'missing_start' }]))));
  const { sync, server } = setup(t, { storage });
  await sync.retry();
  const runId = sync.beginRun();
  await sync.activeRun.started;
  const queued = { ...result(999), run_id: runId };
  await sync.submit(queued);
  assert.equal(server.rows.size, 1);
  assert.equal(posts(server).length, 1);
  assert.deepEqual(posts(server)[0].body, queued);
  assert.equal(sync.snapshot.lastSavedRunId, queued.run_id);
  assert.equal(sync.snapshot.pendingCount, held.length);
  assert.equal(sync.snapshot.rejectedCount, held.length);
  assert.equal(sync.snapshot.retryableCount, 0);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), held);
});

test('developer diagnostics omit browser credentials, identity, payload and raw server detail', async t => {
  const secretDetail = 'sensitive-server-detail';
  const server = fakeServer(path => path === '/api/runs' ? response({ detail: secretDetail }, 503) : undefined);
  const { sync, logs } = setup(t, { server });
  const queued = result(800);
  await sync.submit(queued);
  assert.ok(logs.length > 0);
  const output = JSON.stringify(logs);
  for (const value of [sync.credential, player.player_id, queued.run_id, player.nickname,
    queued.nickname, queued.played_at, 'Authorization', 'Bearer', secretDetail]) {
    assert.equal(output.includes(value), false, `Sensitive value must not appear in diagnostics: ${typeof value}`);
  }
  assert.match(output, /sync_failed/);
  assert.match(output, /retry_scheduled/);
});
