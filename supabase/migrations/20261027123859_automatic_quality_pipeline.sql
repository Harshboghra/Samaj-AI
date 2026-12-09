-- Automatic publication is single-source reporting, never independent verification.
-- These two live columns predated this audit but were missing from GitHub migrations.
alter table public.news_articles add column if not exists publication_mode text not null default 'editorial' check (publication_mode in ('editorial','automatic'));
alter table public.news_articles add column if not exists auto_checked_at timestamptz;
alter table public.news_articles add column if not exists quality_check jsonb;
alter table public.news_articles add column if not exists analysis_attempts integer not null default 0;
alter table public.news_articles add column if not exists next_analysis_at timestamptz not null default now();
alter table public.news_articles add column if not exists analysis_lease uuid;
alter table public.news_articles add column if not exists lease_until timestamptz;

create or replace function news_internal.gujarati_text(t text, minimum integer)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(length(btrim(t)) >= minimum and length(t)<=650 and
 length(regexp_replace(t,'[^઀-૿]','','g'))>=10 and
 length(regexp_replace(t,'[^઀-૿]','','g'))::numeric / greatest(length(regexp_replace(t,'[[:space:][:digit:][:punct:]]','','g')),1)>=0.60,false);
$$;
create or replace function news_internal.auto_quality_ok(a public.news_articles)
returns boolean language sql stable set search_path='' as $$
 select coalesce(a.quality_check->>'version'='gu-source-v2' and a.quality_check->>'passed'='true'
 and a.quality_check->>'grounded'='true' and a.quality_check->>'gujaratiAccurate'='true'
 and a.quality_check->>'conditionalImpacts'='true'
 and a.analyzed_at is not null
 and a.source_published_at between now()-interval '36 hours' and now()
 and a.original_url ~ '^https://[^[:space:]]+$'
 and length(btrim(a.source_excerpt))>=45
 and news_internal.gujarati_text(a.title_gu,16)
 and news_internal.gujarati_text(a.description_gu,30)
 and news_internal.gujarati_text(a.overview_gu,30)
 and news_internal.gujarati_text(a.why_gu,30)
 and news_internal.gujarati_text(a.human_impact_gu,30)
 and news_internal.gujarati_text(a.outlook_gu,30)
 and a.human_impact_gu ~ '(શક|શક્ય|નથી|જો |સંભવ)'
 and a.outlook_gu ~ '(શક|શક્ય|નથી|જો |સંભવ)'
 and exists(select 1 from public.news_sources s where s.id=a.source_id and s.active)
 and jsonb_typeof(a.supply_chain_analysis)='array'
 and jsonb_array_length(a.supply_chain_analysis)<=2
 and not exists(select 1 from jsonb_array_elements(a.supply_chain_analysis) c
 where c->>'evidenceLevel' is distinct from 'hypothesis'
 or c->>'chainKey' not in ('agriculture','technology','automotive','healthcare','textile','energy','construction','retail')
 or not news_internal.gujarati_text(c->>'pathway',25)
 or not news_internal.gujarati_text(c->>'consumerEffect',25)
 or coalesce(c->>'pathway','') !~ '(શક|શક્ય|નથી|જો |સંભવ)'
 or coalesce(c->>'consumerEffect','') !~ '(શક|શક્ય|નથી|જો |સંભવ)'),false);
$$;

create or replace function public.samaj_claim_articles(p_target bigint default null)
returns setof public.news_articles language sql set search_path='' as $$
 with picked as (
 select a.id from public.news_articles a join public.news_sources s on s.id=a.source_id and s.active
 where a.status='draft' and a.analysis_status='pending' and a.analysis_attempts<3
 and a.next_analysis_at<=now() and (a.lease_until is null or a.lease_until<now())
 and a.source_published_at between now()-interval '36 hours' and now()
 and length(btrim(a.source_excerpt))>=45 and a.original_url like 'https://%'
 and (p_target is null or a.id=p_target)
 order by a.analysis_attempts,a.source_published_at desc
 limit 2 for update of a skip locked
 ) update public.news_articles a set analysis_lease=gen_random_uuid(),lease_until=now()+interval '4 minutes',
 analysis_attempts=a.analysis_attempts+1 from picked where a.id=picked.id returning a.*;
