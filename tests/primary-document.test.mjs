import {test} from 'node:test';import assert from 'node:assert/strict';
import {primaryExcerpt,fetchPrimaryExcerpt} from '../supabase/functions/_shared/primary-document.js';
test('official extraction excludes scripts, navigation and cookie boilerplate',()=>{const text='The European Central Bank published its assessment of technology adoption and explained the available evidence.';assert.equal(primaryExcerpt('<script>invented</script><main><p>'+text+'</p><p>We use cookies and privacy policy content that should never appear in a news article.</p></main>'),text);});
test('official document fetch refuses off-host redirects',async()=>{await assert.rejects(fetchPrimaryExcerpt('https://example.org/x',['example.org'],async()=>new Response(null,{status:302,headers:{location:'http://127.0.0.1/secret'}})),/official_host_not_allowed/);});
test('official newsroom div copy is retained ahead of legal boilerplate',()=>{
 const text='Apple today announced quarterly revenue of $114.5 billion, up 12 percent from the previous year.';
 assert.equal(primaryExcerpt('<main><div class="pagebody-copy"><span>Apple</span>'+text.slice(5)+'</div><p>This press release contains forward-looking statements about the corporate plans and annual meeting.</p></main>'),text);
});

test('official text decodes numeric entities and removes government banner boilerplate',()=>{
 const fact='At its meeting, the Bank voted by 8&ndash;1 to increase the rate by 0.25 percentage points, to 4%.';
 const html='<p>Official websites use .gov A .gov website belongs to an official government organization in the United States.</p><p>'+fact+'</p>';
 assert.equal(primaryExcerpt(html),fact.replace('&ndash;','–'));
});
