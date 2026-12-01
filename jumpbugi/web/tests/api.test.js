import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { isLocalServerMode, serverConfiguration, LocalServerSync, MAX_PENDING_RUNS,
  PENDING_KEY, CLOUD_PENDING_KEY, CLOUD_API_BASE } from '../src/api.js';

class MemoryStorage {
  constructor() { this.data = new Map(); }
  getItem(key) { return this.data.get(key) ?? null; }
  setItem(key, value) { this.data.set(key, String(value)); }
}

const uuid = number => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const identity = { player_id: uuid(1), nickname: 'JumpBugi_001' };
const run = (number = 2) => ({ ...identity, run_id: uuid(number), score: 35,
  survival_time: 15, game_version: '0.1.0', played_at: '2026-11-25T01:00:00.000Z',
  death_obstacle: 'sj.png', max_speed: 1, device_type: 'desktop' });
const leader = { ...identity, score: 35, survival_time: 15 };
const response = (value, status = 200) => ({ ok: status >= 200 && status < 300,
  status, json: async () => structuredClone(value) });

function fakeServer(handler) {
  const calls = [];
  const fetch = async (path, options) => {
    const body = options.body === undefined ? undefined : JSON.parse(options.body);
    calls.push({ path, options, body });
    if (handler) {
      const result = await handler(path, options, body, calls);
      if (result !== undefined) return result;
    }
    if (path === '/api/players') return response(body, 201);
    if (path === '/api/runs') return response(body, 201);
    if (path === '/api/leaderboard?limit=5') return response({ items: [leader] });
    throw new Error(`Unexpected request: ${path}`);
  };
  return { calls, fetch };
}

function client(server, storage = new MemoryStorage(), options = {}) {
  return new LocalServerSync({ enabled: true, identity, storage, fetch: server.fetch,
    logger: { debug() {}, warn() {} }, ...options });
}

function cloudClient(server, storage = new MemoryStorage(), options = {}) {
  const urls = [];
  const sync = client({ fetch: (url, init) => {
    urls.push(url);
    assert.equal(new URL(url).origin, CLOUD_API_BASE);
    const parsed = new URL(url);
    return server.fetch(parsed.pathname + parsed.search, init);
  } }, storage, { cloud: true, apiBase: CLOUD_API_BASE, crypto: webcrypto, ...options });
  return { sync, urls };
}

function cloudServer(handler) {
  return fakeServer(async (path, options, body, calls) => {
    const result = await handler?.(path, options, body, calls);
    if (result !== undefined) return result;
    if (path === '/api/run-start') return response({ run_id: body.run_id, started_at: '2026-11-28T00:00:00Z' });
  });
}

test('cloud routing accepts only the verified HTTPS Pages origin and project path', () => {
  assert.deepEqual(serverConfiguration(new URL('https://gusdnrdl11.github.io/jumpbugi/')),
    { enabled: true, cloud: true, apiBase: CLOUD_API_BASE });
  assert.deepEqual(serverConfiguration(new URL('http://127.0.0.1:8000/?server=1')),
    { enabled: true, cloud: false, apiBase: '' });
  for (const url of ['http://gusdnrdl11.github.io/jumpbugi/',
    'https://gusdnrdl11.github.io.evil.test/jumpbugi/',
    'https://gusdnrdl11.github.io:444/jumpbugi/',
    'https://gusdnrdl11.github.io/another-project/?server=1',
    'https://hansung-tutoring.github.io/jumpbugi/',
    'https://example.com/jumpbugi/?server=1&api=https://140.83.82.104',
    'file:///jumpbugi/index.html?server=1']) {
    assert.equal(serverConfiguration(new URL(url)).enabled, false, url);
  }
});

