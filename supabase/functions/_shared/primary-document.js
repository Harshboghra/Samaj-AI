import {canonicalUrl} from './intelligence.js';
import {decodeHtmlEntities} from './pipeline.js';
// Fetch only configured official hosts. Bound redirects, time, size and retained excerpt.
export function primaryExcerpt(html){
 const clean=html.replace(/<(script|style|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi,'');
 const area=clean.match(/<(?:article|main)\b[^>]*>([\s\S]*?)<\/(?:article|main)>/i)?.[1]||clean;
 // Several official newsrooms (including Apple) use article-copy divs, not p tags.
 const text=[...area.matchAll(/<(p\b[^>]*|div\b[^>]*class=["'][^"']*\bpagebody-copy\b[^"']*["'][^>]*)>([\s\S]*?)<\/(?:p|div)>/gi)].map(m=>decodeHtmlEntities(m[2].replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim()).filter(p=>p.length>=60&&(p.match(/\|/g)||[]).length<3&&!/cookie|javascript|privacy policy|forward-looking statements|periodically provides information for investors|official websites use|secure .*websites use https|share sensitive information|for media inquiries/i.test(p)).join(' ');
 const bounded=text.slice(0,1200);const end=bounded.search(/[.!?][^.!?]*$/);
 return text.length>1200&&end>=300?bounded.slice(0,end+1):bounded;
}
// Validate each hop before issuing the next request. Only operator-approved origins are eligible.
async function fetchFromCatalog(url,origins,init,label,fetcher){
 let next=new URL(url);
 for(let hop=0;hop<3;hop++){
  if(next.protocol!=='https:'||next.username||next.password||!origins.has(next.origin))throw Error(label+'_host_not_allowed');
  const res=await fetcher(next.href,{...init,redirect:'manual'});
  if(![301,302,303,307,308].includes(res.status))return res;
  const location=res.headers.get('location');
  await res.body?.cancel();
  if(!location)throw Error(label+'_redirect_missing');
  next=new URL(location,next);
 }
 throw Error(label+'_redirect_limit');
}

export function fetchCatalogFeed(url,hosts,fetcher=fetch){
 const feed=new URL(url);
 const origins=new Set((hosts||[]).map(host=>'https://'+host));
 origins.add(feed.origin);
 return fetchFromCatalog(feed,origins,{signal:AbortSignal.timeout(9000),headers:{
  'user-agent':'SamajAI-NewsReader/1.0',accept:'application/rss+xml, application/atom+xml, application/xml, text/xml',
  'accept-encoding':'identity'
 }},'feed',fetcher);
}

export async function fetchPrimaryExcerpt(url,hosts,fetcher=fetch){
 const origins=new Set(hosts.map(host=>'https://'+host));
 const res=await fetchFromCatalog(url,origins,{signal:AbortSignal.timeout(8000),
  headers:{accept:'text/html','user-agent':'SamajAI-NewsReader/1.1'}},'official',fetcher);
 if(!res.ok||!res.headers.get('content-type')?.includes('text/html'))throw Error('official_document_unavailable');
 const reader=res.body?.getReader();if(!reader)throw Error('official_empty_body');const chunks=[];let size=0;
 while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>1000000){await reader.cancel();throw Error('official_document_too_large');}chunks.push(value);}
 const bytes=new Uint8Array(size);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.length;}
 const charset=res.headers.get('content-type')?.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1]||new TextDecoder().decode(bytes.slice(0,1024)).match(/charset\s*=\s*["']?([\w-]+)/i)?.[1]||'utf-8';
 const excerpt=primaryExcerpt(new TextDecoder(charset).decode(bytes));if(excerpt.length<45)throw Error('official_insufficient_text');return excerpt;
}

// A shared headline can describe distinct documents. Only update an existing
// row if the catalog source and canonical URL both match.
export function retainedDocument(rows,sourceId,url,fingerprint){
 for(const row of rows){
  if(row.source_id!==sourceId)continue;
  try{
   if(canonicalUrl(row.original_url)===url)return {kind:'same',row};
  }catch{continue}
 }
 if(rows.some(row=>row.original_url===url||
    (row.source_id===sourceId&&row.content_fingerprint===fingerprint)))return {kind:'duplicate'};
 return {kind:'new'};
}
