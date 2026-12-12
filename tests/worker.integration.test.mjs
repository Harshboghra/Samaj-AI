import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/news-ai/index.js';

// Isolated fixtures exercise the full Worker boundary, never production records.
const title='Delta announces investment in electricity grid technology';
const first='Delta announced investment in grid technology with Grid Partners to improve electricity reliability.';
const second='Delta said Grid Partners will research electricity reliability before the project proceeds.';
const input={articleId:99,title,excerpt:first+' '+second,url:'https://official.example/announcement',publisher:'Delta',source:{source_kind:'primary',origin_group:'delta',owned_entities:['Delta'],allowed_hosts:['official.example']}};
const english={title,description:first,overview:first,why:'The announcement attributes its purpose to electricity reliability research.',humanImpact:'An impact in India is not established by the available evidence.',outlook:'Further results may clarify whether the intended improvement is achieved.',chainImpacts:[],intelligence:{topics:['ai-technology'],selection:'useful',conflict:false,claims:[{text:first,kind:'attributed_report',evidenceRefs:['99:1']},{text:second,kind:'attributed_report',evidenceRefs:['99:2']}],entities:['Delta','Grid Partners'],eventKey:'delta-grid-investment',subtopic:null,change:'new_fact',relationships:[{from:'Delta',to:'Grid Partners',kind:'analysis',explanation:'The two statements connect the investment announcement with the partners’ planned reliability research.',claims:[0,1]}]}};
const translations=['ડેલ્ટાએ વીજળીની ગ્રીડ ટેકનોલોજીમાં રોકાણની જાહેરાત કરી','ડેલ્ટાએ ભાગીદાર સાથે વીજળીની વિશ્વસનીયતા માટે રોકાણ જાહેર કર્યું છે.','કંપનીના અહેવાલ મુજબ આ રોકાણ વીજળીની વિશ્વસનીયતા સુધારવા માટે કરવામાં આવશે.','કંપનીએ વીજળીની વિશ્વસનીયતા માટે સંશોધન કરવાનો હેતુ જણાવ્યો છે.','ઉપલબ્ધ પુરાવાથી ભારત પરની ચોક્કસ અસર જાણી શકાતી નથી.','આગળના સંશોધનનાં પરિણામો મળ્યા પછી વધુ માહિતી જાણી શકાય છે.','કંપનીની બંને જાહેરાતો રોકાણ અને ભાગીદારના સંશોધન વચ્ચેનું જોડાણ દર્શાવે છે.'];
function environment(reject=false){const calls=[];return {calls,env:{SAMAJ_ENVIRONMENT:'production',SAMAJ_ENABLE_AI:'true',NEWS_ANALYZE_TOKEN:'isolated-test',AI:{run:async(model,args)=>{calls.push({model,args});return calls.length===1?{response:structuredClone(english.intelligence),usage:{neurons:10}}:calls.length===2?{response:structuredClone(english),usage:{neurons:5}}:calls.length===3?{translations}: {response:{grounded:!reject,gujaratiAccurate:true,conditionalImpacts:true,reason:reject?'Unsupported causation':'Grounded fixture'},usage:{neurons:5}};}}}};}
const request=()=>new Request('https://worker.example',{method:'POST',headers:{'x-news-token':'isolated-test','content-type':'application/json'},body:JSON.stringify(input)});
test('Worker resolves exact evidence, translates connected analysis and returns auditable usage',async()=>{
 const {env,calls}=environment();const response=await worker.fetch(request(),env);const result=await response.json();
 assert.equal(response.status,200,JSON.stringify(result));assert.equal(calls.length,4);
 assert.equal(result.intelligence.claims[0].evidence[0].quote,first);
 assert(result.intelligence.claims[0].text.startsWith('According to Delta,'));
 assert.deepEqual(result.intelligence.relationships[0].claims,[0,1]);
 assert.equal(result.quality.implementation,'production-v1.5');assert.equal(result.quality.groundingScope,'selected_claims_only');assert.equal(result.usage.length,4);
});
test('Worker withholds output when final audit rejects a causal statement',async()=>{
 const {env}=environment(true);const response=await worker.fetch(request(),env);const result=await response.json();
 assert.equal(response.status,422);assert.equal(result.error,'quality_rejected');assert.equal(result.draft,undefined);
});

test('discovery headline numbers do not overwrite a separately grounded generated headline',async()=>{
 const {env,calls}=environment();const body={...input,title:input.title+' in 2026'};
 const response=await worker.fetch(new Request('https://worker.example',{method:'POST',headers:{'x-news-token':'isolated-test','content-type':'application/json'},body:JSON.stringify(body)}),env);
 assert.equal(response.status,200);
 assert.equal(calls[2].args.text[0],english.title);
});

