export type Quality='low'|'balanced'|'high';
export interface WalkSettings {version:1;volume:number;muted:boolean;sensitivity:number;quality:Quality}
export const SETTINGS_KEY='vladikavkaz:settings:v1';
export const DEFAULT_SETTINGS:Readonly<WalkSettings>=Object.freeze({version:1,volume:.8,muted:false,sensitivity:1,quality:'balanced'});
type StorageLike=Pick<Storage,'getItem'|'setItem'>;
export function parseSettings(raw:string|null):WalkSettings|null {
  if(!raw)return null;
  try{const v=JSON.parse(raw);if(v.version!==1||typeof v.volume!=='number'||!Number.isFinite(v.volume)||v.volume<0||v.volume>1||typeof v.muted!=='boolean'||typeof v.sensitivity!=='number'||!Number.isFinite(v.sensitivity)||v.sensitivity<.4||v.sensitivity>1.8||!['low','balanced','high'].includes(v.quality))return null;return{version:1,volume:v.volume,muted:v.muted,sensitivity:v.sensitivity,quality:v.quality};}catch{return null;}
}
export class WalkSettingsStore {
  value:WalkSettings={...DEFAULT_SETTINGS};available=true;
  private storage:StorageLike|null;private lastGood:string|null=null;private listeners=new Set<()=>void>();
  constructor(storage:StorageLike|null){this.storage=storage;if(!storage){this.available=false;return;}try{const primary=storage.getItem(SETTINGS_KEY),backup=storage.getItem(SETTINGS_KEY+':backup');const valid=parseSettings(primary)??parseSettings(backup);if(valid){this.value=valid;this.lastGood=JSON.stringify(valid);}}catch{this.available=false;}}
  subscribe(listener:()=>void){this.listeners.add(listener);return()=>this.listeners.delete(listener);}
  update(patch:Partial<WalkSettings>,persist=true){const value=parseSettings(JSON.stringify({...this.value,...patch}));if(!value)return;this.value=value;if(persist&&this.storage){try{if(this.lastGood)this.storage.setItem(SETTINGS_KEY+':backup',this.lastGood);const raw=JSON.stringify(value);this.storage.setItem(SETTINGS_KEY,raw);this.lastGood=raw;}catch{this.available=false;}}this.listeners.forEach(f=>f());}
  reset(){this.update({...DEFAULT_SETTINGS});}
}
export function qualityProfile(quality:Quality,dpr:number){return{pixelRatio:quality==='low'?Math.min(dpr,1)*.8:Math.min(dpr,quality==='high'?2:1.5),shadows:quality!=='low',shadowSize:quality==='high'?4096:2048};}
export function volumeGain(volume:number){return volume<=0?0:10**((-40*(1-Math.min(1,volume)))/20);}
