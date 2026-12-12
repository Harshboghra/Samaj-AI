import type { Overview } from './intelligenceApi'
export type RadarTopic={slug:string;name:string}
export type RadarSummary={state:'empty'|'unavailable'}|{state:'ready';version:number;updatedAt:string;olderSnapshot:boolean;latestEntry:{articleId:number;summary:string;sourceDate:string;sourceUrl:string};changeCount:number|null}
export type RadarCard=RadarTopic & RadarSummary
export const RADAR_TOPICS:readonly RadarTopic[]
export function summarizeRadarTopic(slug:string,snapshots:Overview[],now?:number):RadarSummary
export function loadRadar(fetchVersions:(slug:string,signal?:AbortSignal)=>Promise<Overview[]>,signal?:AbortSignal,now?:number):Promise<RadarCard[]>
