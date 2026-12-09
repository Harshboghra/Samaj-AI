import {reviewClaims} from './claimReview.mjs';
// These are evidence-linked mentions for exploration, not verified vacancies,
// investment recommendations, or predictions of demand or income.
const categories=[
 {id:'learning',patterns:[/\b(?:training|apprenticeship|apprenticeships|reskilling|upskilling|scholarship|scholarships|certification|vocational education|workforce skills)\b/i]},
 {id:'technology',patterns:[/\b(?:research and development|research grant|research grants|open source|developer tools|developer platform|technology transfer|pilot program|pilot programme)\b/i]},
 {id:'employment',patterns:[/\b(?:hiring|recruitment|job openings|job vacancies|workforce expansion|internship|internships|layoffs|redundancies)\b/i]},
 {id:'business',patterns:[/\b(?:public procurement|procurement tender|supplier program|supplier programme|small business grant|small business grants|business incubator|business accelerator)\b/i]}
];
const topics=new Set(['ai-technology','companies-jobs','education-skills']);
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
  const claims=reviewClaims(a,now);
  for(const category of categories){
   const key=a.id+':'+category.id;if(seen.has(key))continue;
   let match=null;
   for(let i=0;i<claims.length&&!match;i++){
    const claim=claims[i];
    if(!claim.text||claim.state==='unavailable')continue;
    for(const e of claim.sources){
     if(!category.patterns.some(p=>{
      const first=claim.text.match(p)?.[0]?.toLowerCase();
      return first&&Array.from(e.quote.matchAll(new RegExp(p.source,'gi'))).some(m=>m[0].toLowerCase()===first);
     }))continue;
     match={articleId:a.id,category:category.id,title:a.title_gu,summary:a.description_gu,sourceDate:a.source_published_at,
       claim:claim.text,claimKind:a.intelligence.claims[claim.index].kind,publisher:e.publisher,sourceUrl:e.url};break;
    }
   }
   if(match){seen.add(key);result.push(match)}
  }
 }
 return result.sort((a,b)=>Date.parse(b.sourceDate)-Date.parse(a.sourceDate)||b.articleId-a.articleId||a.category.localeCompare(b.category)).slice(0,30);
}
