import {useEffect,useState} from 'react'
import {CalendarDays,ExternalLink} from 'lucide-react'
import {futureWatch,type FutureEvent} from './services/intelligenceApi'
import {upcomingEvents} from './services/futureWatch.mjs'
const calendarDate=(s:string)=>new Date(s+'T00:00:00Z').toLocaleDateString('gu-IN',{dateStyle:'long',timeZone:'UTC'})
const sourceDate=(s:string)=>new Date(s).toLocaleString('gu-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST'
export function FutureWatch({refresh}:{refresh:number}){
 const [rows,setRows]=useState<FutureEvent[]|null>(null)
 const [loading,setLoading]=useState(true)
 const [retry,setRetry]=useState(0)
 useEffect(()=>{
  const c=new AbortController();setRows(null);setLoading(true)
  futureWatch(c.signal).then(value=>{if(!c.signal.aborted)setRows(upcomingEvents(value))})
   .catch(()=>{if(!c.signal.aborted)setRows(null)})
   .finally(()=>{if(!c.signal.aborted)setLoading(false)})
  return()=>c.abort()
 },[refresh,retry])
 return <section className="future-watch" aria-label="આગામી જાહેર ઘટનાઓ" aria-busy={loading}>
  <div className="section-title"><h2><CalendarDays size={22} aria-hidden="true"/> Future Watch · આગામી ઘટનાઓ</h2>
   <button type="button" disabled={loading} onClick={()=>setRetry(v=>v+1)}>ફરી તપાસો</button></div>
  <p className="muted">આગામી 90 દિવસની સ્ત્રોતમાં જાહેર થયેલી, સમીક્ષા કરેલી તારીખો. સમય અથવા પરિણામની આગાહી નથી. કાર્યક્રમની તારીખ બદલાઈ શકે છે.</p>
  {loading?<p role="status" className="muted">જાહેર તારીખો તપાસી રહ્યા છીએ…</p>:rows===null?<p role="status">આગામી ઘટનાઓ હાલ ચકાસી શકાઈ નથી.</p>:!rows.length?<p>હાલ સમીક્ષા કરેલી આગામી તારીખો ઉપલબ્ધ નથી.</p>:<ol className="change-list">
   {rows.map(event=><li key={event.article_id+':'+event.event_date}>
    <time className="future-date" dateTime={event.event_date}>{calendarDate(event.event_date)}</time>
    <h3><a href={'#/article/'+event.article_id}>{event.title_gu}</a></h3>
    <p className="muted" lang="en">{event.claim_text}</p>
    <small>મૂળ અહેવાલ: {sourceDate(event.source_published_at)}</small>
    <div className="change-links"><a href={event.evidence_url} target="_blank" rel="noopener noreferrer">{event.publisher} · મૂળ જાહેરાત <ExternalLink size={13}/></a></div>
   </li>)}
  </ol>}
 </section>
}
