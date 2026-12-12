export type Topic={slug:string;name_gu:string;name_en:string;position:number}
export type Article={id:number;title_gu:string;description_gu:string;main_topics:string[];selection_outcome:string;importance_score:number;source_published_at:string;published_at:string;verification_status:string;evidence_state:string;original_url:string;original_title?:string;overview_gu?:string;why_gu?:string;human_impact_gu?:string;outlook_gu?:string;intelligence?:{entities:string[];claims:{text:string;kind:string}[];change:string;relationships:{from:string;to:string;kind:string;explanation:string;claims:number[]}[]};news_claim_evidence?:Evidence[];news_sources?:{name:string}}
export type Evidence={id:number;claim_index:number;claim_text:string;claim_kind:string;evidence_url:string;publisher:string;source_type:string;origin_group:string;checked_at:string;quote:string}
export type Subtopic={id:number;slug:string;topic_slug:string;name_gu:string;summary_gu:string;state:string;updated_at:string}
export type Overview={id:number;topic_slug:string;version:number;summary_gu:string;developments:{article_id:number;summary:string;source_url:string;source_date:string;kind:string;change:string}[];created_at:string;change_reason:string}
export type SearchResult={articles:Article[];total:number;subtopics:Subtopic[]}
export async function api<T>(path:string,signal?:AbortSignal,body?:unknown):Promise<T>{
 const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
 if(!url||!key)throw Error('Public API configuration missing')
 const request=new AbortController()
 const stop=()=>request.abort()
 if(signal?.aborted)stop()
 signal?.addEventListener('abort',stop,{once:true})
 const timeout=setTimeout(stop,12000)
 try{
  const res=await fetch(new URL('/rest/v1/'+path,url),{
   signal:request.signal,redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',
   method:body?'POST':'GET',headers:body?{apikey:key,'Content-Type':'application/json'}:{apikey:key},
   ...(body?{body:JSON.stringify(body)}:{})
  })
  if(!res.ok)throw Error('News API '+res.status)
  return await res.json()
 }finally{
  clearTimeout(timeout)
  signal?.removeEventListener('abort',stop)
 }
}
export const topics=(signal?:AbortSignal)=>api<Topic[]>('news_topics?select=*&order=position',signal)
export const search=(q:string,topic:string|null,subtopic:number|null,page:number,signal?:AbortSignal)=>api<SearchResult>('rpc/samaj_search',signal,{p_query:q,p_topic:topic,p_subtopic:subtopic,p_offset:page*20,p_limit:20})
export async function article(id:number,signal?:AbortSignal){const rows=await api<Article[]>(`news_articles?select=id,title_gu,description_gu,overview_gu,why_gu,human_impact_gu,outlook_gu,main_topics,selection_outcome,importance_score,source_published_at,published_at,original_url,original_title,evidence_state,verification_status,intelligence,news_claim_evidence!news_claim_evidence_article_id_fkey(id,claim_index,claim_text,claim_kind,evidence_url,publisher,source_type,origin_group,checked_at,quote),news_sources(name)&id=eq.${id}&status=eq.published`,signal);return rows[0]?.id===id?rows[0]:null}
export const versions=(slug:string,signal?:AbortSignal)=>api<Overview[]>(`news_topic_versions?select=id,topic_slug,version,summary_gu,developments,created_at,change_reason&topic_slug=eq.${encodeURIComponent(slug)}&order=version.desc&limit=20`,signal)
export async function subtopic(id:number,signal?:AbortSignal){return (await api<Subtopic[]>(`news_subtopics?select=*&id=eq.${id}`,signal))[0]||null}
export const history=(id:number,signal?:AbortSignal)=>api<Article[]>('rpc/samaj_article_history',signal,{p_article:id})

export type UpdateStatus={checked_at:string;last_collection:string|null;last_analysis:string|null;last_publication:string|null;latest_edition:string|null;collection_state:string;analysis_state:string;publication_state:string;message_gu:string}
export async function updateStatus(signal?:AbortSignal){return (await api<UpdateStatus[]>('news_update_status?select=checked_at,last_collection,last_analysis,last_publication,latest_edition,collection_state,analysis_state,publication_state,message_gu&id=eq.1',signal))[0]||null}

export type StoryEntry={article_id:number;title_gu:string;description_gu:string;source_date:string;relation_kind:'anchor'|'follow_up'|'correction'|'context';evidence_state:string;evidence_url:string;publisher:string}
export type DevelopingStory={anchor_article_id:number;title_gu:string;entries:StoryEntry[]}
export const developingStories=(articleId:number,signal?:AbortSignal)=>api<DevelopingStory[]>('rpc/samaj_developing_stories',signal,{p_article:articleId})

// Radar needs only the two most recent visible snapshots for each fixed topic.
export const radarVersions=(slug:string,signal?:AbortSignal)=>api<Overview[]>(`news_topic_versions?select=id,topic_slug,version,summary_gu,developments,created_at,change_reason&topic_slug=eq.${encodeURIComponent(slug)}&order=version.desc&limit=2`,signal)

export type FutureEvent={article_id:number;event_date:string;title_gu:string;main_topics:string[];source_published_at:string;publisher:string;evidence_url:string;claim_text:string}
export const futureWatch=(signal?:AbortSignal)=>api<FutureEvent[]>('rpc/samaj_future_watch',signal,{})

// Bounded public read; the existing article/evidence RLS remains the authority.
export const opportunityArticles=(signal?:AbortSignal)=>api<Article[]>('news_articles?select=id,title_gu,description_gu,main_topics,source_published_at,published_at,evidence_state,intelligence,news_claim_evidence!news_claim_evidence_article_id_fkey(claim_index,claim_text,claim_kind,evidence_url,publisher,source_type,origin_group,checked_at,quote)&status=eq.published&evidence_state=in.(primary_document,corroborated)&main_topics=ov.%7Bai-technology,companies-jobs,education-skills%7D&order=source_published_at.desc.nullslast,id.desc&limit=30',signal)

export function safeSource(value:string):string|undefined {
 try {
  const url=new URL(value)
  if(url.protocol==='https:'&&!url.username&&!url.password)return url.href
 }catch { /* A stored article may have no usable source link. */ }
}
