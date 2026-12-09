// Disposable local browser only. No hosted URLs, accounts or provider credentials.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
assert.equal(process.env.GITHUB_ACTIONS,'true');
assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');
const origin='http://127.0.0.1:4173';
const profile=await mkdtemp(join(tmpdir(),'samaj-browser-'));
const chrome=spawn('google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-address=127.0.0.1','--remote-debugging-port=9222','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
let ws;
const pending=new Map(),exceptions=[];
let seq=0;
async function until(fn,label,timeout=15000){
 const end=Date.now()+timeout;
 while(Date.now()<end){if(await fn())return;await sleep(100);}
 throw Error('Browser assertion timed out: '+label);
}
try{
 let tab;
 await until(async()=>{try{tab=(await (await fetch('http://127.0.0.1:9222/json/list')).json()).find(t=>t.type==='page');return !!tab;}catch{return false;}},'Chrome ready');
 ws=new WebSocket(tab.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
 ws.addEventListener('message',event=>{
  const msg=JSON.parse(event.data);
  if(msg.method==='Runtime.exceptionThrown')exceptions.push(msg.params.exceptionDetails.text);
  if(msg.id&&pending.has(msg.id)){const p=pending.get(msg.id);pending.delete(msg.id);clearTimeout(p.timer);msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result);}
 });
 const send=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},15000);
  pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));
 });
 const evaluate=async expression=>{
  const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(result.exceptionDetails)throw Error('Browser evaluation failed');
  return result.result.value;
 };
 const expect=async(expression,label)=>until(()=>evaluate(expression),label);
 const contains=s=>'document.body.innerText.includes('+JSON.stringify(s)+')';
 const click=selector=>evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
 const route=async(name,condition)=>{
  await click('nav a[href="#/'+name+'"]');
  await expect(condition,'route '+name);
 };
 const fit=()=>expect('document.documentElement.scrollWidth <= innerWidth+1','no page-wide horizontal overflow');
 const type=async(selector,value)=>{
  await evaluate('(()=>{const el=document.querySelector('+JSON.stringify(selector)+');el.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event("input",{bubbles:true}));})()');
 };
 await send('Page.enable');await send('Runtime.enable');await send('Network.enable');
 // Local API and site only; block external web fonts and other HTTP(S) origins.
 await send('Fetch.enable',{patterns:[{urlPattern:'http*',requestStage:'Request'}]});
 ws.addEventListener('message',event=>{
  const msg=JSON.parse(event.data);
  if(msg.method!=='Fetch.requestPaused')return;
  const p=msg.params;let local=false;
  try{const u=new URL(p.request.url);local=['http://127.0.0.1:4173','http://127.0.0.1:54321'].includes(u.origin);}catch{}
  void send(local?'Fetch.continueRequest':'Fetch.failRequest',local?{requestId:p.requestId}:{requestId:p.requestId,errorReason:'BlockedByClient'}).catch(()=>{});
 });
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await send('Page.navigate',{url:origin+'/'});
 await expect('document.querySelectorAll("nav a").length===11 && '+contains('આ વિષયમાં યોગ્ય સમાચાર હજી ઉપલબ્ધ નથી'),'mobile home and six topics');
 await fit();
 await route('topic/ai-technology','!!document.querySelector(".topic-overview") && '+contains('હાલ વિશ્વસનીય overview'));
 await fit();
 await route('radar','document.querySelectorAll(".radar-card").length===6 && document.querySelector(".world-radar")?.getAttribute("aria-busy")==="false" && '+contains('હજી પ્રકાશિત પુરાવા આધારિત આવૃત્તિ નથી'));
 await fit();
 await route('future',contains('હાલ સમીક્ષા કરેલી આગામી તારીખો ઉપલબ્ધ નથી'));
 await fit();
 // Force one public API failure and recover via the actual Retry control.
 await send('Network.setBlockedURLs',{urls:['*://127.0.0.1:54321/rest/v1/rpc/samaj_future_watch*']});
 await click('.future-watch button');
 await expect(contains('આગામી ઘટનાઓ હાલ ચકાસી શકાઈ નથી.'),'calendar failure state');
 await send('Network.setBlockedURLs',{urls:[]});
 await click('.future-watch button');
 await expect(contains('હાલ સમીક્ષા કરેલી આગામી તારીખો ઉપલબ્ધ નથી'),'calendar retry');
 await route('opportunities',contains('પૂરતા સંગ્રહિત પુરાવા ધરાવતો સંકેત મળ્યો નથી'));
 await evaluate('(()=>{const s=document.querySelector(".opportunity-filter select");s.value="learning";s.dispatchEvent(new Event("change",{bubbles:true}));})()');
 await fit();
 await route('ask','!!document.querySelector(".ask-form input")');
 await type('.ask-form input','NVIDIA');
 await expect('!document.querySelector(".ask-form button[type=submit]").disabled','question entered');
 await click('.ask-form button[type=submit]');
 await expect(contains('પૂરતા મેળ ખાતા પ્રકાશિત પુરાવા મળ્યા નથી'),'retrieval empty result');
 await click('.ask-form button[type=button]');
 await expect('document.querySelector(".ask-form input").value==="" && !'+contains('પૂરતા મેળ ખાતા પ્રકાશિત પુરાવા મળ્યા નથી'),'clear result');
 await fit();
 await evaluate('location.hash="#/article/999999"');
 await expect(contains('આ લેખ ઉપલબ્ધ નથી અથવા પ્રકાશનમાંથી પાછો ખેંચાયો છે.'),'missing article');
 await evaluate('location.hash="#/article/0"');
 await expect('!!document.querySelector("main [role=alert]")','invalid article');
 await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
 await route('radar','document.querySelector(".world-radar")?.getAttribute("aria-busy")==="false"');
 await fit();
 await send('Page.navigate',{url:origin+'/admin'});
 await expect(contains('Editor Login')+' && !!document.querySelector("input[type=password]")','admin route login only');
 assert.equal(exceptions.length,0,'Unhandled browser exceptions');
 console.log('PASS Chromium local API navigation, mobile and desktop fit, retry, Ask clear, missing article and editor login');
}finally{
 ws?.close();chrome.kill();await sleep(500);await rm(profile,{recursive:true,force:true});
}
