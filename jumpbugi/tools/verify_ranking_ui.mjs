// Default: isolated UI verification, with every HTTP request mocked or blocked.
// --live-read-only: load published Pages assets and GET the real leaderboard.
// All other API calls remain mocked, including every possible production write.
// Usage: node tools/verify_ranking_ui.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const project = fileURLToPath(new URL('../', import.meta.url));
const webRoot = path.join(project, 'web');
const pages = new URL('https://gusdnrdl11.github.io/jumpbugi/');
const apiOrigin = 'https://140.83.82.104';
const liveReadOnly = process.argv.includes('--live-read-only');
assert.ok(process.argv.slice(2).every(value => value === '--live-read-only'), 'Unknown verification option');
const expectedRelease = (await readFile(path.join(webRoot, 'index.html'), 'utf8'))
  .match(/<meta name="jumpbugi-release" content="([^"]+)">/)?.[1];
assert.ok(expectedRelease, 'Candidate declares its release marker');
const runTag = `${Date.now()}-${process.pid}`;
const output = path.join(webRoot, '.qa', 'ranking-ui', runTag);
await mkdir(output, { recursive: true });
const report = { run_tag: runTag, started_at: new Date().toISOString(), passed: false,
  isolated: true, mode: liveReadOnly ? 'live-read-only' : 'local-mocked',
  live_requests: 0, production_writes: 0, real_mobile_device: false, browsers: [], errors: [] };
