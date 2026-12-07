import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {project,unproject,rect,bounds,blocked,moveCircle,screenDirection,depthCompare,getView,withView,WALK_LIMITS} from '../public/prototypes/lenina-2d/math.js';
import {validateFacade,parseFacade,serializeFacade,facadeSections,rowGroundOpenings,glazedBays,facadeHeight,westUpperBays,atticBays,pairedFrontages,northwestGroundOpenings,residentialBays,brickBays,artisanUpperBays,artisanGroundBays,nikitinaUpperBays,nikitinaGroundBays,nikitinaAttics} from '../public/prototypes/lenina-2d/facade-model.js';
import {frontFrame,facadeView,facadeFrames,facadeVolumes} from '../public/prototypes/lenina-2d/facades.js';
import polygonClipping from 'polygon-clipping';
import {AVENUE,avenueCenterX,roadEdgeX,trackCenterX,tramPosition,avenueSamples,PARKS} from '../public/prototypes/lenina-2d/avenue.js';
import {eastUpperBays,eastGroundBays} from '../public/prototypes/lenina-2d/facade-model.js';
import {petrovskyUpperBays,petrovskyGroundBays} from '../public/prototypes/lenina-2d/facade-model.js';
import {LANDSCAPE_PROPS,PROMENADE,promenadeX,CROSSINGS,FOUNTAIN,SQUARE,SQUARE_BEDS,MONUMENT,MONUMENT_FOOTPRINT,SQUARE_FLOWERS,SQUARE_ROUTES,SQUARE_WALKER_ROUTE,FOUNTAIN_WALK,circle,ribbon} from '../public/prototypes/lenina-2d/landscape.js';
import {tramSpriteTransform} from '../public/prototypes/lenina-2d/cozy-tram.js';
import {rotateTramPoint} from '../public/prototypes/lenina-2d/tram-geometry.js';
import {genericElevation} from '../public/prototypes/lenina-2d/elevation.js';
const limits={minX:-100,maxX:100,minY:WALK_LIMITS.minY,maxY:150};
const collider=polygon=>({polygon,bounds:bounds(polygon)});

test('modeled context buildings preserve all source footprints and elevations in both views',async()=>{
  const {createHash}=await import('node:crypto');const base=new URL('../public/prototypes/lenina-2d/',import.meta.url);
  const district=JSON.parse(await readFile(new URL('district.json',base),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('cozy-context.json',base),'utf8'));
  assert.equal(district.contextBuildings.length,23);assert.equal(Object.keys(catalog.assets).length,46);
  for(const b of district.contextBuildings)for(const view of [-1,1]){
    const item=catalog.assets[b.id+(view===-1?'-sw':'')],B=bounds(b.polygon);assert.ok(item);
    const origin=[(B.minX+B.maxX)/2,(B.minY+B.maxY)/2];assert.deepEqual(item.origin,origin);
    assert.deepEqual(item.sourceFootprint,b.polygon.map(([x,y])=>[x-origin[0],y-origin[1]]));assert.deepEqual(item.elevation,genericElevation(b));assert.equal(item.view,view);
    const bytes=await readFile(new URL(item.file,base));assert.equal(createHash('sha256').update(bytes).digest('hex'),item.sha256);
  }
});

test('modeled flower clusters have four variants and both camera views',async()=>{
  const {createHash}=await import('node:crypto');const base=new URL('../public/prototypes/lenina-2d/',import.meta.url);
  const catalog=JSON.parse(await readFile(new URL('cozy-flowers.json',base),'utf8'));
  assert.equal(Object.keys(catalog.assets).length,8);
  for(let n=0;n<4;n++)for(const view of [-1,1]){
    const item=catalog.assets[`flower-${n}${view===-1?'-sw':''}`];assert.equal(item.variant,n);assert.equal(item.view,view);assert.ok(item.anchor.every(Number.isFinite));
    const bytes=await readFile(new URL(item.file,base));assert.equal(createHash('sha256').update(bytes).digest('hex'),item.sha256);
  }
});

test('cozy tram projection follows the rail centreline and keeps verticals upright in both views',()=>{
  for(const view of [-1,1])for(const yaw of [-.02,0,.035,.09,.14]){
    const {a,c}=tramSpriteTransform(yaw,view),old=project(0,1,0,view),next=project(...rotateTramPoint([0,1,0],yaw),view);
    assert.ok(Math.abs(a*old.x-next.x)<1e-10);assert.ok(Math.abs(c*old.x+old.y-next.y)<1e-10);
    const vertical=project(0,0,1,view);assert.equal(a*vertical.x,vertical.x);assert.equal(c*vertical.x+vertical.y,vertical.y);
  }
});

test('cozy tram has intact modeled assets for both views, directions and all door states',async()=>{
  const {createHash}=await import('node:crypto');const base=new URL('../public/prototypes/lenina-2d/',import.meta.url);
  const catalog=JSON.parse(await readFile(new URL('cozy-tram.json',base),'utf8'));
  for(const direction of [-1,1])for(let door=0;door<5;door++)for(const view of [-1,1]){
    const item=catalog.assets[`tram-${direction}-${door}${view===-1?'-sw':''}`];assert.ok(item);assert.equal(item.view,view);assert.equal(item.direction,direction);assert.equal(item.door,door);assert.ok(item.anchor.every(Number.isFinite));
    const bytes=await readFile(new URL(item.file,base));assert.equal(createHash('sha256').update(bytes).digest('hex'),item.sha256);
  }
  // The doorway faces the alley, so it is visible in this view for each direction.
  for(const direction of [-1,1]){
    const suffix=direction===1?'-sw':'';
    assert.notEqual(catalog.assets[`tram-${direction}-0${suffix}`].sha256,catalog.assets[`tram-${direction}-4${suffix}`].sha256);
  }
});

test('modeled people and props have intact anchors and both camera views',async()=>{
  const {createHash}=await import('node:crypto');
  const base=new URL('../public/prototypes/lenina-2d/',import.meta.url);
  const catalog=JSON.parse(await readFile(new URL('cozy-people-props.json',base),'utf8'));
  for(const name of ['tree','pine','shrub','hedge','hedge-1','bench','bench-1','bench-2','bench-3','lamp','stop','person-idle','person-left','person-right']){
    for(const suffix of ['','-sw']){
      const item=catalog.assets[name+suffix];assert.ok(item,name+suffix);
      assert.equal(item.view,suffix?-1:1);assert.ok(item.pixelsPerMeter>0);
      assert.equal(item.anchor.length,2);assert.ok(item.anchor.every(Number.isFinite));
      const file=await readFile(new URL(item.file,base));assert.equal(createHash('sha256').update(file).digest('hex'),item.sha256);
    }
  }
});

test('layout audit retains all 51 source footprints and four documented subdivisions',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const source=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  assert.equal(data.contextBuildings.length,23);const all=[...data.buildings,...data.contextBuildings];
  assert.equal(new Set(all.map(b=>b.id)).size,55);let exact=0,subdivided=0;
  for(const b of all){
    const f=source.features.find(f=>f.id===b.osmId),rings=f.geometry.coordinates.map(r=>r.slice(0,-1).map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]));
    if(b.placement?.method==='estimated-subdivision'){subdivided++;continue;}
    assert.deepEqual(b.polygon,rings[0],b.id);assert.deepEqual(b.holes||[],rings.slice(1),b.id+' courtyard');exact++;
  }
  assert.equal(exact,51);assert.equal(subdivided,4);
});

test('transverse streets retain source widths and offset axes in metres, without entering buildings',async()=>{
  const {CROSS_STREETS}=await import('../public/prototypes/lenina-2d/avenue.js');
  const {ribbon}=await import('../public/prototypes/lenina-2d/landscape.js');
  const {footprintArea}=await import('../public/prototypes/lenina-2d/layout-metrics.js');
  const source=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  assert.equal(CROSS_STREETS.length,16);
  for(const road of CROSS_STREETS){
    const original=source.features.find(f=>f.id===road.osmId);
    assert.deepEqual(road.points,original.geometry.coordinates.map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]));
    assert.equal(road.width,original.width.meters);
    for(let i=1;i<road.points.length;i++){
      const p=ribbon([road.points[i-1],road.points[i]],road.width);
      assert.ok(Math.abs(Math.hypot(p[0][0]-p[3][0],p[0][1]-p[3][1])-road.width)<1e-8);
    }
    for(const b of [...data.buildings,...data.contextBuildings]){
      const overlap=polygonClipping.intersection([ribbon(road.points,road.width)],[b.polygon,...(b.holes||[])]);
      const area=overlap.reduce((n,p)=>n+footprintArea({polygon:p[0],holes:p.slice(1)}),0);assert.ok(area<.1,road.osmId+' runs into '+b.id);
    }
  }
  const west=CROSS_STREETS.find(s=>s.osmId==='way/1303664493').points.at(-1),east=CROSS_STREETS.find(s=>s.osmId==='way/35073256').points[0];
  assert.ok(east[1]-west[1]>16,'square north road and Kuibysheva must not become a symmetric junction');
});

test('plan measurements use ground coordinates and preserve courtyard subtraction',async()=>{
  const {layoutInventory,measureDistance,footprintArea,frontageGap}=await import('../public/prototypes/lenina-2d/layout-metrics.js');
  assert.equal(measureDistance([2,3],[32,43]),50);
  assert.equal(footprintArea({polygon:rect(0,0,20,30),holes:[rect(0,0,10,10)]}),500);
  assert.equal(frontageGap([[0,0],[0,20]],[[0,25],[0,45]]),5);
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const rows=layoutInventory(data,catalog),m50=rows.find(b=>b.id==='mira50');
  assert.ok(m50.frontage.length>38&&m50.frontage.length<39);assert.equal(m50.northNeighbour,'mira52');assert.ok(m50.gapNorth>20&&m50.gapNorth<21);
  const walls=[...data.buildings,...data.contextBuildings].map(b=>({...b,bounds:bounds(b.polygon)}));
  for(const definition of catalog.buildings){const b=data.buildings.find(b=>b.id===definition.id),f=frontFrame(b,definition),p=f.point(f.length/2,0,7);assert.equal(blocked(p[0],p[1],.48,walls),false,definition.id+' approach');}
});