test('cloud round preserves its start ID and bearer while leaving local pending history intact', async () => {
  const storage = new MemoryStorage();
  storage.setItem(PENDING_KEY, JSON.stringify([run(4)]));
  const server = cloudServer();
  const { sync, urls } = cloudClient(server, storage);
  const runId = sync.beginRun();
  const result = { ...run(), run_id: runId };
  await sync.submit(result);
  assert.equal(sync.snapshot.state, 'saved');
  assert.equal(sync.snapshot.lastSavedRunId, runId);
  assert.equal(sync.runStarts.size, 0);
  assert.ok(urls.every(url => url.startsWith(CLOUD_API_BASE + '/api/')));
  const start = server.calls.find(call => call.path === '/api/run-start');
  const posted = server.calls.find(call => call.path === '/api/runs');
  assert.equal(start.body.run_id, result.run_id);
  assert.deepEqual(posted.body, result);
  assert.match(start.options.headers.Authorization, /^Bearer [a-f0-9]{64}$/);
  assert.equal(posted.options.headers.Authorization, start.options.headers.Authorization);
  assert.equal(server.calls.find(call => call.path.startsWith('/api/leaderboard')).options.headers, undefined);
  assert.deepEqual(JSON.parse(storage.getItem(PENDING_KEY)), [run(4)]);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), []);
  assert.equal(Object.hasOwn(sync.snapshot, 'credential'), false);
});

test('cloud credential survives reload and rename and is scoped to each player', async () => {
  const storage = new MemoryStorage();
  const server = cloudServer();
  const current = { ...identity };
  await cloudClient(server, storage, { identity: current }).sync.retry();
  const firstAuthorization = server.calls[0].options.headers.Authorization;
  current.nickname = '현재부기';
  await cloudClient(server, storage, { identity: current }).sync.retry();
  const registrations = server.calls.filter(call => call.path === '/api/players');
  assert.equal(registrations[1].options.headers.Authorization, firstAuthorization);
  assert.equal(registrations[1].body.nickname, '현재부기');
  await cloudClient(server, storage, { identity: { ...current, player_id: uuid(99) } }).sync.retry();
  assert.notEqual(server.calls.filter(call => call.path === '/api/players').at(-1).options.headers.Authorization,
    firstAuthorization);
});

test('short cloud rounds reuse registration instead of consuming enrollment limits', async () => {
  const server = cloudServer();
  const { sync } = cloudClient(server);
  await sync.retry();
  for (let index = 0; index < 3; index++) {
    const runId = sync.beginRun();
    await sync.submit({ ...run(), run_id: runId });
  }
  assert.equal(server.calls.filter(call => call.path === '/api/players').length, 1);
  assert.equal(server.calls.filter(call => call.path === '/api/run-start').length, 3);
  assert.equal(sync.snapshot.state, 'saved');
});

test('unverified cloud round stays pending while subsequent valid rounds can save', async () => {
  let starts = 0;
  let rejectedId;
  const server = cloudServer((path, options, body) => {
    if (path === '/api/run-start' && ++starts === 1) {
      rejectedId = body.run_id;
      throw new Error('offline before start');
    }
    if (path === '/api/runs' && body.run_id === rejectedId) {
      return response({ detail: 'A valid server run start is required.' }, 422);
    }
  });
  const storage = new MemoryStorage();
  const { sync } = cloudClient(server, storage);
  const first = { ...run(), run_id: sync.beginRun(), nickname: '예전부기' };
  await sync.submit(first);
  assert.equal(sync.snapshot.state, 'saved');
  assert.equal(sync.snapshot.saveIssue, 'rejected');
  assert.equal(sync.snapshot.rejectedCount, 1);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [first]);
  const second = { ...run(), run_id: sync.beginRun() };
  await sync.submit(second);
  assert.equal(sync.snapshot.lastSavedRunId, second.run_id);
  assert.equal(sync.snapshot.pendingCount, 1);
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), [first]);
  assert.equal(starts, 2, 'retry must never invent a later start for the rejected round');
});

test('a lost cloud start response can still submit its originally observed round', async () => {
  const server = cloudServer(path => {
    if (path === '/api/run-start') throw new Error('response lost after commit');
  });
  const { sync } = cloudClient(server);
  const runId = sync.beginRun();
  await sync.submit({ ...run(), run_id: runId });
  assert.equal(sync.snapshot.state, 'saved');
  assert.equal(sync.snapshot.lastSavedRunId, runId);
  assert.equal(server.calls.filter(call => call.path === '/api/run-start').length, 1);
});

