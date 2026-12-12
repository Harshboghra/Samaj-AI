// Retrieval-only answers. No model, external browsing, or new factual assertions.
import {reviewClaims} from './claimReview.mjs';
const stop=new Set(['what','is','are','was','were','the','a','an','of','in','on','to','for','about','and','how','why','did','does','do','has','have','latest','news','today','tell','me','please','happened','happen','impact','update','updates','explain','will','can','be','this','that','શું','છે','હતું','હતી','હતા','થયું','થઈ','થયો','થાય','થશે','કેવી','કેવું','કેમ','કઈ','કયા','કયો','કેટલું','કેટલા','વિશે','માહિતી','સમાચાર','આજે','અસર','પર','માં','અને','મને','જણાવો','સમજાવો','નવું','તાજા','બદલાયું','કારણ','માટે','કર્યું','કરી','કરે']);
const normalized=value=>typeof value==='string'?value.normalize('NFKC').toLowerCase():'';
const tokens=value=>normalized(value).match(/[\p{L}\p{M}\p{N}]+/gu)||[];
const valid=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const safe=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};
export function questionTerms(question){
 if(typeof question!=='string'||question.length>120)return [];
 const clean=question.trim();
 if(!clean||/[\p{Cc}\p{Cf}]/u.test(clean))return [];
 const terms=[...new Set(tokens(clean).filter(t=>Array.from(t).length>=2&&!stop.has(t)))];
 return terms.length>3?[]:terms;
}
function matchingArticle(article,terms,now){
 if(!article||!Number.isSafeInteger(article.id)||article.id<1||
    !valid(article.title_gu,2000)||!valid(article.description_gu,10000)||
    !['primary_document','corroborated'].includes(article.evidence_state))return null;
 const sourceAt=Date.parse(article.source_published_at),publishedAt=Date.parse(article.published_at);
 if(!Number.isFinite(sourceAt)||!Number.isFinite(publishedAt)||sourceAt>now||publishedAt>now)return null;
 const originalUrl=safe(article.original_url);if(!originalUrl)return null;
 const claims=reviewClaims(article,now).filter(c=>c.state!=='unavailable'&&c.text);
 if(!claims.length)return null;
 const haystack=tokens([article.title_gu,article.description_gu,article.original_title,
   ...claims.map(c=>c.text),...claims.flatMap(c=>c.sources.map(s=>s.quote))].filter(x=>typeof x==='string').join(' '));
 // Exact token matching prevents substring collisions such as AI in train.
 if(!terms.every(t=>haystack.includes(t)))return null;
 return {articleId:article.id,title:article.title_gu,summary:article.description_gu,
  sourceDate:article.source_published_at,publicationDate:article.published_at,originalUrl,
  claims:claims.slice(0,5)};
}
export async function findNewsAnswers(question,{search,article,signal,now=Date.now()}){
 const terms=questionTerms(question);
 if(!terms.length||!Number.isFinite(now))return {state:'invalid',answers:[]};
 const checkAbort=()=>{if(signal?.aborted)throw Object.assign(new Error('Cancelled'),{name:'AbortError'})};
 checkAbort();
 // Send only up to three search terms, not the original question.
 const responses=await Promise.all(terms.map(term=>search(term,signal)));
 checkAbort();
 if(responses.some(r=>!r||!Array.isArray(r.articles)||r.articles.length>20))throw new Error('Invalid search result');
 const hits=new Map();
 for(const response of responses){
  const ids=new Set(response.articles.map(a=>a?.id).filter(id=>Number.isSafeInteger(id)&&id>0));
  for(const id of ids)hits.set(id,(hits.get(id)||0)+1);
 }
 const candidates=[...hits].filter(([,count])=>count===terms.length).map(([id])=>id).slice(0,6);
 return refreshNewsAnswers(question,candidates,{article,signal,now});
}

// Revalidate only the IDs already shown. Never replay the user's search on a timer.
export async function refreshNewsAnswers(question,ids,{article,signal,now=Date.now()}){
 const terms=questionTerms(question);
 if(!terms.length||!Number.isFinite(now))return {state:'invalid',answers:[]};
 const candidates=[...new Set(ids)].filter(id=>Number.isSafeInteger(id)&&id>0).slice(0,6);
 const checkAbort=()=>{if(signal?.aborted)throw Object.assign(new Error('Cancelled'),{name:'AbortError'})};
 checkAbort();
 const fetched=await Promise.all(candidates.map(id=>article(id,signal)));
 checkAbort();
 const answers=fetched.map((a,i)=>a?.id===candidates[i]?matchingArticle(a,terms,now):null).filter(Boolean)
   .sort((a,b)=>Date.parse(b.sourceDate)-Date.parse(a.sourceDate)||b.articleId-a.articleId).slice(0,3);
 return {state:answers.length?'ready':'empty',answers};
}
