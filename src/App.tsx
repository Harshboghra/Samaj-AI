import {useEffect,useRef,useState} from 'react'
import {Search,ArrowRight,ArrowLeft,ExternalLink,BookOpen,Clock,Globe2} from 'lucide-react'
import * as news from './services/intelligenceApi'
import { TopicChanges } from './TopicChanges'
import { DevelopingStories } from './DevelopingStories'
import { WorldRadar } from './WorldRadar'
import { ChainReaction } from './ChainReaction'
import { FutureWatch } from './FutureWatch'
import { OpportunityRadar } from './OpportunityRadar'
import type {Article,Topic,Subtopic,Overview,SearchResult} from './services/intelligenceApi'
const label:Record<string,string>={legacy_attributed:'જૂનો લેખ · એક સ્ત્રોતનો અહેવાલ',primary_document:'સત્તાવાર સ્ત્રોતનો અહેવાલ',corroborated:'સ્વતંત્ર સ્ત્રોતો સાથે પુષ્ટિ',analysis:'વિશ્લેષણ',hypothesis:'સંભાવના',attributed_report:'સ્ત્રોતનો અહેવાલ',confirmed_fact:'પુષ્ટિ થયેલી હકીકત'}
const date=(s:string)=>s?new Date(s).toLocaleString('gu-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST':'તારીખ ઉપલબ્ધ નથી'
const route=()=>window.location.hash.slice(1)||'/'
const url=(kind:string,id:string|number)=>`#/${kind}/${id}`
const safeLink=(s:string)=>{try{return new URL(s).protocol==='https:'?s:'#'}catch{return '#'}}
function Cards({articles,topics}:{articles:Article[];topics:Topic[]}){return <div className="story-list">{articles.map(a=><article className="story-card" key={a.id}><div className="card-main"><div className="card-meta"><span>{a.selection_outcome==='major'?'મહત્વના સમાચાર':'ટૂંકો અહેવાલ'}</span><time>{date(a.source_published_at)}</time></div><a className="card-title" href={url('article',a.id)}>{a.title_gu}</a><p>{a.description_gu}</p><div className="card-bottom"><div className="tags">{a.main_topics.map(t=><a key={t} href={url('topic',t)}>{topics.find(x=>x.slug===t)?.name_gu||t}</a>)}</div><a className="read-link" href={url('article',a.id)}>વધુ સમજો <ArrowRight size={15}/></a></div><small className="evidence-label">{label[a.evidence_state]||'સ્ત્રોતનો અહેવાલ'}</small></div></article>)}</div>}
function Empty({children}:{children:React.ReactNode}){return <div className="empty"><BookOpen size={26}/><p>{children}</p></div>}
export default function App(){
 const [path,setPath]=useState(route),[topics,setTopics]=useState<Topic[]>([]),[query,setQuery]=useState(''),[term,setTerm]=useState(''),[page,setPage]=useState(0)
 const [data,setData]=useState<SearchResult>({articles:[],total:0,subtopics:[]}),[current,setCurrent]=useState<Article|null>(null),[related,setRelated]=useState<Article[]>([]),[sub,setSub]=useState<Subtopic|null>(null),[versions,setVersions]=useState<Overview[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
 const [freshness,setFreshness]=useState<news.UpdateStatus|null>(null),[statusError,setStatusError]=useState(false),[refresh,setRefresh]=useState(0)
 useEffect(()=>{const c=new AbortController();const update=()=>{if(!document.hidden){news.updateStatus(c.signal).then(s=>{setFreshness(s);setStatusError(!s)}).catch(e=>{if(e.name!=='AbortError')setStatusError(true)});setRefresh(v=>v+1)}};update();const timer=setInterval(update,60000);document.addEventListener('visibilitychange',update);return()=>{clearInterval(timer);c.abort();document.removeEventListener('visibilitychange',update)}},[])
 const loadedPath=useRef<string|null>(null)
 const [,kind,id]=path.split('/'),topic=kind==='topic'?topics.find(t=>t.slug===id):undefined
 useEffect(()=>{const f=()=>{setPath(route());setQuery('');setTerm('');setPage(0);window.scrollTo(0,0)};window.addEventListener('hashchange',f);return()=>window.removeEventListener('hashchange',f)},[])
 useEffect(()=>{const c=new AbortController();news.topics(c.signal).then(setTopics).catch(e=>{if(e.name!=='AbortError')setError('વિષયો લોડ થઈ શક્યા નથી.')});return()=>c.abort()},[])
 useEffect(()=>{const t=setTimeout(()=>{setTerm(query.trim());setPage(0)},300);return()=>clearTimeout(t)},[query])
 useEffect(()=>{const c=new AbortController();setLoading(true);setError('');if(loadedPath.current!==path){setCurrent(null);setSub(null);setVersions([]);setRelated([])}
  ;(async()=>{
   if(kind==='radar'||kind==='future'||kind==='opportunities')return
   if(kind==='article'){
    if(!/^\d+$/.test(id||''))throw Error('invalid article')
    const [a,h]=await Promise.all([news.article(Number(id),c.signal),news.history(Number(id),c.signal)]);setCurrent(a);setRelated(h)
   }else{
    if(kind==='topic'&&!/^[a-z-]+$/.test(id||''))throw Error('invalid topic')
    if(kind==='subtopic'&&!/^\d+$/.test(id||''))throw Error('invalid subtopic')
    const result=await news.search(term,kind==='topic'?id:null,kind==='subtopic'?Number(id):null,page,c.signal);setData(result)
    if(kind==='topic')setVersions(await news.versions(id,c.signal))
    if(kind==='subtopic')setSub(await news.subtopic(Number(id),c.signal))
   }
  })().catch(e=>{if(e.name!=='AbortError')setError('માહિતી લોડ થઈ શકી નથી. કૃપા કરીને ફરી પ્રયત્ન કરો.')}).finally(()=>{if(!c.signal.aborted){loadedPath.current=path;setLoading(false)}})
  return()=>c.abort()
 },[path,term,page,kind,id,refresh])
 const overview=versions[0]
 const indiaEvidence=current?.news_claim_evidence?.some(e=>/\bIndia(?:n)?\b|ભારત|ભારતીય/iu.test(e.quote))
 const indiaImpact=indiaEvidence&&/ભારત|ભારતીય|ઇન્ડિયા/u.test(current?.human_impact_gu||'')?current?.human_impact_gu:'આ અહેવાલ પરથી ભારત પરની ચોક્કસ અસર સ્થાપિત થતી નથી. તેના માટે પૂરતા પુરાવા ઉપલબ્ધ નથી.'
 return <div className="site"><a className="skip" href="#main-content" onClick={e=>{e.preventDefault();document.getElementById('main-content')?.focus()}}>મુખ્ય માહિતી પર જાઓ</a><header className="site-header"><div className="header-inner"><a className="brand" href="#/"><span className="brand-mark">સ</span><span>સમજ <b>AI</b><small>દુનિયાના સમાચાર, સરળ ગુજરાતી સમજ</small></span></a><span className="header-note"><Globe2 size={16}/> વૈશ્વિક સમાચાર · ગુજરાતી</span></div></header>
 <div className="topic-nav"><nav aria-label="છ મુખ્ય વિષયો"><a href="#/" aria-current={!kind?'page':undefined}>બધા સમાચાર</a><a href="#/radar" aria-current={kind==='radar'?'page':undefined}>વર્લ્ડ રડાર</a><a href="#/future" aria-current={kind==='future'?'page':undefined}>આગામી ઘટનાઓ</a><a href="#/opportunities" aria-current={kind==='opportunities'?'page':undefined}>તકોના સંકેતો</a>{topics.map(t=><a key={t.slug} href={url('topic',t.slug)} aria-current={topic?.slug===t.slug?'page':undefined}>{t.name_gu}</a>)}</nav></div>
 <main className="page" id="main-content" tabIndex={-1}>
 {(freshness||statusError)&&<aside className="freshness" role="status"><strong>{statusError||freshness&&Date.now()-Date.parse(freshness.checked_at)>15*60000?'હાલની અપડેટ સ્થિતિ ચકાસી શકાઈ નથી. લેખની પ્રકાશન તારીખ જુઓ.':freshness?.message_gu}</strong>{freshness&&<><span>છેલ્લું પ્રકાશન: {freshness.last_publication?date(freshness.last_publication):'હજી ઉપલબ્ધ નથી'}</span><small>છેલ્લી સમાચાર તપાસ: {freshness.last_collection?date(freshness.last_collection):'ઉપલબ્ધ નથી'}{freshness.collection_state==='stale'?' · સમાચાર સંગ્રહમાં વિલંબ છે':''}{freshness.analysis_state==='stale'?' · નવા વિશ્લેષણમાં વિલંબ છે':''}</small></>}</aside>}
 {kind==='radar'?<WorldRadar refresh={refresh}/>:kind==='future'?<FutureWatch refresh={refresh}/>:kind==='opportunities'?<OpportunityRadar refresh={refresh}/>:error?<div role="alert" className="empty"><p>{error}</p><button onClick={()=>window.location.reload()}>ફરી પ્રયત્ન કરો</button></div>:loading&&loadedPath.current!==path?<div role="status" className="loading">સ્ત્રોત આધારિત સમાચાર લોડ થઈ રહ્યા છે…</div>:kind==='article'?current?<article className="story-page"><a className="back-link" href="#/"><ArrowLeft size={16}/> સમાચાર પર પાછા</a><span className="eyebrow">{label[current.evidence_state]||'સ્ત્રોતનો અહેવાલ'}</span><h1>{current.title_gu}</h1><p className="story-lead">{current.description_gu}</p><div className="story-times"><span>સ્ત્રોત: {date(current.source_published_at)}</span><span>પ્રકાશન: {date(current.published_at)}</span></div><a className="source-link" href={safeLink(current.original_url)} target="_blank" rel="noopener noreferrer"><ExternalLink size={15}/>{current.news_sources?.name||'મૂળ પ્રકાશક'} · મૂળ સમાચાર</a>
 <p className="source-note">{current.evidence_state==='legacy_attributed'?'આ જૂનો લેખ એક સ્ત્રોત પરથી તૈયાર થયો હતો. સ્વતંત્ર પુષ્ટિ થયેલી નથી.':'સત્તાવાર જાહેરાતને તે સંસ્થા અથવા કંપનીનો અહેવાલ તરીકે વાંચો. AI ભાષા અને પુરાવાની તપાસ સ્વતંત્ર માનવીય fact-check નથી.'}</p>
 <section className="explain-block"><div><h2>શું બન્યું?</h2><p>{current.overview_gu||current.description_gu}</p></div></section>
 <details className="deep-analysis" open={current.selection_outcome==='major'}><summary>વિગતવાર સમજ અને શક્ય અસરો</summary>{[['આવું કેમ બન્યું?','ઉપલબ્ધ કારણો અને પૃષ્ઠભૂમિ',current.why_gu],['ભારત પર શું અસર થઈ શકે?','પુરાવા મુજબની શક્ય અસરો',indiaImpact],['આગળ શું ધ્યાનમાં રાખવું?','આગામી માહિતી અને અનિશ્ચિતતા',current.outlook_gu]].map(([h,l,p])=><section className="explain-block" key={h}><div><span className="eyebrow">{l}</span><h2>{h}</h2><p>{p||'આ મુદ્દે પૂરતી વિશ્વસનીય માહિતી ઉપલબ્ધ નથી.'}</p></div></section>)}
 <ChainReaction article={current}/>
 </details>
 <section className="sources"><h2>સ્રોત અને ચકાસણી</h2><p className="muted">મૂળ જાહેર લખાણ પરથી Samaj AI દ્વારા તૈયાર કરાયેલ ગુજરાતી સારાંશ અને વિશ્લેષણ. આ સ્રોતનું અધિકૃત ભાષાંતર નથી; મૂળ લખાણ માટે નીચેની લિંક્સ જુઓ.</p>{current.original_title&&<p className="original-title" lang="en">{current.original_title}</p>}{current.news_claim_evidence?.length?current.news_claim_evidence.map(e=><div key={e.id}><span className="eyebrow">દાવો {e.claim_index+1} · {label[e.claim_kind]}</span><p lang="en">{e.claim_text}</p>{e.quote&&<blockquote lang="en">{e.quote}</blockquote>}<small>ચકાસણી: {date(e.checked_at)}</small><a href={safeLink(e.evidence_url)} target="_blank" rel="noopener noreferrer">{e.publisher} <ExternalLink size={13}/></a>{safeLink(e.evidence_url).startsWith('https://www.gov.uk/')&&<small>Contains public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank" rel="noopener noreferrer">Open Government Licence v3.0</a>.</small>}{safeLink(e.evidence_url).startsWith('https://ec.europa.eu/commission/presscorner/')&&<small>© European Union · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a> · ગુજરાતી સારાંશ: Samaj AI</small>}</div>):<p>મૂળ સમાચારની લિંક ઉપર આપેલી છે. સ્વતંત્ર corroboration નોંધાયેલ નથી.</p>}</section>
 <DevelopingStories articleId={current.id}/>
 {related.length>0&&<section><h2>પહેલાં શું થયું? સંબંધિત સમાચાર</h2><p className="muted">દરેક અહેવાલ તેની મૂળ તારીખ પ્રમાણે વાંચો. જૂની માહિતી હાલની સ્થિતિનો પુરાવો નથી.</p><Cards articles={related} topics={topics}/></section>}
 </article>:<Empty>આ લેખ ઉપલબ્ધ નથી અથવા પ્રકાશનમાંથી પાછો ખેંચાયો છે.</Empty>:<>
 <div className="page-intro"><span className="eyebrow">{topic?'વિષયની સમજ':sub?'સમાચારમાંથી ઊભો થયેલો વિષય':'મહત્વના સમાચાર · સાચા સ્ત્રોત'}</span><h1>{topic?.name_gu||sub?.name_gu||'દુનિયામાં શું બદલાયું?'}</h1><p>{sub?.summary_gu||'શું થયું, પહેલાં શું હતું અને હવે શું બદલાયું — સરળ ગુજરાતી ભાષામાં, પુરાવા સાથે.'}</p></div>
 {topic&&<section className="topic-overview"><div className="section-title"><h2>હાલની સ્થિતિ અને બદલાવ</h2>{overview&&<small>આવૃત્તિ {overview.version}</small>}</div>{overview?<><p className="overview-lead">{overview.summary_gu}</p><span className="muted">છેલ્લો મહત્વનો ફેરફાર: {date(overview.created_at)}</span><details><summary>અગાઉની સ્થિતિ અને પુરાવાની સમયરેખા</summary><ol className="timeline">{overview.developments.map(d=><li key={d.article_id}><time>{date(d.source_date)}</time><a href={url('article',d.article_id)}>{d.summary}</a><a className="source-link" href={safeLink(d.source_url)} target="_blank" rel="noopener noreferrer">મૂળ સ્ત્રોત ↗</a></li>)}</ol>{versions.length>1&&<div className="version-list"><h3>Overviewનો ઇતિહાસ</h3>{versions.slice(1).map(v=><details key={v.id}><summary>આવૃત્તિ {v.version} · {date(v.created_at)}</summary><p>{v.summary_gu}</p>{v.developments.map(d=><p key={d.article_id}><a href={url('article',d.article_id)}>{d.summary}</a></p>)}</details>)}</div>}</details></>:<p className="muted">હાલ વિશ્વસનીય overview બનાવવા પૂરતા ચકાસેલા પુરાવા ઉપલબ્ધ નથી. નીચેના અહેવાલો તેમની attribution સાથે વાંચી શકો છો.</p>}</section>}
 {topic&&<TopicChanges versions={versions} topic={topic.slug}/>}
 <form className="search-form" onSubmit={e=>{e.preventDefault();setTerm(query.trim());setPage(0)}}><label className="search"><Search size={19}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Microsoft, NVIDIA, Gold, China અથવા ગુજરાતી શબ્દ…" aria-label="સમગ્ર પ્રકાશિત databaseમાં શોધો"/></label><button type="submit">શોધો</button></form>
 {data.subtopics.length>0&&<section className="subtopic-section"><h2>{term?'મળતા વિષયો':'સમાચારમાંથી ઊભા થતા વિષયો'}</h2><div className="subtopic-grid">{data.subtopics.map(s=><a href={url('subtopic',s.id)} key={s.id}><span>{s.name_gu}</span><ArrowRight size={17}/></a>)}</div></section>}
 {loading&&<p role="status" className="muted">શોધનાં પરિણામો લોડ થઈ રહ્યા છે…</p>}
 <div className="section-title"><h2>{term?`“${term}” માટે પરિણામો`:'તાજેતરના મહત્વના સમાચાર'}</h2><span>{data.total} લેખ</span></div>
 {data.articles.length?<Cards articles={data.articles} topics={topics}/>:<Empty>{term?'આ શોધ માટે વિશ્વસનીય પ્રકાશિત સમાચાર મળ્યા નથી. બીજો શબ્દ અજમાવો.':'આ વિષયમાં યોગ્ય સમાચાર હજી ઉપલબ્ધ નથી. નવા પુરાવા મળતાં અહીં અપડેટ થશે.'}</Empty>}
 {data.total>20&&<div className="pagination"><button disabled={page===0} onClick={()=>setPage(p=>p-1)}>પાછળ</button><span>પાનું {page+1} / {Math.ceil(data.total/20)}</span><button disabled={(page+1)*20>=data.total} onClick={()=>setPage(p=>p+1)}>આગળ</button></div>}
 </>}
 <footer className="site-footer"><a href="/legal.html">લાઇસન્સ અને સ્રોત</a><span>સમજ AI · મહત્વના વૈશ્વિક સમાચાર સરળ ગુજરાતીમાં</span><span><Clock size={13}/> દૈનિક આવૃત્તિ 7:00 AM IST · યોગ્ય નવા પુરાવા મળતાં અપડેટ</span></footer>
 </main></div>
}
