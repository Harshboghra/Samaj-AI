import test from 'node:test';import assert from 'node:assert/strict';
import {failureDecision,operationalFailure,assertQuantities,quantities,decodeHtmlEntities,feedText,quoteOptions,resolveEvidenceRefs,sourceDate,mapLimit,relevantCandidate,evidenceFingerprint,feedEntries} from '../worker/news-ai/pipeline.js';
import {exactQuote,validateIntelligence,selection,entityOptions,attributePrimaryClaims} from '../worker/news-ai/intelligence.js';
test('model formatting failures retry, unsupported evidence waits without model retry',()=>{
 assert.equal(failureDecision('unsupported_entity',1).retry,true);
 assert.equal(failureDecision('unsupported_claim_quote',2).retry,true);
 assert.equal(failureDecision('unsupported_entity',3).state,'failed');
 assert.equal(failureDecision('insufficient_independent_evidence',1).state,'evidence');
 assert.equal(failureDecision('3036 daily allocation',1).state,'budget');
 assert.equal(failureDecision('429 out of capacity',1).retry,true);
});
test('same evidence has a stable identity and generic market words do not corroborate',async()=>{
 const s={id:1,title:'Binance hack recovers stolen funds',excerpt:'The cryptocurrency exchange is investigating the cyber attack.'};
 const unrelated={id:2,title:'Apple quarterly earnings results',excerpt:'Global markets focus on new investment in technology.'};
 const relevant={id:3,title:'Binance updates users following hack',excerpt:'The company has published its incident report.'};
 assert.equal(relevantCandidate(s,unrelated),false);assert.equal(relevantCandidate(s,relevant),true);
 assert.equal(await evidenceFingerprint(s,[unrelated,relevant]),await evidenceFingerprint(s,[relevant,unrelated]));
 assert.notEqual(await evidenceFingerprint(s,[relevant]),await evidenceFingerprint(s,[{...relevant,excerpt:'New independently sourced evidence.'}]));
 assert.equal(failureDecision('evidence_unchanged',2).state,'evidence');
 assert.equal(failureDecision('capacity_reserved',3).retry,true);
});
test('official attribution and names use source provenance without inventing entities',()=>{
 const doc={id:4,title:'EU launches safeguard investigation on hybrid vehicles',excerpt:'The European Union notified the WTO Committee that it opened an investigation into hybrid vehicles.',publisher:'WTO News',source_kind:'primary',origin_group:'wto',owned_entities:['WTO'],allowed_hosts:['www.wto.org'],url:'https://www.wto.org/test'};
 const x={topics:['countries-trade'],selection:'useful',conflict:false,claims:[{text:'The European Union opened an investigation into hybrid vehicles.',kind:'attributed_report',evidence:[{articleId:4,quote:doc.excerpt}]}],entities:['WTO'],eventKey:'eu-hybrid-investigation',subtopic:null,change:'new_fact',relationships:[]};
 assert(entityOptions([doc]).includes('WTO'));
 assert.throws(()=>validateIntelligence(x,doc),/insufficient_independent_evidence/);
 const attributed=attributePrimaryClaims(x,[doc]);assert.equal(validateIntelligence(attributed,doc).evidenceState,'primary_document');
 assert(attributed.claims[0].text.startsWith('According to WTO,'));
 assert.throws(()=>validateIntelligence({...attributed,entities:['Invented Institute']},doc),/unsupported_entity/);
});
test('RSS 1.0 RDF entries are recognized without manufacturing dates',()=>{
 const items=feedEntries({RDF:{item:{title:'Central bank policy decision',date:'2026-11-03T14:30:00+11:00'}}});
 assert.equal(items.length,1);assert.equal(sourceDate(items[0].date),Date.parse('2026-11-03T03:30:00Z'));
 assert.deepEqual(feedEntries({RDF:{channel:{}}}),[]);
});
test('quotes preserve punctuation as required by the database gate',()=>{
 assert.equal(exactQuote('Google invests 6.3 billion in AI.','Google invests 6.3 billion in AI.'),true);
 assert.equal(exactQuote('Google invests 63 billion in AI.','Google invests 6.3 billion in AI.'),false);
});
test('quote IDs resolve to retained exact evidence and cannot fabricate citations',()=>{
 const opts=quoteOptions({id:1,title:'Google announces investment in artificial intelligence.',excerpt:'Google says it will invest $6.3 billion in the programme.'});
 const x=resolveEvidenceRefs({claims:[{evidenceRefs:[opts[0].id]}]},opts);
 assert.equal(x.claims[0].evidence[0].quote,opts[0].quote);
 assert(opts.some(o=>o.quote.includes('$6.3 billion')));
 assert.throws(()=>resolveEvidenceRefs({claims:[{evidenceRefs:['invented']}]},opts),/unsupported_claim_quote/);
});
test('quantities reject wrong scales, currency and percentages',()=>{
 assertQuantities('6.3 અબજ ડોલર', '$6.3 billion');
 assert.throws(()=>assertQuantities('$6.3 million','$6.3 billion'),/unsupported_quantity/);
 assert.throws(()=>assertQuantities('₹6.3 billion','$6.3 billion'),/unsupported_quantity/);
 assert.throws(()=>assertQuantities('6.3%','$6.3 billion'),/unsupported_quantity/);
 assert.throws(()=>assertQuantities('realised loss of $500 billion','market value fell $500 billion'),/realised_loss/);
});
test('source dates respect RBI timezone and reject absent dates',()=>{
 assert.equal(sourceDate('Mon, 02 Nov 2026 18:25:00','Asia/Kolkata'),Date.parse('2026-11-02T12:55:00Z'));
 assert.equal(sourceDate('2026-11-02T12:55:00Z'),Date.parse('2026-11-02T12:55:00Z'));
 assert.equal(sourceDate(''),null);
});
test('batch runner caps concurrent requests',async()=>{
 let active=0,peak=0;const result=await mapLimit([1,2,3,4,5],2,async n=>{peak=Math.max(peak,++active);await new Promise(r=>setTimeout(r,3));active--;return n*2});
 assert.equal(peak,2);assert.deepEqual(result,[2,4,6,8,10]);
});
test('market plunges and crypto hack receive finance coverage',()=>{
 const s=selection('US tech stocks see sharp falls as AI spending nears $1tn','Nasdaq falls on market concerns',{publishedAt:new Date().toISOString(),sourceKind:'publisher'});
 assert(s.topics.includes('economy-finance'));assert(s.topics.includes('ai-technology'));assert(s.scores.significant_change>5);
});
test('candidate ownership is checked on its own source document',()=>{
 const source={id:1,title:'Google announces new AI investment',excerpt:'Google announces new AI investment for students and teachers.',publisher:'BBC',source_kind:'publisher',origin_group:'bbc',owned_entities:[],allowed_hosts:[],url:'https://bbc.com/a'};
 const doc={...source,id:2,publisher:'Google',source_kind:'primary',origin_group:'google',owned_entities:['Google'],allowed_hosts:['blog.google'],url:'https://blog.google/a'};
 const x={topics:['ai-technology'],selection:'useful',conflict:false,claims:[{text:'Google announces new AI investment for students and teachers.',kind:'attributed_report',evidence:[{articleId:2,quote:doc.excerpt}]}],entities:['Google'],eventKey:'google-ai-investment-test',subtopic:null,change:'new_fact',relationships:[]};
 assert.equal(validateIntelligence(x,source,[doc]).evidenceState,'primary_document');
});

