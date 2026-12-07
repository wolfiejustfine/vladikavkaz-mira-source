export type PathPoint=[number,number,number];
export interface ActorRoute {id:string;points:PathPoint[];closed:boolean;sourceIds:string[];derivedFrom?:string;lengthMeters:number;laneClearance:number}
export interface ActorSpec {id:string;kind:'tram'|'pedestrian';route:string;fraction:number;direction:1|-1;speed:number;seed:number}
export interface ActivityData {
  schemaVersion:1;sourceSha256:string;collisionSha256:string;routes:ActorRoute[];actors:ActorSpec[];
  settings:{tram:{speed:number;acceleration:number;dwellSeconds:number;halfWidth:number;halfLength:number};budgets:{maxPedestrians:number;maxTrams:number;maxTramTriangles:number;maxActorDrawCalls:number};behaviour:{visiblePedestrianRadius:number;visibleTramRadius:number};provenance:string};
}
export interface PathPose {x:number;y:number;z:number;yaw:number}
export function populateSquareCrowd(data:ActivityData):ActivityData {
  const extra=Array.from({length:6},(_,i)=>({id:`mira-extra-${i}`,kind:'pedestrian' as const,route:'mira',fraction:.19+i*.045,direction:(i%2?1:-1) as 1|-1,speed:1.0+(i%3)*.1,seed:18+i}));
  return {...data,actors:[...data.actors,...extra],settings:{...data.settings,budgets:{...data.settings.budgets,maxPedestrians:data.settings.budgets.maxPedestrians+extra.length}}};
}
export interface RouteStop {id:string;name:string;distance:number}
export const TRAM_STOP_DWELL=15;
export const TRAM_DOOR_SECONDS=1.1;
/** Door phase derives from simulation time, so pause freezes the animation. */
export function tramDoorOpening(currentStop:RouteStop|null,waiting:number):number {
  if(!currentStop||waiting<=0)return 0;
  return Math.max(0,Math.min(1,(TRAM_STOP_DWELL-waiting)/TRAM_DOOR_SECONDS,waiting/TRAM_DOOR_SECONDS));
}

/** Arc-length sampling: constant speed on short and long OSM segments alike. */
export class ActivityPath {
  readonly route:ActorRoute;
  readonly distances:number[]=[0];
  readonly length:number;
  constructor(route:ActorRoute){this.route=route;for(let i=1;i<route.points.length;i++){const a=route.points[i-1],b=route.points[i];this.distances.push(this.distances[i-1]+Math.hypot(b[0]-a[0],b[2]-a[2]));}this.length=this.distances.at(-1)!;}
  private position(distance:number) {
    const d=this.route.closed?((distance%this.length)+this.length)%this.length:Math.max(0,Math.min(this.length,distance));
    let lo=0,hi=this.distances.length-1;
    while(lo+1<hi){const m=(lo+hi)>>1;if(this.distances[m]<=d)lo=m;else hi=m;}
    const a=this.route.points[lo],b=this.route.points[lo+1],t=(d-this.distances[lo])/(this.distances[lo+1]-this.distances[lo]||1);
    return{x:a[0]+(b[0]-a[0])*t,y:a[1]+(b[1]-a[1])*t,z:a[2]+(b[2]-a[2])*t};
  }
  sample(distance:number,offset=0,headingSpan=.4):PathPose {
    const p=this.position(distance),a=this.position(distance-headingSpan),b=this.position(distance+headingSpan),yaw=Math.atan2(b.x-a.x,b.z-a.z);
    return{x:p.x+Math.cos(yaw)*offset,y:p.y,z:p.z-Math.sin(yaw)*offset,yaw};
  }
}

export class RouteMotion {
  distance:number;direction:1|-1;speed=0;waiting=0;travelled=0;
  stops:RouteStop[]=[];currentStop:RouteStop|null=null;
  private maximum:number;private acceleration:number;private dwell:number;private path:ActivityPath;
  constructor(path:ActivityPath,fraction:number,direction:1|-1,maximum:number,acceleration:number,dwell:number){this.path=path;this.distance=path.length*fraction;this.direction=direction;this.maximum=maximum;this.acceleration=acceleration;this.dwell=dwell;}
  setStops(stops:RouteStop[]){this.stops=[...stops].filter(s=>s.distance>0&&s.distance<this.path.length).sort((a,b)=>a.distance-b.distance);}
  get nextStop():RouteStop|null {return (this.direction>0?this.stops:this.stops.slice().reverse()).find(s=>(s.distance-this.distance)*this.direction>1e-7)??null;}
  step(dt:number,blocked:boolean) {
    if(this.waiting>0){this.waiting=Math.max(0,this.waiting-dt);this.speed=0;if(!this.waiting)this.currentStop=null;return;}
    const left=this.direction>0?this.path.length-this.distance:this.distance;
    const stop=this.nextStop,stopLeft=stop?Math.abs(stop.distance-this.distance):Infinity;
    const target=blocked?0:this.path.route.closed?this.maximum:Math.min(this.maximum,Math.sqrt(Math.max(0,2*this.acceleration*Math.min(left,stopLeft))));
    const previous=this.speed;
    this.speed+=Math.max(-this.acceleration*dt,Math.min(this.acceleration*dt,target-this.speed));
    const movement=(previous+this.speed)*.5*dt;
    if(stop&&movement>=stopLeft){this.travelled+=stopLeft;this.distance=stop.distance;this.speed=0;this.waiting=this.dwell;this.currentStop=stop;return;}
    this.travelled+=movement;this.distance+=movement*this.direction;
    if(this.path.route.closed){this.distance=((this.distance%this.path.length)+this.path.length)%this.path.length;return;}
    if(this.distance>=this.path.length||this.distance<=0){this.distance=Math.max(0,Math.min(this.path.length,this.distance));this.direction=this.direction===1?-1:1;this.waiting=this.dwell;this.speed=0;}
  }
}

export function approach(value:number,target:number,maximumDelta:number){return value+Math.max(-maximumDelta,Math.min(maximumDelta,target-value));}
export function angleLerp(from:number,to:number,t:number){return from+Math.atan2(Math.sin(to-from),Math.cos(to-from))*t;}
export function tramLocal(p:PathPose,point:{x:number;z:number}) {const dx=point.x-p.x,dz=point.z-p.z;return{side:dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw),along:dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw)};}
