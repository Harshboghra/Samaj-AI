import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewClaims} from '../src/services/claimReview.mjs';
const now=Date.parse('2026-01-10T00:00:00Z');
const text='Fixture statement supported by a retained source.';
const row=(extra={})=>({claim_index:0,claim_text:text,claim_kind:'attributed_report',quote:text,publisher:'Fixture',origin_group:'fixture',source_type:'primary',evidence_url:'https://example.invalid/a',checked_at:'2026-01-09T00:00:00Z',...extra});
const article=(kind='attributed_report',rows=[row()])=>({evidence_state:'primary_document',intelligence:{claims:[{text,kind}]},news_claim_evidence:rows});
test('primary announcement remains attributed, not verified fact',()=>{
 const r=reviewClaims(article(),now)[0];assert.equal(r.state,'attributed');assert.equal(r.sources.length,1);assert.equal(r.text,text);
});
test('confirmed claim requires two distinct stored independent origins',()=>{
 const a=row({claim_kind:'confirmed_fact',source_type:'independent'});
 const b={...a,evidence_url:'https://example.invalid/b',origin_group:'another'};
 assert.equal(reviewClaims(article('confirmed_fact',[a,b]),now)[0].state,'corroborated');
 for(const rows of [[a],[a,{...b,origin_group:a.origin_group}],[a,{...b,source_type:'primary'}],[row({claim_kind:'confirmed_fact'})]])assert.equal(reviewClaims(article('confirmed_fact',rows),now)[0].state,'unavailable');
});
test('no unsupported claim text or unsafe source is returned',()=>{
 for(const e of [{claim_text:'different'},{claim_kind:'confirmed_fact'},{quote:''},{origin_group:''},{checked_at:'bad'},{checked_at:'2026-01-11T00:00:00Z'},{evidence_url:'javascript:alert(1)'},{evidence_url:'https://user:pass@example.invalid'}]){
  const r=reviewClaims(article('attributed_report',[row(e)]),now)[0];assert.equal(r.state,'unavailable');assert.equal(r.text,null);assert.deepEqual(r.sources,[]);
 }
});
test('legacy and disputed articles do not get upgraded; duplicates collapse',()=>{
 for(const state of ['legacy_attributed','disputed','pending','insufficient'])assert.deepEqual(reviewClaims({...article(),evidence_state:state},now),[]);
 assert.deepEqual(reviewClaims(null,now),[]);
 assert.equal(reviewClaims(article('attributed_report',[row(),row()]),now)[0].sources.length,1);
});
test('mixed claims remain separate and attributed claims are not upgraded',()=>{
 const a=article('attributed_report',[row({source_type:'independent'}),row({source_type:'independent',origin_group:'second',evidence_url:'https://example.invalid/b'})]);
 a.intelligence.claims.push({text:'Another fixture claim',kind:'confirmed_fact'});
 const r=reviewClaims(a,now);assert.equal(r[0].state,'attributed');assert.equal(r[1].state,'unavailable');
});

test('one document with different origin labels or one normalized origin cannot corroborate itself',()=>{
 const first=row({claim_kind:'confirmed_fact',source_type:'independent'});
 for(const extra of [{origin_group:'another',evidence_url:first.evidence_url+'?utm_source=rss#quote'},
                      {origin_group:' FIXTURE ',evidence_url:'https://example.invalid/second'}]){
  assert.equal(reviewClaims(article('confirmed_fact',[first,{...first,...extra}]),now)[0].state,'unavailable');
 }
});

test('an attributed report without a primary source also needs both independent documents',()=>{
 const first=row({source_type:'independent'});
 const copy={...first,origin_group:'other',evidence_url:first.evidence_url+'?utm_source=duplicate'};
 for(const rows of [[first],[first,copy]]){
  assert.equal(reviewClaims(article('attributed_report',rows),now)[0].state,'unavailable');
 }
});
