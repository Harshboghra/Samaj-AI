import type { Article, Category } from '../data/news'
type NewsRow = {
 id:number; category:Category; title_gu:string;description_gu:string;overview_gu:string;
 why_gu:string;human_impact_gu:string;outlook_gu:string;tags:string[];
 reading_minutes:number;tone:Article['tone'];source_published_at:string|null;
 original_url:string;verification_status:string;supply_chain_analysis?:Article['chainImpacts'];
 news_connections:{category:string;title_gu:string;explanation_gu:string}[]|null
}
export async function getPublishedArticles():Promise<Article[]> {
 const url=import.meta.env.VITE_SUPABASE_URL
 const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
 if(!url || !key) throw new Error('Supabase public settings are not configured')
 const endpoint=new URL('/rest/v1/news_articles',url)
 endpoint.searchParams.set('select','id,category,title_gu,description_gu,overview_gu,why_gu,human_impact_gu,outlook_gu,tags,reading_minutes,tone,source_published_at,original_url,verification_status,supply_chain_analysis,news_connections(category,title_gu,explanation_gu)')
 endpoint.searchParams.set('status','eq.published')
 endpoint.searchParams.set('order','published_at.desc')
 endpoint.searchParams.set('limit','100')
 const response=await fetch(endpoint,{headers:{apikey:key,Accept:'application/json'}})
 if(!response.ok) throw new Error('News API returned '+response.status)
 const rows:NewsRow[]=await response.json()
 return rows.map(row=>({
  id:row.id,category:row.category,title:row.title_gu,description:row.description_gu,
  overview:row.overview_gu,why:row.why_gu,humanImpact:row.human_impact_gu,
  outlook:row.outlook_gu,tags:row.tags||[],readingMinutes:row.reading_minutes,
  time:row.source_published_at?new Date(row.source_published_at).toLocaleDateString('gu-IN'):'તારીખ ઉપલબ્ધ નથી',
  tone:row.tone,sourceUrl:row.original_url,verificationStatus:row.verification_status,chainImpacts:row.supply_chain_analysis||[],
  connections:(row.news_connections||[]).map(c=>({category:c.category,title:c.title_gu,explanation:c.explanation_gu}))
 }))
}

