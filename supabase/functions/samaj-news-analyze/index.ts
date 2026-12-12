import {createClient} from "npm:@supabase/supabase-js@2.57.4";
import {validateIntelligence,primaryDocument,canonicalUrl,independentPublisher,hasIndependentOrigins} from "../_shared/intelligence.js";
import {failureDecision,saveFailure,operationalFailure,mapLimit,relevantCandidate,evidenceFingerprint} from "../_shared/pipeline.js";
import {configuredWorkerEndpoint} from "../_shared/worker-endpoint.js";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"cache-control":"no-store"}});
function neuronCharge(usage:any[]){
 if(!usage?.length)return null;
 return Math.ceil(usage.reduce((sum,u)=>{if(Number.isFinite(u.usage?.neurons))return sum+u.usage.neurons;const translation=String(u.model).includes('indictrans');
 const input=u.usage?.prompt_tokens??u.usage?.input_tokens??u.inputBytes;
 const output=u.usage?.completion_tokens??u.usage?.output_tokens??u.outputBytes;
 return sum+input*(translation?0.03105:0.026668)+output*(translation?0.03105:0.204805);},0));
}
import {enabledJob} from "../_shared/execution.js";
const setting=(key:string)=>Deno.env.get(key);
Deno.serve(async req=>{
 if(req.method!=="POST")return json({error:"method_not_allowed"},405);
 if(!enabledJob(setting,"ANALYSIS"))return json({error:"job_disabled"},503);
 const dbUrl=Deno.env.get("SUPABASE_URL"),role=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!dbUrl||!role)return json({error:"server_configuration"},503);
 const db=createClient(dbUrl,role,{auth:{persistSession:false}});
 const token=req.headers.get("x-ingest-token")||"";
 if(!/^[0-9a-f]{64}$/.test(token))return json({error:"unauthorized"},401);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)))).map(x=>x.toString(16).padStart(2,"0")).join("");
 const {data:auth}=await db.from("news_ingest_auth").select("token_hash").eq("id",1).single();
 if(!auth||hash!==auth.token_hash)return json({error:"unauthorized"},401);
 const workerEndpoint=configuredWorkerEndpoint(Deno.env.get("NEWS_ANALYZE_URL"));
 if(!workerEndpoint)return json({error:"analysis_endpoint_not_configured"},503);
 const payload=await req.json().catch(()=>null);
 if(!payload||typeof payload!=="object"||Array.isArray(payload))return json({error:"invalid_body"},400);
 if(payload.article_id!=null&&!["number","string"].includes(typeof payload.article_id))return json({error:"invalid_target"},400);
 const target=payload.article_id==null?null:Number(payload.article_id);
 if(target!==null&&(!Number.isSafeInteger(target)||target<1||!/^\d+$/.test(String(payload.article_id))))return json({error:"invalid_target"},400);
 const lock=crypto.randomUUID();
 const {data:locked,error:lockError}=await db.rpc("samaj_pipeline_lock",{p_name:"analyze",p_token:lock});
 if(lockError)return json({error:"lock_failed"},500);
 if(!locked)return json({status:"already_running"});
 let runId:number|undefined;
 try{
  const {data:run,error}=await db.from("news_pipeline_runs").insert({stage:"analyze"}).select("id").single();
  if(error)throw Error("run_log_failed");runId=run.id;
  const {data:rows,error:claimError}=await db.rpc("samaj_claim_articles",{p_target:target});
  if(claimError)throw Error("claim_failed");
  const {data:existingSubtopics}=await db.from("news_subtopics").select("slug,name_gu,topic_slug").eq("state","active").limit(20);
  const items=await mapLimit(rows||[],2,async(row:any)=>{
   let reserved=false,usage:any[]=[],attempts=row.analysis_attempts,attemptStatus='failed',attemptReason:string|null=null,budgetNext:string|null=null;
   try{
    const {data:source,error}=await db.from("news_sources").select("name,source_kind,origin_group,owned_entities,allowed_hosts,independence_confirmed").eq("id",row.source_id).single();
    if(error||!source)throw Error("source_missing");
    const document={...source,id:row.id,title:row.original_title,excerpt:row.source_excerpt,url:row.original_url,publisher:source.name,published:row.source_published_at};
    const {data:found,error:searchError}=await db.rpc("samaj_evidence_candidates",{p_article:row.id,p_limit:12});
    if(searchError)throw Error("evidence_search_failed");
    const candidates=(found||[]).filter((c:any)=>relevantCandidate(document,c)).slice(0,6);
    const inputHash=await evidenceFingerprint(document,candidates);
    const documents=[document,...candidates];
    const independent=documents.filter(independentPublisher).map(d=>({url:d.url,origin:d.origin_group}));
    const viable=String(row.source_excerpt||'').length>=45&&(
     documents.some(d=>primaryDocument(d,d.url))||hasIndependentOrigins(independent));
    const {error:searchLogError}=await db.from("news_verification_searches").insert({article_id:row.id,candidate_ids:(candidates||[]).map((c:any)=>c.id),outcome:viable?"candidate_evidence_found":"held",reason:viable?"Retrieval is not a verification receipt":"No eligible primary or independently corroborating documents"});
    if(searchLogError)throw Error("verification_log_failed");
    if(!viable)throw Error("no_evidence_candidates");
    if(row.queue_reason==='evidence'&&row.analysis_input_hash===inputHash&&row.analysis_revision==='production-v1.5')throw Error('evidence_unchanged');
    const {data:budget,error:budgetError}=await db.rpc("samaj_reserve_analysis_v2",{p_article:row.id,p_lease:row.analysis_lease,p_hash:inputHash});
    if(budgetError)throw Error("budget_reservation_failed");
    if(!budget?.reserved){budgetNext=budget?.next_at||null;throw Error(budget?.reason||'budget_reservation_failed');}reserved=true;attempts=budget.attempts;
    const result=await fetch(workerEndpoint,{method:"POST",redirect:"error",signal:AbortSignal.timeout(100000),headers:{"content-type":"application/json","x-news-token":token},body:JSON.stringify({articleId:row.id,title:row.original_title,url:row.original_url,excerpt:row.source_excerpt,publisher:source.name,published:row.source_published_at,source,candidates,existingSubtopics,previousFailure:row.analysis_notes?.slice(0,200)})});
    const body=await result.json();usage=Array.isArray(body?.usage)?body.usage:[];
    if(!result.ok){
     const code=operationalFailure(body?.reason||body?.error);
     throw Error(code==="unexpected_failure"?"analysis_http_"+result.status:code);
    }
    if(body.quality?.version!=="gu-evidence-v3"||body.quality?.passed!==true||body.quality?.grounded!==true||body.quality?.gujaratiAccurate!==true||body.quality?.conditionalImpacts!==true||body.quality?.implementation!=="production-v1.5"||body.quality?.groundingScope!=="selected_claims_only"||!body.draft)throw Error("invalid_quality_receipt");
    body.intelligence=validateIntelligence(body.intelligence,document,candidates||[]);
    const anchor=body.intelligence.claims.flatMap((c:any)=>c.evidence).find((e:any)=>e.primary)?.url||document.url;
    const eventHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonicalUrl(anchor))))).map(x=>x.toString(16).padStart(2,'0')).join('');
    body.intelligence.modelEventKey=body.intelligence.eventKey;
    body.intelligence.eventKey='event-'+eventHash.slice(0,32);
    const {data:saved,error:saveError}=await db.rpc("samaj_finish_analysis",{p_article:row.id,p_lease:row.analysis_lease,p_result:body});
    if(saveError)throw Error(saveFailure(saveError));
    attemptStatus=saved.status;
    return {article_id:row.id,status:saved.status};
   }catch(e){
    const reason=operationalFailure(e),decision=failureDecision(reason,attempts);
    attemptReason=reason;
    if(reason==="provider_daily_limit_quota_exhausted"){
     const {error:limitError}=await db.rpc('samaj_note_provider_limit',{p_reason:reason});
     if(limitError)console.error('provider_limit_receipt_failed');
    }
    const evidence=decision.state==='evidence',budget=decision.state==='budget';
    const next=budgetNext||(budget?new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth(),new Date().getUTCDate()+1,0,5)).toISOString():evidence?new Date(Date.now()+6*3600000).toISOString():decision.next);
    const {error}=await db.from("news_articles").update({analysis_lease:null,lease_until:null,next_analysis_at:next,analysis_status:evidence||budget||decision.retry?"pending":"rejected",queue_state:evidence||budget?"held":decision.retry?"retry":"failed",queue_reason:decision.state,evidence_checked_at:new Date().toISOString(),evidence_state:evidence?(/disputed/.test(reason)?"disputed":"insufficient"):"pending",quality_check:null,analysis_notes:reason}).eq("id",row.id).eq("analysis_lease",row.analysis_lease);
    if(error)throw Error("retry_state_failed");
    if(reserved){const {error:logError}=await db.from("news_analysis_runs").insert({article_id:row.id,status:"failed",notes:reason});if(logError)throw Error("analysis_log_failed");}
    return {article_id:row.id,status:evidence||budget?"held":"failed",reason};
   }finally{
    if(reserved){const {error}=await db.from("news_processing_attempts").update({finished_at:new Date().toISOString(),status:attemptStatus,reason:attemptReason,charged_neurons:neuronCharge(usage),usage}).eq("lease",row.analysis_lease);if(error)console.error("attempt_receipt_failed",row.id);}
   }
  });
  const {data:publication,error:publishError}=enabledJob(setting,"PUBLICATION")
    ?await db.rpc("samaj_publish_ready"):{data:{articles_published:0,disabled:true},error:null};
  const processed=items.filter((i:any)=>i.status==='quality_passed').length;
  const status=publishError?'failed':items.some((i:any)=>i.status==='failed')?'partial':items.length?'completed':'idle';
  const {error:runError}=await db.from("news_pipeline_runs").update({completed_at:new Date().toISOString(),status,claimed:items.length,processed,published:publication?.articles_published||0,details:{items,publication:publishError?{error:"publication_failed"}:publication}}).eq("id",runId!);
  if(runError)throw Error("run_completion_failed");
  await db.rpc("samaj_refresh_status");
  return json({status,claimed:items.length,processed,items,publication},publishError?500:status==='partial'?207:200);
 }catch(e){const reason=operationalFailure(e);console.error("pipeline_failed",reason);if(runId)await db.from("news_pipeline_runs").update({status:"failed",completed_at:new Date().toISOString(),details:{reason}}).eq("id",runId);return json({error:"pipeline_failed",reason},500);}
 finally{await db.rpc("samaj_pipeline_lock",{p_name:"analyze",p_token:lock,p_release:true});}
});