test('boulevard has a continuous walkable promenade and seven clear transverse approaches',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const walls=[...data.buildings,...(data.contextBuildings||[]),...LANDSCAPE_PROPS,{polygon:MONUMENT_FOOTPRINT}].map(p=>({...p,bounds:bounds(p.polygon)}));
  assert.equal(blocked(44,34,.48,walls),false,'initial spawn');
  for(let y=PROMENADE.north+1;y<WALK_LIMITS.maxY-1;y+=.5)for(const offset of [-.8,0,.8]){
    assert.equal(blocked(promenadeX(y)+offset,y,.48,walls),false,`promenade y=${y} offset=${offset}`);
  }
  assert.equal(CROSSINGS.length,7);
  for(const path of CROSSINGS){
    let p={x:path.points[0][0],y:path.points[0][1]};
    for(const [x,y] of path.points.slice(1)){p=moveCircle(p,x-p.x,y-p.y,.48,walls,WALK_LIMITS);assert.ok(Math.hypot(p.x-x,p.y-y)<.01,path.id);}
  }
  for(const p of LANDSCAPE_PROPS)assert.equal(blocked(p.x,p.y,.1,[...data.buildings,...(data.contextBuildings||[])].map(b=>({...b,bounds:bounds(b.polygon)}))),false,`${p.id} outside buildings`);
});

test('square source boundary and promenade are retained; fountain blocks entry but leaves its circular approach open',async()=>{
  const {inside}=await import('../public/prototypes/lenina-2d/math.js');
  const {STREET_DATA}=await import('../public/prototypes/lenina-2d/avenue-data.js');
  const source=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  for(const record of [STREET_DATA.promenade,STREET_DATA.square,STREET_DATA.fountainWalk,...STREET_DATA.crossPaths]){
    const f=source.features.find(f=>f.id===record.osmId),coordinates=record.polygon?f.geometry.coordinates[0].slice(0,-1):f.geometry.coordinates;
    assert.deepEqual(record.points||record.polygon,coordinates.map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]));
  }
  assert.deepEqual(MONUMENT,{x:10.15,y:53.3});
  for(const bed of SQUARE_BEDS)for(const [x,y] of bed)assert.ok(inside(x,y,SQUARE));
  const walls=LANDSCAPE_PROPS.map(p=>collider(p.polygon));
  assert.ok(blocked(FOUNTAIN.x,FOUNTAIN.y,.48,walls));
  for(const [x,y] of circle(FOUNTAIN.x,FOUNTAIN.y,7.6,128))assert.equal(blocked(x,y,.48,walls),false,'fountain approach');
  assert.ok(FOUNTAIN.y+7.6<WALK_LIMITS.maxY);
});

test('detailed square keeps connected pedestrian routes, the mapped fountain walk and solid furniture',async()=>{
  const {inside}=await import('../public/prototypes/lenina-2d/math.js');
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const props=LANDSCAPE_PROPS.filter(p=>p.id.includes('square')||p.id==='fountain');
  const walls=[...data.buildings,...data.contextBuildings,...LANDSCAPE_PROPS,{polygon:MONUMENT_FOOTPRINT}].map(p=>({...p,bounds:bounds(p.polygon)}));
  const walk=points=>{let pos={x:points[0][0],y:points[0][1]};assert.equal(blocked(pos.x,pos.y,.48,walls),false);
    for(const [x,y] of points.slice(1)){pos=moveCircle(pos,x-pos.x,y-pos.y,.48,walls,WALK_LIMITS);assert.ok(Math.hypot(pos.x-x,pos.y-y)<.01,`route blocked near ${x},${y}`);}};
  for(const path of SQUARE_ROUTES)walk(path.points);
  walk(FOUNTAIN_WALK);walk(SQUARE_WALKER_ROUTE);
  // The NPC must not walk through the flower/grass islands or furniture.
  for(let x=0;x<=12;x+=.25)for(const bed of SQUARE_BEDS)assert.equal(inside(x,92,bed),false);
  for(const p of props){
    assert.equal(blocked(p.x,p.y,.1,walls),true,p.id+' is solid');
    for(const [x,y] of p.polygon)assert.ok(inside(x,y,SQUARE),p.id+' inside square');
  }
  for(const bed of [...SQUARE_BEDS,...SQUARE_FLOWERS]){
    const fountainRing=polygonClipping.intersection([bed],[ribbon(FOUNTAIN_WALK,.9)]);
    assert.equal(fountainRing.length,0,'planting leaves the mapped circular walk clear');
  }
  // Approach both information markers and circulate outside the monument steps.
  walk([[44,34],[35,62],[MONUMENT.x,61],...SQUARE_ROUTES[0].points.slice(4),[FOUNTAIN.x+6.4,FOUNTAIN.y]]);
  walk([[MONUMENT.x-7.4,46.9],[MONUMENT.x+7.4,46.9],[MONUMENT.x+7.4,60],[MONUMENT.x-7.4,60],[MONUMENT.x-7.4,46.9]]);
  const initial={x:FOUNTAIN.x+6.4,y:FOUNTAIN.y};
  const stopped=moveCircle(initial,-5,0,.48,walls,WALK_LIMITS);
  assert.ok(stopped.x>=FOUNTAIN.x+FOUNTAIN.radius+.45,'basin stops the player at the visible rim');
});

test('alley flowerbeds stay in planting strips and leave mapped pedestrian crossings open',async()=>{
  const {ALLEY_FLOWERS,ALLEY_STOPS,PATHS,ribbon}=await import('../public/prototypes/lenina-2d/landscape.js');
  const {inside}=await import('../public/prototypes/lenina-2d/math.js');
  assert.ok(ALLEY_FLOWERS.length>=15);
  assert.ok(Math.min(...ALLEY_FLOWERS.flatMap(b=>b.polygon.map(p=>p[1])))<-350);
  assert.ok(Math.max(...ALLEY_FLOWERS.flatMap(b=>b.polygon.map(p=>p[1])))>90);
  for(const bed of ALLEY_FLOWERS){
    for(const [x,y] of bed.polygon)assert.ok(PARKS.some(p=>inside(x,y,p.polygon)),'flowerbed inside mapped lawn');
    for(const path of PATHS)assert.equal(polygonClipping.intersection([bed.polygon],[ribbon(path.points,path.width)]).length,0,'no planting on paths');
  }
  assert.equal(ALLEY_STOPS.length,6);
  for(const name of ['Кирова','Джанаева','Театральная площадь'])assert.equal(ALLEY_STOPS.filter(s=>s.name===name).length,2);
});

test('tram brakes, dwells with doors open and departs with doors shut at every served stop',async()=>{
  const {TRAM,TRAM_STOPS,TRAM_PHASES,TRAM_START,TRAM_CYCLE,tramAtTime}=await import('../public/prototypes/lenina-2d/tram-route.js');
  const at=t=>tramAtTime((t-TRAM_START+TRAM_CYCLE)%TRAM_CYCLE);
  const stops=TRAM_PHASES.filter(p=>p.kind==='stop');assert.equal(stops.length,3);
  for(const p of stops){
    assert.equal(p.y+5.2,p.stop.y,'front door aligns with sign');
    for(const dt of [.01,2,5,9.99]){const s=at(p.start+dt);assert.equal(s.y,p.y);assert.equal(s.speed,0);assert.equal(s.stop.name,p.stop.name);}
    assert.equal(at(p.start+4).doors,1);assert.equal(at(p.start+.01).doors,0);assert.equal(at(p.start+9.99).doors,0);
    assert.ok(at(p.start-.1).speed<.13,'arrives gently');assert.ok(at(p.start+p.duration+.1).speed<.13,'leaves gently');
  }
  for(let t=0;t<TRAM_CYCLE;t+=.1){const s=tramAtTime(t);assert.ok(s.speed>=0&&s.speed<=TRAM.maxSpeed+.0001);if(s.doors>0)assert.equal(s.speed,0);assert.equal(tramPosition(t).x,trackCenterX(s.y,1));assert.ok(s.y-TRAM.length/2>AVENUE.north&&s.y+TRAM.length/2<AVENUE.trackEnd);}
  assert.ok(at(TRAM_CYCLE-.001).opacity<.001);assert.ok(at(.001).opacity<.001,'wrap hidden at both ends');
  for(const field of ['y','speed','doors','remaining','opacity'])assert.ok(Math.abs(tramAtTime(4)[field]-tramAtTime(4+TRAM_CYCLE)[field])<1e-9,'cycle '+field);
  for(const stop of TRAM_STOPS){const prop=LANDSCAPE_PROPS.find(p=>p.id===stop.id);assert.equal(prop.y,stop.y);assert.equal(prop.variant,stop.variant);}
});

test('tram corridor stays centred on both tracks with clearance along the complete route and in both views',()=>{
  for(let y=AVENUE.north;y<=AVENUE.trackEnd;y+=5){
    const west=roadEdgeX(y,-1),east=roadEdgeX(y,1),mid=avenueCenterX(y);
    assert.ok(Math.abs((east+west)/2-mid)<1e-10);
    assert.ok(Math.abs(west-(trackCenterX(y,0)-AVENUE.trackHalfWidth))<1e-10);
    assert.ok(Math.abs(east-(trackCenterX(y,1)+AVENUE.trackHalfWidth))<1e-10);
    assert.ok(trackCenterX(y,1)-trackCenterX(y,0)>8,'the green boulevard separates the two tracks');
    assert.ok(trackCenterX(y,0)-AVENUE.sleeperHalfWidth>west+1);
    assert.ok(trackCenterX(y,1)+AVENUE.sleeperHalfWidth<east-1);
    for(const view of [-1,1]){
      const a=project(west,y,0,view),b=project(east,y,0,view),m=project(mid,y,0,view);
      assert.ok(Math.hypot((a.x+b.x)/2-m.x,(a.y+b.y)/2-m.y)<1e-9);
    }
  }
  for(let time=0;time<600;time+=.7){
    const p=tramPosition(time);assert.equal(p.x,trackCenterX(p.y,1));
    assert.ok(p.y-5.5>AVENUE.north&&p.y+5.5<AVENUE.south);
  }
});

test('42–48 retain exact cross-address footprints, historical 48 avoids Dom Mody, and the walk connects both rows',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const original=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const walls=data.buildings.map(b=>collider(b.polygon)),points=[];
  for(const [id,osm] of [['mira40','way/323444824'],['mira42','way/378185716'],['mira44','way/269617706'],['mira46','way/323240658'],['mira48','way/323240653']]){
    const b=data.buildings.find(b=>b.id===id),def=catalog.buildings.find(d=>d.id===id);
    assert.equal(b.osmId,osm);assert.equal(def.osmId,osm);
    const source=original.features.find(f=>f.id===osm).geometry.coordinates[0].slice(0,-1).map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]);
    assert.deepEqual(b.polygon,source);
    const frame=frontFrame(b,def);assert.equal(facadeView(b,def),-1);
    const [x,y]=frame.point(frame.length/2,0,7);assert.ok(y>WALK_LIMITS.minY);assert.equal(blocked(x,y,.48,walls),false);points.push({x,y});
    // Walk into every new front wall and verify that the collision remains solid.
    let player={x,y};for(let i=0;i<200;i++)player=moveCircle(player,-frame.nx*.15,-frame.ny*.15,.48,walls,WALK_LIMITS);
    assert.equal(blocked(player.x,player.y,.47,walls),false);
    const start=frame.point(frame.length/2);assert.ok(Math.hypot(player.x-start[0],player.y-start[1])<1);
  }
  const b=data.buildings.find(b=>b.id==='mira47'),f=frontFrame(b,catalog.buildings.find(d=>d.id==='mira47')),[x,y]=f.point(f.length/2,0,7);points.push({x,y});
  for(let i=1;i<points.length;i++){
    let pos={...points[i-1]},target=points[i];const count=Math.ceil(Math.hypot(target.x-pos.x,target.y-pos.y)/.2),dx=(target.x-pos.x)/count,dy=(target.y-pos.y)/count;
    for(let n=0;n<count;n++)pos=moveCircle(pos,dx,dy,.48,walls,WALK_LIMITS);
    assert.ok(Math.hypot(pos.x-target.x,pos.y-target.y)<.01,`Street route ${i} must remain open`);
  }
});

