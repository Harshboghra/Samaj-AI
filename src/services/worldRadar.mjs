import { compareTopicVersions } from './topicChanges.mjs';

export const RADAR_TOPICS = Object.freeze([
  {slug:'commodities',name:'સોનું, ચાંદી અને કોમોડિટીઝ'},
  {slug:'ai-technology',name:'AI અને ટેકનોલોજી'},
  {slug:'companies-jobs',name:'મોટી કંપનીઓ, નોકરી અને છટણી'},
  {slug:'education-skills',name:'શિક્ષણ અને ભવિષ્યની કુશળતા'},
  {slug:'economy-finance',name:'વૈશ્વિક અર્થતંત્ર, ડોલર અને નાણાં'},
  {slug:'countries-trade',name:'દેશો, વેપાર અને મોટા નિર્ણયો'}
].map(Object.freeze));

function sourceLink(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}
function validTime(value, now) {
  return typeof value === 'string' && value.trim() !== '' &&
    Number.isFinite(Date.parse(value)) && Date.parse(value) <= now;
}

export function summarizeRadarTopic(slug, snapshots, now = Date.now()) {
  if (!RADAR_TOPICS.some(t=>t.slug===slug) || !Array.isArray(snapshots) || !Number.isFinite(now)) {
    return {state:'unavailable'};
  }
  if (!snapshots.length) return {state:'empty'};
  if (snapshots.some(v=>!v || v.topic_slug!==slug || !Number.isSafeInteger(v.version) ||
      v.version<1 || !validTime(v.created_at,now))) return {state:'unavailable'};
  const sorted=[...snapshots].sort((a,b)=>b.version-a.version);
  if (new Set(sorted.map(v=>v.version)).size!==sorted.length) return {state:'unavailable'};
  const latest=sorted[0];
  if (!Array.isArray(latest.developments) || !latest.developments.length ||
      typeof latest.summary_gu!=='string' || !latest.summary_gu.trim()) return {state:'unavailable'};
  const ids=new Set();
  const entries=[];
  for (const d of latest.developments) {
    if (!d || !Number.isSafeInteger(d.article_id) || d.article_id<1 || ids.has(d.article_id) ||
        typeof d.summary!=='string' || !d.summary.trim() ||
        !validTime(d.source_date,Date.parse(latest.created_at)) || !sourceLink(d.source_url)) {
      return {state:'unavailable'};
    }
    ids.add(d.article_id);
    entries.push({articleId:d.article_id,summary:d.summary.trim(),
      sourceDate:d.source_date,sourceUrl:sourceLink(d.source_url)});
  }
  entries.sort((a,b)=>Date.parse(b.sourceDate)-Date.parse(a.sourceDate)||b.articleId-a.articleId);
  const comparison=compareTopicVersions(sorted,slug,now);
  return {state:'ready',version:latest.version,updatedAt:latest.created_at,
    olderSnapshot:now-Date.parse(latest.created_at)>48*3600000,
    latestEntry:entries[0],changeCount:comparison?comparison.changes.length:null};
}

// Each topic is independently resolved; one unavailable topic does not hide others.
export async function loadRadar(fetchVersions, signal, now=Date.now()) {
  return Promise.all(RADAR_TOPICS.map(async topic=>{
    try {
      const snapshots=await fetchVersions(topic.slug,signal);
      return {...topic,...summarizeRadarTopic(topic.slug,snapshots,now)};
    } catch(error) {
      if(signal?.aborted || error?.name==='AbortError') throw error;
      return {...topic,state:'unavailable'};
    }
  }));
}
