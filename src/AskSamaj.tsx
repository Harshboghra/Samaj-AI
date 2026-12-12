import {useEffect,useRef,useState} from 'react'
import {Search,ExternalLink} from 'lucide-react'
import {search,article} from './services/intelligenceApi'
import {findNewsAnswers,refreshNewsAnswers,questionTerms,type AskResult} from './services/askSamaj.mjs'
const date=(s:string)=>new Date(s).toLocaleString('gu-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST'
export function AskSamaj({refresh}:{refresh:number}){
 const [question,setQuestion]=useState('')
 const [result,setResult]=useState<AskResult|null>(null)
 const [submitted,setSubmitted]=useState('')
 const [loading,setLoading]=useState(false)
 const [error,setError]=useState(false)
 const request=useRef<AbortController|null>(null)
 useEffect(()=>()=>request.current?.abort(),[])
 const lastRefresh=useRef(refresh)
 useEffect(()=>{
  if(lastRefresh.current===refresh)return
  lastRefresh.current=refresh
  if(loading||result?.state!=='ready')return
  const c=new AbortController()
  request.current?.abort();request.current=c
  const ids=result.answers.map(a=>a.articleId)
  setResult(null);setLoading(true)
  refreshNewsAnswers(submitted,ids,{article,signal:c.signal})
   .then(value=>{if(!c.signal.aborted)setResult(value)})
   .catch(()=>{if(!c.signal.aborted)setError(true)})
   .finally(()=>{if(!c.signal.aborted)setLoading(false)})
 },[refresh,result,submitted,loading])
 const run=async()=>{
  if(request.current&&!request.current.signal.aborted&&loading)return
  request.current?.abort()
  setResult(null);setError(false);setSubmitted(question.trim())
  if(!questionTerms(question).length){setResult({state:'invalid',answers:[]});return}
  const c=new AbortController();request.current=c;setLoading(true)
  try{
   const value=await findNewsAnswers(question,{search:(q,signal)=>search(q,null,null,0,signal),article,signal:c.signal})
   if(!c.signal.aborted)setResult(value)
  }catch{if(!c.signal.aborted)setError(true)}
  finally{if(!c.signal.aborted)setLoading(false)}
 }
 const clear=()=>{request.current?.abort();setLoading(false);setResult(null);setError(false);setSubmitted('');setQuestion('')}
 return <section className="ask-samaj" aria-label="સમજ AIને પૂછો" aria-busy={loading}>
  <h1><Search size={22} aria-hidden="true"/> Ask Samaj AI · સમાચાર વિશે પૂછો</h1>
  <p className="muted">Beta: પ્રકાશિત ગુજરાતી સારાંશ અને મૂળ પુરાવા શોધવાની સેવા. આ નવો AI જનરેટ કરેલો જવાબ કે લાઇવ વેબ શોધ નથી.</p>
  <form className="search-form ask-form" onSubmit={e=>{e.preventDefault();void run()}}>
   <label className="search"><Search size={19}/><input value={question} onChange={e=>setQuestion(e.target.value)} maxLength={120} readOnly={loading} enterKeyHint="search" aria-label="સમાચારનો પ્રશ્ન કે વિષય" placeholder="ઉદાહરણ: NVIDIA વિશે શું થયું?"/></label>
   <button type="submit" disabled={loading||!question.trim()}>શોધો</button>
   <button type="button" onClick={clear}>સાફ કરો</button>
  </form>
  <p className="muted">એકથી ત્રણ મુખ્ય શબ્દો વાપરો. પાસવર્ડ, API key કે ખાનગી માહિતી ન લખો. શોધના શબ્દો સમાચાર APIને મોકલાય છે; આ પેજ પ્રશ્નનો ઇતિહાસ સંગ્રહતું નથી.</p>
  {loading?<p role="status">સંબંધિત પ્રકાશિત પુરાવા શોધી રહ્યા છીએ…</p>:error?<p role="alert">માહિતી હાલ ચકાસી શકાઈ નથી. ફરી શોધો.</p>:result?.state==='invalid'?<p role="status">એકથી ત્રણ સ્પષ્ટ વિષયના શબ્દો સાથે ફરી પૂછો.</p>:result?.state==='empty'?<p role="status">પૂરતા મેળ ખાતા પ્રકાશિત પુરાવા મળ્યા નથી. આનો અર્થ ઘટના બની નથી એવો નથી.</p>:result?.state==='ready'?<>
   <h2>“{submitted}” માટે સંબંધિત અહેવાલો</h2>
   <p className="muted">આ ઉપલબ્ધ અહેવાલો છે, પ્રશ્નના સંપૂર્ણ અથવા સ્વતંત્ર રીતે ચકાસેલા જવાબની ખાતરી નથી. મૂળ તારીખો જુઓ અને તાજી માહિતી માટે ફરી શોધો.</p>
   {result.answers.map(answer=><article className="radar-card" key={answer.articleId}>
    <h3><a href={'#/article/'+answer.articleId}>{answer.title}</a></h3>
    <p>{answer.summary}</p><small>મૂળ અહેવાલ: {date(answer.sourceDate)}</small>
    <details><summary>આધારરૂપ દાવા અને સ્ત્રોત</summary>
     <ol className="change-list">{answer.claims.map(claim=><li key={claim.index}>
      <span className="change-tag">{claim.state==='corroborated'?'સંગ્રહિત સ્વતંત્ર પુરાવાથી સમર્થિત':'સ્ત્રોતનો દાવો'}</span>
      <p lang="en">{claim.text}</p><div className="change-links">{claim.sources.map((s,i)=><a key={i} href={s.url} target="_blank" rel="noopener noreferrer">{s.publisher} <ExternalLink size={13}/></a>)}</div>
     </li>)}</ol>
    </details>
    <div className="change-links"><a href={'#/article/'+answer.articleId}>સમગ્ર સમાચાર વાંચો</a><a href={answer.originalUrl} target="_blank" rel="noopener noreferrer">મૂળ અહેવાલ <ExternalLink size={13}/></a></div>
   </article>)}
  </>:null}
 </section>
}
