import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {ActivityPath,RouteMotion,tramDoorOpening,TRAM_STOP_DWELL,TRAM_DOOR_SECONDS} from '../src/activity-motion.ts';
import {createTramModel} from '../src/activity-models.ts';
import {createTramTransfer,tramTransferPosition} from '../src/tram-transfer.ts';
import {TramDoorEvents,TramBellEvents,tramDoorDistanceFade} from '../src/tram-door-audio.ts';
import {makeTramDoorSamples,makeTramWheelSamples,makeTramBellSamples} from '../src/audio-synth.ts';
const path=new ActivityPath({id:'test',points:[[0,0,0],[0,0,100]],closed:false,sourceIds:[],lengthMeters:100,laneClearance:0});
test('tram stops in order in both directions and dwells before departing',()=>{
 const m=new RouteMotion(path,.1,1,8,2,3);m.setStops([{id:'a',name:'A',distance:30},{id:'b',name:'B',distance:70}]);let arrivals=[];let last=null;
 for(let i=0;i<24000&&arrivals.length<4;i++){m.step(1/60,false);if(m.currentStop&&m.currentStop.id!==last){arrivals.push(m.currentStop.id);assert.equal(m.speed,0);assert.ok(m.waiting>2.9);last=m.currentStop.id;}if(!m.currentStop)last=null;}
 assert.deepEqual(arrivals,['a','b','b','a']);
});
test('obstructions do not count as a stop and pause does not advance motion',()=>{
 const m=new RouteMotion(path,.1,1,8,2,3);m.setStops([{id:'a',name:'A',distance:30}]);for(let i=0;i<60;i++)m.step(1/60,true);assert.equal(m.currentStop,null);assert.equal(m.distance,10);const d=m.distance;m.step(0,false);assert.equal(m.distance,d);
});
test('the real route reaches the square stop from its normal starting position',async()=>{
 const data=JSON.parse(await readFile(new URL('../public/scene/activity.json',import.meta.url),'utf8'));
 const route=new ActivityPath(data.routes.find(r=>r.id==='tram-mira'));const actor=data.actors.find(a=>a.kind==='tram');
 let i=route.route.points.reduce((best,p,index,points)=>Math.abs(p[2]+630)<Math.abs(points[best][2]+630)?index:best,0);
 const motion=new RouteMotion(route,actor.fraction,actor.direction,actor.speed,data.settings.tram.acceleration,15);
 motion.setStops([{id:'theatre',name:'Театральная площадь',distance:route.distances[i]}]);
 for(let n=0;n<60*120&&!motion.currentStop;n++)motion.step(1/60,false);
 assert.equal(motion.currentStop?.id,'theatre');assert.equal(motion.speed,0);
});
test('doors open after arrival, stay open and close before departure, but never open between stops',()=>{
 const stop={id:'a',name:'A',distance:30};
 assert.equal(tramDoorOpening(null,10),0);
 assert.equal(tramDoorOpening(stop,TRAM_STOP_DWELL),0);
 assert.ok(Math.abs(tramDoorOpening(stop,TRAM_STOP_DWELL-TRAM_DOOR_SECONDS/2)-.5)<1e-8);
 assert.ok(Math.abs(tramDoorOpening(stop,TRAM_STOP_DWELL-TRAM_DOOR_SECONDS)-1)<1e-8);
 assert.equal(tramDoorOpening(stop,5),1);
 assert.ok(Math.abs(tramDoorOpening(stop,TRAM_DOOR_SECONDS/2)-.5)<1e-8);
 assert.equal(tramDoorOpening(stop,0),0);
});
test('both leaves slide apart on both sides without tilting the tram',()=>{
 const tram=createTramModel();const doors=tram.root.children.filter(c=>c.name.startsWith('tram-door-'));
 assert.equal(doors.length,8);const closed=doors.map(d=>d.position.z);
 tram.updateDoors(1);doors.forEach((door,i)=>assert.ok(Math.abs(Math.abs(door.position.z-closed[i])-.46)<1e-8));
 tram.updateDoors(0);doors.forEach((door,i)=>assert.equal(door.position.z,closed[i]));
 assert.equal(tram.root.rotation.z,0);
});
test('boarding approaches the closest door and exit walks back to the same side',()=>{
 for(const yaw of [0,Math.PI/3])for(const side of [-1,1]){
  const pose={x:100,y:0,z:-50,yaw};
  const world=(x,z)=>({x:pose.x+Math.cos(yaw)*x+Math.sin(yaw)*z,y:.9,z:pose.z-Math.sin(yaw)*x+Math.cos(yaw)*z});
  const start=world(side*3.2,2.5),board=createTramTransfer('board',pose,start,side);
  assert.equal(board.door,2.1);assert.deepEqual(tramTransferPosition(board),start);
  board.elapsed=board.duration/2;const mid=tramTransferPosition(board);assert.ok(Math.hypot(mid.x-start.x,mid.z-start.z)>.1);
  board.elapsed=board.duration;const inside=tramTransferPosition(board),exit=createTramTransfer('exit',pose,inside,side,board.door);
  assert.ok(Math.hypot(tramTransferPosition(exit).x-inside.x,tramTransferPosition(exit).z-inside.z)<1e-8);
  exit.elapsed=exit.duration;const end=tramTransferPosition(exit),expected=world(side*3.2,2.1);
  assert.ok(Math.hypot(end.x-expected.x,end.z-expected.z)<1e-8);
 }
});
test('door audio emits once at opening and closing, without replay during mute or a paused phase',()=>{
 const events=new TramDoorEvents(),stop={id:'square',name:'Площадь',distance:30};
 assert.equal(events.update(null,0),null);assert.equal(events.update(stop,15),'opening');
 for(let i=0;i<100;i++)assert.equal(events.update(stop,14.5),null);
 assert.equal(events.update(stop,8),null);assert.equal(events.update(stop,1),'closing');
 for(let i=0;i<100;i++)assert.equal(events.update(stop,1),null);
 assert.equal(events.update(null,0),null);assert.equal(events.update(stop,15),'opening');
});
test('door audio drops with distance and generated samples are finite and bounded',()=>{
 assert.equal(tramDoorDistanceFade(0),1);assert.ok(tramDoorDistanceFade(85)<tramDoorDistanceFade(20));
 assert.equal(tramDoorDistanceFade(110),0);assert.equal(tramDoorDistanceFade(Infinity),0);
 for(const kind of ['opening','closing']){const samples=makeTramDoorSamples(24000,kind);assert.equal(samples.length,Math.ceil(24000*TRAM_DOOR_SECONDS));assert.ok(samples.every(x=>Number.isFinite(x)&&Math.abs(x)<.5));assert.ok(samples.some(x=>Math.abs(x)>.015));}
});
test('bell rings once before departure and can re-arm if boarding extends a stop',()=>{
 const events=new TramBellEvents(),stop={id:'square',name:'Площадь',distance:30};
 assert.equal(events.update(null,0),false);assert.equal(events.update(stop,15),false);
 assert.equal(events.update(stop,2.3),false);assert.equal(events.update(stop,2.19),true);
 for(let i=0;i<100;i++)assert.equal(events.update(stop,2.19),false);
 assert.equal(events.update(stop,5),false);assert.equal(events.update(stop,2.19),true);
 assert.equal(events.update(stop,1),false);assert.equal(events.update(null,0),false);
});
test('bell and rolling wheel loops contain bounded distinct signals',()=>{
 const bell=makeTramBellSamples(24000),wheels=makeTramWheelSamples(24000);
 assert.equal(wheels.length,24000);assert.equal(bell.length,36000);
 for(const samples of [bell,wheels]){assert.ok(samples.every(x=>Number.isFinite(x)&&Math.abs(x)<.5));assert.ok(samples.some(x=>Math.abs(x)>.05));}
 assert.equal(wheels[0],0);assert.equal(wheels.at(-1),0);
});
