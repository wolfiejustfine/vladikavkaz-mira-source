import clipping from 'polygon-clipping';
import { pointInSurface } from './geo.mjs';
import { linesOf, polygonsOf, bufferLine } from './scene-geometry.mjs';

export function lineSamples(line, spacing, offset = spacing / 2) {
  const result=[]; let traversed=0, next=offset;
  for(let i=1;i<line.length;i++) {
    const a=line[i-1],b=line[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(length<.001)continue;
    while(next<=traversed+length) {
      const t=(next-traversed)/length;
      result.push({point:[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],tangent:[(b[0]-a[0])/length,(b[1]-a[1])/length]}); next+=spacing;
    }
    traversed+=length;
  }
  return result;
}
export function distanceToLine(point,line) {
  let best=Infinity;
  for(let i=1;i<line.length;i++) {
    const a=line[i-1],b=line[i],dx=b[0]-a[0],dz=b[1]-a[1];
    const t=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dz)/(dx*dx+dz*dz||1)));
    best=Math.min(best,Math.hypot(point[0]-a[0]-t*dx,point[1]-a[1]-t*dz));
  }
  return best;
}

export function miraSection(data,z) {
  const paths=data.features.filter(f=>f.kind==='path'&&f.name==='проспект Мира');
  const xs=[];
    for(const f of paths) for(const line of linesOf(f.geometry)) for(let i=1;i<line.length;i++) {
      const a=line[i-1],b=line[i];
      if(z>=Math.min(a[1],b[1])&&z<Math.max(a[1],b[1]))xs.push(a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]));
    }
  return xs.length?[Math.min(...xs),Math.max(...xs)]:null;
}
export function miraEnvelope(data) {
  function section(z) { const s=miraSection(data,z);return s&&s[1]-s[0]>8&&s[1]-s[0]<60?[s[0]-5,s[1]+5]:null; }
  const pieces=[];
  for(let z=-1110;z<-50;z+=5) {
    const a=section(z),b=section(z+5); if(!a||!b)continue;
    pieces.push([[[a[0],z],[a[1],z],[b[1],z+5],[b[0],z+5],[a[0],z]]]);
  }
  return pieces.length?clipping.union(...pieces):[];
}

