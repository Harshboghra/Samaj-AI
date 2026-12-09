-- Preserve Gujarati substring matches and avoid repeat versions for old evidence outside the bounded timeline.
create or replace function public.samaj_search(p_query text default '',p_topic text default null,p_subtopic bigint default null,p_offset integer default 0,p_limit integer default 20)
returns jsonb language sql stable set search_path='' as $$
 with args as (select left(btrim(coalesce(p_query,'')),120) q), matched as (
 select a.* from public.news_articles a,args where a.status='published' and a.published_at<=now() and cardinality(a.main_topics)>0
 and (p_topic is null or p_topic=any(a.main_topics))
 and (p_subtopic is null or exists(select 1 from public.news_subtopic_articles m where m.article_id=a.id and m.subtopic_id=p_subtopic))
 and (args.q='' or to_tsvector('simple',coalesce(a.original_title,'')||' '||a.title_gu||' '||a.description_gu||' '||coalesce(a.source_excerpt,'')) @@ plainto_tsquery('simple',args.q)
 or position(lower(args.q) in lower(coalesce(a.original_title,'')||' '||a.title_gu||' '||a.description_gu||' '||coalesce(a.source_excerpt,'')||' '||array_to_string(a.tags,' ')||' '||coalesce(a.intelligence->>'entities','')))>0)
 ), page as (select id,title_gu,description_gu,main_topics,selection_outcome,importance_score,source_published_at,published_at,verification_status,evidence_state,original_url
 from matched order by source_published_at::date desc,importance_score desc,source_published_at desc,id desc limit least(greatest(p_limit,1),50) offset greatest(p_offset,0))
 select jsonb_build_object('articles',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),'total',(select count(*) from matched),
 'subtopics',coalesce((select jsonb_agg(to_jsonb(s)) from (select s.* from public.news_subtopics s,args where s.state='active' and (p_topic is null or s.topic_slug=p_topic)
 and (args.q='' or position(lower(args.q) in lower(s.name_gu||' '||replace(s.slug,'-',' ')))>0) order by s.updated_at desc limit 20)s),'[]'::jsonb));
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
 and a.published_at>v.created_at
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

