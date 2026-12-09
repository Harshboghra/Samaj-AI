// Present stored relationships, never infer additional edges or causal effects.
const kinds=new Set(['analysis','hypothesis','attributed_report']);
function clean(value,max){
 return typeof value==='string'&&value.trim().length>0&&value.trim().length<=max?value.trim():null;
}
function source(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}
}
export function chainReactions(article){
 if(!article||!['primary_document','corroborated'].includes(article.evidence_state))return [];
 const x=article.intelligence,evidence=article.news_claim_evidence;
 if(!x||!Array.isArray(x.entities)||!Array.isArray(x.claims)||!Array.isArray(x.relationships)||
   !Array.isArray(evidence)||x.claims.length<1||x.claims.length>5||x.relationships.length>4)return [];
 const entities=new Set(x.entities.filter(v=>clean(v,200)));
 const output=[];
 const seen=new Set();
 for(const r of x.relationships){
  if(!r||!entities.has(r.from)||!entities.has(r.to)||r.from===r.to||!kinds.has(r.kind)||
     !clean(r.explanation,650)||!Array.isArray(r.claims))continue;
  const indices=[...new Set(r.claims)];
  if(indices.length<2||indices.some(i=>!Number.isInteger(i)||i<0||i>=x.claims.length))continue;
  const claims=[];
  for(const i of indices){
   const claim=x.claims[i];
   if(!claim||!clean(claim.text,400)||!['attributed_report','confirmed_fact'].includes(claim.kind))break;
   const links=[];
   const urls=new Set();
   for(const e of evidence){
    if(!e||e.claim_index!==i||e.claim_text!==claim.text||e.claim_kind!==claim.kind||
       !clean(e.quote,240)||!clean(e.publisher,200))continue;
    const url=source(e.evidence_url);
    if(!url||urls.has(url))continue;
    urls.add(url);links.push({url,publisher:e.publisher.trim()});
   }
   if(!links.length)break;
   claims.push({index:i,text:claim.text,kind:claim.kind,links});
  }
  if(claims.length!==indices.length)continue;
  const key=JSON.stringify([r.from,r.to,r.kind,r.explanation]);
  if(seen.has(key))continue;
  seen.add(key);
  output.push({from:r.from,to:r.to,kind:r.kind,explanation:r.explanation,claims});
 }
 return output;
}
