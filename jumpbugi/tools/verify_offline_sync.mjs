// Isolated candidate verification. All assets/API responses are provided by CDP.
// No request is ever continued to the public site or the production API.
// Usage: node tools/verify_offline_sync.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

assert.equal(process.argv.length, 2, 'This tool has no live or production mode');
const project = fileURLToPath(new URL('../', import.meta.url));
const webRoot = path.join(project, 'web');
const pages = new URL('https://gusdnrdl11.github.io/jumpbugi/');
const apiOrigin = 'https://140.83.82.104';
const identityKey = 'jumpbugi.web.v1.identity';
const resultsKey = 'jumpbugi.web.v1.results';
const pendingKey = 'jumpbugi.web.v1.cloud-pending';
const identity = { player_id: '11111111-1111-4111-8111-111111111111', nickname: '동기부기' };
const currentNickname = '변경부기';
const runTag = `${Date.now()}-${process.pid}`;
const output = path.join(webRoot, '.qa', 'offline-sync', runTag);
await mkdir(output, { recursive: true });
const report = { run_tag: runTag, started_at: new Date().toISOString(), passed: false,
  isolated: true, mode: 'local-candidate-mocked-api', production_writes: 0,
  live_requests: 0, real_mobile_device: false,
  network_control: 'Synthetic browser online/offline events plus intercepted API transport failures',
  browsers: [], errors: [] };
