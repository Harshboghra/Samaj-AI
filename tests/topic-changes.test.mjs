import test from 'node:test';
import assert from 'node:assert/strict';
import { compareTopicVersions } from '../src/services/topicChanges.mjs';

const now=Date.parse('2026-01-05T00:00:00Z');
const topic='ai-technology';
const entry=(id,extra={})=>({article_id:id,summary:'Fixture '+id,source_url:'https://example.invalid/'+id,source_date:'2026-01-01T00:00:00Z',change:'new_fact',...extra});
const version=(n,developments,extra={})=>({version:n,topic_slug:topic,created_at:'2026-01-0'+(n+1)+'T00:00:00Z',developments,...extra});
const compare=(versions)=>compareTopicVersions(versions,topic,now);

test('compares consecutive versions regardless of input order and never treats omissions as retractions',()=>{
  const a=version(1,[entry(1),entry(2),entry(3)]);
  const b=version(2,[entry(1),entry(2,{summary:'Revised fixture',change:'correction'}),entry(4)]);
  const result=compare([a,b]);
  assert.deepEqual(result.changes.map(x=>[x.articleId,x.type]),[[4,'added'],[2,'revised']]);
  assert.equal(result.changes[1].changeKind,'correction');
  assert.equal(result.previousVersion,1);
});
test('unchanged records produce no change and do not fabricate news',()=>{
  assert.deepEqual(compare([version(2,[entry(1)]),version(1,[entry(1)])]).changes,[]);
});
test('missing, duplicate, reversed, mixed-topic and future snapshots are not comparable',()=>{
  const one=version(1,[entry(1)]),two=version(2,[entry(2)]);
  for(const rows of [[one],[one,version(3,[entry(3)])],[one,two,two],
    [one,{...two,created_at:'2026-01-01T00:00:00Z'}],
    [one,{...two,topic_slug:'economy-finance'}],
    [one,{...two,created_at:'2026-01-06T00:00:00Z'}]]) assert.equal(compare(rows),null);
});
test('rejects malformed and ambiguous records, insecure links and future sources',()=>{
  const one=version(1,[entry(1)]);
  for(const items of [[],[entry(2),entry(2)],[entry(2,{article_id:-1})],
    [entry(2,{summary:''})],[entry(2,{source_url:'javascript:alert(1)'})],
    [entry(2,{source_url:'https://user:pass@example.invalid'})],
    [entry(2,{source_date:'invalid'})],[entry(2,{source_date:'2026-01-04T00:00:00Z'})]]) {
    assert.equal(compare([one,version(2,items)]),null);
  }
});
test('unknown change types are not asserted and source metadata changes remain visible',()=>{
  const result=compare([version(1,[entry(1)]),version(2,[entry(1,{source_url:'https://example.invalid/updated',change:'unsupported'})])]);
  assert.equal(result.changes[0].type,'revised');
  assert.equal(result.changes[0].changeKind,null);
  assert.equal(result.changes[0].sourceUrl,'https://example.invalid/updated');
});
