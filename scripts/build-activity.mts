import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import RAPIER from '@dimforge/rapier3d-compat';
import {ActivityPath} from '../src/activity-motion.ts';
import type {ActorRoute,ActorSpec,PathPoint} from '../src/activity-motion.ts';
import {decodeCollision} from '../src/geo/collision.ts';
import {clipLine} from './lib/geo.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),data=JSON.parse(await readFile(root+'public/data/district.json','utf8'));
const navigation=JSON.parse(await readFile(root+'public/scene/navigation.json','utf8')),settings=JSON.parse(await readFile(root+'config/activity.json','utf8'));
const bytes=await readFile(root+'public/scene/collision.bin'),mesh=decodeCollision(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const collisionSha256=createHash('sha256').update(bytes).digest('hex');
await RAPIER.init();const world=new RAPIER.World({x:0,y:0,z:0});
world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.positions,mesh.indices,RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES));world.step();
function ground(x:number,z:number){const hit=world.castRay(new RAPIER.Ray({x,y:2.5,z},{x:0,y:-1,z:0}),4,true);if(!hit)return null;const y=2.5-hit.timeOfImpact;return y>=-.01&&y<.2?y:null;}
function clearPedestrian(p:{x:number;y:number;z:number}){return !world.intersectionWithShape({x:p.x,y:p.y+.85,z:p.z},{x:0,y:0,z:0,w:1},new RAPIER.Capsule(.55,.29));}
function prepare(id:string,line:number[][],sourceIds:string[],closed=false):ActorRoute {
  const points:PathPoint[]=[];
  for(let i=1;i<line.length;i++) {
    const a=line[i-1],b=line[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]),count=Math.max(1,Math.ceil(length/1.5));
    for(let j=i===1?0:1;j<=count;j++){const x=a[0]+(b[0]-a[0])*j/count,z=a[1]+(b[1]-a[1])*j/count,y=ground(x,z);if(y===null)throw new Error(`No walkable ground on ${id}`);points.push([x,y,z]);}
  }
  const route:ActorRoute={id,points,closed,sourceIds,lengthMeters:0,laneClearance:0};const path=new ActivityPath(route);route.lengthMeters=path.length;
  return route;
}
const routes:ActorRoute[]=[],actors:ActorSpec[]=[];
for(const group of settings.pedestrianGroups) {
  let line:number[][]=[],sources:string[]=[],closed=false;
  if(group.kind==='plaza') {
    const feature=data.features.find((f:{id:string})=>f.id===group.source),ring=feature.geometry.coordinates[0];
    const center=ring.slice(0,-1).reduce((s:number[],p:number[])=>[s[0]+p[0]/(ring.length-1),s[1]+p[1]/(ring.length-1)],[0,0]);
    line=ring.map((p:number[])=>{const d=Math.hypot(center[0]-p[0],center[1]-p[1]);return[p[0]+(center[0]-p[0])*group.inset/d,p[1]+(center[1]-p[1])*group.inset/d];});closed=true;sources=[feature.id];
  } else if(group.kind==='tour-leg') {
    const leg=navigation.tour.legs.find((l:{to:string})=>l.to===group.source);
    line=leg.points.filter((p:number[])=>p[0]<group.xMax);
  } else {
    const feature=data.features.find((f:{id:string})=>f.id===group.source);line=feature.geometry.coordinates;sources=[feature.id];
    if(group.zRange)line=clipLine(line,[data.bounds[0],group.zRange[0],data.bounds[2],group.zRange[1]])[0];
    closed=JSON.stringify(line[0])===JSON.stringify(line.at(-1));
  }
  const route=prepare(group.id,line,sources,closed),path=new ActivityPath(route);
  if(group.kind==='tour-leg')route.derivedFrom=`tour/${navigation.tour.id}/${group.source}`;
  for(const clearance of [1.2,.65,0]) {
    let valid=true;
    for(let d=0;d<=path.length;d+=1)for(const offset of clearance===0?[0]:[-clearance,0,clearance])if(!clearPedestrian(path.sample(d,offset))){valid=false;break;}
    if(valid){route.laneClearance=clearance;break;}
    if(clearance===0)throw new Error(`Pedestrian route blocked: ${route.id}`);
  }
  routes.push(route);
  for(let i=0;i<group.count;i++)actors.push({id:`${group.id}-${i}`,kind:'pedestrian',route:route.id,fraction:(i+.4)/group.count,direction:closed||i%2===0?1:-1,speed:1.05+(i%4)*.09,seed:actors.length});
}
const source=data.features.find((f:{id:string})=>f.id===settings.tram.source);
const rail=clipLine(source.geometry.coordinates,[data.bounds[0],settings.tram.zRange[0],data.bounds[2],settings.tram.zRange[1]])[0];
const tramRoute=prepare('tram-mira',rail,[source.id]),tramPath=new ActivityPath(tramRoute);
let badTram=0;
for(let d=0;d<=tramPath.length;d+=1.5) {
  const p=tramPath.sample(d,0,3),rotation={x:0,y:Math.sin(p.yaw/2),z:0,w:Math.cos(p.yaw/2)};
  if(world.intersectionWithShape({x:p.x,y:p.y+1.9,z:p.z},rotation,new RAPIER.Cuboid(settings.tram.halfWidth,1.35,settings.tram.halfLength)))badTram++;
}
if(badTram)throw new Error(`Tram envelope intersects static geometry at ${badTram} samples`);
routes.push(tramRoute);actors.push({id:'mira-tram',kind:'tram',route:tramRoute.id,fraction:settings.tram.initialFraction,direction:1,speed:settings.tram.speed,seed:0});
const result={schemaVersion:1,sourceSha256:data.source.sha256,collisionSha256,routes,actors,settings};
await writeFile(root+'public/scene/activity.json',JSON.stringify(result));world.free();
console.log(JSON.stringify({routes:routes.map(r=>({id:r.id,lengthMeters:Math.round(r.lengthMeters),laneClearance:r.laneClearance})),pedestrians:actors.filter(a=>a.kind==='pedestrian').length,trams:1},null,2));
