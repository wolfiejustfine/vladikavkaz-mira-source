import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const manifest = JSON.parse(await readFile(root + 'scene/manifest.json', 'utf8'));
const navigation = JSON.parse(await readFile(root + 'scene/navigation.json', 'utf8'));
const overview=JSON.parse(await readFile(root+'scene/overview.json','utf8'));
assert.equal(overview.schemaVersion,1);assert.equal(overview.sourceSha256,navigation.sourceSha256);
assert.deepEqual(overview.places.map(p=>p.id).sort(),navigation.pois.map(p=>p.id).sort());
for(const p of overview.places)assert.ok([p.lon,p.lat,p.targetHeight,p.heading,p.range].every(Number.isFinite));
const district = await readFile(root + 'data/district.json');
const districtData = JSON.parse(district);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
assert.equal(sha(district), manifest.districtFileSha256);
assert.equal(districtData.source.sha256, manifest.sourceSha256);
assert.equal(navigation.sourceSha256, manifest.sourceSha256);
assert.equal(navigation.collisionSha256, manifest.collision.sha256);
const activity=JSON.parse(await readFile(root+'scene/activity.json','utf8'));
assert.equal(activity.schemaVersion,1);assert.equal(activity.sourceSha256,manifest.sourceSha256);assert.equal(activity.collisionSha256,manifest.collision.sha256);
const actorIds=new Set(),routeIds=new Set(activity.routes.map(r=>r.id));
assert.equal(routeIds.size,activity.routes.length);
for(const route of activity.routes){assert.ok(route.points.length>1&&route.lengthMeters>0);for(const point of route.points)assert.ok(point.length===3&&point.every(Number.isFinite));}
for(const actor of activity.actors){assert.ok(!actorIds.has(actor.id));actorIds.add(actor.id);assert.ok(routeIds.has(actor.route));assert.ok(actor.fraction>=0&&actor.fraction<1&&actor.speed>0);}
assert.ok(activity.actors.filter(a=>a.kind==='pedestrian').length<=activity.settings.budgets.maxPedestrians);
assert.ok(activity.actors.filter(a=>a.kind==='tram').length<=activity.settings.budgets.maxTrams);
const collision = await readFile(root + 'scene/collision.bin');
assert.equal(sha(collision), manifest.collision.sha256);
assert.equal(collision.length, manifest.collision.bytes);
assert.equal(collision.readUInt32LE(0), 0x564c4433);
assert.equal(collision.length, 16 + collision.readUInt32LE(8) * 4 + collision.readUInt32LE(12) * 4);
const ids = new Set(); let triangles = 0;
for (const chunk of manifest.chunks) {
  assert.ok(!ids.has(chunk.id)); ids.add(chunk.id);
  assert.match(chunk.file, /^sector-(-?\d+)_(-?\d+)\.glb$/);
  const bytes = await readFile(root + 'scene/' + chunk.file);
  assert.equal(bytes.length, chunk.bytes); assert.equal(sha(bytes), chunk.sha256);
  assert.equal(bytes.readUInt32LE(0), 0x46546c67); assert.equal(bytes.readUInt32LE(4), 2); assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert.equal(bytes.readUInt32LE(16), 0x4e4f534a);
  const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8').trim());
  const count = gltf.meshes.reduce((sum, mesh) => sum + mesh.primitives.reduce((n, primitive) => n + gltf.accessors[primitive.indices ?? primitive.attributes.POSITION].count / 3, 0), 0);
  assert.equal(count, chunk.triangles); triangles += count;
}
assert.equal(triangles, manifest.stats.renderTriangles);
assert.equal(navigation.pois.length, 4); assert.equal(navigation.routes.length, 3);
assert.equal(manifest.landmarks.length,4); assert.equal(navigation.landmarkViews.length,4); assert.equal(navigation.landmarkRoutes.length,4);
for(const l of manifest.landmarks) {
  assert.ok(districtData.features.some(f=>f.id===l.osmId));
  assert.ok(l.references.length>=2); assert.equal(l.heightMethod.startsWith('photo-estimate'),true);
  assert.ok(navigation.landmarkViews.some(p=>p.landmarkSource===l.osmId));
}
const propIds=new Set();
for(const prop of manifest.urban.street) {
  assert.ok(!propIds.has(prop.id));propIds.add(prop.id);
  assert.ok([prop.x,prop.z,prop.yaw].every(Number.isFinite));
  const tile=`${Math.floor(prop.x/manifest.tileSizeMeters)}:${Math.floor(prop.z/manifest.tileSizeMeters)}`;
  assert.ok(ids.has(tile),'Urban instance has no streaming sector');
  assert.ok(districtData.features.some(f=>f.id===prop.source));
}
assert.ok(manifest.urban.prototypeTriangles<=manifest.urban.settings.technicalFrame.maxPrototypeTriangles);
for(const kind of ['lamp','bench','planter','bin','railing'])assert.equal(manifest.urban.counts[kind],manifest.urban.street.filter(p=>p.kind===kind).length);
assert.equal(navigation.tour.stops.length,6);assert.equal(navigation.tour.legs.length,6);
for(const [i,leg] of navigation.tour.legs.entries()) {
  const stop=navigation.tour.stops[i];assert.equal(leg.to,stop.id);assert.ok(leg.points.length>1);
  const end=leg.points.at(-1);assert.ok(Math.hypot(end[0]-stop.position.x,end[1]-stop.position.z)<.01);
  if(i){const start=leg.points[0],previous=navigation.tour.stops[i-1].position;assert.ok(Math.hypot(start[0]-previous.x,start[1]-previous.z)<.01);}
}
console.log(JSON.stringify({ valid: true, chunks: ids.size, renderTriangles: triangles, collisionTriangles: manifest.collision.triangles, decorativeTrees: manifest.decorations.trees.length, allAssetHashesMatch: true }));