test('full cloud queue and abandoned rounds keep start tracking bounded', async () => {
  const storage = new MemoryStorage();
  const pending = Array.from({ length: MAX_PENDING_RUNS }, (_, index) => run(index + 2));
  storage.setItem(CLOUD_PENDING_KEY, JSON.stringify(pending));
  const { sync } = cloudClient(cloudServer(), storage);
  // Start requests are independent from gameplay and can remain unresolved.
  sync.registeredNickname = identity.nickname;
  for (let index = 0; index < MAX_PENDING_RUNS * 2; index++) {
    const runId = sync.beginRun();
    assert.ok(sync.runStarts.size <= 1);
    await sync.submit({ ...run(), run_id: runId });
    assert.equal(sync.runStarts.size, 0);
  }
  for (let index = 0; index < 10; index++) sync.beginRun();
  assert.equal(sync.runStarts.size, 1);
  await sync.activeRun.started;
  assert.deepEqual(JSON.parse(storage.getItem(CLOUD_PENDING_KEY)), pending);
});

test('API mode requires explicit opt-in on a loopback HTTP origin', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]']) {
    assert.equal(isLocalServerMode(new URL(`http://${host}:8000/?server=1`)), true);
    assert.equal(isLocalServerMode(new URL(`http://${host}:8000/`)), false);
  }
  for (const url of ['https://example.github.io/?server=1', 'http://127.0.0.1.example.com/?server=1',
    'http://192.168.0.2/?server=1', 'file:///game.html?server=1', 'http://localhost/?server=0']) {
    assert.equal(isLocalServerMode(new URL(url)), false);
  }
});

test('local-only mode never accesses the pending store or performs API requests', async () => {
  let calls = 0;
  const sync = new LocalServerSync({ enabled: false, identity,
    storage: { getItem() { throw new Error('must not read'); }, setItem() { calls++; } },
    fetch: async () => { calls++; throw new Error('must not request'); } });
  await sync.submit(run());
  await sync.retry();
  await sync.syncIdentity();
  assert.equal(calls, 0);
  assert.equal(sync.snapshot.pendingCount, 0);
  assert.equal(sync.snapshot.enabled, false);
});

test('browser-style fetch keeps its required global receiver through registration and saving', async () => {
  const server = fakeServer();
  const sync = client({ fetch: function (path, options) {
    assert.equal(this, globalThis, 'native browser fetch must receive its global object');
    return server.fetch(path, options);
  } });
  await sync.submit(run());
  assert.equal(sync.snapshot.state, 'saved');
  assert.equal(sync.snapshot.pendingCount, 0);
  assert.equal(sync.snapshot.lastSavedRunId, run().run_id);
  assert.deepEqual(server.calls.map(call => call.path), ['/api/players', '/api/runs', '/api/leaderboard?limit=5']);
});

test('a new result is persisted before registration and saved without changing its payload', async () => {
  const storage = new MemoryStorage();
  const server = fakeServer((path) => {
    if (path === '/api/players') assert.deepEqual(JSON.parse(storage.getItem(PENDING_KEY)), [run()]);
  });
  const sync = client(server, storage);
  await sync.submit(run());
  assert.deepEqual(server.calls.map(call => call.path), ['/api/players', '/api/runs', '/api/leaderboard?limit=5']);
  assert.deepEqual(server.calls[1].body, run());
  assert.equal(server.calls[1].options.credentials, 'omit');
  assert.equal(server.calls[1].options.redirect, 'error');
  assert.equal(sync.snapshot.state, 'saved');
  assert.equal(sync.snapshot.pendingCount, 0);
  assert.equal(sync.snapshot.lastSavedRunId, run().run_id);
  assert.deepEqual(sync.snapshot.leaderboard, [leader]);
  assert.deepEqual(JSON.parse(storage.getItem(PENDING_KEY)), []);
});

