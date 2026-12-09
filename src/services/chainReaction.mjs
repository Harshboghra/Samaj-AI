import {reviewClaims} from './claimReview.mjs';
// Present stored relationships, never infer additional edges or causal effects.
const kinds=new Set(['analysis','hypothesis','attributed_report']);
function clean(value,max){
 return typeof value==='string'&&value.trim().length>0&&value.trim().length<=max?value.trim():null;
}
export function chainReactions(article){
 if(!article||!['primary_document','corroborated'].includes(article.evidence_state))return [];
 const x=article.intelligence,evidence=article.news_claim_evidence;
 if(!x||!Array.isArray(x.entities)||!Array.isArray(x.claims)||!Array.isArray(x.relationships)||
   !Array.isArray(evidence)||x.claims.length<1||x.claims.length>5||x.relationships.length>4)return [];
 const reviewed=reviewClaims(article);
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
   const claim=reviewed[i];
   if(!claim?.text||claim.state==='unavailable')break;
   const links=Array.from(new Map(claim.sources.map(s=>[s.url,{url:s.url,publisher:s.publisher}])).values());
   claims.push({index:i,text:claim.text,kind:x.claims[i].kind,links});
  }
  if(claims.length!==indices.length)continue;
  const key=JSON.stringify([r.from,r.to,r.kind,r.explanation]);
  if(seen.has(key))continue;
  seen.add(key);
  output.push({from:r.from,to:r.to,kind:r.kind,explanation:r.explanation,claims});
 }
 return output;
}
