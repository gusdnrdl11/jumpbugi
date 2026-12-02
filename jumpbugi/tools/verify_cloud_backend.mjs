// Staged cloud-mode integration: real Chrome/Edge security at the Pages origin,
// local candidate web files and a LOCAL public-mode API + disposable DB schema.
// Default: no request is continued to the live API. No TLS bypass flags are used.
// --candidate-live-approved: candidate assets + real Oracle API (test writes).
// --live-approved: published Pages + real Oracle API (test writes).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const project = fileURLToPath(new URL('../', import.meta.url));
const webRoot = path.join(project, 'web');
const target = new URL('https://gusdnrdl11.github.io/jumpbugi/');
const cloudOrigin = 'https://140.83.82.104';
const live = process.argv.includes('--live-approved');
const candidateLive = process.argv.includes('--candidate-live-approved');
assert.ok(!(live && candidateLive));
const realApi = live || candidateLive;
const bridge = new URL(realApi ? cloudOrigin : (process.argv[2] ?? 'http://127.0.0.1:8001'));
if (!realApi) {
  assert.equal(bridge.protocol, 'http:');
  assert.equal(bridge.hostname, '127.0.0.1', 'The API bridge must be local unless live mode is explicitly selected');
  assert.ok(bridge.port && bridge.port !== '8000', 'Use a separately prepared disposable public API port');
}
assert.equal(bridge.pathname, '/');
const runTag = `${Date.now()}-${process.pid}`;
const output = path.join(webRoot, '.qa', 'cloud-backend', runTag);
await mkdir(output, { recursive: true });
const report = { run_tag: runTag, started_at: new Date().toISOString(),
  staged: !live, production_deployed: live, real_api: realApi, pages_origin: target.origin,
  api_bridge: bridge.origin, passed: false, browsers: [], errors: [] };
