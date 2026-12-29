// Native-media verification; every API request is fulfilled or blocked by CDP.
// Default assets are local; --live-static permits only published Pages static GETs.
// Usage: node tools/verify_audio_ui.mjs [--live-static] (Chrome/Edge are required.)
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const liveStatic = process.argv.includes('--live-static');
assert.ok(process.argv.slice(2).every(value => value === '--live-static'), 'Unknown verification option');
const project = fileURLToPath(new URL('../', import.meta.url));
const webRoot = path.join(project, 'web');
const pages = new URL('https://gusdnrdl11.github.io/jumpbugi/');
const apiOrigin = 'https://140.83.82.104';
const expectedRelease = (await readFile(path.join(webRoot, 'index.html'), 'utf8'))
  .match(/<meta name="jumpbugi-release" content="([^"]+)">/)?.[1];
assert.ok(expectedRelease, 'Candidate declares its release marker');
const identityKey = 'jumpbugi.web.v1.identity';
const resultsKey = 'jumpbugi.web.v1.results';
const mutedKey = 'jumpbugi.web.v1.sound-muted';
const identity = { player_id: '22222222-2222-4222-8222-222222222222', nickname: '소리부기' };
const fixture = { ...identity, run_id: '33333333-3333-4333-8333-333333333333',
  score: 0, survival_time: 0, played_at: '2026-01-01T00:00:00.000Z', game_version: '0.1.0',
  death_obstacle: null, max_speed: 1, device_type: 'desktop' };
const runTag = `${Date.now()}-${process.pid}`;
const output = path.join(webRoot, '.qa', 'audio-ui', runTag);
await mkdir(output, { recursive: true });
const report = { run_tag: runTag, started_at: new Date().toISOString(), passed: false,
  isolated: !liveStatic, isolated_api: true,
  mode: liveStatic ? 'published-static-mocked-api' : 'local-candidate-mocked-api',
  expected_release: expectedRelease, fresh_initial_profiles: true,
  production_writes: 0, live_requests: 0, live_static_requests: 0, live_api_requests: 0,
  remote_audio_requests: 0, audio_source: 'authorized-local-files',
  real_mobile_device: false,
  sound_verification: 'Native MP3/WAV decoding, HTML media playhead/loop, and Web Audio source starts; no human listening',
  visibility_control: 'Synthetic document.hidden/visibilityState plus visibilitychange; not an operating-system tab switch',
  loop_control: 'Seek native title media close to its end, then observe the native loop boundary',
  autoplay_override: false, browsers: [], errors: [] };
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
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };

function fingerprint(bytes) {
  let value = 2166136261;
  for (const byte of bytes) value = Math.imul(value ^ byte, 16777619) >>> 0;
  return `${bytes.length}:${value}`;
}
const effectFiles = { jump: 'assets/audio/sfx/bugijump-clean.wav', gameover: 'assets/audio/sfx/gameover.mp3',
  highscore: 'assets/audio/sfx/highscore.mp3', parry: 'assets/audio/sfx/jumpbugi_parry_flight.mp3',
  ice: 'assets/audio/sfx/jumpbugi_ice_slip.mp3', springRain: 'assets/audio/ambience/jumpbugi_spring_rain.mp3',
  springCold: 'assets/audio/ambience/jumpbugi_spring_cold.mp3', summerRain: 'assets/audio/ambience/jumpbugi_summer_rain.mp3',
  autumnWind: 'assets/audio/ambience/jumpbugi_autumn_wind.mp3' };
const fingerprints = {};
for (const [name, filename] of Object.entries(effectFiles)) {
  const key = fingerprint(await readFile(path.join(webRoot, filename)));
  assert.equal(fingerprints[key], undefined, 'Effect fixtures have distinct native audio data');
  fingerprints[key] = name;
}

