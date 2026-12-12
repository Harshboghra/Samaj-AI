// Operational decisions do not grant publication eligibility.
// Retain only documented decisions. A runtime exception may contain a private
// endpoint, provider response, publisher text or an editor's previous draft.
const codes=new Set((
 'source_missing evidence_search_failed verification_log_failed no_evidence_candidates evidence_unchanged '+
 'budget_reservation_failed quota_exhausted capacity_reserved attempt_limit lease_lost lease_already_reserved '+
 'invalid_quality_receipt evidence_dependency save_failed retry_state_failed analysis_log_failed run_log_failed claim_failed run_completion_failed '+
 'provider_daily_limit_quota_exhausted provider_capacity invalid_body insufficient_source irrelevant_story quality_rejected '+
 'invalid_source_url invalid_topics disputed_evidence missing_claims invalid_claim unsupported_claim_quote '+
 'insufficient_independent_evidence primary_claim_must_be_attributed invalid_duplicate_claim unsupported_entity '+
 'invalid_event_key invalid_subtopic ungrounded_subtopic invalid_change invalid_relationships unsupported_relationship '+
 'unsupported_date unsupported_quantity market_value_is_not_realised_loss invalid_english_structure invalid_gujarati unqualified_prediction unqualified_prediction_humanImpact unqualified_prediction_outlook '+
 'translation_failed invalid_subtopic_translation invalid_relationship_translation invalid_chains invalid_chain_type '+
 'invalid_chain_stage invalid_chain_pathway invalid_chain_consumer invalid_chain_conditional invalid_chain_input '+
 'source_query_failed empty_feed feed_too_large feed_has_no_items invalid_feed_xml run_time_budget enrichment_lookup_failed '+
 'duplicate_lookup_failed feed_metadata_save_failed correction_save_failed article_save_failed source_health_save_failed '+
 'feed_host_not_allowed feed_redirect_missing feed_redirect_limit'
).split(' '));
// Repeating generation cannot resolve a foreign-key dependency. Preserve
// existing evidence and use the normal held-for-evidence path.
export const saveFailure=error=>error?.code==='23503'?'evidence_dependency':'save_failed';
export function operationalFailure(error){
 const message=typeof error==='string'?error:error?.message;
 if(typeof message==='string'){
  if(codes.has(message)||/^(?:feed_http|analysis_http)_[1-5][0-9]{2}$/.test(message))return message;
  if(message.startsWith('unsupported_quantity:'))return 'unsupported_quantity';
 }
 if(error?.name==='TimeoutError'||error?.name==='AbortError')return 'request_timeout';
 return 'unexpected_failure';
}
export const RETRYABLE = /unsupported_entity|unsupported_claim_quote|unsupported_relationship|ungrounded_subtopic|primary_claim_must_be_attributed|invalid_.*|missing_claims|quality_rejected|unqualified_prediction|translation_failed|unsupported_number|unsupported_date|unsupported_quantity|analysis_http_5|timeout|network|fetch|save_failed|lease_lost|unexpected|JSON/i;
export function failureDecision(reason, attempts, now=Date.now()) {
 const quota=/3036|4006|daily.*(?:allocation|limit)|quota_exhausted/i.test(reason);
 const capacity=/3040|429|capacity|rate.limit/i.test(reason);
 const evidence=/insufficient_independent_evidence|disputed_evidence|no_evidence_candidates|evidence_unchanged|evidence_dependency|missing_claims/.test(reason);
 const retry=((RETRYABLE.test(reason)&&attempts<3)||capacity)&&!quota&&!evidence;
 return {state:quota?'budget':evidence?'evidence':retry?'retry':'failed',retry,
  next:new Date(now+(quota?24*3600000:Math.min(60,5*2**Math.max(0,attempts-1))*60000)).toISOString()};
}
export const normalizeDigits=t=>String(t).replace(/[૦-૯]/g,c=>String(c.charCodeAt(0)-0xAE6));
export function decodeHtmlEntities(value) {
 const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',pound:'£',euro:'€',yen:'¥',hellip:'…',minus:'−',percnt:'%'};
 return String(value??'').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(all,key)=>{
  if(key[0]!=='#')return named[key.toLowerCase()]??all;
  const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
  return Number.isInteger(n)&&n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):all;
 });
}
// Compare explicit dimensions. Percentage points and percentages are different;
// basis points convert exactly to percentage points, never to a rate level.
export function quantities(text) {
 const s=normalizeDigits(decodeHtmlEntities(text)).toLowerCase().replaceAll('−','-'); const out=[];
 const re=/(?:(?<![\p{L}\p{N}])([+-])\s*)?([$€£₹]\s*|usd\s*|eur\s*|gbp\s*|inr\s*)?(?:(?<![\p{L}\p{N}])([+-]))?(\d+(?:,\d{2,3})*(?:\.\d+)?)\s*(trillion|billion|million|crore|lakh|bn\b|tn\b|અબજ|કરોડ|લાખ|મિલિયન|બિલિયન)?\s*(percentage points?|percent points?|basis points?|bps\b|ટકાવારી\s*(?:પોઇન્ટ(?:્સ)?|પોઈન્ટ(?:્સ)?|બિંદુ)|(?:બેસિસ|આધાર)\s*(?:પોઇન્ટ(?:્સ)?|પોઈન્ટ(?:્સ)?|અંક)|%|percent(?:age)?|ટકા|ડોલર|dollars?|euros?|rupees?|રૂપિયા|pounds?)?/gu;
 for(const m of s.matchAll(re)) {
  const scale={trillion:1e12,tn:1e12,billion:1e9,bn:1e9,'અબજ':1e9,'બિલિયન':1e9,million:1e6,'મિલિયન':1e6,crore:1e7,'કરોડ':1e7,lakh:1e5,'લાખ':1e5}[m[5]]||1;
  const raw=(m[2]||'')+' '+(m[6]||'');const basis=/basis|bps|બેસિસ|આધાર/.test(raw);
  const unit=basis||/percentage points?|percent points?|ટકાવારી/.test(raw)?'percentage_point':/%|percent|ટકા/.test(raw)?'percent':/\$|usd|dollar|ડોલર/.test(raw)?'USD':/€|eur|euro/.test(raw)?'EUR':/£|gbp|pound/.test(raw)?'GBP':/₹|inr|rupee|રૂપિયા/.test(raw)?'INR':'number';
  out.push({value:(m[1]==='-'||m[3]==='-'?-1:1)*Number(m[4].replaceAll(',',''))*scale*(basis?0.01:1),unit,scaled:scale!==1});
 }return out;
}
export function assertQuantities(text,evidence,stage='statement') {
 // Matching the three numbers independently permits a swapped day and month.
 // Require an ISO claim to preserve the date as a unit, including Gujarati digits.
 const dates=value=>normalizeDigits(decodeHtmlEntities(value)).match(/(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/g)||[];
 const recorded=new Set(dates(evidence));
 for(const date of dates(text)){
  const day=new Date(date+'T00:00:00Z');
  if(!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==date||!recorded.has(date))
   throw Error('unsupported_date');
 }
 const supported=quantities(evidence);
 for(const q of quantities(text))if(!supported.some(s=>Math.abs(s.value-q.value)<Math.max(Number.EPSILON,Math.abs(q.value)*1e-12)&&s.unit===q.unit))throw Error(`unsupported_quantity:${stage}:${q.value}:${q.unit}`);
 if(/market (?:value|cap)|valuation|stock|shares/i.test(evidence)&&/lost cash|cash loss|realised loss|realized loss|રોકડ નુકસાન|વાસ્તવિક નુકસાન/i.test(text)&&!/lost cash|cash loss|realised loss|realized loss/i.test(evidence))throw Error('market_value_is_not_realised_loss');
}
export function quoteOptions(doc) {
 const all=[];
 for(const value of [doc.title,doc.excerpt]){
  const text=String(value||'');
  for(const sentence of text.match(/[\s\S]+?(?:[.!?](?=\s+[A-Z])|$)/g)||[]) {
   const s=sentence.trim();if(s.length>=20&&s.length<=240)all.push(s);
   else if(s.length>240){for(let p=0;p<s.length;p+=180){const q=s.slice(p,p+240).trim();if(q.length>=20)all.push(q);}}
  }
 }
 return all.slice(0,8).map((quote,i)=>({id:`${doc.id}:${i}`,articleId:doc.id,quote}));
}
export function resolveEvidenceRefs(intelligence,options) {
 if(!Array.isArray(intelligence?.claims))throw Error('missing_claims');
 const lookup=new Map(options.map(o=>[o.id,o]));
 return {...intelligence,claims:intelligence.claims.map(c=>{
  if(!Array.isArray(c?.evidenceRefs)||!c.evidenceRefs.length)throw Error('unsupported_claim_quote');
  const documents=new Set();
  const evidence=c.evidenceRefs.map(id=>{
   const e=lookup.get(id);
   // The database stores exactly one quote per claim and document.
   if(!e||documents.has(e.articleId))throw Error('unsupported_claim_quote');
   documents.add(e.articleId);
   return {articleId:e.articleId,quote:e.quote};
  });
  return {text:c.text,kind:c.kind,evidence};
 })};
}
export function sourceDate(value,timeZone='UTC') {
 const s=String(value||'').trim();if(!s)return null;
 // RBI RSS omits its offset; a source's configured timezone supplies it explicitly.
 const zoned=/(?:Z|GMT|UTC|[+-]\d{2}:?\d{2}|[ECMP][SD]T)$/i.test(s);
 if(!zoned&&!['UTC','Asia/Kolkata'].includes(timeZone))return null;
 const date=Date.parse(zoned?s:s+(timeZone==='Asia/Kolkata'?' +0530':' +0000'));
 return Number.isFinite(date)?date:null;
}
export async function mapLimit(values,concurrency,fn) {
 const results=new Array(values.length);let next=0;
 await Promise.all(Array.from({length:Math.min(concurrency,values.length)},async()=>{while(next<values.length){const i=next++;results[i]=await fn(values[i],i)}}));return results;
}
const generic=new Set('the and for are was were has had its not but all can our out who how why when where been being them they you your also only over under between through during while since against itself says including says this that with from into more than after before about says said have will would could which their these those global world market markets stock stocks economy economic news report reports announces announced announcement new latest major today first second concerns investment investments financial'.split(' '));
export function evidenceTerms(text){return [...new Set(String(text).toLowerCase().match(/[a-z][a-z0-9]{2,}/g)||[])].filter(w=>!generic.has(w));}
export function relevantCandidate(source,candidate){
 const terms=evidenceTerms(source.title),other=new Set(evidenceTerms(candidate.title+' '+candidate.excerpt));
 const overlap=terms.filter(w=>other.has(w));
 // A shared generic subject is not enough to spend a model call on a story.
 return overlap.length>=2&&overlap.some(w=>evidenceTerms(candidate.title).includes(w));
}
export async function evidenceFingerprint(source,candidates){
 const data=[source,...candidates].map(d=>[d.id,d.url,d.title,d.excerpt]).sort((a,b)=>Number(a[0])-Number(b[0]));
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(data)));
 return Array.from(new Uint8Array(hash)).map(n=>n.toString(16).padStart(2,'0')).join('');
}
export function feedEntries(parsed){const raw=parsed?.rss?.channel?.item??parsed?.feed?.entry??parsed?.RDF?.item??[];return Array.isArray(raw)?raw:[raw];}

export function feedText(value,max=900){
 const raw=typeof value==='object'&&value!==null?value['#text']??'':value??'';
 return decodeHtmlEntities(String(raw).replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim().slice(0,max);
}