const browsers = [
  { name: 'Chrome', paths: [process.env.CHROME_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'] },
  { name: 'Edge', paths: [process.env.EDGE_PATH, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'] },
  { name: 'Chrome mobile emulation', mobile: true, paths: [process.env.CHROME_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'] },
];
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

async function connect(browser, result) {
  const executable = browser.paths.find(value => value && existsSync(value));
  assert.ok(executable, `${browser.name} executable not found`);
  const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-background-timer-throttling',
    '--remote-debugging-port=0', `--user-data-dir=${path.join(output, browser.name.toLowerCase() + '-profile')}`, 'about:blank'];
  const child = spawn(executable, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let socket, sessionId, nextId = 0, stderr = '';
  const pending = new Map();
  const jobs = new Set();
  const send = (method, params = {}, session = sessionId) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 15000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
  });
  const close = async () => {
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
      const timer = setTimeout(() => reject(new Error(`${browser.name} CDP startup timed out`)), 20000);
      child.once('error', () => { clearTimeout(timer); reject(new Error(`${browser.name} launch failed`)); });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`${browser.name} exited ${code}`)); });
      child.stderr.on('data', chunk => {
        stderr = (stderr + chunk.toString()).slice(-8000);
        const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
    });
    socket = new WebSocket(endpoint);

    const fulfill = async (requestId, status, body, headers = []) => {
      await send('Fetch.fulfillRequest', { requestId, responseCode: status,
        responseHeaders: headers, body: Buffer.from(body).toString('base64') });
    };
    const intercept = async event => {
      const { requestId, request } = event;
      const url = new URL(request.url);
      try {
        if (url.origin === target.origin) {
          if (!url.pathname.startsWith('/jumpbugi/')) {
            await fulfill(requestId, 404, 'Not found'); return;
          }
          if (live) {
            result.asset_requests++;
            await send('Fetch.continueRequest', { requestId });
            return;
          }
          const relative = decodeURIComponent(url.pathname.slice('/jumpbugi/'.length)) || 'index.html';
          const filename = path.resolve(webRoot, relative);
          if (!filename.startsWith(webRoot + path.sep)) throw new Error('Invalid staged asset path');
          const body = await readFile(filename);
          await fulfill(requestId, 200, body, [
            { name: 'Content-Type', value: mime[path.extname(filename)] ?? 'application/octet-stream' },
            { name: 'Cache-Control', value: 'no-store' },
          ]);
          result.asset_requests++;
          return;
        }
        if (url.origin === cloudOrigin) {
          assert.ok(/^\/api\/(health|players|run-start|runs|leaderboard)$/.test(url.pathname));
          assert.ok(['GET', 'POST', 'OPTIONS'].includes(request.method));
          if (realApi) {
            // The browser performs TLS and CORS itself; credentials never leave it.
            await send('Fetch.continueRequest', { requestId });
            return;
          }
          const headers = { Origin: target.origin };
          for (const [key, value] of Object.entries(request.headers)) {
            if (['authorization', 'content-type', 'accept', 'access-control-request-method',
              'access-control-request-headers'].includes(key.toLowerCase())) headers[key] = value;
          }
          const localUrl = new URL(url.pathname + url.search, bridge);
          assert.equal(localUrl.origin, bridge.origin);
          const response = await fetch(localUrl, { method: request.method, headers,
            ...(request.postData === undefined ? {} : { body: request.postData }),
            redirect: 'error', signal: AbortSignal.timeout(10000) });
          const body = Buffer.from(await response.arrayBuffer());
          const responseHeaders = [...response.headers].filter(([key]) =>
            !['content-length', 'content-encoding', 'transfer-encoding', 'connection', 'set-cookie'].includes(key))
            .map(([name, value]) => ({ name, value }));
          // Record route/status only; never headers, request bodies, bearer or hashes.
          result.api_requests.push({ path: url.pathname, method: request.method,
            status: response.status, allowed_origin: response.headers.get('access-control-allow-origin') });
          await fulfill(requestId, response.status, body, responseHeaders);
          return;
        }
        // Unexpected origins are blocked in every mode.
        result.blocked_requests++;
        await send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
      } catch {
        result.errors.push('Staged request interception failed for ' + url.pathname);
        await send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
      }
    };

    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const item = pending.get(message.id);
        if (!item) return;
        pending.delete(message.id); clearTimeout(item.timer);
        if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result ?? {});
      } else if (message.method === 'Fetch.requestPaused') {
        const job = intercept(message.params);
        jobs.add(job); job.finally(() => jobs.delete(job)).catch(() => {});
      } else if (message.method === 'Runtime.exceptionThrown') {
        result.errors.push('Browser runtime exception: ' + message.params.exceptionDetails.text);
      } else if (realApi && message.method === 'Network.responseReceived') {
        const response = message.params.response;
        const address = new URL(response.url);
        if (address.origin === cloudOrigin) {
          const originHeader = Object.entries(response.headers).find(([key]) => key.toLowerCase() === 'access-control-allow-origin');
          result.api_requests.push({ path: address.pathname, method: message.params.type === 'Preflight' ? 'OPTIONS' : 'response',
            status: response.status, allowed_origin: originHeader?.[1] ?? null });
        }
      }
    });
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', () => reject(new Error('Browser CDP connection failed')), { once: true });
    });
    result.version = (await send('Browser.getVersion', {}, null)).product;
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, null);
    ({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }, null));
    await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Network.setBypassServiceWorker', { bypass: true });
    await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    await send('Emulation.setDeviceMetricsOverride', { width: browser.mobile ? 390 : 1280,
      height: browser.mobile ? 844 : 900, deviceScaleFactor: 1, mobile: Boolean(browser.mobile) });
    await send('Emulation.setTouchEmulationEnabled', { enabled: Boolean(browser.mobile) });
    await send('Page.bringToFront');
    const evaluate = async expression => {
      const response = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (response.exceptionDetails) throw new Error('Browser evaluation failed: ' + response.exceptionDetails.text);
      return response.result.value;
    };
    const until = async (expression, timeout = 20000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        const value = await evaluate(expression);
        if (value) return value;
        await delay(100);
      }
      throw new Error('Browser condition timed out: ' + expression);
    };
    return { send, evaluate, until, close };
  } catch (error) { await close(); throw error; }
}

// The credential stays entirely inside the browser. CDP returns only status/data.
const credentialExpression = `localStorage.getItem('jumpbugi.web.v1.api-credential.' + encodeURIComponent(${JSON.stringify(cloudOrigin)}) + '.' + JSON.parse(localStorage.getItem('jumpbugi.web.v1.identity')).player_id)`;
async function browserApi(client, route, method = 'GET', body, authenticated = true, ownerPlayerId) {
  const credential = ownerPlayerId === undefined ? credentialExpression
    : `localStorage.getItem('jumpbugi.web.v1.api-credential.' + encodeURIComponent(${JSON.stringify(cloudOrigin)}) + '.' + ${JSON.stringify(ownerPlayerId)})`;
  return client.evaluate(`(async () => {
    const headers = {};
    ${authenticated ? `headers.Authorization = 'Bearer ' + (${credential});` : ''}
    ${body === undefined ? '' : `headers['Content-Type'] = 'application/json';`}
    const response = await fetch(${JSON.stringify(cloudOrigin + route)}, {method:${JSON.stringify(method)},
      headers, credentials:'omit', cache:'no-store', redirect:'error',
      ${body === undefined ? '' : `body:JSON.stringify(${JSON.stringify(body)}),`}
    });
    return {status:response.status, body:await response.json()};
  })()`);
}

