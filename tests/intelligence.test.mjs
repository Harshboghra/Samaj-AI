import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {selection,classify,canonicalUrl,validateIntelligence,meaningfulChange} from '../worker/news-ai/intelligence.js';
const doc={id:1,title:'Google announces investment in AI',excerpt:'Google announces a new investment in AI technology for education and workforce skills.',url:'https://blog.google/ai',publisher:'Google',source_kind:'primary',origin_group:'google',owned_entities:['Google'],allowed_hosts:['blog.google']};
const candidate=()=>({topics:['ai-technology'],selection:'major',conflict:false,claims:[{text:doc.excerpt,kind:'attributed_report',evidence:[{articleId:1,quote:doc.excerpt}]}],entities:['Google','AI'],eventKey:'google-ai-investment-2026',subtopic:{key:'google-ai-investment',name:'Google AI investment',topic:'ai-technology'},change:'major_decision',relationships:[]});
test('shared deployed gates remain identical',()=>assert.equal(fs.readFileSync('worker/news-ai/intelligence.js','utf8'),fs.readFileSync('supabase/functions/_shared/intelligence.js','utf8')));
test('no celebrity or minor crime filler',()=>{assert.equal(selection('Death of US actress ends police probe').outcome,'reject');assert.equal(selection('Wolf attack in wildlife park').outcome,'reject');assert.equal(selection('Local theft at shop').outcome,'reject')});
test('real multi-topic classification',()=>assert.deepEqual(classify('Google AI education investment'),['ai-technology','companies-jobs','education-skills']));
test('tracking URL deduplication',()=>assert.equal(canonicalUrl('https://example.org/a?utm_source=rss&at_campaign=rss#x'),'https://example.org/a'));
test('non-HTTPS source rejected',()=>assert.throws(()=>canonicalUrl('http://example.org')));
test('official announcement attributed, not independently verified',()=>assert.equal(validateIntelligence(candidate(),doc).evidenceState,'primary_document'));
test('official marketing cannot become confirmed fact',()=>{const x=candidate();x.claims[0].kind='confirmed_fact';assert.throws(()=>validateIntelligence(x,doc))});
test('different publisher alone is not independent evidence',()=>assert.throws(()=>validateIntelligence(candidate(),{...doc,source_kind:'publisher'})));
test('official source cannot establish unrelated entity claims',()=>{const x=candidate();x.claims[0].text='Microsoft investment has increased dramatically.';assert.throws(()=>validateIntelligence(x,doc))});
test('unknown citations and fabricated quotes rejected',()=>{const x=candidate();x.claims[0].evidence[0].articleId=999;assert.throws(()=>validateIntelligence(x,doc));x.claims[0].evidence[0]={articleId:1,quote:'Google has acquired every competitor in the world.'};assert.throws(()=>validateIntelligence(x,doc))});
test('conflicting evidence withheld',()=>assert.throws(()=>validateIntelligence({...candidate(),conflict:true},doc)));
test('random connections and subtopics rejected',()=>{const x=candidate();x.relationships=[{from:'Google',to:'India',kind:'analysis',explanation:'unsupported explanation',claims:[0]}];assert.throws(()=>validateIntelligence(x,doc));x.relationships=[];x.subtopic.key='random-global-world';assert.throws(()=>validateIntelligence(x,doc))});
test('unchanged or unverified overview evidence does not create new versions',()=>{const p={fingerprints:['x']};assert.equal(meaningfulChange(p,{verified:true,fingerprint:'x',selection:'major'}),false);assert.equal(meaningfulChange(p,{verified:false,fingerprint:'y',selection:'major'}),false);assert.equal(meaningfulChange(p,{verified:true,fingerprint:'y',selection:'useful',change:'minor_update'}),false);assert.equal(meaningfulChange(p,{verified:true,fingerprint:'y',selection:'useful',change:'correction'}),true)});

test('routine calendar notices do not become major news',()=>assert.equal(selection('NVIDIA Sets Conference Call for Third-Quarter Financial Results',doc.excerpt).outcome,'reject'));
test('humanitarian loss of gas is not commodity market news',()=>assert.ok(!classify('Ceasefire town has no gas or water').includes('commodities')));
test('minor update cannot escalate its own importance',()=>assert.equal(validateIntelligence({...candidate(),change:'minor_update'},doc).selection,'useful'));

test('ranking records all eight factors and decreases with age or duplication',()=>{
 const context={publishedAt:'2026-10-30T10:00:00Z',now:Date.parse('2026-10-30T11:00:00Z'),sourceKind:'primary'};
 const fresh=selection(doc.title,doc.excerpt,context);
 assert.equal(Object.keys(fresh.scores).length,8);
 assert.equal(fresh.scores.recency,10);
 const old=selection(doc.title,doc.excerpt,{...context,publishedAt:'2026-10-27T10:00:00Z',duplicate:true});
 assert.equal(old.scores.recency,0);assert.equal(old.scores.uniqueness,0);assert.ok(old.score<fresh.score);
});

test('independent publication requires two documents from separate approved origins',()=>{
 const text='Fixture Lab publishes the source for its AI training materials.';
 const first={...doc,title:'Fixture Lab AI training materials',excerpt:text,url:'https://fixture.invalid/doc',
   publisher:'Fixture Press A',source_kind:'publisher',owned_entities:[],origin_group:'fixture-a',independence_confirmed:true};
 const second={...first,id:2,publisher:'Fixture Press B',origin_group:'fixture-b',url:'https://second.invalid/report'};
 const model={...candidate(),claims:[{text,kind:'confirmed_fact',evidence:[1,2].map(articleId=>({articleId,quote:text}))}],
   subtopic:null,entities:['Fixture Lab']};
 const validate=other=>validateIntelligence(model,first,[other]);
 assert.equal(validate(second).evidenceState,'corroborated');
 for(const other of [{...second,url:first.url+'?edition=copy#top'}, {...second,origin_group:' FIXTURE-A '},
                      {...second,independence_confirmed:false}])assert.throws(()=>validate(other),/insufficient_independent_evidence/);
});

test('deployed pipeline helpers remain in sync',()=>{
 assert.equal(fs.readFileSync('worker/news-ai/pipeline.js','utf8'),fs.readFileSync('supabase/functions/_shared/pipeline.js','utf8'));
});
test('a valid primary statement cannot carry an unapproved second citation',()=>{
 const other={...doc,id:2,url:'https://fixture.invalid/copy',source_kind:'publisher',independence_confirmed:false};
 const x=candidate();
 x.claims[0].evidence.push({articleId:2,quote:other.excerpt});
 assert.throws(()=>validateIntelligence(x,doc,[other]),/insufficient_independent_evidence/);
});
test('a repeated claim cannot serve as both sides of a relationship',()=>{
 const x=candidate();x.claims.push(structuredClone(x.claims[0]));
 assert.throws(()=>validateIntelligence(x,doc),/invalid_duplicate_claim/);
});
