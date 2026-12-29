// Isolated local CDP verification. Start a fresh Edge/Chromium profile and web/serve.py.
// node tools/verify_parry_ui.mjs --base http://127.0.0.1:8032 --cdp http://127.0.0.1:9232
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = new Map();
for (let n = 2; n < process.argv.length; n += 2) args.set(process.argv[n], process.argv[n + 1]);
const base = new URL(args.get('--base') ?? 'http://127.0.0.1:8032');
const cdp = new URL(args.get('--cdp') ?? 'http://127.0.0.1:9232');
const output = resolve(args.get('--out') ?? join(tmpdir(), 'jumpbugi-parry-qa'));
for (const url of [base, cdp]) assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'QA endpoints must be loopback');

const targets = await (await fetch(new URL('/json/list', cdp))).json();
const target = targets.find(item => item.type === 'page' && item.url === 'about:blank') ?? targets.find(item => item.type === 'page');
assert.ok(target, 'Start a dedicated headless browser tab first');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((ready, fail) => { socket.addEventListener('open', ready, { once: true }); socket.addEventListener('error', fail, { once: true }); });
let sequence = 0;
const pending = new Map();
const errors = [], externalRequests = [], failedRequests = [], blockedBrowserRequests = [];
const report = { passed: false, started_at: new Date().toISOString(), real_mobile_device: false, production_writes: 0, output, errors, externalRequests, failedRequests, blockedBrowserRequests, checks: [] };
const delay = milliseconds => new Promise(done => setTimeout(done, milliseconds));
const send = (method, params = {}) => new Promise((done, fail) => {
  const id = ++sequence;
  const timeout = setTimeout(() => { pending.delete(id); fail(new Error(`${method} timeout`)); }, 15000);
  pending.set(id, { done(value) { clearTimeout(timeout); done(value); }, fail(value) { clearTimeout(timeout); fail(value); } });
  socket.send(JSON.stringify({ id, method, params }));
});
socket.addEventListener('message', async event => {
  const message = JSON.parse(event.data);
  if (message.id) {
    const item = pending.get(message.id);
    if (!item) return;
    pending.delete(message.id);
    if (message.error) item.fail(new Error(JSON.stringify(message.error))); else item.done(message.result);
    return;
  }
  if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
  if (message.method === 'Network.loadingFailed') failedRequests.push(message.params.errorText);
  if (message.method === 'Fetch.requestPaused') {
    const { requestId, request } = message.params;
    const address = new URL(request.url);
    if (address.origin === base.origin || ['data:', 'blob:'].includes(address.protocol)) await send('Fetch.continueRequest', { requestId });
    else {
      if (['http:', 'https:'].includes(address.protocol)) externalRequests.push(address.origin);
      else blockedBrowserRequests.push(address.protocol);
      await send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
    }
  }
});
const evaluate = async expression => {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
};
const until = async (expression, label, timeout = 15000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await evaluate(expression)) return; await delay(80); }
  throw new Error(`Timed out: ${label}`);
};
const key = (type, code, keyName, keyCode, repeat = false) => send('Input.dispatchKeyEvent', {
  type, code, key: keyName, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, autoRepeat: repeat,
});
const down = () => key('keyDown', 'ArrowDown', 'ArrowDown', 40);
const up = () => key('keyUp', 'ArrowDown', 'ArrowDown', 40);
const screenshot = async name => {
  const data = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile(join(output, `${name}.png`), Buffer.from(data.data, 'base64'));
};
const state = () => evaluate(`(() => { const e = __JUMPBUGI__.engine; return {
  state:e.playerState, frame:e.parryFrame, remaining:e.parryRemaining, elapsed:e.parryElapsed,
  jumping:e.isJumping, score:e.score, count:e.parryCount, effects:e.deflections.length,
}; })()`);
const resetSafe = () => evaluate(`(() => { const e=__JUMPBUGI__.engine; e.reset(); e.obstacle.x=1e6; })()`);
const touchLocation = () => evaluate(`(() => { const r=document.getElementById('game-canvas').getBoundingClientRect();
  return {x:r.x+r.width*.55,y:r.y+r.height*.35,width:r.width,height:r.height,scrollY,viewport:innerWidth,pageWidth:document.documentElement.scrollWidth}; })()`);
