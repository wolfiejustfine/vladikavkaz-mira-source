import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import * as THREE from 'three';import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';import {MIRA_FACADES} from '../src/mira-facades.ts';import {HISTORICAL_PLACES} from '../src/historical-places.ts';
test('34 through 44 GLBs retain their map footprints and have nearby markers',async()=>{
 const district=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
 const manifest=JSON.parse(await readFile(new URL('../public/cozy-3d/buildings/manifest.json',import.meta.url),'utf8'));
 assert.deepEqual(MIRA_FACADES.map(x=>x.id),['mira34','mira36','mira38','mira40','mira42','mira44']);
 for(const spec of MIRA_FACADES){
  const b=district.buildings.find(x=>x.id===spec.id),marker=HISTORICAL_PLACES.find(x=>x.id==='history:'+spec.id);
  const expected=manifest.buildings[spec.id].origin;assert.ok(Math.abs(spec.position[0]-(expected[0]-108))<.001);assert.ok(Math.abs(spec.position[2]-(expected[1]-672))<.001);
  assert.equal(`${Math.floor(spec.position[0]/200)}:${Math.floor(spec.position[2]/200)}`,spec.chunk);
  const bytes=await readFile(new URL('../public/models/'+spec.file,import.meta.url));const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));gltf.scene.position.set(...spec.position);gltf.scene.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(gltf.scene);for(const [x,z] of b.polygon){assert.ok(x-108>=bounds.min.x-.2&&x-108<=bounds.max.x+.2,spec.id);assert.ok(z-672>=bounds.min.z-.2&&z-672<=bounds.max.z+.2,spec.id);}
  const front=b.polygon.slice(0,2),center=front.reduce((a,[x,z])=>({x:a.x+(x-108)/2,z:a.z+(z-672)/2}),{x:0,z:0});assert.ok(Math.hypot(marker.position.x-center.x,marker.position.z-center.z)<10,spec.id);
  assert.ok(bounds.max.y>6);
 }
});
