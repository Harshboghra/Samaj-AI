-- News-only corrections, conservative group merge, extractive overview and health checks.
create or replace function news_internal.auto_quality_ok(a public.news_articles)
returns boolean language sql stable set search_path='' as $$
 select coalesce(a.quality_check->>'version'='gu-evidence-v3' and a.quality_check->>'passed'='true'
 and a.quality_check->>'grounded'='true' and a.quality_check->>'gujaratiAccurate'='true' and a.quality_check->>'conditionalImpacts'='true'
 and a.analyzed_at is not null and greatest(a.source_published_at,a.source_updated_at) between now()-interval '36 hours' and now()
 and a.original_url ~ '^https://[^[:space:]]+$' and length(btrim(a.source_excerpt))>=45
 and a.original_title !~* '(sets? (a )?conference call|announces? (the )?(date|schedule) (for|of)|^how to use)'
 and a.selection_outcome in ('major','useful') and cardinality(a.main_topics)>0 and a.duplicate_of is null
 and news_internal.evidence_ok(a)
 and news_internal.gujarati_text(a.title_gu,16) and news_internal.gujarati_text(a.description_gu,30)
 and news_internal.gujarati_text(a.overview_gu,30) and news_internal.gujarati_text(a.why_gu,30)
 and news_internal.gujarati_text(a.human_impact_gu,30) and news_internal.gujarati_text(a.outlook_gu,30)
 and a.human_impact_gu ~ '(શક|શક્ય|નથી|જો |સંભવ|અનિશ્ચિત)' and a.outlook_gu ~ '(શક|શક્ય|નથી|જો |સંભવ|અનિશ્ચિત)',false);
$$;

create or replace function public.samaj_claim_articles(p_target bigint default null)
returns setof public.news_articles language sql set search_path='' as $$
 with picked as (select a.id from public.news_articles a join public.news_sources s on s.id=a.source_id and s.active
 where a.status='draft' and a.analysis_status='pending' and a.analysis_attempts<3
 and a.selection_outcome in ('major','useful') and a.duplicate_of is null
 and (s.source_kind='primary' or s.independence_confirmed)
 and (select count(*) from public.news_analysis_runs r where r.created_at >= date_trunc('day',now()))<24
 and a.next_analysis_at<=now() and (a.lease_until is null or a.lease_until<now())
 and greatest(a.source_published_at,a.source_updated_at) between now()-interval '36 hours' and now() and length(btrim(a.source_excerpt))>=45
 and (p_target is null or a.id=p_target)
 order by a.analysis_attempts,a.importance_score desc,a.source_published_at desc limit 1 for update of a skip locked)
 update public.news_articles a set analysis_lease=gen_random_uuid(),lease_until=now()+interval '4 minutes',analysis_attempts=a.analysis_attempts+1
 from picked where a.id=picked.id returning a.*;
$$;

