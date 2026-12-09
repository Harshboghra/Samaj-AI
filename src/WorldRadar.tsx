import {useEffect,useState} from 'react'
import {Radar,ArrowRight,ExternalLink} from 'lucide-react'
import {radarVersions} from './services/intelligenceApi'
import {loadRadar,RADAR_TOPICS,type RadarCard} from './services/worldRadar.mjs'

const date=(s:string)=>new Date(s).toLocaleString('gu-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST'

export function WorldRadar({refresh}:{refresh:number}){
 const [cards,setCards]=useState<RadarCard[]|null>(null)
 const [loading,setLoading]=useState(true)
 const [retry,setRetry]=useState(0)
 useEffect(()=>{
  const c=new AbortController()
  setLoading(true)
  // Drop previous content on refresh so withdrawn evidence is not retained on API failure.
  setCards(null)
  loadRadar(radarVersions,c.signal).then(rows=>{if(!c.signal.aborted)setCards(rows)})
   .catch(()=>{if(!c.signal.aborted)setCards(RADAR_TOPICS.map(t=>({...t,state:'unavailable'})))})
   .finally(()=>{if(!c.signal.aborted)setLoading(false)})
  return()=>c.abort()
 },[refresh,retry])
 return <section className="world-radar" aria-label="વર્લ્ડ રડાર" aria-busy={loading}>
  <div className="section-title"><h1><Radar size={22} aria-hidden="true"/> વર્લ્ડ રડાર</h1>
   <button type="button" disabled={loading} onClick={()=>setRetry(n=>n+1)}>ફરી તપાસો</button></div>
  <p className="muted">છ વિષયોની છેલ્લી ઉપલબ્ધ પુરાવા આધારિત નોંધ. આ લાઇવ બજારભાવ, જોખમનો સ્કોર કે સંપૂર્ણ વિશ્વની સ્થિતિ નથી.</p>
  {loading&&<p role="status" className="muted">પ્રકાશિત આવૃત્તિઓ તપાસી રહ્યા છીએ…</p>}
  <div className="radar-grid">{RADAR_TOPICS.map(topic=>{
   const card=cards?.find(t=>t.slug===topic.slug)
   return <article className="radar-card" key={topic.slug}>
    <h3><a href={'#/topic/'+topic.slug}>{topic.name} <ArrowRight size={15}/></a></h3>
    {!card?<p className="muted">તપાસ ચાલુ છે…</p>:card.state==='ready'?<>
     <span className="change-tag">{card.olderSnapshot?'આવૃત્તિ 48 કલાકથી જૂની છે':'તાજેતરની ઉપલબ્ધ આવૃત્તિ'}</span>
     <p>{card.latestEntry.summary}</p>
     <small>મૂળ અહેવાલ: {date(card.latestEntry.sourceDate)}</small>
     <small>આવૃત્તિ {card.version}: {date(card.updatedAt)}</small>
     <small>{card.changeCount===null?'સતત બે આવૃત્તિની સરખામણી ઉપલબ્ધ નથી':`છેલ્લી આવૃત્તિ પછી નવી/બદલાયેલી નોંધ: ${card.changeCount}`}</small>
     <div className="change-links"><a href={'#/article/'+card.latestEntry.articleId}>સમાચાર વાંચો</a>
      <a href={card.latestEntry.sourceUrl} target="_blank" rel="noopener noreferrer">મૂળ સ્ત્રોત <ExternalLink size={13}/></a></div>
    </>:<p className="muted">{card.state==='empty'?'હજી પ્રકાશિત પુરાવા આધારિત આવૃત્તિ નથી.':'આ વિષયની આવૃત્તિ હાલમાં ચકાસી શકાઈ નથી.'}</p>}
   </article>
  })}</div>
 </section>
}