test('eastern facade window edits preserve independent shop rows and bounded geometry',async()=>{
  const {buildings}=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  for(const id of ['mira42','mira44','mira46','mira48']){
    const c=buildings.find(b=>b.id===id).config;
    for(const count of [3,7,12])for(const width of [.42,.78]){
      const edited={...c,wingBays:count,windowWidth:width},upper=eastUpperBays(edited);
      let end=0;for(const b of upper){assert.ok(b.u-b.width/2>=end);end=b.u+b.width/2;assert.ok(end<=1);}
      assert.deepEqual(eastGroundBays(edited),eastGroundBays(c));
      assert.equal(facadeSections(edited).length,1);assert.ok(facadeHeight(edited)>2*edited.floorHeight+1.6);
    }
  }
});

test('isometric ground projection round-trips and movement follows the screen without diagonal acceleration',()=>{
  for(const [x,y] of [[-18.6,53.1],[0,0],[89.2,-21]]){const p=project(x,y),q=unproject(p.x,p.y);assert.ok(Math.abs(x-q.x)<1e-10&&Math.abs(y-q.y)<1e-10);}
  for(const [h,v] of [[1,0],[0,-1],[1,1],[-1,1]]){const d=screenDirection(h,v);assert.ok(Math.abs(Math.hypot(d.x,d.y)-1)<1e-10);}
  const r=screenDirection(1,0),s=project(r.x,r.y);assert.ok(s.x>0&&Math.abs(s.y)<1e-10);
});
test('both fixed cameras preserve screen-relative movement and foreground depth',()=>{
  for(const sign of [1,-1]){
    for(const [x,y] of [[-18.6,53.1],[89.2,-21]]){const p=project(x,y,0,sign),q=unproject(p.x,p.y,sign);assert.ok(Math.hypot(q.x-x,q.y-y)<1e-10);}
    for(const [h,v] of [[1,0],[0,-1],[1,1]]){const d=screenDirection(h,v,sign),p=project(d.x,d.y,0,sign);assert.ok(Math.abs(Math.hypot(d.x,d.y)-1)<1e-10);if(!h)assert.ok(Math.abs(p.x)<1e-10);if(!v)assert.ok(Math.abs(p.y)<1e-10);}
    const building={id:'house',x:0,y:0,bounds:bounds(rect(0,0,12,12))};
    const near={id:'hero',x:sign*7,y:0,bounds:bounds(rect(sign*7,0,.7,.7))};
    assert.ok(depthCompare(building,near,sign)<0);
    assert.ok(depthCompare(near,building,sign)>0);
  }
  assert.throws(()=>withView(-1,()=>{throw new Error('preview');}));assert.equal(getView(),1);
});
test('reference presets round-trip without metadata and retain their distinct architectural rhythm',async()=>{
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const ids=catalog.buildings.map(b=>b.id);
  for(const def of catalog.buildings){const copy=parseFacade(serializeFacade(def.config,ids),ids);assert.deepEqual(copy,def.config);const sections=facadeSections(copy);assert.equal(sections[0].start,0);assert.ok(Math.abs(sections.at(-1).end-1)<1e-10);assert.ok(sections.every(s=>s.span>0&&s.bays>=1));}
  const a=facadeSections(catalog.buildings[0].config),b=facadeSections(catalog.buildings[1].config);
  assert.deepEqual(a.map(s=>s.bays),[3,5]);assert.ok(a[0].height>a[1].height);
  assert.deepEqual(b.map(s=>s.bays),[6,1,6]);assert.equal(b[1].shape,'triple');assert.equal(b[1].attic,true);
});
test('facade import rejects dangerous keys, unsupported data and unbounded drawing costs',async()=>{
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const base=catalog.buildings[0].config,ids=['mira26','mira28'];
  for(const change of [{schemaVersion:2},{buildingId:'hotel'},{wingBays:9999},{wingBays:3.5},{floorHeight:NaN},{floorHeight:Infinity},{windowWidth:0},{template:'unknown'},{windowShape:'script'}])assert.throws(()=>validateFacade({...base,...change},ids));
  assert.throws(()=>validateFacade({...base,colors:{...base.colors,wall:'url(javascript:bad)'}},ids));
  assert.throws(()=>validateFacade({...base,details:{...base.details,balconies:'true'}},ids));
  assert.throws(()=>parseFacade(JSON.stringify(base).replace('{','{"__proto__":{"polluted":true},'),ids));
  assert.throws(()=>parseFacade(' '.repeat(16001),ids));assert.throws(()=>parseFacade('{broken',ids));
  assert.equal({}.polluted,undefined);
});
test('v1 saves from the original two-house editor keep their edits when shutters are added',async()=>{
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const old=structuredClone(catalog.buildings.find(b=>b.id==='mira26').config);
  delete old.details.shutters;old.floorHeight=4.7;old.colors.wall='#abc123';old.details.balconies=false;
  const upgraded=parseFacade(JSON.stringify(old),catalog.buildings.map(b=>b.id));
  assert.equal(upgraded.details.shutters,false);assert.equal(upgraded.floorHeight,4.7);assert.equal(upgraded.colors.wall,'#abc123');assert.equal(upgraded.details.balconies,false);
  assert.throws(()=>validateFacade({...upgraded,details:{...upgraded.details,shutters:'yes'}},['mira26']));
});
test('new row templates keep independently spaced ground openings inside the frontage',async()=>{
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  for(const id of ['mira30','mira32','mira36']){
    const config=catalog.buildings.find(b=>b.id===id).config,openings=rowGroundOpenings(config);
    assert.ok(openings.length>0&&openings.some(o=>o.door));
    let previousEnd=0;
    for(const o of openings){assert.ok(o.width>0&&o.u-o.width/2>=previousEnd);previousEnd=o.u+o.width/2;assert.ok(previousEnd<1);}
    const changed=rowGroundOpenings({...config,wingBays:7});
    if(id!=='mira32')assert.deepEqual(changed,openings); // Shop entrances are not cloned for every upper window.
    else assert.equal(changed.length,7);
  }
});

test('34 has a raised five-bay centre and 36 keeps its gate independent of upper windows',async()=>{
  const {buildings}=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const mansion=buildings.find(b=>b.id==='mira34').config,row=buildings.find(b=>b.id==='mira36').config;
  const sections=facadeSections(mansion);
  assert.deepEqual(sections.map(s=>s.height/mansion.floorHeight),[2,2.75,2]);
  assert.deepEqual(sections.map(s=>s.bays),[3,5,3]);
  assert.deepEqual(facadeSections({...mansion,wingBays:4}).map(s=>s.bays),[4,5,4]);
  assert.equal(row.wingBays,9);assert.equal(row.windowShape,'rect');
  assert.equal(rowGroundOpenings(row).filter(o=>o.gate).length,1);
  assert.ok(rowGroundOpenings(row).find(o=>o.gate).width>.15);
});

test('estimated 34/36 split preserves the parent outline without overlapping floors or blocking the street',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const original=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const parent=original.features.find(s=>s.id==='way/943235071').geometry.coordinates[0].slice(0,-1).map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]);
  const [a,b]=['mira34','mira36'].map(id=>data.buildings.find(b=>b.id===id));
  for(const part of [a,b]){assert.equal(part.osmId,'way/943235071');assert.equal(part.placement.method,'estimated-subdivision');}
  const area=multi=>multi.reduce((sum,poly)=>sum+poly.reduce((s,ring,i)=>s+(i?-1:1)*Math.abs(ring.reduce((r,p,j)=>{const q=ring[(j+1)%ring.length];return r+p[0]*q[1]-q[0]*p[1];},0)/2),0),0);
  assert.ok(area(polygonClipping.intersection([a.polygon],[b.polygon]))<.0001);
  const union=polygonClipping.union([a.polygon],[b.polygon]);
  assert.ok(area(polygonClipping.xor(union,[parent]))<.0001);
  const walls=data.buildings.map(b=>collider(b.polygon)),points=['mira32','mira34','mira36'].map(id=>{
    const f=frontFrame(data.buildings.find(b=>b.id===id),catalog.buildings.find(d=>d.id===id));return f.point(f.length/2,0,7);
  });
  assert.ok(points[2][1]<points[1][1]&&points[1][1]<points[0][1]);
  for(let i=1;i<points.length;i++)for(let t=0;t<=1;t+=.01){const [x,y]=points[i-1].map((v,j)=>v+(points[i][j]-v)*t);assert.ok(y>-138);assert.equal(blocked(x,y,.48,walls),false);}
});
test('individually mapped houses reuse exact source footprints and their street approaches connect',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const original=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const walls=data.buildings.map(b=>collider(b.polygon)),approaches=[];
  for(const id of ['mira26','mira28','mira30','mira32','mira38','mira40']){
    const b=data.buildings.find(b=>b.id===id),def=catalog.buildings.find(d=>d.id===id),f=frontFrame(b,def);
    const source=original.features.find(s=>s.id===b.osmId),ring=source.geometry.coordinates[0].slice(0,-1).map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]);
    assert.deepEqual(b.polygon,ring);
    const p=f.point(f.length/2,0,7);approaches.push(p);assert.ok(p[1]>-200);assert.equal(blocked(p[0],p[1],.48,walls),false);
  }
  for(let i=1;i<approaches.length;i++){
    const a=approaches[i-1],b=approaches[i];
    for(let t=0;t<=1;t+=.02)assert.equal(blocked(a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),.48,walls),false);
  }
});

