import type { Article } from './intelligenceApi'
export type OpportunityCategory='learning'|'technology'|'employment'|'business'
export type OpportunitySignal={articleId:number;category:OpportunityCategory;title:string;summary:string;sourceDate:string;claim:string;claimKind:string;publisher:string;sourceUrl:string}
export function opportunitySignals(articles:Article[],now?:number):OpportunitySignal[]|null