const chromePaths = [process.env.CHROME_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'];
const browsers = [
  { name: 'Chrome desktop', paths: chromePaths, width: 1280, height: 900 },
  { name: 'Edge desktop', paths: [process.env.EDGE_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'], width: 1280, height: 900 },
  { name: 'Chrome mobile emulation', paths: chromePaths, width: 390, height: 844, mobile: true },
];
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

function fakeApi() {
  return { players: new Map(), starts: new Map(), runs: new Map(), analysis: new Map(), claims: new Map(), runAttempts: new Map(),
    insertions: new Map(), events: [], offline: false, unavailable: false,
    loseNextResultResponse: false };
}

function bestBoard(server) {
  const best = new Map();
  for (const run of server.runs.values()) {
    const previous = best.get(run.player_id);
    if (!previous || run.score > previous.score
      || (run.score === previous.score && run.survival_time > previous.survival_time)) best.set(run.player_id, run);
  }
  return [...best.values()].sort((a, b) => b.score - a.score || b.survival_time - a.survival_time)
    .slice(0, 5).map(run => ({ ...run, nickname: server.players.get(run.player_id).nickname }));
}

async function connect(browser, result, server) {
  const executable = browser.paths.find(value => value && existsSync(value));
  assert.ok(executable, `${browser.name} executable not found`);
  const label = browser.name.toLowerCase().replaceAll(' ', '-');
  const profile = path.join(output, label + '-profile');
  const child = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--disable-background-networking',
    '--disable-background-timer-throttling', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, 'about:blank'],
  { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let socket, sessionId, nextId = 0, stderr = '', exited = false;
  const closed = new Promise(resolve => child.once('exit', () => { exited = true; resolve(); }));
  const pending = new Map(), jobs = new Set();
  const send = (method, params = {}, session = sessionId) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 15000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
  });
  const fulfill = async (requestId, status, value, type = 'application/json', cors = false) => {
    const body = typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value);
    await send('Fetch.fulfillRequest', { requestId, responseCode: status,
      responseHeaders: [{ name: 'Content-Type', value: type }, { name: 'Cache-Control', value: 'no-store' },
        ...(cors ? [{ name: 'Access-Control-Allow-Origin', value: pages.origin },
          { name: 'Access-Control-Allow-Methods', value: 'GET, POST, OPTIONS' },
          { name: 'Access-Control-Allow-Headers', value: 'authorization, content-type' }] : [])],
      body: Buffer.from(body).toString('base64') });
  };
  const handle = async ({ requestId, request }) => {
    const address = new URL(request.url);
    try {
      if (address.origin === pages.origin && address.pathname.startsWith('/jumpbugi/')) {
        assert.equal(request.method, 'GET', 'Candidate assets are read only');
        const relative = decodeURIComponent(address.pathname.slice('/jumpbugi/'.length)) || 'index.html';
        const filename = path.resolve(webRoot, relative);
        assert.ok(filename.startsWith(webRoot + path.sep), 'Candidate path stays inside web/');
        await fulfill(requestId, 200, await readFile(filename), mime[path.extname(filename)] ?? 'application/octet-stream');
        result.asset_requests++;
        return;
      }
      if (address.origin !== apiOrigin || !address.pathname.startsWith('/api/')) {
        result.blocked_requests++;
        await send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
        return;
      }
      // Reports record method/path only, never bearer values or raw request bodies.
      result.api_requests.push({ path: address.pathname, method: request.method });
      if (server.offline) {
        await send('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' });
        return;
      }
      if (request.method === 'OPTIONS') {
        await fulfill(requestId, 204, '', 'application/json', true);
        return;
      }
      if (server.unavailable) {
        server.events.push({ method: request.method, path: address.pathname, status: 503 });
        await fulfill(requestId, 503, { detail: 'Simulated temporary outage' }, 'application/json', true);
        return;
      }
      const body = request.postData === undefined ? undefined : JSON.parse(request.postData);
      const bearer = Object.entries(request.headers).find(([key]) => key.toLowerCase() === 'authorization')?.[1];
      if (address.pathname === '/api/health' && request.method === 'GET') {
        await fulfill(requestId, 200, { status: 'ok', database: 'ok', mode: 'public',
          api_version: '0.2.0', capabilities: ['offline_analysis_v1'] }, 'application/json', true);
        return;
      }
      if (address.pathname === '/api/players' && request.method === 'POST') {
        assert.match(bearer ?? '', /^Bearer [a-f0-9]{64}$/);
        const existing = server.players.get(body.player_id);
        if (existing) assert.equal(existing.bearer, bearer, 'Reconnection preserves the browser credential');
        server.players.set(body.player_id, { nickname: body.nickname, bearer });
        server.events.push({ method: 'POST', path: address.pathname, nickname: body.nickname, status: 200 });
        await fulfill(requestId, 200, { player_id: body.player_id, nickname: body.nickname }, 'application/json', true);
        return;
      }
      if (address.pathname === '/api/run-start' && request.method === 'POST') {
        assert.equal(server.players.get(body.player_id)?.bearer, bearer, 'Start follows acknowledged registration');
        assert.notEqual(server.claims.get(body.run_id), 'offline_unverified');
        server.claims.set(body.run_id, 'online');
        if (!server.starts.has(body.run_id)) server.starts.set(body.run_id, { player_id: body.player_id, started_at: new Date().toISOString() });
        server.events.push({ method: 'POST', path: address.pathname, status: 200 });
        await fulfill(requestId, 200, { run_id: body.run_id, ...server.starts.get(body.run_id) }, 'application/json', true);
        return;
      }
      if (address.pathname === '/api/runs' && request.method === 'POST') {
        assert.equal(server.players.get(body.player_id)?.bearer, bearer, 'Result follows acknowledged registration');
        server.runAttempts.set(body.run_id, (server.runAttempts.get(body.run_id) ?? 0) + 1);
        if (body.collection_mode === 'offline_unverified') {
          assert.equal(server.starts.has(body.run_id), false, 'Offline analysis has no online start');
          assert.equal(server.runs.has(body.run_id), false, 'Offline analysis is absent from official runs');
          assert.notEqual(server.claims.get(body.run_id), 'online', 'An online attempt cannot fall back to analysis');
          server.claims.set(body.run_id, 'offline_unverified');
          const { collection_mode, ...run } = body;
          const previous = server.analysis.get(run.run_id);
          if (previous) assert.deepEqual(previous, run, 'An analysis retry preserves the original fields');
          else {
            server.analysis.set(run.run_id, structuredClone(run));
            server.insertions.set(run.run_id, (server.insertions.get(run.run_id) ?? 0) + 1);
          }
          const status = previous ? 200 : 201;
          server.events.push({ method: 'POST', path: address.pathname, status });
          await fulfill(requestId, status, { ...body, verification_status: 'unverified_offline',
            ranking_eligible: false, prize_eligible: false }, 'application/json', true);
          return;
        }
        assert.notEqual(server.claims.get(body.run_id), 'offline_unverified');
        server.claims.set(body.run_id, 'online');
        const existing = server.runs.get(body.run_id);
        if (existing) {
          assert.deepEqual(existing, body, 'A retry preserves the exact submitted payload');
          server.events.push({ method: 'POST', path: address.pathname, status: 200 });
          await fulfill(requestId, 200, existing, 'application/json', true);
          return;
        }
        if (server.starts.get(body.run_id)?.player_id !== body.player_id) {
          server.events.push({ method: 'POST', path: address.pathname, status: 422 });
          await fulfill(requestId, 422, { detail: 'A valid server run start is required.' }, 'application/json', true);
          return;
        }
        server.runs.set(body.run_id, structuredClone(body));
        server.insertions.set(body.run_id, (server.insertions.get(body.run_id) ?? 0) + 1);
        server.events.push({ method: 'POST', path: address.pathname, status: 201 });
        if (server.loseNextResultResponse) {
          server.loseNextResultResponse = false;
          await send('Fetch.failRequest', { requestId, errorReason: 'ConnectionClosed' });
          return;
        }
        await fulfill(requestId, 201, body, 'application/json', true);
        return;
      }
      if (address.pathname === '/api/leaderboard' && request.method === 'GET') {
        server.events.push({ method: 'GET', path: address.pathname, status: 200 });
        result.board_requests++;
        await fulfill(requestId, 200, { items: bestBoard(server) }, 'application/json', true);
        return;
      }
      throw new Error('Unexpected mocked API request');
    } catch (error) {
      result.errors.push(`Mock interception failed: ${address.pathname}: ${error.message}`);
      await send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
    }
  };
  const close = async () => {
    if (socket?.readyState === WebSocket.OPEN) {
      await Promise.race([send('Browser.close', {}, null).catch(() => {}), delay(1000)]);
    }
    // Wait for normal exit so the profile's localStorage is committed to disk.
    await Promise.race([closed, delay(4000)]);
    if (!exited) {
      child.kill();
      await Promise.race([closed, delay(2000)]);
      throw new Error('Browser needed forced termination; profile persistence is not verified');
    }
    if (socket?.readyState === WebSocket.OPEN) socket.close();
    for (const item of pending.values()) { clearTimeout(item.timer); item.reject(new Error('Browser closed')); }
    pending.clear();
    await Promise.allSettled([...jobs]);
  };
  try {
    const endpoint = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('CDP startup timeout')), 20000);
      child.once('error', () => { clearTimeout(timer); reject(new Error('Browser launch failed')); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Browser exited ' + code)); });
      child.stderr.on('data', chunk => {
        stderr = (stderr + chunk.toString()).slice(-8000);
        const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
    });
    socket = new WebSocket(endpoint);
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const item = pending.get(message.id);
        if (!item) return;
        pending.delete(message.id); clearTimeout(item.timer);
        if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result ?? {});
      } else if (message.method === 'Fetch.requestPaused') {
        const job = handle(message.params);
        jobs.add(job); job.finally(() => jobs.delete(job)).catch(() => {});
      } else if (message.method === 'Runtime.exceptionThrown') {
        result.errors.push('Runtime exception: ' + message.params.exceptionDetails.text);
      } else if (message.method === 'Runtime.consoleAPICalled' && ['warning', 'error', 'warn'].includes(message.params.type)) {
        result.developer_diagnostics++;
      }
    });
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', () => reject(new Error('CDP connection failed')), { once: true });
    });
    result.version = (await send('Browser.getVersion', {}, null)).product;
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, null);
    ({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }, null));
    for (const domain of ['Page', 'Runtime', 'Network']) await send(domain + '.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Network.setBypassServiceWorker', { bypass: true });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
      if (location.origin !== ${JSON.stringify(pages.origin)}) return;
      window.__OFFLINE_QA_ONLINE__ = ${!server.offline};
      Object.defineProperty(navigator, 'onLine', { configurable:true, get:() => window.__OFFLINE_QA_ONLINE__ });
      if (!localStorage.getItem(${JSON.stringify(identityKey)}))
        localStorage.setItem(${JSON.stringify(identityKey)}, ${JSON.stringify(JSON.stringify(identity))});
    })();` });
    await send('Emulation.setDeviceMetricsOverride', { width: browser.width, height: browser.height,
      deviceScaleFactor: 1, mobile: Boolean(browser.mobile) });
    await send('Emulation.setTouchEmulationEnabled', { enabled: Boolean(browser.mobile) });
    await send('Page.bringToFront');
    const evaluate = async expression => {
      const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (response.exceptionDetails) throw new Error('Browser evaluation failed: ' + response.exceptionDetails.text);
      return response.result.value;
    };
    const until = async (expression, timeout = 15000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        const value = await evaluate(expression);
        if (value) return value;
        await delay(50);
      }
      throw new Error('Browser condition timed out: ' + expression);
    };
    const setOnline = async online => {
      server.offline = !online;
      await evaluate(`window.__OFFLINE_QA_ONLINE__=${Boolean(online)};
        window.dispatchEvent(new Event(${JSON.stringify(online ? 'online' : 'offline')}))`);
    };
    const screenshot = async name => {
      const size = await evaluate(`({width:innerWidth,height:Math.max(innerHeight,document.documentElement.scrollHeight)})`);
      const capture = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
        clip: { x: 0, y: 0, ...size, scale: 1 } });
      const file = label + '-' + name + '.png';
      await writeFile(path.join(output, file), Buffer.from(capture.data, 'base64'));
      result.screenshots.push(file);
    };
    return { send, evaluate, until, setOnline, screenshot, close };
  } catch (error) {
    await close().catch(() => {});
    throw error;
  }
}

const state = 'window.__JUMPBUGI__?.server';
const healthy = `${state}?.state==='saved' && ${state}?.retryableCount===0`;
const localRuns = `JSON.parse(localStorage.getItem(${JSON.stringify(resultsKey)}) ?? '[]')`;
const queue = `JSON.parse(localStorage.getItem(${JSON.stringify(pendingKey)}) ?? '[]')`;
const statusText = `document.querySelector('#ranking-status').textContent.trim()`;
const hasInternalMessage = `/서버 검증|전송 대기|미전송|닉네임 반영|마지막 공동|사용자별 최고|서버 저장 완료|갱신 중/.test(${statusText})`;

async function waitNode(predicate, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await delay(20);
  }
  throw new Error('Mock API condition timed out');
}

async function playStart(client, browser, server, expectStart = true) {
  await client.send('Page.bringToFront');
  await client.until(`['ready','gameover'].includes(window.__JUMPBUGI__?.phase)`);
  const starts = server.starts.size;
  const point = await client.evaluate(`(() => {const id=window.__JUMPBUGI__.phase==='ready'?'start-button':'restart-button';
    const r=document.getElementById(id).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  if (browser.mobile) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', buttons: 1, clickCount: 1 });
    await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', buttons: 0, clickCount: 1 });
  }
  if (expectStart) await waitNode(() => server.starts.size === starts + 1);
}