export function placeUrban(data, trees, settings, bridgeClearances) {
  const features=data.features, water=features.filter(f=>f.kind==='water'), buildings=features.filter(f=>f.kind.startsWith('building'));
  const paths=features.filter(f=>f.kind==='path'), roads=features.filter(f=>f.kind==='road'), rails=features.filter(f=>f.kind==='rail');
  const river=water.slice().sort((a,b)=>b.areaM2-a.areaM2)[0];
  const riverRings=polygonsOf(river.geometry).flatMap(p=>p);
  const street=[], protectedPoint=data.spawnCandidate.position;
  const radius={lamp:.3,bench:1.05,planter:.75,bin:.32};
  const inFeature=(p,f,margin=0)=>p[0]>=f.bounds[0]-margin&&p[0]<=f.bounds[2]+margin&&p[1]>=f.bounds[1]-margin&&p[1]<=f.bounds[3]+margin;
  function clear(point,kind) {
    const r=radius[kind], [x,z]=point;
    if(x<data.bounds[0]+3||x>data.bounds[2]-3||z<data.bounds[1]+3||z>data.bounds[3]-3)return false;
    if(Math.hypot(x-protectedPoint[0],z-protectedPoint[1])<10)return false;
    const samples=[point,...Array.from({length:12},(_,i)=>[x+Math.cos(i*Math.PI/6)*(r+.45),z+Math.sin(i*Math.PI/6)*(r+.45)])];
    if([...water,...buildings].some(f=>inFeature(point,f,r+1)&&samples.some(p=>pointInSurface(p,f.geometry))))return false;
    for(const f of [...paths,...roads,...rails]) {
      const clearance=f.kind==='path'?settings.placement.pathClearHalfWidth+r:f.kind==='rail'?2+r:(f.width?.meters??6)/2+r+.5;
      if(inFeature(point,f,clearance)&&linesOf(f.geometry).some(line=>distanceToLine(point,line)<clearance))return false;
    }
    if(trees.some(t=>Math.hypot(t.x-x,t.z-z)<r+1.3))return false;
    if(street.some(p=>Math.hypot(p.x-x,p.z-z)<r+(radius[p.kind]??.3)+1.2))return false;
    return true;
  }
  function add(kind,point,yaw,zone,source) {
    if(!clear(point,kind))return false;
    street.push({id:`${zone}-${kind}-${street.length}`,kind,x:+point[0].toFixed(3),z:+point[1].toFixed(3),yaw:+yaw.toFixed(6),zone,source}); return true;
  }
  function dressLine(feature,line,zone,spacing) {
    const samples=lineSamples(line,spacing);
    samples.forEach(({point,tangent},i)=>{
      const normal=[-tangent[1],tangent[0]],yaw=-Math.atan2(tangent[1],tangent[0]);
      for(const side of [-1,1]) {
        const width=feature.width?.meters??2, offset=zone==='mira'?width/2+1.0:3.0;
        const p=[point[0]+normal[0]*offset*side,point[1]+normal[1]*offset*side];
        const kind=i%4===0?'planter':i%2===0?'bench':'lamp';
        // Benches face the corridor; paired lamps remain parallel to its edge.
        const angle=kind==='bench'?yaw+(side>0?Math.PI:0):yaw;
        if(add(kind,p,angle,zone,feature.id)&&kind==='bench')add('bin',[p[0]+tangent[0]*2.8,p[1]+tangent[1]*2.8],yaw,zone,feature.id);
      }
    });
  }
  for(const f of paths.filter(f=>f.name==='проспект Мира'))for(const line of linesOf(f.geometry))dressLine(f,line,'mira',settings.placement.miraSpacing);
  // The plaza perimeter is a furnishing strip; the centre and path corridors stay clear.
  for(const plaza of features.filter(f=>f.kind==='plaza'))for(const polygon of polygonsOf(plaza.geometry)) {
    const ring=polygon[0];
    for(const {point,tangent} of lineSamples(ring,22)) {
      let n=[-tangent[1],tangent[0]];
      if(!pointInSurface([point[0]+n[0],point[1]+n[1]],plaza.geometry))n=n.map(v=>-v);
      const p=[point[0]+n[0]*3,point[1]+n[1]*3],yaw=-Math.atan2(tangent[1],tangent[0]);
      add('lamp',p,yaw,'square',plaza.id);
      add('planter',[p[0]+tangent[0]*3,p[1]+tangent[1]*3],0,'square',plaza.id);
      add('bench',[p[0]-tangent[0]*3,p[1]-tangent[1]*3],Math.atan2(n[0],n[1]),'square',plaza.id);
    }
  }
  for(const f of paths.filter(f=>!f.elevation?.bridge&&f.name!=='проспект Мира'&&f.lengthM>18))for(const line of linesOf(f.geometry)) {
    const nearRiver=riverRings.some(r=>line.some(p=>distanceToLine(p,r)<18));
    const inPark=features.some(p=>p.kind==='park'&&p.id==='way/75373792'&&line.some(v=>pointInSurface(v,p.geometry)));
    if(nearRiver&&f.bounds[1]>-440&&f.bounds[3]<150)dressLine(f,line,'river',settings.placement.riverSpacing);
    else if(inPark)dressLine(f,line,'park',settings.placement.parkSpacing);
  }
  // Railing uses the existing physical bank; skip complete bridge approach gaps.
  for(const ring of riverRings)for(let i=1;i<ring.length;i++) {
    const a=ring[i-1],b=ring[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]),count=Math.ceil(length/settings.placement.bankPanelMeters);
    for(let j=0;j<count;j++) {
      const p=[a[0]+(b[0]-a[0])*(j+.5)/count,a[1]+(b[1]-a[1])*(j+.5)/count];
      if(p[1]<settings.placement.centralBankZ[0]||p[1]>settings.placement.centralBankZ[1])continue;
      const aa=[a[0]+(b[0]-a[0])*j/count,a[1]+(b[1]-a[1])*j/count],bb=[a[0]+(b[0]-a[0])*(j+1)/count,a[1]+(b[1]-a[1])*(j+1)/count];
      if([aa,p,bb].some(v=>pointInSurface(v,{type:'MultiPolygon',coordinates:bridgeClearances})))continue;
      street.push({id:`river-rail-${street.length}`,kind:'railing',x:+p[0].toFixed(3),z:+p[1].toFixed(3),yaw:-Math.atan2(b[1]-a[1],b[0]-a[0]),length:length/count,zone:'river',source:river.id});
    }
  }
  if(street.length>settings.technicalFrame.maxProps)throw new Error('Street prop budget exceeded');
  return { street, counts:Object.fromEntries(['lamp','bench','planter','bin','railing'].map(k=>[k,street.filter(p=>p.kind===k).length])), provenance:settings.provenance };
}

export function plazaBorder(data) {
  const pieces=[];
  for(const f of data.features.filter(f=>f.kind==='plaza'))for(const polygon of polygonsOf(f.geometry)) {
    pieces.push(clipping.intersection(bufferLine(polygon[0],2.4),polygonsOf(f.geometry)));
  }
  return pieces.length?clipping.union(...pieces):[];
}