// The instrumentation observes native calls and never supplies a fake Audio/AudioContext.
const preload = `(() => {
  if (location.origin !== ${JSON.stringify(pages.origin)}) return;
  if (!localStorage.getItem(${JSON.stringify(identityKey)})) {
    localStorage.setItem(${JSON.stringify(identityKey)}, ${JSON.stringify(JSON.stringify(identity))});
    localStorage.setItem(${JSON.stringify(resultsKey)}, ${JSON.stringify(JSON.stringify([fixture]))});
  }
  const qa = { plays: [], starts: [], stops: [], decoded: [], media: [], visibility: null };
  Object.defineProperty(window, '__AUDIO_QA__', { value: qa });
  const context = () => ({ phase: window.__JUMPBUGI__?.phase,
    score: window.__JUMPBUGI__?.engine?.score, paused: window.__JUMPBUGI__?.engine?.paused,
    at: performance.now() });
  const nativeHidden = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
  const nativeState = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
  Object.defineProperty(document, 'hidden', { configurable: true,
    get: () => qa.visibility === null ? nativeHidden.get.call(document) : qa.visibility });
  Object.defineProperty(document, 'visibilityState', { configurable: true,
    get: () => qa.visibility === null ? nativeState.get.call(document) : qa.visibility ? 'hidden' : 'visible' });
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    if (!qa.media.includes(this)) qa.media.push(this);
    const event = { src: this.currentSrc || this.src, outcome: 'pending', ...context() };
    qa.plays.push(event);
    try {
      const promise = play.apply(this, args);
      promise?.then(() => { event.outcome = 'played'; }, error => {
        event.outcome = 'rejected'; event.error = error.name;
      });
      return promise;
    } catch (error) { event.outcome = 'threw'; event.error = error.name; throw error; }
  };
  const names = ${JSON.stringify(fingerprints)};
  const decodedNames = new WeakMap();
  const base = globalThis.BaseAudioContext?.prototype;
  if (base) {
    const decode = base.decodeAudioData;
    base.decodeAudioData = function (bytes, ...args) {
      const view = new Uint8Array(bytes);
      let hash = 2166136261;
      for (const byte of view) hash = Math.imul(hash ^ byte, 16777619) >>> 0;
      const name = names[view.byteLength + ':' + hash] || 'unknown';
      const promise = decode.call(this, bytes, ...args);
      promise.then(buffer => {
        decodedNames.set(buffer, name);
        qa.decoded.push({ name, duration: buffer.duration, sampleRate: buffer.sampleRate,
          channels: buffer.numberOfChannels, frames: buffer.length });
      }, () => {});
      return promise;
    };
    const create = base.createBufferSource;
    base.createBufferSource = function (...args) {
      const source = create.apply(this, args);
      const start = source.start, stop = source.stop;
      source.start = function (...values) {
        const value = start.apply(this, values);
        qa.starts.push({ name: decodedNames.get(this.buffer) || 'unknown',
          duration: this.buffer?.duration, ...context() });
        return value;
      };
      source.stop = function (...values) {
        const value = stop.apply(this, values);
        qa.stops.push({ name: decodedNames.get(this.buffer) || 'unknown', ...context() });
        return value;
      };
      return source;
    };
  }
})();`;