test('pre-turret v1 saves retain all six houses and reject non-boolean turret flags',async()=>{
  const {buildings}=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const ids=buildings.map(b=>b.id);
  for(const def of buildings.slice(0,6)){
    const old=structuredClone(def.config);delete old.details.turret;old.colors.wall='#123456';old.floorHeight=4.65;
    const parsed=parseFacade(JSON.stringify(old),ids);
    assert.equal(parsed.details.turret,false);assert.equal(parsed.colors.wall,'#123456');assert.equal(parsed.floorHeight,4.65);
    assert.deepEqual({...parsed.details,turret:undefined},{...old.details,turret:undefined});
  }
  const tower=buildings.find(b=>b.id==='mira40').config;
  assert.throws(()=>validateFacade({...tower,details:{...tower.details,turret:'true'}},ids));
  assert.ok(facadeHeight(tower)>facadeHeight({...tower,details:{...tower.details,turret:false}}));
});

test('38 glazing edits preserve structural bays and the 38/40 courtyard recesses remain open',async()=>{
  const {buildings}=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const config=buildings.find(b=>b.id==='mira38').config,bays=glazedBays(config),changed=glazedBays({...config,wingBays:8});
  assert.equal(bays.filter(b=>b.entrance).length,1);assert.equal(bays.filter(b=>!b.end&&!b.entrance).length,2);
  for(let i=0;i<bays.length;i++){
    const a=bays[i],b=changed[i];assert.equal(a.u,b.u);assert.equal(a.width,b.width);
    assert.ok(a.u-a.width/2>0&&a.u+a.width/2<1);
    if(i)assert.ok(a.u-a.width/2>bays[i-1].u+bays[i-1].width/2);
    assert.equal(b.columns,a.end||a.entrance?a.columns:8);
  }
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const walls=data.buildings.map(b=>collider(b.polygon));
  assert.equal(blocked(61,-132,.48,walls),false); // 38: courtyard between the two wings.
  assert.equal(blocked(65,-166,.48,walls),false); // 40: the L-shaped building's recess.
  assert.equal(blocked(48,-130,.48,walls),true); // 38: actual frontage stays solid.
  assert.equal(blocked(44,-166,.48,walls),true); // 40: actual frontage stays solid.
});
test('street facades face the avenue and editing leaves both real footprints intact',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const original=JSON.stringify(data),walls=data.buildings.map(b=>collider(b.polygon));
  for(const def of catalog.buildings){
    const b=data.buildings.find(b=>b.id===def.id),f=frontFrame(b,def),p=f.point(f.length/2,0,7);
    assert.equal(b.osmId,def.osmId);const sign=/^mira/.test(def.id)?(Number(def.id.slice(4))%2?1:-1):1;assert.ok(sign*f.nx>.9);assert.equal(facadeView(b,def),sign);assert.ok(sign*f.nx+f.ny>0);assert.equal(blocked(p[0],p[1],.48,walls),false);
    const moved=moveCircle({x:p[0],y:p[1]},-f.nx*20,-f.ny*20,.48,walls,limits);
    assert.equal(blocked(moved.x,moved.y,.48,walls),false);assert.ok(Math.hypot(moved.x-p[0],moved.y-p[1])<8);
    facadeSections({...def.config,floorHeight:5.2,wingBays:8});
  }
  assert.equal(JSON.stringify(data),original);
});
test('swept substeps stop fast movement at thin walls and permit sliding',()=>{
  const wall=collider(rect(0,0,.15,10));
  const p=moveCircle({x:-3,y:0},12,0,.48,[wall],limits);
  assert.ok(p.x<-.5&&!blocked(p.x,p.y,.48,[wall]));
  const slide=moveCircle({x:-.6,y:-2},4,3,.48,[wall],limits);
  assert.ok(slide.x<-.5&&slide.y>.9);
});
test('actual OSM hotel contour is solid and the outside pedestrian approach remains open',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const hotel=collider(data.buildings.find(b=>b.id==='hotel').polygon);
  assert.equal(blocked(0,0,.48,[hotel]),true);
  assert.equal(blocked(-5,22,.48,[hotel]),false);
  const p=moveCircle({x:-5,y:25},0,-40,.48,[hotel],limits);
  assert.ok(p.y>14&&p.y<20&&!blocked(p.x,p.y,.48,[hotel]));
});
test('large multi-cell building does not conceal a character standing at its front or side',()=>{
  const building={id:'building',x:5,y:5,bounds:bounds(rect(5,5,10,10))};
  const front={id:'player',x:1,y:11,bounds:bounds(rect(1,11,.7,.7))};
  const back={id:'player',x:1,y:-1,bounds:bounds(rect(1,-1,.7,.7))};
  const side={id:'player',x:11,y:1,bounds:bounds(rect(11,1,.7,.7))};
  assert.ok(depthCompare(building,front)<0);assert.ok(depthCompare(building,side)<0);assert.ok(depthCompare(building,back)>0);
});


test('west-side source split preserves the unaddressed outline and courtyard',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const original=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const ring=id=>original.features.find(s=>s.id===id).geometry.coordinates[0].slice(0,-1).map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]);
  const a=data.buildings.find(b=>b.id==='mira33'),b=data.buildings.find(b=>b.id==='mira35'),house31=data.buildings.find(b=>b.id==='mira31');
  assert.deepEqual(house31.polygon,ring('way/943236543'));assert.equal(house31.placement.method,'reference-address-match');
  for(const part of [a,b]){assert.equal(part.osmId,'way/323444825');assert.equal(part.placement.method,'estimated-subdivision');}
  const area=multi=>multi.reduce((sum,poly)=>sum+poly.reduce((s,r,i)=>s+(i?-1:1)*Math.abs(r.reduce((n,p,j)=>{const q=r[(j+1)%r.length];return n+p[0]*q[1]-q[0]*p[1];},0)/2),0),0);
  assert.ok(area(polygonClipping.intersection([a.polygon],[b.polygon]))<.0001);
  assert.ok(area(polygonClipping.xor(polygonClipping.union([a.polygon],[b.polygon]),[ring(a.osmId)]))<.0001);
  const walls=data.buildings.map(b=>collider(b.polygon));
  assert.equal(blocked(-23,-52,.48,walls),false); // Existing narrow courtyard passage.
  const points=['mira31','mira33'].map(id=>{const f=frontFrame(data.buildings.find(b=>b.id===id),catalog.buildings.find(d=>d.id===id));assert.ok(f.a[1]>f.b[1]);return f.point(f.length/2,0,7);});
  assert.ok(points[1][1]<points[0][1]);
  for(let t=0;t<=1;t+=.01)assert.equal(blocked(points[0][0]+t*(points[1][0]-points[0][0]),points[0][1]+t*(points[1][1]-points[0][1]),.48,walls),false);
});

test('west roof identities survive edited window counts and original eight v1 presets round-trip',async()=>{
  const {buildings}=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const ids=buildings.map(b=>b.id);
  for(const def of buildings.slice(0,8)){const old={...def.config,floorHeight:4.65,colors:{...def.config.colors,wall:'#123456'}};assert.deepEqual(parseFacade(serializeFacade(old,ids),ids),old);}
  for(const [id,count] of [['mira31',1],['mira33',5]]){
    const c=buildings.find(b=>b.id===id).config,edited={...c,wingBays:9};
    assert.equal(atticBays(c).length,count);assert.deepEqual(atticBays(c),atticBays(edited));
    assert.equal(westUpperBays(edited).length,9);
    for(const bay of atticBays(c)){assert.ok(bay.u-bay.width/2>=0&&bay.u+bay.width/2<=1);assert.ok(2*c.floorHeight+bay.height<facadeHeight(c));}
  }
});


test('35 replaces the northern placeholder and 37 keeps its complete concave source footprint',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const original=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  assert.ok(!data.buildings.some(b=>b.id==='west-next-shell'));
  const b=data.buildings.find(b=>b.id==='mira37'),source=original.features.find(s=>s.id===b.osmId);
  assert.equal(source.tags['addr:housenumber'],'37');
  assert.deepEqual(b.polygon,source.geometry.coordinates[0].slice(0,-1).map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]));
  const walls=data.buildings.map(b=>collider(b.polygon));
  assert.equal(blocked(-32,-112,.48,walls),false); // Western courtyard recess of 37.
  const points=['mira33','mira35','mira37'].map(id=>{const building=data.buildings.find(b=>b.id===id),def=catalog.buildings.find(d=>d.id===id),f=frontFrame(building,def);assert.equal(facadeView(building,def),1);return f.point(f.length/2,0,7);});
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];assert.ok(b[1]<a[1]);
    for(let t=0;t<=1;t+=.01)assert.equal(blocked(a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),.48,walls),false);
  }
});

test('37 keeps two distinct frontages and both houses preserve independent lower entrances',async()=>{
  const {buildings}=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const c=buildings.find(b=>b.id==='mira37').config,sections=pairedFrontages(c);
  assert.deepEqual(sections.map(s=>s.windows.length),[11,10]);
  const changed=pairedFrontages({...c,wingBays:8});assert.deepEqual(changed.map(s=>s.windows.length),[14,16]);
  assert.deepEqual(changed.map(s=>[s.start,s.end]),sections.map(s=>[s.start,s.end]));
  for(const section of changed){let end=0;for(const w of section.windows){assert.ok(w.u-w.width/2>end);end=w.u+w.width/2;assert.ok(end<1);}}
  for(const id of ['mira35','mira37']){
    const c=buildings.find(b=>b.id===id).config,ground=northwestGroundOpenings(c);let end=0;
    assert.deepEqual(northwestGroundOpenings({...c,wingBays:8}),ground);
    assert.ok(ground.some(o=>o.door));
    for(const o of ground){assert.ok(o.u-o.width/2>end);end=o.u+o.width/2;assert.ok(end<1);}
  }
});


test('39/41 use photo-led storey counts and bounded balcony/shop rhythms',async()=>{
  const {buildings}=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const a=buildings.find(d=>d.id==='mira39').config,b=buildings.find(d=>d.id==='mira41').config;
  assert.equal(facadeSections(a)[0].height,3*a.floorHeight);assert.equal(facadeSections(b)[0].height,b.floorHeight+1.1);
  assert.equal(residentialBays(a).length,10);assert.equal(residentialBays(a).filter(b=>b.balcony).length,2);
  assert.equal(brickBays(b,'front').length,2);assert.equal(brickBays(b,'return').length,4);assert.equal(brickBays(b,'corner').length,1);
  assert.deepEqual(brickBays({...b,wingBays:12},'corner'),brickBays(b,'corner'));
  for(const n of [3,12])for(const role of ['front','return','corner']){
    let end=0;for(const bay of brickBays({...b,wingBays:n,windowWidth:.78},role)){assert.ok(bay.u-bay.width/2>end);end=bay.u+bay.width/2;assert.ok(end<1);}
  }
});

