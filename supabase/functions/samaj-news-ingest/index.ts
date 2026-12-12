import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import {mapLimit,sourceDate,feedText,operationalFailure} from "../_shared/pipeline.js";
import {selection,canonicalUrl} from "../_shared/intelligence.js";
import {fetchCatalogFeed,fetchPrimaryExcerpt,retainedDocument} from "../_shared/primary-document.js";
import {parseFeedEntries} from "./parse-feed.ts";
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
const trim=feedText;
const category=(s:string, fallback:string)=>{const t=s.toLowerCase();if(/robot|rover|humanoid|autonomous/.test(t))return "Robotics";if(/interest rate|inflation|stocks|markets|central bank|economy|investment|banking|earnings/.test(t))return "Finance";if(/artificial intelligence|\bai\b|machine learning|software|semiconductor|chip|tech/.test(t))return "AI & Tech";if(/career|job|skills|employment/.test(t))return "Future & Jobs";return fallback;};
import {enabledJob} from "../_shared/execution.js";
const setting=(key:string)=>Deno.env.get(key);
Deno.serve(async req=>{
 if(req.method!=="POST")return json({error:"method_not_allowed"},405);
 if(!enabledJob(setting,"COLLECTION"))return json({error:"job_disabled"},503);
 const dbUrl=Deno.env.get("SUPABASE_URL"),role=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!dbUrl||!role)return json({error:"server_configuration"},503);
 const db=createClient(dbUrl,role,{auth:{persistSession:false}});
 const token=req.headers.get("x-ingest-token")||"";
 if(!/^[0-9a-f]{64}$/.test(token))return json({error:"unauthorized"},401);
 const data=new TextEncoder().encode(token);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data))).map(x=>x.toString(16).padStart(2,"0")).join("");
 const {data:auth,error:authError}=await db.from("news_ingest_auth").select("token_hash").eq("id",1).single();
 if(authError||!auth||digest!==auth.token_hash)return json({error:"unauthorized"},401);
 const lock=crypto.randomUUID();
 const {data:locked,error:lockError}=await db.rpc("samaj_pipeline_lock",{p_name:"ingest",p_token:lock});
 if(lockError)return json({error:"lock_failed"},500);
 if(!locked)return json({status:"already_running"});
 const {data:run,error:runError}=await db.from("news_ingest_runs").insert({status:"running"}).select("id").single();
 if(runError||!run){await db.rpc("samaj_pipeline_lock",{p_name:"ingest",p_token:lock,p_release:true});return json({error:"run_log_failed"},500);}
 const started=Date.now();let checked=0,succeeded=0,seen=0,inserted=0,documents=0;const errors:string[]=[];
 try {
  const {data:sources,error:sourceError}=await db.from("news_sources").select("id,name,feed_url,default_category,filter_keywords,allowed_hosts,source_kind,last_success_at,last_checked_at,poll_minutes,source_timezone").eq("active",true).not("feed_url","is",null).order("last_checked_at",{ascending:true,nullsFirst:true}).limit(16);
  if(sourceError)throw new Error("source_query_failed");
  await mapLimit((sources||[]).filter(s=>!s.last_checked_at||Date.parse(s.last_checked_at)<Date.now()-(s.poll_minutes||30)*60000),3,async(source:any)=>{
   checked++;
   try{
    const response=await fetchCatalogFeed(source.feed_url,source.allowed_hosts);
    if(!response.ok)throw new Error("feed_http_"+response.status);
    const reader=response.body?.getReader();if(!reader)throw Error("empty_feed");
    const chunks:Uint8Array[]=[];let size=0;
    while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>1000000){await reader.cancel();throw Error("feed_too_large");}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
    const entries=parseFeedEntries(bytes);
    if(!entries.length)throw Error("feed_has_no_items");
    let latestDate:number|null=null;
    for(const item of entries.slice(0,30)){
      if(Date.now()-started>105000){throw Error("run_time_budget");}
      const title=trim(item?.title?.["#text"]??item?.title,300);
      const links=Array.isArray(item?.link)?item.link:[item?.link];
      const chosen=links.find((l:any)=>typeof l==="string"||!l?.["@rel"]||l["@rel"]==="alternate");
      const rawLink=chosen?.["@href"]??chosen?.["#text"]??chosen;
      const link=typeof rawLink==="string"?rawLink:"";
      let normalized:string;
      try{normalized=canonicalUrl(link);}catch{continue}
      if(title.length<12)continue;
      const words=(title+" "+trim(item?.description??item?.summary,400)).toLowerCase();
      if(source.filter_keywords?.length && !source.filter_keywords.some((kw:string)=>words.includes(kw.toLowerCase())))continue;
      seen++;
      const date=sourceDate(item?.pubDate??item?.published??item?.date??item?.updated,source.source_timezone);
      const updated=sourceDate(item?.updated??item?.pubDate??item?.published??item?.date,source.source_timezone);
      if(date===null||date>Date.now()||(updated!==null&&updated>Date.now()))continue;
      latestDate=Math.max(latestDate||0,date);
      const historical=Math.max(date,updated||date)<Date.now()-36*3600000;
      if(historical&&source.last_success_at)continue;
      const published=new Date(date).toISOString();
      let excerpt=trim(item?.description??item?.summary,900);
      const feedHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(title+' '+excerpt)))).map(x=>x.toString(16).padStart(2,'0')).join('');
      const fields='id,source_id,original_url,original_title,source_excerpt,feed_fingerprint,document_checked_at,content_fingerprint,lease_until';
      const {data:retained,error:retainedError}=await db.from('news_articles').select(fields).eq('original_url',normalized).maybeSingle();
      if(retainedError)throw Error('enrichment_lookup_failed');
      if(retained&&retained.source_id!==source.id)continue;
      if(retained?.feed_fingerprint===feedHash&&retained.document_checked_at)excerpt=retained.source_excerpt;
      let documentCheckedAt=retained?.feed_fingerprint===feedHash?retained?.document_checked_at:null;
      if(!documentCheckedAt&&excerpt.length<250&&source.source_kind==='primary'&&!historical&&documents<6){documents++;try{const enriched=await fetchPrimaryExcerpt(normalized,source.allowed_hosts);if(enriched.length>excerpt.length)excerpt=enriched;documentCheckedAt=new Date().toISOString();}catch(e){console.warn('primary_document_held',source.id);}}
      const picked=selection(title,excerpt,{publishedAt:published,sourceKind:source.source_kind});
      const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(title.toLowerCase()+" "+excerpt));
      const fingerprint=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
      // Reuse the enrichment lookup. Never treat a matching title alone as a correction.
      let matches=retained?[retained]:[];
      if(!retained){
       const {data,error}=await db.from("news_articles").select(fields).eq("source_id",source.id)
         .eq("original_title",title).order("id",{ascending:false}).limit(10);
       if(error)throw Error("duplicate_lookup_failed");
       matches=data||[];
      }
      const match=retainedDocument(matches,source.id,normalized,fingerprint);
      if(match.kind==='duplicate')continue;
      if(match.kind==='same'){
       const old=match.row;
       if(old.original_title===title&&old.source_excerpt===excerpt){
        if(old.feed_fingerprint!==feedHash||old.document_checked_at!==documentCheckedAt){
         const {error}=await db.from('news_articles').update({feed_fingerprint:feedHash,document_checked_at:documentCheckedAt})
           .eq('id',old.id).eq('source_id',source.id);
         if(error)throw Error('feed_metadata_save_failed');
        }
        continue;
       }
       if(old.lease_until&&Date.parse(old.lease_until)>Date.now())continue;
       // A publisher correction withdraws the old public summary until it passes again.
       const {error:correctionError}=await db.from("news_articles").update({feed_fingerprint:feedHash,document_checked_at:documentCheckedAt,status:"draft",original_title:title,source_excerpt:excerpt,source_updated_at:new Date(updated||date).toISOString(),queue_state:historical||picked.outcome==="reject"?"archived":"queued",queue_reason:historical?"historical_context":null,content_fingerprint:fingerprint,analysis_status:historical||picked.outcome==="reject"?"rejected":"pending",analysis_attempts:0,analysis_lease:null,lease_until:null,quality_check:null,evidence_state:"pending",next_analysis_at:new Date().toISOString(),main_topics:picked.topics,selection_outcome:picked.outcome,importance_score:picked.score,analysis_notes:"Publisher source changed; revalidation required"})
         .eq("id",old.id).eq("source_id",source.id).or("lease_until.is.null,lease_until.lt."+new Date().toISOString());
       if(correctionError)throw Error("correction_save_failed");continue;
      }
      if(picked.outcome==="reject")continue;
      const row={queue_state:historical||picked.outcome==="reject"?"archived":"queued",queue_reason:historical?"historical_context":null,analysis_status:historical?"rejected":"pending",main_topics:picked.topics,selection_outcome:picked.outcome,importance_score:picked.score,score_breakdown:picked.scores,evidence_state:"pending",content_fingerprint:fingerprint,source_id:source.id,original_url:normalized,original_title:title,category:category(words,source.default_category),title_gu:title,description_gu:"",source_excerpt:excerpt,source_published_at:published,source_updated_at:updated!==null?new Date(updated).toISOString():published,status:"draft",verification_status:"unverified"};
      const {data:saved,error}=await db.from("news_articles").upsert({...row,feed_fingerprint:feedHash,document_checked_at:documentCheckedAt},{onConflict:"original_url",ignoreDuplicates:true}).select("id");
      if(error)throw Error("article_save_failed");
      inserted+=saved?.length||0;
    }
    const {error:sourceSaveError}=await db.from("news_sources").update({last_checked_at:new Date().toISOString(),last_success_at:new Date().toISOString(),last_error:null,last_item_at:latestDate?new Date(latestDate).toISOString():null,last_item_count:entries.length}).eq("id",source.id);
    if(sourceSaveError)throw Error('source_health_save_failed');succeeded++;
   }catch(e){const reason=operationalFailure(e);errors.push("source_"+source.id+": "+reason);await db.from("news_sources").update({last_checked_at:new Date().toISOString(),last_error:reason}).eq("id",source.id)}
  });
 }catch(e){errors.push(operationalFailure(e))}
 const status=errors.length?(succeeded>0?"partial":"failed"):checked?'success':'idle';
 const {error:completionError}=await db.from("news_ingest_runs").update({completed_at:new Date().toISOString(),status,sources_checked:checked,items_seen:seen,items_inserted:inserted,errors}).eq("id",run.id);
 await db.rpc("samaj_pipeline_lock",{p_name:"ingest",p_token:lock,p_release:true});
 if(completionError)return json({error:"run_completion_failed"},500);
 await db.rpc("samaj_refresh_status");
 return json({status,checked,seen,inserted,errors},errors.length?207:200);
});