async function connect(browser, result, server) {
  const executable = browser.paths.find(value => value && existsSync(value));
  assert.ok(executable, `${browser.name} executable not found`);
  const label = browser.name.toLowerCase().replaceAll(' ', '-');
  const profile = path.join(output, label + '-profile');
  // Intentionally no autoplay-policy or mute-audio flag: exercise normal browser policy.
  const child = spawn(executable, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--disable-background-networking',
    '--disable-background-timer-throttling', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, 'about:blank'],
  { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let socket, sessionId, nextId = 0, stderr = '', exited = false, closing = false;
  const closed = new Promise(resolve => child.once('exit', () => { exited = true; resolve(); }));
  const pending = new Map(), jobs = new Set();
  const send = (method, params = {}, session = sessionId) => new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 15000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) }));
  });
  const fulfill = async (requestId, status, value, type = 'application/json', headers = [], cors = false) => {
    const body = typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value);
    await send('Fetch.fulfillRequest', { requestId, responseCode: status,
      responseHeaders: [{ name: 'Content-Type', value: type }, { name: 'Cache-Control', value: 'no-store' },
        ...headers,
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
        if (liveStatic && !['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac'].includes(path.extname(filename).toLowerCase())) {
          // The only live-network escape: GET, exact Pages origin, project
          // static prefix. All API methods still enter the mocks below.
          result.asset_requests++;
          result.live_static_requests++;
          report.live_requests++;
          report.live_static_requests++;
          await send('Fetch.continueRequest', { requestId });
          return;
        }
        const body = await readFile(filename);
        const range = Object.entries(request.headers).find(([key]) => key.toLowerCase() === 'range')?.[1];
        const headers = [{ name: 'Accept-Ranges', value: 'bytes' }];
        if (range) {
          const match = /^bytes=(\d*)-(\d*)$/.exec(range);
          assert.ok(match && (match[1] || match[2]), 'One native media byte range is supported');
          const start = match[1] ? Number(match[1]) : Math.max(0, body.length - Number(match[2]));
          const end = match[1] ? Math.min(body.length - 1, match[2] ? Number(match[2]) : body.length - 1) : body.length - 1;
          if (start >= body.length || end < start) {
            await fulfill(requestId, 416, '', mime[path.extname(filename)],
              [{ name: 'Content-Range', value: `bytes */${body.length}` }]);
          } else {
            const part = body.subarray(start, end + 1);
            headers.push({ name: 'Content-Range', value: `bytes ${start}-${end}/${body.length}` },
              { name: 'Content-Length', value: String(part.length) });
            await fulfill(requestId, 206, part, mime[path.extname(filename)] ?? 'application/octet-stream', headers);
            result.range_requests++;
          }
        } else {
          headers.push({ name: 'Content-Length', value: String(body.length) });
          await fulfill(requestId, 200, body, mime[path.extname(filename)] ?? 'application/octet-stream', headers);
        }
        result.asset_requests++;
        return;
      }
      if (address.origin !== apiOrigin || !address.pathname.startsWith('/api/')) {
        result.blocked_requests++;
        await send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
        return;
      }
      result.api_requests.push({ path: address.pathname, method: request.method });
      if (request.method === 'OPTIONS') { await fulfill(requestId, 204, '', 'application/json', [], true); return; }
      const body = request.postData === undefined ? undefined : JSON.parse(request.postData);
      if (address.pathname === '/api/health' && request.method === 'GET') {
        await fulfill(requestId, 200, { status: 'ok', database: 'ok', mode: 'public', api_version: '0.2.0',
          capabilities: ['offline_analysis_v1', 'parry_scoring_v1'], supported_game_versions: ['0.1.0', '0.2.0'] },
        'application/json', [], true); return;
      }
      if (address.pathname === '/api/players' && request.method === 'POST') {
        server.players.set(body.player_id, body.nickname);
        await fulfill(requestId, 200, body, 'application/json', [], true); return;
      }
      if (address.pathname === '/api/run-start' && request.method === 'POST') {
        assert.ok(server.players.has(body.player_id), 'Mock start follows registration');
        server.starts.add(body.run_id);
        await fulfill(requestId, 200, { run_id: body.run_id, started_at: new Date().toISOString() }, 'application/json', [], true); return;
      }
      if (address.pathname === '/api/runs' && request.method === 'POST') {
        assert.ok(server.starts.has(body.run_id), 'Mock result follows start');
        const existing = server.runs.get(body.run_id);
        if (existing) assert.deepEqual(existing, body, 'An audio test never changes a submitted run');
        server.runs.set(body.run_id, structuredClone(body));
        await fulfill(requestId, existing ? 200 : 201, body, 'application/json', [], true); return;
      }
      if (address.pathname === '/api/leaderboard' && request.method === 'GET') {
        const items = [...server.runs.values()].sort((a, b) => b.score - a.score).slice(0, 5);
        await fulfill(requestId, 200, { items }, 'application/json', [], true); return;
      }
      throw new Error('Unexpected mocked API request');
    } catch (error) {
      // Browser.close can invalidate the target between reading a local asset
      // and fulfilling it. Ignore only that expected teardown race; failures
      // while the test is running still fail the verification.
      if (closing && /Session with given id not found|Target closed|Browser closed|not connected/i.test(error.message)) return;
      result.errors.push(`Mock interception failed: ${address.pathname}: ${error.message}`);
      await send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
    }
  };
  const close = async () => {
    closing = true;
    if (socket?.readyState === WebSocket.OPEN)
      await Promise.race([send('Browser.close', {}, null).catch(() => {}), delay(1000)]);
    await Promise.race([closed, delay(4000)]);
    if (!exited) {
      child.kill(); await Promise.race([closed, delay(2000)]);
      throw new Error('Browser required forced termination; profile persistence is not verified');
    }
    // Chromium descendants can briefly retain the inherited stderr handle even
    // after the browser process exits; no output is needed after normal close.
    child.stderr.destroy();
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
        const item = pending.get(message.id); if (!item) return;
        pending.delete(message.id); clearTimeout(item.timer);
        if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result ?? {});
      } else if (message.method === 'Fetch.requestPaused') {
        const job = handle(message.params); jobs.add(job);
        job.finally(() => jobs.delete(job)).catch(() => {});
      } else if (message.method === 'Runtime.exceptionThrown') {
        result.errors.push('Runtime exception: ' + message.params.exceptionDetails.text);
      } else if (message.method === 'Runtime.consoleAPICalled' && ['warning', 'warn', 'error'].includes(message.params.type)) {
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
    await send('Page.addScriptToEvaluateOnNewDocument', { source: preload });
    await send('Emulation.setDeviceMetricsOverride', { width: browser.width, height: browser.height,
      deviceScaleFactor: 1, mobile: Boolean(browser.mobile) });
    await send('Emulation.setTouchEmulationEnabled', { enabled: Boolean(browser.mobile) });
    await send('Page.bringToFront');
    const evaluate = async expression => {
      const value = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (value.exceptionDetails) throw new Error('Browser evaluation failed: ' + value.exceptionDetails.text);
      return value.result.value;
    };
    const until = async (expression, timeout = 15000) => {
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        const value = await evaluate(expression); if (value) return value;
        await delay(50);
      }
      throw new Error('Browser condition timed out: ' + expression);
    };
    const click = async selector => {
      const point = await evaluate(`(() => {
        const element = document.querySelector(${JSON.stringify(selector)});
        if (!element) throw new Error('Missing click target');
        element.scrollIntoView({block:'center'});
        const r=element.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};
      })()`);
      if (browser.mobile) {
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', buttons: 1, clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', buttons: 0, clickCount: 1 });
      }
    };
    const key = async code => {
      const values = { Enter: ['Enter', 13], Space: [' ', 32], Escape: ['Escape', 27] }[code];
      assert.ok(values, 'Only explicit gameplay/control keys are supported');
      const text = code === 'Enter' ? '\r' : code === 'Space' ? ' ' : undefined;
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: values[0], code,
        windowsVirtualKeyCode: values[1], nativeVirtualKeyCode: values[1],
        ...(text === undefined ? {} : { text, unmodifiedText: text }) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: values[0], code,
        windowsVirtualKeyCode: values[1], nativeVirtualKeyCode: values[1] });
    };
    const screenshot = async name => {
      const capture = await send('Page.captureScreenshot', { format: 'png' });
      const filename = label + '-' + name + '.png';
      await writeFile(path.join(output, filename), Buffer.from(capture.data, 'base64'));
      result.screenshots.push(filename);
    };
    return { send, evaluate, until, click, key, screenshot, close };
  } catch (error) { await close().catch(() => {}); throw error; }
}

