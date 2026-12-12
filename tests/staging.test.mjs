import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateStaging} from '../scripts/staging.mjs';
import {validateReleaseTarget} from '../scripts/browser-env.mjs';
import {enabledJob} from '../supabase/functions/_shared/execution.js';
const profile=JSON.parse(readFileSync('staging/profile.example.json','utf8'));
const browser={VITE_SUPABASE_URL:profile.api,VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_local_fixture'};
test('reserved staging profile rejects shared resources, keys, redirects and unreviewed settings',()=>{
 const validate=(p,b=browser)=>validateStaging(p,b,profile.productionApi);
 validate(profile);
 for(const update of [{api:profile.productionApi},{site:profile.productionSite},{worker:profile.productionWorker},
  {site:profile.api},{productionApi:'https://production.example.org'},{workerAI:true},{activeJobs:['publish']},
  {edge:{...profile.edge,analysis:true}},{auth:{...profile.auth,redirects:[profile.productionSite]}},
  {publicKeySha256:'incorrect'},{externalProviders:['feeds']},{unexpected:true}]){
  assert.throws(()=>validate({...profile,...update}));
 }
 assert.throws(()=>validate(profile,{...browser,VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_different'}));
 assert.throws(()=>validateReleaseTarget({SAMAJ_STAGING_PROFILE:'staging/profile.example.json'},browser));
});
test('Edge runtime needs matching backend and separate explicit production switches',()=>{
 const settings={SAMAJ_ENVIRONMENT:'production',SAMAJ_ENABLE_ANALYSIS:'true',
  SUPABASE_URL:profile.productionApi,SAMAJ_EXPECTED_SUPABASE_ORIGIN:profile.productionApi};
 const enabled=(extra,job='ANALYSIS')=>enabledJob(k=>({...settings,...extra})[k],job);
 assert.equal(enabled({}),true);
 assert.equal(enabled({},'COLLECTION'),false);
 assert.equal(enabled({},'PUBLICATION'),false);
 for(const override of [{SAMAJ_ENVIRONMENT:'staging'},{SAMAJ_ENVIRONMENT:undefined},
  {SAMAJ_ENABLE_ANALYSIS:'false'},{SUPABASE_URL:profile.api},{SAMAJ_EXPECTED_SUPABASE_ORIGIN:undefined}]){
  assert.equal(enabled(override),false);
 }
});

test('staging environment refuses an omitted target and either cross-environment mismatch',()=>{
 const staging={SAMAJ_ENVIRONMENT:'staging',SAMAJ_RELEASE_TARGET:'staging',SAMAJ_RELEASE_BUILD:'1',
  SAMAJ_EXPECTED_SUPABASE_ORIGIN:profile.api,SAMAJ_PRODUCTION_SUPABASE_ORIGIN:profile.productionApi,
  SAMAJ_STAGING_PROFILE:'staging/profile.example.json'};
 assert.doesNotThrow(()=>validateReleaseTarget(staging,browser));
 for(const env of [{SAMAJ_ENVIRONMENT:'staging'},{...staging,SAMAJ_ENVIRONMENT:'production'},
  {...staging,SAMAJ_RELEASE_TARGET:'production'}]){
  assert.throws(()=>validateReleaseTarget(env,browser),/target disagree/);
 }
});
