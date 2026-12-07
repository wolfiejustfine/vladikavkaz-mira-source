import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import RAPIER from '@dimforge/rapier3d-compat';
import { pointInSurface } from './lib/geo.mjs';
import { linesOf, polygonsOf } from './lib/scene-geometry.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const data = JSON.parse(await readFile(root + 'public/data/district.json', 'utf8'));
const binary = await readFile(root + 'public/scene/collision.bin');
const art = JSON.parse(await readFile(root + 'config/landmarks.json', 'utf8'));
const tourConfig = JSON.parse(await readFile(root + 'config/tour.json', 'utf8'));
const array = binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength), header = new Uint32Array(array, 0, 4);
await RAPIER.init();
const world = new RAPIER.World({ x: 0, y: -18, z: 0 });
world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(array, 16, header[2]), new Uint32Array(array, 16 + header[2] * 4, header[3]), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES));
world.step();
const obstacles = data.features.filter(f => f.kind.startsWith('building') && f.height.minMeters < 1.8);
const validCache = new Map(), capsule = new RAPIER.Capsule(0.55, 0.33);
function valid(point) {
  const key = point.map(v => Math.round(v * 10)).join(':');
  if (validCache.has(key)) return validCache.get(key);
  let result = null;
  if (!obstacles.some(f => point[0] >= f.bounds[0] && point[0] <= f.bounds[2] && point[1] >= f.bounds[1] && point[1] <= f.bounds[3] && pointInSurface(point, f.geometry))) {
    const hit = world.castRay(new RAPIER.Ray({ x: point[0], y: 2.5, z: point[1] }, { x: 0, y: -1, z: 0 }), 5, true);
    if (hit) {
      const ground = 2.5 - hit.timeOfImpact;
      if (ground >= -0.01 && ground <= 0.2) {
        const position = { x: point[0], y: ground + 0.9, z: point[1] };
        if (!world.intersectionWithShape(position, { x: 0, y: 0, z: 0, w: 1 }, capsule)) result = position;
      }
    }
  }
  validCache.set(key, result); return result;
}
function clear(a, b) {
  const samples = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.2));
  for (let i = 0; i <= samples; i++) if (!valid([a[0] + (b[0] - a[0]) * i / samples, a[1] + (b[1] - a[1]) * i / samples])) return false;
  return true;
}

const nodes = [], byKey = new Map();
function nodeAt(point, source = null, kind = null) {
  const key = point.join(':');
  if (!byKey.has(key)) { byKey.set(key, nodes.length); nodes.push({ point, source, kind, edges: [] }); }
  return byKey.get(key);
}
for (const feature of data.features.filter(f => ['road', 'path'].includes(f.kind) && !['no', 'private'].includes(f.tags.access) && f.tags.foot !== 'no' && !['motorway', 'trunk', 'construction', 'proposed'].includes(f.tags.highway))) {
  for (const line of linesOf(feature.geometry)) for (let i = 1; i < line.length; i++) {
    const a = nodeAt(line[i - 1], feature.id, feature.kind), b = nodeAt(line[i], feature.id, feature.kind);
    const length = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    const edge = { a, b, length, cost: length * (feature.kind === 'path' ? 1 : 1.35), checked: null };
    nodes[a].edges.push(edge); nodes[b].edges.push(edge);
  }
}
const spawnPoint = data.spawnCandidate.position;
const spawn = valid(spawnPoint);
if (!spawn) throw new Error('The proposed square spawn is obstructed in 3D');
const startIndex = nodes.length;
const startNeighbors = nodes.map((node, i) => ({ i, distance: Math.hypot(node.point[0] - spawnPoint[0], node.point[1] - spawnPoint[1]) })).filter(item => item.distance < 85).sort((a, b) => a.distance - b.distance);
nodes.push({ point: spawnPoint, source: data.spawnCandidate.sourcePath, kind: 'path', edges: [] });
for (const item of startNeighbors) {
  if (nodes[startIndex].edges.length >= 12) break;
  if (clear(spawnPoint, nodes[item.i].point)) {
    const edge = { a: startIndex, b: item.i, length: item.distance, cost: item.distance, checked: true };
    nodes[startIndex].edges.push(edge); nodes[item.i].edges.push(edge);
  }
}
if (!nodes[startIndex].edges.length) throw new Error('Square spawn has no collision-free connection to OSM paths');