const chromePaths = [process.env.CHROME_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'];
const browsers = [
  { name: 'Chrome desktop', paths: chromePaths, width: 1280, height: 900 },
  { name: 'Edge desktop', paths: [process.env.EDGE_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'], width: 1280, height: 900 },
  { name: 'Chrome mobile emulation', paths: chromePaths, width: 390, height: 844, mobile: true },
  { name: 'Chrome compact desktop', paths: chromePaths, width: 1024, height: 768 },
];
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const identity = { player_id: '11111111-1111-4111-8111-111111111111', nickname: '로컬잔상' };
const localResult = { ...identity, run_id: '22222222-2222-4222-8222-222222222222',
  score: 999999, survival_time: 999, played_at: '2026-11-28T20:00:00.000Z',
  game_version: '0.1.0', death_obstacle: null, max_speed: 1, device_type: 'desktop' };
const boardA = Array.from({ length: 5 }, (_, index) => ({ nickname: `서버부기${index + 1}`,
  score: 500 - index * 50, survival_time: 40 - index,
  player_id: `33333333-3333-4333-8333-33333333333${index}` }));
const boardB = [{ nickname: '갱신부기', score: 600, survival_time: 45 },
  { nickname: '다음부기', score: 550, survival_time: 43 }];

const preload = `(() => {
  if (location.origin !== ${JSON.stringify(pages.origin)}) return;
  localStorage.setItem('jumpbugi.web.v1.identity', ${JSON.stringify(JSON.stringify(identity))});
  localStorage.setItem('jumpbugi.web.v1.results', ${JSON.stringify(JSON.stringify([localResult]))});
  localStorage.removeItem('jumpbugi.web.v1.pending');
  localStorage.removeItem('jumpbugi.web.v1.cloud-pending');
  const probe = window.__RANK_UI_PROBE__ = {localFlash:false, changes:0, generation:Math.random().toString(36)};
  const localNamePattern = ${liveReadOnly ? '/로컬잔상/' : '/로컬잔상|TestCat/'};
  new MutationObserver(records => {
    for (const record of records) {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (target?.id === 'ranking-list' || target?.closest?.('#ranking-list')) {
        probe.changes++;
        if ([...record.addedNodes].some(node => localNamePattern.test(node.textContent || '')))
          probe.localFlash = true;
      }
    }
    if (localNamePattern.test(document.querySelector('#ranking-list')?.textContent || ''))
      probe.localFlash = true;
  }).observe(document, {subtree:true, childList:true, characterData:true});
})();`;

async function connect(browser, result) {
  const executable = browser.paths.find(value => value && existsSync(value));
  assert.ok(executable, `${browser.name} executable not found`);
  const label = browser.name.toLowerCase().replaceAll(' ', '-');
  const child = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--disable-background-networking',
    '--disable-background-timer-throttling', '--remote-debugging-port=0',
    `--user-data-dir=${path.join(output, label + '-profile')}`, 'about:blank'],
  { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let socket, sessionId, nextId = 0, stderr = '';
  const pending = new Map(), jobs = new Set(), held = new Set();
  let mode = liveReadOnly ? 'live' : 'hold', items = boardA;
  const liveResponses = new Map();
  let liveBoardResponseId;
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
        assert.equal(request.method, 'GET', 'Published static assets are read only');
        if (liveReadOnly) {
          result.asset_requests++;
          report.live_requests++;
          await send('Fetch.continueRequest', { requestId });
          return;
        }
        const relative = decodeURIComponent(address.pathname.slice('/jumpbugi/'.length)) || 'index.html';
        const filename = path.resolve(webRoot, relative);
        assert.ok(filename.startsWith(webRoot + path.sep), 'Candidate path stays inside web/');
        await fulfill(requestId, 200, await readFile(filename), mime[path.extname(filename)] ?? 'application/octet-stream');
        result.asset_requests++;
      } else if (address.origin === apiOrigin && address.pathname.startsWith('/api/')) {
        // Record route/method only. Never record headers, credentials or bodies.
        result.api_requests.push({ path: address.pathname, method: request.method });
        if (request.method === 'OPTIONS') return fulfill(requestId, 204, '', 'application/json', true);
        if (address.pathname === '/api/players' && request.method === 'POST') {
          const supplied = JSON.parse(request.postData);
          return fulfill(requestId, 200, { player_id: supplied.player_id, nickname: supplied.nickname }, 'application/json', true);
        }
        if (address.pathname === '/api/health' && request.method === 'GET')
          return fulfill(requestId, 200, { status: 'ok', database: 'ok', mode: 'public' }, 'application/json', true);
        if (address.pathname === '/api/leaderboard' && request.method === 'GET') {
          result.board_requests++;
          if (mode === 'live') {
            assert.ok(liveReadOnly, 'Live leaderboard requires read-only mode');
            report.live_requests++;
            return send('Fetch.continueRequest', { requestId });
          }
          if (mode === 'hold') { held.add(requestId); return; }
          return fulfill(requestId, mode === 'error' ? 503 : 200,
            mode === 'error' ? { detail: 'Simulated UI-only unavailable response' } : { items }, 'application/json', true);
        }
        result.unexpected_api_requests++;
        await fulfill(requestId, 404, { detail: 'UI test does not permit gameplay API requests' }, 'application/json', true);
      } else {
        result.blocked_requests++;
        await send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
      }
    } catch {
      result.errors.push('Mock interception failed: ' + address.pathname);
      await send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
    }
  };
  const close = async () => {
    for (const requestId of held) await send('Fetch.failRequest', { requestId, errorReason: 'Aborted' }).catch(() => {});
    held.clear();
    if (socket?.readyState === WebSocket.OPEN) {
      await Promise.race([send('Browser.close', {}, null).catch(() => {}), delay(1000)]);
      socket.close();
    }
    for (const item of pending.values()) { clearTimeout(item.timer); item.reject(new Error('Browser closed')); }
    pending.clear();
    if (child.exitCode === null) child.kill();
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
      } else if (liveReadOnly && message.method === 'Network.responseReceived') {
        const response = message.params.response;
        const address = new URL(response.url);
        if (address.origin === pages.origin && address.pathname.startsWith('/jumpbugi/')) {
          liveResponses.set(message.params.requestId, { path: address.pathname,
            status: response.status, mime: response.mimeType, release_version: address.searchParams.get('v') });
        } else if (address.origin === apiOrigin && address.pathname === '/api/leaderboard' && mode === 'live') {
          const allowedOrigin = Object.entries(response.headers).find(([key]) => key.toLowerCase() === 'access-control-allow-origin');
          result.live_leaderboard = { status: response.status, allowed_origin: allowedOrigin?.[1] ?? null };
          liveBoardResponseId = message.params.requestId;
        }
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
    // A new profile guarantees the first live load is cold; allow it to populate
    // the cache before the following warm reload. Mock-only runs bypass caching.
    await send('Network.setCacheDisabled', { cacheDisabled: !liveReadOnly });
    await send('Network.setBypassServiceWorker', { bypass: true });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    await send('Page.addScriptToEvaluateOnNewDocument', { source: preload });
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
        await delay(60);
      }
      throw new Error('Browser condition timed out: ' + expression);
    };
    const release = async (nextItems = items, status = 200) => {
      const waiting = [...held]; held.clear();
      await Promise.all(waiting.map(requestId => fulfill(requestId, status,
        status === 200 ? { items: nextItems } : { detail: 'Simulated UI-only failure' }, 'application/json', true).catch(() => {})));
    };
    const screenshot = async name => {
      const size = await evaluate(`({width:innerWidth,height:Math.max(innerHeight,document.documentElement.scrollHeight)})`);
      const capture = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
        clip: { x: 0, y: 0, ...size, scale: 1 } });
      const file = label + '-' + name + '.png';
      await writeFile(path.join(output, file), Buffer.from(capture.data, 'base64'));
      result.screenshots.push(file);
    };
    const verifyLiveAssets = async () => {
      const checked = [];
      for (const [requestId, item] of liveResponses) {
        assert.equal(item.status, 200, `Published asset status: ${item.path}`);
        if (!/\.(?:js|css)$/.test(item.path) && item.path !== pages.pathname) continue;
        const response = await send('Network.getResponseBody', { requestId });
        const body = response.base64Encoded ? Buffer.from(response.body, 'base64').toString('utf8') : response.body;
        const relative = decodeURIComponent(item.path.slice(pages.pathname.length)) || 'index.html';
        const filename = path.resolve(webRoot, relative);
        assert.ok(filename.startsWith(webRoot + path.sep), 'Published asset path stays inside web/');
        const localBody = await readFile(filename, 'utf8');
        const hash = value => createHash('sha256').update(value.replaceAll('\r\n', '\n')).digest('hex');
        const same = hash(body) === hash(localBody);
        checked.push({ path: item.path, status: item.status, sha256: hash(body),
          release_version: item.release_version, local_candidate_matches: same });
        assert.equal(same, true, `Published asset differs from candidate: ${relative}`);
      }
      assert.ok(checked.some(item => item.path.endsWith('/src/app.js')), 'Published app module was loaded');
      assert.ok(checked.some(item => item.path.endsWith('/style.css')), 'Published stylesheet was loaded');
      for (const file of ['/style.css', '/src/app.js', '/src/api.js'])
        assert.ok(checked.some(item => item.path.endsWith(file) && item.release_version === expectedRelease),
          `Published asset uses release query: ${file}`);
      result.live_assets = checked;
      liveResponses.clear();
    };
    const verifyLiveLeaderboard = async () => {
      assert.equal(result.live_leaderboard?.status, 200, 'Real leaderboard GET succeeds');
      assert.equal(result.live_leaderboard?.allowed_origin, pages.origin, 'Real leaderboard permits the Pages origin');
      assert.ok(liveBoardResponseId, 'Real leaderboard response was observed');
      const response = await send('Network.getResponseBody', { requestId: liveBoardResponseId });
      const body = response.base64Encoded ? Buffer.from(response.body, 'base64').toString('utf8') : response.body;
      const board = JSON.parse(body);
      assert.ok(Array.isArray(board.items), 'Real leaderboard response contains items');
      const rows = board.items.slice(0, 5).map(item => {
        const seconds = Math.floor(Math.max(0, item.survival_time));
        return { name: item.nickname, score: item.score.toLocaleString('ko-KR'),
          time: `달린 시간 ${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}` };
      });
      // Compare inside the isolated page; keep names and scores out of reports.
      const matches = await evaluate(`(() => {
        const actual = [...document.querySelectorAll('#ranking-list li:not(.ranking-empty)')].map(row => ({
          name:row.querySelector('.rank-name strong')?.textContent,
          score:row.querySelector('.rank-score')?.textContent,
          time:row.querySelector('.rank-name span')?.textContent}));
        return JSON.stringify(actual)===JSON.stringify(${JSON.stringify(rows)});
      })()`);
      assert.equal(matches, true, 'Rendered ranking order and fields match the actual leaderboard response');
      result.live_leaderboard.dom_matches_response = true;
      result.live_leaderboard.rows_checked = rows.length;
    };
    return { send, evaluate, until, release, screenshot, close, verifyLiveAssets, verifyLiveLeaderboard,
      setMode(next, nextItems = items) { mode = next; items = nextItems; },
      heldCount() { return held.size; } };
  } catch (error) { await close(); throw error; }
}