test('starting server mode does not upload older browser-local history', async () => {
  const storage = new MemoryStorage();
  storage.setItem('jumpbugi.web.v1.results', JSON.stringify([run()]));
  const server = fakeServer();
  await client(server, storage).retry();
  assert.deepEqual(server.calls.map(call => call.path), ['/api/players', '/api/leaderboard?limit=5']);
  assert.deepEqual(JSON.parse(storage.getItem('jumpbugi.web.v1.results')), [run()]);
});

test('initial slow leaderboard remains unknown until a valid empty response completes', async () => {
  let release;
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const snapshots = [];
  const server = fakeServer(async path => {
    if (path === '/api/leaderboard?limit=5') {
      entered();
      await gate;
      return response({ items: [] });
    }
  });
  const sync = client(server, new MemoryStorage(), { onChange: state => snapshots.push(state) });
  assert.equal(sync.snapshot.state, 'idle');
  assert.equal(sync.snapshot.leaderboard, null);
  const loading = sync.retry();
  await started;
  assert.equal(sync.snapshot.state, 'syncing');
  assert.equal(sync.snapshot.leaderboard, null, 'local records must not become a server response');
  assert.ok(snapshots.every(snapshot => snapshot.leaderboard === null));
  release();
  await loading;
  assert.equal(sync.snapshot.state, 'saved');
  assert.deepEqual(sync.snapshot.leaderboard, [], 'an empty server response ends loading');
});

test('a slow refresh retains its last successful board until the replacement arrives', async () => {
  let release;
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  let boards = 0;
  const replacement = { ...leader, nickname: '새공동기록', score: 90 };
  const server = fakeServer(async path => {
    if (path === '/api/leaderboard?limit=5' && ++boards === 2) {
      entered();
      await gate;
      return response({ items: [replacement] });
    }
  });
  const sync = client(server);
  await sync.retry();
  const refreshing = sync.retry();
  await started;
  assert.equal(sync.snapshot.state, 'syncing');
  assert.deepEqual(sync.snapshot.leaderboard, [leader]);
  assert.equal(sync.retry(), refreshing, 'refreshes still share the same in-flight request');
  release();
  await refreshing;
  assert.equal(sync.snapshot.state, 'saved');
  assert.deepEqual(sync.snapshot.leaderboard, [replacement]);
});

test('failed refreshes preserve the last good board and can recover through retry', async () => {
  for (const initialRows of [[leader], []]) {
    let failure = false;
    const server = fakeServer(path => {
      if (path === '/api/leaderboard?limit=5') {
        return failure ? response({}, 503) : response({ items: initialRows });
      }
    });
    const snapshots = [];
    const sync = client(server, new MemoryStorage(), { onChange: state => snapshots.push(state) });
    await sync.retry();
    snapshots.length = 0;
    failure = true;
    await sync.retry();
    assert.equal(sync.snapshot.state, 'error');
    assert.match(sync.snapshot.error, /503/);
    assert.deepEqual(sync.snapshot.leaderboard, initialRows);
    assert.ok(snapshots.every(snapshot => JSON.stringify(snapshot.leaderboard) === JSON.stringify(initialRows)));
    failure = false;
    await sync.retry();
    assert.equal(sync.snapshot.state, 'saved');
    assert.equal(sync.snapshot.error, '');
    assert.deepEqual(sync.snapshot.leaderboard, initialRows);
  }
});

test('invalid refresh data cannot replace a previously validated server board', async () => {
  let invalid = false;
  const server = fakeServer(path => path === '/api/leaderboard?limit=5'
    ? response({ items: invalid ? [{ nickname: 'broken', score: '35', survival_time: 15 }] : [leader] })
    : undefined);
  const sync = client(server);
  await sync.retry();
  invalid = true;
  await sync.retry();
  assert.equal(sync.snapshot.state, 'error');
  assert.match(sync.snapshot.error, /형식/);
  assert.deepEqual(sync.snapshot.leaderboard, [leader]);
});

