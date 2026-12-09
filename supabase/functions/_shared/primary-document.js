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
export async function fetchPrimaryExcerpt(url,hosts,fetcher=fetch){
 let next=new URL(url);const signal=AbortSignal.timeout(8000);
 for(let n=0;n<3;n++){
  if(next.protocol!=='https:'||next.username||next.password||!hosts.includes(next.hostname))throw Error('official_host_not_allowed');
  const res=await fetcher(next.toString(),{signal,redirect:'manual',headers:{accept:'text/html','user-agent':'SamajAI-NewsReader/1.1'}});
  if(res.status>=300&&res.status<400){const location=res.headers.get('location');if(!location)throw Error('official_redirect_missing');next=new URL(location,next);continue;}
  if(!res.ok||!res.headers.get('content-type')?.includes('text/html'))throw Error('official_document_unavailable');
  const reader=res.body?.getReader();if(!reader)throw Error('official_empty_body');const chunks=[];let size=0;
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>1000000){await reader.cancel();throw Error('official_document_too_large');}chunks.push(value);}
  const bytes=new Uint8Array(size);let pos=0;for(const c of chunks){bytes.set(c,pos);pos+=c.length;}
  const charset=res.headers.get('content-type')?.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1]||new TextDecoder().decode(bytes.slice(0,1024)).match(/charset\s*=\s*["']?([\w-]+)/i)?.[1]||'utf-8';
  const excerpt=primaryExcerpt(new TextDecoder(charset).decode(bytes));if(excerpt.length<45)throw Error('official_insufficient_text');return excerpt;
 }
 throw Error('official_redirect_limit');
}
