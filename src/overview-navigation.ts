export const WALK_START_IDS=['square','mira','park','river'] as const;
export type WalkStartId=typeof WALK_START_IDS[number];
export function walkStart(search:string):WalkStartId|null {const value=new URLSearchParams(search).get('start');return WALK_START_IDS.includes(value as WalkStartId)?value as WalkStartId:null;}
export function overviewPlace(search:string):WalkStartId {const value=new URLSearchParams(search).get('place');return WALK_START_IDS.includes(value as WalkStartId)?value as WalkStartId:'square';}
export function walkUrl(place:WalkStartId){return `./?start=${encodeURIComponent(place)}`;}
export function overviewUrl(place:WalkStartId){return `./overview.html?place=${encodeURIComponent(place)}`;}
