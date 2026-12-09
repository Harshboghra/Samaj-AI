import type {Article} from './intelligenceApi'
export type ClaimSource={url:string;publisher:string;quote:string;origin:string;type:'primary'|'independent';checkedAt:string}
export type ReviewedClaim={index:number;state:'corroborated'|'attributed'|'unavailable';text:string|null;sources:ClaimSource[]}
export function reviewClaims(article:Article,now?:number):ReviewedClaim[]
