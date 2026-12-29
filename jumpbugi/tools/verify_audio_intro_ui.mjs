// Native browser/audio checks; published mode still uses authorized local audio.
// Dedicated loopback CDP required. --mode published reads official static files.
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i], process.argv[i + 1]);
const published = args.get('--mode') === 'published';
const base = new URL(published ? 'https://gusdnrdl11.github.io/jumpbugi/' : args.get('--base') ?? 'http://127.0.0.1:8032');
const webRoot = fileURLToPath(new URL('../web/', import.meta.url));
const cdp = new URL(args.get('--cdp') ?? 'http://127.0.0.1:9233');
const output = resolve(args.get('--out') ?? 'output/audio-intro/browser');
assert.ok(['127.0.0.1','localhost'].includes(cdp.hostname));
if (!published) assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
await mkdir(output, { recursive: true });
const targets = await (await fetch(new URL('/json/list', cdp))).json();
const target = targets.find(t => t.type === 'page');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
let sequence = 0, failAudio = false;
const pending = new Map(), errors = [], blocked = [], headers = {};
const report = { passed: false, production_requests: 0, expected_audio_failures: 0, real_mobile_device: false,
  published_static: published, remote_audio_requests: 0, audio_source: 'authorized-local-files',
  human_listening: false, visibility: 'synthetic visibilitychange', checks: [], errors, blocked, headers };
