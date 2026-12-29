// Local server mode, actual browser inputs/requests and PostgreSQL evidence.
// Called only by verify_parry_api_compat.py against its disposable cluster.
import assert from 'node:assert/strict';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const base = new URL(process.argv[2]), cdp = new URL(process.argv[3]);
const publicClone = ['--public-clone', '--live-static-clone'].includes(process.argv[5]);
const liveStatic = process.argv[5] === '--live-static-clone';
const pages = new URL('https://gusdnrdl11.github.io/jumpbugi/');
const cloud = 'https://140.83.82.104';
const targetBase = publicClone ? pages : base;
const webRoot = fileURLToPath(new URL('../web/', import.meta.url));
const credentials = new Map();
const renamedNickname = '검사' + process.pid;
for (const url of [base, cdp]) assert.equal(url.hostname, '127.0.0.1');
const output = resolve(process.argv[4]); await mkdir(output, { recursive: true });
const targets = await (await fetch(new URL('/json/list',cdp))).json();
const socket = new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
await new Promise((done,fail)=>{socket.onopen=done;socket.onerror=fail;});
let id=0;const pending=new Map(),errors=[],external=[];
const report={passed:false,production_requests:0,real_mobile_device:false,public_clone:publicClone,
  published_static:liveStatic,published_static_requests:0,remote_audio_requests:0,
  audio_source:'authorized-local-files',canceled_intercepts:0,checks:[],runs:[],errors,external};
const send=(method,params={})=>new Promise((done,fail)=>{
  const key=++id,timer=setTimeout(()=>{pending.delete(key);fail(Error(method+' timeout'));},15000);
  pending.set(key,{done:r=>{clearTimeout(timer);done(r);},fail:r=>{clearTimeout(timer);fail(r);}});
  socket.send(JSON.stringify({id:key,method,params}));
});
async function failedIntercept(requestId,error){
  // Navigating/releasing title media can cancel an in-flight static request.
  // CDP then rejects the late fulfillment; gameplay/API failures still fail QA.
  if(/Invalid InterceptionId/.test(error.message)){report.canceled_intercepts++;return;}
  errors.push(error.message);
  try{await send('Fetch.failRequest',{requestId,errorReason:'Failed'});}
  catch(failure){if(/Invalid InterceptionId/.test(failure.message))report.canceled_intercepts++;else errors.push(failure.message);}
}
socket.onmessage=async event=>{
  const m=JSON.parse(event.data);
  if(m.id){const p=pending.get(m.id);if(!p)return;pending.delete(m.id);m.error?p.fail(Error(m.error.message)):p.done(m.result);}
  else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);
  else if(m.method==='Fetch.requestPaused'){
    const {requestId,request}=m.params,url=new URL(request.url);
    if(publicClone && url.origin===pages.origin && url.pathname.startsWith(pages.pathname)){
      try {
        const relative=decodeURIComponent(url.pathname.slice(pages.pathname.length))||'index.html';
        assert.ok(!relative.split('/').includes('..')&&!relative.includes('\\'));
        if(liveStatic&&!['.mp3','.wav','.ogg','.m4a','.aac','.flac'].includes(extname(relative).toLowerCase())){
          report.published_static_requests++;
          await send('Fetch.continueRequest',{requestId});
          return;
        }
        const bytes=await readFile(resolve(webRoot,relative));
        const type={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json',
          '.png':'image/png','.svg':'image/svg+xml','.mp3':'audio/mpeg','.wav':'audio/wav'}[extname(relative)]||'application/octet-stream';
        await send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:type}],body:bytes.toString('base64')});
      }catch(error){await failedIntercept(requestId,error);}
      return;
    }
    if(publicClone && url.origin===cloud && url.pathname.startsWith('/api/')){
      try {
        const headers={Origin:pages.origin};
        for(const [k,v]of Object.entries(request.headers))if(['authorization','content-type','access-control-request-method','access-control-request-headers'].includes(k.toLowerCase()))headers[k]=v;
        if(request.method==='POST'&&url.pathname==='/api/players'){
          const body=JSON.parse(request.postData);const token=Object.entries(headers).find(([k])=>k.toLowerCase()==='authorization')?.[1];
          if(token)credentials.set(body.player_id,token);
        }
        const response=await fetch(new URL(url.pathname+url.search,base),{method:request.method,headers,
          ...(request.postData===undefined?{}:{body:request.postData})});
        const bytes=Buffer.from(await response.arrayBuffer());
        const returned=[...response.headers].filter(([k])=>k==='content-type'||k.startsWith('access-control-'))
          .map(([name,value])=>({name,value}));
        await send('Fetch.fulfillRequest',{requestId,responseCode:response.status,responseHeaders:returned,body:bytes.toString('base64')});
      }catch(error){await failedIntercept(requestId,error);}
      return;
    }
    const allowed=url.origin===base.origin||['data:','blob:'].includes(url.protocol);
    if(!allowed)external.push(url.origin);
    void send(allowed?'Fetch.continueRequest':'Fetch.failRequest',{requestId,...(allowed?{}:{errorReason:'BlockedByClient'})})
      .catch(error=>failedIntercept(requestId,error));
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
  const headers=publicClone?{Origin:pages.origin,Authorization:credentials.get(run.player_id)}:{};
  const response=await fetch(new URL('/api/runs?player_id='+run.player_id,base),{headers});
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
  await send('Page.navigate',{url:publicClone?targetBase.href:new URL('/?server=1',base).href});
  await until('window.__JUMPBUGI__?.phase === "ready" && __JUMPBUGI__.server.registeredNickname');
  assert.equal(await evaluate('__JUMPBUGI__.server.enabled'),true);
  await evaluate('document.getElementById("game-canvas").focus()');await key('Space',' ',32);
  assert.equal(await evaluate('__JUMPBUGI__.phase'),'transition');
  assert.equal(await evaluate('__JUMPBUGI__.engine.elapsed'),0);
  const first=await saved();
  report.checks.push('desktop natural game over is saved through actual local HTTP');
  await evaluate(`document.getElementById('nickname-edit-button').click();
    document.getElementById('nickname-input').value=${JSON.stringify(renamedNickname)};
    document.getElementById('nickname-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));`);
  await until('__JUMPBUGI__.server.registeredNickname === '+JSON.stringify(renamedNickname));
  const identity=await evaluate('JSON.parse(localStorage.getItem("jumpbugi.web.v1.identity"))');
  assert.notEqual(identity.player_id,first.player_id);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await send('Page.navigate',{url:publicClone?targetBase.href:new URL('/?server=1',base).href});
  await until('window.__JUMPBUGI__?.phase === "ready" && __JUMPBUGI__.server.registeredNickname === '+JSON.stringify(renamedNickname));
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
  const previous=await(await fetch(new URL('/api/runs?player_id='+first.player_id,base),
    {headers:publicClone?{Origin:pages.origin,Authorization:credentials.get(first.player_id)}:{}})).json();
  assert.equal(previous.items.find(r=>r.run_id===first.run_id).nickname,first.nickname);
  report.checks.push('mobile touch start/swipe parry score and new nickname UUID are saved; prior ownership remains');
  const screenshot=await send('Page.captureScreenshot',{format:'png'});
  await writeFile(resolve(output,'local-mobile-result.png'),Buffer.from(screenshot.data,'base64'));
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.passed=true;
}catch(error){report.failure=error.stack;process.exitCode=1;}
finally{await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');socket.close();
  console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,failure:report.failure,output}));}
