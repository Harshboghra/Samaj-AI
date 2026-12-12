import type { Overview } from './services/intelligenceApi'
import { compareTopicVersions } from './services/topicChanges.mjs'
import { History, ExternalLink } from 'lucide-react'

const date = (s:string) => new Date(s).toLocaleString('gu-IN', {dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST'
const kinds:Record<string,string> = {new_fact:'નવી માહિતી',correction:'સુધારો',policy_change:'નીતિમાં ફેરફાર',major_decision:'મહત્વનો નિર્ણય',minor_update:'નાનો અપડેટ'}

export function TopicChanges({versions,topic}:{versions:Overview[];topic:string}){
  const result=compareTopicVersions(versions,topic)
  return <section className="topic-changes" aria-label="છેલ્લી આવૃત્તિ પછી શું બદલાયું">
    <h2><History size={19} aria-hidden="true"/> છેલ્લી આવૃત્તિ પછી શું બદલાયું?</h2>
    {!result?<p className="muted">સરખામણી માટે સતત બે વિશ્વસનીય આવૃત્તિઓ ઉપલબ્ધ નથી.</p>:<>
      <p className="muted">આવૃત્તિ {result.previousVersion} ({date(result.previousAt)}) → {result.latestVersion} ({date(result.latestAt)}).</p>
      <p className="muted">ફક્ત સંગ્રહિત પ્રકાશિત આવૃત્તિઓની સરખામણી છે. નવી નોંધ જૂની ઘટનાનો અહેવાલ પણ હોઈ શકે છે.</p>
      {result.changes.length?<ol className="change-list">{result.changes.map(item=><li key={item.articleId}>
        <span className="change-tag">{item.type==='added'?'આવૃત્તિમાં નવી નોંધ':'આવૃત્તિની નોંધ બદલાઈ'}</span>
        {item.changeKind&&<small className="muted"> · નોંધાયેલ પ્રકાર: {kinds[item.changeKind]}</small>}
        <p>{item.summary}</p><time dateTime={item.sourceDate}>{date(item.sourceDate)}</time>
        <div className="change-links"><a href={'#/article/'+item.articleId}>સમાચાર વાંચો</a>
          <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer">મૂળ સ્ત્રોત <ExternalLink size={13}/></a></div>
      </li>)}</ol>:<p>આ બે આવૃત્તિમાં નવી કે બદલાયેલી નોંધ મળી નથી.</p>}
      <p className="muted">ગેરહાજર નોંધને રદ થયેલી ઘટના ગણવામાં આવતી નથી. આ સ્વતંત્ર fact-check કે ઘટનાની સંપૂર્ણ સમયરેખા નથી.</p>
    </>}
  </section>
}
