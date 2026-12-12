import test from 'node:test';
import assert from 'node:assert/strict';
import { RADAR_TOPICS,summarizeRadarTopic,loadRadar } from '../src/services/worldRadar.mjs';
const now=Date.parse('2026-01-06T00:00:00Z');
const slug='ai-technology';
const entry=(id,extra={})=>({article_id:id,summary:'Fixture '+id,source_url:'https://example.invalid/'+id,source_date:'2026-01-03T00:00:00Z',change:'new_fact',...extra});
const version=(n,developments,extra={})=>({topic_slug:slug,version:n,created_at:'2026-01-0'+(n+2)+'T00:00:00Z',summary_gu:'Fixture summary',developments,...extra});
const summary=rows=>summarizeRadarTopic(slug,rows,now);
test('six fixed topics; newest source date and consecutive comparison only',()=>{
 assert.equal(RADAR_TOPICS.length,6);
 assert.equal(new Set(RADAR_TOPICS.map(t=>t.slug)).size,6);
 const result=summary([version(1,[entry(1)]),version(2,[entry(1),entry(2)])]);
 assert.equal(result.state,'ready');assert.equal(result.latestEntry.articleId,2);
 assert.equal(result.changeCount,1);assert.equal(result.olderSnapshot,false);
});
test('empty, missing comparison and older snapshot are distinct',()=>{
 assert.deepEqual(summary([]),{state:'empty'});
 const one=summary([version(1,[entry(1)])]);
 assert.equal(one.state,'ready');assert.equal(one.changeCount,null);assert.equal(one.olderSnapshot,true);
 assert.equal(summary([version(1,[entry(1)]),version(3,[entry(2)])]).changeCount,null);
});
test('malformed, future, duplicate and unsafe snapshot records fail closed',()=>{
 for(const row of [null,version(1,[]),version(1,[entry(1),entry(1)]),
  version(1,[entry(1,{source_url:'javascript:alert(1)'})]),
  version(1,[entry(1,{source_url:'https://user:pass@example.invalid'})]),
  version(1,[entry(1,{source_date:'2026-01-04T00:00:00Z'})]),
  version(1,[entry(1)],{topic_slug:'commodities'}),
  version(1,[entry(1)],{created_at:'2026-01-07T00:00:00Z'})]){
  assert.deepEqual(summary([row]),{state:'unavailable'});
 }
 assert.deepEqual(summary([version(1,[entry(1)]),version(1,[entry(2)])]),{state:'unavailable'});
});
test('one topic failing does not hide others; no invented news',async()=>{
 const seen=[];
 const rows=await loadRadar(async topic=>{seen.push(topic);if(topic===slug)throw Error('fixture failure');return [];},undefined,now);
 assert.equal(seen.length,6);assert.equal(rows.length,6);
 assert.equal(rows.find(r=>r.slug===slug).state,'unavailable');
 assert.equal(rows.filter(r=>r.state==='empty').length,5);
});
test('aborted requests are not turned into fresh results',async()=>{
 const controller=new AbortController();controller.abort();
 await assert.rejects(loadRadar(async()=>{throw Object.assign(Error('cancelled'),{name:'AbortError'});},controller.signal,now),/cancelled/);
});