$$;
revoke all on function public.samaj_claim_articles(bigint) from public,anon,authenticated;
grant execute on function public.samaj_claim_articles(bigint) to service_role;

create or replace function news_internal.auto_publish_edition()
returns jsonb language plpgsql set search_path='' as $$
declare v_day date := (now() at time zone 'Asia/Kolkata')::date; v_edition_id bigint; v_count int;
begin
 if (now() at time zone 'Asia/Kolkata')::time < time '07:00' then
 return jsonb_build_object('status','before_7am_IST','articles_published',0);end if;
 perform pg_advisory_xact_lock(27102026);
 if not exists(select 1 from public.news_articles a where a.status='draft' and a.analysis_status='review'
 and news_internal.auto_quality_ok(a)) then return jsonb_build_object('status','no_eligible_recent_news','articles_published',0);end if;
 insert into public.news_editions(edition_date,title_gu,summary_gu,publish_at,status,published_at)
 values(v_day,'આજની દુનિયા અને ભારત પર શક્ય અસર','મૂળ પ્રકાશકોના RSS પરથી AI સારાંશ. આપમેળે ગુણવત્તા તપાસ; સ્વતંત્ર fact-check નથી.',
 (v_day::timestamp+time '07:00') at time zone 'Asia/Kolkata','published',now())
 on conflict(edition_date) do update set status='published',summary_gu=excluded.summary_gu
 returning id into v_edition_id;
 update public.news_articles a set publication_mode='automatic',verification_status='single_source',
 auto_checked_at=now(),status='published',published_at=now(),edition_id=v_edition_id
 where a.status='draft' and a.analysis_status='review' and news_internal.auto_quality_ok(a);
 get diagnostics v_count=row_count;
 return jsonb_build_object('status','automatic_published','articles_published',v_count,'edition_date',v_day);
end $$;
create or replace function public.samaj_publish_ready() returns jsonb language sql set search_path='' as $$
 select news_internal.auto_publish_edition();
$$;
revoke all on function public.samaj_publish_ready() from public,anon,authenticated;
grant usage on schema news_internal to service_role;
grant execute on function public.samaj_publish_ready() to service_role;
grant execute on all functions in schema news_internal to service_role;

create or replace function news_internal.guard_article_publication()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.status='published' and new.publication_mode='automatic' then
 -- Published updates must retain valid quality; source age is checked at first publication.
 if old.status is distinct from 'published' and (new.verification_status<>'single_source'
 or new.analysis_status<>'review' or new.auto_checked_at is null or not news_internal.auto_quality_ok(new)) then
 raise exception 'Automatic quality gate failed'; end if;
 if old.status='published' and (new.title_gu,new.description_gu,new.overview_gu,new.why_gu,new.human_impact_gu,new.outlook_gu,new.supply_chain_analysis,new.original_title,new.source_excerpt)
 is distinct from (old.title_gu,old.description_gu,old.overview_gu,old.why_gu,old.human_impact_gu,old.outlook_gu,old.supply_chain_analysis,old.original_title,old.source_excerpt) then
 raise exception 'Unpublish before editing and rerun automatic quality checks';end if;
 elsif new.status='published' and old.status is distinct from 'published' then
 if new.analysis_status<>'approved' or new.reviewed_at is null or new.reviewer_name is null
 or not news_internal.is_article_verified(new.id,new.verification_status) then raise exception 'Editorial evidence required';end if;
 end if;return new;
end $$;

-- Preserve existing publications, connections, editorial decisions and cron schedules.
