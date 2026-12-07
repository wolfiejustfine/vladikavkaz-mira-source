import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import RAPIER from '@dimforge/rapier3d-compat';
import {ActivitySimulation} from '../src/activity-simulation.ts';
import {ActivityPath,RouteMotion,tramLocal} from '../src/activity-motion.ts';
import type {ActivityData} from '../src/activity-motion.ts';
import {Player,FIXED_STEP} from '../src/player.ts';
import {decodeCollision} from '../src/geo/collision.ts';
import {createTramModel} from '../src/activity-models.ts';

const root=fileURLToPath(new URL('../',import.meta.url));
const data:ActivityData=JSON.parse(await readFile(root+'public/scene/activity.json','utf8'));
const navigation=JSON.parse(await readFile(root+'public/scene/navigation.json','utf8'));
const bytes=await readFile(root+'public/scene/collision.bin'),mesh=decodeCollision(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
await RAPIER.init();
function makeWorld(){const w=new RAPIER.World({x:0,y:-18,z:0});w.timestep=FIXED_STEP;w.createCollider(RAPIER.ColliderDesc.trimesh(mesh.positions,mesh.indices,RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES));w.step();return w;}
const checks:{check:string;pass:boolean;[key:string]:unknown}[]=[];
const record=(check:string,pass:boolean,extra:Record<string,unknown>={})=>checks.push({check,pass,...extra});
const world=makeWorld(),staticWorld=makeWorld(),life=new ActivitySimulation(world,data),far={x:500,y:.9,z:100};
const tram=life.actors.find(a=>a.spec.kind==='tram')!;
let staticIntersections=0,personOverlaps=0,finite=true,tramReversals=0,previousDirection=tram.motion.direction;
for(let frame=0;frame<600*60;frame++) {
  life.step(FIXED_STEP,far);world.step();
  if(tram.motion.direction!==previousDirection){tramReversals++;previousDirection=tram.motion.direction;}
  if(frame%60===0)for(const actor of life.actors){
    const p=actor.pose;finite&&=[p.x,p.y,p.z,p.yaw].every(Number.isFinite);
    const shape=actor.spec.kind==='tram'?new RAPIER.Cuboid(data.settings.tram.halfWidth,1.35,data.settings.tram.halfLength):new RAPIER.Capsule(.55,.25);
    if(staticWorld.intersectionWithShape({x:p.x,y:p.y+(actor.spec.kind==='tram'?1.9:.85),z:p.z},{x:0,y:Math.sin(p.yaw/2),z:0,w:Math.cos(p.yaw/2)},shape))staticIntersections++;
    if(actor.spec.kind==='pedestrian')for(const other of life.actors)if(other!==actor&&other.spec.kind==='pedestrian'&&Math.hypot(p.x-other.pose.x,p.z-other.pose.z)<.499)personOverlaps++;
  }
}
record('ten minutes of movement stay finite and clear of static geometry',finite&&staticIntersections===0,{staticIntersections});
record('pedestrian collision capsules never overlap',personOverlaps===0,{personOverlaps});
record('every actor moves at least ten metres',life.actors.every(a=>a.walked>10),{walked:life.actors.map(a=>({id:a.spec.id,metres:Math.round(a.walked)}))});
record('tram completes both endpoint reversals',tramReversals>=2,{tramReversals});
const clock=life.time,poses=JSON.stringify(life.snapshot().actors);life.setEnabled(false,far);for(let i=0;i<120;i++){life.step(FIXED_STEP,far);world.step();}
record('disabled movement freezes time and disables all actor bodies',life.time===clock&&JSON.stringify(life.snapshot().actors)===poses&&life.actors.every(a=>!a.body.isEnabled()));
life.setEnabled(true,{x:tram.pose.x,y:.9,z:tram.pose.z});
record('enabling movement on an occupied spawn suppresses the actor',tram.suppressed&&!tram.body.isEnabled());
life.step(FIXED_STEP,far);world.step();record('suppressed actor returns after the player moves clear',!tram.suppressed&&tram.body.isEnabled());
life.relocatePlayer({x:tram.pose.x,y:.9,z:tram.pose.z});record('fast travel clears overlapping actor bodies before player relocation',tram.suppressed&&!tram.body.isEnabled());
world.free();

// Use the actual character controller, with no debug teleports during a test walk.
const stopWorld=makeWorld(),stopping=new ActivitySimulation(stopWorld,data),car=stopping.actors.find(a=>a.spec.kind==='tram')!;
const ahead=car.path.sample(car.motion.distance+car.motion.direction*14,0,3),standing=new Player(stopWorld,{x:ahead.x,y:.9,z:ahead.z});
for(let i=0;i<15*60;i++){stopping.step(FIXED_STEP,standing.current);standing.step({forward:0,right:0,sprint:false,yaw:0});}
const local=tramLocal(car.pose,standing.current),gap=Math.abs(local.along)-data.settings.tram.halfLength;
record('tram brakes before a stationary player without pushing them',car.motion.speed===0&&car.waiting==='player'&&gap>.32&&Math.hypot(standing.current.x-ahead.x,standing.current.z-ahead.z)<.03,{gapMeters:gap});
stopping.relocatePlayer(far);standing.teleport(far);for(let i=0;i<180;i++){stopping.step(FIXED_STEP,standing.current);standing.step({forward:0,right:0,sprint:false,yaw:0});}
record('tram resumes after the track clears',car.motion.speed>3);
stopWorld.free();

const encounterWorld=makeWorld(),encounter=new ActivitySimulation(encounterWorld,data),ped=encounter.actors.find(a=>a.spec.id==='mira-1')!;
const encounterPoint=ped.path.sample(ped.motion.distance+ped.motion.direction*2.5,ped.offset),observer=new Player(encounterWorld,{x:encounterPoint.x,y:.9,z:encounterPoint.z});
let closestPerson=Infinity;
for(let i=0;i<15*60;i++){encounter.step(FIXED_STEP,observer.current);observer.step({forward:0,right:0,sprint:false,yaw:0});closestPerson=Math.min(closestPerson,Math.hypot(ped.pose.x-observer.current.x,ped.pose.z-observer.current.z));}
record('pedestrian sidesteps a stationary player without overlap or pushing',closestPerson>=.57&&ped.walked>6&&Math.hypot(observer.current.x-encounterPoint.x,observer.current.z-encounterPoint.z)<.03,{closestMetres:closestPerson,walked:ped.walked});
encounterWorld.free();

const solidWorld=makeWorld(),solidLife=new ActivitySimulation(solidWorld,data),solidTram=solidLife.actors.find(a=>a.spec.kind==='tram')!;
const solidPose=solidTram.pose,sideDistance=data.settings.tram.halfWidth+3;
const collisionPlayer=new Player(solidWorld,{x:solidPose.x+Math.cos(solidPose.yaw)*sideDistance,y:.9,z:solidPose.z-Math.sin(solidPose.yaw)*sideDistance});
const towardYaw=Math.atan2(collisionPlayer.current.x-solidPose.x,collisionPlayer.current.z-solidPose.z);
for(let i=0;i<120;i++)collisionPlayer.step({forward:1,right:0,sprint:false,yaw:towardYaw});
const solidGap=Math.abs(tramLocal(solidPose,collisionPlayer.current).side)-data.settings.tram.halfWidth;
record('character controller cannot walk through the stationary tram body',solidGap>=.31&&solidGap<.5,{gap:solidGap});
solidLife.setEnabled(false,collisionPlayer.current);
for(let i=0;i<25;i++)collisionPlayer.step({forward:1,right:0,sprint:false,yaw:towardYaw});
record('movement off removes the tram collision proxy',Math.abs(tramLocal(solidPose,collisionPlayer.current).side)<data.settings.tram.halfWidth);
solidWorld.free();

const walkWorld=makeWorld(),player=new Player(walkWorld,navigation.spawn),crowd=new ActivitySimulation(walkWorld,data);
for(const leg of navigation.tour.legs){
  let next=0,steps=0,stuck=0,previous=Infinity;
  while(next<leg.points.length&&steps<24000){
    const [x,z]=leg.points[next],dx=x-player.current.x,dz=z-player.current.z,distance=Math.hypot(dx,dz);
    if(distance<.3){next++;stuck=0;previous=Infinity;continue;}
    stuck=distance>previous-.003?stuck+1:0;if(stuck>600)break;previous=distance;
    crowd.step(FIXED_STEP,player.current);player.step({forward:1,right:0,sprint:false,yaw:Math.atan2(-dx,-dz)});steps++;
    if(player.current.y<.75||player.current.y>1.5)break;
  }
  record('walk the tour with moving actors: '+leg.to,next===leg.points.length,{waypoints:next,total:leg.points.length,steps,position:{...player.current}});
  if(next!==leg.points.length)break;
}
walkWorld.free();staticWorld.free();
const model=createTramModel();record('tram stays within its geometry budget',model.triangles<=data.settings.budgets.maxTramTriangles,{triangles:model.triangles});
// Isolated endpoint check also catches waiting-time and reversal regressions.
const shortPath=new ActivityPath({id:'test',points:[[0,0,0],[0,0,12]],closed:false,sourceIds:[],lengthMeters:12,laneClearance:0});
const shuttle=new RouteMotion(shortPath,.95,1,3.4,1.6,7);let waited=false;
for(let i=0;i<180;i++){shuttle.step(FIXED_STEP,false);if(shuttle.waiting>0)waited=true;}
record('shuttle dwells seven seconds before reversing its travel',waited&&shuttle.direction===-1&&shuttle.speed===0&&shuttle.distance===12&&shuttle.waiting>4);
const report={passed:checks.every(c=>c.pass),simulatedAmbientSeconds:600,checks};
await mkdir(root+'artifacts/qa',{recursive:true});await writeFile(root+'artifacts/qa/stage7-activity.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;