async function finishRun(client, previousCount) {
  await client.until(`window.__JUMPBUGI__?.phase==='gameover' && ${localRuns}.length===${previousCount + 1}`, 30000);
  const runs = await client.evaluate(localRuns);
  return runs.find(run => !finishRun.seen.has(run.run_id));
}
finishRun.seen = new Set();

function remember(run) {
  assert.ok(run?.run_id, 'A new local result exists');
  finishRun.seen.add(run.run_id);
}

async function assertSaved(client, server, run) {
  await client.until(`${healthy} && ${state}.lastSavedRunId===${JSON.stringify(run.run_id)}`, 12000);
  assert.equal(server.insertions.get(run.run_id), 1, 'Exactly one server insertion per round');
  assert.deepEqual(server.runs.get(run.run_id), run, 'The original local payload reaches the server intact');
  assert.equal(await client.evaluate(`${queue}.some(run=>run.run_id===${JSON.stringify(run.run_id)})`), false);
  assert.equal(await client.evaluate(hasInternalMessage), false, 'Internal transmission details stay out of the UI');
}

async function assertAnalysisSaved(client, server, run) {
  await client.until(`${healthy} && ${state}.lastSavedRunId===${JSON.stringify(run.run_id)}`, 12000);
  assert.equal(server.insertions.get(run.run_id), 1, 'Exactly one analysis insertion per round');
  assert.deepEqual(server.analysis.get(run.run_id), run, 'Analysis keeps the original local payload');
  assert.equal(server.runs.has(run.run_id), false, 'Analysis never enters official runs');
  assert.equal(server.starts.has(run.run_id), false, 'No late online start is created');
  assert.equal(await client.evaluate(`${queue}.some(run=>run.run_id===${JSON.stringify(run.run_id)})`), false);
  assert.equal(await client.evaluate(hasInternalMessage), false);
}

