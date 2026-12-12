// No network access before the production operator has pinned the intended
// backend and explicitly enabled the individual job. Staging stays offline.
export function enabledJob(get,job) {
 if(!['COLLECTION','ANALYSIS','PUBLICATION'].includes(job)||
    get('SAMAJ_ENVIRONMENT')!=='production'||get('SAMAJ_ENABLE_'+job)!=='true')return false;
 const target=get('SUPABASE_URL');
 if(!target||target!==get('SAMAJ_EXPECTED_SUPABASE_ORIGIN'))return false;
 try{
  const origin=new URL(target);
  return origin.protocol==='https:'&&origin.origin===target;
 }catch{return false}
}