test('41 secondary elevations meet at the mapped chamfer and cannot be injected by JSON',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const def=catalog.buildings.find(d=>d.id==='mira41'),b=data.buildings.find(b=>b.id===def.id),faces=facadeFrames(b,def,def.config);
  const [front,side,corner]=faces;
  assert.deepEqual(faces.map(f=>f.role),['front','return','corner']);
  assert.deepEqual(side.b,corner.a);assert.deepEqual(corner.b,front.a);
  assert.ok(front.nx>.9&&side.ny>.9&&corner.nx>.65&&corner.ny>.65);
  assert.ok(faces.every(f=>f.nx+f.ny>0));assert.ok(-side.nx+side.ny>0);assert.ok(-front.nx+front.ny<0);
  assert.equal(facadeFrames(b,def,{...def.config,template:'three-storey-balconies'}).length,1);
  assert.throws(()=>parseFacade(JSON.stringify({...def.config,secondaryFaces:def.secondaryFaces}),catalog.buildings.map(b=>b.id)));
});

test('39 to 41 is reachable beyond the old boundary and retains exact source outlines',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const source=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const walls=data.buildings.map(b=>collider(b.polygon)),points=[];
  for(const id of ['mira37','mira39','mira41']){
    const b=data.buildings.find(b=>b.id===id),f=frontFrame(b,catalog.buildings.find(d=>d.id===id));
    const original=source.features.find(s=>s.id===b.osmId);
    assert.deepEqual(b.polygon,original.geometry.coordinates[0].slice(0,-1).map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]));
    const [x,y]=f.point(f.length/2,0,7);points.push({x,y});
    assert.ok(y>WALK_LIMITS.minY+.5&&x>WALK_LIMITS.minX+.5);
    assert.equal(blocked(x,y,.48,walls),false);
  }
  assert.ok(points[2].y<-200);
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],m=moveCircle(a,b.x-a.x,b.y-a.y,.48,walls,WALK_LIMITS);
    assert.ok(Math.hypot(m.x-b.x,m.y-b.y)<.001);
  }
  assert.equal(blocked(-35,-213,.48,walls),false);
});


test('43/45 keep photographic upper rhythms independent of shop entrances and niches',async()=>{
  const {buildings}=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const a=buildings.find(b=>b.id==='mira43').config,b=buildings.find(b=>b.id==='mira45').config;
  assert.equal(artisanUpperBays(a).length,8);assert.equal(artisanUpperBays(b).length,12);
  assert.equal(artisanUpperBays(b).filter(o=>o.ornate).length,4);
  assert.equal(artisanGroundBays(a).filter(o=>o.door).length,2);
  assert.equal(artisanGroundBays(b).filter(o=>o.niche).length,4);
  for(const config of [a,b]){
    assert.equal(facadeSections(config)[0].height,2*config.floorHeight);
    assert.deepEqual(artisanGroundBays({...config,wingBays:3}),artisanGroundBays(config));
    for(const n of [3,12])for(const role of ['front','corner']){
      let end=0;for(const bay of artisanUpperBays({...config,wingBays:n,windowWidth:.78},role)){
        assert.ok(bay.u-bay.width/2>end);end=bay.u+bay.width/2;assert.ok(end<1);
      }
    }
  }
});

test('43 and 45 preserve source footprints, the corner joins the front and the northern walk is open',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const source=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const walls=data.buildings.map(b=>collider(b.polygon)),points=[];
  for(const id of ['mira41','mira43','mira45']){
    const b=data.buildings.find(b=>b.id===id),def=catalog.buildings.find(d=>d.id===id),f=frontFrame(b,def);
    const original=source.features.find(s=>s.id===b.osmId);
    assert.deepEqual(b.polygon,original.geometry.coordinates[0].slice(0,-1).map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]));
    const [x,y]=f.point(f.length/2,0,7);points.push({x,y});
    assert.ok(y>WALK_LIMITS.minY+.5&&x>WALK_LIMITS.minX+.5);assert.equal(blocked(x,y,.48,walls),false);
    if(id==='mira45'){
      const [front,corner]=facadeFrames(b,def,def.config);
      assert.deepEqual(corner.b,front.a);assert.ok(corner.nx+corner.ny>0&&-corner.nx+corner.ny>0);
      assert.equal(facadeFrames(b,def,{...def.config,template:'brick-white-frames'}).length,1);
      assert.throws(()=>parseFacade(JSON.stringify({...def.config,secondaryFaces:def.secondaryFaces}),catalog.buildings.map(b=>b.id)));
    }
  }
  assert.ok(points[2].y<-250);
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],m=moveCircle(a,b.x-a.x,b.y-a.y,.48,walls,WALK_LIMITS);
    assert.ok(Math.hypot(m.x-b.x,m.y-b.y)<.001);
  }
  assert.equal(blocked(-40,-258,.48,walls),false); // 45: courtyard recess stays open.
});


test('47/49 keep their attics and independent shop rows when upper windows change',async()=>{
  const {buildings}=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const a=buildings.find(b=>b.id==='mira47').config,b=buildings.find(b=>b.id==='mira49').config;
  assert.equal(nikitinaUpperBays(a).length,8);assert.equal(nikitinaUpperBays(b).length,6);
  assert.equal(nikitinaUpperBays(b).filter(o=>o.pediment).length,2);
  assert.equal(nikitinaGroundBays(a).length,4);assert.ok(nikitinaGroundBays(a).every(o=>o.columns===3));
  assert.equal(nikitinaGroundBays(a).filter(o=>o.door).length,2);assert.equal(nikitinaGroundBays(b).filter(o=>o.door).length,1);
  assert.equal(nikitinaAttics(a).length,2);assert.equal(nikitinaAttics(b).length,0);assert.equal(nikitinaAttics(b,'corner').length,1);
  for(const config of [a,b])for(const n of [3,12])for(const role of ['front','corner']){
    assert.deepEqual(nikitinaGroundBays({...config,wingBays:n},role),nikitinaGroundBays(config,role));
    assert.deepEqual(nikitinaAttics({...config,wingBays:n},role),nikitinaAttics(config,role));
    let end=0;for(const bay of nikitinaUpperBays({...config,wingBays:n,windowWidth:.78},role)){
      assert.ok(bay.u-bay.width/2>end);end=bay.u+bay.width/2;assert.ok(end<1);
    }
  }
});

test('47 north and 49 south chamfers retain real orientations, footprints and street access',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const source=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const walls=data.buildings.map(b=>collider(b.polygon)),points=[];
  for(const id of ['mira45','mira47','mira49']){
    const b=data.buildings.find(b=>b.id===id),def=catalog.buildings.find(d=>d.id===id),f=frontFrame(b,def);
    const original=source.features.find(s=>s.id===b.osmId);
    assert.deepEqual(b.polygon,original.geometry.coordinates[0].slice(0,-1).map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]));
    const [x,y]=f.point(f.length/2,0,7);points.push({x,y});
    assert.ok(y>WALK_LIMITS.minY+.5&&x>WALK_LIMITS.minX+.5);assert.equal(blocked(x,y,.48,walls),false);
    if(id==='mira45')continue;
    const [front,corner]=facadeFrames(b,def,def.config);
    if(id==='mira47'){
      assert.deepEqual(front.b,corner.a);assert.ok(corner.ny<-.9);
      assert.ok(corner.nx+corner.ny<0&&-corner.nx+corner.ny<0); // Never mirror a northern face toward the south.
    }else{assert.deepEqual(corner.b,front.a);assert.ok(corner.nx>.7&&corner.ny>.5);}
    assert.equal(facadeFrames(b,def,{...def.config,template:'brick-white-frames'}).length,1);
    assert.throws(()=>parseFacade(JSON.stringify({...def.config,secondaryFaces:def.secondaryFaces}),catalog.buildings.map(b=>b.id)));
  }
  assert.ok(points[2].y<-305);
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],m=moveCircle(a,b.x-a.x,b.y-a.y,.48,walls,WALK_LIMITS);
    assert.ok(Math.hypot(m.x-b.x,m.y-b.y)<.001);
  }
  assert.equal(blocked(-45,-280,.48,walls),false); // 47's concave courtyard, outside the walk strip.
});


test('50 and 52 retain source outlines, distinguish source address 48, and extend the walk to Petrovsky',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const source=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const walls=data.buildings.map(b=>collider(b.polygon)),points=[];
  for(const [id,osm] of [['mira48','way/323240653'],['mira50','way/202260343'],['mira52','way/332189281']]){
    const b=data.buildings.find(b=>b.id===id),def=catalog.buildings.find(d=>d.id===id),original=source.features.find(f=>f.id===osm);
    assert.equal(b.osmId,osm);assert.equal(def.osmId,osm);
    assert.deepEqual(b.polygon,original.geometry.coordinates[0].slice(0,-1).map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]));
    if(id==='mira50'){assert.equal(original.tags['addr:housenumber'],'48');assert.equal(b.placement.displayAddress,'проспект Мира, 50');}
    const frame=frontFrame(b,def);assert.equal(facadeView(b,def),-1);
    const [x,y]=frame.point(frame.length/2,0,7);points.push({x,y});assert.ok(y>WALK_LIMITS.minY+.48);assert.ok(y>AVENUE.north+20);
    let player={x,y};for(let n=0;n<240;n++)player=moveCircle(player,-frame.nx*.12,-frame.ny*.12,.48,walls,WALK_LIMITS);
    assert.equal(blocked(player.x,player.y,.47,walls),false);const [wx,wy]=frame.point(frame.length/2);assert.ok(Math.hypot(player.x-wx,player.y-wy)<1);
  }
  assert.ok(points[2].y<-365,'new house must be beyond the previous walking boundary');
  for(let i=1;i<points.length;i++){
    let player={...points[i-1]},target=points[i];const steps=Math.ceil(Math.hypot(target.x-player.x,target.y-player.y)/.2),dx=(target.x-player.x)/steps,dy=(target.y-player.y)/steps;
    for(let n=0;n<steps;n++)player=moveCircle(player,dx,dy,.48,walls,WALK_LIMITS);
    assert.ok(Math.hypot(player.x-target.x,player.y-target.y)<.01,'new northern route must be walkable');
  }
  const b=data.buildings.find(b=>b.id==='mira52'),def=catalog.buildings.find(d=>d.id==='mira52'),faces=facadeFrames(b,def,def.config);
  assert.deepEqual(faces.map(f=>f.role),['front','corner','return']);assert.deepEqual(faces[0].b,faces[1].a);assert.deepEqual(faces[1].b,faces[2].a);
  assert.ok(faces[0].nx<0&&faces[2].ny>0);
  for(const sign of [-1,1])assert.ok(faces.filter(f=>f.nx*sign+f.ny>0).some(f=>f.role==='return'),'southern side stays visible from both cameras');
  const court=[23,-394];assert.equal(blocked(...court,.1,[collider(b.polygon)]),false,'courtyard notch remains empty');
});

