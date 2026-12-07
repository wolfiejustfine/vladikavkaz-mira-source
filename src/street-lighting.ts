export interface LampPosition { id:string; x:number; z:number }
export interface LampSlot { current:LampPosition|null; target:LampPosition|null; gain:number }

/** Fixed slots retain lamp identity; a slot moves only after fading to zero. */
export class StreetLightSelection {
  readonly slots:LampSlot[];
  private lamps:LampPosition[];private hysteresis:number;private distance:number;private fadeSeconds:number;
  constructor(lamps:LampPosition[],count:number,hysteresis:number,distance:number,fadeSeconds:number) {
    this.lamps=lamps;this.hysteresis=hysteresis;this.distance=distance;this.fadeSeconds=fadeSeconds;
    this.slots=Array.from({length:count},()=>({current:null,target:null,gain:0}));
  }
  select(position:{x:number;z:number},limit:number,ready:(p:LampPosition)=>boolean=()=>true) {
    const retained=new Set(this.slots.map(s=>s.target?.id).filter(Boolean));
    const candidates=this.lamps.filter(p=>ready(p)&&Math.hypot(p.x-position.x,p.z-position.z)<this.distance);
    const score=(p:LampPosition)=>Math.hypot(p.x-position.x,p.z-position.z)-(retained.has(p.id)?this.hysteresis:0);
    candidates.sort((a,b)=>score(a)-score(b)||a.id.localeCompare(b.id));
    const wanted=candidates.slice(0,limit),claimed=new Set<string>();
    // Keep surviving assignments in the same shader/light slots.
    this.slots.forEach((slot,i)=>{const match=i<limit?wanted.find(p=>p.id===slot.target?.id):null;slot.target=match??null;if(match)claimed.add(match.id);});
    this.slots.forEach((slot,i)=>{if(i>=limit||slot.target)return;slot.target=wanted.find(p=>!claimed.has(p.id))??null;if(slot.target)claimed.add(slot.target.id);});
  }
  update(dt:number) {
    const amount=Math.max(0,Math.min(dt,.1))/this.fadeSeconds;
    for(const slot of this.slots) {
      if(slot.current?.id!==slot.target?.id) {
        slot.gain=Math.max(0,slot.gain-amount);
        const occupied=slot.target&&this.slots.some(other=>other!==slot&&other.current?.id===slot.target!.id&&other.gain>0);
        if(slot.gain===0&&!occupied){slot.current=slot.target;continue;}
      }
      if(slot.current?.id===slot.target?.id&&slot.current)slot.gain=Math.min(1,slot.gain+amount);
      if(!slot.current)slot.gain=0;
    }
  }
}

export interface PoolLamp extends LampPosition { yaw:number }
export function rasterizeStreetPools(lamps:PoolLamp[],bounds:number[],size:number,radius:number[]) {
  const margin=8,minX=bounds[0]-margin,minZ=bounds[1]-margin,spanX=bounds[2]-bounds[0]+margin*2,spanZ=bounds[3]-bounds[1]+margin*2;
  const pixels=new Uint8Array(size*size),rx=radius[0],rz=radius[1],reach=Math.max(rx,rz);
  for(const lamp of lamps) {
    const sin=Math.sin(lamp.yaw),cos=Math.cos(lamp.yaw);
    const loX=Math.max(0,Math.floor((lamp.x-reach-minX)/spanX*size)),hiX=Math.min(size-1,Math.ceil((lamp.x+reach-minX)/spanX*size));
    const loZ=Math.max(0,Math.floor((lamp.z-reach-minZ)/spanZ*size)),hiZ=Math.min(size-1,Math.ceil((lamp.z+reach-minZ)/spanZ*size));
    for(let z=loZ;z<=hiZ;z++)for(let x=loX;x<=hiX;x++) {
      const dx=minX+(x+.5)/size*spanX-lamp.x,dz=minZ+(z+.5)/size*spanZ-lamp.z;
      const r=Math.hypot((dx*cos-dz*sin)/rx,(dx*sin+dz*cos)/rz);if(r>=1)continue;
      const alpha=r<.35?.85-.35*Math.max(0,(r-.03125)/(.35-.03125)):.5*(1-r)/.65;
      pixels[z*size+x]=Math.min(255,pixels[z*size+x]+Math.round(alpha*255));
    }
  }
  return {pixels,size,transform:[minX,minZ,spanX,spanZ] as [number,number,number,number]};
}