test('grounding auditor cannot use unselected document text as claim evidence',async()=>{
 const {env,calls}=environment();const body={...input,excerpt:input.excerpt+' An unrelated unselected explanation says a tax incentive caused the project.'};
 const response=await worker.fetch(new Request('https://worker.example',{method:'POST',headers:{'x-news-token':'isolated-test','content-type':'application/json'},body:JSON.stringify(body)}),env);
 assert.equal(response.status,200);
 const auditInput=calls[3].args.messages[1].content;
 assert.equal(calls[1].args.messages[1].content.includes('tax incentive'),false);
 assert.equal(auditInput.includes('tax incentive'),false);
 assert(auditInput.includes(first));assert(auditInput.includes(second));
});

test('ungrounded optional subtopic is omitted with a receipt while factual gates still run',async()=>{
 const {env}=environment();const original=env.AI.run;let firstCall=true;
 env.AI.run=async(...args)=>{const r=await original(...args);if(firstCall){firstCall=false;r.response.subtopic={key:'invented-unrelated-theme',name:'Invented Theme',topic:'ai-technology'};}return r;};
 const response=await worker.fetch(request(),env);const body=await response.json();
 assert.equal(response.status,200,JSON.stringify(body));assert.equal(body.intelligence.subtopic,null);
 assert.deepEqual(body.quality.omittedOptionalMetadata,[{field:'subtopic',reason:'ungrounded_subtopic'}]);
 assert(body.intelligence.claims.length>0);
});

test('the model cannot add public metadata or replace the Worker receipt',async()=>{
 const {env,calls}=environment();const run=env.AI.run;
 env.AI.run=async(...args)=>{
  const out=await run(...args);
  if(calls.length===1){
   out.response.extra='discard';
   out.response.claims[0].extra='discard';
   out.response.relationships[0].extra='discard';
  }
  if(calls.length===4)Object.assign(out.response,{version:'discard',passed:false,extra:'discard'});
  return out;
 };
 const response=await worker.fetch(request(),env);const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.quality.version,'gu-evidence-v3');assert.equal(body.quality.passed,true);
 assert.equal(JSON.stringify(body).includes('discard'),false);
});

test('an unsupported relationship quantity in either language stops before final audit',async()=>{
 for(const phase of [1,3]){
  const {env,calls}=environment();const run=env.AI.run;
  env.AI.run=async(...args)=>{
   const out=await run(...args);
   if(calls.length===phase){
    if(phase===1)out.response.relationships[0].explanation+=' 17%';
    else out.translations=[...out.translations.slice(0,-1),out.translations.at(-1)+' ૧૭%'];
   }
   return out;
  };
  const response=await worker.fetch(request(),env);const result=await response.json();
  assert.equal(result.reason,'unsupported_quantity');assert.equal(result.draft,undefined);
  assert.equal(calls.length,phase);
 }
});

test('malformed or ambiguous inputs do not invoke inference',async()=>{
 for(const body of [null,{...input,candidates:{}},{...input,candidates:[null]},{...input,candidates:[{...input,id:input.articleId}]}]){
  const {env,calls}=environment();
  const response=await worker.fetch(new Request(request(),{body:JSON.stringify(body)}),env);
  assert.equal(response.status,400);assert.equal(calls.length,0);
 }
});
test('provider diagnostics stay private while quota and capacity decisions survive',async()=>{
 for(const [message,expected] of [['4006','quota'],['429','capacity'],['bad response','unexpected'],['invalid_private_details','unexpected']]){
  const {env}=environment();
  env.AI.run=async()=>{throw Error(message+' fixture-private-diagnostic');};
  const result=await (await worker.fetch(request(),env)).json();
  assert.ok(result.reason.includes(expected));assert.equal(JSON.stringify(result).includes('fixture-private-diagnostic'),false);
 }
});

test('missing switches, staging and an unbound Worker never call a provider',async()=>{
 for(const override of [{SAMAJ_ENVIRONMENT:undefined},{SAMAJ_ENVIRONMENT:'staging'},{SAMAJ_ENABLE_AI:undefined},{AI:null}]){
  const {env,calls}=environment();
  const result=await worker.fetch(request(),{...env,...override});
  assert.equal(result.status,503);assert.equal(calls.length,0);
 }
});

test('Worker withholds Gujarati copy when the translation audit fails independently',async()=>{
 const {env,calls}=environment();
 const run=env.AI.run;
 env.AI.run=async(...args)=>{
  const answer=await run(...args);
  if(calls.length===4)answer.response.gujaratiAccurate=false;
  return answer;
 };
 const response=await worker.fetch(request(),env);
 const result=await response.json();
 assert.equal(calls.length,4);
 assert.equal(response.status,422);
 assert.equal(result.error,'quality_rejected');
 assert.equal(result.draft,undefined);
});