test('50 has five floors and continuous narrow panes; 52 keeps independent lower openings on three faces',async()=>{
  const {buildings}=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  for(const [id,floors] of [['mira50',5],['mira52',2]]){
    const def=buildings.find(b=>b.id===id),c=def.config;
    assert.equal(facadeSections(c)[0].height,c.floorHeight*floors);
    for(const count of [3,9,12])for(const width of [.42,.78])for(const role of id==='mira50'?['front','return']:['front','corner','return']){
      const edited={...c,wingBays:count,windowWidth:width},upper=petrovskyUpperBays(edited,role);
      let end=0;for(const bay of upper){assert.ok(bay.u-bay.width/2>=end);end=bay.u+bay.width/2;assert.ok(end<=1);}
      assert.deepEqual(petrovskyGroundBays(edited,role),petrovskyGroundBays(c,role));
      if(id==='mira50'&&role==='front')assert.equal(upper.length,count*3);
    }
    assert.throws(()=>validateFacade({...c,secondaryFaces:def.secondaryFaces},[id]));
  }
});


test('northern rows end at Kirova with exact footprints, accessible frontages and a real courtyard at 54',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const source=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const walls=data.buildings.map(b=>({...collider(b.polygon),holes:b.holes})),pois={};
  const local=r=>r.slice(0,-1).map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]);
  for(const id of ['mira49','mira51','mira53','mira55','mira52','mira54']){
    const b=data.buildings.find(b=>b.id===id),d=catalog.buildings.find(d=>d.id===id),original=source.features.find(f=>f.id===b.osmId);
    assert.deepEqual(b.polygon,local(original.geometry.coordinates[0]));
    const f=frontFrame(b,d),[x,y]=f.point(f.length/2,0,7);pois[id]={x,y};
    assert.equal(blocked(x,y,.48,walls),false);assert.ok(x>WALK_LIMITS.minX+.48&&y>WALK_LIMITS.minY+.48);
    if(id==='mira54'){
      assert.deepEqual(b.holes,original.geometry.coordinates.slice(1).map(local));
      const court=b.holes[0].reduce((a,p)=>[a[0]+p[0]/4,a[1]+p[1]/4],[0,0]);
      assert.equal(blocked(...court,.48,walls),false);
      const edge=b.holes[0],x=(edge[0][0]+edge[1][0])/2,y=(edge[0][1]+edge[1][1])/2;
      assert.equal(blocked(x,y,.48,walls),true,'courtyard wall remains solid');
    }
  }
  for(const [a,b] of [['mira49','mira51'],['mira51','mira53'],['mira53','mira55'],['mira52','mira54'],['mira54','mira55']]){
    const from=pois[a],to=pois[b],m=moveCircle(from,to.x-from.x,to.y-from.y,.48,walls,WALK_LIMITS);
    assert.ok(Math.hypot(m.x-to.x,m.y-to.y)<.01,a+' → '+b+' is accessible');
  }
});

test('street and boulevard reference data retain source vertices and rail samples include all bends',async()=>{
  const {STREET_DATA}=await import('../public/prototypes/lenina-2d/avenue-data.js');
  const source=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
  for(const rail of STREET_DATA.rails){
    const original=source.features.find(f=>f.id===rail.osmId);
    assert.deepEqual(rail.points,original.geometry.coordinates.map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]));
    for(const [,y] of rail.points)if(y>=AVENUE.north&&y<=AVENUE.trackEnd)assert.ok(avenueSamples().includes(y));
  }
  for(const park of PARKS){const original=source.features.find(f=>f.id===park.osmId);assert.deepEqual(park.polygon,original.geometry.coordinates[0].slice(0,-1).map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]));}
});

test('north-up minimap keeps the player centred and screen-relative controls map to correct world headings',async()=>{
  const {minimapPoint,MAP_DIAMETER_METRES}=await import('../public/prototypes/lenina-2d/minimap.js');
  for(const size of [120,154,182])for(const player of [{x:44,y:34},{x:-25,y:-410}]){
    assert.deepEqual(minimapPoint(player.x,player.y,player,size),{x:size/2,y:size/2});
    assert.ok(minimapPoint(player.x,player.y-50,player,size).y<size/2);
    assert.ok(Math.abs(minimapPoint(player.x+50,player.y,player,size).x-size/2-50*size/MAP_DIAMETER_METRES)<1e-10);
    for(const sign of [-1,1])for(const [h,v] of [[1,0],[0,-1],[-1,0],[0,1]]){
      const d=screenDirection(h,v,sign),heading=Math.atan2(d.x,-d.y);
      const p=minimapPoint(player.x+d.x,player.y+d.y,player,size);
      assert.ok(Math.abs(Math.sin(heading)-(p.x-size/2)/(size/MAP_DIAMETER_METRES))<1e-10);
      assert.ok(Math.abs(-Math.cos(heading)-(p.y-size/2)/(size/MAP_DIAMETER_METRES))<1e-10);
    }
  }
});


test('square landmarks partition visual height without changing outlines or courtyard holes',async()=>{
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8')).buildings;
  const area=poly=>Math.abs(poly.reduce((s,p,i)=>{const q=poly[(i+1)%poly.length];return s+p[0]*q[1]-q[0]*p[1];},0))/2;
  const input=JSON.stringify(data);
  for(const id of ['theatre','officers']){
    const b=data.buildings.find(b=>b.id===id),d=catalog.find(d=>d.id===id);
    const pieces=facadeVolumes(b,d,d.config);
    assert.ok(Math.abs(pieces.reduce((s,v)=>s+area(v.poly),0)-area(b.polygon))<1e-7);
    const union=polygonClipping.union(...pieces.map(v=>[v.poly]));
    assert.deepEqual(polygonClipping.xor(union,[b.polygon]),[]);
    for(const height of [3.2,5.2])assert.ok(facadeVolumes(b,d,{...d.config,floorHeight:height}).every(v=>v.height<facadeHeight({...d.config,floorHeight:height})));
    const faces=facadeFrames(b,d,d.config);assert.ok(faces[0].nx>.9);assert.ok(faces.some(f=>f.role==='return'&&f.ny>.9));
  }
  const b=data.buildings.find(b=>b.id==='mira54'),d=catalog.find(d=>d.id===b.id);
  const pieces=facadeVolumes(b,d,{...d.config,template:'officers-assembly'});
  assert.ok(Math.abs(pieces.reduce((sum,v)=>sum+v.holes.reduce((s,h)=>s+area(h),0),0)-b.holes.reduce((s,h)=>s+area(h),0))<1e-7);
  assert.equal(JSON.stringify(data),input);
});


test('passengers board only stopped trams on the platform side, and exit at the requested or terminal stop',async()=>{
  const {PLAYER_SPAWN,PLAYER_SPEED,landingPoint,canBoard,shouldExit}=await import('../public/prototypes/lenina-2d/passenger.js');
  const {TRAM_PHASES,TRAM_CYCLE,TRAM_START,NORTH_PHASES,NORTH_CYCLE,NORTH_START}=await import('../public/prototypes/lenina-2d/tram-route.js');
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const walls=[...data.buildings,...data.contextBuildings,...LANDSCAPE_PROPS].map(b=>({...collider(b.polygon),holes:b.holes}));walls.push(collider(MONUMENT_FOOTPRINT));
  assert.equal(blocked(PLAYER_SPAWN.x,PLAYER_SPAWN.y,.48,walls),false);
  const {inside}=await import('../public/prototypes/lenina-2d/math.js');assert.ok(inside(PLAYER_SPAWN.x,PLAYER_SPAWN.y,SQUARE));
  assert.equal(PLAYER_SPEED.walk,4.8*2);assert.equal(PLAYER_SPEED.run,8*2);
  for(const [direction,phases,cycle,start] of [[1,TRAM_PHASES,TRAM_CYCLE,TRAM_START],[-1,NORTH_PHASES,NORTH_CYCLE,NORTH_START]]){
    const stops=phases.filter(p=>p.kind==='stop');assert.deepEqual(stops.map(p=>p.stop.variant),direction===1?[0,1,2]:[2,1,0]);
    for(const phase of stops){
      const time=(phase.start+3-start+cycle)%cycle,tram=tramPosition(time,direction),landing=landingPoint(tram,walls);
      assert.ok(landing,phase.stop.name);assert.equal(blocked(landing.x,landing.y,.48,walls),false);
      assert.equal(canBoard(landing,tram,walls),!tram.terminal);
      assert.equal(canBoard({x:tram.x,y:landing.y},tram,walls),false,'cannot board from the track');
      assert.equal(canBoard({x:landing.x,y:landing.y+30},tram,walls),false);
      assert.equal(canBoard(landing,{...tram,doors:0},walls),false);
      assert.equal(canBoard(landing,{...tram,remaining:1},walls),false,'closing window is not boardable');
      assert.equal(shouldExit({boardedStop:tram.stop.id,exitRequested:true},tram),false,'no immediate automatic exit at boarding');
      assert.equal(shouldExit({boardedStop:'previous',exitRequested:true},tram),true);
      assert.equal(shouldExit({boardedStop:'previous',exitRequested:false},tram),tram.terminal);
      assert.equal(shouldExit({boardedStop:'previous',exitRequested:true},{...tram,phase:'moving'}),false);
      const doorY=tram.y+direction*5.2;assert.ok(Math.abs(doorY-tram.stop.y)<1e-8);
    }
    for(const phase of phases.filter(p=>p.kind==='move')){
      const t=(phase.start+1-start+cycle)%cycle,a=tramPosition(t,direction),b=tramPosition(t+.1,direction);
      assert.ok((b.y-a.y)*direction>0);assert.equal(a.track,direction===1?1:0);
      assert.equal(a.x,trackCenterX(a.y,a.track));
    }
  }
});

test('city ambience has headroom, finite samples and seamless quiet loop edges',async()=>{
  const {makeCitySamples}=await import('../public/prototypes/lenina-2d/city-audio.js');
  const samples=makeCitySamples();let peak=0,power=0;
  for(const value of samples){assert.ok(Number.isFinite(value));peak=Math.max(peak,Math.abs(value));power+=value*value;}
  const rms=Math.sqrt(power/samples.length)*.18;
  assert.ok(peak*.18<.12,'quiet output without clipping');assert.ok(rms>.002&&rms<.02,'audible restrained ambience');
  assert.ok(Math.abs(samples[0]-samples.at(-1))<.001,'loop has no boundary click');
});


