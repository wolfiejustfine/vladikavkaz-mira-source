import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import RAPIER from '@dimforge/rapier3d-compat';
import {Player,FIXED_STEP} from '../src/player.ts';
import {decodeCollision} from '../src/geo/collision.ts';
import {TourProgress,TourStore,TOUR_SAVE_KEY,parseTourSave,tourGuidance} from '../src/tour.ts';
import type {TourDefinition} from '../src/tour.ts';

const root=fileURLToPath(new URL('../',import.meta.url));
const navigation=JSON.parse(await readFile(root+'public/scene/navigation.json','utf8')),definition:TourDefinition=navigation.tour;
const raw=await readFile(root+'public/scene/collision.bin');
if(createHash('sha256').update(raw).digest('hex')!==navigation.collisionSha256)throw new Error('Tour collision snapshot mismatch');
const collision=decodeCollision(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
const results:{check:string;pass:boolean;[key:string]:unknown}[]=[];
const record=(check:string,pass:boolean,extra:Record<string,unknown>={})=>{results.push({check,pass,...extra});};
class MemoryStorage {
  values=new Map<string,string>();
  getItem(key:string){return this.values.get(key)??null;}
  setItem(key:string,value:string){this.values.set(key,value);}
}
const fresh=()=>new TourProgress(definition,new TourStore(null));
const first=definition.stops[0],second=definition.stops[1];
const rules=fresh();rules.enable();
record('far interaction cannot award a stop',rules.visit({x:first.position.x+100,y:.9,z:first.position.z},true)===null&&rules.count===0);
record('paused interaction cannot award a stop',rules.visit(first.position,false)===null&&rules.count===0);
record('interaction above the stop cannot award it',rules.visit({...first.position,y:10},true)===null);
record('a future stop cannot be collected out of order',rules.visit(second.position,true)===null&&rules.count===0);
record('valid interaction awards exactly one stop',rules.visit(first.position,true)?.id===first.id&&rules.count===1);
record('repeated interaction cannot duplicate a visit',rules.visit(first.position,true)===null&&rules.count===1);
rules.disable();record('free walking preserves progress without awarding stops',rules.visit(second.position,true)===null&&rules.count===1);
rules.restart();record('restart clears visits and selects the route',rules.count===0&&rules.active);
const memory=new MemoryStorage(),saved=new TourProgress(definition,new TourStore(memory));saved.enable();saved.visit(first.position,true);
record('reload restores the accepted checkpoint',new TourProgress(definition,new TourStore(memory)).count===1);
saved.visit(second.position,true);memory.setItem(TOUR_SAVE_KEY,'broken-json');
record('invalid primary recovers the previous valid checkpoint',new TourProgress(definition,new TourStore(memory)).count===1);
record('out-of-order save data is rejected',parseTourSave(JSON.stringify({...saved.snapshot(),visitedIds:[second.id]}),definition)===null);
record('new content version cannot reuse an incompatible route save',parseTourSave(JSON.stringify(saved.snapshot()),{...definition,contentVersion:definition.contentVersion+1})===null);
const blocked=new TourProgress(definition,new TourStore({getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');}}));blocked.enable();blocked.visit(first.position,true);
record('blocked storage keeps the route playable in memory',blocked.count===1&&!blocked.storageAvailable);
const corner=tourGuidance([[0,0],[0,-10],[10,-10]],{x:0,y:.9,z:-8});
record('guidance points to the turn rather than cutting across a corner',corner.target[0]===0&&corner.target[1]===-10);
const off=tourGuidance([[0,0],[0,-30]],{x:20,y:.9,z:-10});
record('off-route cue points back to the prepared corridor',off.offRoute&&off.target[0]===0&&off.target[1]===-10);

await RAPIER.init();
const world=new RAPIER.World({x:0,y:-18,z:0});world.timestep=FIXED_STEP;
world.createCollider(RAPIER.ColliderDesc.trimesh(collision.positions,collision.indices,RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES));
const player=new Player(world,navigation.spawn),tour=fresh();tour.enable();
for(const leg of definition.legs) {
  let next=0,steps=0,stuck=0,previous=Infinity;
  while(next<leg.points.length&&steps<22000) {
    const [x,z]=leg.points[next],dx=x-player.current.x,dz=z-player.current.z,distance=Math.hypot(dx,dz);
    if(distance<.3){next++;stuck=0;previous=Infinity;continue;}
    stuck=distance>previous-.003?stuck+1:0;if(stuck>150)break;previous=distance;
    player.step({forward:1,right:0,sprint:false,yaw:Math.atan2(-dx,-dz)});steps++;
    if(player.current.y<.75||player.current.y>1.5)break;
  }
  const pass=next===leg.points.length,stop=pass?tour.visit(player.current,true):null;
  record('walk and discover '+leg.to,pass&&stop?.id===leg.to,{waypoints:next,totalWaypoints:leg.points.length,steps,simulatedSeconds:Math.round(steps/60),lengthMeters:leg.lengthMeters,position:{...player.current}});
  if(!pass)break;
}
record('complete route awards all six stops once',tour.complete&&tour.count===6&&tour.visit(player.current,true)===null);
world.free();
const report={passed:results.every(r=>r.pass),collisionSha256:navigation.collisionSha256,totalLengthMeters:definition.totalLengthMeters,checks:results};
await mkdir(root+'artifacts/qa',{recursive:true});await writeFile(root+'artifacts/qa/stage6-tour.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;
