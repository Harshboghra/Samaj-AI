import test from 'node:test';
import assert from 'node:assert/strict';
import {opportunitySignals} from '../src/services/opportunityRadar.mjs';
const now=Date.parse('2026-01-10T00:00:00Z');
const fixture=(claim='The organization announced workforce training for new participants.',extra={})=>({id:1,title_gu:'Fixture title',description_gu:'Fixture summary',main_topics:['education-skills'],evidence_state:'primary_document',source_published_at:'2026-01-08T00:00:00Z',published_at:'2026-01-09T00:00:00Z',intelligence:{claims:[{text:claim,kind:'attributed_report'}]},news_claim_evidence:[{claim_index:0,claim_text:claim,claim_kind:'attributed_report',quote:claim,publisher:'Fixture',source_type:'primary',origin_group:'fixture',checked_at:'2026-01-08T00:00:00Z',evidence_url:'https://example.invalid/a'}],...extra});
test('evidence-linked training mention is classified, without inventing a vacancy',()=>{
 const rows=opportunitySignals([fixture()],now);assert.equal(rows.length,1);assert.equal(rows[0].category,'learning');assert.equal(rows[0].sourceUrl,'https://example.invalid/a');
 assert.equal(rows[0].claim,fixture().intelligence.claims[0].text);
});
test('negative mentions remain neutral employment signals, not positive opportunities',()=>{
 const rows=opportunitySignals([fixture('The organization announced layoffs in its workforce.')],now);assert.equal(rows[0].category,'employment');assert.match(rows[0].claim,/layoffs/);
});
test('no unsupported title-only match, mismatched claim, unsafe URL or absent evidence',()=>{
 const a=fixture();for(const extra of [{quote:'The organization announced a new initiative.'},{claim_text:'different'},{claim_kind:'confirmed_fact'},{source_type:'unknown'},{evidence_url:'javascript:alert(1)'},{evidence_url:'https://user:pass@example.invalid'}]){
  assert.deepEqual(opportunitySignals([{...a,news_claim_evidence:[{...a.news_claim_evidence[0],...extra}]}],now),[]);
 }
 assert.deepEqual(opportunitySignals([fixture('The organization announced a decision.',{title_gu:'training hiring'})],now),[]);
 assert.deepEqual(opportunitySignals([{...a,news_claim_evidence:[]}],now),[]);
});
test('past, future, legacy and unrelated topics excluded; empty is distinct from invalid',()=>{
 for(const extra of [{source_published_at:'2025-11-01T00:00:00Z'},{source_published_at:'2026-01-11T00:00:00Z'},{published_at:'2026-01-11T00:00:00Z'},{evidence_state:'legacy_attributed'},{main_topics:['commodities']}])assert.deepEqual(opportunitySignals([fixture(undefined,extra)],now),[]);
 assert.deepEqual(opportunitySignals([],now),[]);assert.equal(opportunitySignals(null,now),null);assert.equal(opportunitySignals(Array(31).fill(fixture()),now),null);
});
test('deduplicated article/category and multiple independently supported categories',()=>{
 const a=fixture('The organization announced training and research grants for participants.');
 const rows=opportunitySignals([a,a],now);assert.deepEqual(rows.map(x=>x.category),['learning','technology']);
});

test('a confirmed signal needs independently corroborated, already checked evidence',()=>{
 const a=fixture();
 a.intelligence.claims[0].kind='confirmed_fact';
 const first={...a.news_claim_evidence[0],claim_kind:'confirmed_fact',source_type:'independent'};
 a.news_claim_evidence=[first];
 assert.deepEqual(opportunitySignals([a],now),[]);
 const second={...first,evidence_url:'https://second.example.invalid/source',origin_group:'second'};
 a.news_claim_evidence.push(second);
 assert.equal(opportunitySignals([a],now)[0].claimKind,'confirmed_fact');
 second.checked_at='2026-01-11T00:00:00Z';
 assert.deepEqual(opportunitySignals([a],now),[]);
});
