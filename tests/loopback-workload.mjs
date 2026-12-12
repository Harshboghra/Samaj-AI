import {readFileSync} from 'node:fs';
// Real GoTrue/PostgREST runner, fixed numeric loopback only. No hosted mode.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
const api='http://127.0.0.1:54321/rest/v1/';
const query={p_query:'તાલીમ',p_topic:null,p_subtopic:null,p_offset:0,p_limit:20};
async function read(path,body){
 const res=await fetch(api+path,{redirect:'error',signal:AbortSignal.timeout(12000),method:body?'POST':'GET',
  headers:{apikey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},
  body:body?JSON.stringify(body):undefined});
 assert.equal(res.ok,true,'Loopback REST returned '+res.status);
 return res.json();
}
export async function checkPreviousClient(){
 const results=await read('rpc/samaj_search',query);
 assert.equal(results.total,2);
 const id=results.articles[0].id;
 // Public main at a5f4d4b uses this precise embed, including the evidence wildcard.
 const [article]=await read('news_articles?select=id,title_gu,description_gu,overview_gu,why_gu,human_impact_gu,outlook_gu,main_topics,selection_outcome,importance_score,source_published_at,published_at,original_url,original_title,evidence_state,verification_status,intelligence,news_claim_evidence!news_claim_evidence_article_id_fkey(*),news_sources(name)&id=eq.'+id+'&status=eq.published');
 assert.equal(article.news_sources.name,'Fixture Lab');
 assert.equal(article.news_claim_evidence.length,2);
 assert.equal(article.id,id);
 assert.equal((await read('news_topics?select=*&order=position')).length,6);
 assert.ok((await read('news_topic_versions?select=*&topic_slug=eq.ai-technology&order=version.desc&limit=20')).length>=2);
 await read('news_subtopics?select=*&id=eq.1');
 await read('news_update_status?select=*&id=eq.1');
 await read('rpc/samaj_article_history',{p_article:id});
 console.log('PASS previous public main projections, evidence embed and RPCs');
}

export async function workload(){
 assert.equal(process.env.GITHUB_ACTIONS,'true');
 assert.equal(process.env.RUNNER_ENVIRONMENT,'github-hosted');
 const sql=input=>execFileSync('docker',['--host','unix:///var/run/docker.sock','exec','-i','supabase_db_samaj-local',
  'psql','-X','-qAt','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input,encoding:'utf8'});
 sql("set samaj.test_environment='disposable-browser';\n"+readFileSync('tests/workload.sql','utf8'));
 // Race the same canonical URL in two PostgreSQL sessions with the
 // ingestion service's insert-on-conflict semantics. Never publish it.
 const oneIngest=()=>new Promise((resolve,reject)=>{
  const child=spawn('docker',['--host','unix:///var/run/docker.sock','exec','-i','supabase_db_samaj-local',
   'psql','-X','-qAt','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{stdio:['pipe','ignore','ignore']});
  child.on('error',reject);
  child.on('close',code=>code===0?resolve():reject(Error('Concurrent synthetic insert failed')));
  child.stdin.end(`begin;
   insert into public.news_articles(source_id,original_url,original_title,category,title_gu,status)
   select id,'https://fixture.invalid/race','Fixture Lab race','AI & Tech','સ્થાનિક તાલીમ પરીક્ષણ','draft'
   from public.news_sources where name='Fixture Lab' on conflict(original_url) do nothing;
   select pg_sleep(0.3);
   commit;`);
 });
 await Promise.all([oneIngest(),oneIngest()]);
 const race="select count(*) from public.news_articles where original_url='https://fixture.invalid/race'";
 assert.equal(sql(race).trim(),'1');
 assert.equal(sql('set role anon; '+race).trim(),'0');
 console.log('PASS concurrent URL ingestion retained one private draft');
 const [plan]=JSON.parse(sql("set role anon; explain(analyze,buffers,format json) select public.samaj_search('તાલીમ','education-skills',null,0,20);"));
 console.log('MEASURE PostgreSQL search execution_ms='+plan['Execution Time']+' hits='+plan.Plan['Shared Hit Blocks']+' reads='+plan.Plan['Shared Read Blocks']);
 const samples=[];
 const batch=async i=>{
  const start=performance.now(),missing=i%4===3;
  const result=await read('rpc/samaj_search',{...query,p_query:['','તાલીમ','training','absent-fixture-term'][i%4],
    p_topic:'education-skills',p_offset:(i%15)*20});
  samples.push(performance.now()-start);
  assert.equal(result.total,missing?0:600);
  assert.equal(result.articles.length,missing?0:20);
  assert.ok(result.articles.every(a=>a.original_url.startsWith('https://fixture.invalid/load/')&&!Object.hasOwn(a,'review_notes')));
 };
 const start=performance.now();
 for(let n=0;n<8;n++)await Promise.all(Array.from({length:6},(_,i)=>batch(n*6+i)));
 samples.sort((a,b)=>a-b);
 const p=q=>samples[Math.ceil(samples.length*q)-1].toFixed(1);
 console.log('MEASURE 600 fixtures 48 queries concurrency=6 p50_ms='+p(.5)+' p95_ms='+p(.95)+' max_ms='+p(1)+' total_ms='+Math.round(performance.now()-start));
}
