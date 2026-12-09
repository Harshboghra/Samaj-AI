-- Phase 5: publish only pre-approved, evidence-backed Gujarati articles at 07:00 IST.
create or replace function news_internal.publish_daily_edition(p_day date default (now() at time zone 'Asia/Kolkata')::date)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  published_count integer := 0;
  edition_id bigint;
  allowed_at timestamptz := (p_day::timestamp + time '07:00') at time zone 'Asia/Kolkata';
begin
 if now() < allowed_at then
  return jsonb_build_object('status','not_due','edition_date',p_day);
 end if;
 -- Avoid publishing old news or empty editions.
 if not exists (
   select 1 from public.news_articles a
   where a.status = 'draft' and a.analysis_status = 'approved'
    and a.verification_status in ('cross_checked','official')
    and a.reviewed_at is not null
    and a.source_published_at >= (p_day::timestamp - interval '48 hours') at time zone 'Asia/Kolkata'
    and a.source_published_at <= now()
    and news_internal.is_article_verified(a.id,a.verification_status)
 ) then return jsonb_build_object('status','no_approved_articles','edition_date',p_day); end if;
 insert into public.news_editions(edition_date,title_gu,summary_gu,publish_at,status,published_at)
 values(p_day,'આજની ગુજરાતી સમાચાર સમજ','વિશ્વસનીય સ્ત્રોતો અને સંપાદકીય સમીક્ષા પછી પ્રકાશિત સમાચાર.',allowed_at,'published',now())
 on conflict(edition_date) do update set
   status = 'published',
   published_at = coalesce(public.news_editions.published_at,now())
 returning id into edition_id;
 update public.news_articles a set status='published',published_at=now(),edition_id=edition_id
 where a.status='draft'
   and a.analysis_status='approved'
   and a.verification_status in ('cross_checked','official')
   and a.reviewed_at is not null
   and a.source_published_at >= (p_day::timestamp - interval '48 hours') at time zone 'Asia/Kolkata'
   and a.source_published_at <= now()
   and news_internal.is_article_verified(a.id,a.verification_status);
 get diagnostics published_count = row_count;
 return jsonb_build_object('status','published','edition_date',p_day,'articles_published',published_count,'edition_id',edition_id);
end;
$$;
revoke all on function news_internal.publish_daily_edition(date) from public,anon,authenticated;
grant execute on function news_internal.publish_daily_edition(date) to postgres;
select cron.schedule('samaj-edition-0700-ist','30 1 * * *',
  $$select news_internal.publish_daily_edition();$$);
