import type {DistrictData,DistrictFeature,Point2,Geometry} from './geo/types';
export type StepSurface='stone'|'asphalt'|'gravel';
export function nearestOnLine(points:Point2[],x:number,z:number){let best={x:points[0][0],z:points[0][1],distance:Infinity};for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1))),px=a[0]+dx*t,pz=a[1]+dz*t,distance=Math.hypot(x-px,z-pz);if(distance<best.distance)best={x:px,z:pz,distance};}return best;}
function inRing(ring:Point2[],x:number,z:number){let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;}return inside;}
function inGeometry(g:Geometry,x:number,z:number){const polygons=g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];return polygons.some(p=>inRing(p[0],x,z)&&!p.slice(1).some(r=>inRing(r,x,z)));}
export class AudioWorld {
  readonly river:Point2[];
  private cells=new Map<string,DistrictFeature[]>();
  constructor(data:DistrictData){const river=data.features.find(f=>f.kind==='waterway'&&f.tags.waterway==='river'&&f.name==='Терек');if(!river||river.geometry.type!=='LineString')throw new Error('OSM Terek line missing');this.river=river.geometry.coordinates;
    for(const f of data.features)if(['road','path','plaza','park'].includes(f.kind)){const b=f.bounds,w=(f.width?.meters??0)/2+2;for(let x=Math.floor((b[0]-w)/40);x<=Math.floor((b[2]+w)/40);x++)for(let z=Math.floor((b[1]-w)/40);z<=Math.floor((b[3]+w)/40);z++){const key=x+':'+z;if(!this.cells.has(key))this.cells.set(key,[]);this.cells.get(key)!.push(f);}}
  }
  surface(x:number,z:number):StepSurface {
    const nearby=this.cells.get(Math.floor(x/40)+':'+Math.floor(z/40))??[];let park=false,best:DistrictFeature|null=null,score=Infinity;
    for(const f of nearby){if(f.kind==='park'){park ||= inGeometry(f.geometry,x,z);continue;}let hit=false,d=0;if(f.geometry.type==='LineString'||f.geometry.type==='MultiLineString'){const lines=f.geometry.type==='LineString'?[f.geometry.coordinates]:f.geometry.coordinates;d=Math.min(...lines.map(line=>nearestOnLine(line,x,z).distance));hit=d<Math.max(1.5,(f.width?.meters??2)/2);}else hit=inGeometry(f.geometry,x,z);if(hit){const rank=f.kind==='plaza'?0:f.kind==='path'?1:2,value=rank*100+d;if(value<score){score=value;best=f;}}}
    const material=best?.tags.surface;if(material==='fine_gravel'||material==='gravel'||material==='unpaved')return'gravel';if(best?.kind==='plaza'||best?.kind==='path')return'stone';if(best)return'asphalt';return park?'gravel':'stone';
  }
  riverAt(x:number,z:number){return nearestOnLine(this.river,x,z);}
}
/** Distance-driven steps ignore wall pressure, air time and teleports. */
export class StepCadence {
  private distance=.7;private elapsed=.3;
  reset(){this.distance=.7;this.elapsed=.3;}
  advance(distance:number,dt:number,grounded:boolean,sprint:boolean){if(!grounded||distance>1||distance<0||!Number.isFinite(distance)){this.reset();return false;}if(distance<.002){this.elapsed+=dt;return false;}this.distance+=distance;this.elapsed+=dt;const stride=sprint?2.05:1.65;if(this.distance>=stride&&this.elapsed>=.22){this.distance%=stride;this.elapsed=0;return true;}return false;}
}
