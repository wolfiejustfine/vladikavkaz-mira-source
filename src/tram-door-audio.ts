import {TRAM_STOP_DWELL,TRAM_DOOR_SECONDS} from './activity-motion.ts';
import type {RouteStop} from './activity-motion';

export type DoorSound='opening'|'closing';
type Phase='idle'|'opening'|'open'|'closing';
export function tramDoorPhase(stop:RouteStop|null,waiting:number):Phase {
  if(!stop||waiting<=0)return 'idle';
  if(waiting>TRAM_STOP_DWELL-TRAM_DOOR_SECONDS)return 'opening';
  return waiting<=TRAM_DOOR_SECONDS?'closing':'open';
}
/** Detect every transition even while muted, so old events are never replayed. */
export class TramDoorEvents {
  private phase:Phase='idle';
  private stopId:string|null=null;
  update(stop:RouteStop|null,waiting:number):DoorSound|null {
    const phase=tramDoorPhase(stop,waiting),id=stop?.id??null;
    let event:DoorSound|null=null;
    if(phase==='opening'&&(this.phase!=='opening'||id!==this.stopId))event='opening';
    else if(phase==='closing'&&(this.phase!=='closing'||id!==this.stopId))event='closing';
    else if(this.phase==='closing'&&phase==='open'&&id===this.stopId)event='opening';
    this.phase=phase;this.stopId=id;return event;
  }
}
/** Ring once as the scheduled departure approaches; re-arm if the stop is extended. */
export class TramBellEvents {
  private stopId:string|null=null;
  private previous=0;
  private armed=false;
  update(stop:RouteStop|null,waiting:number):boolean {
    const id=stop?.id??null;
    if(!id||waiting<=0){this.stopId=null;this.previous=0;this.armed=false;return false;}
    if(id!==this.stopId){this.stopId=id;this.previous=waiting;this.armed=true;return false;}
    if(waiting>3.5&&this.previous<=2.2)this.armed=true;
    const ring=this.armed&&this.previous>2.2&&waiting<=2.2;
    if(ring)this.armed=false;
    this.previous=waiting;return ring;
  }
}
/** Additional far-field fade; the 3D panner provides the near-field falloff. */
export function tramDoorDistanceFade(distance:number):number {
  if(!Number.isFinite(distance))return 0;
  return Math.max(0,Math.min(1,(110-Math.max(0,distance))/50));
}
