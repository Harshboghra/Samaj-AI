// These are evidence-linked mentions for exploration, not verified vacancies,
// investment recommendations, or predictions of demand or income.
const categories=[
 {id:'learning',patterns:[/\b(?:training|apprenticeship|apprenticeships|reskilling|upskilling|scholarship|scholarships|certification|vocational education|workforce skills)\b/i]},
 {id:'technology',patterns:[/\b(?:research and development|research grant|research grants|open source|developer tools|developer platform|technology transfer|pilot program|pilot programme)\b/i]},
 {id:'employment',patterns:[/\b(?:hiring|recruitment|job openings|job vacancies|workforce expansion|internship|internships|layoffs|redundancies)\b/i]},
 {id:'business',patterns:[/\b(?:public procurement|procurement tender|supplier program|supplier programme|small business grant|small business grants|business incubator|business accelerator)\b/i]}
];
const topics=new Set(['ai-technology','companies-jobs','education-skills']);
const safe=(value)=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};
const text=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
export function opportunitySignals(articles,now=Date.now()){
 if(!Array.isArray(articles)||articles.length>30||!Number.isFinite(now))return null;
 const result=[],seen=new Set();
 for(const a of articles){
  if(!a||!Number.isSafeInteger(a.id)||a.id<1||!text(a.title_gu,2000)||
     !text(a.description_gu,10000)||!Array.isArray(a.main_topics)||
     !['primary_document','corroborated'].includes(a.evidence_state))continue;
  const sourceAt=Date.parse(a.source_published_at),publishedAt=Date.parse(a.published_at);
  if(!Number.isFinite(sourceAt)||!Number.isFinite(publishedAt)||sourceAt>now||publishedAt>now||
     sourceAt<now-30*86400000||!a.main_topics.some(t=>topics.has(t)))continue;
  const claims=a.intelligence?.claims,evidence=a.news_claim_evidence;
  if(!Array.isArray(claims)||claims.length<1||claims.length>5||!Array.isArray(evidence))continue;
  for(const category of categories){
   const key=a.id+':'+category.id;if(seen.has(key))continue;
   let match=null;
   for(let i=0;i<claims.length&&!match;i++){
    const claim=claims[i];
    if(!claim||!text(claim.text,400)||!['attributed_report','confirmed_fact'].includes(claim.kind))continue;
    for(const e of evidence){
     if(!e||e.claim_index!==i||e.claim_text!==claim.text||e.claim_kind!==claim.kind||
        !['primary','independent'].includes(e.source_type)||!text(e.quote,240)||!text(e.publisher,200))continue;
     const url=safe(e.evidence_url);if(!url)continue;
     if(!category.patterns.some(p=>{
      const first=claim.text.match(p)?.[0]?.toLowerCase();
      return first&&Array.from(e.quote.matchAll(new RegExp(p.source,'gi'))).some(m=>m[0].toLowerCase()===first);
     }))continue;
     match={articleId:a.id,category:category.id,title:a.title_gu,summary:a.description_gu,sourceDate:a.source_published_at,
       claim:claim.text,claimKind:claim.kind,publisher:e.publisher,sourceUrl:url};break;
    }
   }
   if(match){seen.add(key);result.push(match)}
  }
 }
 return result.sort((a,b)=>Date.parse(b.sourceDate)-Date.parse(a.sourceDate)||b.articleId-a.articleId||a.category.localeCompare(b.category)).slice(0,30);
}
