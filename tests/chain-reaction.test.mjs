import test from 'node:test';
import assert from 'node:assert/strict';
import {chainReactions} from '../src/services/chainReaction.mjs';
const claim=(i)=>({text:'Fixture claim with retained evidence '+i,kind:'attributed_report'});
const evidence=(i)=>({claim_index:i,claim_text:claim(i).text,claim_kind:claim(i).kind,quote:claim(i).text,publisher:'Fixture',source_type:'primary',origin_group:'fixture',checked_at:'2026-01-01T00:00:00Z',evidence_url:'https://example.invalid/'+i});
const relation=(from='A',to='B',extra={})=>({from,to,kind:'hypothesis',explanation:'Fixture possible relationship only',claims:[0,1],...extra});
const fixture=()=>({evidence_state:'primary_document',intelligence:{entities:['A','B','C'],claims:[claim(0),claim(1)],relationships:[relation()]},news_claim_evidence:[evidence(0),evidence(1)]});
test('stored relationship preserves uncertainty and links each distinct claim',()=>{
 const rows=chainReactions(fixture());
 assert.equal(rows.length,1);assert.equal(rows[0].kind,'hypothesis');
 assert.deepEqual(rows[0].claims.map(c=>c.index),[0,1]);
 assert.equal(rows[0].claims[1].links[0].url,'https://example.invalid/1');
});
test('legacy, disputed, absent and malformed content is withheld',()=>{
 for(const state of ['legacy_attributed','disputed','pending','insufficient'])assert.deepEqual(chainReactions({...fixture(),evidence_state:state}),[]);
 assert.deepEqual(chainReactions(null),[]);
 assert.deepEqual(chainReactions({...fixture(),intelligence:{relationships:[]}}),[]);
});
test('requires two distinct cited claims with matching stored evidence',()=>{
 for(const indices of [[0],[0,0],[0,2],[0,-1],[0,'1']]){
  const a=fixture();a.intelligence.relationships=[relation('A','B',{claims:indices})];assert.deepEqual(chainReactions(a),[]);
 }
 for(const extra of [{claim_text:'Mismatch'},{claim_kind:'confirmed_fact'},{quote:''},{publisher:''},{evidence_url:'javascript:alert(1)'},{evidence_url:'https://user:pass@example.invalid'}]){
  const a=fixture();a.news_claim_evidence[1]={...evidence(1),...extra};assert.deepEqual(chainReactions(a),[]);
 }
});
test('no inferred transitive connection, unsupported entity or causal label',()=>{
 const a=fixture();a.intelligence.relationships=[relation(),relation('B','C'),relation('A','D'),relation('A','C',{kind:'causation'})];
 assert.deepEqual(chainReactions(a).map(r=>[r.from,r.to]),[['A','B'],['B','C']]);
});
test('duplicate stored edges and repeated source links are deduplicated',()=>{
 const a=fixture();a.intelligence.relationships=[relation(),relation()];a.news_claim_evidence.push(evidence(0));
 const rows=chainReactions(a);assert.equal(rows.length,1);assert.equal(rows[0].claims[0].links.length,1);
});

test('a relationship with a single-source confirmed claim is withheld',()=>{
 const a=fixture();
 a.intelligence.claims[0].kind='confirmed_fact';
 a.news_claim_evidence[0].claim_kind='confirmed_fact';
 assert.deepEqual(chainReactions(a),[]);
});
