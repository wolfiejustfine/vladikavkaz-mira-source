import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createCustomFacade,disposeCustomFacade} from './cozy-custom-facade.js';
import {streamingRadius,buildingDistance} from './cozy-stream-policy.js';

// The game coordinates remain metres: x east, z south, y up.
export async function createCozyRealtime({mount,base,district,landscape,avenue,initialPosition}){
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  const touch=matchMedia('(pointer: coarse)').matches;renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,touch?1.2:1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.setClearColor('#e8eadb');renderer.domElement.className='cozy-webgl';mount.prepend(renderer.domElement);
  const scene=new THREE.Scene();scene.background=new THREE.Color('#e8eadb');
  scene.add(new THREE.HemisphereLight('#fff6df','#a5b49c',1.65));
  const sun=new THREE.DirectionalLight('#fff2da',1.5);sun.position.set(-130,220,90);scene.add(sun);
  const camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,2200);let yaw=Math.PI/4;
  const mat=color=>new THREE.MeshStandardMaterial({color,roughness:.95});
  const groundmat=mat('#e3deca'),streetmat=mat('#aeb5aa'),pathmat=mat('#eadfcb'),greenmat=mat('#9eaf79'),bedmat=mat('#66865a'),railmat=mat('#728078'),sleepermat=mat('#a0a595');
  const tileCanvas=document.createElement('canvas');tileCanvas.width=128;tileCanvas.height=128;const tile=tileCanvas.getContext('2d');
  tile.fillStyle='#efd7b5';tile.fillRect(0,0,128,128);tile.strokeStyle='#c1ac99';tile.lineWidth=2;tile.beginPath();
  for(let row=0;row<=4;row++){const y=row*32;tile.moveTo(0,y);tile.lineTo(128,y);if(row<4)for(let x=(row%2)*32;x<=128;x+=64){tile.moveTo(x,y);tile.lineTo(x,y+32);}}tile.stroke();
  const texture=new THREE.CanvasTexture(tileCanvas);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(.625,.625);
  const squaremat=new THREE.MeshStandardMaterial({map:texture,roughness:1});
  function polygon(points,material,height){
    if(points.length<3)return;
    const s=new THREE.Shape();points.forEach(([x,z],i)=>i?s.lineTo(x,-z):s.moveTo(x,-z));s.closePath();
    const mesh=new THREE.Mesh(new THREE.ShapeGeometry(s),material);mesh.rotation.x=-Math.PI/2;mesh.position.y=height;scene.add(mesh);
  }
  polygon([[-145,-475],[155,-475],[155,180],[-145,180]],groundmat,0);
  for(const s of avenue.crossStreets)polygon(landscape.ribbon(s.points,s.width),streetmat,.015);
  const dashPositions=[];
  for(const street of avenue.crossStreets)for(let i=1;i<street.points.length;i++){
    const a=street.points[i-1],b=street.points[i],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
    if(length<.01)continue;
    for(let d=2;d+2.5<length;d+=7)dashPositions.push([a[0]+dx*(d+1.25)/length,a[1]+dz*(d+1.25)/length,-Math.atan2(dz,dx)]);
  }
  const dashMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(2.5,.018,.16),mat('#eee9d8'),dashPositions.length),dashTransform=new THREE.Object3D();
  dashPositions.forEach(([x,z,a],i)=>{dashTransform.position.set(x,.027,z);dashTransform.rotation.y=a;dashTransform.updateMatrix();dashMesh.setMatrixAt(i,dashTransform.matrix);});scene.add(dashMesh);
  for(const p of avenue.parks)polygon(p.polygon,greenmat,.035);
  for(let track=0;track<2;track++){
    const ys=avenue.samples(),edge=side=>ys.map(y=>[avenue.trackCenterX(y,track)+side*avenue.trackHalfWidth,y]);
    polygon([...edge(-1),...edge(1).reverse()],sleepermat,.045);
    for(const side of [-avenue.halfGauge,avenue.halfGauge])polygon(landscape.ribbon(ys.map(y=>[avenue.trackCenterX(y,track)+side,y]),.14),railmat,.075);
  }
  const sleeperPositions=[];
  for(let track=0;track<2;track++)for(let z=-440;z<145;z+=1.15){const x=avenue.trackCenterX(z,track),dx=avenue.trackCenterX(z+1,track)-avenue.trackCenterX(z-1,track);sleeperPositions.push([x,z,Math.atan2(dx,2)]);}
  const sleeperMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1.9,.035,.14),mat('#8e9789'),sleeperPositions.length),sleeperTransform=new THREE.Object3D();
  sleeperPositions.forEach(([x,z,a],i)=>{sleeperTransform.position.set(x,.065,z);sleeperTransform.rotation.y=a;sleeperTransform.updateMatrix();sleeperMesh.setMatrixAt(i,sleeperTransform.matrix);});scene.add(sleeperMesh);
  polygon(landscape.square,squaremat,.07);
  for(const path of landscape.paths)polygon(landscape.ribbon(path.points,path.width),pathmat,.08);
  for(const bed of landscape.squareBeds)polygon(bed,greenmat,.10);
  for(const bed of landscape.squareFlowers)polygon(bed,bedmat,.12);
  for(const bed of landscape.alleyFlowers)polygon(bed.polygon,bedmat,.12);
  const flowers=[[],[],[],[]];
  function inside(x,z,ring){let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;}
  function random(i){const n=Math.sin(i*127.1+311.7)*43758.5453;return n-Math.floor(n);}
  [...landscape.squareFlowers,...landscape.alleyFlowers.map(x=>x.polygon)].forEach((ring,k)=>{
    const xs=ring.map(p=>p[0]),zs=ring.map(p=>p[1]),x0=Math.min(...xs),z0=Math.min(...zs),w=Math.max(...xs)-x0,d=Math.max(...zs)-z0;
    const count=Math.ceil(w*d*.7);for(let i=0;i<count;i++){const x=x0+random(i+k*17+9)*w,z=z0+random(i+k*23+61)*d;if(inside(x,z,ring))flowers[(i+k)%4].push([x,z]);}
  });
  const flowerGeometry=new THREE.IcosahedronGeometry(.13,0),temp=new THREE.Object3D();
  for(let i=0;i<flowers.length;i++){const mesh=new THREE.InstancedMesh(flowerGeometry,mat(['#e8786b','#f1b553','#f9e69a','#db6790'][i]),flowers[i].length);flowers[i].forEach(([x,z],j)=>{temp.position.set(x,.28,z);temp.scale.set(1,.8,1);temp.updateMatrix();mesh.setMatrixAt(j,temp.matrix);});scene.add(mesh);}
  const loader=new GLTFLoader(),readJson=async path=>{const r=await fetch(new URL(path,base));if(!r.ok)throw Error('Cannot load '+path);return r.json();};
  const [facades,context,props,landmarks,tram]=await Promise.all(['buildings/manifest.json','buildings/context-manifest.json','props/props-manifest.json','props/landmarks-manifest.json','props/tram-manifest.json'].map(readJson));
  const load=path=>loader.loadAsync(new URL(path,base).href).then(x=>x.scene);
  const buildingEntries=[...Object.entries(facades.buildings),...Object.entries(context)];
  const records=new Map(buildingEntries.map(([id,meta])=>{
    const points=meta.volumes?meta.volumes.flatMap(v=>v.poly):meta.polygon;
    const extent=Math.max(0,...(points||[]).map(([x,z])=>Math.hypot(x,z)));
    return [id,{id,meta,extent,object:null,custom:false,loading:false,queued:false,retryAt:0}];
  }));
  let focus={...initialPosition},streamRadius=190,facadeTools=null,overrides=new Map(),activeLoads=0,lastStream=0;
  const queue=[];
  const distance=record=>buildingDistance(record,focus);
  function disposeModel(object,custom){
    if(!object)return;scene.remove(object);
    if(custom)disposeCustomFacade(object);else{
      const geometries=new Set(),materials=new Set(),textures=new Set();object.traverse(o=>{if(!o.isMesh)return;geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});
      for(const x of geometries)x.dispose();for(const x of materials)x.dispose();for(const x of textures)x.dispose();
    }
  }
  function disposeObject(record){
    disposeModel(record.object,record.custom);
    record.object=null;record.custom=false;
  }
  async function loadRecord(record){
    if(record.object||record.loading)return;
    record.loading=true;
    try{
      const custom=overrides.get(record.id);let object;
      if(custom)object=createCustomFacade({...custom,...facadeTools});
      else{object=await load('buildings/'+record.id+'.glb');object.position.set(record.meta.origin[0],0,record.meta.origin[1]);}
      // A saved edit may have changed while a network request was in flight.
      if(custom!==overrides.get(record.id)||record.object||distance(record)>streamRadius+90){disposeModel(object,!!custom);return;}
      record.object=object;record.custom=!!custom;scene.add(object);
    }catch(error){record.retryAt=performance.now()+10000;console.warn('Не удалось загрузить здание',record.id,error);}
    finally{record.loading=false;}
  }
  function pump(){
    while(activeLoads<4&&queue.length){const record=queue.shift();record.queued=false;
      if(record.object||record.loading||distance(record)>streamRadius+20)continue;
      activeLoads++;loadRecord(record).finally(()=>{activeLoads--;pump();});
    }
  }
  function streamBuildings(force=false){
    const now=performance.now();if(!force&&now-lastStream<500)return;lastStream=now;
    for(const record of records.values())if(distance(record)>streamRadius+90)disposeObject(record);
    const needed=[...records.values()].filter(r=>!r.object&&!r.loading&&!r.queued&&r.retryAt<=now&&distance(r)<=streamRadius).sort((a,b)=>distance(a)-distance(b));
    for(const record of needed){record.queued=true;queue.push(record);}pump();
  }
  const initial=[...records.values()].filter(r=>distance(r)<=streamRadius).sort((a,b)=>distance(a)-distance(b));let nextInitial=0;
  await Promise.all(Array.from({length:Math.min(6,initial.length)},async()=>{while(nextInitial<initial.length){const r=initial[nextInitial++];await loadRecord(r);}}));
  if(initial.some(r=>!r.object))throw Error('Не удалось загрузить ближайшие здания.');
  function applyFacades(configs,definitions,helpers){
    facadeTools={...helpers,textureProfile:touch?{density:14,width:1000,height:480}:{density:24,width:1530,height:760}};const next=new Map();
    for(const definition of definitions){const record=records.get(definition.id),config=configs[definition.id],building=district.buildings.find(b=>b.id===definition.id);
      if(record&&building&&config&&!helpers.matchesBakedFacade(config,record.meta.config))next.set(definition.id,{building,definition,config});
    }
    const changed=new Set([...overrides.keys(),...next.keys()]),pending=[];
    try{
      for(const id of changed){const old=overrides.get(id),value=next.get(id),record=records.get(id);if(!record||JSON.stringify(old?.config)===JSON.stringify(value?.config)||!value||distance(record)>streamRadius+90)continue;
        pending.push([record,createCustomFacade({...value,...facadeTools})]);}
    }catch(error){for(const [,object] of pending)disposeCustomFacade(object);throw error;}
    for(const id of changed){const old=overrides.get(id),value=next.get(id);if(JSON.stringify(old?.config)===JSON.stringify(value?.config))continue;const record=records.get(id);if(record)disposeObject(record);}
    overrides=next;
    for(const [record,object] of pending){record.object=object;record.custom=true;scene.add(object);}
    streamBuildings(true);
  }
  const allProps={...props,...landmarks,...tram};const keys=Object.keys(allProps);const loaded=await Promise.all(keys.map(id=>load('props/'+id+'.glb')));const models=new Map(keys.map((id,i)=>[id,loaded[i]]));
  const hotel=await loader.loadAsync(new URL('../../models/alexandrovsky.glb',base).href);hotel.scene.traverse(o=>{if(/^(col_|poi_|biz_|light_)/.test(o.name))o.visible=false;});scene.add(hotel.scene);
  function addModel(name,x,z,scale=1){const model=models.get(name);if(!model)return null;const obj=model.clone(true);obj.position.set(x,0,z);obj.scale.setScalar(scale);scene.add(obj);return obj;}
  addModel('monument',landscape.monument.x,landscape.monument.y);
  const staticGroups=new Map();
  for(const p of landscape.props){
    if(p.kind==='fountain'){addModel('fountain',p.x,p.y);continue;}
    const name={alleyTree:'tree',pine:'fir',shrub:'shrub',hedge:'hedge',avenueBench:'bench',squareBench:'bench',bench:'bench',alleyLamp:'lamp',lamp:'lamp',stop:'stop'}[p.kind];
    const scale=p.kind==='pine'?[.76,.88,.68][p.variant]:p.kind==='alleyTree'?[1,1.12,.85,.94][p.variant]:1;
    if(!name||!models.has(name))continue;
    const obj=new THREE.Object3D();obj.position.set(p.x,0,p.y);obj.scale.setScalar(scale);
    if(p.kind==='hedge'){const xs=p.polygon.map(q=>q[0]),zs=p.polygon.map(q=>q[1]);obj.scale.set((Math.max(...xs)-Math.min(...xs)) / 6.3,1,(Math.max(...zs)-Math.min(...zs))/.95);}
    if(p.kind==='avenueBench')obj.rotation.y=p.variant*Math.PI/2;
    if(p.kind==='squareBench')obj.rotation.y=-p.variant*Math.PI/2;
    // Independent avenue sections let the camera cull distant instances.
    const key=name+':'+Math.floor(p.y/200);obj.updateMatrix();if(!staticGroups.has(key))staticGroups.set(key,{name,placements:[]});staticGroups.get(key).placements.push(obj.matrix.clone());
  }
  // Static repeated props share draws within a section, without keeping the
  // entire avenue's trees and furniture inside one enormous bounding sphere.
  const staticParts=new Map();
  for(const {name,placements} of staticGroups.values()){
    if(!staticParts.has(name)){
    const source=models.get(name);source.updateMatrixWorld(true);
    const parts=[];source.traverse(part=>{if(!part.isMesh)return;
      const geometry=part.geometry.clone();geometry.applyMatrix4(part.matrixWorld);
      if(part.matrixWorld.determinant()<0&&geometry.index){const index=geometry.index;for(let i=0;i<index.count;i+=3){const a=index.getX(i+1);index.setX(i+1,index.getX(i+2));index.setX(i+2,a);}index.needsUpdate=true;}
      parts.push({geometry,material:part.material});});staticParts.set(name,parts);
    }
    for(const part of staticParts.get(name)){const mesh=new THREE.InstancedMesh(part.geometry,part.material,placements.length);placements.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));scene.add(mesh);}
  }
  const actors=new Map(),cars=new Map();
  function actor(id,color){
    if(actors.has(id))return actors.get(id);
    const group=new THREE.Group();scene.add(group);const poses=['idle','left','right'].map(p=>models.get('person-'+p).clone(true));
    const ghostMaterial=new THREE.MeshBasicMaterial({color:'#ffe7a0',transparent:true,opacity:.55,depthFunc:THREE.GreaterDepth,depthWrite:false,side:THREE.DoubleSide});
    poses.forEach((pose,i)=>{pose.visible=i===0;const playerMeshes=[];pose.traverse(o=>{if(o.isMesh&&o.material?.name==='recolor jacket'){o.material=o.material.clone();o.material.color.set(color);}if(id==='player'&&o.isMesh)playerMeshes.push(o);});
      for(const o of playerMeshes){const ghost=new THREE.Mesh(o.geometry,ghostMaterial);ghost.position.copy(o.position);ghost.quaternion.copy(o.quaternion);ghost.scale.copy(o.scale);ghost.renderOrder=50;o.parent.add(ghost);}
      group.add(pose);});
    const v={group,poses};actors.set(id,v);return v;
  }
  function car(direction){
    if(cars.has(direction))return cars.get(direction);
    const group=new THREE.Group();scene.add(group);const frames=Array.from({length:5},(_,i)=>models.get('tram-'+i).clone(true)),materials=[];
    frames.forEach((f,i)=>{f.visible=i===0;f.traverse(o=>{if(o.isMesh){o.material=o.material.clone();materials.push(o.material);}});group.add(f);});const v={group,frames,materials,lastOpacity:-1};cars.set(direction,v);return v;
  }
  const vector=new THREE.Vector3();let width=1,height=1;
  function resize(w,h,ppm){width=w;height=h;streamRadius=streamingRadius(w,h,ppm);renderer.setSize(w,h,false);camera.left=-w/(2*ppm);camera.right=w/(2*ppm);camera.top=h/(2*ppm);camera.bottom=-h/(2*ppm);camera.updateProjectionMatrix();streamBuildings(true);}
  function placeCamera(focus){const r=160,theta=Math.PI/6;camera.position.set(focus.x+Math.sin(yaw)*r*Math.cos(theta),r*Math.sin(theta),focus.y+Math.cos(yaw)*r*Math.cos(theta));camera.lookAt(focus.x,0,focus.y);camera.updateMatrixWorld();}
  function screen(x,z,y=0){vector.set(x,y,z).project(camera);return{x:(vector.x+1)*width/2,y:(1-vector.y)*height/2};}
  function render({focus,people,trams,ride}){
    Object.assign(focusState,focus);streamBuildings();
    placeCamera(focus);
    for(const p of people){const a=actor(p.id,p.color);a.group.position.set(p.x,0,p.y);a.group.visible=!(ride&&p.id==='player');a.group.rotation.y=p.heading||0;const pose=p.moving?(Math.sin(p.time*10)>0?1:2):0;a.poses.forEach((o,i)=>o.visible=i===pose);}
    for(const t of trams){const c=car(t.direction);c.group.visible=t.opacity>.01;c.group.position.set(t.x,0,t.y);c.group.rotation.y=(t.direction===1?0:Math.PI)+t.yaw;c.frames.forEach((o,i)=>o.visible=i===Math.round(t.doors*4));
      if(c.lastOpacity!==t.opacity){for(const m of c.materials){m.transparent=t.opacity<.999;m.opacity=t.opacity;m.depthWrite=t.opacity>=.999;}c.lastOpacity=t.opacity;}}
    renderer.render(scene,camera);
  }
  const focusState=focus;
  return {resize,render,screen,applyFacades,setFocus:placeCamera,buildingIds:['hotel',...buildingEntries.map(([id])=>id)],get stats(){const loaded=[...records.values()].filter(r=>r.object);return{drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,loadedBuildings:loaded.length,loadedBuildingIds:loaded.map(r=>r.id),queuedBuildings:queue.length+activeLoads,customBuildings:loaded.filter(r=>r.custom).map(r=>r.id),pixelRatio:renderer.getPixelRatio()};},rotate(delta){yaw=Math.atan2(Math.sin(yaw+delta),Math.cos(yaw+delta));},direction(h,v){return{x:h*Math.cos(yaw)+v*Math.sin(yaw),y:-h*Math.sin(yaw)+v*Math.cos(yaw)};},get yaw(){return yaw;}};
}
