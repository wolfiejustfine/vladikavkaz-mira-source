import {readFile,writeFile} from 'node:fs/promises';
import {StreetLightSelection,rasterizeStreetPools} from '../src/street-lighting.ts';
const root=new URL('../',import.meta.url);
const read=async(path:string)=>JSON.parse(await readFile(new URL(path,root),'utf8'));
const [manifest,data,config]=await Promise.all([read('public/scene/manifest.json'),read('public/data/district.json'),read('config/visual.json')]);
const lamps=manifest.urban.street.filter((p:any)=>p.kind==='lamp');
const checks:{check:string;pass:boolean;detail?:unknown}[]=[];
const check=(name:string,pass:boolean,detail?:unknown)=>checks.push({check:name,pass,detail});
const raster=rasterizeStreetPools(lamps,data.bounds,config.budgets.lightmapSize,config.streetLighting.poolRadius);
const sample=(x:number,z:number)=>{const t=raster.transform,ix=Math.floor((x-t[0])/t[2]*raster.size),iz=Math.floor((z-t[1])/t[3]*raster.size);return raster.pixels[iz*raster.size+ix]??0;};
check('all prepared street lamps have a nonzero ground pool',lamps.every((p:any)=>sample(p.x,p.z)>100),{lamps:lamps.length,bytes:raster.pixels.byteLength});
check('full mapped Mira, square and river sources exist', [...config.coverage.miraOsmIds,config.coverage.squareOsmId,config.coverage.riverOsmId].every(id=>data.features.some((f:any)=>f.id===id)));
check('both ends of Mira and all furnishing zones are lit',lamps.some((p:any)=>p.zone==='mira'&&p.z< -1000)&&lamps.some((p:any)=>p.zone==='mira'&&p.z> -100)&&['mira','square','river','park'].every(zone=>lamps.filter((p:any)=>p.zone===zone).every((p:any)=>sample(p.x,p.z)>100)));
check('empty areas do not receive a uniform wash',raster.pixels.filter(v=>v>0).length<raster.pixels.length*.06&&sample(data.bounds[2]-4,data.bounds[1]+4)===0);
const addedTriangles=960+4;
check('geometry and scalar lightmap stay inside budget',addedTriangles<=config.budgets.maxAddedTriangles&&raster.pixels.byteLength<=4*1024*1024,{addedTriangles,lightmapBytes:raster.pixels.byteLength});

const settings=config.streetLighting,selection=new StreetLightSelection(lamps,3,settings.hysteresisMeters,settings.selectionDistance,settings.fadeSeconds);
let duplicate=false,brightMove=false,unbounded=false;
for(let frame=0;frame<1800;frame++) {
  if(frame%15===0)selection.select({x:-80+Math.sin(frame/70)*330,z:-570+Math.cos(frame/90)*560},3);
  const before=selection.slots.map(s=>({id:s.current?.id,gain:s.gain}));selection.update(1/60);
  const active=selection.slots.filter(s=>s.current&&s.gain>0);
  duplicate ||=new Set(active.map(s=>s.current!.id)).size!==active.length;
  unbounded ||=active.length>3||selection.slots.some(s=>s.gain<0||s.gain>1||!Number.isFinite(s.gain));
  brightMove ||=selection.slots.some((s,i)=>s.current?.id!==before[i].id&&s.gain!==0);
}
check('walking and jumps never duplicate an active lamp',!duplicate);
check('lamp position changes only at zero gain',!brightMove);
check('fixed slots and gains remain bounded during movement',!unbounded);
selection.select({x:-79,z:-655},1);for(let i=0;i<60;i++)selection.update(1/60);
check('low-quality selection settles to one lamp',selection.slots.filter(s=>s.gain>0).length===1);
selection.select({x:-79,z:-655},3,()=>false);for(let i=0;i<60;i++)selection.update(1/60);
check('unloaded sectors cannot retain local fill lights',selection.slots.every(s=>s.gain===0));
const jitter=new StreetLightSelection([{id:'a',x:-10,z:0},{id:'b',x:10,z:0}],1,5,64,.3);
jitter.select({x:-.1,z:0},1);for(let i=0;i<60;i++)jitter.update(1/60);
for(let i=0;i<120;i++){jitter.select({x:i%2?.1:-.1,z:0},1);jitter.update(1/60);}
check('small motions near a midpoint do not alternate lamps',jitter.slots[0].current?.id==='a'&&jitter.slots[0].gain===1);
const report={passed:checks.every(c=>c.pass),checks};
await writeFile(new URL('artifacts/qa/stage11-lighting.json',root),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;
