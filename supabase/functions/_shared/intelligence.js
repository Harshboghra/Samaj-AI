import {assertQuantities} from './pipeline.js';
// Shared deterministic gates. Source text and model output are untrusted inputs.
export const TOPICS = ['commodities','ai-technology','companies-jobs','education-skills','economy-finance','countries-trade'];
const rules = [
 /\b(gold|silver|commodity|commodities|oil|crude|natural gas|gas prices?|gas exports?|lng|copper|mining|wheat|metals|reserves)\b/i,
 /\b(ai|artificial intelligence|technology|tech|semiconductor|chips?|gpu|robot|robotics|software|data cent(?:er|re)|cyber|cybersecurity|data breach|gemini|deepmind|openai|cyber-attack|hacks?)\b/i,
 /\b(company|companies|jobs?|layoffs?|hiring|workforce|employees?|earnings|restructuring|investment|investments|microsoft|nvidia|google|amazon|meta|apple)\b/i,
 /\b(education|schools?|universit(?:y|ies)|curriculum|qualifications?|skills?|students?|learning|training)\b/i,
 /\b(economy|economic|inflation|interest rates?|dollar|rupee|currenc(?:y|ies)|central bank|federal reserve|debt|banking|finance|financial|monetary|gdp|stocks?|markets?|nasdaq|crypto(?:currency)?|bitcoin)\b/i,
 /\b(trade|tariffs?|sanctions?|exports?|imports?|safeguard investigation|treaty|agreement|government policy|war|conflict|parliament|legislation|ceasefire)\b/i
];
export function classify(text) { return TOPICS.filter((_,i)=>rules[i].test(text)); }
export function selection(title,excerpt='',context={}) {
 const text=title+' '+excerpt, topics=classify(text);
 const routine=/sets? (?:a )?conference call|announces? (?:the )?(?:date|schedule) (?:for|of)|^how to use|^\d+ tips/i.test(title);
 const excluded=routine||/\b(celebrity|actress|actor|gossip|football|cricket|match score|wolf attack|theft|burglary)\b/i.test(title);
 const change=/\b(raises?|cuts?|ban|bans|tariff|sanctions?|layoffs?|reform|announces?|launches?|approves?|agreement|investment|billion|million|\$\d+(?:\.\d+)?(?:bn|tn)|plunges?|crash|hack|sharp falls|inflation|interest rate|policy|exports?|shortage|record)\b/i.test(text);
 // Ranking hints are not a verification receipt. Evidence gates run separately.
 const age=Number.isFinite(Date.parse(context.publishedAt))?Math.max(0,(Number(context.now||Date.now())-Date.parse(context.publishedAt))/3600000):null;
 const scores={
  global_importance:/\b(global|world|international|central bank|federal reserve|trade|tariff)\b/i.test(text)?15:5,
  real_world_impact:/\b(billion|millions|national|economy|jobs|layoffs|interest rate|education)\b/i.test(text)?15:5,
  significant_change:change?20:5,
  evidence_quality:excerpt.length>=120?10:excerpt.length>=45?5:0,
  relevance:topics.length?15:0,
  recency:age===null?0:age<=6?10:age<=24?7:age<=36?3:0,
  uniqueness:context.duplicate?0:5,
  source_reliability:context.sourceKind==='primary'?10:context.sourceKind==='publisher'?5:0
 };
 const score=Object.values(scores).reduce((a,b)=>a+b,0);
 return {topics,score,scores,outcome:excluded||!topics.length?'reject':score>=70?'major':'useful'};
}
export function canonicalUrl(value) {
 const u=new URL(value); if(u.protocol!=='https:'||u.username||u.password)throw Error('invalid_source_url');
 u.hash=''; for(const k of [...u.searchParams.keys()])if(/^(utm_|at_|fbclid$|gclid$)/i.test(k))u.searchParams.delete(k);
 return u.toString();
}
// Two labels on one document cannot establish independent corroboration.
export function hasIndependentOrigins(sources) {
 const documents=new Map();
 for(const {url,origin} of sources){
  if(typeof origin!=='string'||!origin.trim())continue;
  let key;
  try{
   const document=new URL(canonicalUrl(url));
   key=document.origin+document.pathname;
  }catch{continue}
  const group=origin.trim().normalize('NFKC').toLowerCase();
  if(!documents.has(key))documents.set(key,group);
  else if(documents.get(key)!==group)documents.set(key,null);
 }
 return new Set([...documents.values()].filter(Boolean)).size>=2;
}
export const normalized = s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function exactQuote(quote,text){return typeof quote==='string'&&quote.trim().length>=20&&quote.length<=240&&String(text).toLowerCase().includes(quote.toLowerCase());}
export function primaryDocument(source,url){
 try {
  const u=new URL(canonicalUrl(url));
  return source.source_kind==='primary'&&Array.isArray(source.allowed_hosts)&&source.allowed_hosts.includes(u.host)&&
   typeof source.origin_group==='string'&&!!source.origin_group.trim()&&Array.isArray(source.owned_entities)&&
   source.owned_entities.length>0&&source.owned_entities.every(n=>typeof n==='string'&&!!normalized(n));
 }catch{return false;}
}
// Unicode letters and combining marks belong together. A short name such as
// AI cannot be inferred from the middle of a word such as "training".
function mentions(text,entity){
 const words=s=>String(s??'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)?.join(' ')||'';
 const needle=words(entity);
 return !!needle&&(' '+words(text)+' ').includes(' '+needle+' ');
}
const entityText=d=>d.title+' '+d.excerpt+(primaryDocument(d,d.url)?' '+d.publisher:'');
export function entityOptions(docs){
 const names=[];
 for(const d of docs){
  const text=entityText(d);
  for(const n of d.owned_entities||[])if(mentions(text,n))names.push(n);
  names.push(...(text.match(/\b(?:[A-Z][\p{L}\p{N}’'-]+(?:\s+(?:of|the|and))?\s+){0,3}[A-Z][\p{L}\p{N}’'-]+\b/gu)||[]));
 }
 return [...new Set(names.map(n=>n.trim()).filter(n=>n.length>=2&&n.length<=90))].slice(0,80);
}
export function attributePrimaryClaims(x,docs){
 return {...x,claims:x.claims?.map(c=>{
  const primary=c.evidence?.map(e=>docs.find(d=>d.id===e.articleId)).filter(d=>d&&primaryDocument(d,d.url))||[];
  if(c.kind!=='attributed_report'||!primary.length)return c;
  const owners=[...new Set(primary.map(d=>d.owned_entities[0]))];
  // Preserve the claim verbatim and make its provenance explicit. The independent
  // grounding audit still must establish the whole claim from these exact quotes.
  return {...c,text:`According to ${owners.join(' and ')}, ${c.text}`};
 })};
}
export function independentPublisher(doc){
 return doc?.source_kind==='publisher'&&doc.independence_confirmed===true&&
  typeof doc.origin_group==='string'&&!!doc.origin_group.trim()&&
  !/\b(reuters|associated press|agence france|AFP|syndicated|press release)\b/i.test(doc.excerpt||'');
}

export function validateIntelligence(x,source,candidates=[]) {
 if(!x||!Array.isArray(x.topics)||!x.topics.length||x.topics.some(t=>!TOPICS.includes(t)))throw Error('invalid_topics');
 if(selection(source.title,source.excerpt).outcome==='reject')throw Error('irrelevant_story');
 if(!['major','useful'].includes(x.selection))throw Error('irrelevant_story');
 if(x.conflict!==false)throw Error('disputed_evidence');
 if(!Array.isArray(x.claims)||!x.claims.length||x.claims.length>5)throw Error('missing_claims');
 const docs=[source,...candidates];
 const claims=x.claims.map(c=>{
  if(!['attributed_report','confirmed_fact'].includes(c.kind)||typeof c.text!=='string'||c.text.length<20||c.text.length>400||!Array.isArray(c.evidence)||!c.evidence.length)throw Error('invalid_claim');
  const cited=new Set();
  const evidence=c.evidence.map(e=>{
   const doc=docs.find(d=>d.id===e.articleId);
   if(!doc||cited.has(doc.id)||!exactQuote(e.quote,doc.title+' '+doc.excerpt))throw Error('unsupported_claim_quote');
   cited.add(doc.id);
   canonicalUrl(doc.url);
   // No unapproved discovery document can become a cited source simply by
   // accompanying a valid official quote.
   if(!primaryDocument(doc,doc.url)&&!independentPublisher(doc))throw Error('insufficient_independent_evidence');
   return {articleId:doc.id,quote:e.quote,url:doc.url,publisher:doc.publisher,origin:doc.origin_group,primary:primaryDocument(doc,doc.url)};
  });
  // An official source establishes its own announcement, not objective truth of marketing claims.
  const official=evidence.some(e=>e.primary&&docs.find(d=>d.id===e.articleId)?.owned_entities?.some(n=>mentions(c.text,n)));
  assertQuantities(c.text,evidence.map(e=>e.quote).join(' '),'claim');
  // Corroboration requires explicitly established independent provenance, not different domains.
  const independent=evidence.filter(e=>!e.primary);
  const corroborated=hasIndependentOrigins(independent);
  if(!official&&!corroborated)throw Error('insufficient_independent_evidence');
  if(c.kind==='confirmed_fact'&&!corroborated)throw Error('primary_claim_must_be_attributed');
  return {text:c.text,kind:c.kind,evidence,state:official?'primary_document':'corroborated'};
 });
 if(new Set(claims.map(c=>c.text.trim().normalize('NFKC').toLowerCase())).size!==claims.length)throw Error('invalid_duplicate_claim');
 if(!x.entities||!Array.isArray(x.entities)||x.entities.some(e=>typeof e!=='string'||e.length<2||e.length>90||!docs.some(d=>mentions(entityText(d),e))))throw Error('unsupported_entity');
 if(typeof x.eventKey!=='string'||!/^[a-z0-9-]{8,140}$/.test(x.eventKey))throw Error('invalid_event_key');
 if(x.subtopic!==null){
  if(!x.subtopic||typeof x.subtopic.key!=='string'||!/^[a-z0-9-]{3,90}$/.test(x.subtopic.key)||!x.topics.includes(x.subtopic.topic)||typeof x.subtopic.name!=='string'||x.subtopic.name.length<4||x.subtopic.name.length>100)throw Error('invalid_subtopic');
  if(!x.entities.some(e=>mentions(x.subtopic.key,e)))throw Error('ungrounded_subtopic');
 }
 if(!['new_fact','correction','policy_change','major_decision','minor_update'].includes(x.change))throw Error('invalid_change');
 if(!Array.isArray(x.relationships)||x.relationships.length>4)throw Error('invalid_relationships');
 for(const r of x.relationships){
  if(!Array.isArray(r?.claims)||new Set(r.claims).size<2||new Set(r.claims).size!==r.claims.length)throw Error('unsupported_relationship');
  if(!x.entities.includes(r.from)||!x.entities.includes(r.to)||r.from===r.to||!['analysis','hypothesis','attributed_report'].includes(r.kind)||typeof r.explanation!=='string'||r.explanation.length<20||r.explanation.length>650||r.claims.some(i=>!Number.isInteger(i)||i<0||i>=claims.length))throw Error('unsupported_relationship');
  assertQuantities(r.explanation,r.claims.flatMap(i=>claims[i].evidence.map(e=>e.quote)).join(' '),'relationship');
 }
 // Persist only the documented analysis fields, never arbitrary model metadata.
 const subtopic=x.subtopic?{key:x.subtopic.key,name:x.subtopic.name,topic:x.subtopic.topic}:null;
 const relationships=x.relationships.map(({from,to,kind,explanation,claims})=>({from,to,kind,explanation,claims}));
 return {topics:[...new Set(x.topics)],entities:[...new Set(x.entities)],eventKey:x.eventKey,change:x.change,
  conflict:false,subtopic,relationships,relatedArticleIds:[...new Set(claims.flatMap(c=>c.evidence.map(e=>e.articleId)).filter(id=>id!==source.id))],selection:x.change==='minor_update'?'useful':x.selection,claims,evidenceState:claims.every(c=>c.state==='corroborated')?'corroborated':'primary_document'};
}
export function meaningfulChange(previous,incoming){
 if(!incoming?.verified||incoming.conflict)return false;
 if(previous?.fingerprints?.includes(incoming.fingerprint))return false;
 return !previous||incoming.selection==='major'||['correction','policy_change','major_decision'].includes(incoming.change);
}
