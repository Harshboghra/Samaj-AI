// Imported only by the disposable CI test after local Auth and fixture setup.
// Archives, synthetic secrets and encryption keys live in memory only.
import {spawnSync} from 'node:child_process';
import {randomBytes,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const source='postgres', target='samaj_restore_check';
function local(program,args,input){
 const run=spawnSync('docker',['--host','unix:///var/run/docker.sock','exec','-i','supabase_db_samaj-local',
  program,'-U','supabase_admin',...args],{input,stdio:['pipe','pipe','pipe'],maxBuffer:32*1024*1024});
 if(run.status!==0){
  // Never relay SQL parameters, Auth rows, dump contents or raw provider errors.
  const diagnostic=String(run.stderr).match(/(?:ERROR|FATAL):\s+(?:[A-Z0-9]{5}: )?(?:schema|function|relation|role|type|extension|database|permission denied for \w+|must be owner of \w+) ["a-z0-9_.-]+(?: already exists| does not exist)?/i);
  throw Error(program+' failed in disposable database '+(diagnostic?.[0]??'')+' (exit '+run.status+')');
 }
 return run.stdout;
}
function sql(db,statement){
 return local('psql',['-X','-qAt','-v','ON_ERROR_STOP=1','-d',db],statement).toString().trim();
}
function requireTrue(db,query){
 if(sql(db,query)!=='t')throw Error('Isolation or recovery assertion failed');
}
function snapshot(db){
 // Stable hashes only. pg_dump restores owners and grants, including column ACLs.
 const names=sql(db,`select format('%I.%I',schemaname,tablename) from pg_tables where
 (schemaname='public' and left(tablename,5)='news_') or schemaname='news_internal'
 or (schemaname='auth' and tablename in ('users','identities')) order by 1`).split('\n');
 assert.ok(names.length>15&&names.every(n=>/^(public|auth|news_internal)\.[a-z_0-9]+$/.test(n)));
 const statements=names.map(n=>'select md5(coalesce(string_agg(to_jsonb(t)::text, $x$|$x$ order by to_jsonb(t)::text),$x$$x$)) from '+n+' t;');
 statements.push(`select tablename,policyname,roles,cmd,qual,with_check from pg_policies where schemaname='public' and left(tablename,5)='news_' order by 1,2;
 select table_name,grantee,column_name,privilege_type from information_schema.column_privileges
 where table_schema='public' and left(table_name,5)='news_' order by 1,2,3,4;
 select schemaname,sequencename,sequenceowner,increment_by,
 case when sequencename<>'news_content_history_id_seq' then last_value end from pg_sequences
 where schemaname='public' and left(sequencename,5)='news_' order by 1,2;
 select c.relname,pg_get_userbyid(c.relowner),c.relrowsecurity,c.relforcerowsecurity,k.conname,
 k.contype,k.convalidated,pg_get_constraintdef(k.oid)
 from pg_class c join pg_namespace n on c.relnamespace=n.oid left join pg_constraint k on c.oid=k.conrelid
 where n.nspname='public' and left(c.relname,5)='news_' and c.relkind='r' order by 1,5;
 select proname,pg_get_function_identity_arguments(p.oid),prosecdef,pg_get_userbyid(proowner),md5(prosrc),
 has_function_privilege('anon',p.oid,'execute'),has_function_privilege('authenticated',p.oid,'execute'),
 has_function_privilege('service_role',p.oid,'execute')
 from pg_proc p join pg_namespace n on p.pronamespace=n.oid where n.nspname='news_internal'
 or (n.nspname='public' and (left(proname,5)='news_' or left(proname,6)='samaj_')) order by 1,2;
 select tgname,tgenabled,pg_get_triggerdef(t.oid) from pg_trigger t join pg_class c on c.oid=t.tgrelid
 where not tgisinternal and left(c.relname,5)='news_' order by 1,3;`);
 const historyId=Number(sql(db,'select last_value from public.news_content_history_id_seq'));
 assert.ok(Number.isSafeInteger(historyId)&&historyId>0);
 return {tables:names.length,historyId,hash:digest(sql(db,statements.join('\n')))};
}
export function rehearseRestore(){
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');
 requireTrue(source,`select (select count(*)=2 and bool_and(original_url like 'https://fixture.invalid/document/%') from news_articles)
 and (select count(*)=2 and bool_and(email like 'local-%@example.org') from auth.users)
 and (select count(*)=5 and bool_and(not active) from cron.job where jobname like 'samaj-%')
 and not exists(select from vault.secrets where name='samaj_news_project_url')
 and not exists(select from pg_database where datname='samaj_restore_check')`);
 const before=snapshot(source);
 const key=randomBytes(32);
 function protect(data){
  const iv=randomBytes(12), cipher=createCipheriv('aes-256-gcm',key,iv);
  const bytes=Buffer.concat([cipher.update(data),cipher.final()]);
  data.fill(0);
  return {iv,bytes,tag:cipher.getAuthTag()};
 }
 function open({iv,bytes,tag}){
  const cipher=createDecipheriv('aes-256-gcm',key,iv);cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(bytes),cipher.final()]);
 }
 const config=readFileSync('supabase/self-host/config.json');
 const token=Buffer.from(sql(source,"select decrypted_secret from vault.decrypted_secrets where name='samaj_news_ingest_token_20261019'"));
 if(token.length!==64)throw Error('Unexpected synthetic secret');
 const fixture=Buffer.from('Local synthetic object only. No bucket required by this release.');
 const objectDigest=digest(fixture);
 const backup={config:protect(Buffer.from(config)),private:protect(token),object:protect(fixture),
  db:protect(local('pg_dump',['-Fc','-d',source,'-n','auth','-n','public','-n','news_internal']))};
 const damaged=Buffer.from(backup.db.bytes);
 damaged[5]^=1;
 assert.throws(()=>open({...backup.db,bytes:damaged}));
 console.log('PASS encrypted restore refuses a modified database archive');
 const started=performance.now();
 sql(source,'create database samaj_restore_check template template0;');
 // The target was just created from template0. Keep its empty default
 // schema out of the way so the archive restores the original ACLs and owner.
 sql(target,'alter schema public rename to restore_empty_public; create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;');
 const data=open(backup.db);
 try{local('pg_restore',['-d',target,'--single-transaction','--exit-on-error'],data)}finally{data.fill(0)}
 const after=snapshot(target);
 assert.deepEqual(after,before,'Restored app data, Auth, permissions or functions differ');
 const secret=open(backup.private);
 if(digest(secret)!==sql(target,'select token_hash from public.news_ingest_auth where id=1'))throw Error('Secret verification failed');
 secret.fill(0); // Secret material is never used as a hosted credential.
 assert.ok(open(backup.config).equals(config));
 assert.equal(digest(open(backup.object)),objectDigest);
 key.fill(0);
 sql(target,readFileSync('tests/restore-check.sql'));
 // nextval is nontransactional. Three FK probes and one replacement each
 // withdraw two reports, then the editor probe withdraws one. Every status
 // change must fire the audit trigger even though all row changes roll back.
 assert.deepEqual(snapshot(target),{...before,historyId:before.historyId+9},'Unexpected change after restore tests');
 console.log('PASS original sequence state, nine audit IDs, withdrawn replacement and rollback');
 assert.deepEqual(snapshot(source),before,'Rehearsal changed the source');
 console.log('PASS isolated restore tables='+after.tables+' rows, policies, roles, grants, Auth identities and config, private verifier, object checksum, FK and RPC checks restored_ms='+Math.round(performance.now()-started));
 // The disposable runner and both databases are destroyed together by CI.
}