const app = 'window.__JUMPBUGI__';
const audio = `${app}?.audio`;
const qa = 'window.__AUDIO_QA__';
const starts = name => `${qa}.starts.filter(item=>item.name===${JSON.stringify(name)}).length`;
const localRuns = `JSON.parse(localStorage.getItem(${JSON.stringify(resultsKey)}) ?? '[]')`;
const nativeMedia = `${qa}.media.find(media=>(media.currentSrc||media.src).includes('titlemugic.mp3'))`;

async function soundControl(client, enabled) {
  const actual = await client.evaluate(`(() => {
    const button=document.querySelector('#sound-button');
    const mark=document.querySelector('#sound-off-mark');
    return {label:button.getAttribute('aria-label'),pressed:button.getAttribute('aria-pressed'),
      slashHidden:mark.hasAttribute('hidden'),slashDisplay:getComputedStyle(mark).display};
  })()`);
  assert.equal(actual.label, enabled ? '소리 끄기' : '소리 켜기');
  assert.equal(actual.pressed, String(enabled));
  assert.equal(actual.slashHidden, enabled, 'SVG mute slash matches the accessible control label');
  assert.equal(actual.slashDisplay === 'none', enabled, 'SVG mute slash actually hides through CSS');
}

async function intro(client, result) {
  await client.send('Page.navigate', { url: pages.href });
  await client.until(`${app}?.phase==='ready' && ${audio}.effectsReady`, 30000);
  assert.equal(await client.evaluate(`document.querySelector('meta[name="jumpbugi-release"]')?.content`),
    expectedRelease, 'Loaded release marker matches the local candidate');
  assert.equal(await client.evaluate(`${audio}.titleLoop`), true);
  assert.ok(await client.evaluate(`${qa}.plays.length`), 'Intro attempts native BGM playback on every visit');
  const initial = await client.evaluate(audio);
  result.autoplay_visits.push({ blocked: initial.blocked, title_playing: initial.titlePlaying });
  if (initial.muted || initial.blocked || !initial.titlePlaying) await client.click('#sound-button');
  else if (!initial.unlocked) await client.click('#ranking-title');
  await client.until(`${audio}.unlocked && !${audio}.muted && ${audio}.titlePlaying && ${audio}.contextState==='running'`);
  const first = await client.evaluate(`${audio}.titleTime`);
  await delay(250);
  assert.ok(await client.evaluate(`${audio}.titleTime`) > first + 0.1, 'Native BGM playhead advances');
  const decoded = await client.evaluate(`${qa}.decoded`);
  assert.deepEqual(decoded.map(item => item.name).sort(), Object.keys(effectFiles).sort());
  assert.ok(decoded.every(item => item.duration > 0 && item.frames > 0 && item.channels > 0));
  await client.until(`Number.isFinite(${nativeMedia}?.duration) && ${nativeMedia}.duration>1`);
  const duration = await client.evaluate(`${nativeMedia}.duration`);
  await client.evaluate(`${nativeMedia}.currentTime=${duration - 0.15}`);
  await client.until(`${audio}.titlePlaying && ${audio}.titleTime<1.5`, 10000);
  result.title_duration = duration;
  result.decoded_effects = decoded;
  await soundControl(client, true);
}

