import config from '../config/visual.json';
export type VisualMode='day'|'sunset'|'night';
export const VISUAL_MODES:VisualMode[]=['day','sunset','night'];
export const visualConfig=config;
export function isVisualMode(value:unknown):value is VisualMode{return VISUAL_MODES.includes(value as VisualMode);}
export function nextVisualMode(mode:VisualMode){return VISUAL_MODES[(VISUAL_MODES.indexOf(mode)+1)%3];}
