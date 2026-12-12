import type { Overview } from './intelligenceApi';
export type TopicChange = {articleId:number;summary:string;sourceUrl:string;sourceDate:string;
  changeKind:string|null;type:'added'|'revised'};
export type TopicComparison = {latestVersion:number;previousVersion:number;latestAt:string;previousAt:string;changes:TopicChange[]};
export function compareTopicVersions(versions:Overview[],topic:string,now?:number):TopicComparison|null;
