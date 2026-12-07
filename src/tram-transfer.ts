import type {PathPose} from './activity-motion';
import type {Position} from './player';

// Door centres match createTramModel; local X is the side, Z is along the car.
export const TRAM_DOOR_CENTRES=[-3.45,2.1] as const;
export interface TramTransfer {kind:'board'|'exit';points:Position[];duration:number;elapsed:number;door:number;side:number}

function worldPoint(pose:PathPose,side:number,along:number):Position {
  return {x:pose.x+Math.cos(pose.yaw)*side+Math.sin(pose.yaw)*along,y:pose.y+.9,z:pose.z-Math.sin(pose.yaw)*side+Math.cos(pose.yaw)*along};
}
export function createTramTransfer(kind:'board'|'exit',pose:PathPose,position:Position,side:number,door?:number):TramTransfer {
  const dx=position.x-pose.x,dz=position.z-pose.z,along=dx*Math.sin(pose.yaw)+dz*Math.cos(pose.yaw);
  const selected=door??TRAM_DOOR_CENTRES.reduce((a,b)=>Math.abs(a-along)<Math.abs(b-along)?a:b);
  const outside=worldPoint(pose,side*1.9,selected),inside=worldPoint(pose,side*.85,selected);
  const points=kind==='board'?[{...position},outside,inside]:[inside,outside,worldPoint(pose,side*3.2,selected)];
  const length=points.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-points[i].x,p.z-points[i].z),0);
  return{kind,points,duration:Math.max(1.3,length/2.5),elapsed:0,door:selected,side};
}
export function tramTransferPosition(transfer:TramTransfer):Position {
  const [a,b,c]=transfer.points,l1=Math.hypot(b.x-a.x,b.z-a.z),l2=Math.hypot(c.x-b.x,c.z-b.z),length=l1+l2;
  const t=Math.max(0,Math.min(1,transfer.elapsed/transfer.duration));
  const distance=length*t,first=distance<l1&&l1>0,start=first?a:b,end=first?b:c,segment=first?l1:l2;
  const u=segment>0?(first?distance:distance-l1)/segment:1;
  return{x:start.x+(end.x-start.x)*u,y:start.y+(end.y-start.y)*u,z:start.z+(end.z-start.z)*u};
}
