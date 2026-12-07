import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import RAPIER from '@dimforge/rapier3d-compat';
import {HISTORICAL_PLACES,withHistoricalContext} from '../src/historical-places.ts';
import {HISTORICAL_DETAILS} from '../src/historical-details.ts';
import {decodeCollision} from '../src/geo/collision.ts';

test('historical markers are sourced, near the identified footprint and clear of static collision',async()=>{
 const district=JSON.parse(await readFile(new URL('../public/data/district.json',import.meta.url),'utf8'));
 const bytes=await readFile(new URL('../public/scene/collision.bin',import.meta.url));
 const mesh=decodeCollision(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
 await RAPIER.init();const world=new RAPIER.World({x:0,y:-18,z:0});world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.positions,mesh.indices,RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES));world.step();
 assert.equal(new Set(HISTORICAL_PLACES.map(p=>p.id)).size,HISTORICAL_PLACES.length);
 for(const p of HISTORICAL_PLACES){
  assert.ok(p.attribution && p.description && p.address,p.id);
  if(p.sourceUrl){
   const id=p.sourceUrl.replace('https://www.openstreetmap.org/','');const feature=district.features.find(f=>f.id===id);
   if (p.id === 'history:mira17') {
    assert.equal(id,'node/2895184563');
    assert.ok(Math.hypot(p.position.x+68.3,p.position.z+417)<12,p.id);
   } else {
    assert.ok(feature,p.id);
    const [x1,z1,x2,z2]=feature.bounds;assert.ok(p.position.x>=x1-15&&p.position.x<=x2+15&&p.position.z>=z1-15&&p.position.z<=z2+15,p.id);
   }
  } else assert.match(p.description,/приблизительн/i,p.id);
  assert.equal(world.intersectionWithShape({x:p.position.x,y:.9,z:p.position.z},{x:0,y:0,z:0,w:1},new RAPIER.Capsule(.55,.32)),null,p.id);
 }
 world.free();
});
test('uncertain shared and conflicting addresses are clearly marked',()=>{
 for(const id of ['history:mira4','history:mira12','history:mira17','history:mira31-35','history:mira36']) assert.match(HISTORICAL_PLACES.find(p=>p.id===id).description,/приблизительн|уточнен|оценочн/i,id);
 assert.match(HISTORICAL_PLACES.find(p=>p.id==='history:mira54').description,/расходятся/);
});
test('historical hotel context does not alter imported metadata or unrelated points',()=>{
 const hotel={id:'alexandrovsky:poi:architecture',description:'Original',title:'Hotel'};const other={id:'other',description:'Unchanged'};
 const result=withHistoricalContext([hotel,other]);assert.equal(hotel.description,'Original');assert.match(result[0].description,/1939/);assert.match(result[0].attribution,/Аудиогид/);assert.equal(result[1],other);
});

test('all historical cards and the hotel have expanded text',()=>{
 for(const point of HISTORICAL_PLACES) assert.ok(HISTORICAL_DETAILS[point.id]?.length>=2,point.id);
 assert.ok(HISTORICAL_DETAILS['alexandrovsky:poi:architecture']?.length>=2);
});


test('42 and 44 use independently attributed sources, distinct map entries and expanded histories',()=>{
 const a=HISTORICAL_PLACES.find(p=>p.id==='history:mira42'),b=HISTORICAL_PLACES.find(p=>p.id==='history:mira44');
 assert.match(a.title,/Киракозова/);assert.match(b.title,/Марандовых/);assert.notEqual(a.sourceUrl,b.sourceUrl);
 for(const p of [a,b]){assert.ok(p.referenceLinks?.length);assert.ok(p.referenceLinks.every(x=>new URL(x.url).protocol==='https:'));assert.ok(HISTORICAL_DETAILS[p.id]?.length>=2);}
});