test('an initial leaderboard timeout exits loading and a subsequent retry succeeds', async () => {
  let timedOut = false;
  const server = fakeServer((path, options) => {
    if (path === '/api/leaderboard?limit=5' && !timedOut) {
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          timedOut = true;
          reject(new DOMException('The operation was aborted.', 'AbortError'));
        }, { once: true });
      });
    }
  });
  const sync = client(server, new MemoryStorage(), { timeoutMs: 20 });
  await sync.retry();
  assert.equal(timedOut, true);
  assert.equal(sync.snapshot.state, 'error');
  assert.match(sync.snapshot.error, /시간이 초과/);
  assert.equal(sync.snapshot.leaderboard, null);
  await sync.retry();
  assert.equal(sync.snapshot.state, 'saved');
  assert.equal(sync.snapshot.error, '');
  assert.deepEqual(sync.snapshot.leaderboard, [leader]);
});

test('a lost POST response is retried after reload with the same run_id and accepts an idempotent 200', async () => {
  const storage = new MemoryStorage();
  let attempts = 0;
  const posted = [];
  const server = fakeServer((path, options, body) => {
    if (path === '/api/runs') {
      posted.push(body);
      if (++attempts === 1) throw new Error('connection lost after server saved');
      return response(body, 200);
    }
  });
  const first = client(server, storage);
  await first.submit(run());
  assert.equal(first.snapshot.state, 'error');
  assert.equal(first.snapshot.pendingCount, 1);
  assert.equal(first.snapshot.leaderboard, null);
  const reloaded = client(server, storage);
  assert.equal(reloaded.snapshot.pendingCount, 1);
  await reloaded.retry();
  assert.deepEqual(posted, [run(), run()]);
  assert.equal(reloaded.snapshot.state, 'saved');
  assert.equal(reloaded.snapshot.pendingCount, 0);
});

test('registration failure keeps every result pending and leaves local data intact', async () => {
  const storage = new MemoryStorage();
  storage.setItem('jumpbugi.web.v1.results', JSON.stringify([run()]));
  const server = fakeServer(path => path === '/api/players' ? response({}, 503) : undefined);
  const sync = client(server, storage);
  await sync.submit(run());
  assert.equal(sync.snapshot.pendingCount, 1);
  assert.equal(sync.snapshot.state, 'error');
  assert.match(sync.snapshot.error, /503/);
  assert.equal(server.calls.length, 1);
  assert.deepEqual(JSON.parse(storage.getItem('jumpbugi.web.v1.results')), [run()]);
});

test('conflicting or unacknowledged runs remain queued rather than being silently discarded', async () => {
  for (const result of [response({}, 409), response({ ...run(), run_id: uuid(99) })]) {
    const server = fakeServer(path => path === '/api/runs' ? result : undefined);
    const sync = client(server);
    await sync.submit(run());
    assert.equal(sync.snapshot.state, result.status === 409 ? 'saved' : 'error');
    assert.equal(sync.snapshot.rejectedCount, result.status === 409 ? 1 : 0);
    assert.equal(sync.snapshot.pendingCount, 1);
    assert.equal(sync.snapshot.lastSavedRunId, null);
  }
});

test('a result arriving during leaderboard refresh is drained by the same sync without a stale board', async () => {
  let release;
  let entered;
  const boardStarted = new Promise(resolve => { entered = resolve; });
  const boardGate = new Promise(resolve => { release = resolve; });
  let boardCalls = 0;
  const server = fakeServer(async path => {
    if (path === '/api/leaderboard?limit=5' && ++boardCalls === 1) {
      entered();
      await boardGate;
    }
  });
  const sync = client(server);
  const saving = sync.submit(run(2));
  await boardStarted;
  const second = sync.submit(run(3));
  release();
  await Promise.all([saving, second]);
  assert.deepEqual(server.calls.filter(call => call.path === '/api/runs').map(call => call.body.run_id), [uuid(2), uuid(3)]);
  assert.equal(sync.snapshot.pendingCount, 0);
  assert.equal(sync.snapshot.lastSavedRunId, uuid(3));
  assert.equal(boardCalls, 2);
});

