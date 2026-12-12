import {useEffect,useState} from 'react'
import {Lightbulb,ExternalLink} from 'lucide-react'
import {opportunityArticles} from './services/intelligenceApi'
import {opportunitySignals,type OpportunitySignal,type OpportunityCategory} from './services/opportunityRadar.mjs'
const labels:Record<OpportunityCategory,string>={learning:'શિક્ષણ અને નવી કુશળતા',technology:'ટેકનોલોજી અને સંશોધન',employment:'રોજગારીમાં બદલાવ',business:'વ્યવસાય અને સપ્લાયર સંકેતો'}
const date=(s:string)=>new Date(s).toLocaleString('gu-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST'
export function OpportunityRadar({refresh}:{refresh:number}){
 const [rows,setRows]=useState<OpportunitySignal[]|null>(null)
 const [loading,setLoading]=useState(true)
 const [retry,setRetry]=useState(0)
 const [filter,setFilter]=useState<OpportunityCategory|'all'>('all')
 useEffect(()=>{
  const c=new AbortController();setRows(null);setLoading(true)
  opportunityArticles(c.signal).then(value=>{if(!c.signal.aborted)setRows(opportunitySignals(value))})
   .catch(()=>{if(!c.signal.aborted)setRows(null)})
   .finally(()=>{if(!c.signal.aborted)setLoading(false)})
  return()=>c.abort()
 },[refresh,retry])
 const visible=rows?.filter(row=>filter==='all'||row.category===filter)
 return <section className="opportunity-radar" aria-label="તકોના સંકેતો" aria-busy={loading}>
  <div className="section-title"><h1><Lightbulb size={22} aria-hidden="true"/> Opportunity Radar · તકોના સંકેતો</h1>
   <button type="button" disabled={loading} onClick={()=>setRetry(n=>n+1)}>ફરી તપાસો</button></div>
  <p className="muted">છેલ્લા 30 દિવસના વધુમાં વધુ 30 તાજેતરના યોગ્ય અહેવાલોમાં પુરાવા સાથે ઉલ્લેખિત વિષયો. નોકરી ઉપલબ્ધ હોવાનો દાવો, વ્યક્તિગત રોકાણ સલાહ કે આવકની ખાતરી નથી. ઉલ્લેખ નકારાત્મક બદલાવ વિશે પણ હોઈ શકે છે.</p>
  <label className="opportunity-filter">વિષય પસંદ કરો <select value={filter} onChange={e=>setFilter(e.target.value as OpportunityCategory|'all')}>
   <option value="all">બધા સંકેતો</option>{Object.entries(labels).map(([key,name])=><option value={key} key={key}>{name}</option>)}
  </select></label>
  {loading?<p role="status" className="muted">પ્રકાશિત પુરાવા તપાસી રહ્યા છીએ…</p>:rows===null?<p role="status">સંકેતો હાલ ચકાસી શકાયા નથી.</p>:!visible?.length?<p>પસંદ કરેલા વિષયમાં પૂરતા સંગ્રહિત પુરાવા ધરાવતો સંકેત મળ્યો નથી.</p>:<div className="radar-grid">{visible.map(row=><article className="radar-card" key={row.articleId+':'+row.category}>
   <span className="change-tag">{labels[row.category]}</span>
   <h2><a href={'#/article/'+row.articleId}>{row.title}</a></h2><p>{row.summary}</p>
   <small>મૂળ અહેવાલ: {date(row.sourceDate)}</small>
   <details><summary>આધારરૂપ દાવો</summary><p lang="en">{row.claim}</p><small>{row.claimKind==='confirmed_fact'?'સંગ્રહિત પુષ્ટિ થયેલો દાવો':'સ્ત્રોતનો અહેવાલ'}</small></details>
   <div className="change-links"><a href={'#/article/'+row.articleId}>સમાચાર વાંચો</a><a href={row.sourceUrl} target="_blank" rel="noopener noreferrer">{row.publisher} · મૂળ પુરાવો <ExternalLink size={13}/></a></div>
  </article>)}</div>}
 </section>
}
