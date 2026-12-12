import type { Article,SearchResult } from './intelligenceApi'
import type { ReviewedClaim } from './claimReview.mjs'
export type NewsAnswer={articleId:number;title:string;summary:string;sourceDate:string;publicationDate:string;originalUrl:string;claims:ReviewedClaim[]}
export type AskResult={state:'invalid'|'empty'|'ready';answers:NewsAnswer[]}
export function questionTerms(question:string):string[]
export function findNewsAnswers(question:string,options:{search:(term:string,signal?:AbortSignal)=>Promise<SearchResult>;article:(id:number,signal?:AbortSignal)=>Promise<Article|null>;signal?:AbortSignal;now?:number}):Promise<AskResult>
export function refreshNewsAnswers(question:string,ids:number[],options:{article:(id:number,signal?:AbortSignal)=>Promise<Article|null>;signal?:AbortSignal;now?:number}):Promise<AskResult>
