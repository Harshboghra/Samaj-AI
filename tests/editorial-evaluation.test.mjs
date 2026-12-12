// Authored, synthetic benchmark. Each assertion tests a defined invariant.
// The Gujarati references are for regression checks and separate editor review.
import test from 'node:test';
import assert from 'node:assert/strict';
import {validateIntelligence,canonicalUrl} from '../worker/news-ai/intelligence.js';
import {assertQuantities,failureDecision,saveFailure,normalizeDigits,operationalFailure} from '../worker/news-ai/pipeline.js';
import {gujarati} from '../worker/news-ai/index.js';
import {retainedDocument} from '../supabase/functions/_shared/primary-document.js';
import {reviewClaims} from '../src/services/claimReview.mjs';
import {refreshNewsAnswers} from '../src/services/askSamaj.mjs';
const quote='Fixture Academy announced 24 training seats on 2026-05-04 at ₹500 per seat.';
const headline='ફિક્સ્ચર એકેડેમીએ તાલીમ માટે ૨૪ બેઠકોની જાહેરાત કરી';
const summary='ફિક્સ્ચર એકેડેમીએ ૨૦૨૬-૦૫-૦૪ના રોજ તાલીમ માટે ૨૪ બેઠકોની જાહેરાત કરી. દરેક બેઠકની ફી ₹૫૦૦ છે.';
const doc={id:1,title:'Fixture Academy training announcement',excerpt:quote,publisher:'Fixture Academy',
 url:'https://academy.invalid/course',origin_group:'fixture-academy',source_kind:'primary',
 allowed_hosts:['academy.invalid'],owned_entities:['Fixture Academy']};
const claim={text:quote,kind:'attributed_report',evidence:[{articleId:1,quote}]};
const record={topics:['education-skills'],selection:'useful',conflict:false,entities:['Fixture Academy'],
 eventKey:'fixture-training-2026',subtopic:null,change:'new_fact',relationships:[],claims:[claim]};
const evaluate=(patch={},docs=[doc])=>validateIntelligence({...record,...patch},docs[0],docs.slice(1));
const original={source_id:4,original_url:doc.url,content_fingerprint:'fixture-original'};
const published={id:1,title_gu:headline,description_gu:summary,original_url:doc.url,
 published_at:'2026-05-05T00:00:00Z',source_published_at:'2026-05-04T00:00:00Z',
 intelligence:record,evidence_state:'primary_document',news_claim_evidence:[{
  claim_index:0,claim_text:quote,claim_kind:claim.kind,quote,evidence_url:doc.url,
  publisher:doc.publisher,checked_at:'2026-05-04T12:00:00Z',origin_group:doc.origin_group,source_type:'primary'}]};
const now=Date.parse('2026-05-06T00:00:00Z');
test('ED01 Gujarati reference carries the name, number, price and date',()=>{
 assert.ok(gujarati(summary));
 assertQuantities(summary,quote);
 for(const fact of ['ફિક્સ્ચર એકેડેમી','24','₹500','2026-05-04'])assert.ok(normalizeDigits(summary).includes(fact));
 assert.equal(gujarati(quote),false);
});
test('ED02 headline cannot add extra seats',()=>{
 assertQuantities(headline,quote);
 assert.throws(()=>assertQuantities(headline.replace('૨૪','૪૨'),quote),/unsupported_quantity/);
});
test('ED03 ISO date swaps and impossible dates fail even when numbers match',()=>{
 assert.throws(()=>assertQuantities('૨૦૨૬-૦૪-૦૫',quote),/unsupported_date/);
 assert.throws(()=>assertQuantities('2026-02-30','2026-02-30'),/unsupported_date/);
 assert.equal(operationalFailure(Error('unsupported_date')),'unsupported_date');
});
test('ED04 currency and units cannot be silently changed',()=>{
 for(const price of ['$500','૫૦૦ ટકા','₹-500'])assert.throws(()=>assertQuantities(price,quote),/unsupported_quantity/);
});
test('ED05 entity boundaries exclude AI inside training and unrecorded names',()=>{
 assert.equal(evaluate().evidenceState,'primary_document');
 for(const entity of ['AI','Other Academy','--'])assert.throws(()=>evaluate({entities:[entity]}),/unsupported_entity/);
});
test('ED06 fabricated passage and duplicate citation are rejected',()=>{
 for(const evidence of [[{articleId:1,quote:'A fictional bonus that was never in this fixture.'}],claim.evidence.concat(claim.evidence)]){
  assert.throws(()=>evaluate({claims:[{...claim,evidence}]}),/unsupported_claim_quote/);
 }
});
test('ED07 independent evidence needs distinct records and ownership',()=>{
 const docs=[1,2].map(id=>({...doc,id,url:'https://fixture-'+id+'.invalid/report',origin_group:'group-'+id,
  publisher:'Fixture Desk '+id,source_kind:'publisher',independence_confirmed:true,owned_entities:[]}));
 const update={claims:[{...claim,kind:'confirmed_fact',evidence:docs.map(d=>({articleId:d.id,quote}))}]};
 assert.equal(evaluate(update,docs).evidenceState,'corroborated');
 assert.throws(()=>evaluate(update,[docs[0],{...docs[1],origin_group:docs[0].origin_group}]),/insufficient_independent/);
});
test('ED08 primary attribution is visible and cannot imply independent confirmation',()=>{
 assert.equal(reviewClaims(published,now)[0].state,'attributed');
 assert.throws(()=>evaluate({claims:[{...claim,kind:'confirmed_fact'}]}),/primary_claim_must_be_attributed/);
});
test('ED09 conflicting reports are held pending further evidence',()=>{
 assert.throws(()=>evaluate({conflict:true}),/disputed_evidence/);
 assert.equal(failureDecision('disputed_evidence',1).state,'evidence');
});
test('ED10 exact copies, tracking URLs, near matches and corrections remain distinct',()=>{
 assert.equal(canonicalUrl(doc.url+'?utm_source=fixture#ref'),doc.url);
 const classify=(url,hash)=>retainedDocument([original],4,url,hash).kind;
 assert.equal(classify(doc.url+'/copy','fixture-original'),'duplicate');
 assert.equal(classify(doc.url+'/follow-up','fixture-revised'),'new');
 assert.equal(classify(doc.url,'fixture-revised'),'same');
});
test('ED11 a retraction removes the displayed answer without a new search',async()=>{
 const refresh=article=>refreshNewsAnswers('તાલીમ',[1],{article:async()=>article,now});
 assert.equal((await refresh(published)).answers.length,1);
 assert.equal((await refresh(null)).answers.length,0);
});
test('ED12 provider failures respect evidence, retry and cost boundaries',()=>{
 assert.equal(failureDecision('provider_daily_limit_quota_exhausted',1).state,'budget');
 assert.equal(failureDecision('provider_capacity',1).state,'retry');
 assert.equal(failureDecision('quality_rejected',3).state,'failed');
 assert.equal(failureDecision('unsupported_date',1).state,'retry');
});

test('ED13 referenced evidence is held for review without retrying a failed replacement',()=>{
 const reason=operationalFailure(Error(saveFailure({code:'23503',details:'synthetic dependency'})));
 assert.equal(reason,'evidence_dependency');
 assert.equal(failureDecision(reason,1).state,'evidence');
 assert.equal(failureDecision(reason,1).retry,false);
 assert.equal(failureDecision(saveFailure({code:'40001'}),1).state,'retry');
});
