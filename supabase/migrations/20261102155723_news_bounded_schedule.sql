-- Existing Samaj jobs only. Daily release remains 01:30 UTC = 07:00 IST.
-- Preserve secret expressions; never materialise or log their values.
do $$ declare j record;begin
 for j in select jobid,jobname,command from cron.job where jobname in ('samaj-news-collect-0545-ist','samaj-gujarati-ai-drafts','samaj-auto-publish-every-hour') loop
 if j.jobname='samaj-news-collect-0545-ist' then perform cron.alter_job(j.jobid,schedule:='2,17,32,47 * * * *',command:=regexp_replace(j.command,'timeout_milliseconds[[:space:]]*:?=[[:space:]]*90000','timeout_milliseconds := 120000'));
 elsif j.jobname='samaj-gujarati-ai-drafts' then perform cron.alter_job(j.jobid,schedule:='*/10 * * * *');
 else perform cron.alter_job(j.jobid,schedule:='5,15,25,35,45,55 * * * *');end if;
 end loop;
end $$;
select cron.schedule('samaj-operational-status','*/5 * * * *','select public.samaj_refresh_status();');
