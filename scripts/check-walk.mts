import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import RAPIER from '@dimforge/rapier3d-compat';
import { Player, FIXED_STEP } from '../src/player.ts';
import { decodeCollision } from '../src/geo/collision.ts';
import { pointInSurface } from './lib/geo.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const navigation = JSON.parse(await readFile(root + 'public/scene/navigation.json', 'utf8'));
const district = JSON.parse(await readFile(root + 'public/data/district.json', 'utf8'));
const manifest = JSON.parse(await readFile(root + 'public/scene/manifest.json', 'utf8'));
const raw = await readFile(root + 'public/scene/collision.bin');
if (createHash('sha256').update(raw).digest('hex') !== navigation.collisionSha256) throw new Error('Navigation belongs to a different collision mesh');
const buffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
const mesh = decodeCollision(buffer);
await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: -18, z: 0 }); world.timestep = FIXED_STEP;
world.createCollider(RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES));
const player = new Player(world, navigation.spawn);
const results: { check: string; pass: boolean; [key: string]: unknown }[] = [];
function settle() { for (let i = 0; i < 15; i++) player.step({ forward: 0, right: 0, sprint: false, yaw: 0 }); }
function walk(points: number[][], label: string) {
  let steps = 0, next = 0, stuck = 0, previousDistance = Infinity;
  const maxSteps = 20000;
  while (next < points.length && steps < maxSteps) {
    const [x, z] = points[next], dx = x - player.current.x, dz = z - player.current.z, distance = Math.hypot(dx, dz);
    if (distance < 0.3) { next++; previousDistance = Infinity; stuck = 0; continue; }
    if (distance > previousDistance - 0.003) stuck++; else stuck = 0;
    if (stuck > 120) break;
    previousDistance = distance;
    player.step({ forward: 1, right: 0, sprint: false, yaw: Math.atan2(-dx, -dz) }); steps++;
    if (player.current.y < 0.75 || player.current.y > 1.5) break;
  }
  const result = { check: label, pass: next === points.length, completedWaypoints: next, totalWaypoints: points.length, steps, simulatedSeconds: Math.round(steps / 60), finalPosition: { ...player.current } };
  results.push(result); console.log(JSON.stringify(result));
}
for (const route of [...navigation.routes,...navigation.landmarkRoutes]) { player.reset(); settle(); walk(route.points, route.label); }
for (const poi of [...navigation.pois, ...navigation.landmarkViews]) {
  player.teleport(poi.position); settle();
  results.push({ check: 'spawn ' + poi.id, pass: player.grounded && Math.hypot(player.current.x - poi.position.x, player.current.z - poi.position.z) < 0.05 && player.current.y > 0.85 && player.current.y < 1.2 });
}
for (const bridge of navigation.bridges) for (const line of bridge.lines) {
  const first = line[0];
  const hit = world.castRay(new RAPIER.Ray({ x: first[0], y: 2.5, z: first[1] }, { x: 0, y: -1, z: 0 }), 5, true, undefined, undefined, player.collider);
  if (!hit) { results.push({ check: 'bridge ' + bridge.id, pass: false, reason: 'no-deck' }); continue; }
  player.teleport({ x: first[0], y: 2.5 - hit.timeOfImpact + 0.9, z: first[1] }); settle(); walk(line, 'bridge ' + bridge.id);
}
player.reset(); settle();
let wallCheck = false;
for (let direction = 0; direction < 24 && !wallCheck; direction++) {
  const angle = direction * Math.PI / 12, dx = Math.cos(angle), dz = Math.sin(angle);
  const origin = { x: player.current.x, y: 1.3, z: player.current.z };
  const hit = world.castRayAndGetNormal(new RAPIER.Ray(origin, { x: dx, y: 0, z: dz }), 100, true, undefined, undefined, player.collider);
  if (!hit || hit.timeOfImpact < 2) continue;
  const point = [origin.x + dx * (hit.timeOfImpact + 0.05), origin.z + dz * (hit.timeOfImpact + 0.05)];
  const building = district.features.find((feature: { kind: string; geometry: unknown }) => feature.kind === 'building' && pointInSurface(point, feature.geometry));
  if (!building) continue;
  const distance = hit.timeOfImpact, start = { ...player.current };
  for (let i = 0; i < Math.ceil((distance + 5) / 4.2 * 60); i++) player.step({ forward: 1, right: 0, sprint: false, yaw: Math.atan2(-dx, -dz) });
  const contact = { x: origin.x + dx * distance, z: origin.z + dz * distance };
  const normalGap = (player.current.x - contact.x) * hit.normal.x + (player.current.z - contact.z) * hit.normal.z;
  results.push({ check: 'real OSM building wall blocks the capsule', pass: normalGap > 0.30 && Math.hypot(player.current.x - start.x, player.current.z - start.z) > distance - 2 && !pointInSurface([player.current.x, player.current.z], building.geometry), building: building.id, normalGapMeters: normalGap });
  wallCheck = true;
}
if (!wallCheck) results.push({ check: 'real OSM building wall blocks the capsule', pass: false, reason: 'no-test-wall-found' });
const riverPoi = navigation.pois.find((poi: { id: string }) => poi.id === 'river');
player.teleport(riverPoi.position); settle();
const river = district.features.filter((f: { kind: string }) => f.kind === 'water').sort((a: { areaM2: number }, b: { areaM2: number }) => b.areaM2 - a.areaM2)[0];
const polygons = river.geometry.type === 'Polygon' ? [river.geometry.coordinates] : river.geometry.coordinates;
let shore: number[] = [], shoreDistance = Infinity;
for (const polygon of polygons) for (const ring of polygon) for (let i = 1; i < ring.length; i++) {
  const a = ring[i - 1], b = ring[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((player.current.x - a[0]) * dx + (player.current.z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  const point = [a[0] + t * dx, a[1] + t * dz], distance = Math.hypot(point[0] - player.current.x, point[1] - player.current.z);
  if (distance < shoreDistance) { shore = point; shoreDistance = distance; }
}
const riverStart = { ...player.current }, yaw = Math.atan2(-(shore[0] - player.current.x), -(shore[1] - player.current.z));
for (let i = 0; i < Math.ceil((shoreDistance + 5) / 4.2 * 60); i++) player.step({ forward: 1, right: 0, sprint: false, yaw });
const travel = Math.hypot(player.current.x - riverStart.x, player.current.z - riverStart.z);
results.push({ check: 'visible bank parapet prevents entering the river', pass: travel > shoreDistance - 2 && travel < shoreDistance + 0.1 && player.current.y > 0.8 && !pointInSurface([player.current.x, player.current.z], river.geometry), distanceToShoreM: shoreDistance, travelM: travel, finalPosition: { ...player.current } });
// Approach real placed props with the production player controller. Test the
// response, not just whether a collider was exported beside a visible model.
for(const kind of ['lamp','bench','planter','bin']) {
  let tested=false;
  for(const prop of manifest.urban.street.filter((p:{kind:string})=>p.kind===kind)) {
    const nx=Math.sin(prop.yaw),nz=Math.cos(prop.yaw),extent=kind==='bench'?.36:kind==='planter'?.68:kind==='lamp'?.22:.27;
    const start={x:prop.x+nx*(extent+2),y:2.5,z:prop.z+nz*(extent+2)};
    const hit=world.castRay(new RAPIER.Ray(start,{x:0,y:-1,z:0}),5,true,undefined,undefined,player.collider);
    if(!hit)continue; start.y=2.5-hit.timeOfImpact+.9;
    if(start.y<.85||start.y>1.1||world.intersectionWithShape(start,{x:0,y:0,z:0,w:1},new RAPIER.Capsule(.55,.33),undefined,undefined,player.collider))continue;
    player.teleport(start);settle();
    for(let step=0;step<90;step++) {
      const dx=prop.x-player.current.x,dz=prop.z-player.current.z;
      player.step({forward:1,right:0,sprint:false,yaw:Math.atan2(-dx,-dz)});
    }
    const gap=kind==='bench'?(player.current.x-prop.x)*nx+(player.current.z-prop.z)*nz:Math.hypot(player.current.x-prop.x,player.current.z-prop.z);
    results.push({check:`street ${kind} blocks the walking capsule`,pass:gap>extent+.26&&gap<extent+.55&&player.grounded,prop:prop.id,normalGap:gap,finalPosition:{...player.current}});
    tested=true;break;
  }
  if(!tested)results.push({check:`street ${kind} blocks the walking capsule`,pass:false,reason:'no-clear-test-approach'});
}
await mkdir(root + 'artifacts/qa', { recursive: true });
const report = { passed: results.every(result => result.pass), sourceSha256: navigation.sourceSha256, collisionSha256: navigation.collisionSha256, collisionTriangles: mesh.indices.length / 3, tests: results };
await writeFile(root + 'artifacts/qa/stage5-physics.json', JSON.stringify(report, null, 2));
world.free();
if (!report.passed) process.exitCode = 1;