// Dijkstra on the small OSM vertex graph. Segment feasibility uses the actual
// exported collider, including parapets, doors, courtyard holes and bridge decks.
const distances = new Float64Array(nodes.length).fill(Infinity), previous = new Int32Array(nodes.length).fill(-1), visited = new Uint8Array(nodes.length);
distances[startIndex] = 0;
let reachable = 0;
for (;;) {
  let current = -1, best = Infinity;
  for (let i = 0; i < nodes.length; i++) if (!visited[i] && distances[i] < best) { best = distances[i]; current = i; }
  if (current < 0) break;
  visited[current] = 1; reachable++;
  for (const edge of nodes[current].edges) {
    const next = edge.a === current ? edge.b : edge.a;
    if (visited[next]) continue;
    if (edge.checked === null) edge.checked = clear(nodes[edge.a].point, nodes[edge.b].point);
    if (!edge.checked) continue;
    if (best + edge.cost < distances[next]) { distances[next] = best + edge.cost; previous[next] = current; }
  }
}
function nearest(target, predicate = () => true) {
  let chosen = -1, best = Infinity;
  nodes.forEach((node, i) => {
    if (!visited[i] || !predicate(node) || !valid(node.point)) return;
    const distance = Math.hypot(node.point[0] - target[0], node.point[1] - target[1]);
    if (distance < best) { best = distance; chosen = i; }
  });
  if (chosen < 0) throw new Error('No reachable navigation goal');
  return chosen;
}
function distanceToRing(point, ring) {
  let best = Infinity;
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(point[0] - a[0] - dx * t, point[1] - a[1] - dz * t));
  }
  return best;
}
const river = data.features.filter(f => f.kind === 'water').sort((a, b) => b.areaM2 - a.areaM2)[0];
const riverEdges = polygonsOf(river.geometry).flatMap(p => p);
const parkTarget = data.anchors.find(a => a.id === 'khetagurov-park').position;
const goals = [
  { id: 'square', label: 'Площадь Свободы', index: startIndex },
  { id: 'mira', label: 'Проспект Мира', index: nearest(data.anchors.find(a => a.id === 'mira-avenue').position, node => node.kind === 'path') },
  { id: 'park', label: 'Парк Хетагурова', index: nearest(parkTarget, node => node.kind === 'path') },
  { id: 'river', label: 'Набережная Терека', index: nearest(parkTarget, node => node.kind === 'path' && riverEdges.some(ring => { const d = distanceToRing(node.point, ring); return d > 2 && d < 15; })) },
];
const routes = [];
const pois = goals.map(goal => {
  const node = nodes[goal.index], bodyPosition = valid(node.point);
  let index = goal.index; const points = [];
  while (index >= 0) { points.push(nodes[index].point); index = previous[index]; }
  points.reverse();
  const length = points.slice(1).reduce((sum, point, i) => sum + Math.hypot(point[0] - points[i][0], point[1] - points[i][1]), 0);
  if (goal.id !== 'square') routes.push({ id: goal.id, label: `Площадь → ${goal.label}`, points, lengthMeters: Math.round(length) });
  return { id: goal.id, label: goal.label, position: bodyPosition, yaw: goal.id === 'river' ? 1.1 : 0, sourcePath: node.source };
});
// Landmarks are separate review views, preserving the four district starts and
// the route regression contract. Choose only physically clear, reachable paths.
const landmarkRoutes = [];
const landmarkEndpoints = new Map();
const landmarkViews = art.landmarks.map(l => {
  const candidates = [];
  // Project onto path segments: long OSM ways can have no vertex near a facade.
  nodes.forEach((node,index) => {
    if (!visited[index] || !['path','road'].includes(node.kind)) return;
    for (const edge of node.edges) {
      const next = edge.a === index ? edge.b : edge.a;
      if (!visited[next] || edge.checked === false) continue;
      const b = nodes[next].point, a = node.point, dx=b[0]-a[0], dz=b[1]-a[1];
      const t=Math.max(0,Math.min(1,((l.viewFrom[0]-a[0])*dx+(l.viewFrom[1]-a[1])*dz)/(dx*dx+dz*dz||1)));
      const point=[a[0]+dx*t,a[1]+dz*t];
      candidates.push({ index, next, point, distance: Math.hypot(point[0]-l.viewFrom[0],point[1]-l.viewFrom[1]) });
    }
  });
  const chosen=candidates.sort((a,b)=>a.distance-b.distance).find(c=>c.distance<40&&valid(c.point)&&clear(nodes[c.index].point,c.point));
  if (!chosen) throw new Error(`No nearby landmark approach: ${l.id}`);
  const node=nodes[chosen.index], p=valid(chosen.point), dx=l.viewTarget[0]-p.x, dz=l.viewTarget[1]-p.z;
  landmarkEndpoints.set(l.id,chosen);
  const points=[chosen.point]; let index=chosen.index;
  while(index>=0) { points.push(nodes[index].point); index=previous[index]; }
  points.reverse(); landmarkRoutes.push({ id:l.id,label:`Площадь → ${l.label}`,points });
  return { id: l.id, label: l.label, position: p, yaw: Math.atan2(-dx,-dz), pitch: l.pitch, sourcePath: node.source, landmarkSource: l.osmId };
});
// Split review positions into the route graph by connecting both ends of the
// containing edge. This avoids sending visitors back to the square per stop.
const tourNodes=new Map(goals.map(g=>[g.id,g.index]));
for(const [id,entry] of landmarkEndpoints) {
  const index=nodeAt(entry.point,nodes[entry.index].source,'path');tourNodes.set(id,index);
  for(const next of [entry.index,entry.next]) {
    if(index===next||!clear(nodes[index].point,nodes[next].point))continue;
    const length=Math.hypot(nodes[index].point[0]-nodes[next].point[0],nodes[index].point[1]-nodes[next].point[1]);
    const edge={a:index,b:next,length,cost:length,checked:true};nodes[index].edges.push(edge);nodes[next].edges.push(edge);
  }
}
function routeBetween(from,to) {
  const costs=new Float64Array(nodes.length).fill(Infinity),prev=new Int32Array(nodes.length).fill(-1),seen=new Uint8Array(nodes.length);costs[from]=0;
  for(;;) {
    let current=-1,best=Infinity;
    for(let i=0;i<nodes.length;i++)if(!seen[i]&&costs[i]<best){current=i;best=costs[i];}
    if(current<0)throw new Error('Tour has an unreachable stop');
    if(current===to)break;seen[current]=1;
    for(const edge of nodes[current].edges) {
      const next=edge.a===current?edge.b:edge.a;if(seen[next])continue;
      if(edge.checked===null)edge.checked=clear(nodes[edge.a].point,nodes[edge.b].point);
      if(edge.checked&&best+edge.cost<costs[next]){costs[next]=best+edge.cost;prev[next]=current;}
    }
  }
  const points=[];for(let i=to;i>=0;i=prev[i])points.push(nodes[i].point);points.reverse();
  return points;
}
const tourStops=tourConfig.stops.map(stop=>{
  const poi=[...pois,...landmarkViews].find(p=>p.id===stop.id);if(!poi)throw new Error(`Unknown tour stop: ${stop.id}`);
  return{...stop,position:poi.position,yaw:poi.yaw,pitch:poi.pitch??0,radius:tourConfig.interactionRadius};
});
let tourFrom=startIndex;
const tourLegs=tourStops.map((stop,i)=>{
  const to=tourNodes.get(stop.id),points=routeBetween(tourFrom,to);tourFrom=to;
  const lengthMeters=Math.round(points.slice(1).reduce((sum,p,j)=>sum+Math.hypot(p[0]-points[j][0],p[1]-points[j][1]),0));
  return{from:i?tourStops[i-1].id:'spawn',to:stop.id,points,lengthMeters};
});
const tour={...tourConfig,stops:tourStops,legs:tourLegs,totalLengthMeters:tourLegs.reduce((sum,l)=>sum+l.lengthMeters,0)};
const bridges = data.features.filter(f => f.elevation?.bridge).map(f => ({ id: f.id, lines: linesOf(f.geometry) }));
const result = { schemaVersion: 1, sourceSha256: data.source.sha256, collisionSha256: createHash('sha256').update(binary).digest('hex'), spawn, pois, landmarkViews, landmarkRoutes, tour, routes, bridges, reachableGraphVertices: reachable, graphVertices: nodes.length, note: 'Routing uses the prototype collider and sampled OSM path corridors. Full capsule traversal tests are a separate validation step.' };
await writeFile(root + 'public/scene/navigation.json', JSON.stringify(result));
console.log(JSON.stringify({ graphVertices: nodes.length, reachableVertices: reachable, pois, routes: routes.map(r => ({ id: r.id, lengthMeters: r.lengthMeters, vertices: r.points.length })) }, null, 2));
world.free();
