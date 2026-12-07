import type { Position } from './player';

export interface TourStop {
  id:string; title:string; subtitle:string; body:string; lookFor:string; sourceUrl:string; sourceLabel:string;
  position:Position; yaw:number; pitch?:number; radius:number;
}
export interface TourLeg { from:string; to:string; points:number[][]; lengthMeters:number }
export interface TourDefinition { id:string; contentVersion:number; title:string; description:string; stops:TourStop[]; legs:TourLeg[]; totalLengthMeters:number }
export interface TourSave { schemaVersion:1; tourId:string; contentVersion:number; active:boolean; visitedIds:string[] }
export type SaveStorage = Pick<Storage,'getItem'|'setItem'>;
export const TOUR_SAVE_KEY='vladikavkaz:tour:v1';

export function parseTourSave(raw:string|null,definition:TourDefinition):TourSave|null {
  if(!raw)return null;
  try {
    const data=JSON.parse(raw);
    if(data?.schemaVersion!==1||data.tourId!==definition.id||data.contentVersion!==definition.contentVersion||typeof data.active!=='boolean'||!Array.isArray(data.visitedIds)||data.visitedIds.length>definition.stops.length)return null;
    if(!data.visitedIds.every((id:unknown,i:number)=>id===definition.stops[i].id))return null;
    return{schemaVersion:1,tourId:definition.id,contentVersion:definition.contentVersion,active:data.active,visitedIds:[...data.visitedIds]};
  } catch {return null;}
}

export class TourStore {
  available:boolean;
  private storage:SaveStorage|null;
  private lastGood:string|null=null;
  constructor(storage:SaveStorage|null) {this.storage=storage;this.available=Boolean(storage);}
  read(definition:TourDefinition) {
    try {
      const primary=this.storage?.getItem(TOUR_SAVE_KEY)??null,backup=this.storage?.getItem(TOUR_SAVE_KEY+':backup')??null;
      const current=parseTourSave(primary,definition),restored=current??parseTourSave(backup,definition);
      this.lastGood=restored?JSON.stringify(restored):null;return restored;
    }catch {this.available=false;return null;}
  }
  write(value:TourSave) {
    try {
      if(!this.storage)return;
      const raw=JSON.stringify(value);
      if(this.lastGood)this.storage.setItem(TOUR_SAVE_KEY+':backup',this.lastGood);
      // localStorage.setItem replaces one value atomically. Keep the previous
      // validated checkpoint separately so malformed primary data is recoverable.
      this.storage.setItem(TOUR_SAVE_KEY,raw);this.lastGood=raw;
    }catch {this.available=false;}
  }
}

export class TourProgress {
  readonly definition:TourDefinition;
  active=false;
  private visited:string[]=[];
  private store:TourStore;
  private listeners=new Set<()=>void>();
  constructor(definition:TourDefinition,store:TourStore) {
    this.definition=definition;this.store=store;const saved=store.read(definition);
    if(saved){this.active=saved.active;this.visited=saved.visitedIds;}
  }
  get count(){return this.visited.length;}
  get complete(){return this.count===this.definition.stops.length;}
  get current(){return this.definition.stops[this.count]??null;}
  get leg(){return this.definition.legs[this.count]??null;}
  get checkpoint(){return this.definition.stops[Math.max(0,this.count-1)]??null;}
  get storageAvailable(){return this.store.available;}
  snapshot():TourSave{return{schemaVersion:1,tourId:this.definition.id,contentVersion:this.definition.contentVersion,active:this.active,visitedIds:[...this.visited]};}
  onChange(listener:()=>void){this.listeners.add(listener);return()=>this.listeners.delete(listener);}
  private changed(){this.store.write(this.snapshot());this.listeners.forEach(fn=>fn());}
  enable(){this.active=true;this.changed();}
  disable(){this.active=false;this.changed();}
  restart(){this.visited=[];this.active=true;this.changed();}
  distanceToStop(position:Position){return this.current?Math.hypot(this.current.position.x-position.x,this.current.position.z-position.z):Infinity;}
  visit(position:Position,playing:boolean) {
    const stop=this.current;
    if(!this.active||!playing||!stop||this.distanceToStop(position)>stop.radius||Math.abs(position.y-stop.position.y)>1.5)return null;
    this.visited.push(stop.id);this.changed();return stop;
  }
}

/** Cue along the actual prepared polyline; no straight-line route through blocks. */
export function tourGuidance(points:number[][],position:Position) {
  let best=Infinity,index=0,tBest=0,nearest=points[0];
  for(let i=1;i<points.length;i++) {
    const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((position.x-a[0])*dx+(position.z-a[1])*dz)/(dx*dx+dz*dz||1)));
    const point=[a[0]+dx*t,a[1]+dz*t],distance=Math.hypot(point[0]-position.x,point[1]-position.z);
    if(distance<best){best=distance;index=i-1;tBest=t;nearest=point;}
  }
  let remaining=0;
  for(let i=index+1;i<points.length;i++)remaining+=Math.hypot(points[i][0]-(i===index+1?nearest[0]:points[i-1][0]),points[i][1]-(i===index+1?nearest[1]:points[i-1][1]));
  let target=nearest;
  if(best<12) {
    let next=points[index+1]??points.at(-1)!;
    if(Math.hypot(next[0]-nearest[0],next[1]-nearest[1])<.6&&index+2<points.length)next=points[index+2];
    const length=Math.hypot(next[0]-nearest[0],next[1]-nearest[1]);
    target=length>8?[nearest[0]+(next[0]-nearest[0])*8/length,nearest[1]+(next[1]-nearest[1])*8/length]:next;
  }
  return{target,remainingMeters:remaining+best,offRoute:best>=12,distanceFromPath:best,segment:index,projection:tBest};
}
