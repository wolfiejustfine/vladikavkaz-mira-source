import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {facadeVolumes,facadeFrames} from '../public/prototypes/lenina-2d/facades.js';
import {bounds} from '../public/prototypes/lenina-2d/math.js';
const root=new URL('../',import.meta.url);
const district=JSON.parse(await readFile(new URL('public/prototypes/lenina-2d/district.json',root),'utf8'));
const catalog=JSON.parse(await readFile(new URL('public/prototypes/lenina-2d/facades.json',root),'utf8')).buildings;
const output={};
for(const id of ['theatre','officers','mira26','mira28','mira30','mira32','mira34','mira36','mira38','mira40','mira42','mira44','mira46','mira48','mira50','mira52','mira54','mira55','mira31','mira33','mira35','mira37','mira39','mira41','mira43','mira45','mira47','mira49','mira51','mira53']){
  const building=district.buildings.find(b=>b.id===id),definition=catalog.find(d=>d.id===id),B=bounds(building.polygon),origin=[(B.minX+B.maxX)/2,(B.minY+B.maxY)/2];
  const local=p=>[p[0]-origin[0],p[1]-origin[1]];
  const volumes=facadeVolumes(building,definition,definition.config).map(v=>({poly:v.poly.map(local),height:v.height,holes:v.holes.map(r=>r.map(local))}));
  if(id!=='mira54'&&volumes.some(v=>v.holes.length))throw new Error('Unexpected courtyard: '+id);
  const faces=facadeFrames(building,definition,definition.config).map(f=>({a:local(f.a),b:local(f.b),nx:f.nx,ny:f.ny,role:f.role,length:f.length}));
  // The reference images cover the principal and one side. Other exposed walls
  // receive an explicitly approximate regular window rhythm, not blank planes.
  const used=[definition.frontEdge,...(definition.secondaryFaces||[]).map(f=>f.frontEdge)];
  for(let i=0;i<building.polygon.length;i++){
    const j=(i+1)%building.polygon.length;if(used.some(([a,b])=>a===i&&b===j||a===j&&b===i))continue;
    const a=building.polygon[i],b=building.polygon[j],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);if(length<8)continue;
    // A known facade can span multiple collinear polygon edges; do not add duplicate context windows.
    const onFrame=(p,f)=>{const dx=f.b[0]-f.a[0],dy=f.b[1]-f.a[1],l2=dx*dx+dy*dy,t=((p[0]-f.a[0])*dx+(p[1]-f.a[1])*dy)/l2;return t>=-1e-5&&t<=1+1e-5&&Math.abs((p[0]-f.a[0])*dy-(p[1]-f.a[1])*dx)/Math.sqrt(l2)<.02;};
    if(faces.some(f=>f.role!=='context'&&onFrame(local(a),f)&&onFrame(local(b),f)))continue;
    let nx=-dy/length,ny=dx/length;if(nx*((a[0]+b[0])/2-origin[0])+ny*((a[1]+b[1])/2-origin[1])<0){nx=-nx;ny=-ny;}
    faces.push({a:local(a),b:local(b),nx,ny,role:'context',length});
  }
  output[id]={id,origin,volumes,faces,config:definition.config};
}
// The unnamed adjacent building is a contextual approximation; its original
// outline/height are retained, with unverified regular openings.
{
  const b=district.buildings.find(b=>b.id==='annex'),B=bounds(b.polygon),origin=[(B.minX+B.maxX)/2,(B.minY+B.maxY)/2],local=p=>[p[0]-origin[0],p[1]-origin[1]];
  const faces=[];for(let i=0;i<b.polygon.length;i++){
    const a=b.polygon[i],next=b.polygon[(i+1)%b.polygon.length],dx=next[0]-a[0],dy=next[1]-a[1],length=Math.hypot(dx,dy);if(length<8)continue;
    let nx=-dy/length,ny=dx/length;if(nx*((a[0]+next[0])/2-origin[0])+ny*((a[1]+next[1])/2-origin[1])<0){nx=-nx;ny=-ny;}
    faces.push({a:local(a),b:local(next),nx,ny,role:'context',length});
  }
  output.annex={id:'annex',origin,volumes:[{poly:b.polygon.map(local),height:b.height.meters,holes:[]}],faces,config:{floorHeight:3.2,wingBays:6}};
}
await mkdir(new URL('artifacts/cozy-square-facades/',root),{recursive:true});
await writeFile(new URL('artifacts/cozy-square-facades/geometry.json',root),JSON.stringify(output,null,2));
console.log('Prepared footprint-aligned square landmark geometry.');
