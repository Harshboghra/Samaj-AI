import {useEffect,useRef,useState} from 'react'
import {createClient} from '@supabase/supabase-js'
import type {User,SupabaseClient} from '@supabase/supabase-js'
import './admin.css'
import {safeSource} from './services/intelligenceApi'
const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const client=url&&key?createClient(url,key):null
const emptyEvidence={url:'',publisher:'',type:'independent',summary:''}
type Client=SupabaseClient
type News={id:number;original_title:string;original_url:string;title_gu:string;description_gu:string;overview_gu:string;why_gu:string;human_impact_gu:string;outlook_gu:string;category:string;analysis_status:string;verification_status:string}
export default function Admin(){
 if(!client)return <main className="admin-login"><h1>સંપાદકીય પ્રવેશ ઉપલબ્ધ નથી</h1><p>આ આવૃત્તિમાં સંપાદકીય સેવા ગોઠવેલી નથી.</p><a href="/">સમાચાર પર પાછા જાઓ</a></main>
 return <Session db={client}/>
}
function Session({db}:{db:Client}){
 const [user,setUser]=useState<User|null|undefined>(undefined)
 useEffect(()=>{
  const {data}=db.auth.onAuthStateChange((_event,session)=>setUser(session?.user??null))
  return ()=>data.subscription.unsubscribe()
 },[db])
 if(user===undefined)return <main role="status">સંપાદકીય પ્રવેશ તપાસી રહ્યા છીએ…</main>
 return <Workspace key={user?.id??'signed-out'} db={db} user={user}/>
}
function Workspace({db,user}:{db:Client;user:User|null}){
 const [email,setEmail]=useState(''),[password,setPassword]=useState('')
 const [checkFailed,setCheckFailed]=useState(false)
 const [isEditor,setIsEditor]=useState<boolean|null>(null)
 const [requestStatus,setRequestStatus]=useState<'pending'|'rejected'|null>(null)
 const [requestBusy,setRequestBusy]=useState(false)
 const [rows,setRows]=useState<News[]>([]),[selected,setSelected]=useState<News|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const [savedEvidence,setSavedEvidence]=useState<{id:number;publisher_name:string;evidence_url:string;evidence_type:string;summary:string}[]>([])
 const [evidence,setEvidence]=useState(emptyEvidence),[notes,setNotes]=useState('')
 const checking=useRef<AbortController|null>(null)
 const generation=useRef(0)
 const evidenceRequest=useRef(0)
 function clearDraft(){
  evidenceRequest.current++
  setSelected(null);setSavedEvidence([]);setEvidence(emptyEvidence);setNotes('')
 }
 async function load(){
  if(!user||!isEditor)return
  const current=++generation.current
  setBusy(true);setError('')
  const {data,error}=await db.rpc('news_admin_queue')
   .select('id,original_title,original_url,title_gu,description_gu,overview_gu,why_gu,human_impact_gu,outlook_gu,category,analysis_status,verification_status')
  if(current!==generation.current)return
  setBusy(false)
  const next:News[]=error?[]:data||[]
  setRows(next)
  if(error||!next.some(n=>n.id===selected?.id))clearDraft()
  if(error)setError('Unable to load the editor queue. Check your access and try again.')
 }
 // Workspace is keyed by account. Refreshing a token for the same user
 // must not discard unsaved text or issue a second queue request.
 const userId=user?.id
 useEffect(()=>{
  if(!userId){setIsEditor(false);return}
  const check=async()=>{
   checking.current?.abort()
   const controller=new AbortController()
   checking.current=controller
   const timer=setTimeout(()=>controller.abort(),12000)
   try{
    const {data,error}=await db.from('news_admin_members').select('user_id').eq('user_id',userId)
     .abortSignal(controller.signal).maybeSingle()
    if(checking.current!==controller)return
    if(error||controller.signal.aborted||data?.user_id!==userId){
     generation.current++;setRows([]);clearDraft();setBusy(false);setIsEditor(false)
     setCheckFailed(Boolean(error)||controller.signal.aborted);setError('')
    }else{setCheckFailed(false);setIsEditor(true)}
   }finally{clearTimeout(timer)}
  }
  const recheck=()=>{if(!document.hidden)void check()}
  void check()
  document.addEventListener('visibilitychange',recheck)
  const interval=setInterval(recheck,60000)
  return ()=>{
   clearInterval(interval);document.removeEventListener('visibilitychange',recheck)
   checking.current?.abort();checking.current=null;generation.current++;evidenceRequest.current++
  }
 },[db,userId])
 useEffect(()=>{if(userId&&isEditor)void load()},[userId,isEditor])
 async function readEvidence(articleId:number){
  const current=++evidenceRequest.current
  const {data,error}=await db.from('news_evidence').select('id,publisher_name,evidence_url,evidence_type,summary').eq('article_id',articleId)
  if(current!==evidenceRequest.current)return
  setSavedEvidence(error?[]:data||[])
  if(error)setError('Unable to load saved evidence.')
 }
 useEffect(()=>{
  setSavedEvidence([])
  if(selected&&isEditor)void readEvidence(selected.id)
  return()=>{evidenceRequest.current++}
 },[selected?.id,isEditor])
 async function requestAccess(){if(!user)return;setRequestBusy(true);setError('');const {error}=await db.from('news_admin_access_requests').insert({user_id:user.id});setRequestBusy(false);if(error){setError(error.code==='23505'?'An editor access request is already recorded.':'Unable to request access. Please try again.')}else setRequestStatus('pending')}
 useEffect(()=>{if(!user||isEditor!==false||checkFailed)return;let active=true;db.from('news_admin_access_requests').select('status').eq('user_id',user.id).maybeSingle().then(({data})=>{if(active)setRequestStatus(data?.status||null)});return()=>{active=false}},[userId,isEditor,checkFailed])
 async function login(e:React.FormEvent){e.preventDefault();setError('');const {error}=await db.auth.signInWithPassword({email,password});setPassword('');if(error)setError('Unable to sign in. Check your email and password or try again later.')}
 async function save(){
  if(!selected||busy)return
  const current=generation.current
  setBusy(true)
  const {data,error}=await db.rpc('news_admin_edit',{p_id:selected.id,p_title:selected.title_gu,p_description:selected.description_gu,p_overview:selected.overview_gu,p_why:selected.why_gu,p_impact:selected.human_impact_gu,p_outlook:selected.outlook_gu})
  if(current!==generation.current)return
  setBusy(false)
  if(error||data!==true){setError('Changes were not saved. Check the draft and your editor access.');return}
  setRows(rows.map(n=>n.id===selected.id?selected:n))
  setError('Saved Gujarati changes. Edited text requires a new quality check before automatic publication.')
 }
 async function addEvidence(){
  if(!selected||busy)return
  const link=safeSource(evidence.url.trim())
  if(!link||evidence.publisher.trim().length<3||evidence.summary.trim().length<20){
   setError('Use a valid HTTPS source, publisher name and at least 20 characters of verified facts.');return
  }
  const current=generation.current
  setBusy(true);setError('')
  const {data,error}=await db.rpc('news_admin_add_evidence',{p_id:selected.id,p_url:link,p_publisher:evidence.publisher.trim(),p_type:evidence.type,p_summary:evidence.summary.trim()})
  if(current!==generation.current)return
  if(error||data!==true)setError('Evidence could not be recorded. Check the source and your access.')
  else{setEvidence(emptyEvidence);await readEvidence(selected.id)}
  setBusy(false)
 }
 const stored=rows.find(n=>n.id===selected?.id)
 const unsaved=selected&&stored&&(['title_gu','description_gu','overview_gu','why_gu','human_impact_gu','outlook_gu'] as const)
  .some(k=>selected[k]!==stored[k])
 async function decide(decision:string){
  if(!selected||busy||unsaved)return
  const current=generation.current
  setBusy(true)
  const {data,error}=await db.rpc('news_admin_decide',{p_id:selected.id,p_decision:decision,p_notes:notes,p_verification:decision==='approved'?(savedEvidence.some(x=>x.evidence_type==='official')?'official':'cross_checked'):null})
  if(current!==generation.current)return
  setBusy(false)
  if(error||data!==decision){setError('Decision not recorded. Check the draft, supporting evidence and review notes.');return}
  clearDraft();await load()
 }
 const input=(label:string,key:keyof News,multiline=false)=><label>{label}{multiline?<textarea rows={4} lang="gu" disabled={busy} value={String(selected?.[key]||'')} onChange={e=>setSelected(s=>s?{...s,[key]:e.target.value}:s)}/>:<input lang="gu" disabled={busy} value={String(selected?.[key]||'')} onChange={e=>setSelected(s=>s?{...s,[key]:e.target.value}:s)}/>}</label>
 return <div className="admin-root" lang="en"><header><a href="/">← Samaj AI</a><b>Editorial Dashboard</b><a lang="gu" href="/legal.html">લાઇસન્સ અને સ્રોત</a>{user&&<button onClick={async()=>{
  checking.current?.abort();checking.current=null
  generation.current++;setRows([]);clearDraft();setIsEditor(null)
  const {error}=await db.auth.signOut()
  if(error){setIsEditor(false);setError('Sign out could not be confirmed. Please try again.')}
 }}>Sign out</button>}</header>
 {!user?<form className="admin-login" onSubmit={login}><h1>Editor Login</h1><p>Authorized editors only. Use your existing Supabase account.</p><label>Email<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><button>Log in</button></form>:isEditor===null?<main><p role="status">Checking editor access…</p></main>:checkFailed?<main className="admin-login"><h1 role="alert">Unable to check editor permissions.</h1><button onClick={()=>window.location.reload()}>Check again</button></main>:!isEditor?<main className="admin-login"><h1>Access restricted</h1><p>Your account is signed in, but it has not been granted News Editor access. You can request editor permission below. Your request does not provide access until approved by a project administrator.</p>{requestStatus?<p>Request status: <strong>{requestStatus}</strong></p>:<button disabled={requestBusy} onClick={requestAccess}>{requestBusy?'Submitting…':'Request Editor Access'}</button>}</main>:<main><div className="admin-layout"><section><h1>Review Queue</h1><p>{user.email} · Private drafts</p><button onClick={load} disabled={busy}>Refresh</button>{rows.map(n=><button className="admin-item" key={n.id} disabled={busy} onClick={()=>{if(selected?.id===n.id)return;setSelected({...n});setSavedEvidence([]);setEvidence(emptyEvidence);setNotes('');setError('')}}><small>#{n.id} · {n.category} · {n.analysis_status}</small><strong lang={n.title_gu?'gu':undefined}>{n.title_gu||n.original_title}</strong></button>)}</section>
 <section>{selected?<><h2>Review Article #{selected.id}</h2><p><a href={safeSource(selected.original_url)} target="_blank" rel="noopener noreferrer">Original publisher ↗</a></p>{input('Gujarati headline','title_gu')}{input('Summary','description_gu',true)}{input('Overview','overview_gu',true)}{input('Why it matters','why_gu',true)}{input('Human impact','human_impact_gu',true)}{input('Outlook','outlook_gu',true)}<button disabled={busy} onClick={save}>Save Gujarati changes</button>
 <h3>Independent evidence</h3>{savedEvidence.length>0?<ul>{savedEvidence.map(e=><li key={e.id}><a href={safeSource(e.evidence_url)} target="_blank" rel="noopener noreferrer">{e.publisher_name}</a> · {e.evidence_type}<p>{e.summary}</p></li>)}</ul>:<p>No supporting evidence saved yet.</p>}<label>Source URL<input placeholder="https://" value={evidence.url} onChange={e=>setEvidence(s=>({...s,url:e.target.value}))}/></label><label>Publisher<input value={evidence.publisher} onChange={e=>setEvidence(s=>({...s,publisher:e.target.value}))}/></label><label>Evidence type<select value={evidence.type} onChange={e=>setEvidence(s=>({...s,type:e.target.value}))}><option value="independent">Independent report</option><option value="official">Official source</option></select></label><label>Verified facts<textarea value={evidence.summary} onChange={e=>setEvidence(s=>({...s,summary:e.target.value}))}/></label><button disabled={busy} onClick={addEvidence}>Record evidence</button><h3>Editorial decision</h3>{unsaved&&<p role="status">Save your edits before recording a decision.</p>}<label>Review notes (20+ characters)<textarea value={notes} onChange={e=>setNotes(e.target.value)}/></label><p>Approval requires a saved evidence record and manual fact-check. The database rejects incomplete approval.</p><button disabled={busy||!!unsaved||savedEvidence.length===0||notes.trim().length<20} title={savedEvidence.length===0?'Record supporting evidence before approval':'Approval requires manual source verification'} onClick={()=>decide('approved')}>Approve</button> <button disabled={busy||!!unsaved||notes.trim().length<20} onClick={()=>decide('needs_changes')}>Needs changes</button> <button disabled={busy||!!unsaved||notes.trim().length<20} onClick={()=>decide('rejected')}>Reject</button></>:<p>Select a draft article to review.</p>}</section></div></main>}
 {error&&<div role="status" className="admin-status">{error}</div>}</div>
}