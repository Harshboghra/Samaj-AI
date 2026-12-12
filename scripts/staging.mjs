import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';

function check(ok){
 if(!ok)throw new Error('Staging configuration failed isolation checks');
}
export function validateStaging(p,browser,production){
 check(p&&typeof p==='object'&&!Array.isArray(p));
 const {api,site,worker,productionApi,productionSite,productionWorker,publicKeySha256,...controls}=p;
 const origins=[api,site,worker,productionApi,productionSite,productionWorker];
 check(new Set(origins).size===6);
 for(const value of origins){
  check(typeof value==='string'&&/^https:\/\/(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(value));
  try{check(new URL(value).origin===value)}catch{check(false)}
 }
 // The reserved rehearsal and real hosted profiles may never be mixed.
 const fixture=api.endsWith('.invalid');
 check(origins.every(o=>o.endsWith('.invalid')===fixture));
 if(!fixture)check([api,productionApi].every(o=>/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(o)));
 check(productionApi===production&&api===browser.VITE_SUPABASE_URL);
 const key=browser.VITE_SUPABASE_PUBLISHABLE_KEY;
 check(typeof key==='string'&&/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key));
 check(createHash('sha256').update(key).digest('hex')===publicKeySha256);
 check(isDeepStrictEqual(controls,{
  target:'staging',auth:{signup:false,emailConfirmation:true,redirects:[site+'/admin']},
  edge:{environment:'staging',collection:false,analysis:false,publication:false},
  workerAI:false,activeJobs:[],externalProviders:[],storageBuckets:[]
 }));
}
export function checkStagingFile(filename,browser,production){
 let profile;
 try{profile=JSON.parse(readFileSync(filename,'utf8'))}catch{throw Error('A reviewed staging profile file is required')}
 validateStaging(profile,browser,production);
}
