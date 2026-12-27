// Local Edge/Chromium CDP smoke check. No browser automation dependencies.
// Start web/serve.py and a fresh headless browser with --remote-debugging-port=9224.
// node tools/verify_seasonal_ui.mjs --base http://127.0.0.1:8012 --cdp http://127.0.0.1:9224
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const argumentsMap = new Map();
for (let i = 2; i < process.argv.length; i += 2) argumentsMap.set(process.argv[i], process.argv[i + 1]);
const base = new URL(argumentsMap.get('--base') ?? 'http://127.0.0.1:8012');
const cdp = new URL(argumentsMap.get('--cdp') ?? 'http://127.0.0.1:9224');
const output = resolve(argumentsMap.get('--out') ?? join(tmpdir(), 'jumpbugi-seasonal-qa'));
for (const address of [base, cdp]) {
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(address.hostname), 'QA endpoints must be loopback');
}

const delay = milliseconds => new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds));
const targets = await (await fetch(new URL('/json/list', cdp))).json();
const target = targets.find(entry => entry.type === 'page');
assert.ok(target, 'Open a dedicated headless browser tab first');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolveOpen, rejectOpen) => {
  socket.addEventListener('open', resolveOpen, { once: true });
  socket.addEventListener('error', rejectOpen, { once: true });
});
let messageId = 0;
const pending = new Map();
const errors = [];
const failedRequests = [];
const externalRequests = [];
const commands = (method, params = {}) => new Promise((resolveCommand, rejectCommand) => {
  const id = ++messageId;
  const timeout = setTimeout(() => { pending.delete(id); rejectCommand(new Error(`${method} timed out`)); }, 15000);
  pending.set(id, {
    resolve(value) { clearTimeout(timeout); resolveCommand(value); },
    reject(error) { clearTimeout(timeout); rejectCommand(error); },
  });
  socket.send(JSON.stringify({ id, method, params }));
});
socket.addEventListener('message', async event => {
  const message = JSON.parse(event.data);
  if (message.id) {
    const command = pending.get(message.id);
    if (!command) return;
    pending.delete(message.id);
    if (message.error) command.reject(new Error(JSON.stringify(message.error)));
    else command.resolve(message.result);
    return;
  }
  if (message.method === 'Runtime.exceptionThrown') {
    errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
  }
  if (message.method === 'Network.loadingFailed') failedRequests.push(message.params.errorText);
  if (message.method === 'Fetch.requestPaused') {
    const request = message.params;
    const url = new URL(request.request.url);
    if (url.origin === base.origin || ['data:', 'blob:'].includes(url.protocol)) {
      await commands('Fetch.continueRequest', { requestId: request.requestId });
    } else {
      externalRequests.push(url.origin);
      await commands('Fetch.failRequest', { requestId: request.requestId, errorReason: 'BlockedByClient' });
    }
  }
});
const evaluate = async expression => {
  const result = await commands('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
};
const until = async (expression, label, timeout = 15000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await evaluate(expression)) return; await delay(100); }
  throw new Error(`Timed out: ${label}`);
};
const screenshot = async name => {
  const capture = await commands('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  await writeFile(join(output, name + '.png'), Buffer.from(capture.data, 'base64'));
};

try {
  await mkdir(output, { recursive: true });
  await commands('Page.enable');
  await commands('Runtime.enable');
  await commands('Network.enable');
  await commands('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  await commands('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  const url = new URL('/?seasonDebug=1', base);
  await commands('Page.navigate', { url: url.href });
  await until('window.__JUMPBUGI__?.phase === "ready"', 'game loads');
  await evaluate('document.getElementById("start-button").click()');
  await until('window.__JUMPBUGI__?.phase === "playing"', 'start transition');
  await evaluate('window.__JUMPBUGI__.engine.collides = () => false');
  const initial = await evaluate(`(() => {
    const e = window.__JUMPBUGI__.engine;
    return { state: e.seasonal.state, ordinal: e.seasonal.seasonOrdinal,
      results: JSON.parse(localStorage.getItem('jumpbugi.web.v1.results') || '[]').length };
  })()`);
  assert.equal(initial.ordinal, 1);
  const eventIds = argumentsMap.has('--quick') ? [] : [
    'SPRING_COLD_SNAP', 'SPRING_UPDRAFT', 'SPRING_RAIN', 'SUMMER_HEAT',
    'SUMMER_MONSOON', 'AUTUMN_LEAF_PILE', 'AUTUMN_GUST', 'WINTER_ICE', 'WINTER_COLD_WIND',
  ];
  const events = [];
  for (const id of eventIds) {
    await evaluate(`(() => {
      const e = window.__JUMPBUGI__.engine;
      e.reset();
      e.elapsed = ${['SPRING', 'SUMMER', 'AUTUMN', 'WINTER'].indexOf(id.split('_')[0])}
        * (e.seasonWindow.end - e.seasonWindow.start) + 5;
      e.forceSeasonalEvent(${JSON.stringify(id)}, { duration: 12, direction: 1 });
    })()`);
    await delay(700);
    const first = await evaluate(`(() => {
      const e = window.__JUMPBUGI__.engine;
      return { id: e.seasonal.eventId, state: e.seasonal.state, heat: e.seasonal.heat,
        speed: e.effectiveSpeedMultiplier, baseSpeed: e.speedMultiplier,
        objects: e.seasonal.objects.length, particles: window.__JUMPBUGI__.vfx?.particles?.map(p => ({x:p.x,y:p.y,age:p.age,type:p.type})) ?? [] };
    })()`);
    if (['AUTUMN_LEAF_PILE', 'WINTER_ICE'].includes(id)) {
      // Contact VFX are brief bursts. Move a real spawned ground object to the
      // player's feet in this isolated debug run, then sample throughout its life.
      await evaluate(`(() => {
        const e = window.__JUMPBUGI__.engine;
        const object = e.seasonal.objects.find(item => !item.dangerous);
        if (object) { object.x = e.playerX + 12; object.width = 180; object.triggered = false; }
      })()`);
    }
    const motionSamples = [];
    for (let sample = 0; sample < 31; sample++) {
      await delay(100);
      motionSamples.push(await evaluate('window.__JUMPBUGI__.vfx.particles.map(p => ({x:p.x,y:p.y,age:p.age,type:p.type}))'));
      if (sample === 0 && ['AUTUMN_LEAF_PILE', 'WINTER_ICE'].includes(id)) await screenshot(id.toLowerCase());
    }
    const second = await evaluate(`(() => {
      const e = window.__JUMPBUGI__.engine;
      return { id: e.seasonal.eventId, state: e.seasonal.state, heat: e.seasonal.heat,
        objects: e.seasonal.objects.length, particles: window.__JUMPBUGI__.vfx?.particles?.map(p => ({x:p.x,y:p.y,age:p.age,type:p.type})) ?? [] };
    })()`);
    assert.equal(first.id, id, `${id} forced`);
    assert.equal(second.id, id, `${id} persists for three seconds`);
    if (id !== 'SUMMER_HEAT') {
      assert.ok(first.particles.length || second.particles.length || first.objects || second.objects, `${id} emits particles or ground objects`);
      assert.ok(motionSamples.some(sample => sample.length), `${id} creates actual particles`);
      assert.ok(new Set(motionSamples.map(sample => JSON.stringify(sample))).size > 1, `${id} particles move and replenish`);
    } else assert.ok(second.heat > first.heat, 'heat grows with ground time');
    if (!['AUTUMN_LEAF_PILE', 'WINTER_ICE'].includes(id)) await screenshot(id.toLowerCase());
    events.push({ id, first, second, particlePeak: Math.max(...motionSamples.map(sample => sample.length)),
      motionChanges: new Set(motionSamples.map(sample => JSON.stringify(sample))).size });
  }
  await evaluate('window.__JUMPBUGI__.engine.setPaused(true)');
  const paused = await evaluate('JSON.stringify({t:window.__JUMPBUGI__.engine.elapsed,h:window.__JUMPBUGI__.engine.seasonal.heat,o:window.__JUMPBUGI__.engine.seasonal.objects,p:window.__JUMPBUGI__.vfx?.particles})');
  await delay(500);
  assert.equal(await evaluate('JSON.stringify({t:window.__JUMPBUGI__.engine.elapsed,h:window.__JUMPBUGI__.engine.seasonal.heat,o:window.__JUMPBUGI__.engine.seasonal.objects,p:window.__JUMPBUGI__.vfx?.particles})'), paused, 'pause freezes world and VFX');
  await evaluate('window.__JUMPBUGI__.engine.setPaused(false)');
  await commands('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await commands('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await commands('Page.navigate', { url: url.href });
  await until('window.__JUMPBUGI__?.phase === "ready"', 'mobile initial load');
  await evaluate('document.getElementById("start-button").click()');
  await until('window.__JUMPBUGI__.phase === "playing"', 'mobile start');
  await evaluate(`(() => {
    const e = window.__JUMPBUGI__.engine;
    e.collides = () => false;
    e.elapsed = e.seasonWindow.end - e.seasonWindow.start + 5;
    e.forceSeasonalEvent('SUMMER_HEAT', {duration:12});
  })()`);
  const touch = await evaluate(`(() => {const r=document.getElementById('game-canvas').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,pageWidth:document.documentElement.scrollWidth,viewport:innerWidth};})()`);
  await commands('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touch.x, y: touch.y }] });
  await commands('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  assert.equal(await evaluate('window.__JUMPBUGI__.engine.isJumping'), true, 'mobile touch jumps');
  assert.ok(touch.pageWidth <= touch.viewport + 1, 'mobile layout has no horizontal overflow');
  await screenshot('mobile-heat-touch');
  await delay(900);
  await evaluate('window.__JUMPBUGI__.engine.forceSeasonalEvent("SUMMER_MONSOON",{duration:12})');
  const mobileRain = [];
  for (let sample = 0; sample < 31; sample++) {
    await delay(100);
    mobileRain.push(await evaluate(`(() => {
      const v = window.__JUMPBUGI__.vfx;
      return { total:v.particles.length, rain:v.particles.filter(p=>p.type==='rain').length,
        limit:v.limits.total, rainLimit:v.limits.rain };
    })()`));
  }
  assert.ok(mobileRain.some(sample => sample.rain > 0), 'mobile rain animates');
  assert.ok(mobileRain.every(sample => sample.rain <= 65 && sample.total <= 125), 'mobile rain stays inside compact budgets');
  await screenshot('mobile-monsoon');
  await evaluate('window.__JUMPBUGI__.engine.gameOver=true');
  await until('window.__JUMPBUGI__.phase === "gameover"', 'debug game ends');
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('jumpbugi.web.v1.results') || '[]').length"), initial.results, 'debug run does not enter browser records');
  await evaluate('document.getElementById("restart-button").click()');
  await until('window.__JUMPBUGI__.phase === "playing"', 'restart');
  assert.equal(await evaluate('window.__JUMPBUGI__.engine.seasonal.seasonOrdinal'), 1, 'restart restores first cycle');
  assert.equal(await evaluate('window.__JUMPBUGI__.engine.seasonal.objects.length'), 0, 'restart clears ground objects');
  await commands('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await commands('Emulation.setTouchEmulationEnabled', { enabled: false });
  await commands('Page.navigate', { url: new URL('/', base).href });
  await until('window.__JUMPBUGI__?.phase === "ready"', 'normal game loads');
  assert.equal(await evaluate('window.__JUMPBUGI__.practice'), false, 'normal entry is not practice');
  assert.equal(await evaluate('window.__JUMPBUGI__.engine.forceSeasonalEvent("SUMMER_HEAT")'), false, 'normal engine rejects debug forcing');
  await evaluate('document.getElementById("start-button").click()');
  await until('window.__JUMPBUGI__.phase === "playing"', 'normal start');
  assert.equal(await evaluate('window.__JUMPBUGI__.engine.seasonal.state'), 'RUN_FIRST_CYCLE');
  await commands('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
  await commands('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Escape', key: 'Escape', windowsVirtualKeyCode: 27 });
  const normalPaused = await evaluate('window.__JUMPBUGI__.engine.elapsed');
  await delay(300);
  assert.equal(await evaluate('window.__JUMPBUGI__.engine.elapsed'), normalPaused, 'normal UI pause freezes clock');
  await screenshot('normal-first-cycle');
  await evaluate('document.getElementById("resume-button").click()');
  await until('window.__JUMPBUGI__.phase === "gameover"', 'normal collision finishes');
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('jumpbugi.web.v1.results') || '[]').length"), initial.results + 1, 'normal result still saves locally');
  assert.deepEqual(errors, [], 'no uncaught page exceptions');
  assert.deepEqual(externalRequests, [], 'game requested no external origins');
  const report = { browser: await commands('Browser.getVersion'), events, mobile: touch, mobileRain, errors, failedRequests, externalRequests, output };
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ pass: true, eventCount: events.length, output, errors, failedRequests, mobile: touch }, null, 2));
} finally {
  socket.close();
}
