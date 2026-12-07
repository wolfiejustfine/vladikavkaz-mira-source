import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import {Player} from '../src/player.ts';

await RAPIER.init();
function scene(yaw=0,side=1,extraWall=false){
 const world=new RAPIER.World({x:0,y:-18,z:0});
 world.createCollider(RAPIER.ColliderDesc.cuboid(50,.1,50).setTranslation(0,-.1,0));
 const body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0,1.9,0).setRotation({x:0,y:Math.sin(yaw/2),z:0,w:Math.cos(yaw/2)}));
 const tram=world.createCollider(RAPIER.ColliderDesc.cuboid(1.4,1.35,6),body);
 if(extraWall)world.createCollider(RAPIER.ColliderDesc.cuboid(.1,2,10).setTranslation(2.65,2,0));
 const player=new Player(world,{x:side*3*Math.cos(yaw),y:.9,z:-side*3*Math.sin(yaw)});player.setTramCollider(tram);
 const walk=(right,forward,frames=120)=>{for(let i=0;i<frames;i++)player.step({right,forward,sprint:false,yaw});};
 const local=()=>({side:player.current.x*Math.cos(yaw)-player.current.z*Math.sin(yaw),along:player.current.x*Math.sin(yaw)+player.current.z*Math.cos(yaw)});
 return{world,tram,player,walk,local};
}

test('player cannot enter a tram but can retreat after contact on either side and at multiple angles',()=>{
 for(const yaw of [0,Math.PI/4,Math.PI/2])for(const side of [-1,1]){
  const s=scene(yaw,side);s.walk(-side,0);const touch=s.local();assert.ok(touch.side*side>=1.70&&touch.side*side<1.85,`${yaw} ${side}`);
  s.walk(side,0,60);assert.ok(s.local().side*side>touch.side*side+2,`retreat ${yaw} ${side}`);s.world.free();
 }
});
test('player can move along the tram after contact without walking into it',()=>{
 for(const side of [-1,1]){const s=scene(0,side);s.walk(-side,0);const touch=s.local();s.walk(0,-1,55);const end=s.local();assert.ok(end.along>touch.along+1.5);assert.ok(end.side*side>=1.70);s.world.free();}
});
test('other walls remain solid when moving away from a tram',()=>{
 const s=scene(0,1,true);s.player.teleport({x:2,y:.9,z:0});s.walk(-1,0);s.walk(1,0,180);assert.ok(s.player.current.x<=2.24,`wall crossed: ${s.player.current.x}`);assert.ok(s.player.current.x>1.8,'could not approach wall');s.world.free();
});
test('disabled tram collider is ignored and re-enabling restores collision',()=>{
 const s=scene();s.tram.setEnabled(false);s.walk(-1,0,30);assert.ok(s.local().side<1.4);s.player.teleport({x:3,y:.9,z:0});s.tram.setEnabled(true);s.walk(-1,0,120);assert.ok(s.local().side>=1.70);s.world.free();
});


test('player can back away from both ends of the tram after a head-on collision',()=>{
 for(const side of [-1,1]){
  const s=scene();s.player.teleport({x:0,y:.9,z:side*8});s.walk(0,side,120);const contact=s.local();assert.ok(contact.along*side>=6.30);
  s.walk(0,-side,60);assert.ok(s.local().along*side>contact.along*side+2);s.world.free();
 }
});
