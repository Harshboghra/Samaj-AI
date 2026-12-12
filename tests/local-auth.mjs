// Run explicitly against a fresh local stack with email confirmations disabled.
import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';

const origin = new URL(process.env.SAMAJ_LOCAL_URL ?? 'http://127.0.0.1:54321');
if (origin.hostname !== '127.0.0.1' || origin.protocol !== 'http:') {
  throw new Error('Auth integration tests require a loopback Supabase URL');
}
const key = process.env.SAMAJ_LOCAL_ANON_KEY;
if (!key) throw new Error('Set SAMAJ_LOCAL_ANON_KEY for this local instance');
const client = () => createClient(origin.origin, key, {auth: {persistSession:false, autoRefreshToken:false}});
const anon = client();
assert.equal((await anon.from('news_topics').select('slug')).data?.length, 6);
assert.ok((await anon.from('news_ingest_auth').select('id')).error);
// Exercise the actual PostgREST routes used by the public beta, not only SQL.
const publicReads=[
 ['news_topic_versions?select=id,topic_slug,version,summary_gu,developments,created_at,change_reason&topic_slug=eq.ai-technology&order=version.desc&limit=2',undefined,[]],
 ['news_articles?select=id,title_gu,description_gu,main_topics,source_published_at,published_at,evidence_state,intelligence,news_claim_evidence!news_claim_evidence_article_id_fkey(claim_index,claim_text,claim_kind,evidence_url,publisher,source_type,origin_group,checked_at,quote)&status=eq.published&evidence_state=in.(primary_document,corroborated)&main_topics=ov.%7Bai-technology,companies-jobs,education-skills%7D&order=source_published_at.desc.nullslast,id.desc&limit=30',undefined,[]],
 ['rpc/samaj_developing_stories',{p_article:1},[]],
 ['rpc/samaj_future_watch',{},[]],
 ['news_developing_stories?select=anchor_article_id',undefined,[]],
 ['news_story_members?select=article_id',undefined,[]],
 ['news_future_events?select=article_id,event_date',undefined,[]]
];
for(const [path,body,expected] of publicReads){
 const res=await fetch(origin.origin+'/rest/v1/'+path,{method:body===undefined?'GET':'POST',
  headers:{apikey:key,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 assert.equal(res.ok,true,'Public beta route failed: '+path.split('?')[0]+' HTTP '+res.status);
 assert.deepEqual(await res.json(),expected);
}
const privateCandidate=await fetch(origin.origin+'/rest/v1/rpc/samaj_story_candidates',{
 method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({p_article:1,p_limit:10})});
assert.ok([401,403,404].includes(privateCandidate.status),'Private candidate RPC unexpectedly reachable');
console.log('PASS public beta REST routes on empty database and private candidate denial');
async function checkPublicColumns(db) {
 for (const [table,column] of [['news_articles','review_notes'],['news_articles','reviewer_name'],
    ['news_articles','analysis_notes'],['news_articles','quality_check'],['news_sources','last_error']]) {
  const {error}=await db.from(table).select(column).limit(1);
  assert.equal(error?.code,'42501','Private column readable or unexpected response: '+column);
 }
 const {error}=await db.from('news_articles').select('id,title_gu,news_sources(name),news_connections(category)').limit(1);
 assert.equal(error,null);
 assert.deepEqual((await db.rpc('samaj_article_history',{p_article:1})).data,[]);
 assert.equal((await db.rpc('samaj_search',{p_query:'તાલીમ'})).data?.total,0);
}
await checkPublicColumns(anon);
const accounts = [];
for (let i = 0; i < 2; i++) {
  const db = client();
  const email = 'local-' + randomUUID() + '@example.org';
  const password = randomBytes(24).toString('hex');
  const signup = await db.auth.signUp({email, password});
  assert.equal(signup.error, null);
  const login = await db.auth.signInWithPassword({email, password});
  assert.equal(login.error, null);
  const id = login.data.user.id;
  assert.equal((await db.auth.getUser()).data.user?.id, id);
  accounts.push({db, id});
}
const [owner, other] = accounts;
await checkPublicColumns(owner.db);
console.log('PASS public column boundaries and embedded reads for both browser roles');
assert.equal((await owner.db.from('news_admin_access_requests').insert({user_id:owner.id})).error, null);
assert.deepEqual((await owner.db.from('news_admin_access_requests').select('user_id,status')).data, [
  {user_id:owner.id, status:'pending'},
]);
assert.deepEqual((await other.db.from('news_admin_access_requests').select('user_id,status')).data, []);
assert.deepEqual((await owner.db.from('news_admin_members').select('user_id')).data, []);
assert.ok((await owner.db.rpc('samaj_claim_articles', {p_target:null})).error);
assert.deepEqual((await owner.db.rpc('news_admin_queue')).data, []);
for(const {db} of accounts){
 assert.deepEqual((await db.rpc('samaj_developing_stories',{p_article:1})).data,[]);
 assert.deepEqual((await db.rpc('samaj_future_watch')).data,[]);
 assert.ok((await db.rpc('samaj_story_candidates',{p_article:1,p_limit:10})).error);
 for(const table of ['news_developing_stories','news_story_members','news_future_events']){
  const {error}=await db.from(table).insert({});
  assert.equal(error?.code,'42501','Ordinary authenticated write must fail on '+table);
 }
}
// Empty fixtures cannot prove a mutation was guarded: insist on the explicit
// membership denial, not just an arbitrary missing-row or validation error.
const adminMutations=[
 ['news_admin_add_evidence',{p_id:1,p_url:'https://example.invalid/evidence',p_publisher:'Fixture',p_type:'official',p_summary:'Fixture evidence'}],
 ['news_admin_decide',{p_id:1,p_decision:'approve',p_notes:'Fixture',p_verification:'official'}],
 ['news_admin_edit',{p_id:1,p_title:'Fixture article title',p_description:'Fixture description',p_overview:'Fixture overview for local authorization test',p_why:'Fixture reason',p_impact:'Fixture impact for local authorization test',p_outlook:'Fixture outlook'}],
 ['news_admin_clear_chain',{p_article_id:1}]
];
for(const [name,args] of adminMutations){
 const denied=await anon.rpc(name,args);
 assert.ok(denied.error,'Anonymous RPC unexpectedly callable: '+name);
 for(const {db} of accounts){
  const {error}=await db.rpc(name,args);
  assert.equal(error?.code,'P0001','Expected explicit admin guard: '+name);
  assert.match(error.message,/^(Forbidden|Not authorized)$/i);
 }
}
for(const {db,id} of accounts){
 assert.ok((await db.from('news_admin_members').insert({user_id:id})).error,'Self-grant must be denied');
 assert.ok((await db.from('news_ingest_auth').select('id')).error,'Private token metadata must be denied');
 assert.deepEqual((await db.rpc('news_admin_queue')).data,[]);
}
assert.ok((await other.db.from('news_admin_access_requests').insert({user_id:owner.id})).error,'Cross-user access request must be denied');
console.log('PASS authenticated beta reads, write denial and explicit admin mutation guards');
for (const {db} of accounts) assert.equal((await db.auth.signOut()).error, null);
console.log('PASS local signup, password login, identity, private RPC, editor and cross-user RLS');
