-- Only existing Samaj jobs change. MyTask's minute scheduler is untouched.
-- Hourly single-item analysis preserves the former 24-attempt/day maximum.
do $$ declare j bigint; begin
 select jobid into j from cron.job where jobname='samaj-news-collect-0545-ist';
 if j is not null then perform cron.alter_job(j,schedule:='15,45 * * * *');end if;
 select jobid into j from cron.job where jobname='samaj-gujarati-ai-drafts';
 if j is not null then perform cron.alter_job(j,schedule:='20 * * * *');end if;
end $$;
