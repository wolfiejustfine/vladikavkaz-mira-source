import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { registerImportedModel, ImportedModels } from '../src/imported-models.ts';
import { helperOf, modelSpecs, pointContent } from '../src/model-contract.ts';
import { readGlbDocument, validateModelDocument } from '../scripts/prepare-models.mjs';
import { decodeCollision } from '../src/geo/collision.ts';

await RAPIER.init();
const spec=modelSpecs(JSON.parse(await readFile(new URL('../config/authored-models.json',import.meta.url),'utf8')))[0];
const bytes=await readFile(new URL('../public/models/alexandrovsky.glb',import.meta.url));
async function example(){return (await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')).scene;}
const close=(a,b)=>assert.ok(Math.abs(a-b)<.001,`${a} != ${b}`);

test('Blender GLB registers invisible proxies, independent place/business cards and light anchors at their real coordinates',async()=>{
  assert.deepEqual(validateModelDocument(readGlbDocument(bytes)),{col:4,poi:1,biz:1,light:2});
  const world=new RAPIER.World({x:0,y:-18,z:0});
  try{
    const record=registerImportedModel(await example(),spec,world);world.step();
    assert.equal(record.colliders.length,4);assert.equal(record.points.length,2);assert.equal(record.lights.length,2);
    const poi=record.points.find(p=>p.kind==='poi'),biz=record.points.find(p=>p.kind==='biz');
    close(poi.position.x,-113);close(poi.position.y,1.8);close(poi.position.z,-651);
    close(biz.position.x,-95);close(biz.position.z,-653);assert.equal(biz.address,'Проспект Мира, 29');
    assert.ok(record.materialNames.includes('alex_glass'));assert.ok(record.materialNames.includes('alex_plaster'));
    record.root.traverse(node=>{if(helperOf(node.name))assert.equal(node.visible,false,node.name);});
    const hit=world.castRay(new RAPIER.Ray({x:-113,y:2,z:-646},{x:0,y:0,z:-1}),20,true);
    assert.ok(hit,'The GLB wall must stop a ray from the walking area');assert.ok(hit.timeOfImpact>7&&hit.timeOfImpact<12);
    const direction=new THREE.Vector3(-7.4,0,-3.2).normalize();
    const corner=world.castRay(new RAPIER.Ray({x:-89,y:2,z:-657},direction),10,true);
    assert.ok(corner);assert.ok(corner.timeOfImpact<5.1,'The rounded proxy must stop the player before the original bevelled footprint');
  }finally{world.free();}
});

test('Parent rotations, mirrored non-uniform scale and model placement affect proxies and POI equally; artist material survives',()=>{
  const gltf=new THREE.Group(),parent=new THREE.Group();parent.position.set(2,1,3);parent.rotation.y=.7;parent.scale.set(-2,1.5,.75);gltf.add(parent);
  const proxy=new THREE.Mesh(new THREE.BoxGeometry(2,2,2));proxy.name='col_nested';proxy.position.set(1,2,0);parent.add(proxy);
  const anchor=new THREE.Object3D();anchor.name='poi_nested';anchor.position.set(2,1,1);anchor.userData={title:'Место',description:'Описание места'};parent.add(anchor);
  const material=new THREE.MeshStandardMaterial({color:'#b16533',roughness:.37,metalness:.42});material.name='artist-material';
  const texture=new THREE.DataTexture(new Uint8Array([255,160,90,255]),1,1);material.map=texture;
  const visible=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),material);visible.name='vis_wall';gltf.add(visible);
  const world=new RAPIER.World({x:0,y:0,z:0});
  try{
    const record=registerImportedModel(gltf,{...spec,position:[10,0,-20],yaw:.4},world);world.step();
    const point=anchor.getWorldPosition(new THREE.Vector3());record.points[0].position.toArray().forEach((v,i)=>close(v,point.toArray()[i]));
    assert.equal(visible.material,material);assert.equal(visible.material.map,texture);close(material.roughness,.37);close(material.metalness,.42);
    const center=proxy.getWorldPosition(new THREE.Vector3());
    const hit=world.castRay(new RAPIER.Ray({x:center.x+30,y:center.y,z:center.z},{x:-1,y:0,z:0}),60,true);
    assert.ok(hit);assert.equal(hit.collider.handle,record.colliders[0].handle);assert.equal(proxy.visible,false);
  }finally{world.free();}
});

test('Bad helper metadata aborts before adding any colliders, and unsafe source links are rejected',()=>{
  const world=new RAPIER.World({x:0,y:0,z:0}),gltf=new THREE.Group();
  const proxy=new THREE.Mesh(new THREE.BoxGeometry(1,1,1));proxy.name='col_wall';gltf.add(proxy);
  const bad=new THREE.Object3D();bad.name='poi_empty';gltf.add(bad);
  try{assert.throws(()=>registerImportedModel(gltf,spec,world),/title/);assert.equal(world.colliders.len(),0);}finally{world.free();}
  assert.throws(()=>pointContent({title:'Место',description:'Описание',sourceUrl:'javascript:alert(1)'},'poi_bad'),/http/);
  assert.throws(()=>modelSpecs({schemaVersion:1,models:[{...spec,file:'../private.glb'}]}),/имя GLB/);
  assert.throws(()=>validateModelDocument({scene:0,scenes:[{nodes:[0,1]}],nodes:[{name:'poi_same',extras:{title:'A',description:'B'}},{name:'poi_same',extras:{title:'C',description:'D'}}]}),/Повторный ID/);
  assert.throws(()=>validateModelDocument({scenes:[{nodes:[0]}],nodes:[{name:'col_empty',children:[1]},{name:'empty_child'}]}),/должен быть меш/);
});

test('Prepared district excludes the hotel wall; adding the authored GLB supplies its only wall collider',async()=>{
  const raw=await readFile(new URL('../public/scene/collision.bin',import.meta.url));
  const collision=decodeCollision(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
  const world=new RAPIER.World({x:0,y:0,z:0});
  try{
    world.createCollider(RAPIER.ColliderDesc.trimesh(collision.positions,collision.indices));world.step();
    const ray=new RAPIER.Ray({x:-113,y:2,z:-646},{x:0,y:0,z:-1});
    assert.equal(world.castRay(ray,12,true),null,'The former district wall must be absent');
    registerImportedModel(await example(),spec,world);world.step();assert.ok(world.castRay(ray,12,true),'The imported proxy must provide the wall');
  }finally{world.free();}
});

test('Night anchors use a bounded reusable pool; daylight disables lamps and economic quality reduces the budget',async()=>{
  const scene=new THREE.Scene(),world=new RAPIER.World({x:0,y:0,z:0}),imported=new ImportedModels(scene);
  try{
    const record=registerImportedModel(await example(),spec,world);imported.records.push(record);scene.add(record.root);
    const position={x:-109,y:.9,z:-646};
    imported.update(position,0,'balanced');assert.equal(imported.snapshot().activeLights,0);
    imported.update(position,1,'balanced');assert.equal(imported.snapshot().activeLights,2);assert.ok(record.emissive[0].material.emissiveIntensity>0);
    imported.update(position,1,'low');assert.equal(imported.snapshot().activeLights,1);
    const count=scene.children.length;for(let i=0;i<20;i++)imported.update(position,i%2,'high');assert.equal(scene.children.length,count);
    imported.update({x:900,y:1,z:900},1,'high');assert.equal(imported.snapshot().activeLights,0);assert.equal(record.root.visible,false);
  }finally{world.free();}
});
