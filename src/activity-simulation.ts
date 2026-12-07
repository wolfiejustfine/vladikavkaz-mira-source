import RAPIER from '@dimforge/rapier3d-compat';
import {ActivityPath,RouteMotion,approach,angleLerp,tramLocal,TRAM_STOP_DWELL} from './activity-motion.ts';
import type {ActivityData,ActorSpec,PathPose} from './activity-motion.ts';
import type {Position} from './player';

export interface CityActor {
  spec:ActorSpec;path:ActivityPath;motion:RouteMotion;body:RAPIER.RigidBody;collider:RAPIER.Collider;
  pose:PathPose;previous:PathPose;offset:number;avoidanceOffset:number|null;walked:number;stride:number;suppressed:boolean;waiting:string|null;
}
export class ActivitySimulation {
  readonly actors:CityActor[]=[];
  readonly data:ActivityData;
  enabled=true;time=0;tramEnabled=true;
  private world:RAPIER.World;
  constructor(world:RAPIER.World,data:ActivityData) {
    this.world=world;this.data=data;const paths=new Map(data.routes.map(r=>[r.id,new ActivityPath(r)]));
    for(const spec of data.actors) {
      const path=paths.get(spec.route)!;
      const motion=new RouteMotion(path,spec.fraction,spec.direction,spec.speed,spec.kind==='tram'?data.settings.tram.acceleration:3, spec.kind==='tram'?TRAM_STOP_DWELL:1.2);
      const offset=spec.kind==='tram'?0:Math.min(.65,path.route.laneClearance)*spec.direction;
      const pose=path.sample(motion.distance,offset,spec.kind==='tram'?3:.4);if(spec.kind==='pedestrian'&&motion.direction<0)pose.yaw+=Math.PI;
      const body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pose.x,pose.y+(spec.kind==='tram'?1.9:.85),pose.z).setRotation({x:0,y:Math.sin(pose.yaw/2),z:0,w:Math.cos(pose.yaw/2)}));
      const shape=spec.kind==='tram'?RAPIER.ColliderDesc.cuboid(data.settings.tram.halfWidth,1.35,data.settings.tram.halfLength):RAPIER.ColliderDesc.capsule(.55,.25);
      const collider=world.createCollider(shape,body);this.actors.push({spec,path,motion,body,collider,pose,previous:{...pose},offset,avoidanceOffset:null,walked:0,stride:0,suppressed:false,waiting:null});
    }
    world.step();
  }
  private overlapsPlayer(actor:CityActor,pose:PathPose,player:Position,margin=.03) {
    if(Math.abs(player.y-(pose.y+.9))>2)return false;
    if(actor.spec.kind==='pedestrian')return Math.hypot(player.x-pose.x,player.z-pose.z)<.25+.32+margin;
    const local=tramLocal(pose,player),t=this.data.settings.tram;
    const dx=Math.max(0,Math.abs(local.side)-t.halfWidth),dz=Math.max(0,Math.abs(local.along)-t.halfLength);
    return Math.hypot(dx,dz)<.32+margin;
  }
  setEnabled(enabled:boolean,player:Position) {
    this.enabled=enabled;
    for(const actor of this.actors){Object.assign(actor.previous,actor.pose);actor.suppressed=enabled&&this.overlapsPlayer(actor,actor.pose,player,.4);actor.body.setEnabled(enabled&&!actor.suppressed&&(actor.spec.kind!=='tram'||this.tramEnabled));}
    this.world.step();
  }
  relocatePlayer(player:Position) {
    for(const actor of this.actors)if(this.overlapsPlayer(actor,actor.pose,player,.4)){actor.suppressed=true;actor.body.setEnabled(false);}
  }
  /** Prepare kinematic positions before Player.step advances the shared world. */
  step(dt:number,player:Position) {
    if(!this.enabled)return;this.time+=dt;
    for(const actor of this.actors) {
      Object.assign(actor.previous,actor.pose);actor.waiting=null;
      if(actor.spec.kind==='tram'&&!this.tramEnabled){actor.body.setEnabled(false);actor.waiting='story-tram';continue;}
      if(actor.suppressed){if(this.overlapsPlayer(actor,actor.pose,player,.7)){actor.waiting='spawn-clearance';continue;}actor.suppressed=false;actor.body.setEnabled(true);}
      const oldDistance=actor.motion.distance,oldOffset=actor.offset,oldWaiting=actor.motion.waiting,oldStop=actor.motion.currentStop;
      let blocked=false;
      if(actor.spec.kind==='tram') {
        const local=tramLocal(actor.pose,player),t=this.data.settings.tram,forward=local.along*actor.motion.direction;
        const braking=actor.motion.speed*actor.motion.speed/(2*t.acceleration);
        blocked=Math.abs(local.side)<t.halfWidth+1&&forward>-t.halfLength-1&&forward<t.halfLength+braking+2.3;
        if(blocked){actor.waiting='player';if(forward<t.halfLength+1.5&&Math.abs(local.side)<t.halfWidth+.6)actor.motion.speed=0;}
      } else {
        const tangent=actor.path.sample(actor.motion.distance),local=tramLocal(tangent,player),forward=local.along*actor.motion.direction;
        const base=Math.min(.65,actor.path.route.laneClearance)*actor.motion.direction;
        if(forward< -1.6||forward>3.5||Math.abs(local.side)>3)actor.avoidanceOffset=null;
        if(forward>-1.2&&forward<2.6&&Math.abs(local.side-actor.offset)<1.05) {
          actor.avoidanceOffset??=local.side>=0?-actor.path.route.laneClearance:actor.path.route.laneClearance;
        }
        const targetOffset=actor.avoidanceOffset??base;
        blocked=forward>-1.2&&forward<2.6&&Math.abs(local.side-actor.offset)<1;actor.waiting=blocked?'player':null;
        actor.offset=approach(actor.offset,targetOffset,dt*.85);
        const probe=actor.path.sample(actor.motion.distance+actor.motion.direction*(actor.motion.speed*.9+.5),actor.offset);
        if(this.actors.some(other=>other!==actor&&!other.suppressed&&other.spec.kind==='pedestrian'&&Math.hypot(probe.x-other.pose.x,probe.z-other.pose.z)<.9)){blocked=true;actor.waiting='pedestrian';}
      }
      actor.motion.step(dt,blocked);
      const pose=actor.path.sample(actor.motion.distance,actor.offset,actor.spec.kind==='tram'?3:.4);
      if(actor.spec.kind==='pedestrian')pose.yaw=angleLerp(actor.pose.yaw,pose.yaw+(actor.motion.direction<0?Math.PI:0),Math.min(1,dt*5));
      const collidesPerson=actor.spec.kind==='pedestrian'&&this.actors.some(other=>other!==actor&&!other.suppressed&&other.spec.kind==='pedestrian'&&Math.hypot(pose.x-other.pose.x,pose.z-other.pose.z)<.58);
      if(this.overlapsPlayer(actor,pose,player,.055)||collidesPerson){actor.motion.distance=oldDistance;actor.motion.speed=0;actor.motion.waiting=oldWaiting;actor.motion.currentStop=oldStop;actor.offset=oldOffset;actor.waiting=collidesPerson?'pedestrian':'player';}
      else Object.assign(actor.pose,pose);
      const moved=Math.hypot(actor.pose.x-actor.previous.x,actor.pose.z-actor.previous.z);
      actor.walked+=moved;actor.stride=approach(actor.stride,Math.min(1,moved/dt),dt*5);
      actor.body.setNextKinematicTranslation({x:actor.pose.x,y:actor.pose.y+(actor.spec.kind==='tram'?1.9:.85),z:actor.pose.z});
      actor.body.setNextKinematicRotation({x:0,y:Math.sin(actor.pose.yaw/2),z:0,w:Math.cos(actor.pose.yaw/2)});
      if(actor.motion.waiting>0)actor.waiting='stop';
    }
  }
  snapshot(){return{enabled:this.enabled,time:Number(this.time.toFixed(2)),pedestrians:this.actors.filter(a=>a.spec.kind==='pedestrian').length,trams:this.actors.filter(a=>a.spec.kind==='tram').length,actors:this.actors.map(a=>({id:a.spec.id,kind:a.spec.kind,x:Number(a.pose.x.toFixed(3)),y:Number(a.pose.y.toFixed(3)),z:Number(a.pose.z.toFixed(3)),yaw:Number(a.pose.yaw.toFixed(3)),speed:Number(a.motion.speed.toFixed(3)),distance:Number(a.motion.distance.toFixed(2)),walked:Number(a.walked.toFixed(2)),direction:a.motion.direction,waiting:a.waiting,suppressed:a.suppressed}))};}
}
