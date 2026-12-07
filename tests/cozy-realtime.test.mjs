import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createCustomFacade,disposeCustomFacade,elevationLayout} from '../src/cozy-custom-facade.js';
import {streamingRadius,buildingDistance} from '../src/cozy-stream-policy.js';
import {facadeVolumes,facadeFrames} from '../public/prototypes/lenina-2d/facades.js';
import {facadeHeight} from '../public/prototypes/lenina-2d/facade-model.js';

const root=new URL('../public/cozy-3d/',import.meta.url);
const readJson=async path=>JSON.parse(await readFile(new URL(path,root),'utf8'));
const load=async path=>{const bytes=await readFile(new URL(path,root));return new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');};
test('cozy real-time catalog contains all mapped buildings and actor states',async()=>{
  const [facades,context,props,landmarks,tram]=await Promise.all(['buildings/manifest.json','buildings/context-manifest.json','props/props-manifest.json','props/landmarks-manifest.json','props/tram-manifest.json'].map(readJson));
  assert.equal(Object.keys(facades.buildings).length,31);assert.equal(Object.keys(context).length,23);
  for(const [folder,records] of [['buildings',facades.buildings],['buildings',context],['props',props],['props',landmarks],['props',tram]])for(const record of Object.values(records)){
    const file=await readFile(new URL(folder+'/'+record.file,root));assert.ok(file.length>1000);assert.equal(file.toString('ascii',0,4),'glTF');
  }
  for(const name of ['person-idle','person-left','person-right','tree','fir','bench','lamp','stop'])assert.ok(props[name]);
  assert.deepEqual(Object.keys(tram).sort(),['tram-0','tram-1','tram-2','tram-3','tram-4']);
});
test('exported facade geometry uses the same east/south coordinates as the game',async()=>{
  const facade=await readJson('buildings/manifest.json');
  for(const id of ['mira31','mira53','theatre']){
    const {scene}=await load('buildings/'+id+'.glb'),box=new THREE.Box3().setFromObject(scene);
    const points=facade.buildings[id].volumes.flatMap(v=>v.poly),xs=points.map(p=>p[0]),zs=points.map(p=>p[1]);
    assert.ok(box.min.x<=Math.min(...xs)+.3&&box.max.x>=Math.max(...xs)-.3,id+' east');
    assert.ok(box.min.z<=Math.min(...zs)+.3&&box.max.z>=Math.max(...zs)-.3,id+' south');
    assert.ok(box.max.y>3&&box.min.y>-.5,id+' height');
  }
});
test('cozy props and tram carry distinct authored material colours',async()=>{
  for(const [file,name] of [['props/fir.glb','pine'],['props/tram-0.glb','blue enamel'],['props/person-idle.glb','recolor jacket']]){
    const {scene}=await load(file);let material;scene.traverse(o=>{if(o.isMesh&&o.material?.name===name)material=o.material;});
    assert.ok(material,file);assert.ok(Math.max(material.color.r,material.color.g,material.color.b)-Math.min(material.color.r,material.color.g,material.color.b)>.1,file+' should not export white');
  }
});
test('custom 3D façade uses the saved settings, real footprint and releases its generated assets',async()=>{
  const district=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const catalog=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const building=district.buildings.find(b=>b.id==='mira54'),definition=catalog.buildings.find(b=>b.id===building.id);
  const config=structuredClone(definition.config);config.floorHeight=4.8;config.wingBays=9;config.colors.wall='#ff6600';config.details.ornament=false;
  const calls=[],previous=globalThis.document;globalThis.document={createElement:()=>({width:0,height:0})};
  try{
    const group=createCustomFacade({building,definition,config,facadeVolumes,facadeFrames,facadeHeight,drawElevation:(canvas,b,d,c,role)=>calls.push({canvas,b,d,c,role})});
    const volumeCount=facadeVolumes(building,definition,config).length;assert.ok(group.children.length>=volumeCount+facadeFrames(building,definition,config).length);
    assert.ok(group.children[0].geometry.parameters.shapes.holes.length>0,'the real courtyard remains open');
    assert.equal(group.children[0].material[1].color.getHexString(),'ff6600');assert.equal(calls[0].c.wingBays,9);assert.equal(calls[0].c.floorHeight,4.8);assert.equal(calls[0].c.details.ornament,false);
    const textured=group.children.find(x=>x.material?.map?.isTexture);assert.ok(textured,'the editable elevation is present');
    const events=[];group.children[0].geometry.addEventListener('dispose',()=>events.push('geometry'));textured.material.map.addEventListener('dispose',()=>events.push('texture'));disposeCustomFacade(group);assert.deepEqual(events.sort(),['geometry','texture']);
  }finally{globalThis.document=previous;}
});
test('elevation mapping and streaming radius retain visible buildings when zooming out',()=>{
  const a=elevationLayout(1070,465,50,20);assert.ok(Math.abs(a.scale-20)<1e-9);assert.ok(a.left>0&&a.bottom>0);
  const near=streamingRadius(390,844,6.2),wide=streamingRadius(390,844,4.34);assert.ok(wide>near);assert.ok(near>=190);
  assert.equal(buildingDistance({meta:{origin:[210,0]},extent:30},{x:0,y:0}),180);
});
test('every catalog building can build and dispose a phone-budget custom 3D model',async()=>{
  const district=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
  const {buildings}=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/facades.json',import.meta.url),'utf8'));
  const previous=globalThis.document;globalThis.document={createElement:()=>({width:0,height:0})};
  try{for(const definition of buildings){
    const building=district.buildings.find(b=>b.id===definition.id),config=structuredClone(definition.config);config.colors.wall='#608070';
    const model=createCustomFacade({building,definition,config,facadeVolumes,facadeFrames,facadeHeight,drawElevation:()=>{},textureProfile:{density:14,width:1000,height:480}});
    assert.ok(model.children.length>0,definition.id);for(const child of model.children)if(child.material?.map?.isTexture){assert.ok(child.material.map.image.width<=1071,definition.id);assert.ok(child.material.map.image.height<=546,definition.id);}
    disposeCustomFacade(model);
  }}finally{globalThis.document=previous;}
});
