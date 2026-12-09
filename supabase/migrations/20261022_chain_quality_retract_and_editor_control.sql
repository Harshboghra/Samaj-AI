-- Private editors may clear erroneous chain hypotheses without altering the verified news article.
create or replace function public.news_admin_clear_chain(p_article_id bigint)
returns boolean language plpgsql security definer set search_path=''
as $body$
begin
 if (select auth.uid()) is null or not exists
   (select 1 from public.news_admin_members
    where user_id=(select auth.uid())) then
   raise exception 'Not authorized';
 end if;
 update public.news_articles
 set supply_chain_analysis='[]'::jsonb,
     supply_chain_model=null,
     supply_chain_analyzed_at=null
 where id=p_article_id and status='draft';
 return found;
end;
$body$;
revoke all on function public.news_admin_clear_chain(bigint) from public,anon;
grant execute on function public.news_admin_clear_chain(bigint) to authenticated;