test('retrieval ignores function words and requires a substantive headline overlap',()=>{
 const s={title:'The Trump administration wants underwater datacenters'};
 assert.equal(relevantCandidate(s,{title:'The Bank publishes survey results',excerpt:'The administration of this survey has changed.'}),false);
 assert.equal(relevantCandidate({title:'Cisco military deals in Israel'}, {title:'Cisco releases results',excerpt:'Cisco disclosed its military business.'}),true);
});
test('HTML currency entities and Indian digit grouping preserve numerical meaning',()=>{
 assert.equal(decodeHtmlEntities('&#8377; &pound; &#x27; &ndash;'),"₹ £ ' –");
 assertQuantities('₹23,000 crore','&#8377;23,000 crore');
 assertQuantities('₹1,23,456','₹123456');
 assert.throws(()=>assertQuantities('8377','&#8377;'),/unsupported_quantity/);
 assert.throws(()=>assertQuantities('23000 jobs','₹23000'),/unsupported_quantity/);
});
test('rate levels, percentage-point changes and basis points stay distinct',()=>{
 assertQuantities('25 basis points','0.25 percentage points');
 assertQuantities('૦.૨૫ ટકાવારી પોઇન્ટ','25 basis points');
 assert.throws(()=>assertQuantities('0.25%','0.25 percentage points'),/unsupported_quantity/);
 assert.throws(()=>assertQuantities('25 percentage points','25 basis points'),/unsupported_quantity/);
 assert.deepEqual(quantities('4%')[0],{value:4,unit:'percent',scaled:false});
});

test('Atom HTML summaries retain text instead of object serialization',()=>{
 assert.equal(feedText({'#text':'<p>UK&#39;s technology announcement &amp; evidence</p>','@type':'html'}),"UK's technology announcement & evidence");
 assert.equal(feedText({'@type':'html'}),'');
});

test('signed quantities, Gujarati numerals, dates and small values preserve meaning',()=>{
 assertQuantities('−૦.૨૫ ટકા','-0.25%');
 assertQuantities('-₹૨ લાખ','₹-200000');
 assert.throws(()=>assertQuantities('2.5%','-2.5%'),/unsupported_quantity/);
 assert.throws(()=>assertQuantities('-$50','$50'),/unsupported_quantity/);
 assert.throws(()=>assertQuantities('0.0000001%','0%'),/unsupported_quantity/);
 assert.deepEqual(quantities('2026-12-01').map(x=>x.value),[2026,12,1]);
});

test('the selector must reference a single retained quote ID per document per claim',()=>{
 const options=quoteOptions({id:9,title:'Test course document for this fixture',excerpt:'The fixture refers only to this training material.'});
 for(const claim of [{evidence:options},{evidenceRefs:[]},{evidenceRefs:['9:0','9:1']}]){
  assert.throws(()=>resolveEvidenceRefs({claims:[claim]},options),/unsupported_claim_quote/);
 }
});

test('Edge error categories retain retry and quota semantics without private text',()=>{
 for(const raw of ['feed at https://fixture.invalid/private','invalid_private_data','capacity: private provider text']){
  assert.equal(operationalFailure(new Error(raw)),'unexpected_failure');
 }
 assert.equal(operationalFailure(new Error('unsupported_quantity:claim:17:percent')),'unsupported_quantity');
 assert.equal(operationalFailure('feed_http_503'),'feed_http_503');
 for(const [reason,state] of [['provider_daily_limit_quota_exhausted','budget'],['provider_capacity','retry'],
  ['insufficient_independent_evidence','evidence'],['quality_rejected','retry']]){
  assert.equal(failureDecision(operationalFailure(reason),1).state,state);
 }
});
