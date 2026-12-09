-- Samaj AI phase 5: isolated editorial controls. Existing MyTask tables remain unchanged.
create schema if not exists news_internal;
revoke all on schema news_internal from public, anon, authenticated;

alter table public.news_articles
 add column if not exists reviewer_name text,
 add column if not exists review_notes text,
 add column if not exists reviewed_at timestamptz;

create table if not exists public.news_evidence (
 id bigint generated always as identity primary key,
 article_id bigint not null references public.news_articles(id) on delete cascade,
 evidence_url text not null,
 publisher_name text not null,
 evidence_type text not null check (evidence_type in ('independent','official')),
 summary text not null,
 checked_by text not null,
 checked_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 unique(article_id,evidence_url),
 constraint news_evidence_https check(evidence_url ~* '^https://[^[:space:]]+$'),
 constraint news_evidence_complete check(
   length(trim(publisher_name)) >= 3 and length(trim(summary)) >= 20
   and length(trim(checked_by)) >= 3
 )
);
create index if not exists news_evidence_article_idx on public.news_evidence(article_id);
alter table public.news_evidence enable row level security;
revoke all on public.news_evidence from anon, authenticated;

create table if not exists public.news_editorial_log (
 id bigint generated always as identity primary key,
 article_id bigint not null references public.news_articles(id) on delete cascade,
 action text not null check (action in ('approved','rejected','needs_changes')),
 reviewer text not null,
 notes text not null,
 created_at timestamptz not null default now()
);
alter table public.news_editorial_log enable row level security;
revoke all on public.news_editorial_log from anon, authenticated;
create index if not exists news_editorial_log_article_idx on public.news_editorial_log(article_id, created_at desc);

-- No automatic AI result is considered verified. Approval requires real evidence and a named reviewer.
create or replace function news_internal.is_article_verified(p_article_id bigint, p_verification text)
returns boolean
language sql stable
set search_path = ''
as $$
 select case
 when p_verification = 'official' then exists (
   select 1 from public.news_evidence ev
   where ev.article_id = p_article_id and ev.evidence_type = 'official'
 )
 when p_verification = 'cross_checked' then exists (
   select 1 from public.news_evidence ev
   where ev.article_id = p_article_id and ev.evidence_type = 'independent'
 )
 else false end
$$;
revoke all on function news_internal.is_article_verified(bigint,text) from public, anon, authenticated;

create or replace function news_internal.guard_article_publication()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
 if new.status = 'published' then
  if new.analysis_status <> 'approved'
   or new.reviewed_at is null or new.reviewer_name is null
   or length(btrim(new.reviewer_name)) < 3
   or new.review_notes is null or length(btrim(new.review_notes)) < 20
   or new.title_gu = '' or new.overview_gu = '' or new.human_impact_gu = ''
   or not news_internal.is_article_verified(new.id,new.verification_status)
  then raise exception 'Cannot publish: editorial review and external source evidence required';
  end if;
 end if;
 return new;
end;
$$;
revoke all on function news_internal.guard_article_publication() from public, anon, authenticated;
drop trigger if exists news_publication_guard on public.news_articles;
create trigger news_publication_guard before update on public.news_articles
 for each row execute function news_internal.guard_article_publication();

-- Tighten public-read policy: archived articles cannot accidentally leak after a review is retracted.
drop policy if exists news_articles_public_verified on public.news_articles;
create policy news_articles_public_editorial on public.news_articles
for select to anon,authenticated
using (
 status = 'published' and published_at <= now()
 and analysis_status = 'approved' and reviewed_at is not null
 and verification_status in ('cross_checked','official')
 and (select news_internal.is_article_verified(news_articles.id,news_articles.verification_status))
);
-- Recreate the previously open connections policy to mirror the article review gate.
drop policy if exists news_connections_public_article on public.news_connections;
create policy news_connections_public_approved on public.news_connections
for select to anon,authenticated
using (exists (
 select 1 from public.news_articles a where a.id = news_connections.article_id
  and a.status = 'published' and a.published_at <= now()
  and a.analysis_status = 'approved' and a.reviewed_at is not null
  and a.verification_status in ('cross_checked','official')
  and (select news_internal.is_article_verified(a.id,a.verification_status))
));

-- Only the trusted SQL editor / postgres service can record an editorial decision.
create or replace function news_internal.editorial_decision(
 p_article_id bigint, p_decision text, p_reviewer text, p_notes text
) returns text
language plpgsql
set search_path = ''
as $$
declare current_article public.news_articles%rowtype;
begin
 if p_decision not in ('approved','rejected','needs_changes')
  or length(btrim(coalesce(p_reviewer,''))) < 3
  or length(btrim(coalesce(p_notes,''))) < 20 then
   raise exception 'Valid decision, named reviewer and detailed notes required';
 end if;
 select * into current_article from public.news_articles where id = p_article_id for update;
 if not found then raise exception 'News article does not exist'; end if;
 if current_article.status <> 'draft' then raise exception 'Cannot review a non-draft article'; end if;
 if p_decision = 'approved' then
   if current_article.analysis_status <> 'review'
     or length(btrim(current_article.overview_gu)) < 25
     or length(btrim(current_article.human_impact_gu)) < 25
     or not news_internal.is_article_verified(p_article_id,current_article.verification_status)
   then raise exception 'Article needs Gujarati review and independent / official evidence';
   end if;
   update public.news_articles set analysis_status='approved',reviewer_name=p_reviewer,
     review_notes=p_notes,reviewed_at=now() where id=p_article_id;
 elseif p_decision = 'rejected' then
   update public.news_articles set analysis_status='rejected',reviewer_name=p_reviewer,
     review_notes=p_notes,reviewed_at=now() where id=p_article_id;
 else
   update public.news_articles set analysis_status='review',reviewer_name=p_reviewer,
     review_notes=p_notes,reviewed_at=null where id=p_article_id;
 end if;
 insert into public.news_editorial_log(article_id,action,reviewer,notes)
 values(p_article_id,p_decision,p_reviewer,p_notes);
 return p_decision;
end;
$$;
revoke all on function news_internal.editorial_decision(bigint,text,text,text) from public, anon, authenticated;
grant usage on schema news_internal to postgres;
grant execute on function news_internal.editorial_decision(bigint,text,text,text) to postgres;