try {
  for (const browser of browsers) {
    const result = { name: browser.name, checks: [], screenshots: [], errors: [],
      api_requests: [], asset_requests: 0, range_requests: 0, blocked_requests: 0,
      live_static_requests: 0, developer_diagnostics: 0, autoplay_visits: [], stage: 'launch' };
    report.browsers.push(result);
    const server = { players: new Map(), starts: new Set(), runs: new Map() };
    let client;
    try {
      client = await connect(browser, result, server);
      result.stage = 'intro native playback and loop';
      await intro(client, result);
      assert.equal(await client.evaluate(`${qa}.starts.length`), 0, 'Intro has no gameplay effects');
      result.checks.push('Fresh-profile intro attempts autoplay; a trusted gesture enables native BGM and all three MP3/WAV effects decode');
      result.checks.push('Native BGM advances and loops after a seek to its ending without an autoplay-policy override');

      result.stage = 'visibility and sound controls';
      await client.evaluate(`${qa}.visibility=true;document.dispatchEvent(new Event('visibilitychange'))`);
      await client.until(`!${audio}.titlePlaying && ${audio}.contextState!=='running'`);
      const hiddenTime = await client.evaluate(`${audio}.titleTime`);
      await delay(200);
      assert.ok(Math.abs(await client.evaluate(`${audio}.titleTime`) - hiddenTime) < 0.05);
      await client.evaluate(`${qa}.visibility=false;document.dispatchEvent(new Event('visibilitychange'))`);
      await client.until(`${audio}.titlePlaying && ${audio}.contextState==='running'`);
      await client.click('#sound-button');
      await client.until(`${audio}.muted && !${audio}.titlePlaying`);
      await soundControl(client, false);
      await client.evaluate(`document.querySelector('#sound-button').focus()`);
      await client.key('Enter');
      await client.until(`!${audio}.muted && ${audio}.titlePlaying`);
      await soundControl(client, true);
      assert.equal(await client.evaluate(`${app}.phase`), 'ready', 'Enter on sound control does not start a game');
      await client.key('Space');
      await client.until(`${audio}.muted`);
      assert.equal(await client.evaluate(`${app}.phase`), 'ready', 'Space on sound control does not start a game');
      await client.key('Enter');
      await client.until(`!${audio}.muted && ${audio}.titlePlaying`);
      assert.equal(await client.evaluate(`${qa}.starts.length`), 0);
      result.checks.push('Synthetic hidden-tab events stop native audio; returning to the intro resumes BGM');
      result.checks.push('Sound control handles trusted Enter/Space without starting the game or playing a jump effect');
      await client.screenshot('intro-sound-enabled');

      result.stage = 'natural jump, personal record, collision';
      await client.click('#start-button');
      await client.until(`${app}.phase==='transition'`);
      assert.equal(await client.evaluate(`${audio}.titlePlaying`), false);
      assert.ok(await client.evaluate(`${audio}.titleTime`) < 0.1);
      await client.until(`${app}.phase==='playing'`);
      if (browser.mobile) await client.click('#game-canvas');
      else await client.key('Space');
      await client.until(`${app}.engine.isJumping && ${starts('jump')}===1`);
      if (browser.mobile) await client.click('#game-canvas');
      else await client.key('Space');
      await delay(60);
      assert.equal(await client.evaluate(starts('jump')), 1, 'Airborne input has no duplicate jump sound');
      await client.until(`${app}.phase==='gameover'`, 30000);
      assert.equal(await client.evaluate(`${app}.engine.deathObstacle!==null`), true, 'Actual physics collision ends the game');
      assert.equal(await client.evaluate(starts('highscore')), 1, 'A prior own zero-point result qualifies for one strict improvement sound');
      assert.equal(await client.evaluate(starts('gameover')), 1, 'One collision produces one game-over sound');
      const firstRun = await client.evaluate(`${localRuns}.at(-1)`);
      assert.equal(firstRun.score, 1, 'Natural first collision yields a one-point personal improvement');
      const firstEvents = await client.evaluate(`${qa}.starts`);
      const recordEvent = firstEvents.find(item => item.name === 'highscore');
      assert.equal(recordEvent.score, 1);
      assert.equal(recordEvent.phase, 'playing', 'Record effect occurs during the round, not delayed to the results screen');
      await delay(300);
      assert.equal(await client.evaluate(starts('gameover')), 1);
      assert.equal(await client.evaluate(starts('highscore')), 1);
      assert.equal(await client.evaluate(`${audio}.titlePlaying`), false, 'No late intro promise restarts BGM during gameplay/results');
      result.checks.push('Only one accepted natural jump sounds; repeated airborne input is silent');
      result.checks.push('Natural score 1 strictly exceeds the seeded own score 0 once; natural collision sounds exactly once');
      await client.screenshot('natural-gameover');

      result.stage = 'restart, equal record, control isolation';
      await client.click('#restart-button');
      await client.until(`${app}.phase==='playing'`);
      await client.click('#sound-button');
      await client.until(`${audio}.muted`);
      assert.equal(await client.evaluate(`${app}.engine.isJumping`), false, 'Pointer click on sound button is not a jump');
      await client.evaluate(`document.querySelector('#sound-button').focus()`);
      await client.key('Enter');
      await client.until(`!${audio}.muted`);
      assert.equal(await client.evaluate(`${app}.engine.isJumping`), false, 'Keyboard sound toggle is not a jump');
      assert.equal(await client.evaluate(starts('jump')), 1);
      await client.until(`${app}.phase==='gameover'`, 30000);
      assert.equal(await client.evaluate(`${localRuns}.at(-1).score`), 1);
      assert.equal(await client.evaluate(starts('highscore')), 1, 'Tying a previous record does not sound');
      assert.equal(await client.evaluate(starts('gameover')), 2, 'Restart resets the one-game-over guard');
      result.checks.push('Restart resets round audio; tying the saved personal score is silent and sound controls never trigger a jump');

      result.stage = 'muted round and persistence';
      await client.click('#sound-button');
      await client.until(`${audio}.muted`);
      const beforeMuted = await client.evaluate(`${qa}.starts.length`);
      await client.click('#restart-button');
      await client.until(`${app}.phase==='playing'`);
      if (browser.mobile) await client.click('#game-canvas'); else await client.key('Space');
      await client.until(`${app}.engine.isJumping`);
      await client.until(`${app}.phase==='gameover'`, 30000);
      assert.equal(await client.evaluate(`${qa}.starts.length`), beforeMuted, 'Muted jump/collision do not start native sources');
      assert.equal(await client.evaluate(`localStorage.getItem(${JSON.stringify(mutedKey)})`), 'true');
      const savedIdentity = await client.evaluate(`localStorage.getItem(${JSON.stringify(identityKey)})`);
      const savedRuns = await client.evaluate(`localStorage.getItem(${JSON.stringify(resultsKey)})`);
      result.effect_starts = await client.evaluate(`${qa}.starts`);
      await client.close(); client = null;
      client = await connect(browser, result, server);
      await client.send('Page.navigate', { url: pages.href });
      await client.until(`${app}?.phase==='ready' && ${audio}.effectsReady`, 30000);
      assert.equal(await client.evaluate(`document.querySelector('meta[name="jumpbugi-release"]')?.content`),
        expectedRelease, 'Reconnected release marker matches the local candidate');
      assert.equal(await client.evaluate(`${audio}.muted`), true, 'Mute preference survives normal close and a new browser process');
      assert.equal(await client.evaluate(`${audio}.titlePlaying`), false);
      assert.equal(await client.evaluate(`localStorage.getItem(${JSON.stringify(identityKey)})`), savedIdentity);
      assert.equal(await client.evaluate(`localStorage.getItem(${JSON.stringify(resultsKey)})`), savedRuns);
      await client.click('#sound-button');
      await client.until(`!${audio}.muted && ${audio}.titlePlaying`);
      await client.close(); client = null;
      client = await connect(browser, result, server);
      await intro(client, result);
      assert.equal(await client.evaluate(`localStorage.getItem(${JSON.stringify(identityKey)})`), savedIdentity);
      assert.equal(await client.evaluate(`localStorage.getItem(${JSON.stringify(resultsKey)})`), savedRuns);
      assert.equal(await client.evaluate(`${qa}.starts.length`), 0, 'Reconnection does not replay old effects');
      assert.equal(await client.evaluate(`document.documentElement.scrollWidth<=innerWidth`), true);
      await client.screenshot('reconnected-intro');
      result.checks.push('Muted gameplay starts no effects; normal process restarts preserve mute, identity and all local results');
      result.checks.push('An unmuted profile revisits the intro, attempts BGM again and loops after unlock without replaying old effects');
      assert.deepEqual(result.errors, []);
      result.mock_saved_rows = server.runs.size;
      result.normal_profile_restarts = 2;
      result.stage = 'passed';
    } catch (error) {
      result.failure = error.message;
      result.failure_state = await client?.evaluate(`({phase:${app}?.phase,audio:${audio},
        engine:${app}?.engine?{score:${app}.engine.score,elapsed:${app}.engine.elapsed,
          isJumping:${app}.engine.isJumping,gameOver:${app}.engine.gameOver,paused:${app}.engine.paused}:null,
        plays:${qa}?.plays,decoded:${qa}?.decoded,starts:${qa}?.starts})`).catch(() => null);
      throw error;
    } finally { if (client) await client.close(); }
  }
  report.passed = true;
} catch (error) {
  report.errors.push(error.message);
  process.exitCode = 1;
} finally {
  report.finished_at = new Date().toISOString();
  const destination = path.join(output, 'report.json');
  await writeFile(destination, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, report_path: destination, mode: report.mode,
    production_writes: report.production_writes, live_requests: report.live_requests,
    live_static_requests: report.live_static_requests, live_api_requests: report.live_api_requests,
    browsers: report.browsers.map(item => ({ name: item.name, stage: item.stage,
      checks: item.checks.length, normal_profile_restarts: item.normal_profile_restarts,
      range_requests: item.range_requests })), errors: report.errors }, null, 2));
}
