import test from 'node:test';
import assert from 'node:assert/strict';
import {istDay,upcomingEvents} from '../src/services/futureWatch.mjs';
const now=Date.parse('2026-01-05T19:00:00Z');
const row=(id,date,extra={})=>({article_id:id,event_date:date,title_gu:'Fixture title',publisher:'Fixture',claim_text:'Fixture announcement',source_published_at:'2026-01-03T00:00:00Z',evidence_url:'https://example.invalid/'+id,...extra});
test('IST date boundary; upcoming days ordered without inferring time',()=>{
 assert.equal(istDay(now),'2026-01-06');
 const rows=upcomingEvents([row(2,'2026-01-07'),row(1,'2026-01-06'),row(3,'2026-01-05'),row(4,'2026-05-01')],now);
 assert.deepEqual(rows.map(x=>x.article_id),[1,2]);
});
test('no data is distinct from malformed data',()=>{
 assert.deepEqual(upcomingEvents([],now),[]);
 assert.equal(upcomingEvents(null,now),null);
 assert.equal(upcomingEvents([row(1,'2026-02-30')],now),null);
});
test('unsafe sources, invalid dates and future source timestamps rejected',()=>{
 for(const extra of [{evidence_url:'javascript:alert(1)'},{evidence_url:'https://user:pass@example.invalid'},{source_published_at:'2026-01-07T00:00:00Z'},{claim_text:''},{publisher:''}]){
  assert.equal(upcomingEvents([row(1,'2026-01-10',extra)],now),null);
 }
 assert.equal(upcomingEvents([row(1,'2026-01-10'),row(1,'2026-01-10')],now),null);
});
