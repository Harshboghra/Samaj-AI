import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{gujarati,parseJSON,validateDraft} from '../worker/news-ai/index.js';
const gu='સ્ત્રોત અનુસાર નવી માહિતી જાહેર કરવામાં આવી છે અને વધુ વિગતો ઉપલબ્ધ નથી.';
const draft=()=>({title:gu,description:gu,overview:gu,why:gu,humanImpact:'ભારતમાં સીધી અસર અંગે પૂરતી માહિતી ઉપલબ્ધ નથી.',outlook:'આગળ વધુ માહિતી આવે તો સ્થિતિ સ્પષ્ટ થઈ શકે છે.',chainImpacts:[]});
test('reject English padded with Gujarati',()=>assert.equal(gujarati('This is English and contains one Gujarati letter અ'),false));
test('reject missing fields and invented figures',()=>{assert.throws(()=>validateDraft({},gu));assert.throws(()=>validateDraft({...draft(),overview:gu+' 99%'},gu));});
test('require conditional forecasts',()=>assert.throws(()=>validateDraft({...draft(),humanImpact:'ભારતમાં દરેક વ્યક્તિના ખર્ચમાં ચોક્કસ વધારો થશે અને ભાવ વધશે.'},gu)));
test('reject chains claiming verified effects',()=>assert.throws(()=>validateDraft({...draft(),chainImpacts:[{evidenceLevel:'verified'}]},gu)));
test('accept valid summary, parse fenced JSON',()=>{assert.equal(validateDraft(draft(),gu).connections.length,0);assert.deepEqual(parseJSON('```json\n{"ok":true}\n```'),{ok:true});});
test('reject unauthorized inference without AI call',async()=>{const res=await worker.fetch(new Request('https://test',{method:'POST'}),{NEWS_ANALYZE_TOKEN:'secret'});assert.equal(res.status,401);});

test('accept short Gujarati supply-chain stage with conditional explanation',()=>{const d=draft();d.chainImpacts=[{chainKey:'energy',affectedStage:'ઊર્જા',pathway:'ઊર્જા પુરવઠાની સુરક્ષામાં સુધારો થાય તો ઉત્પાદન ચાલુ રહી શકે છે.',consumerEffect:'ભારત પર સીધી અસર અંગે પૂરતી માહિતી ઉપલબ્ધ નથી.',evidenceLevel:'hypothesis'}];assert.equal(validateDraft(d,gu).chainImpacts.length,1);});

test('natural Gujarati possibility wording remains conditional',()=>{
 const d={...draft(),humanImpact:'ઉધાર લેનારાઓ માટે ખર્ચમાં વધારો થવાની સંભાવના છે.'};
 assert.equal(validateDraft(d,gu).humanImpact,d.humanImpact);
});

test('attributed forecast wording proceeds to semantic audit; certain outcomes still fail',()=>{
 const d={...draft(),outlook:'બેંકના અહેવાલ મુજબ આગળ ફુગાવો ઘટવાની અપેક્ષા છે.'};
 assert.equal(validateDraft(d,gu).outlook,d.outlook);
 assert.equal(validateDraft({...d,outlook:'બેંકના અહેવાલ મુજબ આગળ ફુગાવો ઘટવાની ધારણા છે.'},gu).outlook.includes('ધારણા'),true);
 assert.throws(()=>validateDraft({...d,outlook:'આગળ ફુગાવો ચોક્કસ ઘટશે અને દરેક માટે ભાવ ઓછા થશે.'},gu),/unqualified_prediction_outlook/);
});