const geometry = `(() => { const rect = selector => {
  const r=document.querySelector(selector).getBoundingClientRect();return {top:r.top,width:r.width,height:r.height};
}; return {card:rect('.ranking-card'),list:rect('#ranking-list'),record:rect('.my-record'),game:rect('.game-card')}; })()`;
const stateIs = state => `window.__JUMPBUGI__?.server.state === ${JSON.stringify(state)}`;
const noFlash = `window.__RANK_UI_PROBE__?.localFlash === false`;
const clickRetry = `document.querySelector('#server-retry-button').focus({preventScroll:true}); document.querySelector('#server-retry-button').click()`;
function assertGeometry(before, after, label) {
  for (const selector of ['card', 'list', 'record', 'game']) {
    for (const dimension of selector === 'record' ? ['top'] : ['top', 'width', 'height']) {
      assert.ok(Math.abs(before[selector][dimension] - after[selector][dimension]) <= 2,
        `${label}: ${selector}.${dimension} changed from ${before[selector][dimension]} to ${after[selector][dimension]}`);
    }
  }
}

try {
  for (const browser of browsers) {
    const result = { name: browser.name, checks: [], screenshots: [], errors: [],
      api_requests: [], board_requests: 0, asset_requests: 0, blocked_requests: 0,
      unexpected_api_requests: 0, stage: 'launch' };
    report.browsers.push(result);
    const client = await connect(browser, result);
    const ev = client.evaluate;
    try {
      if (liveReadOnly) {
        result.stage = 'published assets and read-only leaderboard';
        await client.send('Page.navigate', { url: pages.href });
        await client.until(stateIs('saved'));
        assert.equal(await ev(`document.querySelector('meta[name="jumpbugi-release"]')?.content`), expectedRelease,
          'Published release marker matches the candidate');
        await client.verifyLiveLeaderboard();
        assert.equal(await ev(noFlash), true, 'Local records do not flash while loading the published leaderboard');
        await client.verifyLiveAssets();
        result.checks.push('Published Pages loads matching HTML/CSS/JS and real leaderboard through browser TLS/CORS; writes stay mocked');
        await client.send('Network.setCacheDisabled', { cacheDisabled: false });
        const coldGeneration = await ev('window.__RANK_UI_PROBE__.generation');
        await client.send('Page.reload', { ignoreCache: false });
        await client.until(`window.__RANK_UI_PROBE__?.generation !== ${JSON.stringify(coldGeneration)} && ${stateIs('saved')}`);
        assert.equal(await ev(`document.querySelector('meta[name="jumpbugi-release"]')?.content`), expectedRelease,
          'Warm reload retains the expected release marker');
        await client.verifyLiveLeaderboard();
        await client.verifyLiveAssets();
        result.checks.push('Warm cache reload retains the release marker and real leaderboard/DOM agreement');
        await client.send('Network.setCacheDisabled', { cacheDisabled: true });
        client.setMode('hold');
      }
      result.stage = 'delayed initial response';
      await client.send('Page.navigate', { url: pages.href });
      await client.until(`${stateIs('syncing')} && document.querySelectorAll('#ranking-list .ranking-skeleton').length === 5`);
      assert.equal(await ev(noFlash), true, 'Seeded local records never appear in server ranking');
      assert.equal(await ev(`document.querySelector('#ranking-list').getAttribute('aria-busy')`), 'true');
      assert.equal(await ev(`document.querySelector('#ranking-status').textContent.trim()`), '',
        'Loading uses skeletons without internal transmission status text');
      const loadingGeometry = await ev(geometry);
      await client.screenshot('initial-loading');
      await client.until(`document.querySelector('#ranking-list').children.length === 5`);
      client.setMode('success', boardA); await client.release(boardA);
      await client.until(stateIs('saved'));
      assert.equal(await ev(`document.querySelector('#ranking-list .rank-name strong')?.textContent`), boardA[0].nickname);
      assertGeometry(loadingGeometry, await ev(geometry), 'initial response');
      result.checks.push('Initial slow response shows five skeletons, aria-busy and no local/demo record at any mutation');

      result.stage = 'cached refresh';
      await ev(`window.__rankRows = [...document.querySelector('#ranking-list').children];
        window.__retryNode = document.querySelector('#server-retry-button');
        document.querySelector('#ranking-list').scrollTop=20;
        window.__rankScroll=document.querySelector('#ranking-list').scrollTop;`);
      const savedGeometry = await ev(geometry);
      client.setMode('hold', boardB);
      await ev(clickRetry);
      await client.until(stateIs('syncing'));
      assert.equal(await ev(`window.__rankRows.every((row,i)=>document.querySelector('#ranking-list').children[i]===row)`), true);
      assert.equal(await ev(`document.querySelectorAll('#ranking-list .ranking-skeleton').length`), 0);
      assert.equal(await ev(`document.querySelector('#server-retry-button')===window.__retryNode`), true);
      assert.equal(await ev(`document.activeElement===window.__retryNode`), true);
      assert.equal(await ev(`window.__retryNode.getAttribute('aria-disabled')`), 'true');
      assert.equal(await ev(`document.querySelector('#ranking-list').scrollTop===window.__rankScroll`), true);
      assertGeometry(savedGeometry, await ev(geometry), 'refresh loading');
      await client.screenshot('refresh-loading');
      client.setMode('success', boardB); await client.release(boardB);
      await client.until(stateIs('saved'));
      assert.equal(await ev(`document.querySelector('#ranking-list .rank-name strong')?.textContent`), boardB[0].nickname);
      assert.equal(await ev(`document.activeElement===window.__retryNode`), true);
      assertGeometry(savedGeometry, await ev(geometry), 'short refreshed board');
      result.checks.push('Refresh keeps row/button nodes, keyboard focus, scroll and board geometry while awaiting data');

      result.stage = 'refresh error with cache and retry';
      await ev(`window.__rankRows=[...document.querySelector('#ranking-list').children]`);
      client.setMode('error'); await ev(clickRetry);
      await client.until(stateIs('error'));
      assert.equal(await ev(`window.__rankRows.every((row,i)=>document.querySelector('#ranking-list').children[i]===row)`), true);
      assert.equal(await ev(`document.querySelector('#ranking-list').getAttribute('aria-busy')`), 'false');
      assert.equal(await ev(`window.__retryNode.getAttribute('aria-disabled')`), 'false');
      assertGeometry(savedGeometry, await ev(geometry), 'cached failure');
      await client.screenshot('cached-error');
      client.setMode('success', boardA); await ev(clickRetry); await client.until(stateIs('saved'));
      result.checks.push('503 retains the last successful board, ends busy state and can retry successfully');

      result.stage = 'empty response';
      client.setMode('success', []); await ev(clickRetry); await client.until(stateIs('saved'));
      assert.equal(await ev(`document.querySelectorAll('#ranking-list .ranking-empty').length`), 1);
      assert.equal(await ev(noFlash), true);
      assertGeometry(savedGeometry, await ev(geometry), 'empty server board');
      result.checks.push('An empty successful server response displays an empty state without local fallback');

      result.stage = 'initial failure';
      client.setMode('error'); await client.send('Page.reload', { ignoreCache: true });
      await client.until(stateIs('error'));
      assert.equal(await ev(`document.querySelectorAll('#ranking-list .ranking-error').length`), 1);
      assert.equal(await ev(`document.querySelectorAll('#ranking-list .ranking-skeleton').length`), 0);
      assert.equal(await ev(noFlash), true);
      const errorGeometry = await ev(geometry);
      await client.screenshot('initial-error');
      client.setMode('hold', boardA); await ev(clickRetry);
      await client.until(`${stateIs('syncing')} && document.querySelectorAll('#ranking-list .ranking-skeleton').length===5`);
      assertGeometry(errorGeometry, await ev(geometry), 'initial failure retry');
      client.setMode('success', boardA); await client.release(boardA); await client.until(stateIs('saved'));
      result.checks.push('Initial failure presents an error row; retry restores initial skeletons then server rows');

      result.stage = 'real request timeout';
      client.setMode('hold'); await client.send('Page.reload', { ignoreCache: true });
      await client.until(`${stateIs('syncing')} && document.querySelectorAll('#ranking-list .ranking-skeleton').length===5`);
      const timeoutStart = Date.now();
      await client.until(stateIs('error'), 8500);
      result.timeout_wait_ms = Date.now() - timeoutStart;
      const timeoutNotice = await ev(`document.querySelector('#ranking-status').textContent.trim()
        || document.querySelector('#ranking-list .ranking-error')?.textContent.trim() || ''`);
      assert.ok(timeoutNotice.length > 0, 'A request timeout has a concise visible user notice');
      assert.doesNotMatch(timeoutNotice,
        /서버 검증|전송 대기|미전송|마지막 공동|닉네임 반영|갱신 중/);
      assert.equal(await ev(`document.querySelector('#ranking-list').getAttribute('aria-busy')`), 'false');
      assert.equal(await ev(`document.querySelectorAll('#ranking-list .ranking-skeleton').length`), 0);
      assert.equal(await ev(noFlash), true);
      await client.screenshot('timeout');
      // The timed-out interception may already have been cancelled by Chromium.
      await client.release(boardA);
      client.setMode('success', boardA); await ev(clickRetry); await client.until(stateIs('saved'));
      result.checks.push('The actual five-second AbortController timeout exits loading and successful retry remains possible');

      result.stage = 'BETA and nickname privacy';
      await client.until(`window.__JUMPBUGI__?.phase==='ready'`, 30000);
      assert.equal(await ev(`document.documentElement.scrollWidth<=innerWidth`), true);
      const noticeHeight = await ev(`document.querySelector('.beta-notice').getBoundingClientRect().height`);
      assert.ok(noticeHeight <= (browser.mobile ? 128 : 100), 'Collapsed BETA notice stays compact');
      await ev(`document.querySelector('.beta-notice details').open=true`);
      assert.match(await ev(`document.querySelector('.beta-notice details').textContent`), /수집|서버 전송/);
      assert.equal(await ev(`document.documentElement.scrollWidth<=innerWidth`), true);
      await ev(`document.querySelector('.beta-notice details').open=false; document.querySelector('#nickname-edit-button').click()`);
      assert.equal(await ev(`document.querySelector('#nickname-form').hidden`), false);
      assert.equal(await ev(`Boolean(document.querySelector('#nickname-privacy') && document.querySelector('#nickname-privacy').offsetParent!==null)`), true);
      assert.match(await ev(`document.querySelector('#nickname-privacy').textContent`), /실명|개인정보/);
      assert.match(await ev(`document.querySelector('#nickname-input').getAttribute('aria-describedby')`), /nickname-privacy/);
      await ev(`document.querySelector('#nickname-input').value='비개인닉네임'.repeat(4); document.querySelector('#nickname-form').requestSubmit()`);
      assert.ok(await ev(`document.querySelector('#nickname-error').textContent.trim().length>0`));
      assert.equal(await ev(`(() => {const card=document.querySelector('.ranking-card'), error=document.querySelector('#nickname-error');
        return /auto|scroll/.test(getComputedStyle(card).overflowY) || error.getBoundingClientRect().bottom<=card.getBoundingClientRect().bottom+1;})()`), true,
      'Expanded nickname advice and validation error are visible or reachable by the card scroll');
      await client.screenshot('nickname-privacy');
      await ev(`document.querySelector('#nickname-cancel-button').click()`);
      await client.send('Page.bringToFront');
      await ev(`document.querySelector('.beta-notice summary').focus({preventScroll:true})`);
      assert.equal(await ev(`document.activeElement===document.querySelector('.beta-notice summary')`), true,
        'Collection summary receives keyboard focus after the nickname editor closes');
      assert.equal(await ev(`document.hasFocus()`), true, 'The inspected page receives physical key events');
      await client.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter',
        windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r' });
      await client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter',
        windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
      await client.until(`document.querySelector('.beta-notice details').open===true`);
      assert.equal(await ev(`window.__JUMPBUGI__.phase`), 'ready', 'Summary Enter does not start the game');
      await ev(`document.querySelector('.beta-notice details').open=false`);
      await client.screenshot('final');
      result.checks.push('Compact BETA keeps detailed collection guidance; nickname privacy advice is visible in its editor');
      result.checks.push('Nickname validation error stays reachable in the short board; summary Enter toggles guidance without starting gameplay');
      result.checks.push('Portrait/desktop layouts have no horizontal overflow');
      if (liveReadOnly) {
        result.stage = 'final real leaderboard verification';
        client.setMode('live');
        await ev(clickRetry); await client.until(stateIs('saved'));
        await client.verifyLiveLeaderboard();
        assert.equal(await ev(noFlash), true);
        result.checks.push('Final real leaderboard GET matches the rendered order, names, scores and times without reporting user values');
      }
      assert.equal(result.unexpected_api_requests, 0, 'No gameplay writes are generated by UI checks');
      assert.deepEqual(result.errors, []);
      result.stage = 'passed';
    } catch (error) {
      result.failure = error.message;
      result.failure_state = await ev(`({phase:window.__JUMPBUGI__?.phase,state:window.__JUMPBUGI__?.server.state,
        skeletons:document.querySelectorAll('.ranking-skeleton').length,
        busy:document.querySelector('#ranking-list')?.getAttribute('aria-busy'),
        localFlash:window.__RANK_UI_PROBE__?.localFlash,
        detailsOpen:document.querySelector('.beta-notice details')?.open,
        activeTag:document.activeElement?.tagName,hasFocus:document.hasFocus()})`).catch(() => null);
      await client.screenshot('failure').catch(() => {});
      throw error;
    } finally { await client.close(); }
  }
  report.passed = true;
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  report.finished_at = new Date().toISOString();
  const destination = path.join(output, 'report.json');
  await writeFile(destination, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, isolated: true, mode: report.mode, live_requests: report.live_requests,
    production_writes: 0, report_path: destination,
    browsers: report.browsers.map(item => ({name:item.name,stage:item.stage,checks:item.checks.length})),
    errors: report.errors }, null, 2));
}