try {
  const health = await fetch(new URL('/api/health', bridge), { signal: AbortSignal.timeout(5000) });
  assert.equal(health.status, 200, 'Prepare a public-mode API and disposable schema first');
  for (const browser of browsers) {
    const result = { name: browser.name, checks: [], api_requests: [], asset_requests: 0,
      blocked_requests: 0, errors: [], stage: 'launch' };
    report.browsers.push(result);
    const client = await connect(browser, result);
    try {
      result.stage = 'Pages-origin candidate assets and public registration';
      await client.send('Page.navigate', { url: target.href });
      await client.until(`window.__JUMPBUGI__?.phase === 'ready'`, 30000);
      await client.until(`window.__JUMPBUGI__.server.state === 'saved'`);
      assert.equal(await client.evaluate(`document.documentElement.scrollWidth <= innerWidth`), true, 'No horizontal overflow');
      assert.equal(await client.evaluate(`document.querySelector('.beta-notice details') !== null`), true, 'Collection notice present');
      await client.evaluate(`document.querySelector('.beta-notice details').open = true`);
      assert.equal(await client.evaluate(`document.documentElement.scrollWidth <= innerWidth`), true, 'Expanded notice fits viewport');
      await client.evaluate(`document.querySelector('.beta-notice details').open = false`);
      assert.deepEqual(await client.evaluate(`({origin:location.origin, secure:isSecureContext, cloud:window.__JUMPBUGI__.server.cloud})`),
        { origin: target.origin, secure: true, cloud: true });
      const identity = await client.evaluate(`JSON.parse(localStorage.getItem('jumpbugi.web.v1.identity'))`);
      const browserId = await client.evaluate(`JSON.parse(localStorage.getItem('jumpbugi.web.v1.browser-id'))`);
      result.player_id = identity.player_id;
      await client.evaluate(`sessionStorage.setItem('__jumpbugi_qa_credential', ${credentialExpression})`);
      result.checks.push('Secure Pages origin loads candidate files and registers through browser CORS');
      result.stage = 'natural gameplay and server save';
      const point = await client.evaluate(`(() => {const r=document.querySelector('#start-button').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
      if (browser.mobile) {
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', buttons: 1, clickCount: 1 });
        await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', buttons: 0, clickCount: 1 });
      }
      await client.until(`window.__JUMPBUGI__.phase === 'gameover'`, 30000);
      await client.until(`window.__JUMPBUGI__.server.state === 'saved' && window.__JUMPBUGI__.server.pendingCount === 0`);
      const runs = await client.evaluate(`JSON.parse(localStorage.getItem('jumpbugi.web.v1.results'))`);
      assert.equal(runs.length, 1);
      const run = runs[0];
      assert.equal(run.player_id, identity.player_id);
      result.run_id = run.run_id;
      result.submitted_run = run;
      result.checks.push('Actual start click and unmodified engine natural collision save one run');
      const historyRoute = `/api/runs?player_id=${encodeURIComponent(identity.player_id)}&limit=50`;
      const history = await browserApi(client, historyRoute);
      assert.equal(history.status, 200);
      assert.equal(history.body.items.filter(item => item.run_id === run.run_id).length, 1);
      assert.equal(history.body.items.find(item => item.run_id === run.run_id).score, run.score);
      assert.equal((await browserApi(client, historyRoute, 'GET', undefined, false)).status, 401);
      assert.equal((await browserApi(client, '/api/runs', 'POST', run)).status, 200);
      result.checks.push('Owner history works, missing bearer returns401, identical retry returns200');
      result.stage = 'nickname change and same-profile reload';
      await client.evaluate(`document.querySelector('#nickname-edit-button').click();
        document.querySelector('#nickname-input').value='검증부기';
        document.querySelector('#nickname-form').requestSubmit();`);
      await client.until(`window.__JUMPBUGI__.server.state === 'saved' && window.__JUMPBUGI__.server.registeredNickname === '검증부기'`);
      result.expected_current_nickname = identity.nickname;
      const changed = await client.evaluate(`JSON.parse(localStorage.getItem('jumpbugi.web.v1.identity'))`);
      assert.notEqual(changed.player_id, identity.player_id);
      assert.equal(changed.nickname, '검증부기');
      assert.equal(await client.evaluate(`document.querySelector('#ranking-best').textContent`), '기록 없음');
      await client.evaluate(`sessionStorage.setItem('__jumpbugi_qa_next_credential', ${credentialExpression})`);
      await client.send('Page.reload', { ignoreCache: true });
      await client.until(`window.__JUMPBUGI__?.phase === 'ready'`, 30000);
      await client.until(`window.__JUMPBUGI__.server.state === 'saved'`);
      assert.equal(await client.evaluate(`(${credentialExpression}) === sessionStorage.getItem('__jumpbugi_qa_next_credential')`), true);
      assert.equal(await client.evaluate(`(${credentialExpression}) !== sessionStorage.getItem('__jumpbugi_qa_credential')`), true);
      await client.evaluate(`sessionStorage.removeItem('__jumpbugi_qa_credential'); sessionStorage.removeItem('__jumpbugi_qa_next_credential')`);
      assert.deepEqual(await client.evaluate(`JSON.parse(localStorage.getItem('jumpbugi.web.v1.identity'))`), changed);
      assert.equal(await client.evaluate(`JSON.parse(localStorage.getItem('jumpbugi.web.v1.browser-id'))`), browserId);
      const reloaded = await browserApi(client, historyRoute, 'GET', undefined, true, identity.player_id);
      assert.equal(reloaded.status, 200);
      const stored = reloaded.body.items.filter(item => item.run_id === run.run_id);
      assert.equal(stored.length, 1);
      assert.equal(stored[0].nickname, identity.nickname);
      assert.equal(stored[0].score, run.score);
      const newHistoryRoute = `/api/runs?player_id=${encodeURIComponent(changed.player_id)}&limit=50`;
      assert.deepEqual((await browserApi(client, newHistoryRoute)).body.items, []);
      await client.evaluate(`document.querySelector('#start-button').click()`);
      await client.until(`window.__JUMPBUGI__.phase === 'gameover'`, 30000);
      await client.until(`window.__JUMPBUGI__.server.state === 'saved' && window.__JUMPBUGI__.server.pendingCount === 0`);
      const nextRun = await client.evaluate(`JSON.parse(localStorage.getItem('jumpbugi.web.v1.results')).at(-1)`);
      assert.equal(nextRun.player_id, changed.player_id);
      assert.equal(nextRun.nickname, changed.nickname);
      const newHistory = await browserApi(client, newHistoryRoute);
      assert.equal(newHistory.body.items.length, 1);
      assert.equal(newHistory.body.items[0].run_id, nextRun.run_id);
      result.next_player_id = changed.player_id;
      result.next_run_id = nextRun.run_id;
      result.next_submitted_run = nextRun;
      const leaderboard = await browserApi(client, '/api/leaderboard?limit=100');
      assert.equal(leaderboard.status, 200);
      assert.equal(leaderboard.body.items.find(item => item.player_id === identity.player_id)?.nickname, identity.nickname);
      assert.equal(leaderboard.body.items.find(item => item.player_id === changed.player_id)?.nickname, changed.nickname);
      result.checks.push('Stable browser ID, distinct UUIDs/tokens and reloaded B with no inherited history; natural B gameplay and A/B ranking/history remain separate');
      assert.ok(result.api_requests.some(item => item.method === 'OPTIONS' && item.status === 200), 'Browser must exercise genuine CORS preflight');
      assert.ok(result.api_requests.filter(item => item.method !== 'OPTIONS').every(item => item.allowed_origin === target.origin), 'API responses must use exact Pages Origin');
      assert.deepEqual(result.errors, []);
      result.stage = 'passed';
    } catch (error) {
      result.failure = error.message;
      result.failure_state = await client.evaluate(`({phase:window.__JUMPBUGI__?.phase,
        state:window.__JUMPBUGI__?.server.state, note:document.querySelector('#ranking-note')?.textContent})`).catch(() => null);
      throw error;
    } finally { await client.close(); }
  }
  assert.notEqual(report.browsers[0].player_id, report.browsers[1].player_id);
  assert.notEqual(report.browsers[0].run_id, report.browsers[1].run_id);
  report.passed = true;
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  report.finished_at = new Date().toISOString();
  const destination = path.join(output, 'report.json');
  await writeFile(destination, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, staged: !live, real_api: realApi, report_path: destination,
    browsers: report.browsers.map(item => ({ name: item.name, stage: item.stage,
      player_id: item.player_id, run_id: item.run_id })), errors: report.errors }, null, 2));
}