test('tram body follows the rail chord in both views without tilting verticals or stretching its footprint',async()=>{
  const {trackYaw}=await import('../public/prototypes/lenina-2d/avenue.js');
  const {rotateTramPoint,tramRenderYaw}=await import('../public/prototypes/lenina-2d/tram-geometry.js');
  for(const track of [0,1])for(const y of [-420,-398,-265,-212,-174,-78,36,46,110]){
    const yaw=trackYaw(y,track),renderYaw=tramRenderYaw(yaw);
    const a=[trackCenterX(y-5.2,track),y-5.2],b=[trackCenterX(y+5.2,track),y+5.2];
    const wheelA=rotateTramPoint([0,-5.2,0],renderYaw),wheelB=rotateTramPoint([0,5.2,0],renderYaw);
    assert.ok(Math.abs(renderYaw-yaw)<=Math.PI/1440+1e-12,'quarter-degree rounding bound');
    assert.ok(Math.abs(Math.hypot(...wheelA.slice(0,2))-5.2)<1e-10,'no scale distortion');
    const railDx=b[0]-a[0],railDy=b[1]-a[1],len=Math.hypot(railDx,railDy);
    assert.ok(Math.abs(wheelB[0]*railDy-wheelB[1]*railDx)/len<.012,'bogie centre aligned to rail chord within 12 mm');
    for(const view of [-1,1]){
      const pa=project(...a,0,view),pb=project(...b,0,view),wa=project(...wheelA,view),wb=project(...wheelB,view);
      const dot=(pb.x-pa.x)*(wb.x-wa.x)+(pb.y-pa.y)*(wb.y-wa.y);
      const norm=Math.hypot(pb.x-pa.x,pb.y-pa.y)*Math.hypot(wb.x-wa.x,wb.y-wa.y);
      assert.ok(dot/norm>.99998,'projected body is parallel to rails');
      const base=project(...rotateTramPoint([1,3,0],renderYaw),view),top=project(...rotateTramPoint([1,3,4],renderYaw),view);
      assert.equal(base.x,top.x,'uprights do not lean when wagon turns');assert.ok(top.y<base.y);
    }
  }
});


test('tram sounds attenuate with distance and trigger once at opening and before departure',async()=>{
  const {tramDistanceGain,tramSoundEvents,makeTramSamples}=await import('../public/prototypes/lenina-2d/tram-audio.js');
  const {TRAM_CYCLE}=await import('../public/prototypes/lenina-2d/tram-route.js');
  assert.equal(tramDistanceGain(0),1);assert.equal(tramDistanceGain(110),0);assert.equal(tramDistanceGain(500),0);
  for(let d=1;d<=110;d++)assert.ok(tramDistanceGain(d)<tramDistanceGain(d-1));
  for(const direction of [-1,1]){
    let previous=null,doors=0,bells=0;
    for(let t=0;t<TRAM_CYCLE;t+=.02){
      const current=tramPosition(t,direction),events=tramSoundEvents(previous,current);
      for(const event of events){assert.equal(current.speed,0);if(event==='bell'){bells++;assert.ok(current.remaining<=1.4&&current.remaining>1.35);}else{doors++;assert.ok(current.doors>0);}}
      assert.deepEqual(tramSoundEvents(current,current),[],'paused frame does not repeat sounds');previous=current;
    }
    assert.equal(bells,3);assert.equal(doors,3);
  }
  for(const kind of ['rolling','bell','doors']){
    const samples=makeTramSamples(kind);let power=0,peak=0;
    for(const value of samples){assert.ok(Number.isFinite(value));power+=value*value;peak=Math.max(peak,Math.abs(value));}
    assert.ok(peak<.65&&peak>.05,kind+' headroom');assert.ok(power/samples.length>.00001);
    assert.ok(Math.abs(samples[0]-samples.at(-1))<.001,kind+' quiet edges');
  }
});


test('touch stick has a radial deadzone, analogue strength and bounded diagonals',async()=>{
  const {stickVector}=await import('../public/prototypes/lenina-2d/touch-controls.js');
  assert.deepEqual(stickVector(0,0),{x:0,y:0});assert.deepEqual(stickVector(2,2),{x:0,y:0});
  const half=stickVector(21,0);assert.ok(half.x>0&&half.x<.5);assert.equal(half.y,0);
  for(const [x,y] of [[100,0],[-100,0],[0,100],[0,-100],[100,100],[-100,100]]){
    const v=stickVector(x,y);assert.ok(Math.abs(Math.hypot(v.x,v.y)-1)<1e-9);
    assert.equal(Math.sign(v.x),Math.sign(x));assert.equal(Math.sign(v.y),Math.sign(y));
  }
});


test('pedestrians stay on clear alley lanes and turn without teleporting; NPCs have accessible conversation topics',async()=>{
  const {WALKERS,walkerAtTime,NPCS,npcPoi}=await import('../public/prototypes/lenina-2d/people.js');
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const walls=[...data.buildings,...data.contextBuildings,...LANDSCAPE_PROPS,{polygon:MONUMENT_FOOTPRINT}].map(b=>({...b,bounds:bounds(b.polygon)}));
  assert.equal(WALKERS.length,20);assert.equal(new Set([...WALKERS,...NPCS].map(p=>p.id)).size,24);
  for(const w of WALKERS){
    let before=walkerAtTime(w,0);
    for(let t=0;t<350;t+=.25){
      const p=walkerAtTime(w,t);assert.equal(blocked(p.x,p.y,.35,walls),false,w.id+' '+t);
      assert.ok(Math.abs(p.x-promenadeX(p.y))<=.71,'stays on promenade');
      assert.ok(Math.hypot(p.x-before.x,p.y-before.y)<=w.speed*.25+1e-8,'no teleport on turn');before=p;
    }
    const a=walkerAtTime(w,21);assert.deepEqual(a,walkerAtTime(w,21),'paused time is stable');
  }
  for(const n of NPCS){assert.equal(blocked(n.x,n.y,.48,walls),false,n.id);assert.equal(npcPoi(n).npc,true);assert.ok(n.topics.length>=3);for(const [q,a] of n.topics){assert.ok(q.length&&a.length);}}
});


test('NPC quests require accepting, inspecting the correct nearby place and returning to the giver',async()=>{
  const {QUESTS,restoreQuests,advanceQuest,questObjective}=await import('../public/prototypes/lenina-2d/quests.js');
  for(const q of QUESTS){
    const pois=[{id:q.giver,x:0,y:0,radius:5},{id:q.target,x:30,y:40,radius:7},{id:'other',x:30,y:40,radius:7}],atGiver={x:0,y:0},atTarget={x:30,y:40},far={x:999,y:999};
    let p=restoreQuests(null);assert.equal(advanceQuest(p,{type:'inspect',poi:q.target},atTarget,pois),p,'no retroactive progress');
    assert.equal(advanceQuest(p,{type:'accept',id:q.id},far,pois),p);
    p=advanceQuest(p,{type:'accept',id:q.id},atGiver,pois);assert.equal(p.active.stage,'inspect');assert.equal(questObjective(p),q.target);
    assert.equal(advanceQuest(p,{type:'finish',id:q.id},atGiver,pois),p,'must inspect first');
    assert.equal(advanceQuest(p,{type:'inspect',poi:'other'},atTarget,pois),p);
    assert.equal(advanceQuest(p,{type:'inspect',poi:q.target},far,pois),p);
    assert.equal(advanceQuest(p,{type:'accept',id:QUESTS.find(a=>a.id!==q.id).id},atGiver,pois),p,'one active task');
    p=advanceQuest(p,{type:'inspect',poi:q.target},atTarget,pois);assert.equal(p.active.stage,'return');assert.equal(questObjective(p),q.giver);
    assert.equal(advanceQuest(p,{type:'finish',id:q.id},atTarget,pois),p,'must return');
    p=advanceQuest(p,{type:'finish',id:q.id},atGiver,pois);assert.deepEqual(p.completed,[q.id]);assert.equal(p.active,null);
    assert.equal(advanceQuest(p,{type:'finish',id:q.id},atGiver,pois),p);assert.equal(advanceQuest(p,{type:'accept',id:q.id},atGiver,pois),p,'no duplicate reward');
  }
});

test('quest journal restores stages, sanitizes corrupt saves and tolerates unavailable storage',async()=>{
  const {QUESTS,QUEST_KEY,restoreQuests,createQuestJournal}=await import('../public/prototypes/lenina-2d/quests.js');
  const q=QUESTS[0],pois=[{id:q.giver,x:0,y:0,radius:5},{id:q.target,x:20,y:0,radius:7}];let data;
  const store={getItem:key=>key===QUEST_KEY?data:null,setItem:(key,value)=>{assert.equal(key,QUEST_KEY);data=value;}};
  let journal=createQuestJournal(store);journal.dispatch({type:'accept',id:q.id},{x:0,y:0},pois);
  journal=createQuestJournal(store);assert.equal(journal.snapshot().active.stage,'inspect');journal.dispatch({type:'inspect',poi:q.target},{x:20,y:0},pois);
  journal=createQuestJournal(store);assert.equal(journal.snapshot().active.stage,'return');journal.dispatch({type:'finish',id:q.id},{x:0,y:0},pois);
  assert.deepEqual(createQuestJournal(store).snapshot().completed,[q.id]);
  for(const raw of ['broken',null,'{"version":2}',JSON.stringify({version:1,active:{id:'unknown',stage:'return'},completed:['bad']})])assert.deepEqual(restoreQuests(raw),{version:1,active:null,completed:[]});
  assert.equal(restoreQuests({version:1,completed:[q.id,q.id],active:{id:q.id,stage:'return'}}).active,null);
  journal=createQuestJournal({getItem(){throw Error();},setItem(){throw Error();}});assert.equal(journal.isSaved(),false);assert.ok(journal.dispatch({type:'accept',id:q.id},{x:0,y:0},pois));assert.ok(journal.snapshot().active);journal.dispatch({type:'cancel'},{},pois);assert.equal(journal.snapshot().active,null);
});

test('all quest destinations use existing reachable facade or landmark POIs',async()=>{
  const {QUESTS}=await import('../public/prototypes/lenina-2d/quests.js');
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8')).buildings;
  const {NPCS}=await import('../public/prototypes/lenina-2d/people.js');
  for(const q of QUESTS){assert.ok(NPCS.some(n=>n.id===q.giver));assert.ok(q.target==='fountain'||catalog.some(b=>b.id===q.target));}
});


test('journal lists active, completed and available tasks without mutating saved progress',async()=>{
  const {journalEntries}=await import('../public/prototypes/lenina-2d/quest-journal.js');
  const {QUESTS}=await import('../public/prototypes/lenina-2d/quests.js');const {NPCS,npcPoi}=await import('../public/prototypes/lenina-2d/people.js');
  const pois=[...NPCS.map(npcPoi),...QUESTS.map(q=>({id:q.target,title:'Место '+q.target}))];
  const p={version:1,active:{id:QUESTS[1].id,stage:'inspect'},completed:[QUESTS[0].id]},before=JSON.stringify(p);
  let rows=journalEntries(p,pois);assert.equal(rows.length,4);assert.equal(rows[0].status,'completed');assert.equal(rows[1].status,'inspect');assert.equal(rows[1].objective,QUESTS[1].target);assert.equal(rows[1].giverName,'Зарина');assert.equal(rows[2].status,'available');assert.equal(JSON.stringify(p),before);
  p.active.stage='return';rows=journalEntries(p,pois);assert.equal(rows[1].objective,QUESTS[1].giver);assert.equal(rows[1].status,'return');
  assert.ok(journalEntries({version:1,active:null,completed:[]},pois).every(r=>r.status==='available'));
});