try {
  for (const browser of browsers) {
    const result = { name: browser.name, checks: [], screenshots: [], errors: [],
      api_requests: [], board_requests: 0, asset_requests: 0, blocked_requests: 0,
      developer_diagnostics: 0, stage: 'launch' };
    report.browsers.push(result);
    const server = fakeApi();
    finishRun.seen.clear();
    let client = await connect(browser, result, server);
    try {
      result.stage = 'healthy connection';
      await client.send('Page.navigate', { url: pages.href });
      await client.until(`window.__JUMPBUGI__?.phase==='ready' && ${healthy}`, 30000);
      assert.equal(await client.evaluate(statusText), '', 'Healthy connected state has no status message');
      assert.equal(await client.evaluate(`document.documentElement.scrollWidth<=innerWidth`), true);
      result.checks.push('Healthy connected state has no transmission or server status text');

      result.stage = 'valid round interrupted offline and reconnected';
      await playStart(client, browser, server);
      await client.setOnline(false);
      const first = await finishRun(client, 0); remember(first);
      assert.equal(await client.evaluate(`${state}.offline`), true);
      assert.match(await client.evaluate(statusText), /오프라인 모드/);
      assert.deepEqual(await client.evaluate(queue), [first]);
      await client.screenshot('offline-pending');
      await client.setOnline(true);
      await assertSaved(client, server, first);
      assert.equal(await client.evaluate(statusText), '');
      assert.ok((await client.evaluate(`document.querySelector('#ranking-list').textContent`)).includes(identity.nickname));
      result.checks.push('A valid started round survives offline completion and automatically uploads on the online event');

      result.stage = 'pending persistence, nickname order and full browser restart';
      await playStart(client, browser, server);
      await client.setOnline(false);
      const second = await finishRun(client, 1); remember(second);
      await client.evaluate(`document.querySelector('#nickname-edit-button').click();
        document.querySelector('#nickname-input').value=${JSON.stringify(currentNickname)};
        document.querySelector('#nickname-form').requestSubmit();`);
      const replacement = await client.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(identityKey)}))`);
      assert.equal(replacement.nickname, currentNickname);
      assert.notEqual(replacement.player_id, identity.player_id);
      const browserId = await client.evaluate(`JSON.parse(localStorage.getItem('jumpbugi.web.v1.browser-id'))`);
      assert.equal(await client.evaluate(`document.querySelector('#ranking-best').textContent`), '기록 없음');
      assert.deepEqual(await client.evaluate(queue), [second]);
      await client.close(); client = null;
      server.offline = false;
      const restartEvents = server.events.length;
      client = await connect(browser, result, server);
      await client.send('Page.navigate', { url: pages.href });
      await client.until(`window.__JUMPBUGI__?.phase==='ready' && ${healthy}`, 30000);
      assert.equal(server.players.get(identity.player_id).nickname, identity.nickname);
      assert.equal(server.players.get(replacement.player_id).nickname, currentNickname);
      assert.equal(await client.evaluate(`JSON.parse(localStorage.getItem('jumpbugi.web.v1.browser-id'))`), browserId);
      assert.deepEqual(server.runs.get(second.run_id), second);
      assert.equal(server.insertions.get(second.run_id), 1);
      assert.equal(second.nickname, identity.nickname, 'Queued result keeps the historical name');
      assert.equal(await client.evaluate(`${localRuns}.length`), 2);
      assert.equal(await client.evaluate(`${queue}.length`), 0);
      const reconnectEvents = server.events.slice(restartEvents);
      const registered = reconnectEvents.findIndex(event => event.path === '/api/players' && event.nickname === identity.nickname);
      const submitted = reconnectEvents.findIndex(event => event.path === '/api/runs');
      const refreshed = reconnectEvents.findIndex(event => event.path === '/api/leaderboard');
      assert.ok(registered >= 0 && submitted > registered && refreshed > submitted, 'Registration acknowledgement precedes pending results and board refresh');
      assert.ok((await client.evaluate(`document.querySelector('#ranking-list').textContent`)).includes(identity.nickname));
      assert.equal(await client.evaluate(`document.querySelector('#ranking-best').textContent`), '기록 없음');
      assert.equal(await client.evaluate(statusText), '');
      result.checks.push('Offline nickname switch and full restart preserve A pending ownership/name/bearer, stable browser ID and a fresh B with no inherited best');

      result.stage = 'temporary server failure with automatic retry';
      await playStart(client, browser, server);
      server.unavailable = true;
      const third = await finishRun(client, 2); remember(third);
      await client.until(`${state}.retryableCount===1 && ${state}.retryScheduled===true`);
      assert.equal(await client.evaluate(hasInternalMessage), false);
      assert.ok((await client.evaluate(statusText)).length > 0, 'A failed result has a concise user notice');
      const restored = Date.now();
      server.unavailable = false;
      // Do not dispatch online, click retry, or submit another result here.
      await assertSaved(client, server, third);
      result.server_recovery_retry_ms = Date.now() - restored;
      assert.ok(result.server_recovery_retry_ms <= 7000, 'First automatic retry occurs within the configured initial retry window');
      result.checks.push('A temporary 503 recovers by bounded automatic retry without an online event or manual action');

      result.stage = 'committed result with a lost response';
      await playStart(client, browser, server);
      server.loseNextResultResponse = true;
      const fourth = await finishRun(client, 3); remember(fourth);
      await waitNode(() => server.runs.has(fourth.run_id));
      await assertSaved(client, server, fourth);
      assert.ok(server.runAttempts.get(fourth.run_id) >= 2, 'Lost response causes a retry of the same run');
      assert.equal(server.insertions.get(fourth.run_id), 1);
      assert.equal(await client.evaluate(statusText), '');
      result.checks.push('A server commit followed by response loss retries the exact run_id/payload and inserts one row');

      result.stage = 'new wholly offline result automatically enters unverified analysis';
      const beforeAnalysis = bestBoard(server);
      await client.setOnline(false);
      await playStart(client, browser, server, false);
      const fifth = await finishRun(client, 4); remember(fifth);
      assert.equal(server.starts.has(fifth.run_id), false, 'No server start is invented for a wholly offline round');
      await client.setOnline(true);
      await assertAnalysisSaved(client, server, fifth);
      assert.deepEqual(bestBoard(server), beforeAnalysis, 'Analysis does not change the official ranking');
      assert.equal(await client.evaluate(statusText), '');
      result.checks.push('A new wholly offline round automatically saves as unverified analysis with original UUID/name/payload and no official ranking entry');

      result.stage = 'restored legacy unmarked rejection is preserved and not reclassified';
      // Explicitly restore a legacy fixture without capture metadata. This is
      // not a newly played round and must never be relabeled by the new code.
      const legacy = { ...fifth, run_id: (await import('node:crypto')).randomUUID() };
      remember(legacy);
      await client.evaluate(`localStorage.setItem(${JSON.stringify(resultsKey)}, JSON.stringify([...${localRuns}, ${JSON.stringify(legacy)}]));
        localStorage.setItem(${JSON.stringify(pendingKey)}, JSON.stringify([${JSON.stringify(legacy)}]));`);
      await client.send('Page.reload', { ignoreCache: true });
      await client.until(`window.__JUMPBUGI__?.phase==='ready'`, 30000);
      await client.until(`${state}.rejectedCount===1 && ${state}.retryableCount===0`, 12000);
      assert.equal(server.runAttempts.get(legacy.run_id), 1);
      assert.equal(server.analysis.has(legacy.run_id), false);
      assert.deepEqual(await client.evaluate(queue), [legacy]);
      assert.equal(await client.evaluate(hasInternalMessage), false);
      await client.screenshot('permanent-local-record');
      await client.until(`${state}.state!=='syncing' && ${state}.state!=='idle'`);
      await client.evaluate(`document.querySelector('#server-retry-button').click()`);
      await client.until(`${state}.state!=='syncing'`);
      await delay(100);
      assert.equal(server.runAttempts.get(legacy.run_id), 1, 'Manual refresh does not resubmit a permanent rejection');
      assert.equal(await client.evaluate(statusText), '',
        'A healthy manual refresh clears the old failure notice while keeping rejected history');
      const boardRequests = result.board_requests;
      await client.send('Page.reload', { ignoreCache: true });
      await client.until(`window.__JUMPBUGI__?.phase==='ready' && ${state}.rejectedCount===1 && ${state}.retryableCount===0 && ${state}.state!=='syncing' && ${state}.state!=='idle'`, 30000);
      await waitNode(() => result.board_requests > boardRequests);
      await delay(5500);
      assert.equal(server.runAttempts.get(legacy.run_id), 1, 'Reload and the initial retry window do not resubmit the permanent rejection');
      assert.equal(await client.evaluate(statusText), '',
        'Reload with preserved rejected history has no healthy-connection status notice');
      assert.deepEqual(await client.evaluate(queue), [legacy]);
      assert.equal(await client.evaluate(`${localRuns}.some(run=>run.run_id===${JSON.stringify(legacy.run_id)})`), true);
      result.checks.push('A restored unmarked missing-start legacy fixture keeps its original queue/status across refresh/reload, with no analysis reclassification or retry loop');

      result.stage = 'new valid round is not blocked by permanent history';
      await playStart(client, browser, server);
      const sixth = await finishRun(client, 6); remember(sixth);
      await assertSaved(client, server, sixth);
      assert.equal(server.runAttempts.get(legacy.run_id), 1);
      assert.equal(await client.evaluate(`${state}.rejectedCount`), 1);
      assert.deepEqual(await client.evaluate(queue), [legacy]);
      assert.equal(await client.evaluate(`${localRuns}.length`), 7);
      assert.equal(server.runs.size, 5);
      assert.ok([...server.insertions.values()].every(value => value === 1));
      assert.equal(await client.evaluate(hasInternalMessage), false);
      assert.equal(await client.evaluate(statusText), '',
        'A newly saved valid round leaves no stale failure notice from rejected history');
      assert.equal(await client.evaluate(`document.documentElement.scrollWidth<=innerWidth`), true);
      await client.screenshot('recovered-with-preserved-history');
      result.checks.push('A subsequent valid result still saves and refreshes ranking while rejected historical data remains intact');

      result.stage = 'new offline user and unverified result persist across full browser restart';
      const previousBoard = bestBoard(server);
      await client.setOnline(false);
      await client.evaluate(`document.querySelector('#nickname-edit-button').click();
        document.querySelector('#nickname-input').value='오프부기';
        document.querySelector('#nickname-form').requestSubmit();`);
      const offlineUser = await client.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(identityKey)}))`);
      assert.notEqual(offlineUser.player_id, replacement.player_id);
      assert.notEqual(offlineUser.player_id, identity.player_id);
      assert.equal(await client.evaluate(`document.querySelector('#ranking-best').textContent`), '기록 없음');
      await playStart(client, browser, server, false);
      const seventh = await finishRun(client, 7); remember(seventh);
      assert.equal(seventh.player_id, offlineUser.player_id);
      assert.equal(seventh.nickname, '오프부기');
      assert.deepEqual(await client.evaluate(queue), [legacy, seventh]);
      await client.close(); client = null;
      client = await connect(browser, result, server);
      await client.send('Page.navigate', { url: pages.href });
      await client.until(`window.__JUMPBUGI__?.phase==='ready' && ${state}.offline`, 30000);
      assert.deepEqual(await client.evaluate(`JSON.parse(localStorage.getItem(${JSON.stringify(identityKey)}))`), offlineUser);
      assert.equal(await client.evaluate(`JSON.parse(localStorage.getItem('jumpbugi.web.v1.browser-id'))`), browserId);
      assert.deepEqual(await client.evaluate(queue), [legacy, seventh]);
      const reconnect = server.events.length;
      await client.setOnline(true);
      await client.until(`${healthy} && ${state}.rejectedCount===1`);
      await assertAnalysisSaved(client, server, seventh);
      const events = server.events.slice(reconnect);
      assert.ok(events.findIndex(event => event.path === '/api/players' && event.nickname === '오프부기')
        < events.findIndex(event => event.path === '/api/runs'), 'New registration precedes the offline result submission');
      assert.equal(server.runs.has(seventh.run_id), false);
      assert.equal(server.starts.has(seventh.run_id), false);
      assert.equal(server.runAttempts.get(seventh.run_id), 1);
      assert.deepEqual(await client.evaluate(queue), [legacy]);
      assert.deepEqual(server.analysis.get(seventh.run_id), seventh);
      assert.deepEqual(bestBoard(server), previousBoard, 'A/B rankings are unchanged by the new offline user');
      assert.equal(server.players.get(identity.player_id).nickname, identity.nickname);
      assert.equal(server.players.get(replacement.player_id).nickname, currentNickname);
      assert.equal(await client.evaluate(`document.documentElement.scrollWidth<=innerWidth`), true);
      await client.screenshot('separate-offline-user');
      result.checks.push('A fully offline new UUID/result survive browser exit/reopen; registration precedes analysis upload, original owner stays intact and prior official rankings stay unchanged');
      assert.deepEqual(result.errors, []);
      result.mock_saved_rows = server.runs.size;
      result.mock_analysis_rows = server.analysis.size;
      result.mock_permanent_records = 1;
      result.profile_restarts = 2;
      result.stage = 'passed';
    } catch (error) {
      result.failure = error.message;
      result.failure_state = await client?.evaluate(`({phase:window.__JUMPBUGI__?.phase,
        server:window.__JUMPBUGI__?.server,
        status:document.querySelector('#ranking-status')?.textContent})`).catch(() => null);
      throw error;
    } finally {
      if (client) await client.close();
    }
  }
  report.passed = true;
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  report.finished_at = new Date().toISOString();
  const destination = path.join(output, 'report.json');
  await writeFile(destination, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, report_path: destination,
    production_writes: report.production_writes, live_requests: report.live_requests,
    browsers: report.browsers.map(item => ({ name: item.name, stage: item.stage,
      checks: item.checks.length, mock_saved_rows: item.mock_saved_rows })), errors: report.errors }, null, 2));
}
