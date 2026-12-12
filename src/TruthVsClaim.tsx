import {ShieldCheck,ExternalLink} from 'lucide-react'
import type {Article} from './services/intelligenceApi'
import {reviewClaims} from './services/claimReview.mjs'
const date=(s:string)=>new Date(s).toLocaleString('gu-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})+' IST'
const labels={corroborated:'સંગ્રહિત સ્વતંત્ર પુરાવાથી સમર્થિત',attributed:'સ્ત્રોતનો દાવો / અહેવાલ',unavailable:'પૂરતા મેળ ખાતા પુરાવા ઉપલબ્ધ નથી'}
export function TruthVsClaim({article}:{article:Article}){
 const claims=reviewClaims(article)
 return <section className="sources truth-claims" aria-label="દાવા અને પુરાવા">
  <h2><ShieldCheck size={20} aria-hidden="true"/> Truth vs Claim · દાવા અને પુરાવા</h2>
  <p className="muted">મૂળ જાહેર લખાણ પરથી Samaj AI દ્વારા તૈયાર કરાયેલ ગુજરાતી સારાંશ અને વિશ્લેષણ. આ અધિકૃત ભાષાંતર કે નવી સ્વતંત્ર fact-check નથી. પુરાવાના પ્રકાર અને સંગ્રહિત ચકાસણી અહીં અલગ દર્શાવાય છે.</p>
  {article.original_title&&<p className="original-title" lang="en">{article.original_title}</p>}
  {!claims.length?<p>મૂળ સમાચારની લિંક ઉપર આપેલી છે. અહીં અલગથી ચકાસી શકાય તેવા દાવા ઉપલબ્ધ નથી.</p>:claims.map(claim=><div key={claim.index} className="truth-claim">
   <span className="eyebrow">દાવો {claim.index+1}</span><span className="change-tag">{labels[claim.state]}</span>
   {claim.text&&<p lang="en">{claim.text}</p>}
   {claim.sources.map((s,i)=><div className="truth-source" key={i}>
    <small>{s.type==='primary'?'મૂળ સંસ્થાનો સ્ત્રોત':'સંગ્રહિત સ્વતંત્ર સ્ત્રોત'}</small>
    <blockquote lang="en">{s.quote}</blockquote>
    <small>સંગ્રહિત ચકાસણી: {date(s.checkedAt)}</small>
    <a href={s.url} target="_blank" rel="noopener noreferrer">{s.publisher} <ExternalLink size={13}/></a>
    {s.url.startsWith('https://www.gov.uk/')&&<small>Contains public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/" target="_blank" rel="noopener noreferrer">Open Government Licence v3.0</a>.</small>}
    {s.url.startsWith('https://ec.europa.eu/commission/presscorner/')&&<small>© European Union · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a> · ગુજરાતી સારાંશ: Samaj AI</small>}
   </div>)}
  </div>)}
  <p className="muted">વિગતવાર સમજ અને સંભવિત અસરો AI વિશ્લેષણ છે; તેને ચકાસેલી હકીકત કે ચોક્કસ આગાહી ન ગણવી. પુરાવા ન મળવા એ દાવો ખોટો હોવાનું પ્રમાણ નથી.</p>
 </section>
}
