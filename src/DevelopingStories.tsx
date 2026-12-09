import {useEffect,useState} from 'react'
import {ExternalLink,GitBranch} from 'lucide-react'
import {developingStories,type DevelopingStory} from './services/intelligenceApi'

const label={anchor:'મૂળ અહેવાલ',follow_up:'આગળનો અહેવાલ',correction:'સુધારો',context:'પૃષ્ઠભૂમિ'}
const date=(s:string)=>new Date(s).toLocaleString('gu-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST'
function safeSource(s:string){try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}}
export function DevelopingStories({articleId}:{articleId:number}){
 const [result,setResult]=useState<{id:number;state:'ready'|'error';stories:DevelopingStory[]}|null>(null)
 useEffect(()=>{const c=new AbortController()
  developingStories(articleId,c.signal).then(stories=>{if(!c.signal.aborted)setResult({id:articleId,state:'ready',stories})})
   .catch(()=>{if(!c.signal.aborted)setResult({id:articleId,state:'error',stories:[]})})
  return()=>c.abort()
 },[articleId])
 const current=result?.id===articleId?result:null
 return <section className="developing-stories" aria-label="સંબંધિત ઘટનાક્રમ">
  <h2><GitBranch size={19} aria-hidden="true"/> સંબંધિત ઘટનાક્રમ</h2>
  {!current?<p className="muted" role="status">ઘટનાક્રમ તપાસી રહ્યા છીએ…</p>:current.state==='error'?<p className="muted">ઘટનાક્રમ હાલ ઉપલબ્ધ નથી.</p>:!current.stories.length?<p className="muted">આ અહેવાલ માટે સમીક્ષા કરેલો ઘટનાક્રમ હજુ ઉપલબ્ધ નથી.</p>:<>
   <p className="muted">પુરાવા સાથે સંપાદકીય રીતે જોડાયેલા અહેવાલો. આ સંપૂર્ણ ઇતિહાસ કે કારણ-પરિણામની પુષ્ટિ નથી.</p>
   {current.stories.map(story=><div key={story.anchor_article_id}>
    <h3>{story.title_gu}</h3>
    <ol className="change-list">{story.entries.map(entry=>{const source=safeSource(entry.evidence_url);return <li key={entry.article_id}>
     <span className="change-tag">{label[entry.relation_kind]||'સંબંધિત અહેવાલ'}</span>
     <p>{entry.description_gu}</p><time dateTime={entry.source_date}>{date(entry.source_date)}</time>
     <div className="change-links"><a href={'#/article/'+entry.article_id}>સમાચાર વાંચો</a>{source&&<a href={source} target="_blank" rel="noopener noreferrer">{entry.publisher} · પુરાવો <ExternalLink size={13}/></a>}</div>
    </li>})}</ol>
   </div>)}
  </>}
 </section>
}
