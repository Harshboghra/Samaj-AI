// Display the stored publication evidence, not a new fact-check or truth score.
const kinds=new Set(['attributed_report','confirmed_fact']);
const safe=(value)=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};
const valid=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
export function reviewClaims(article,now=Date.now()){
 if(!article||!Number.isFinite(now)||!['primary_document','corroborated'].includes(article.evidence_state))return [];
 const claims=article.intelligence?.claims, evidence=article.news_claim_evidence;
 if(!Array.isArray(claims)||claims.length<1||claims.length>5||!Array.isArray(evidence))return [];
 return claims.map((claim,index)=>{
  if(!claim||!valid(claim.text,400)||!kinds.has(claim.kind))return {index,state:'unavailable',text:null,sources:[]};
  const sources=[],seen=new Set();
  for(const e of evidence){
   if(!e||e.claim_index!==index||e.claim_text!==claim.text||e.claim_kind!==claim.kind||
    !['primary','independent'].includes(e.source_type)||!valid(e.quote,240)||!valid(e.publisher,200)||
    !valid(e.origin_group,200)||typeof e.checked_at!=='string'||!Number.isFinite(Date.parse(e.checked_at))||Date.parse(e.checked_at)>now)continue;
   const url=safe(e.evidence_url);if(!url)continue;
   const key=JSON.stringify([url,e.origin_group,e.source_type]);if(seen.has(key))continue;seen.add(key);
   sources.push({url,publisher:e.publisher,quote:e.quote,origin:e.origin_group,type:e.source_type,checkedAt:e.checked_at});
  }
  const independent=new Set(sources.filter(s=>s.type==='independent').map(s=>s.origin));
  // A single publisher's own announcement never becomes an independently confirmed fact.
  const state=claim.kind==='confirmed_fact'&&independent.size>=2?'corroborated':
    claim.kind==='attributed_report'&&sources.length?'attributed':'unavailable';
  return {index,state,text:state==='unavailable'?null:claim.text,sources:state==='unavailable'?[]:sources};
 });
}
