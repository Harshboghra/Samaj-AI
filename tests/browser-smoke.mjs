// Disposable local browser only. No hosted URLs, accounts or provider credentials.
import {rehearseRestore} from './isolated-restore.mjs';
import {checkPreviousClient,workload} from './loopback-workload.mjs';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {spawn,execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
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
 await click('.nav-toggle');
 await expect('document.querySelector(".nav-toggle").getAttribute("aria-expanded")==="true" && document.querySelector("nav").classList.contains("expanded") && document.querySelector("nav").scrollWidth<=document.querySelector("nav").clientWidth+1','mobile menu exposes all links');
 await fit();
 await evaluate('document.querySelector("nav a").focus()')
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
 await expect('document.activeElement===document.querySelector(".nav-toggle") && document.activeElement.getAttribute("aria-expanded")==="false"','Escape collapses menu and restores focus')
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
 // Seed authored evidence only after the real empty-state and denial checks.
 const sql=input=>execFileSync('docker',['exec','-i','supabase_db_samaj-local','psql','-X','-q','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input,stdio:['pipe','ignore','inherit']});
 sql("set samaj.test_environment='disposable-browser';\n"+readFileSync(new URL('./browser-fixtures.sql',import.meta.url),'utf8'));
 await checkPreviousClient();
 rehearseRestore();
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:700,deviceScaleFactor:1,mobile:true});
 await send('Network.setCacheDisabled',{cacheDisabled:true});
 await send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:160000,uploadThroughput:80000});
 await send('Page.navigate',{url:origin+'/?synthetic-slow'});
 await expect('!!document.querySelector("main .loading[role=status]")','slow connection loading status');
 await expect('document.querySelectorAll(".story-card").length===2','slow connection cards');
 const timing=await evaluate('({cards:Math.round(performance.now()),fcp:Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime||0),resources:performance.getEntriesByType("resource").filter(r=>r.name.startsWith(location.origin+"/assets/")).length})');
 console.log('MEASURE uncached Chromium 320px 150ms 160000Bps FCP_ms='+timing.fcp+' cards_observed_ms='+timing.cards+' initial_assets='+timing.resources);
 await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 await send('Network.setCacheDisabled',{cacheDisabled:false});
 await fit();
 await type('main .search input','તાલીમ');
 await expect(contains('“તાલીમ” માટે પરિણામો')+' && document.activeElement===document.querySelector("main .search input")','search retains keyboard focus');
 await fit();
 await send('Network.setBlockedURLs',{urls:['*://127.0.0.1:54321/rest/v1/rpc/samaj_article_history*']});
 await click('.card-title');
 await expect(contains('સંબંધિત સમાચાર હાલ ઉપલબ્ધ નથી.'),'optional history outage is isolated');
 await send('Network.setBlockedURLs',{urls:[]});
 await expect('document.querySelectorAll(".truth-source blockquote").length===2 && document.querySelectorAll(".developing-stories li").length===2','grounded claims and curated timeline');
 await expect('document.activeElement===document.querySelector("main")','route focus');
 await expect('!!document.querySelector(".chain-nodes [role=img][aria-label]")','relationship symbol has an accessible label');
 await expect('!!document.querySelector(".chain-edge") && '+contains('સંભાવના · પુષ્ટિ નથી'),'hypothesis labelled separately');
 await fit();
 await send('Emulation.setDeviceMetricsOverride',{width:768,height:1024,deviceScaleFactor:1,mobile:true});
 await fit();
 await send('Network.setBlockedURLs',{urls:['*://127.0.0.1:54321/rest/v1/news_topic_versions*']});
 await route('topic/ai-technology','!!document.querySelector(".snapshot-error button") && document.querySelectorAll(".story-card").length===2');
 await fit();
 await send('Network.setBlockedURLs',{urls:[]});
 await click('.snapshot-error button');
 await expect('!!document.querySelector(".topic-changes .change-list a") && document.querySelectorAll(".story-card").length===2','recover snapshots while list stays available');
 await fit();
 await route('radar','!!document.querySelector(".radar-card .change-links") && document.querySelectorAll(".radar-card").length===6');
 await fit();
 await send('Emulation.setDeviceMetricsOverride',{width:320,height:700,deviceScaleFactor:1,mobile:true});
 await route('future','document.querySelector(".future-watch .change-links a")?.hostname==="fixture.invalid"');
 await fit();
 await route('opportunities','document.querySelectorAll(".opportunity-radar .radar-card").length===2');
 await evaluate('(()=>{const s=document.querySelector(".opportunity-filter select");s.value="employment";s.dispatchEvent(new Event("change",{bubbles:true}));})()');
 await expect(contains('પૂરતા સંગ્રહિત પુરાવા ધરાવતો સંકેત મળ્યો નથી'),'empty filtered category');
 await route('ask','!!document.querySelector(".ask-form input")');
 await type('.ask-form input','તાલીમ');
 await click('.ask-form button[type=submit]');
 await expect('document.querySelectorAll(".ask-samaj .radar-card").length===2','retrieval with published evidence');
 await click('.ask-samaj details summary');
 await expect('document.querySelector(".ask-samaj details[open] .change-links a")?.hostname==="fixture.invalid"','retrieved evidence source');
 await fit();
 // Revalidate a visible answer without replaying the search text.
 sql("update public.news_articles set status='draft' where original_url='https://fixture.invalid/document/1'");
 await send('Network.setBlockedURLs',{urls:['*://127.0.0.1:54321/rest/v1/rpc/samaj_search*']});
 await evaluate("document.dispatchEvent(new Event('visibilitychange'))");
 await expect('document.querySelectorAll(".ask-samaj .radar-card").length===1 && document.querySelector(".ask-form input").value==="તાલીમ"','withdrawn answer removed with search disabled');
 await send('Network.setBlockedURLs',{urls:[]});
 await evaluate('location.hash="#/missing-page"');
 await expect(contains('આ પાનું મળ્યું નથી')+' && !document.querySelector(".story-list")','unrecognized route');
 await evaluate('history.back()');
 await expect('!!document.querySelector(".ask-form")','back navigation');
 // Withdraw only the fixture with the dated claim. An explicit refresh must drop it.
 await route('future','!!document.querySelector(".future-date")');
 sql("update public.news_articles set status='draft' where original_url='https://fixture.invalid/document/2'");
 await click('.future-watch button');
 await expect(contains('હાલ સમીક્ષા કરેલી આગામી તારીખો ઉપલબ્ધ નથી'),'withdrawn event disappears');
 await send('Page.navigate',{url:origin+'/admin'});
 await expect(contains('Editor Login')+' && !!document.querySelector("input[type=password]")','admin route login only');
 // A fresh local identity can read the withdrawn draft only after an operator grants membership.
 const localAuth=createClient('http://127.0.0.1:54321',process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  {auth:{persistSession:false,autoRefreshToken:false}});
 const email='browser-'+randomUUID()+'@example.org',password=randomBytes(24).toString('hex');
 const signup=await localAuth.auth.signUp({email,password});
 assert.equal(signup.error,null);
 const userId=signup.data.user.id;
 assert.match(userId,/^[a-f0-9-]{36}$/i);
 await localAuth.auth.signOut();
 const login=async()=>{
  await type('input[type=email]',email);await type('input[type=password]',password);
  await click('.admin-login button');
 };
 await login();
 await expect(contains('Access restricted'),'ordinary account restricted');
 await click('header button');
 await expect(contains('Editor Login'),'ordinary account signed out');
 sql("insert into public.news_admin_members(user_id) values ('"+userId+"'::uuid)");
 await login();
 await expect(contains('Review Queue')+' && !!document.querySelector(".admin-item")','authorized editor sees the test draft');
 await evaluate('window.__previousDocument=true');
 await send('Page.reload',{ignoreCache:true});
 await expect('!window.__previousDocument && !!document.querySelector(".admin-item")','editor session restored after reload');
 await click('.admin-item');
 await expect(contains('Review Article #'),'editor can open fixture draft');
 await type('.admin-layout input[lang=gu]','સ્થાનિક પરીક્ષણ માટે સંપાદિત તાલીમનો અહેવાલ');
 await expect(contains('Save your edits before recording a decision.'),'unsaved editorial change marked');
 await click('.admin-layout section:nth-child(2) button');
 await expect(contains('Saved Gujarati changes.'),'editor saved synthetic change');
 sql("delete from public.news_admin_members where user_id='"+userId+"'::uuid");
 await evaluate("document.dispatchEvent(new Event('visibilitychange'))");
 await expect(contains('Access restricted'),'visibility revalidates revoked membership');
 await expect('!document.querySelector(".admin-item") && !'+contains('Review Article #'),'revoked access clears opened draft on refresh');
 await fit();
 await click('header button');
 await expect(contains('Editor Login')+' && !document.querySelector(".admin-item")','sign-out clears private workspace');
 console.log('PASS ordinary and editor sessions, reload recovery, real draft access, revocation and sign-out');
 console.log('PASS mobile, tablet and desktop, keyboard Escape, failed topic snapshots and isolated retry');
 await click('header a[href="/legal.html"]');
 await expect('location.pathname==="/legal.html" && document.documentElement.lang==="gu" && document.querySelectorAll("main a").length>=9','Gujarati legal downloads');
 await expect('Array.from(document.querySelectorAll("main a")).every(a=>a.getBoundingClientRect().height>=44)','legal links have usable touch targets');
 await fit();
 await click('main > a[href="./"]');
 await expect('location.pathname==="/" && document.querySelectorAll("nav a").length===11','return to news from license page');
 console.log('PASS Gujarati legal downloads, mobile target size and return navigation');
 assert.equal(exceptions.length,0,'Unhandled browser exceptions');
 await workload();
 console.log('PASS populated local evidence, topic comparison, timeline, calendar retraction, opportunities, Ask, mobile focus and history');
 console.log('PASS Chromium local API navigation, mobile and desktop fit, retry, Ask clear, missing article and editor login');
}finally{
 ws?.close();chrome.kill();await sleep(500);await rm(profile,{recursive:true,force:true});
}