create or replace function news_internal.refresh_topics()
returns jsonb language plpgsql set search_path='' as $$
declare duplicate record; t record; story record; v record; changed boolean; ids bigint[]; prints text[]; dev jsonb; sid bigint; n integer:=0;
begin
 perform pg_advisory_xact_lock(29102026);
 -- AI-created groups materialize only after evidence-gated publication.
 for story in select * from public.news_articles where status='published' and evidence_state in ('primary_document','corroborated') and intelligence->'subtopic' is not null and intelligence->'subtopic'<>'null'::jsonb loop
 if story.intelligence->>'selection'='major' or (select count(*) from public.news_articles b where b.status='published' and b.intelligence->'subtopic'->>'key'=story.intelligence->'subtopic'->>'key')>=2 then
 insert into public.news_subtopics(topic_slug,slug,name_gu,summary_gu,updated_at)
 values(story.intelligence->'subtopic'->>'topic',story.intelligence->'subtopic'->>'key',story.intelligence->'subtopic'->>'name',story.description_gu,story.published_at)
 on conflict(topic_slug,slug) do update set summary_gu=excluded.summary_gu,updated_at=excluded.updated_at,state='active' where public.news_subtopics.updated_at<excluded.updated_at
 returning id into sid;
 if sid is null then select id into sid from public.news_subtopics where topic_slug=story.intelligence->'subtopic'->>'topic' and slug=story.intelligence->'subtopic'->>'key';end if;
 insert into public.news_subtopic_articles values(sid,story.id) on conflict do nothing;
 end if;end loop;
 for duplicate in select s.id as old_id,c.id as canonical_id from public.news_subtopics s join public.news_subtopics c on c.topic_slug=s.topic_slug and c.id<s.id
 where s.state='active' and c.state='active' and lower(btrim(s.name_gu))=lower(btrim(c.name_gu))
 and exists(select 1 from public.news_subtopic_articles where subtopic_id=s.id)
 and array(select article_id from public.news_subtopic_articles where subtopic_id=s.id order by article_id)=array(select article_id from public.news_subtopic_articles where subtopic_id=c.id order by article_id)
 loop update public.news_subtopics set state='merged',merged_into=duplicate.canonical_id where id=duplicate.old_id and state='active';end loop;
 -- Archive groups whose evidence has all been retracted. Do not age out valid history.
 update public.news_subtopics s set state='archived' where s.state='active' and not exists(select 1 from public.news_subtopic_articles m join public.news_articles a on a.id=m.article_id where m.subtopic_id=s.id and a.status='published');
 for t in select slug from public.news_topics order by position loop
 select * into v from public.news_topic_versions where topic_slug=t.slug order by version desc limit 1;
 changed:=not found;
 if not changed then
 changed:=exists(select 1 from public.news_articles a where a.status='published' and a.evidence_state in ('primary_document','corroborated') and t.slug=any(a.main_topics)
 and not (coalesce(a.content_fingerprint,a.id::text)=any(v.fingerprints))
 and (a.selection_outcome='major' or a.intelligence->>'change' in ('correction','policy_change','major_decision')))
 or exists(select 1 from unnest(v.evidence_article_ids) x where not exists(select 1 from public.news_articles a where a.id=x and a.status='published'));
 end if;
 if changed then
 select array_agg(q.id order by q.source_published_at),array_agg(coalesce(q.content_fingerprint,q.id::text)),
 jsonb_agg(jsonb_build_object('article_id',q.id,'summary',q.description_gu,'source_url',q.original_url,'source_date',q.source_published_at,'kind','attributed_report','change',q.intelligence->>'change') order by q.source_published_at)
 into ids,prints,dev from (select a.* from public.news_articles a where a.status='published' and a.evidence_state in ('primary_document','corroborated') and t.slug=any(a.main_topics)
 order by a.source_published_at desc limit 12)q;
 if ids is not null then
 insert into public.news_topic_versions(topic_slug,version,summary_gu,developments,evidence_article_ids,fingerprints,change_reason)
 values(t.slug,coalesce(v.version,0)+1,(select string_agg(x->>'summary',E'\n\n') from (select x from jsonb_array_elements(dev) with ordinality as z(x,n) order by z.n desc limit 3)y),dev,ids,prints,case when v.id is null then 'initial_evidence' else 'material_evidence_change' end);n:=n+1;
 else changed:=false;end if;
 end if;
 insert into public.news_topic_reviews(topic_slug,changed,reason) values(t.slug,changed,case when changed then 'material_evidence_change' else 'no_new_material_evidence' end);
 end loop;
 return jsonb_build_object('versions_created',n);
end $$;

create or replace function public.samaj_pipeline_health() returns jsonb language sql stable set search_path='' as $$
select jsonb_build_object(
 'last_collection',(select max(completed_at) from public.news_ingest_runs where status='success'),
 'last_analysis',(select max(created_at) from public.news_analysis_runs where status='success'),
 'last_publication',(select max(published_at) from public.news_articles where status='published'),
 'collection_stale',coalesce((select max(completed_at)<now()-interval '90 minutes' from public.news_ingest_runs where status='success'),true),
 'analysis_stale',coalesce((select max(created_at)<now()-interval '3 hours' from public.news_analysis_runs),true),
 'failed_sources',(select coalesce(jsonb_agg(jsonb_build_object('name',name,'error',last_error,'last_success',last_success_at)),'[]'::jsonb) from public.news_sources where active and last_error is not null),
 'failed_analysis_24h',(select count(*) from public.news_analysis_runs where status='failed' and created_at>now()-interval '24 hours'),
 'evidence_held',(select count(*) from public.news_articles where status='draft' and evidence_state in ('pending','insufficient','disputed'))
);
$$;
revoke all on function public.samaj_pipeline_health() from public,anon,authenticated;
grant execute on function public.samaj_pipeline_health() to service_role;