const send = (method, params = {}) => new Promise((done, fail) => {
  const id = ++sequence, timer = setTimeout(() => { pending.delete(id); fail(Error(method + ' timeout')); }, 15000);
  pending.set(id, { done(value) { clearTimeout(timer); done(value); }, fail(value) { clearTimeout(timer); fail(value); } });
  socket.send(JSON.stringify({ id, method, params }));
});
socket.onmessage = event => {
  const m = JSON.parse(event.data);
  if (m.id) {
    const entry = pending.get(m.id); if (!entry) return;
    pending.delete(m.id); if (m.error) entry.fail(Error(JSON.stringify(m.error))); else entry.done(m.result);
  } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
  else if (m.method === 'Network.responseReceived' && /jumpbugi_.*\.mp3/.test(m.params.response.url)) {
    headers[new URL(m.params.response.url).pathname] = { status: m.params.response.status,
      mime: m.params.response.mimeType, cache: m.params.response.headers['Cache-Control'] };
  } else if (m.method === 'Fetch.requestPaused') {
    const { requestId, request } = m.params;
    const url = new URL(request.url);
    if (failAudio && url.origin === base.origin && url.pathname.includes('/assets/audio/')) {
      report.expected_audio_failures++;
      void send('Fetch.failRequest', { requestId, errorReason: 'ConnectionFailed' });
      return;
    }
    if (published && url.origin === base.origin && url.pathname.startsWith(base.pathname)
        && ['.mp3','.wav','.ogg','.m4a','.aac','.flac'].includes(extname(url.pathname).toLowerCase())) {
      const relative=decodeURIComponent(url.pathname.slice(base.pathname.length));
      assert.ok(!relative.split('/').includes('..')&&!relative.includes('\\'));
      void readFile(resolve(webRoot,relative)).then(bytes=>send('Fetch.fulfillRequest',{
        requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:relative.endsWith('.wav')?'audio/wav':'audio/mpeg'}],
        body:bytes.toString('base64')})).catch(error=>{
          if(!/Invalid InterceptionId/.test(error.message))errors.push(error.message);
        });
      return;
    }
    const allowed = url.origin === base.origin || ['data:', 'blob:'].includes(url.protocol);
    if (!allowed) blocked.push(url.origin);
    void send(allowed ? 'Fetch.continueRequest' : 'Fetch.failRequest',
      { requestId, ...(allowed ? {} : { errorReason: 'BlockedByClient' }) }).catch(error => errors.push(error.message));
  }
};
const delay = ms => new Promise(done => setTimeout(done, ms));
const evaluate = async expression => {
  const value = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (value.exceptionDetails) throw Error(value.exceptionDetails.exception?.description ?? value.exceptionDetails.text);
  return value.result.value;
};
const until = async (condition, name, timeout = 15000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await evaluate(condition)) return; await delay(60); }
  throw Error('Timed out: ' + name);
};
const key = async (code, value, number) => {
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent',
    { type, code, key: value, windowsVirtualKeyCode: number, nativeVirtualKeyCode: number });
};
const click = async selector => {
  const p = await evaluate(`(() => { const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p, button: 'left', clickCount: 1 });
};
const screenshot = async name => {
  const value = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(resolve(output, name + '.png'), Buffer.from(value.data, 'base64'));
};
const check = (name, details = {}) => report.checks.push({ name, passed: true, ...details });
const audio = 'window.__ENV_QA__.audio';
const force = id => evaluate(`(() => {const e=__JUMPBUGI__.engine;e.obstacle.x=1e6;
  e.forceSeasonalEvent(${JSON.stringify(id)},{duration:20});e.seasonal.spawnRemaining=100;})()`);
async function load(mobile) {
  await send('Emulation.setDeviceMetricsOverride', { width: mobile ? 390 : 1280, height: mobile ? 844 : 900, deviceScaleFactor: 1, mobile });
  await send('Emulation.setTouchEmulationEnabled', { enabled: mobile, maxTouchPoints: 1 });
  await send('Page.navigate', { url: new URL('./?seasonDebug=1', base).href });
  await until('window.__JUMPBUGI__?.phase === "ready" && __JUMPBUGI__.audio.ambienceReady', 'ready and native decodes');
  await evaluate(`(async () => {
    const release=document.querySelector('meta[name="jumpbugi-release"]').content;
    const {GameAudio}=await import('./src/audio.js?v='+release);
    const update=GameAudio.prototype.updateEnvironment;
    GameAudio.prototype.updateEnvironment=function(...args){__ENV_QA__.audio=this;return update.apply(this,args);};
  })()`);
}
try {
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const qa=window.__ENV_QA__={starts:[],decoded:[],audio:null,visibility:null};
    const hidden=Object.getOwnPropertyDescriptor(Document.prototype,'hidden');
    Object.defineProperty(document,'hidden',{get:()=>qa.visibility===null?hidden.get.call(document):qa.visibility});
    const proto=BaseAudioContext.prototype;
    const decode=proto.decodeAudioData;
    proto.decodeAudioData=function(...args){const result=decode.apply(this,args);result.then(buffer=>qa.decoded.push(buffer),()=>{});return result;};
    const create=proto.createBufferSource;
    proto.createBufferSource=function(...args){const source=create.apply(this,args),start=source.start;
      source.start=function(...values){const name=[...(qa.audio?.buffers??[])].find(([,buffer])=>buffer===source.buffer)?.[0]??'effect';
        qa.starts.push({name,loop:source.loop,duration:source.buffer?.duration,at:performance.now()});return start.apply(this,values);};
      return source;};
  })()` });
  await load(false);
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".desktop-guidance")).display !== "none"'), true);
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".mobile-guidance")).display'), 'none');
  await screenshot('desktop-ready');
  await delay(300);
  assert.equal(await evaluate('__JUMPBUGI__.engine.elapsed'), 0);
  await click('#nickname-edit-button');
  await key('KeyA', 'a', 65);
  assert.equal(await evaluate('__JUMPBUGI__.phase'), 'ready');
  await click('#nickname-cancel-button');
  await evaluate('document.getElementById("game-canvas").focus()');
  await key('ArrowDown', 'ArrowDown', 40);
  assert.equal(await evaluate('__JUMPBUGI__.phase'), 'transition');
  await delay(350);
  const transition = await evaluate(`({time:__JUMPBUGI__.engine.elapsed,x:__JUMPBUGI__.engine.backgroundX,
    obstacle:__JUMPBUGI__.engine.obstacle.x,jump:__JUMPBUGI__.engine.isJumping,state:__JUMPBUGI__.engine.playerState,
    guidance:Number(getComputedStyle(document.getElementById('intro-guidance')).opacity)})`);
  assert.equal(transition.time, 0); assert.ok(transition.x < 0); assert.equal(transition.obstacle, 640);
  assert.equal(transition.jump, false); assert.equal(transition.state, 'RUNNING'); assert.ok(transition.guidance < .1);
  check('desktop-guidance-nickname-start-consumed-scrolling-intro-time', transition);
  await until('__JUMPBUGI__.phase === "playing" && __ENV_QA__.audio', 'playing');
  await evaluate('__JUMPBUGI__.engine.obstacle.x=1e6');
  // Inspect actual decoded samples and the in-memory loops, with no human listening claim.
  report.waveforms = await evaluate(`(() => {
    const a=${audio};return [...a.buffers].map(([name,b])=>{
      let peak=0,sum=0,seam=0,maxStep=0,quiet=0,longestQuiet=0;
      for(let c=0;c<b.numberOfChannels;c++){
        const x=b.getChannelData(c);seam=Math.max(seam,Math.abs(x[0]-x[x.length-1]));
        for(let i=0;i<x.length;i++){peak=Math.max(peak,Math.abs(x[i]));sum+=x[i]*x[i];
          if(i)maxStep=Math.max(maxStep,Math.abs(x[i]-x[i-1]));
          quiet=Math.abs(x[i])<.0001?quiet+1:0;longestQuiet=Math.max(longestQuiet,quiet);}}
      return {name,duration:b.duration,peak,rms:Math.sqrt(sum/(b.length*b.numberOfChannels)),seam,maxStep,
        longestQuietSeconds:longestQuiet/b.sampleRate};});})()`);
  for (const v of report.waveforms) {
    assert.ok(v.peak > .001 && v.peak < 1.01, v.name + ' audible and unclipped');
    if (['springRain','springCold','summerRain','autumnWind'].includes(v.name)) {
      assert.ok(v.duration > 6 && v.duration < 8);
      assert.ok(v.seam <= v.maxStep + .0001, 'Loop boundary is within ordinary adjacent-sample changes');
      assert.ok(v.longestQuietSeconds < .1, 'No abnormal decoded padding/silence');
    }
  }
  check('native-MP3-decode-loop-waveform-no-padding-gap');
  for (const [id, name] of [['SPRING_RAIN','springRain'],['SPRING_COLD_SNAP','springCold'],
    ['SUMMER_MONSOON','summerRain'],['AUTUMN_GUST','autumnWind']]) {
    await force(id);
    await until(`__JUMPBUGI__.audio.ambience === '${name}'`, name);
    await delay(500);
    const level = await evaluate(`${audio}.ambience.gain.gain.value`);
    assert.ok(level > 0 && level <= .26);
    await evaluate('__JUMPBUGI__.engine.clearSeasonalEvent()');
    await until('__JUMPBUGI__.audio.ambienceVoices === 0', 'fade ends');
    check('native-event-fade-in-loop-fade-out-' + name, { level });
  }
  await force('SPRING_RAIN');
  await until('__JUMPBUGI__.audio.ambience === "springRain"', 'loop test');
  const count = await evaluate('__ENV_QA__.starts.length');
  await delay(7350);
  assert.equal(await evaluate('__ENV_QA__.starts.length'), count, 'Native loop crosses its boundary without new sources');
  await key('Escape', 'Escape', 27);
  assert.equal(await evaluate('__JUMPBUGI__.audio.ambienceVoices'), 0);
  await key('Escape', 'Escape', 27);
  await until('__JUMPBUGI__.audio.ambience === "springRain"', 'resume still active');
  await click('#sound-button');
  assert.equal(await evaluate('__JUMPBUGI__.audio.ambienceVoices'), 0);
  await click('#sound-button');
  await until('__JUMPBUGI__.audio.ambience === "springRain"', 'unmute');
  await evaluate('__ENV_QA__.visibility=true;document.dispatchEvent(new Event("visibilitychange"))');
  assert.equal(await evaluate('__JUMPBUGI__.audio.ambienceVoices'), 0);
  await evaluate('__ENV_QA__.visibility=false;document.dispatchEvent(new Event("visibilitychange"))');
  assert.equal(await evaluate('__JUMPBUGI__.engine.paused'), true, 'Tab return requires explicit resume');
  await key('Escape', 'Escape', 27);
  await until('__JUMPBUGI__.audio.ambience === "springRain"', 'tab resume');
  check('native-loop-boundary-pause-mute-tab-resume');
  await force('WINTER_ICE');
  const iceStart = await evaluate('__ENV_QA__.starts.filter(v=>v.name==="ice").length');
  await evaluate(`(()=>{const e=__JUMPBUGI__.engine;e.seasonal.objects=[{id:999,type:'ice',x:-100,width:1000,triggered:false,touching:false}];})()`);
  await delay(200);
  assert.equal(await evaluate('__ENV_QA__.starts.filter(v=>v.name==="ice").length'), iceStart + 1);
  await key('Space', ' ', 32);
  await until('__JUMPBUGI__.engine.isJumping === false', 'land again', 5000);
  await delay(100);
  assert.equal(await evaluate('__ENV_QA__.starts.filter(v=>v.name==="ice").length'), iceStart + 2);
  check('native-ice-contact-once-and-relatch');
  await force('SPRING_RAIN');
  await evaluate(`(()=>{const e=__JUMPBUGI__.engine;e.spawnObstacle('sj.png');e.obstacle.x=e.playerX+35;e.update(1/120);})()`);
  await until('__JUMPBUGI__.phase === "gameover"', 'actual collision');
  assert.equal(await evaluate('__JUMPBUGI__.audio.ambienceVoices'), 0);
  const pose = await evaluate('JSON.stringify([__JUMPBUGI__.engine.playerState,__JUMPBUGI__.engine.playerFrame,__JUMPBUGI__.engine.playerY])');
  await delay(300);
  assert.equal(await evaluate('JSON.stringify([__JUMPBUGI__.engine.playerState,__JUMPBUGI__.engine.playerFrame,__JUMPBUGI__.engine.playerY])'), pose);
  await click('#restart-button');
  await until('__JUMPBUGI__.phase === "playing"', 'restart');
  assert.equal(await evaluate('__JUMPBUGI__.audio.ambienceVoices'), 0);
  check('collision-frame-preserved-weather-stopped-restart-clear');
  for (const width of [320,390,700]) {
    await load(true);
    await send('Emulation.setDeviceMetricsOverride', { width, height:844, deviceScaleFactor:1, mobile:true });
    assert.equal(await evaluate('getComputedStyle(document.querySelector(".desktop-guidance")).display'), 'none');
    const layout=await evaluate(`(()=>{const el=document.querySelector('.mobile-guidance'),r=el.getBoundingClientRect(),c=document.getElementById('game-canvas').getBoundingClientRect();return {display:getComputedStyle(el).display,left:r.left,right:r.right,bottom:r.bottom,canvasRight:c.right,playerTop:c.top+c.height*242/360,overflow:document.documentElement.scrollWidth>innerWidth};})()`);
    assert.equal(layout.display,'block');assert.ok(layout.left>=0&&layout.right<=layout.canvasRight+.1);
    assert.ok(layout.bottom<layout.playerTop);assert.equal(layout.overflow,false);
    await screenshot('mobile-ready-'+width);
    check('mobile-guidance-layout-'+width,layout);
  }
  const point=await evaluate(`(()=>{const r=document.getElementById('game-canvas').getBoundingClientRect();return{x:r.x+r.width*.6,y:r.y+r.height*.5};})()`);
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:1}]});
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await until('__JUMPBUGI__.phase === "playing"','mobile touch start');
  assert.equal(await evaluate('__JUMPBUGI__.engine.isJumping'),false);
  assert.equal(await evaluate('__JUMPBUGI__.engine.parryCount'),0);
  check('mobile-start-touch-consumed');
  assert.equal(Object.keys(headers).length,6);
  assert.ok(Object.values(headers).every(v=>v.status===200&&v.mime==='audio/mpeg'));
  failAudio = true;
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.navigate', { url: published ? new URL('./?seasonDebug=1',base).href : base.href });
  await until('window.__JUMPBUGI__?.phase === "ready"', 'ready despite audio download failure');
  const savedBeforeFailure = await evaluate('JSON.parse(localStorage.getItem("jumpbugi.web.v1.results")||"[]").length');
  await evaluate('document.getElementById("game-canvas").focus()');
  await key('Space',' ',32);
  await until('__JUMPBUGI__.phase === "gameover"', 'natural game over with missing sounds');
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("jumpbugi.web.v1.results")||"[]").length'),savedBeforeFailure+(published?0:1));
  assert.ok(report.expected_audio_failures >= 9);
  check(published?'audio-network-failure-keeps-practice-gameplay-record-free':'audio-network-failure-keeps-natural-gameplay-and-result-saving');
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  report.passed=true;
} catch(error) { report.failure=error.stack; process.exitCode=1; }
finally {
  await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
  textResult(); socket.close();
}
function textResult(){console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,output,
  failure:report.failure,errors:report.errors,blocked:report.blocked}));}
