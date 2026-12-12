// Date-only calendar. Never infer an event from a news timestamp or free text.
export function istDay(now=Date.now()){
 if(!Number.isFinite(now))return null;
 const shifted=new Date(now+330*60000);
 return Number.isFinite(shifted.getTime())?shifted.toISOString().slice(0,10):null;
}
function dateValue(s){
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;
 const n=Date.parse(s+'T00:00:00Z');
 return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s?n:null;
}
export function upcomingEvents(rows,now=Date.now()){
 if(!Array.isArray(rows)||rows.length>50)return null;
 const today=dateValue(istDay(now));if(today===null)return null;
 const seen=new Set(),out=[];
 for(const row of rows){
  if(!row||!Number.isSafeInteger(row.article_id)||row.article_id<1||
     typeof row.title_gu!=='string'||!row.title_gu.trim()||
     typeof row.publisher!=='string'||!row.publisher.trim()||
     typeof row.claim_text!=='string'||!row.claim_text.trim()||
     typeof row.source_published_at!=='string'||!Number.isFinite(Date.parse(row.source_published_at))||
     Date.parse(row.source_published_at)>now)return null;
  const day=dateValue(row.event_date);if(day===null)return null;
  let source;try{source=new URL(row.evidence_url)}catch{return null}
  if(source.protocol!=='https:'||source.username||source.password)return null;
  const key=row.article_id+':'+row.event_date;if(seen.has(key))return null;seen.add(key);
  if(day<today||day>today+90*86400000)continue;
  out.push({...row,evidence_url:source.href});
 }
 return out.sort((a,b)=>a.event_date.localeCompare(b.event_date)||a.article_id-b.article_id);
}