test('pending queues are bounded without evicting older unsent results', async () => {
  const storage = new MemoryStorage();
  const pending = Array.from({ length: MAX_PENDING_RUNS }, (_, index) => run(index + 2));
  storage.setItem(PENDING_KEY, JSON.stringify(pending));
  const server = fakeServer();
  const sync = client(server, storage);
  await sync.submit(run(100));
  assert.equal(sync.snapshot.pendingCount, MAX_PENDING_RUNS);
  assert.equal(sync.snapshot.localOnlyCount, 1);
  assert.equal(sync.snapshot.state, 'error');
  assert.equal(server.calls.length, 0);
  assert.deepEqual(JSON.parse(storage.getItem(PENDING_KEY)), pending);
});

test('storage denial keeps a usable session queue and clearly reports that it is not durable', async () => {
  const storage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  let offline = true;
  const server = fakeServer(() => { if (offline) throw new Error('offline'); });
  const sync = client(server, storage);
  await sync.submit(run());
  assert.equal(sync.snapshot.persistent, false);
  assert.equal(sync.snapshot.pendingCount, 1);
  offline = false;
  await sync.retry();
  assert.equal(sync.snapshot.state, 'saved');
  assert.equal(sync.snapshot.pendingCount, 0);
});

test('an invalid initial shared leaderboard reports error after an acknowledged save', async () => {
  const server = fakeServer(path => path === '/api/leaderboard?limit=5'
    ? response({ items: [{ nickname: 'broken', score: '35', survival_time: 15 }] }) : undefined);
  const sync = client(server);
  await sync.submit(run());
  assert.equal(sync.snapshot.state, 'error');
  assert.equal(sync.snapshot.leaderboard, null);
  assert.equal(sync.snapshot.pendingCount, 0);
  assert.equal(sync.snapshot.lastSavedRunId, run().run_id);
});

test('pending results stay scoped to the browser identity that created them', async () => {
  const storage = new MemoryStorage();
  storage.setItem(PENDING_KEY, JSON.stringify([run()]));
  const server = fakeServer();
  const sync = client(server, storage, { identity: { player_id: uuid(9), nickname: 'OtherBrowser' } });
  await sync.retry();
  assert.equal(sync.snapshot.pendingCount, 0);
  assert.equal(server.calls.some(call => call.path === '/api/runs'), false);
});

test('a nickname change registers the current identity and refreshes the board without creating a run', async () => {
  const current = { ...identity, nickname: '검증부기' };
  let registered;
  const server = fakeServer((path, options, body) => {
    if (path === '/api/players') registered = { ...body };
    if (path === '/api/leaderboard?limit=5') return response({ items: [{ ...leader, nickname: registered.nickname }] });
  });
  const sync = client(server, new MemoryStorage(), { identity: current });
  await sync.syncIdentity();
  assert.equal(sync.identity, current);
  assert.equal(sync.snapshot.registeredNickname, '검증부기');
  assert.equal(sync.snapshot.nicknamePending, false);
  assert.equal(sync.snapshot.leaderboard[0].nickname, '검증부기');
  assert.deepEqual(server.calls.map(call => call.path), ['/api/players', '/api/leaderboard?limit=5']);
});

test('renaming repeatedly during registration eventually acknowledges only the latest name', async () => {
  let entered;
  let release;
  const started = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const current = { ...identity };
  let registered;
  let registrations = 0;
  const server = fakeServer(async (path, options, body) => {
    if (path === '/api/players') {
      if (++registrations === 1) { entered(); await gate; }
      registered = { ...body };
    }
    if (path === '/api/leaderboard?limit=5') return response({ items: [{ ...leader, nickname: registered.nickname }] });
  });
  const sync = client(server, new MemoryStorage(), { identity: current });
  const initial = sync.retry();
  await started;
  current.nickname = '중간부기';
  const middle = sync.syncIdentity();
  current.nickname = '최종부기';
  const latest = sync.syncIdentity();
  release();
  await Promise.all([initial, middle, latest]);
  assert.deepEqual(server.calls.filter(call => call.path === '/api/players').map(call => call.body.nickname), [identity.nickname, '최종부기']);
  assert.equal(current.nickname, '최종부기', 'an older server response must not replace the local name');
  assert.equal(sync.snapshot.registeredNickname, '최종부기');
  assert.equal(sync.snapshot.leaderboard[0].nickname, '최종부기');
  assert.equal(sync.snapshot.nicknamePending, false);
});

