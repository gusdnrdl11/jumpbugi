// Local server mode, actual browser inputs/requests and PostgreSQL evidence.
// Called only by verify_parry_api_compat.py against its disposable cluster.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const base = new URL(process.argv[2]), cdp = new URL(process.argv[3]);
for (const url of [base, cdp]) assert.equal(url.hostname, '127.0.0.1');
const output = resolve(process.argv[4]); await mkdir(output, { recursive: true });
const targets = await (await fetch(new URL('/json/list',cdp))).json();
const socket = new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
await new Promise((done,fail)=>{socket.onopen=done;socket.onerror=fail;});
let id=0;const pending=new Map(),errors=[],external=[];
const report={passed:false,production_requests:0,real_mobile_device:false,checks:[],runs:[],errors,external};
const send=(method,params={})=>new Promise((done,fail)=>{
  const key=++id,timer=setTimeout(()=>{pending.delete(key);fail(Error(method+' timeout'));},15000);
  pending.set(key,{done:r=>{clearTimeout(timer);done(r);},fail:r=>{clearTimeout(timer);fail(r);}});
  socket.send(JSON.stringify({id:key,method,params}));
});
socket.onmessage=event=>{
  const m=JSON.parse(event.data);
  if(m.id){const p=pending.get(m.id);if(!p)return;pending.delete(m.id);m.error?p.fail(Error(m.error.message)):p.done(m.result);}
  else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);
  else if(m.method==='Fetch.requestPaused'){
    const {requestId,request}=m.params,url=new URL(request.url),allowed=url.origin===base.origin||['data:','blob:'].includes(url.protocol);
    if(!allowed)external.push(url.origin);
    void send(allowed?'Fetch.continueRequest':'Fetch.failRequest',{requestId,...(allowed?{}:{errorReason:'BlockedByClient'})});
  }
};
const delay=ms=>new Promise(done=>setTimeout(done,ms));
const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
const until=async condition=>{const end=Date.now()+15000;while(Date.now()<end){if(await evaluate(condition))return;await delay(75);}throw Error('Timed out: '+condition);};
const key=async(code,value,number)=>{for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,code,key:value,windowsVirtualKeyCode:number});};
async function saved(){
  await until('__JUMPBUGI__.phase === "gameover" && __JUMPBUGI__.server.pendingCount === 0');
  const run=await evaluate('JSON.parse(localStorage.getItem("jumpbugi.web.v1.results")).at(-1)');
  const response=await fetch(new URL('/api/runs?player_id='+run.player_id,base));
  assert.equal(response.status,200);const saved=(await response.json()).items.find(r=>r.run_id===run.run_id);
  assert.ok(saved);for(const [k,v]of Object.entries(run)){
    if(k==='played_at')assert.equal(Date.parse(saved[k]),Date.parse(v));else assert.deepEqual(saved[k],v,k);
  }
  report.runs.push(run);return run;
}
try{
  await send('Page.enable');await send('Runtime.enable');await send('Network.enable');
  await send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]});
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await send('Emulation.setTouchEmulationEnabled',{enabled:false});
  await send('Page.navigate',{url:new URL('/?server=1',base).href});
  await until('window.__JUMPBUGI__?.phase === "ready" && __JUMPBUGI__.server.registeredNickname');
  assert.equal(await evaluate('__JUMPBUGI__.server.enabled'),true);
  await evaluate('document.getElementById("game-canvas").focus()');await key('Space',' ',32);
  assert.equal(await evaluate('__JUMPBUGI__.phase'),'transition');
  assert.equal(await evaluate('__JUMPBUGI__.engine.elapsed'),0);
  const first=await saved();
  report.checks.push('desktop natural game over is saved through actual local HTTP');
  await evaluate(`document.getElementById('nickname-edit-button').click();
    document.getElementById('nickname-input').value='오디오검사';
    document.getElementById('nickname-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));`);
  await until('__JUMPBUGI__.server.registeredNickname === "오디오검사"');
  const identity=await evaluate('JSON.parse(localStorage.getItem("jumpbugi.web.v1.identity"))');
  assert.notEqual(identity.player_id,first.player_id);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await send('Page.navigate',{url:new URL('/?server=1',base).href});
  await until('window.__JUMPBUGI__?.phase === "ready" && __JUMPBUGI__.server.registeredNickname === "오디오검사"');
  const p=await evaluate(`(()=>{const r=document.getElementById('game-canvas').getBoundingClientRect();return{x:r.x+r.width*.6,y:r.y+r.height*.4};})()`);
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...p,id:1}]});
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await until('__JUMPBUGI__.phase === "playing"');
  await evaluate('__JUMPBUGI__.engine.obstacle.x=1e6');
  const swipe=await evaluate(`(()=>{const r=document.getElementById('game-canvas').getBoundingClientRect();return{x:r.x+r.width*.6,y:r.y+r.height*.25};})()`);
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...swipe,id:2}]});
  await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:swipe.x,y:swipe.y+55,id:2}]});
  assert.equal(await evaluate('__JUMPBUGI__.engine.playerState'),'PARRY');
  await evaluate(`(()=>{const e=__JUMPBUGI__.engine;e.spawnObstacle('sj.png');e.obstacle.x=e.playerX+35;e.update(1/120);e.obstacle.x=1e6;})()`);
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await evaluate('__JUMPBUGI__.engine.parryCount'),1);
  await delay(300);
  await evaluate(`(()=>{const e=__JUMPBUGI__.engine;e.spawnObstacle('sj.png');e.obstacle.x=e.playerX+35;})()`);
  const second=await saved();assert.equal(second.game_version,'0.2.0');assert.ok(second.score>=20);
  assert.equal(second.player_id,identity.player_id);assert.equal(second.device_type,'mobile');
  const previous=await(await fetch(new URL('/api/runs?player_id='+first.player_id,base))).json();
  assert.equal(previous.items.find(r=>r.run_id===first.run_id).nickname,first.nickname);
  report.checks.push('mobile touch start/swipe parry score and new nickname UUID are saved; prior ownership remains');
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  await writeFile(resolve(output,'local-mobile-result.png'),Buffer.from(screenshot.data,'base64'));
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.passed=true;
}catch(error){report.failure=error.stack;process.exitCode=1;}
finally{await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');socket.close();
  console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,failure:report.failure,output}));}
