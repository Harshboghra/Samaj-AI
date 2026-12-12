process.on('uncaughtException',e=>{console.error(e.message,e.internalQuery||e.query);process.exit(1)});
import {PGlite} from '@electric-sql/pglite';import fs from 'node:fs';import assert from 'node:assert/strict';
const db=new PGlite(),root='supabase/migrations/';
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema news_internal;grant usage on schema news_internal to service_role;`);
await db.exec(fs.readFileSync(root+'20261019_samaj_news_public_read_v1.sql','utf8'));
await db.exec(`alter table news_sources add column default_category text default 'Global',add column filter_keywords text[] default '{}',add column last_checked_at timestamptz;
alter table news_articles add column analysis_status text default 'pending',add column analysis_model text,add column analyzed_at timestamptz,add column analysis_notes text,add column reviewer_name text,add column review_notes text,add column reviewed_at timestamptz,add column source_excerpt text,add column supply_chain_analysis jsonb default '[]',add column supply_chain_analyzed_at timestamptz,add column supply_chain_model text;
create function news_internal.is_article_verified(bigint,text) returns boolean language sql as $$select false$$;`);
await db.exec(fs.readFileSync(root+'20261027123859_automatic_quality_pipeline.sql','utf8'));
await db.exec(`create trigger news_publication_guard before update on news_articles for each row execute function news_internal.guard_article_publication();alter policy news_articles_public_verified on news_articles rename to news_articles_public_sourced;
insert into news_sources(name,homepage_url) values('Google Blog','https://blog.google/'),('Federal Reserve Monetary Policy','https://www.federalreserve.gov/');
grant all on all tables in schema public to service_role;grant usage,select on all sequences in schema public to service_role;`);
// A legacy corpus larger than the former browser-side 100-row limit.
await db.exec(`insert into news_articles(original_url,original_title,category,title_gu,description_gu,status,publication_mode,verification_status,analysis_status,auto_checked_at,published_at,source_published_at,source_excerpt)
select 'https://example.org/archive/'||i,case when i=120 then 'TargetBeyondFirstHundred' else 'Archive story '||i end,'Global','જૂનો સ્ત્રોત આધારિત અહેવાલ','ગૂગલે એક જાહેરાત કરી હતી.','published','automatic','single_source','review',now(),now()-interval '1 year',now()-interval '1 year','Legacy source excerpt retained' from generate_series(1,120)i;`);
await db.exec('create table public.news_analysis_runs(id bigint generated always as identity,created_at timestamptz default now(),status text);create table public.news_ingest_runs(id bigint generated always as identity,completed_at timestamptz,status text check(status in (\'running\',\'success\',\'partial\',\'failed\')))');
try{await db.exec(fs.readFileSync(root+'20261029081720_news_intelligence_v11.sql','utf8'));}catch(e){console.error('MIGRATION ERROR',e.message,e.position);process.exit(1)}
await db.exec(fs.readFileSync(root+'20261030104339_news_intelligence_operations.sql','utf8'));
await db.exec(fs.readFileSync(root+'20261030105804_news_intelligence_search_history.sql','utf8'));
await db.exec("update news_articles set main_topics=array['countries-trade'],selection_outcome='useful' where original_url like 'https://example.org/archive/%'");
await db.exec(fs.readFileSync(root+'20261209140000_news_independent_evidence.sql','utf8'));
console.log('PASS migration and operations');
assert.equal((await db.query('select count(*)::int n from news_topics')).rows[0].n,6);
await db.exec('set role anon');await assert.rejects(db.query('select samaj_pipeline_health()'));assert.equal((await db.query("select samaj_search('no-such-entity-zzzx') result")).rows[0].result.total,0);
assert.equal((await db.query("select samaj_search('TargetBeyondFirstHundred') result")).rows[0].result.total,1);assert.equal((await db.query("select samaj_search('ગૂગલ') result")).rows[0].result.total,120);console.log('PASS database search beyond 100 records and Gujarati inflection');
await assert.rejects(db.query('select samaj_claim_articles(null)'));await db.exec('reset role');console.log('PASS six topics, search, anonymous RPC denial');
const gu='સ્ત્રોત અનુસાર નવી માહિતી જાહેર કરવામાં આવી છે અને વધુ વિગતો ઉપલબ્ધ નથી.',primary='Google announces a new investment in AI technology for education and workforce skills.';
const {id}=(await db.query(`insert into news_articles(source_id,original_url,original_title,category,title_gu,source_excerpt,source_published_at,main_topics,selection_outcome,content_fingerprint,evidence_state) values(1,'https://blog.google/test','Google announces investment','AI & Tech',$1,$2,now(),array['ai-technology'],'major','test-fingerprint','pending') returning id`,[gu,primary])).rows[0];
await assert.rejects(db.query("update news_articles set status='published' where id=$1",[id]));
await assert.rejects(db.query("insert into news_articles(original_url,category,title_gu,status) values('https://example.org/fake','Global','test','published')"));console.log('PASS UPDATE/INSERT publication bypass blocked');
const intelligence={conflict:false,claims:[{text:primary,kind:'attributed_report'}],change:'major_decision',selection:'major',subtopic:{key:'google-ai-investment',name:'ગૂગલનું AI ક્ષેત્રમાં રોકાણ',topic:'ai-technology'}};
await db.query(`insert into news_claim_evidence(article_id,source_article_id,claim_index,claim_text,claim_kind,quote,evidence_url,publisher,origin_group,source_type) values($1,$1,0,$2,'attributed_report',$2,'https://blog.google/test','Google','google','primary')`,[id,primary]);
await db.query(`update news_articles set title_gu=$2,description_gu=$2,overview_gu=$2,why_gu=$2,human_impact_gu=$2,outlook_gu=$2,quality_check=$3,intelligence=$4,evidence_state='primary_document',analysis_status='review',analyzed_at=now() where id=$1`,[id,gu,{version:'gu-evidence-v3',passed:true,grounded:true,gujaratiAccurate:true,conditionalImpacts:true},intelligence]);
const ok=async()=> (await db.query('select news_internal.auto_quality_ok(a) ok from news_articles a where id=$1',[id])).rows[0].ok;
assert.equal(await ok(),true);await db.query("update news_claim_evidence set quote='An unsupported invented quote has no basis here' where article_id=$1",[id]);assert.equal(await ok(),false);await db.query('update news_claim_evidence set quote=$2 where article_id=$1',[id,primary]);console.log('PASS evidence provenance and fabricated-quote rejection');
await db.query("update news_articles set source_published_at=now()-interval '5 days' where id=$1",[id]);assert.equal(await ok(),false);
await db.query("update news_articles set source_updated_at=now() where id=$1",[id]);assert.equal(await ok(),true);
await db.query("update news_articles set evidence_state='disputed' where id=$1",[id]);assert.equal(await ok(),false);
await db.query("update news_articles set evidence_state='primary_document' where id=$1",[id]);console.log('PASS stale, fresh correction and disputed evidence gates');

await db.query("update news_articles set publication_mode='automatic',verification_status='official',status='published',published_at=now(),auto_checked_at=now() where id=$1",[id]);
await db.query('select news_internal.refresh_topics()');await db.query('select news_internal.refresh_topics()');
assert.equal((await db.query('select count(*)::int n from news_topic_versions')).rows[0].n,1);assert.equal((await db.query('select count(*)::int n from news_subtopics')).rows[0].n,1);console.log('PASS dynamic subtopics, overview, no-op change detection');
await db.exec("update news_topic_versions set fingerprints='{}'");await db.query('select news_internal.refresh_topics()');assert.equal((await db.query('select count(*)::int n from news_topic_versions')).rows[0].n,1);console.log('PASS old evidence outside timeline does not repeatedly regenerate overview');
await db.exec("insert into news_subtopics(topic_slug,slug,name_gu,summary_gu) select topic_slug,slug||'-alias',name_gu,summary_gu from news_subtopics;insert into news_subtopic_articles select s.id,a.article_id from news_subtopics s cross join news_subtopic_articles a where s.slug like '%-alias';");
await db.query('select news_internal.refresh_topics()');assert.equal((await db.query("select count(*)::int n from news_subtopics where state='merged'")).rows[0].n,1);console.log('PASS identical evidence-backed group merge');

await db.exec('set role anon');assert.equal((await db.query("select samaj_search('Google') result")).rows[0].result.total,1);assert.equal((await db.query('select count(*)::int n from news_claim_evidence')).rows[0].n,1);assert.equal((await db.query("select count(*)::int n from news_subtopics where state='active'")).rows[0].n,1);console.log('PASS published search and related RLS');
await db.exec('reset role');
// Exercise story membership against actual publication and evidence policies, then
// roll back fixture rows and the early migration before the remaining legacy tests.
await db.exec('begin');
await db.exec(fs.readFileSync(root+'20261209072300_news_developing_stories.sql','utf8'));
await db.exec(fs.readFileSync(root+'20261209072400_news_future_watch.sql','utf8'));
const memberId=(await db.query(`insert into news_articles(source_id,original_url,original_title,category,title_gu,source_excerpt,source_published_at,main_topics,selection_outcome,content_fingerprint,event_key,evidence_state)
values(1,'https://blog.google/story-fixture','Google announces investment','AI & Tech',$1,$2,now()-interval '1 minute',array['ai-technology'],'major','story-fixture','event-story-fixture','pending') returning id`,[gu,primary])).rows[0].id;
await db.query(`insert into news_claim_evidence(article_id,source_article_id,claim_index,claim_text,claim_kind,quote,evidence_url,publisher,origin_group,source_type)
values($1,$1,0,$2,'attributed_report',$2,'https://blog.google/story-fixture','Google','google','primary')`,[memberId,primary]);
// Exact shared evidence is a candidate signal, not proof of the relationship.
await db.query(`insert into news_claim_evidence(article_id,source_article_id,claim_index,claim_text,claim_kind,quote,evidence_url,publisher,origin_group,source_type)
values($1,$2,0,$3,'attributed_report',$3,'https://blog.google/test','Google','google','primary')`,[memberId,id,primary]);
await db.query(`update news_articles set title_gu=$2,description_gu=$2,overview_gu=$2,why_gu=$2,human_impact_gu=$2,outlook_gu=$2,quality_check=$3,intelligence=$4,evidence_state='primary_document',analysis_status='review',analyzed_at=now() where id=$1`,[memberId,gu,{version:'gu-evidence-v3',passed:true,grounded:true,gujaratiAccurate:true,conditionalImpacts:true},intelligence]);
await db.query("update news_articles set publication_mode='automatic',verification_status='official',status='published',published_at=now(),auto_checked_at=now() where id=$1",[memberId]);
const candidates=async article=>(await db.query('select samaj_story_candidates($1,10) x',[article])).rows[0].x;
const suggested=await candidates(memberId);
assert.equal(suggested.length,1);
assert.equal(suggested[0].anchor_article_id,Number(id));
assert.equal(suggested[0].source_article_id,Number(id));
assert.equal(suggested[0].reason,'shared_exact_claim_source');
assert.deepEqual(await candidates(id),[]);
assert.deepEqual(await candidates(0),[]);
assert.equal((await db.query('select count(*)::int n from news_story_members')).rows[0].n,0);
for(const role of ['anon','authenticated']){
 assert.equal((await db.query("select has_function_privilege($1,'public.samaj_story_candidates(bigint,integer)','execute') x",[role])).rows[0].x,false);
}
await db.exec('set role service_role');
assert.equal((await candidates(memberId)).length,1);
await db.exec('reset role');
console.log('PASS private exact-evidence suggestions, no automatic membership or public access');
// Future Watch must never turn a date guess into a public calendar entry.
const futureDate=(await db.query("select ((now() at time zone 'Asia/Kolkata')::date+10)::text d")).rows[0].d;
const wrongDate=(await db.query("select ((now() at time zone 'Asia/Kolkata')::date+11)::text d")).rows[0].d;
const pastDate=(await db.query("select ((now() at time zone 'Asia/Kolkata')::date-1)::text d")).rows[0].d;
const datedClaim='Google announces a new investment update scheduled for '+futureDate+'.';
const futureId=(await db.query(`insert into news_articles(source_id,original_url,original_title,category,title_gu,source_excerpt,source_published_at,main_topics,selection_outcome,content_fingerprint,event_key,evidence_state)
values(1,'https://blog.google/future-fixture','Google announces investment update','AI & Tech',$1,$2,now()-interval '2 minutes',array['ai-technology'],'major','future-fixture','event-future-fixture','pending') returning id`,[gu,datedClaim])).rows[0].id;
await db.query(`insert into news_claim_evidence(article_id,source_article_id,claim_index,claim_text,claim_kind,quote,evidence_url,publisher,origin_group,source_type)
values($1,$1,0,$2,'attributed_report',$2,'https://blog.google/future-fixture','Google','google','primary')`,[futureId,datedClaim]);
await db.query(`update news_articles set title_gu=$2,description_gu=$2,overview_gu=$2,why_gu=$2,human_impact_gu=$2,outlook_gu=$2,quality_check=$3,intelligence=$4,evidence_state='primary_document',analysis_status='review',analyzed_at=now() where id=$1`,[futureId,gu,{version:'gu-evidence-v3',passed:true,grounded:true,gujaratiAccurate:true,conditionalImpacts:true},{...intelligence,claims:[{text:datedClaim,kind:'attributed_report'}]}]);
await db.query("update news_articles set publication_mode='automatic',verification_status='official',status='published',published_at=now(),auto_checked_at=now() where id=$1",[futureId]);
await db.query("insert into news_future_events(article_id,claim_index,source_article_id,event_date) values($1,0,$1,$2)",[futureId,futureDate]);
await db.query("insert into news_future_events values($1,0,$1,$2,'published'),($1,0,$1,$3,'published')",[futureId,wrongDate,pastDate]);
const future=async()=>(await db.query('select samaj_future_watch() x')).rows[0].x;
await db.exec('set role anon');assert.deepEqual(await future(),[]);await db.exec('reset role');
await db.query("update news_future_events set state='published' where article_id=$1 and event_date=$2",[futureId,futureDate]);
for(const role of ['anon','authenticated']){
 await db.exec('set role '+role);
 const result=await future();assert.equal(result.length,1);assert.equal(result[0].event_date,futureDate);
 assert.equal(result[0].article_id,Number(futureId));assert.equal(result[0].claim_text,datedClaim);
 assert.equal((await db.query("select count(*)::int n from news_future_events")).rows[0].n,1);
 assert.equal((await db.query("select has_table_privilege(current_user,'public.news_future_events','update') x")).rows[0].x,false);
 await db.exec('reset role');
}
await db.query("update news_future_events set state='withdrawn' where article_id=$1 and event_date=$2",[futureId,futureDate]);
await db.exec('set role anon');assert.deepEqual(await future(),[]);await db.exec('reset role');
await db.query("update news_future_events set state='published' where article_id=$1 and event_date=$2",[futureId,futureDate]);
await db.query("update news_articles set status='draft' where id=$1",[futureId]);
await db.exec('set role anon');assert.deepEqual(await future(),[]);await db.exec('reset role');
console.log('PASS Future Watch explicit date, draft isolation, permissions, withdrawal and retraction');
await db.query('insert into news_developing_stories(anchor_article_id,anchor_claim_index,anchor_source_article_id) values($1,0,$1)',[id]);
await db.query("insert into news_story_members values($1,$2,0,$2,'follow_up')",[id,memberId]);
assert.deepEqual(await candidates(memberId),[]);
const story=async article=>(await db.query('select samaj_developing_stories($1) x',[article])).rows[0].x;
await db.exec('set role anon');
assert.deepEqual(await story(id),[]);
assert.equal((await db.query('select count(*)::int n from news_story_members')).rows[0].n,0);
await db.exec('reset role');
await db.query("update news_developing_stories set state='published' where anchor_article_id=$1",[id]);
for(const role of ['anon','authenticated']){
 await db.exec('set role '+role);
 const result=await story(memberId);
 assert.equal(result.length,1);assert.equal(result[0].anchor_article_id,Number(id));
 assert.equal(result[0].entries.length,2);
 assert.equal(result[0].entries.find(x=>x.article_id===Number(memberId)).relation_kind,'follow_up');
 assert.equal(result[0].entries.find(x=>x.article_id===Number(memberId)).publisher,'Google');
 assert.deepEqual(await story(0),[]);
 assert.equal((await db.query("select has_table_privilege(current_user,'public.news_story_members','insert') x")).rows[0].x,false);
 assert.equal((await db.query("select has_table_privilege(current_user,'public.news_developing_stories','update') x")).rows[0].x,false);
 await db.exec('reset role');
}
await db.query("update news_articles set status='draft' where id=$1",[memberId]);
assert.deepEqual(await candidates(memberId),[]);
await db.exec('set role anon');assert.deepEqual(await story(memberId),[]);
assert.equal((await story(id))[0].entries.length,1);await db.exec('reset role');
await db.query("update news_articles set status='draft' where id=$1",[id]);
await db.exec('set role anon');assert.deepEqual(await story(id),[]);
assert.equal((await db.query('select count(*)::int n from news_developing_stories')).rows[0].n,0);
await db.exec('reset role');await db.exec('rollback');
console.log('PASS curated stories, draft isolation, public read-only permissions, member and anchor retraction');
await db.query("update news_articles set status='draft' where id=$1",[id]);await db.exec('set role anon');assert.equal((await db.query('select count(*)::int n from news_topic_versions')).rows[0].n,0);assert.equal((await db.query('select count(*)::int n from news_claim_evidence')).rows[0].n,0);console.log('PASS retraction hides dependent evidence and overview');


await db.exec('reset role');
await db.exec(`alter table news_analysis_runs add column article_id bigint,add column model text,add column notes text`);
await db.exec(fs.readFileSync(root+'20261102154614_news_production_reliability.sql','utf8'));
console.log('PASS production reliability migration');
await db.exec('set role anon');
assert.equal((await db.query('select count(*)::int n from news_update_status')).rows[0].n,1);
for(const t of ['news_pipeline_runs','news_processing_attempts','news_verification_searches','news_pipeline_alerts','news_queue_rollout_backup'])await assert.rejects(db.query('select * from '+t));
await assert.rejects(db.query('select samaj_refresh_status()'));await db.exec('reset role');
console.log('PASS private operational data and minimal public status');
await db.exec(`insert into news_articles(source_id,original_url,original_title,category,title_gu,source_excerpt,source_published_at,main_topics,selection_outcome,importance_score)
select 1,'https://blog.google/batch/'||i,'Google announces investment in technology '||i,'AI & Tech','સ્ત્રોત અનુસાર માહિતી','Google announces a new investment for education and future skills.',now(),array['ai-technology'],'major',100-i from generate_series(1,3)i`);
const first=(await db.query('select * from samaj_claim_articles(null)')).rows;
assert.equal(first.length,2);assert(first[0].analysis_lease);assert.equal(first[0].analysis_attempts,0);
const second=(await db.query('select * from samaj_claim_articles(null)')).rows;assert.equal(second.length,1);
assert(!first.some(a=>a.id===second[0].id));console.log('PASS bounded priority batches and lease exclusion');
const row=first[0];assert.equal((await db.query('select samaj_reserve_analysis($1,$2) ok',[row.id,row.analysis_lease])).rows[0].ok,true);
assert.equal((await db.query('select samaj_reserve_analysis($1,$2) ok',[row.id,row.analysis_lease])).rows[0].ok,false);
await db.query(`insert into news_processing_attempts(article_id,lease) select $1,gen_random_uuid() from generate_series(1,3)`,[row.id]);
assert.equal((await db.query('select samaj_reserve_analysis($1,$2) ok',[first[1].id,first[1].analysis_lease])).rows[0].ok,false);
console.log('PASS atomic reservation and daily neuron ceiling');
await assert.rejects(db.query('select samaj_finish_analysis($1,$2,$3)',[row.id,'00000000-0000-0000-0000-000000000000',{}]),/lease_lost/);
await db.query(`update news_articles set lease_until=now()-interval '1 second' where id=$1`,[row.id]);
assert((await db.query('select id from samaj_claim_articles($1)',[row.id])).rows.length===1);console.log('PASS expired lease recovery and stale completion rejection');

await db.exec(fs.readFileSync(root+'20261103022219_news_evidence_efficiency.sql','utf8'));
await db.exec('set role anon');await assert.rejects(db.query("select samaj_reserve_analysis_v2(1,gen_random_uuid(),repeat('a',64))"));await db.exec('reset role');
const heldId=second[0].id;
await db.query("update news_articles set analysis_status='pending',queue_state='held',queue_reason='evidence',analysis_attempts=3,analysis_input_hash=repeat('a',64),analysis_revision='production-v1.3',analysis_lease=null,lease_until=null,next_analysis_at=now() where id=$1",[heldId]);
const held=(await db.query('select * from samaj_claim_articles($1)',[heldId])).rows[0];assert(held);assert.equal(held.queue_reason,'evidence');
assert.equal((await db.query("select samaj_reserve_analysis_v2($1,$2,repeat('a',64)) x",[heldId,held.analysis_lease])).rows[0].x.reason,'attempt_limit');
assert.equal((await db.query("select samaj_reserve_analysis_v2($1,$2,repeat('b',64)) x",[heldId,held.analysis_lease])).rows[0].x.reason,'capacity_reserved');
await db.exec("update news_processing_attempts set status='failed',charged_neurons=100,finished_at=now()");
const reserved=(await db.query("select samaj_reserve_analysis_v2($1,$2,repeat('b',64)) x",[heldId,held.analysis_lease])).rows[0].x;
assert.equal(reserved.reserved,true);assert.equal(reserved.attempts,1);
await db.exec("update news_processing_attempts set status='failed',charged_neurons=1800,finished_at=now()");
const remaining=(await db.query('select * from samaj_claim_articles($1)',[first[1].id])).rows[0];
// Reserve on an existing unexpired lease so budget rejection is independent of claim order.
assert.equal((await db.query("select samaj_reserve_analysis_v2($1,$2,repeat('c',64)) x",[first[1].id,first[1].analysis_lease])).rows[0].x.reason,'quota_exhausted');
console.log('PASS unchanged evidence ceiling, evidence-change retry, in-flight capacity and daily budget separation');
console.log('PASS follow-up migration, private reservation RPC and official source catalog');

await db.exec(fs.readFileSync(root+'20261103022945_news_quota_circuit.sql','utf8'));
await db.query("select samaj_note_provider_limit('4006: daily free allocation exhausted')");
assert.equal((await db.query("select samaj_reserve_analysis_v2($1,$2,repeat('d',64)) x",[heldId,held.analysis_lease])).rows[0].x.reason,'quota_exhausted');
assert.equal((await db.query('select samaj_refresh_status() x')).rows[0].x.analysis_state,'quota_limited');
await db.exec("update news_pipeline_alerts set details=jsonb_build_object('until',now()-interval '1 second') where code='provider_ai_limit'");
assert.notEqual((await db.query('select samaj_refresh_status() x')).rows[0].x.analysis_state,'quota_limited');
console.log('PASS provider quota circuit, truthful status, automatic reset');
await db.exec(fs.readFileSync(root+'20261103072702_news_analysis_freshness_metric.sql','utf8'));
await db.query("select samaj_note_provider_limit('4006: daily free allocation exhausted')");
await db.query('select samaj_refresh_status()');
const staleQuota=(await db.query('select samaj_pipeline_health() x')).rows[0].x;
assert.equal(staleQuota.status.analysis_state,'quota_limited');assert.equal(staleQuota.analysis_stale,true);
console.log('PASS analysis freshness remains independent of quota status');
// New rollback snapshot remains private; source policy does not relax publication guards.
const originalGuard=(await db.query("select pg_get_functiondef('news_internal.evidence_ok(public.news_articles)'::regprocedure) d")).rows[0].d;
await db.exec(fs.readFileSync(root+'20261108054519_news_evidence_precision.sql','utf8'));
assert.equal((await db.query("select pg_get_functiondef('news_internal.evidence_ok(public.news_articles)'::regprocedure) d")).rows[0].d,originalGuard);
assert.equal((await db.query("select count(distinct origin_group)::int n from news_sources where homepage_url='https://www.gov.uk/'")).rows[0].n,1);
assert.equal((await db.query("select count(*)::int n from news_sources where homepage_url='https://www.gov.uk/' and independence_confirmed")).rows[0].n,0);
await db.exec('set role anon');await assert.rejects(db.query('select * from news_precision_rollout_backup'));await db.exec('reset role');
assert((await db.query("select pg_get_functiondef('public.samaj_finish_analysis(bigint,uuid,jsonb)'::regprocedure) d")).rows[0].d.includes("coalesce(p_result->'quality'->>'implementation'"));
console.log('PASS precision migration, unchanged publication guard, private rollback snapshot, shared-government origins');
await db.exec(fs.readFileSync(root+'20261108120105_news_claim_only_generation.sql','utf8'));
assert((await db.query("select pg_get_functiondef('public.samaj_reserve_analysis_v2(bigint,uuid,text)'::regprocedure) d")).rows[0].d.includes('production-v1.5'));
assert.equal((await db.query("select pg_get_functiondef('news_internal.evidence_ok(public.news_articles)'::regprocedure) d")).rows[0].d,originalGuard);
console.log('PASS claim-only writer revision and unchanged evidence guard');
await db.exec(fs.readFileSync(root+'20261108121005_news_validated_analysis_health.sql','utf8'));
await db.exec('begin');
await db.query("insert into news_analysis_runs(article_id,status) values($1,'success')",[id]);
assert((await db.query('select samaj_refresh_status() x')).rows[0].x.last_analysis);
await db.query("update news_articles set quality_check=null where id=$1",[id]);
assert.equal((await db.query('select samaj_refresh_status() x')).rows[0].x.last_analysis,null);
assert.equal((await db.query('select samaj_pipeline_health() x')).rows[0].x.analysis_stale,true);
await db.exec('rollback');
console.log('PASS invalidated analysis receipt no longer makes current health healthy');
// Fake clocks are only installed in this isolated test database.
await db.exec(`create table test_clock(t timestamptz);insert into test_clock values((current_date::timestamp+time '01:29') at time zone 'UTC');create function test_now() returns timestamptz language sql as $$select t from public.test_clock$$;`);
let pub=(await db.query("select pg_get_functiondef('news_internal.auto_publish_edition()'::regprocedure) as d")).rows[0].d;
pub=pub.replaceAll('now()','public.test_now()');await db.exec(pub);
assert.equal((await db.query('select samaj_publish_ready() x')).rows[0].x.articles_published,0);
await db.exec("update test_clock set t=t+interval '1 minute'");
assert.equal((await db.query('select samaj_publish_ready() x')).rows[0].x.articles_published,1);
assert.equal((await db.query('select samaj_publish_ready() x')).rows[0].x.articles_published,0);
const editions=(await db.query('select count(*)::int n from news_editions')).rows[0].n;
await db.exec("update test_clock set t=t+interval '1 day'");await db.query('select samaj_publish_ready()');
assert.equal((await db.query('select count(*)::int n from news_editions')).rows[0].n,editions);
console.log('PASS 06:59 hold, 07:00 IST release, idempotence, no empty edition');
await db.exec(fs.readFileSync(root+'20261209072300_news_developing_stories.sql','utf8'));
assert.equal((await db.query("select count(*)::int n from news_developing_stories")).rows[0].n,0);
assert.equal((await db.query("select pg_get_functiondef('news_internal.evidence_ok(public.news_articles)'::regprocedure) d")).rows[0].d,originalGuard);
console.log('PASS additive story migration on complete schema; no story seeded and evidence gate unchanged');
await db.exec(fs.readFileSync(root+'20261209072400_news_future_watch.sql','utf8'));
assert.equal((await db.query('select count(*)::int n from news_future_events')).rows[0].n,0);
console.log('PASS additive empty Future Watch migration on complete schema');
await db.exec(fs.readFileSync(root+'20261212075436_news_public_columns.sql','utf8'));
for(const role of ['anon','authenticated']){
 await db.exec('set role '+role);
 for(const name of ['reviewer_name','review_notes','analysis_notes','quality_check','analysis_lease','queue_reason']){
  await assert.rejects(db.query('select '+name+' from news_articles'),{code:'42501'});
 }
 await assert.rejects(db.query('select last_error from news_sources'),{code:'42501'});
 const result=(await db.query("select samaj_search('ગૂગલ') x")).rows[0].x;
 assert.equal(result.total,120);
 assert.equal(result.articles.length,20);
 assert.equal(Object.hasOwn(result.articles[0],'review_notes'),false);
 assert.equal((await db.query('select a.title_gu,s.name from news_articles a left join news_sources s on s.id=a.source_id where a.id=$1',[id])).rows.length,1);
 await db.query('select samaj_article_history($1),samaj_future_watch(),samaj_developing_stories($1)',[id]);
 await db.exec('reset role');
}
await db.exec("begin; insert into news_ingest_runs(status,completed_at) values('idle',now())");
assert.equal((await db.query('select samaj_refresh_status() x')).rows[0].x.last_collection,null);
await db.query("update news_articles set status='draft' where id=$1",[id]);
await db.exec("savepoint before_notes");
await db.query("update news_articles set review_notes='Synthetic request for corrections' where id=$1",[id]);
assert.equal((await db.query('select quality_check from news_articles where id=$1',[id])).rows[0].quality_check,null);
await db.exec("rollback to before_notes");
await db.query("update news_articles set description_gu=description_gu||' પરીક્ષણ' where id=$1",[id]);
assert.equal((await db.query('select quality_check from news_articles where id=$1',[id])).rows[0].quality_check,null);
assert.equal(await ok(),false);
await db.exec('rollback');
console.log('PASS restricted public columns, search and history, idle collector and edited draft revalidation');
// Exercise the release migration on the fully upgraded schema with matched, retained quotes.
await db.exec('begin');
const retained='Fixture Lab publishes a test report on training methods.';
const other='Fixture Lab describes a separate part of the test.';
const documents=[];
for(const [n,origin] of ['fixture-a','fixture-b'].entries()){
 const publisher=(await db.query("insert into news_sources(name,source_kind,origin_group,independence_confirmed) values($1,'publisher',$1,true) returning id",[origin])).rows[0].id;
 const article=(await db.query("insert into news_articles(source_id,original_url,category,title_gu,source_excerpt) values($1,$2,'Global',$3,$4) returning id",
  [publisher,'https://fixture.invalid/report-'+n,gu,retained+' '+other])).rows[0].id;
 documents.push(article);
}
const subject=documents[0];
await db.query("update news_articles set evidence_state='corroborated',intelligence=$2 where id=$1",[subject,{conflict:false,claims:[{kind:'confirmed_fact',text:retained}]}]);
for(const [i,doc] of documents.entries()){
 await db.query(`insert into news_claim_evidence(article_id,source_article_id,claim_index,claim_text,claim_kind,quote,evidence_url,publisher,origin_group,source_type)
 values($1,$2,0,$3,'confirmed_fact',$3,$4,$5,$5,'independent')`,[subject,doc,retained,'https://fixture.invalid/report-'+i,i?'fixture-b':'fixture-a']);
}
const supported=async()=>(await db.query('select news_internal.evidence_ok(a) ok from news_articles a where id=$1',[subject])).rows[0].ok;
assert.equal(await supported(),true);
await db.query("update news_claim_evidence set claim_text=$1 where source_article_id=$2",[other,documents[1]]);
assert.equal(await supported(),false);
await db.query("update news_claim_evidence set claim_text=$1,source_type='primary' where source_article_id=$2",[retained,documents[1]]);
assert.equal(await supported(),false);
await db.query("update news_claim_evidence set source_type='independent',evidence_url='https://fixture.invalid/report-0?edition=copy' where source_article_id=$1",[documents[1]]);
await db.query("update news_articles set original_url='https://fixture.invalid/report-0?edition=copy' where id=$1",[documents[1]]);
assert.equal(await supported(),false);
await db.exec('rollback');
console.log('PASS independent documents, mismatched claims, source type and same-document copies');
await db.close();
