import type { Article } from './intelligenceApi'
export type ChainReaction={from:string;to:string;kind:'analysis'|'hypothesis'|'attributed_report';explanation:string;claims:{index:number;text:string;kind:string;links:{url:string;publisher:string}[]}[]}
export function chainReactions(article:Article):ChainReaction[]
