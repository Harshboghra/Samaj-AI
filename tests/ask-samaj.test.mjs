import test from 'node:test';
import assert from 'node:assert/strict';
import {questionTerms,findNewsAnswers,refreshNewsAnswers} from '../src/services/askSamaj.mjs';
const now=Date.parse('2026-01-10T00:00:00Z');
const claim='NVIDIA announced new AI developer tools.';
const fixture=(id=1,extra={})=>({id,title_gu:'NVIDIA AI સમાચાર',description_gu:'નવી ટેકનોલોજી અંગે જાહેરાત.',original_title:'NVIDIA announces AI tools',original_url:'https://example.invalid/'+id,source_published_at:'2026-01-08T00:00:00Z',published_at:'2026-01-09T00:00:00Z',evidence_state:'primary_document',intelligence:{claims:[{text:claim,kind:'attributed_report'}]},news_claim_evidence:[{claim_index:0,claim_text:claim,claim_kind:'attributed_report',quote:claim,publisher:'Fixture',origin_group:'fixture',source_type:'primary',evidence_url:'https://example.invalid/evidence',checked_at:'2026-01-09T00:00:00Z'}],...extra});
const searchResult=(ids)=>({articles:ids.map(id=>({id})),total:ids.length,subtopics:[]});
const run=(q,options={})=>findNewsAnswers(q,{search:async()=>searchResult([1]),article:async id=>fixture(id),now,...options});
test('Gujarati question words are excluded; bounded input and exact terms',()=>{
 assert.deepEqual(questionTerms('NVIDIA વિશે શું થયું?'),['nvidia']);
 assert.deepEqual(questionTerms('What is NVIDIA AI?'),['nvidia','ai']);
 for(const s of ['','શું થયું?','a b c','one two three four','x'.repeat(121),'AI\nNVIDIA'])assert.deepEqual(questionTerms(s),[]);
});
test('returns existing Gujarati summary and matching retained source, not generated answer',async()=>{
 const r=await run('NVIDIA વિશે શું થયું?');assert.equal(r.state,'ready');assert.equal(r.answers[0].summary,fixture().description_gu);assert.equal(r.answers[0].claims[0].sources[0].url,'https://example.invalid/evidence');
});
test('all search terms intersect; no unsupported or substring-only answer',async()=>{
 const r=await run('NVIDIA AI',{search:async t=>searchResult(t==='nvidia'?[1,2]:[2,3])});
 assert.deepEqual(r.answers.map(a=>a.articleId),[2]);
 assert.equal((await run('train')).state,'empty');
 assert.equal((await run('AI',{article:async()=>fixture(1,{title_gu:'train',description_gu:'train',original_title:'train',intelligence:{claims:[]}})})).state,'empty');
});
test('withdrawn, legacy, unsafe and unsupported records are not presented',async()=>{
 for(const a of [null,fixture(1,{evidence_state:'legacy_attributed'}),fixture(1,{news_claim_evidence:[]}),fixture(1,{original_url:'javascript:alert(1)'}),fixture(1,{published_at:'2026-01-11T00:00:00Z'}),fixture(2)]){
  assert.equal((await run('NVIDIA',{article:async()=>a})).state,'empty');
 }
});
test('bounded requests and no query on invalid input',async()=>{
 let searched=[],details=[];
 const r=await run('NVIDIA AI',{search:async t=>{searched.push(t);return searchResult(Array.from({length:20},(_,i)=>i+1))},article:async id=>{details.push(id);return fixture(id)}});
 assert.equal(searched.length,2);assert.equal(details.length,6);assert.equal(r.answers.length,3);
 assert.equal((await run('શું થયું?',{search:async()=>{throw Error('unexpected')}})).state,'invalid');
});
test('API failure and abort are not treated as no evidence',async()=>{
 await assert.rejects(run('NVIDIA',{search:async()=>{throw Error('unavailable')}}),/unavailable/);
 const c=new AbortController();c.abort();await assert.rejects(run('NVIDIA',{signal:c.signal}),/Cancelled/);
});
test('revalidation checks existing IDs once and drops withdrawn and mismatched results',async()=>{
 const ids=[];
 const article=async id=>{ids.push(id);return id===2?null:fixture(id===3?4:id)};
 const result=await refreshNewsAnswers('AI',[1,1,2,3],{article,now});
 assert.deepEqual(ids,[1,2,3]);
 assert.deepEqual(result.answers.map(a=>a.articleId),[1]);
 assert.equal((await refreshNewsAnswers('AI',[2],{article,now})).state,'empty');
});