test('minimap destination pins remain visible at the rim, north-up and independent of scene view',async()=>{
  const {minimapTarget}=await import('../public/prototypes/lenina-2d/minimap.js');
  for(const size of [72,94,144,172]){
    const player={x:10,y:60};assert.equal(minimapTarget(null,player,size),null);
    for(const [dx,dy] of [[0,0],[0,-450],[0,450],[-400,100],[400,-100],[10,10]]){
      const t={id:'npc',x:player.x+dx,y:player.y+dy},m=minimapTarget(t,player,size);
      assert.equal(m.distance,Math.hypot(dx,dy));assert.ok(Math.hypot(m.x-size/2,m.y-size/2)<=size/2-12+1e-8);
      if(dy<0)assert.ok(m.y<size/2);if(dx>0)assert.ok(m.x>size/2);if(dx<0)assert.ok(m.x<size/2);
      assert.equal(m.offscreen,Math.hypot(dx,dy)*size/260>size/2-12);
      assert.deepEqual(withView(-1,()=>minimapTarget(t,player,size)),withView(1,()=>minimapTarget(t,player,size)));
    }
  }
});


test('badges unlock only from completed tasks, with unique individual and full-set rewards',async()=>{
  const {ACHIEVEMENTS,achievementProgress,newlyEarned}=await import('../public/prototypes/lenina-2d/achievements.js');
  const {QUESTS,restoreQuests,advanceQuest}=await import('../public/prototypes/lenina-2d/quests.js');
  assert.equal(new Set(ACHIEVEMENTS.map(a=>a.id)).size,5);assert.deepEqual(ACHIEVEMENTS.filter(a=>a.quest).map(a=>a.quest).sort(),QUESTS.map(q=>q.id).sort());
  let p=restoreQuests(null);assert.equal(achievementProgress(p).filter(a=>a.earned).length,0);
  for(let i=0;i<QUESTS.length;i++){
    const q=QUESTS[i],at={x:0,y:0},pois=[{id:q.giver,x:0,y:0,radius:5},{id:q.target,x:0,y:0,radius:5}];
    const before=p;p=advanceQuest(p,{type:'accept',id:q.id},at,pois);assert.deepEqual(newlyEarned(before,p),[]);
    p=advanceQuest(p,{type:'inspect',poi:q.target},at,pois);assert.deepEqual(newlyEarned(before,p),[],'inspection is not completion');
    p=advanceQuest(p,{type:'finish',id:q.id},at,pois);const earned=newlyEarned(before,p);
    assert.equal(earned.length,i===3?2:1);assert.ok(earned.some(a=>a.quest===q.id));
    assert.deepEqual(newlyEarned(p,p),[],'no repeated award');
    const bonus=achievementProgress(p).find(a=>!a.quest);assert.equal(bonus.count,i+1);assert.equal(bonus.earned,i===3);
  }
  assert.equal(achievementProgress(p).filter(a=>a.earned).length,5);
});

test('legacy quest saves restore badges after restart without adding a second source of progress',async()=>{
  const {achievementProgress}=await import('../public/prototypes/lenina-2d/achievements.js');
  const {QUEST_KEY,QUESTS,createQuestJournal}=await import('../public/prototypes/lenina-2d/quests.js');
  let data=JSON.stringify({version:1,active:null,completed:[QUESTS[0].id]});const storage={getItem:key=>{assert.equal(key,QUEST_KEY);return data;},setItem:(key,value)=>{assert.equal(key,QUEST_KEY);data=value;}};
  let journal=createQuestJournal(storage);assert.deepEqual(achievementProgress(journal.snapshot()).filter(a=>a.earned).map(a=>a.id),['square-friend']);
  const q=QUESTS[1],pois=[{id:q.giver,x:0,y:0,radius:5},{id:q.target,x:0,y:0,radius:5}],at={x:0,y:0};
  journal.dispatch({type:'accept',id:q.id},at,pois);journal.dispatch({type:'inspect',poi:q.target},at,pois);journal.dispatch({type:'finish',id:q.id},at,pois);
  journal=createQuestJournal(storage);assert.equal(achievementProgress(journal.snapshot()).filter(a=>a.earned).length,2);
  assert.deepEqual(Object.keys(JSON.parse(data)).sort(),['version','active','completed'].sort());
  journal.dispatch({type:'cancel'},{},pois);assert.equal(achievementProgress(journal.snapshot()).filter(a=>a.earned).length,2);
});

test('corrupt or duplicated progress cannot create extra badges; blocked storage keeps session rewards',async()=>{
  const {achievementProgress}=await import('../public/prototypes/lenina-2d/achievements.js');const {QUESTS,createQuestJournal}=await import('../public/prototypes/lenina-2d/quests.js');
  for(const p of [null,'broken',{version:2,completed:QUESTS.map(q=>q.id)},{version:1,completed:['unknown'],achievements:['avenue-expert']}])assert.equal(achievementProgress(p).filter(a=>a.earned).length,0);
  const p={version:1,completed:Array(4).fill(QUESTS[0].id)};assert.equal(achievementProgress(p).filter(a=>a.earned).length,1);
  const j=createQuestJournal({getItem(){throw Error();},setItem(){throw Error();}}),q=QUESTS[0],at={x:0,y:0},pois=[{id:q.giver,x:0,y:0,radius:5},{id:q.target,x:0,y:0,radius:5}];
  j.dispatch({type:'accept',id:q.id},at,pois);j.dispatch({type:'inspect',poi:q.target},at,pois);j.dispatch({type:'finish',id:q.id},at,pois);assert.equal(j.isSaved(),false);assert.equal(achievementProgress(j.snapshot()).filter(a=>a.earned).length,1);
});


test('pixel hotel and square art render in both views while retaining the source footprint',async()=>{
  const {drawPixelHotel,drawPixelMonument,drawPixelFountain}=await import('../public/prototypes/lenina-2d/pixel-landmarks.js');
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const hotel=data.buildings.find(b=>b.id==='hotel'),original=JSON.stringify(hotel.polygon);
  for(const view of [-1,1]){
    let shapes=0;const A={polygon(c,points){shapes++;for(const p of points)assert.ok(p.every(Number.isFinite));},line(c,points){for(const p of points)assert.ok(p.every(Number.isFinite));},box(c,x,y,w,d,h,color,z=0){assert.ok([x,y,w,d,h,z].every(Number.isFinite));}};
    withView(view,()=>{drawPixelHotel(null,hotel.polygon,A);drawPixelMonument(null,A);drawPixelFountain(null,A);});
    assert.ok(shapes>50,'hotel windows and landmark silhouettes are drawn');assert.equal(JSON.stringify(hotel.polygon),original);
  }
});


test('cozy 3D landmark sprites have valid cropped anchors and distinct camera views',async()=>{
  const {createHash}=await import('node:crypto');
  for(const [kind,ppm] of [['alexandrovsky',20],['monument',32],['fountain',32]]){
    const hashes=[];
    for(const suffix of ['','-sw']){
      const meta=JSON.parse(await readFile(new URL(`../public/prototypes/lenina-2d/cozy-${kind}${suffix}.json`,import.meta.url),'utf8'));
      const bytes=await readFile(new URL(`../public/prototypes/lenina-2d/${meta.file}`,import.meta.url));
      assert.equal(meta.pixelsPerMeter,ppm);assert.equal(meta.size.length,2);assert.ok(meta.size.every(n=>Number.isInteger(n)&&n>0));
      assert.ok(meta.anchor.every((n,i)=>Number.isFinite(n)&&n>=0&&n<=meta.size[i]),`${kind}${suffix} anchor in cropped sprite`);
      assert.ok(bytes.length>1000);assert.equal(createHash('sha256').update(bytes).digest('hex'),meta.sha256);hashes.push(meta.sha256);
    }
    assert.notEqual(hashes[0],hashes[1],`${kind} views are individually rendered`);
  }
});


test('cozy square building views match authored footprints, default facade configs and intact anchors',async()=>{
  const {createHash}=await import('node:crypto');const {matchesBakedFacade}=await import('../public/prototypes/lenina-2d/cozy-facades.js');
  const data=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8')).buildings;
  for(const id of ['theatre','officers','annex','mira26','mira28','mira30','mira32','mira34','mira36','mira38','mira40','mira42','mira44','mira46','mira48','mira50','mira52','mira54','mira55','mira31','mira33','mira35','mira37','mira39','mira41','mira43','mira45','mira47','mira49','mira51','mira53']){
    const building=data.buildings.find(b=>b.id===id),definition=catalog.find(d=>d.id===id),B=bounds(building.polygon),origin=[(B.minX+B.maxX)/2,(B.minY+B.maxY)/2];
    let hashes=[];
    for(const suffix of ['','-sw']){
      const meta=JSON.parse(await readFile(new URL(`../public/prototypes/lenina-2d/cozy-${id}${suffix}.json`,import.meta.url),'utf8'));
      const bytes=await readFile(new URL(`../public/prototypes/lenina-2d/${meta.file}`,import.meta.url));
      assert.equal(createHash('sha256').update(bytes).digest('hex'),meta.sha256);hashes.push(meta.sha256);
      assert.equal(meta.projection,'game-east-south-v1','render camera basis must match game projection');
      assert.deepEqual(meta.geometryOrigin,origin);assert.ok(meta.anchor.every((n,i)=>n>=0&&n<=meta.size[i]));
      const expected=definition?facadeVolumes(building,definition,definition.config).map(v=>({poly:v.poly.map(p=>[p[0]-origin[0],p[1]-origin[1]]),height:v.height,holes:v.holes.map(r=>r.map(p=>[p[0]-origin[0],p[1]-origin[1]]))})):[{poly:building.polygon.map(p=>[p[0]-origin[0],p[1]-origin[1]]),height:building.height.meters,holes:[]}];
      assert.deepEqual(meta.sourceFootprint,expected,id+' source footprint and volumes');
      if(definition){assert.ok(matchesBakedFacade(definition.config,meta.renderConfig));assert.equal(matchesBakedFacade({...definition.config,floorHeight:definition.config.floorHeight+.1},meta.renderConfig),false,'edited facade uses live renderer');}
      else assert.equal(meta.renderConfig,null);
    }
    assert.notEqual(hashes[0],hashes[1]);
  }
  assert.ok(matchesBakedFacade({b:2,a:{y:1,x:0}},{a:{x:0,y:1},b:2}));assert.equal(matchesBakedFacade(null,{}),false);
});
