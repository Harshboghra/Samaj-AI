-- Samaj AI: reproducible authenticated admin review APIs (applied on hosted Supabase 2026-10-21).

-- Prerequisite: 20261020_samaj_phase5_editorial_gate.sql.

create table if not exists public.news_admin_members(user_id uuid primary key references auth.users(id) on delete cascade, added_at timestamptz not null default now());

alter table public.news_admin_members enable row level security;

revoke all on public.news_admin_members from anon, authenticated;

grant select on public.news_admin_members to authenticated;

drop policy if exists "News admins read own membership" on public.news_admin_members;

create policy "News admins read own membership" on public.news_admin_members for select to authenticated using (user_id = (select auth.uid()));

CREATE OR REPLACE FUNCTION public.news_admin_add_evidence(p_id bigint, p_url text, p_publisher text, p_type text, p_summary text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if (select auth.uid()) is null or not exists(select 1 from public.news_admin_members where user_id=(select auth.uid())) then raise exception 'Forbidden';end if;
if p_type not in ('independent','official') then raise exception 'Invalid evidence';end if;
if not exists(select 1 from public.news_articles where id=p_id and status='draft') then raise exception 'Not draft';end if;
insert into public.news_evidence(article_id,evidence_url,publisher_name,evidence_type,summary,checked_by)
values(p_id,p_url,p_publisher,p_type,p_summary,(select coalesce(email,auth.uid()::text) from auth.users where id=auth.uid()))
on conflict(article_id,evidence_url) do nothing;
return true;
end $function$;

CREATE OR REPLACE FUNCTION public.news_admin_decide(p_id bigint, p_decision text, p_notes text, p_verification text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare reviewer text;
begin
if (select auth.uid()) is null or not exists(select 1 from public.news_admin_members where user_id=(select auth.uid())) then raise exception 'Forbidden';end if;
select coalesce(email,auth.uid()::text) into reviewer from auth.users where id=auth.uid();
if p_decision='approved' then
if p_verification not in ('official','cross_checked') then raise exception 'Evidence required';end if;
update public.news_articles set verification_status=p_verification where id=p_id and status='draft';
if not found then raise exception 'Not draft';end if;
end if;
return news_internal.editorial_decision(p_id,p_decision,reviewer,p_notes);
end $function$;

CREATE OR REPLACE FUNCTION public.news_admin_edit(p_id bigint, p_title text, p_description text, p_overview text, p_why text, p_impact text, p_outlook text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if (select auth.uid()) is null or not exists(select 1 from public.news_admin_members where user_id=(select auth.uid())) then raise exception 'Forbidden';end if;
if length(btrim(coalesce(p_title,'')))<10 or length(btrim(coalesce(p_overview,'')))<25 or length(btrim(coalesce(p_impact,'')))<25 then raise exception 'Incomplete analysis';end if;
update public.news_articles set title_gu=left(p_title,300),description_gu=left(coalesce(p_description,''),2000),
overview_gu=left(p_overview,5000),why_gu=left(coalesce(p_why,''),5000),human_impact_gu=left(p_impact,5000),outlook_gu=left(coalesce(p_outlook,''),5000)
where id=p_id and status='draft' and analysis_status in ('review','pending');
return found;
end $function$;

CREATE OR REPLACE FUNCTION public.news_admin_queue()
 RETURNS SETOF public.news_articles
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select a.* from public.news_articles a
where exists(select 1 from public.news_admin_members m where m.user_id=(select auth.uid()))
and a.status='draft' order by a.source_published_at desc nulls last limit 150 $function$;

revoke all on function public.news_admin_queue() from public, anon;
grant execute on function public.news_admin_queue() to authenticated;

revoke all on function public.news_admin_edit(bigint,text,text,text,text,text,text) from public, anon;
grant execute on function public.news_admin_edit(bigint,text,text,text,text,text,text) to authenticated;

revoke all on function public.news_admin_add_evidence(bigint,text,text,text,text) from public, anon;
grant execute on function public.news_admin_add_evidence(bigint,text,text,text,text) to authenticated;

revoke all on function public.news_admin_decide(bigint,text,text,text) from public, anon;
grant execute on function public.news_admin_decide(bigint,text,text,text) to authenticated;
