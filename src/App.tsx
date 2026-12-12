import {lazy,Suspense,useEffect,useRef,useState} from 'react'
import {Menu,Search,ArrowRight,ArrowLeft,ExternalLink,BookOpen,Clock,Globe2} from 'lucide-react'
import * as news from './services/intelligenceApi'
import type {Article,Topic,Subtopic,Overview,SearchResult} from './services/intelligenceApi'
import {RADAR_TOPICS} from './services/worldRadar.mjs'
import {safeSource} from './services/intelligenceApi'
const TruthVsClaim = lazy(() => import('./TruthVsClaim').then(m => ({default:m.TruthVsClaim})))
const DevelopingStories = lazy(() => import('./DevelopingStories').then(m => ({default:m.DevelopingStories})))
const ChainReaction = lazy(() => import('./ChainReaction').then(m => ({default:m.ChainReaction})))
const TopicChanges = lazy(() => import('./TopicChanges').then(m => ({default:m.TopicChanges})))
const WorldRadar = lazy(() => import('./WorldRadar').then(m => ({default:m.WorldRadar})))
const FutureWatch = lazy(() => import('./FutureWatch').then(m => ({default:m.FutureWatch})))
const OpportunityRadar = lazy(() => import('./OpportunityRadar').then(m => ({default:m.OpportunityRadar})))
const AskSamaj = lazy(() => import('./AskSamaj').then(m => ({default:m.AskSamaj})))
const defaultTopics:Topic[]=RADAR_TOPICS.map(({name,slug},i)=>({slug,name_gu:name,name_en:'',position:i+1}))
const pageNames:Record<string,string>={radar:'વર્લ્ડ રડાર',future:'આગામી ઘટનાઓ',opportunities:'તકોના સંકેતો',ask:'સમજ AIને પૂછો',article:'અહેવાલ'}
const label:Record<string,string>={legacy_attributed:'જૂનો લેખ · એક સ્ત્રોતનો અહેવાલ',primary_document:'સત્તાવાર સ્ત્રોતનો અહેવાલ',corroborated:'સ્વતંત્ર સ્ત્રોતો સાથે પુષ્ટિ',analysis:'વિશ્લેષણ',hypothesis:'સંભાવના',attributed_report:'સ્ત્રોતનો અહેવાલ',confirmed_fact:'પુષ્ટિ થયેલી હકીકત'}
const date=(s:string)=>s?new Date(s).toLocaleString('gu-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST':'તારીખ ઉપલબ્ધ નથી'
const route=()=>window.location.hash.slice(1)||'/'
const url=(kind:string,id:string|number)=>`#/${kind}/${id}`
function Cards({articles,topics}:{articles:Article[];topics:Topic[]}){return <div className="story-list">{articles.map(a=><article className="story-card" key={a.id}><div className="card-main"><div className="card-meta"><span>{a.selection_outcome==='major'?'મહત્વના સમાચાર':'ટૂંકો અહેવાલ'}</span><time>{date(a.source_published_at)}</time></div><a className="card-title" href={url('article',a.id)}>{a.title_gu}</a><p>{a.description_gu}</p><div className="card-bottom"><div className="tags">{a.main_topics.map(t=><a key={t} href={url('topic',t)}>{topics.find(x=>x.slug===t)?.name_gu||t}</a>)}</div><a className="read-link" href={url('article',a.id)}>વધુ સમજો <ArrowRight size={15}/></a></div><small className="evidence-label">{label[a.evidence_state]||'સ્ત્રોતનો અહેવાલ'}</small></div></article>)}</div>}
function Empty({children}:{children:React.ReactNode}){return <div className="empty"><BookOpen size={26}/><p>{children}</p></div>}
export default function App(){
 const [path,setPath]=useState(route),[topics,setTopics]=useState<Topic[]>(defaultTopics),[query,setQuery]=useState(''),[term,setTerm]=useState(''),[page,setPage]=useState(0)
 const [data,setData]=useState<SearchResult>({articles:[],total:0,subtopics:[]}),[current,setCurrent]=useState<Article|null>(null),[related,setRelated]=useState<Article[]>([]),[sub,setSub]=useState<Subtopic|null>(null),[versions,setVersions]=useState<Overview[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
 const [freshness,setFreshness]=useState<news.UpdateStatus|null>(null),[statusError,setStatusError]=useState(false),[refresh,setRefresh]=useState(0)
 useEffect(()=>{
  let active:AbortController|null=null
  const update=(revalidate:boolean)=>{
   if(document.hidden)return
   active?.abort()
   const c=new AbortController();active=c
   news.updateStatus(c.signal).then(s=>{if(!c.signal.aborted){setFreshness(s);setStatusError(!s)}})
    .catch(()=>{if(!c.signal.aborted){setFreshness(null);setStatusError(true)}})
   if(revalidate)setRefresh(v=>v+1)
  }
  const recheck=()=>update(true)
  update(false);const timer=setInterval(recheck,60000)
  document.addEventListener('visibilitychange',recheck)
  return()=>{clearInterval(timer);active?.abort();document.removeEventListener('visibilitychange',recheck)}
 },[])
 const [expanded,setExpanded]=useState(false)
 const [historyError,setHistoryError]=useState(false)
 const [snapshotStatus,setSnapshotStatus]=useState<'loading'|'ready'|'error'>('loading')
 const [snapshotRetry,setSnapshotRetry]=useState(0)
 const menuButton=useRef<HTMLButtonElement>(null)
 const nav=useRef<HTMLElement>(null)
 const loadedPath=useRef<string|null>(null)
 const [,kind,id]=path.split('/'),topic=kind==='topic'?topics.find(t=>t.slug===id):undefined
 const feature=['radar','future','opportunities','ask'].includes(kind)
 const positiveId=/^[0-9]+$/.test(id||'')&&Number.isSafeInteger(Number(id))&&Number(id)>0
 const list=path==='/'||(kind==='topic'&&RADAR_TOPICS.some(t=>t.slug===id))||(kind==='subtopic'&&positiveId)
 const validRoute=path==='/'||(path==='/'+kind&&feature)||(path===`/${kind}/${id}`&&(list||(kind==='article'&&positiveId)))
 useEffect(()=>{const f=()=>{setExpanded(false);setPath(route());setQuery('');setTerm('');setPage(0);document.getElementById('main-content')?.focus({preventScroll:true});window.scrollTo(0,0)};window.addEventListener('hashchange',f);return()=>window.removeEventListener('hashchange',f)},[])
 useEffect(()=>{const c=new AbortController();news.topics(c.signal).then(rows=>{
   if(!c.signal.aborted&&rows.length===defaultTopics.length&&defaultTopics.every(t=>rows.some(r=>r.slug===t.slug&&r.name_gu?.trim())))setTopics(rows)
  }).catch(()=>{/* Navigation uses the six built-in Gujarati topic names when offline. */});return()=>c.abort()},[])
 useEffect(()=>{
  const active=nav.current?.querySelector<HTMLElement>('[aria-current="page"]')
  if(!expanded&&active&&nav.current&&nav.current.scrollWidth>nav.current.clientWidth){
   nav.current.scrollLeft=active.offsetLeft-(nav.current.clientWidth-active.offsetWidth)/2
  }
 },[path,expanded,topics])
 useEffect(()=>{
  const name=validRoute?(topic?.name_gu||sub?.name_gu||current?.title_gu||pageNames[kind]):'આ પાનું મળ્યું નથી'
  document.title=name?name+' · સમજ AI':'સમજ AI · ગુજરાતી સમાચાર'
 },[validRoute,topic,sub,current,kind])
 useEffect(()=>{const t=setTimeout(()=>{setTerm(query.trim());setPage(0)},300);return()=>clearTimeout(t)},[query])
 // Snapshots are optional. Keep the article list and retry independent.
 useEffect(()=>{
  setVersions([]);setSnapshotStatus('loading')
  if(!validRoute||kind!=='topic')return
  const c=new AbortController()
  news.versions(id,c.signal).then(rows=>{
   if(!c.signal.aborted){setVersions(rows);setSnapshotStatus('ready')}
  }).catch(()=>{if(!c.signal.aborted)setSnapshotStatus('error')})
  return()=>c.abort()
 },[validRoute,kind,id,refresh,snapshotRetry])
 useEffect(()=>{
  const c=new AbortController();setLoading(true);setError('')
  // Revalidate rather than retaining a potentially withdrawn article or snapshot.
  setCurrent(null);setSub(null);setRelated([]);setHistoryError(false)
  setData({articles:[],total:0,subtopics:[]})
  ;(async()=>{
   if(!validRoute||feature)return
   if(kind==='article'){
    const a=await news.article(Number(id),c.signal)
    if(c.signal.aborted)return
    setCurrent(a)
    // Optional history must neither delay nor hide the published article.
    if(a)void news.history(a.id,c.signal)
      .then(rows=>{if(!c.signal.aborted)setRelated(rows)})
      .catch(()=>{if(!c.signal.aborted)setHistoryError(true)})
   }else{
    const [result,s]=await Promise.all([
     news.search(term,kind==='topic'?id:null,kind==='subtopic'?Number(id):null,page,c.signal),
     kind==='subtopic'?news.subtopic(Number(id),c.signal):Promise.resolve(null)
    ])
    if(!c.signal.aborted){
     if(page>0&&!result.articles.length&&page*20>=result.total){setPage(Math.max(0,Math.ceil(result.total/20)-1));return}
     if(kind==='subtopic'&&!s){setError('આ વિષય ઉપલબ્ધ નથી.');return}
     setData(result);setSub(s)
    }
   }
  })().catch(()=>{if(!c.signal.aborted)setError('માહિતી લોડ થઈ શકી નથી. કૃપા કરીને ફરી પ્રયત્ન કરો.')})
   .finally(()=>{if(!c.signal.aborted){loadedPath.current=path;setLoading(false)}})
  return()=>c.abort()
 },[path,term,page,kind,id,refresh,validRoute,feature])
 const changePage=(next:number)=>{
  setPage(next)
  document.getElementById('main-content')?.focus({preventScroll:true})
  window.scrollTo(0,0)
 }
 const overview=versions[0]
 const indiaEvidence=current?.news_claim_evidence?.some(e=>/\bIndia(?:n)?\b|ભારત|ભારતીય/iu.test(e.quote))
 const indiaImpact=indiaEvidence&&/ભારત|ભારતીય|ઇન્ડિયા/u.test(current?.human_impact_gu||'')?current?.human_impact_gu:'આ અહેવાલ પરથી ભારત પરની ચોક્કસ અસર સ્થાપિત થતી નથી. તેના માટે પૂરતા પુરાવા ઉપલબ્ધ નથી.'
 return <div className="site"><a className="skip" href="#main-content" onClick={e=>{e.preventDefault();document.getElementById('main-content')?.focus()}}>મુખ્ય માહિતી પર જાઓ</a><header className="site-header"><div className="header-inner"><a className="brand" href="#/"><span className="brand-mark">સ</span><span>સમજ <b>AI</b><small>દુનિયાના સમાચાર, સરળ ગુજરાતી સમજ</small></span></a><span className="header-note"><Globe2 size={16}/> વૈશ્વિક સમાચાર · ગુજરાતી</span></div></header>
 <div className="topic-nav" onKeyDown={e=>{
  if(expanded&&e.key==='Escape'){e.preventDefault();setExpanded(false);menuButton.current?.focus()}
 }}>
 <button type="button" className="nav-toggle" ref={menuButton} aria-controls="page-links" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>
  <Menu size={18} aria-hidden="true"/>{expanded?'ઓછું બતાવો':'બધાં પાનાં'}
 </button>
 <nav id="page-links" ref={nav} className={expanded?'expanded':''} aria-label="મુખ્ય નેવિગેશન અને છ વિષયો"><a href="#/" aria-current={!kind?'page':undefined}>બધા સમાચાર</a><a href="#/radar" aria-current={kind==='radar'?'page':undefined}>વર્લ્ડ રડાર</a><a href="#/future" aria-current={kind==='future'?'page':undefined}>આગામી ઘટનાઓ</a><a href="#/opportunities" aria-current={kind==='opportunities'?'page':undefined}>તકોના સંકેતો</a><a href="#/ask" aria-current={kind==='ask'?'page':undefined}>સમજ AIને પૂછો</a>{topics.map(t=><a key={t.slug} href={url('topic',t.slug)} aria-current={topic?.slug===t.slug?'page':undefined}>{t.name_gu}</a>)}</nav></div>
 <main className="page" id="main-content" tabIndex={-1}>
 {(freshness||statusError)&&<aside className="freshness" role="status"><strong>{statusError||freshness&&Date.now()-Date.parse(freshness.checked_at)>15*60000?'હાલની અપડેટ સ્થિતિ ચકાસી શકાઈ નથી. લેખની પ્રકાશન તારીખ જુઓ.':freshness?.message_gu}</strong>{freshness&&<><span>છેલ્લું પ્રકાશન: {freshness.last_publication?date(freshness.last_publication):'હજી ઉપલબ્ધ નથી'}</span><small>છેલ્લી સમાચાર તપાસ: {freshness.last_collection?date(freshness.last_collection):'ઉપલબ્ધ નથી'}{freshness.collection_state==='stale'?' · સમાચાર સંગ્રહમાં વિલંબ છે':''}{freshness.analysis_state==='stale'?' · નવા વિશ્લેષણમાં વિલંબ છે':''}</small></>}</aside>}
 {validRoute&&list&&<form className="search-form" onSubmit={e=>{e.preventDefault();setTerm(query.trim());setPage(0)}}><label className="search"><Search size={19}/><input type="search" maxLength={120} enterKeyHint="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Microsoft, NVIDIA, Gold, China અથવા ગુજરાતી શબ્દ…" aria-label="પ્રકાશિત સમાચારમાં શોધો"/></label><button type="submit">શોધો</button></form>}
 <Suspense fallback={<div className="loading" role="status">પાનું લોડ થઈ રહ્યું છે…</div>}>
 {!validRoute?<div className="empty" role="alert"><h1>આ પાનું મળ્યું નથી</h1><a href="#/">બધા સમાચાર જુઓ</a></div>:kind==='radar'?<WorldRadar refresh={refresh}/>:kind==='future'?<FutureWatch refresh={refresh}/>:kind==='opportunities'?<OpportunityRadar refresh={refresh}/>:kind==='ask'?<AskSamaj refresh={refresh}/>:error?<div role="alert" className="empty"><p>{error}</p><button onClick={()=>setRefresh(v=>v+1)}>ફરી પ્રયત્ન કરો</button></div>:(loading||loadedPath.current!==path)?<div role="status" className="loading">સ્ત્રોત આધારિત સમાચાર લોડ થઈ રહ્યા છે…</div>:kind==='article'?current?<article className="story-page"><a className="back-link" href="#/"><ArrowLeft size={16}/> સમાચાર પર પાછા</a><span className="eyebrow">{label[current.evidence_state]||'સ્ત્રોતનો અહેવાલ'}</span><h1>{current.title_gu}</h1><p className="story-lead">{current.description_gu}</p><div className="story-times"><span>સ્ત્રોત: {date(current.source_published_at)}</span><span>પ્રકાશન: {date(current.published_at)}</span></div>{safeSource(current.original_url)&&<a className="source-link" href={safeSource(current.original_url)} target="_blank" rel="noopener noreferrer"><ExternalLink size={15}/>{current.news_sources?.name||'મૂળ પ્રકાશક'} · મૂળ સમાચાર</a>}
 <p className="source-note">{current.evidence_state==='legacy_attributed'?'આ જૂનો લેખ એક સ્ત્રોત પરથી તૈયાર થયો હતો. સ્વતંત્ર પુષ્ટિ થયેલી નથી.':'સત્તાવાર જાહેરાતને તે સંસ્થા અથવા કંપનીનો અહેવાલ તરીકે વાંચો. AI ભાષા અને પુરાવાની તપાસ સ્વતંત્ર માનવીય fact-check નથી.'}</p>
 <section className="explain-block"><div><h2>શું બન્યું?</h2><p>{current.overview_gu||current.description_gu}</p></div></section>
 <details className="deep-analysis" open={current.selection_outcome==='major'}><summary>વિગતવાર સમજ અને શક્ય અસરો</summary>{[['આવું કેમ બન્યું?','ઉપલબ્ધ કારણો અને પૃષ્ઠભૂમિ',current.why_gu],['ભારત પર શું અસર થઈ શકે?','પુરાવા મુજબની શક્ય અસરો',indiaImpact],['આગળ શું ધ્યાનમાં રાખવું?','આગામી માહિતી અને અનિશ્ચિતતા',current.outlook_gu]].map(([h,l,p])=><section className="explain-block" key={h}><div><span className="eyebrow">{l}</span><h2>{h}</h2><p>{p||'આ મુદ્દે પૂરતી વિશ્વસનીય માહિતી ઉપલબ્ધ નથી.'}</p></div></section>)}
 <Suspense fallback={<p role="status">શક્ય અસરો લોડ થઈ રહી છે…</p>}><ChainReaction article={current}/></Suspense>
 </details>
 <Suspense fallback={<p role="status">પુરાવા લોડ થઈ રહ્યા છે…</p>}>
 <TruthVsClaim article={current}/>
 <DevelopingStories articleId={current.id}/>
 </Suspense>
 {historyError&&<p className="muted" role="status">સંબંધિત સમાચાર હાલ ઉપલબ્ધ નથી.</p>}
 {related.length>0&&<section><h2>પહેલાં શું થયું? સંબંધિત સમાચાર</h2><p className="muted">દરેક અહેવાલ તેની મૂળ તારીખ પ્રમાણે વાંચો. જૂની માહિતી હાલની સ્થિતિનો પુરાવો નથી.</p><Cards articles={related} topics={topics}/></section>}
 </article>:<Empty>આ લેખ ઉપલબ્ધ નથી અથવા પ્રકાશનમાંથી પાછો ખેંચાયો છે.</Empty>:<>
 <div className="page-intro"><span className="eyebrow">{topic?'વિષયની સમજ':sub?'સમાચારમાંથી ઊભો થયેલો વિષય':'મહત્વના સમાચાર · સાચા સ્ત્રોત'}</span><h1>{topic?.name_gu||sub?.name_gu||'દુનિયામાં શું બદલાયું?'}</h1><p>{sub?.summary_gu||'શું થયું, પહેલાં શું હતું અને હવે શું બદલાયું — સરળ ગુજરાતી ભાષામાં, પુરાવા સાથે.'}</p></div>
 {topic&&snapshotStatus==='loading'&&<p role="status">વિષયની સમયરેખા લોડ થઈ રહી છે…</p>}
 {topic&&snapshotStatus==='error'&&<div className="snapshot-error"><p role="status">સમયરેખા હાલ ઉપલબ્ધ નથી. નીચેના અહેવાલો વાંચી શકો છો.</p><button onClick={()=>setSnapshotRetry(v=>v+1)}>સમયરેખા ફરી મેળવો</button></div>}
 {topic&&snapshotStatus==='ready'&&<section className="topic-overview"><div className="section-title"><h2>હાલની સ્થિતિ અને બદલાવ</h2>{overview&&<small>આવૃત્તિ {overview.version}</small>}</div>{overview?<><p className="overview-lead">{overview.summary_gu}</p><span className="muted">છેલ્લો મહત્વનો ફેરફાર: {date(overview.created_at)}</span><details><summary>અગાઉની સ્થિતિ અને પુરાવાની સમયરેખા</summary><ol className="timeline">{overview.developments.map(d=><li key={d.article_id}><time>{date(d.source_date)}</time><a href={url('article',d.article_id)}>{d.summary}</a>{safeSource(d.source_url)&&<a className="source-link" href={safeSource(d.source_url)} target="_blank" rel="noopener noreferrer">મૂળ સ્ત્રોત ↗</a>}</li>)}</ol>{versions.length>1&&<div className="version-list"><h3>Overviewનો ઇતિહાસ</h3>{versions.slice(1).map(v=><details key={v.id}><summary>આવૃત્તિ {v.version} · {date(v.created_at)}</summary><p>{v.summary_gu}</p>{v.developments.map(d=><p key={d.article_id}><a href={url('article',d.article_id)}>{d.summary}</a></p>)}</details>)}</div>}</details></>:<p className="muted">હાલ વિશ્વસનીય overview બનાવવા પૂરતા ચકાસેલા પુરાવા ઉપલબ્ધ નથી. નીચેના અહેવાલો તેમની attribution સાથે વાંચી શકો છો.</p>}</section>}
 {topic&&snapshotStatus==='ready'&&<Suspense fallback={<p role="status">વિષયના ફેરફાર લોડ થઈ રહ્યા છે…</p>}><TopicChanges versions={versions} topic={topic.slug}/></Suspense>}
 {data.subtopics.length>0&&<section className="subtopic-section"><h2>{term?'મળતા વિષયો':'સમાચારમાંથી ઊભા થતા વિષયો'}</h2><div className="subtopic-grid">{data.subtopics.map(s=><a href={url('subtopic',s.id)} key={s.id}><span>{s.name_gu}</span><ArrowRight size={17}/></a>)}</div></section>}
 <div className="section-title"><h2>{term?`“${term}” માટે પરિણામો`:'તાજેતરના મહત્વના સમાચાર'}</h2><span role="status">{data.total} લેખ</span></div>
 {data.articles.length?<Cards articles={data.articles} topics={topics}/>:<Empty>{term?'આ શોધ માટે વિશ્વસનીય પ્રકાશિત સમાચાર મળ્યા નથી. બીજો શબ્દ અજમાવો.':'આ વિષયમાં યોગ્ય સમાચાર હજી ઉપલબ્ધ નથી. નવા પુરાવા મળતાં અહીં અપડેટ થશે.'}</Empty>}
 {data.total>20&&<div className="pagination"><button disabled={page===0} onClick={()=>changePage(page-1)}>પાછળ</button><span>પાનું {page+1} / {Math.ceil(data.total/20)}</span><button disabled={(page+1)*20>=data.total} onClick={()=>changePage(page+1)}>આગળ</button></div>}
 </>}
 </Suspense>
 <footer className="site-footer"><a href="/legal.html">લાઇસન્સ અને સ્રોત</a><span>સમજ AI · મહત્વના વૈશ્વિક સમાચાર સરળ ગુજરાતીમાં</span><span><Clock size={13}/> દૈનિક આવૃત્તિ 7:00 AM IST · યોગ્ય નવા પુરાવા મળતાં અપડેટ</span></footer>
 </main></div>
}
