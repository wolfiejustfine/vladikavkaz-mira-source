import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {NPCS_3D,locateNpc,nearestNpc} from '../src/npc-3d.ts';
import {decodeCollision} from '../src/geo/collision.ts';
import RAPIER from '@dimforge/rapier3d-compat';
import {populateSquareCrowd} from '../src/activity-motion.ts';
import {ActivitySimulation} from '../src/activity-simulation.ts';

test('four distinct characters have local, approachable locations and multiple dialogue topics',async()=>{
 const activity=JSON.parse(await readFile(new URL('../public/scene/activity.json',import.meta.url),'utf8'));
 const route=activity.routes.find(r=>r.id==='mira');
 assert.equal(new Set(NPCS_3D.map(n=>n.id)).size,4);
 const characters=NPCS_3D.map(spec=>({spec,position:locateNpc(route,spec.z,spec.offset)}));
 for(const npc of characters){assert.ok(npc.spec.topics.length>=2);assert.ok(npc.position.x>=-158&&npc.position.x<=-48);assert.ok(npc.position.z>=-714&&npc.position.z<=-565);assert.equal(nearestNpc(characters,npc.position),npc);}
 assert.equal(nearestNpc(characters,{x:0,y:.9,z:0}),null);
 assert.equal(nearestNpc(characters,{...characters[0].position,y:20}),null);
});
test('each NPC stands clear of the prepared static collision geometry',async()=>{
 const activity=JSON.parse(await readFile(new URL('../public/scene/activity.json',import.meta.url),'utf8'));
 const bytes=await readFile(new URL('../public/scene/collision.bin',import.meta.url));
 const mesh=decodeCollision(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
 await RAPIER.init();const world=new RAPIER.World({x:0,y:-18,z:0});
 world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.positions,mesh.indices,RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES));world.step();
 const route=activity.routes.find(r=>r.id==='mira'),shape=new RAPIER.Capsule(.55,.32);
 for(const spec of NPCS_3D){const p=locateNpc(route,spec.z,spec.offset);assert.equal(world.intersectionWithShape(p,{x:0,y:0,z:0,w:1},shape),null,spec.name);}
 world.free();
});
test('additional walkers move on the existing route without entering static geometry',async()=>{
 const original=JSON.parse(await readFile(new URL('../public/scene/activity.json',import.meta.url),'utf8'));
 const data=populateSquareCrowd(original);assert.equal(data.actors.filter(a=>a.kind==='pedestrian').length,24);
 assert.equal(original.actors.filter(a=>a.kind==='pedestrian').length,18);
 const bytes=await readFile(new URL('../public/scene/collision.bin',import.meta.url));
 const mesh=decodeCollision(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
 await RAPIER.init();const world=new RAPIER.World({x:0,y:-18,z:0}),staticWorld=new RAPIER.World({x:0,y:-18,z:0});
 staticWorld.createCollider(RAPIER.ColliderDesc.trimesh(mesh.positions,mesh.indices,RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES));staticWorld.step();
 const life=new ActivitySimulation(world,data),shape=new RAPIER.Capsule(.55,.25),walkers=life.actors.filter(a=>a.spec.id.startsWith('mira-extra-'));
 for(let i=0;i<60*45;i++){life.step(1/60,{x:500,y:.9,z:100});world.step();if(i%60===0)for(const actor of walkers)assert.equal(staticWorld.intersectionWithShape({x:actor.pose.x,y:actor.pose.y+.85,z:actor.pose.z},{x:0,y:0,z:0,w:1},shape),null,actor.spec.id);}
 assert.ok(walkers.every(a=>a.walked>5));world.free();staticWorld.free();
});
