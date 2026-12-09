import {useState} from 'react'
import {ArrowRight,ChevronDown} from 'lucide-react'
import {chains} from './data/supplyChains'
import type {Article} from './data/news'
import './supplyChains.css'

export function SupplyChainExplorer({article}:{article?:Article|null}){
 const [chosen,setChosen]=useState('technology')
 if(article&&!article.chainImpacts?.length)return <p className="supply-caution">આ સમાચારથી ભારતની સપ્લાય ચેઈન પર સીધી અસરનું પૂરતું આધાર મળ્યું નથી.</p>
 const map=chains.find(c=>c.key===(article?.chainImpacts?.[0]?.chainKey||chosen))||chains[0]
 return <section className="supply-explorer">
  {!article&&<div className="supply-picker"><label htmlFor="chain-picker">શું સમજવું છે?</label><span><select id="chain-picker" value={chosen} onChange={e=>setChosen(e.target.value)}>
   {chains.map(c=><option value={c.key} key={c.key}>{c.title}</option>)}
  </select><ChevronDown size={16}/></span></div>}
  <div className="supply-heading">
   <h2>{map.icon} {map.title}</h2>
   <p>{article?'આ ચેઈન સામાન્ય રીતે કેવી રીતે ચાલે છે તે જુઓ. દરેક સ્ટેજ પર આ સમાચારની અસર સાબિત થઈ છે એવો અર્થ નથી.':'ઉત્પાદન શરૂ થાય ત્યાંથી તમારા હાથ સુધીનો રસ્તો.'}</p>
  </div>
  <div className="supply-steps">{map.stages.map((step,index)=><div className="supply-stage" key={index}>
    <span className="step-dot">{index+1}</span><div><strong>{step.name}</strong><p>{step.description}</p></div>
    {index<map.stages.length-1&&<ArrowRight className="step-arrow" size={17}/>}
   </div>)}</div>
  {article&&article.chainImpacts&&article.chainImpacts.length>0&&<div className="supply-results">
   <h3>આ સમાચારથી શું અસર થઈ શકે?</h3>
   {article.chainImpacts.map((impact,i)=><div key={i}><b>{impact.affectedStage}</b><p>{impact.pathway}</p><p>તમારા પર શક્ય અસર: {impact.consumerEffect}</p></div>)}
   <small>આ AI દ્વારા સૂચવેલા સંભવિત સંબંધો છે; ચકાસેલી ઘટનાઓ નથી.</small>
  </div>}
  {article&&<p className="supply-caution">આ સામાન્ય સપ્લાય ચેઈનનો નકશો છે. ચોક્કસ સમાચાર માટે વિશ્વસનીય સ્ત્રોત અને વધારાની ચકાસણી જરૂરી છે.</p>}
 </section>
}

