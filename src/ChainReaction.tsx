import {GitBranch,ExternalLink} from 'lucide-react'
import type {Article} from './services/intelligenceApi'
import {chainReactions} from './services/chainReaction.mjs'
const kinds={analysis:'વિશ્લેષણ · સંભવિત સંબંધ',hypothesis:'સંભાવના · પુષ્ટિ નથી',attributed_report:'સ્ત્રોતને આભારી અહેવાલ'}
export function ChainReaction({article}:{article:Article}){
 const rows=chainReactions(article)
 return <section className="chain-reaction" aria-label="સમાચારની સંભવિત અસરો">
  <h2><GitBranch size={19} aria-hidden="true"/> News Chain Reaction · સંભવિત અસરો</h2>
  <p className="muted">આ સંગ્રહિત વિશ્લેષણના સંબંધો છે. જોડાણ માત્રથી કારણ અને પરિણામ સાબિત થતા નથી. કોઈ નવી આગાહી ઉમેરવામાં આવતી નથી.</p>
  {!rows.length?<p className="muted">પૂરતા જોડાયેલા પુરાવા ધરાવતો સંબંધ ઉપલબ્ધ નથી.</p>:rows.map((r,i)=><article className="chain-edge" key={i}>
   <div className="chain-nodes"><span>{r.from}</span><span role="img" aria-label="નોંધાયેલ સંબંધ">↔</span><span>{r.to}</span></div>
   <span className="change-tag">{kinds[r.kind]}</span>
   <p>{r.explanation}</p>
   <details><summary>આધારરૂપ દાવા અને મૂળ સ્ત્રોત ({r.claims.length})</summary>
    <ol className="change-list">{r.claims.map(claim=><li key={claim.index}>
     <small className="muted">દાવો {claim.index+1} · {claim.kind==='confirmed_fact'?'પુષ્ટિ થયેલી હકીકત':'સ્ત્રોતનો અહેવાલ'}</small>
     <p lang="en">{claim.text}</p>
     <div className="change-links">{claim.links.map(link=><a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer">{link.publisher} <ExternalLink size={13}/></a>)}</div>
    </li>)}</ol>
   </details>
  </article>)}
 </section>
}