const touch = (type, x, y) => send('Input.dispatchTouchEvent', {
  type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, id: 1 }],
});
const load = async ({ mobile = false, width = mobile ? 390 : 1280, height = mobile ? 844 : 900, practice = true } = {}) => {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: mobile ? 2 : 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: 1 });
  await send('Page.navigate', { url: new URL(practice ? '/?seasonDebug=1' : '/', base).href });
  await until('window.__JUMPBUGI__?.phase === "ready"', 'loaded ready');
  await evaluate('document.getElementById("start-button").click()');
  await until('__JUMPBUGI__.phase === "playing"', 'start transition');
  await resetSafe();
};

try {
  await mkdir(output, { recursive: true });
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    window.__PARRY_QA__ = { audioStarts: [] };
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function(image,...args) {
      if (this.canvas.id === 'game-canvas' && /\\/assets\\/(player|parry)\\//.test(image?.src || ''))
        window.__PARRY_QA__.drawnPlayer = image.src;
      return draw.call(this,image,...args);
    };
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    const create = Context.prototype.createBufferSource;
    Context.prototype.createBufferSource = function(...args) {
      const source = create.apply(this,args), start = source.start;
      source.start = function(...values) {
        window.__PARRY_QA__.audioStarts.push({duration:source.buffer?.duration,at:performance.now()});
        return start.apply(this,values);
      };
      return source;
    };
  })();` });

  await load();
  const originalResults = await evaluate("JSON.parse(localStorage.getItem('jumpbugi.web.v1.results')||'[]').length");
  await down();
  const frames = await evaluate(`(async () => { const samples=[]; const until=performance.now()+330;
    while(performance.now()<until){const e=__JUMPBUGI__.engine;samples.push({frame:e.parryFrame,state:e.playerState,remaining:e.parryRemaining});await new Promise(r=>setTimeout(r,8));} return samples; })()`);
  assert.deepEqual([...new Set(frames.filter(item => item.state === 'PARRY').map(item => item.frame))].sort(), [0,1,2,3,4], 'all five poses occur during one held input');
  assert.equal((await state()).state, 'CROUCH');
  assert.equal((await state()).frame, 4);
  await key('keyDown', 'ArrowDown', 'ArrowDown', 40, true);
  assert.equal((await state()).state, 'CROUCH', 'key repeat never rearms');
  await screenshot('desktop-held-crouch');
  await up();
  assert.equal((await state()).state, 'RUNNING');
  report.checks.push({ name:'desktop-five-frames-hold-release-repeat', passed:true, frames });

  await resetSafe(); await down(); await delay(50); await up();
  assert.equal((await state()).state, 'RUNNING', 'release cancels an unfinished parry');
  await down();
  assert.equal((await state()).state, 'CROUCH', 'rapid repress cannot regain invulnerability');
  await up();
  report.checks.push({ name:'early-release-and-cooldown', passed:true });

  await resetSafe();
  await key('keyDown','Space',' ',32); await key('keyUp','Space',' ',32);
  assert.equal((await state()).jumping,true);
  await down();
  assert.equal((await state()).state,'JUMPING','down input is rejected while airborne');
  await up(); await delay(900);
  await resetSafe();
  const audioBefore = await evaluate('__PARRY_QA__.audioStarts.length');
  await down();
  const success = await evaluate(`(() => {const e=__JUMPBUGI__.engine;e.spawnObstacle('sj.png');e.obstacle.x=e.playerX+35;e.update(1/120);
    e.obstacle.x=1e6; return {count:e.parryCount,score:e.score,over:e.gameOver,flying:e.deflections.map(d=>({...d}))};})()`);
  assert.equal(success.over,false);
  assert.equal(success.count,1);
  assert.equal(success.score,20);
  assert.equal(success.flying.length,1);
  const firstFly = success.flying[0];
  assert.ok(firstFly.velocityX!==0 && firstFly.velocityY<0);
  await delay(100);
  const secondFly = await evaluate('__JUMPBUGI__.engine.deflections[0]');
  assert.ok(secondFly && (secondFly.x-firstFly.x)*firstFly.velocityX>0
    && secondFly.y<firstFly.y && (secondFly.rotation-firstFly.rotation)*firstFly.rotationSpeed>0);
  await screenshot('desktop-success-deflection');
  await delay(250);
  const audioAfter = await evaluate('__PARRY_QA__.audioStarts.length');
  assert.equal(audioAfter-audioBefore,1,'one successful obstacle starts one sound effect');
  assert.equal((await state()).score,20,'no ordinary ten-point bonus after a parry');
  report.checks.push({ name:'actual-mask-parry-score-physics-audio-once', passed:true, success,
    audioSourceStarts:audioAfter-audioBefore, human_listening:false });

  await evaluate('__JUMPBUGI__.engine.setPaused(true)');
  const frozen = JSON.stringify(await state());
  const frozenEffects = await evaluate('JSON.stringify(__JUMPBUGI__.engine.deflections)');
  await delay(350);
  assert.equal(JSON.stringify(await state()),frozen);
  assert.equal(await evaluate('JSON.stringify(__JUMPBUGI__.engine.deflections)'),frozenEffects);
  await evaluate('__JUMPBUGI__.engine.setPaused(false)');
  await up();
  await until('__JUMPBUGI__.engine.parry.clock >= __JUMPBUGI__.engine.parry.readyAt', 'cooldown completes before expired-parry failure');
  await down();
  await delay(300);
  await evaluate(`(() => {const e=__JUMPBUGI__.engine;e.spawnObstacle('sj.png');e.obstacle.x=e.playerX+35;})()`);
  await until('__JUMPBUGI__.phase === "gameover"','late crouch collision is lethal');
  assert.equal((await state()).state,'CROUCH','expired held parry keeps its shell on gameover');
  assert.equal((await state()).frame,4);
  const rememberDeath = async () => evaluate(`(() => {
    const e=__JUMPBUGI__.engine;
    const pose=JSON.stringify({state:e.playerState,frame:e.playerFrame,parry:e.parryFrame,
      x:e.playerX,y:e.playerY,shell:e.parryAssets?e.shellPosition:null,clock:e.parry.clock});
    const shell=['PARRY','CROUCH'].includes(e.playerState);
    const image=shell?(e.parryFrame===null?e.parryAssets.base:e.parryAssets.frames[e.parryFrame])
      :e.manifest.player.frames[e.playerFrame];
    window.__PARRY_DEATH__={pose,pixels:document.getElementById('game-canvas').toDataURL(),file:image.file};
    return {state:e.playerState,frame:e.parryFrame,file:image.file,drawn:__PARRY_QA__.drawnPlayer};
  })()`);
  const deathUnchanged = async () => evaluate(`(() => {
    const e=__JUMPBUGI__.engine,d=__PARRY_DEATH__;
    return d.pose===JSON.stringify({state:e.playerState,frame:e.playerFrame,parry:e.parryFrame,
      x:e.playerX,y:e.playerY,shell:e.parryAssets?e.shellPosition:null,clock:e.parry.clock})
      &&d.pixels===document.getElementById('game-canvas').toDataURL()
      &&__PARRY_QA__.drawnPlayer.endsWith('/'+d.file);
  })()`);
  const lateDeath=await rememberDeath();
  assert.ok(lateDeath.drawn.endsWith('/'+lateDeath.file),'renderer uses the held shell image');
  await screenshot('desktop-expired-parry-gameover');
  await up(); await down(); await up();
  await key('keyDown','Space',' ',32); await key('keyUp','Space',' ',32);
  await evaluate('window.dispatchEvent(new Event("blur"))');
  await delay(300);
  assert.equal(await deathUnchanged(),true,'time, release, input and blur leave the actual Canvas unchanged');
  report.checks.push({name:'expired-parry-gameover-shell-canvas-frozen',passed:true,pose:lateDeath});
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('jumpbugi.web.v1.results')||'[]').length"),originalResults,'practice never saves results');
  await up();
  await evaluate('document.getElementById("restart-button").click()');
  await until('__JUMPBUGI__.phase === "playing"','restart');
  assert.equal((await state()).state,'RUNNING');
  assert.equal((await state()).count,0);
  assert.equal((await state()).effects,0);
  report.checks.push({ name:'pause-expired-failure-practice-records-restart',passed:true });

  for (const scenario of ['running','jumping','cooldown-crouch','invalid-parry']) {
    await resetSafe();
    const contact=await evaluate(`(() => {const e=__JUMPBUGI__.engine;
      if('${scenario}'==='running')e.animationTick=13;
      if('${scenario}'==='jumping'){e.jump();e.update(.01);}
      if('${scenario}'==='cooldown-crouch'){e.setCrouching(true);e.setCrouching(false);e.setCrouching(true);}
      if('${scenario}'==='invalid-parry'){e.setCrouching(true);e.update(.11);}
      e.spawnObstacle('${scenario}'==='invalid-parry'?'sj_escape':'sj.png');
      e.obstacle.x=e.playerX+20;e.update(1/120);
      return {over:e.gameOver,state:e.playerState};})()`);
    assert.equal(contact.over,true,scenario+' makes actual mask contact');
    assert.equal(contact.state,({running:'RUNNING',jumping:'JUMPING','cooldown-crouch':'CROUCH','invalid-parry':'PARRY'})[scenario]);
    await until('__JUMPBUGI__.phase === "gameover"',scenario+' result overlay');
    const death=await rememberDeath();
    assert.ok(death.drawn.endsWith('/'+death.file),scenario+' draws the collision image');
    await down();await up();await delay(150);
    assert.equal(await deathUnchanged(),true,scenario+' actual rendered pose stays frozen');
    await screenshot('desktop-gameover-'+scenario);
    report.checks.push({name:'gameover-'+scenario+'-canvas-and-input',passed:true,pose:death});
    await evaluate('document.getElementById("restart-button").click()');
    await until('__JUMPBUGI__.phase === "playing"',scenario+' restart');
    assert.equal((await state()).state,'RUNNING');
  }

  const variation=await evaluate(`(() => {const e=__JUMPBUGI__.engine,shots=[];
    for(let n=0;n<24;n++){e.reset();e.obstacle.x=1e6;e.setCrouching(true);
      e.spawnObstacle('sj.png');e.obstacle.x=e.playerX+35;e.update(1/120);
      const d=e.deflections[0];if(!d)throw Error('Missing deflection');
      shots.push({vx:d.velocityX,vy:d.velocityY,spin:d.rotationSpeed});}
    e.reset();e.obstacle.x=1e6;return shots;})()`);
  assert.ok(new Set(variation.map(s=>s.vx)).size>1);
  assert.ok(new Set(variation.map(s=>s.vy)).size>1);
  assert.ok(new Set(variation.map(s=>s.spin)).size>1);
  assert.ok(variation.every(s=>s.vy<0));
  report.checks.push({name:'browser-default-random-launch-variation',passed:true,samples:variation});

  await resetSafe(); await down();
  await evaluate(`(() => {const e=__JUMPBUGI__.engine;e.random=()=>0;e.spawnObstacle('chicken_white_flying');e.obstacle.x=e.playerX+35;e.update(1/120);e.obstacle.x=1e6;})()`);
  assert.equal(await evaluate('__JUMPBUGI__.engine.gameOver'),false,'the unchanged low flying obstacle can be timed-parried');
  assert.equal((await state()).count,1);
  await screenshot('desktop-low-flying-parry');
  await up();
  report.checks.push({ name:'actual-unchanged-low-flying-mask-parry',passed:true });

  await resetSafe();
  await evaluate('__JUMPBUGI__.engine.forceSeasonalEvent("SUMMER_HEAT",{duration:12})');
  await down(); await delay(100);
  assert.equal(await evaluate('__JUMPBUGI__.engine.seasonal.eventId'),'SUMMER_HEAT');
  assert.ok(await evaluate('__JUMPBUGI__.engine.seasonal.heat')>0);
  await up();
  await resetSafe();
  await evaluate(`(() => {const e=__JUMPBUGI__.engine;e.forceSeasonalEvent('WINTER_ICE',{duration:12});e.seasonal.spawnRemaining=100;
    e.seasonal.objects.push({id:1000,type:'ice',x:-100,width:1000,triggered:false});})()`);
  await down(); await delay(300);
  assert.equal(await evaluate('__JUMPBUGI__.engine.seasonal.eventId'),'WINTER_ICE');
  assert.ok(await evaluate('__JUMPBUGI__.engine.effectiveSpeedMultiplier / __JUMPBUGI__.engine.speedMultiplier')>1);
  assert.ok(await evaluate('__JUMPBUGI__.engine.seasonal.objects.some(o=>o.type==="ice")'));
  await up();
  report.checks.push({ name:'heat-and-ice-survive-crouch',passed:true });

  await load({mobile:true});
  let pos = await touchLocation();
  assert.ok(pos.pageWidth<=pos.viewport+1,'mobile no horizontal overflow');
  await touch('touchStart',pos.x,pos.y); await delay(50);
  assert.equal((await state()).jumping,false,'touch down waits for tap/swipe classification');
  await touch('touchEnd');
  assert.equal((await state()).jumping,true,'short touch jumps on lift');
  await delay(900); await resetSafe();
  pos=await touchLocation();
  await touch('touchStart',pos.x,pos.y);
  await touch('touchMove',pos.x+2,pos.y+20);
  assert.equal((await state()).state,'RUNNING');
  await touch('touchMove',pos.x+2,pos.y+32);
  assert.equal((await state()).state,'PARRY','swipe triggers before finger release');
  assert.equal((await state()).jumping,false);
  await delay(300);
  assert.equal((await state()).state,'CROUCH');
  await screenshot('mobile-held-swipe');
  await touch('touchEnd');
  assert.equal((await state()).state,'RUNNING');
  assert.equal((await state()).jumping,false,'lifting a swipe cannot jump');
  assert.equal(await evaluate('scrollY'),pos.scrollY,'swipe does not scroll the game surface');
  report.checks.push({name:'mobile-tap-versus-css-pixel-swipe-and-hold',passed:true,canvas:pos});

  await resetSafe();pos=await touchLocation();
  await touch('touchStart',pos.x,pos.y);await touch('touchMove',pos.x,pos.y+35);
  await delay(300);
  await evaluate(`(() => {const e=__JUMPBUGI__.engine;e.spawnObstacle('sj.png');e.obstacle.x=e.playerX+35;})()`);
  await until('__JUMPBUGI__.phase === "gameover"','mobile early swipe fails');
  assert.equal((await state()).state,'CROUCH');
  const mobileDeath=await rememberDeath();
  await touch('touchEnd');await touch('touchStart',pos.x,pos.y);await touch('touchEnd');
  await evaluate('window.dispatchEvent(new Event("blur"))');await delay(200);
  assert.equal(await deathUnchanged(),true,'mobile lift, tap and blur cannot change gameover Canvas');
  await screenshot('mobile-expired-parry-gameover');
  report.checks.push({name:'mobile-failed-swipe-gameover-canvas-frozen',passed:true,pose:mobileDeath});
  await evaluate('document.getElementById("restart-button").click()');
  await until('__JUMPBUGI__.phase === "playing"','mobile restart');
  assert.equal((await state()).state,'RUNNING');

  await resetSafe(); pos=await touchLocation();
  await touch('touchStart',pos.x,pos.y); await touch('touchMove',pos.x,pos.y+35);
  await touch('touchCancel');
  assert.equal((await state()).state,'RUNNING','pointer cancellation clears crouch');
  await resetSafe(); pos=await touchLocation();
  await touch('touchStart',pos.x,pos.y); await touch('touchMove',pos.x+55,pos.y+25); await touch('touchEnd');
  assert.equal((await state()).state,'RUNNING');
  assert.equal((await state()).jumping,false,'horizontal drags are neither swipe nor tap');
  await resetSafe(); pos=await touchLocation();
  await touch('touchStart',pos.x,pos.y); await touch('touchMove',pos.x,pos.y+35);
  await evaluate('window.dispatchEvent(new Event("blur"))');
  assert.equal((await state()).state,'RUNNING','focus loss clears held input');
  await touch('touchCancel');
  await evaluate('__JUMPBUGI__.engine.setPaused(false)');
  report.checks.push({name:'mobile-cancel-diagonal-and-focus-loss',passed:true});

  const outside=await evaluate(`(() => {const r=document.querySelector('.ranking-card').getBoundingClientRect();
    return {x:r.x+r.width/2,y:Math.min(innerHeight-100,r.top+150),scrollY};})()`);
  // The Chromium synthetic scroll gesture does not dispatch a native touch
  // drag reliably in headless mode. Use the same real CDP touch stream as the
  // game-input checks, with its start point over the normal ranking content.
  await touch('touchStart',outside.x,outside.y);
  for(let move=1;move<=12;move++) {
    await touch('touchMove',outside.x,outside.y-move*25);
    await delay(20);
  }
  await touch('touchEnd');
  await delay(300);
  const outsideScrollAfter=await evaluate('scrollY');
  assert.ok(outsideScrollAfter>outside.scrollY,'the normal page outside the game can still scroll');
  report.checks.push({name:'outside-game-scroll-preserved',passed:true,before:outside.scrollY,after:outsideScrollAfter});

  await load({mobile:true,width:844,height:390});
  pos=await touchLocation();
  await touch('touchStart',pos.x,pos.y); await touch('touchMove',pos.x,pos.y+32);
  assert.equal((await state()).state,'PARRY');
  await touch('touchEnd');
  assert.equal((await state()).jumping,false);
  await screenshot('mobile-landscape');
  report.checks.push({name:'landscape-swipe',passed:true,canvas:pos});

  await load({practice:false});
  assert.equal(await evaluate('__JUMPBUGI__.practice'),false);
  await down();
  await evaluate(`(() => {const e=__JUMPBUGI__.engine;e.spawnObstacle('sj.png');e.obstacle.x=e.playerX+35;e.update(1/120);e.obstacle.x=1e6;})()`);
  assert.equal((await state()).count,1);
  await delay(300); await up();
  await evaluate(`(() => {const e=__JUMPBUGI__.engine;e.spawnObstacle('sj.png');e.obstacle.x=e.playerX+35;})()`);
  await until('__JUMPBUGI__.phase === "gameover"','normal result saves');
  const saved=await evaluate(`(() => {const rows=JSON.parse(localStorage.getItem('jumpbugi.web.v1.results')||'[]');const r=rows.at(-1);return {length:rows.length,score:r.score,gameVersion:r.game_version};})()`);
  assert.equal(saved.length,originalResults+1);
  assert.ok(saved.score>=20);
  report.checks.push({name:'normal-parry-results-still-save-locally',passed:true,result:saved});

  assert.deepEqual(errors,[],'no page exceptions');
  assert.deepEqual(externalRequests,[],'no external requests');
  report.browser=await send('Browser.getVersion');
  report.passed=true;
  console.log(JSON.stringify({passed:true,checks:report.checks.length,output,errors,externalRequests},null,2));
} catch(error) {
  report.failure=error.stack;
  throw error;
} finally {
  await mkdir(output,{recursive:true});
  await writeFile(join(output,'report.json'),JSON.stringify(report,null,2));
  socket.close();
}
