-- Samaj AI: editor access requests. Requests never grant privileges by themselves.
-- Dedicated table; no changes to MyTask user/task tables.
create table if not exists public.news_admin_access_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now(),
  status text not null default 'pending' check(status in ('pending','rejected')),
  reviewed_at timestamptz
);
alter table public.news_admin_access_requests enable row level security;
revoke all on public.news_admin_access_requests from PUBLIC, anon, authenticated;
grant select(user_id, requested_at, status) on public.news_admin_access_requests to authenticated;
grant insert(user_id) on public.news_admin_access_requests to authenticated;
drop policy if exists news_access_request_read_own on public.news_admin_access_requests;
create policy news_access_request_read_own on public.news_admin_access_requests
  for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists news_access_request_submit_own on public.news_admin_access_requests;
create policy news_access_request_submit_own on public.news_admin_access_requests
  for insert to authenticated
  with check (
    user_id = (select auth.uid()) and status = 'pending' and reviewed_at is null
  );
-- Only the owner via trusted SQL editor can grant admin membership.
-- The request table itself never participates in the editor authorization checks.