test('renaming while a board request is pending discards that stale board and refreshes the latest name', async () => {
  let entered;
  let release;
  const started = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const current = { ...identity };
  let registered;
  let boardCalls = 0;
  const server = fakeServer(async (path, options, body) => {
    if (path === '/api/players') registered = { ...body };
    if (path === '/api/leaderboard?limit=5') {
      const nickname = registered.nickname;
      if (++boardCalls === 1) { entered(); await gate; }
      return response({ items: [{ ...leader, nickname }] });
    }
  });
  const sync = client(server, new MemoryStorage(), { identity: current });
  const initial = sync.retry();
  await started;
  current.nickname = '변경부기';
  const renamed = sync.syncIdentity();
  release();
  await Promise.all([initial, renamed]);
  assert.equal(boardCalls, 2);
  assert.equal(sync.snapshot.state, 'saved');
  assert.equal(sync.snapshot.registeredNickname, '변경부기');
  assert.equal(sync.snapshot.leaderboard[0].nickname, '변경부기');
});

test('pending runs keep their historical nickname while registration uses the current name', async () => {
  const storage = new MemoryStorage();
  storage.setItem(PENDING_KEY, JSON.stringify([run()]));
  const current = { ...identity, nickname: '현재부기' };
  const server = fakeServer();
  const sync = client(server, storage, { identity: current });
  await sync.syncIdentity();
  assert.equal(server.calls.find(call => call.path === '/api/players').body.nickname, '현재부기');
  assert.deepEqual(server.calls.find(call => call.path === '/api/runs').body, run());
  assert.equal(sync.snapshot.registeredNickname, '현재부기');
  assert.equal(current.nickname, '현재부기');
  assert.equal(sync.snapshot.pendingCount, 0);
});

test('a rename during an old run submission is registered after its response without rewriting the run', async () => {
  let entered;
  let release;
  const started = new Promise(resolve => { entered = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const current = { ...identity };
  let registered;
  const server = fakeServer(async (path, options, body) => {
    if (path === '/api/players') registered = { ...body };
    if (path === '/api/runs') { entered(); await gate; }
    if (path === '/api/leaderboard?limit=5') return response({ items: [{ ...leader, nickname: registered.nickname }] });
  });
  const sync = client(server, new MemoryStorage(), { identity: current });
  const initial = sync.submit(run());
  await started;
  current.nickname = '새이름부기';
  const renamed = sync.syncIdentity();
  release();
  await Promise.all([initial, renamed]);
  assert.deepEqual(server.calls.find(call => call.path === '/api/runs').body, run());
  assert.equal(sync.snapshot.registeredNickname, '새이름부기');
  assert.equal(sync.snapshot.leaderboard[0].nickname, '새이름부기');
  assert.equal(sync.snapshot.lastSavedRunId, run().run_id);
});

test('a failed rename remains locally current and can be retried without a pending run', async () => {
  const current = { ...identity, nickname: '오프라인부기' };
  let offline = true;
  const server = fakeServer(path => {
    if (offline && path === '/api/players') return response({}, 503);
    if (path === '/api/leaderboard?limit=5') return response({ items: [] });
  });
  const sync = client(server, new MemoryStorage(), { identity: current });
  await sync.syncIdentity();
  assert.equal(sync.snapshot.state, 'error');
  assert.equal(sync.snapshot.pendingCount, 0);
  assert.equal(sync.snapshot.nicknamePending, true);
  assert.equal(current.nickname, '오프라인부기');
  offline = false;
  await sync.retry();
  assert.equal(sync.snapshot.state, 'saved');
  assert.equal(sync.snapshot.registeredNickname, '오프라인부기');
  assert.equal(sync.snapshot.nicknamePending, false);
});
