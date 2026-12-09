-- Same 12 invocations/day, shifted ten minutes after daily collection.
select cron.alter_job(jobid, schedule := '20 */2 * * *', command := replace(command,'90000','120000'))
from cron.job where jobname='samaj-gujarati-ai-drafts' and schedule='10 */2 * * *';
