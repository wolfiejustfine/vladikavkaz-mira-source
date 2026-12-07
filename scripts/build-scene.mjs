import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import clipping from 'polygon-clipping';
import { boundsOf, representativePoint, areaOf, pointInSurface } from './lib/geo.mjs';
import { GeometryBuffer, polygonsOf, linesOf, asGeometry, bufferLine, surfaceTriangles, wallTriangles, colorFor } from './lib/scene-geometry.mjs';
import { architecture } from './lib/architecture.mjs';
import { placeUrban, miraEnvelope, miraSection, plazaBorder, distanceToLine } from './lib/urban-layout.mjs';
import { createUrbanKit, URBAN_COLLIDERS } from '../src/urban-models.ts';
import { modelSpecs } from '../src/model-contract.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const sourceBytes = await readFile(root + 'public/data/district.json');
const data = JSON.parse(sourceBytes);
const art = JSON.parse(await readFile(root + 'config/landmarks.json', 'utf8'));
const streetSettings = JSON.parse(await readFile(root + 'config/streets.json', 'utf8'));
const authoredReplacementIds = modelSpecs(JSON.parse(await readFile(root + 'config/authored-models.json', 'utf8'))).flatMap(m => m.replaceFeatures);
const replacedBuildings = new Set(authoredReplacementIds);
const landmarkBySource = new Map(art.landmarks.map(l => [l.osmId, l]));
const output = root + 'public/scene/';
await mkdir(output, { recursive: true });

// Node has Blob, but the texture-free glTF exporter also needs FileReader.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then(result => { this.result = result; this.onloadend?.(); }); }
  readAsDataURL(blob) { blob.arrayBuffer().then(result => { this.result = 'data:application/octet-stream;base64,' + Buffer.from(result).toString('base64'); this.onloadend?.(); }); }
};

const TILE = 200;
const buckets = new Map();
const collision = new GeometryBuffer();
const stats = { buildingSources: 0, parentFootprintsAdjusted: 0, bridgeSources: 0, bankSections: 0, renderTriangles: 0, landmarks: 0, heritageFacades: 0 };
const aoi = polygonsOf(data.aoi);
const waterFeatures = data.features.filter(f => f.kind === 'water');
const water = clipping.union(...waterFeatures.map(f => polygonsOf(f.geometry)));
const ground = clipping.difference(aoi, water);
const bridgeFeatures = data.features.filter(f => f.elevation?.bridge && ['path', 'road'].includes(f.kind));
const bridgeClearances = clipping.union(...bridgeFeatures.flatMap(f => linesOf(f.geometry).map(line => bufferLine(line, f.width.meters + 2.8))));
const surfaces = [];

// An OSM railway line describes the track centre, not a single rail.
function offsetTrack(line, offset) {
  return line.map((p,i)=>{
    const a=line[Math.max(0,i-1)],b=line[Math.min(line.length-1,i+1)];
    const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz)||1;
    return [p[0]-dz/length*offset,p[1]+dx/length*offset];
  });
}

function bucketAt(x, z) {
  const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE), id = `${tx}:${tz}`;
  if (!buckets.has(id)) buckets.set(id, { id, tx, tz, groups: new Map() });
  return buckets.get(id);
}
function groupFor(bucket, key) {
  if (!bucket.groups.has(key)) bucket.groups.set(key, new GeometryBuffer());
  return bucket.groups.get(key);
}
function addSurface(polygons, y, material, color, solid = false) {
  if (!polygons.length) return;
  if (solid && material !== 'ground') surfaceTriangles(polygons, y, (a, b, c) => collision.triangle(a, b, c));
  const [minX, minZ, maxX, maxZ] = boundsOf(asGeometry(polygons));
  for (let tx = Math.floor(minX / TILE); tx <= Math.floor(maxX / TILE); tx++) for (let tz = Math.floor(minZ / TILE); tz <= Math.floor(maxZ / TILE); tz++) {
    const x = tx * TILE, z = tz * TILE;
    const parts = clipping.intersection(polygons, [[[x, z], [x + TILE, z], [x + TILE, z + TILE], [x, z + TILE], [x, z]]]);
    if (!parts.length) continue;
    const buffer = groupFor(bucketAt(x + 1, z + 1), material);
    surfaceTriangles(parts, y, (a, b, c) => buffer.triangle(a, b, c, color));
  }
}
function extrude(polygons, minHeight, height, material, color, solid = true) {
  if (!polygons.length) return;
  const point = representativePoint(asGeometry(polygons));
  const buffer = groupFor(bucketAt(...point), material);
  wallTriangles(polygons, minHeight, height, (a, b, c, uv) => {
    buffer.triangle(a, b, c, color, uv); if (solid) collision.triangle(a, b, c);
  });
  const roof = groupFor(bucketAt(...point), material === 'facade' ? 'roof' : material);
  surfaceTriangles(polygons, height, (a, b, c) => { roof.triangle(a, b, c, material === 'facade' ? '#7a8584' : color); if (solid) collision.triangle(a, b, c); });
}
const model = architecture({ extrude, streetCenterAt(z) { const s=miraSection(data,z);return s?(s[0]+s[1])/2:-35; }, emit(material, points, color, solid = false) {
  const center = [0, 2].map(axis => points.reduce((sum, p) => sum + p[axis], 0) / 3);
  groupFor(bucketAt(...center), material).triangle(...points, color);
  if (solid) collision.triangle(...points);
} });

console.log('Preparing land, water and street surfaces…');
addSurface(ground, 0, 'ground', '#b7b89f', true);
// Keep walking triangles local. The original kilometre-long, very thin fan
// triangles near a clipped river boundary are ill-conditioned for shape casts.
for (let x = Math.floor(data.bounds[0] / 50) * 50; x < data.bounds[2]; x += 50) for (let z = Math.floor(data.bounds[1] / 50) * 50; z < data.bounds[3]; z += 50) {
  const land = clipping.intersection(ground, [[[x, z], [x + 50, z], [x + 50, z + 50], [x, z + 50], [x, z]]]);
  surfaceTriangles(land, 0, (a, b, c) => collision.triangle(a, b, c));
}
addSurface(water, -0.85, 'water', '#78b4bc');
// A visual paving envelope joins the parallel mapped walks. OSM green areas,
// crossing roads and rails keep their own higher surface levels.
const miraPaving = clipping.difference(miraEnvelope(data), water, ...data.features.filter(f=>f.kind.startsWith('building')).map(f=>polygonsOf(f.geometry)));
addSurface(miraPaving, .006, 'boulevard', '#d6d1c0');
for (const feature of data.features) {
  if (feature.kind === 'park') addSurface(clipping.difference(polygonsOf(feature.geometry), water), 0.012, 'park', '#9fb98a');
  if (feature.kind === 'plaza') {
    const polygons = clipping.difference(polygonsOf(feature.geometry), water);
    surfaces.push({ id: feature.id, kind: 'plaza', geometry: asGeometry(polygons) });
    addSurface(polygons, 0.04, 'paving', '#dfd9c5');
  }
  if (!['road', 'path', 'rail'].includes(feature.kind)) continue;
  for (const line of linesOf(feature.geometry)) {
    if(feature.kind==='rail') {
      const gauge=Number(feature.tags.gauge)/1000||1.524;
      for(const side of [-1,1]) {
        const rail=clipping.intersection(bufferLine(offsetTrack(line,side*gauge/2),.07),aoi);
        addSurface(clipping.difference(rail,water),.065,'rail','#647273');
      }
      continue;
    }
    const width = Math.max(1.5, feature.width.meters);
    const buffered = clipping.intersection(bufferLine(line, width), aoi);
    const isBridge = Boolean(feature.elevation?.bridge);
    const polygons = isBridge ? buffered : clipping.difference(buffered, water);
    if (feature.kind !== 'rail') surfaces.push({ id: feature.id, kind: feature.kind, geometry: asGeometry(polygons), bridge: isBridge, access: feature.tags.access ?? null });
    const material = feature.kind === 'road' ? 'road' : feature.kind === 'rail' ? 'rail' : 'paving';
    const y = isBridge ? 0.12 : feature.kind === 'rail' ? 0.065 : feature.kind === 'path' ? 0.045 : 0.025;
    const color = feature.kind === 'road' ? '#8c9491' : feature.kind === 'rail' ? '#647273' : '#e2dcc8';
    addSurface(polygons, y, material, color, isBridge);
    if (isBridge) stats.bridgeSources++;
    // Both edges of a deck have low, visible parapets. Ends stay open.
    if (isBridge) for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.2) continue;
      const normal = [-(b[1] - a[1]) / length * width / 2, (b[0] - a[0]) / length * width / 2];
      for (const side of [-1, 1]) {
        const edge = [[a[0] + normal[0] * side, a[1] + normal[1] * side], [b[0] + normal[0] * side, b[1] + normal[1] * side]];
        extrude(bufferLine(edge, 0.15), 0.12, 0.85, 'bank', '#a3aba2');
      }
    }
  }
}
addSurface(plazaBorder(data),.051,'paving','#a39881');

console.log('Extruding OSM footprints with their courtyards…');
const parts = data.features.filter(f => f.kind === 'building-part');
for (const feature of data.features.filter(f => f.kind.startsWith('building'))) {
  if (replacedBuildings.has(feature.id)) continue;
  let footprint = polygonsOf(feature.geometry);
  if (feature.kind === 'building') {
    const overlapping = parts.filter(p => p.bounds[0] < feature.bounds[2] && p.bounds[2] > feature.bounds[0] && p.bounds[1] < feature.bounds[3] && p.bounds[3] > feature.bounds[1]);
    if (overlapping.length) { footprint = clipping.difference(footprint, ...overlapping.map(p => polygonsOf(p.geometry))); stats.parentFootprintsAdjusted++; }
  }
  if (!footprint.length || areaOf(asGeometry(footprint)) < 0.2) continue;
  // Photographed facade models replace these OSM renderings.
  // Keep the existing solid footprint as a single, unchanged collision proxy.
  if (['way/943235071', 'way/378201408', 'way/323444824', 'way/378185716', 'way/269617706'].includes(feature.id)) {
    wallTriangles(footprint, feature.height.minMeters, feature.height.meters, (a,b,c) => collision.triangle(a,b,c));
    surfaceTriangles(footprint, feature.height.meters, (a,b,c) => collision.triangle(a,b,c));
    stats.buildingSources++;
    continue;
  }
  const landmark = landmarkBySource.get(feature.id);
  if (landmark) {
    if (landmark.style === 'mosque') model.mosque(feature, footprint, landmark);
    else if (landmark.style === 'government') model.government(feature, footprint, landmark);
    else model.historic(feature, footprint, landmark);
    stats.landmarks++;
  } else if (feature.tags['addr:street'] === 'проспект Мира' && feature.height.meters <= 13 && model.historic(feature, footprint)) {
    stats.heritageFacades++;
  } else extrude(footprint, feature.height.minMeters, feature.height.meters, 'facade', colorFor(feature.id));
  stats.buildingSources++;
}
if (stats.landmarks !== art.landmarks.length) throw new Error('An approved landmark footprint is missing');

console.log('Protecting bank edges; opening bridge approaches…');
for (const polygon of water) for (const ring of polygon) for (let i = 1; i < ring.length; i++) {
  const a = ring[i - 1], b = ring[i], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const pieces = Math.max(1, Math.ceil(length / 24));
  for (let j = 0; j < pieces; j++) {
    const start = [a[0] + (b[0] - a[0]) * j / pieces, a[1] + (b[1] - a[1]) * j / pieces];
    const end = [a[0] + (b[0] - a[0]) * (j + 1) / pieces, a[1] + (b[1] - a[1]) * (j + 1) / pieces];
    const wall = clipping.difference(bufferLine([start, end], 0.22), bridgeClearances);
    if (wall.length) { extrude(wall, -0.85, 0.62, 'bank', '#aab4a8'); stats.bankSections++; }
  }
}

const trees = [];
const obstacles = data.features.filter(f => f.kind.startsWith('building') || f.kind === 'water');
const parks = data.features.filter(f => f.kind === 'park' && f.areaM2 > 220);
const seenTrees = new Set();
for (const park of parks) for (let x = Math.ceil(park.bounds[0] / 19) * 19; x < park.bounds[2]; x += 19) for (let z = Math.ceil(park.bounds[1] / 19) * 19; z < park.bounds[3]; z += 19) {
  const seed = Math.abs(Math.sin(x * 12.9898 + z * 78.233)) % 1;
  const point = [x + seed * 8 - 4, z + seed * 6 - 3], key = `${x}:${z}`;
  if (seenTrees.has(key) || !pointInSurface(point, park.geometry)) continue;
  if (obstacles.some(f => point[0] >= f.bounds[0] - 1 && point[0] <= f.bounds[2] + 1 && point[1] >= f.bounds[1] - 1 && point[1] <= f.bounds[3] + 1 && pointInSurface(point, f.geometry))) continue;
  if (surfaces.some(f => pointInSurface(point, f.geometry))) continue;
  // Keep an extra clear strip along path edges for a walking capsule.
  const nearPath = data.features.filter(f => ['path', 'road'].includes(f.kind) && point[0] >= f.bounds[0] - 7 && point[0] <= f.bounds[2] + 7 && point[1] >= f.bounds[1] - 7 && point[1] <= f.bounds[3] + 7).some(f => linesOf(f.geometry).some(line => line.slice(1).some((b, i) => {
    const a = line[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dz) < f.width.meters / 2 + 2;
  })));
  if (nearPath) continue;
  seenTrees.add(key); trees.push({ x: point[0], z: point[1], size: 0.8 + seed * 0.5 });
  const ring = Array.from({ length: 9 }, (_, i) => [point[0] + Math.cos(i * Math.PI / 4) * 0.23, point[1] + Math.sin(i * Math.PI / 4) * 0.23]); ring[8] = ring[0];
  extrude([[ring]], 0, 2.6, 'trunk', '#7f7963');
}

// The narrow mapped green strips on Mira need rows, rather than a 19m forest
// grid. Keep the central walk and tram corridor clear; coordinates remain art.
const avenueGreens=data.features.filter(f=>['way/122975609','way/122975610','way/122975611','way/122975612'].includes(f.id));
const treeCorridors=data.features.filter(f=>['path','road','rail'].includes(f.kind));
let avenueTrees=0;
for(const green of avenueGreens)for(let z=Math.ceil(green.bounds[1]/16)*16;z<green.bounds[3]-4;z+=16) {
  const xs=[];
  for(const polygon of polygonsOf(green.geometry)) {
    const ring=polygon[0];
    for(let i=1;i<ring.length;i++) {
      const a=ring[i-1],b=ring[i]; if(z>=Math.min(a[1],b[1])&&z<Math.max(a[1],b[1]))xs.push(a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]));
    }
  }
  if(xs.length<2)continue;
  for(const x of [Math.min(...xs)+2.4,Math.max(...xs)-2.4]) {
    const point=[x,z]; if(!pointInSurface(point,green.geometry)||trees.some(t=>Math.hypot(t.x-x,t.z-z)<6.8))continue;
    if(obstacles.some(f=>point[0]>=f.bounds[0]-1&&point[0]<=f.bounds[2]+1&&point[1]>=f.bounds[1]-1&&point[1]<=f.bounds[3]+1&&pointInSurface(point,f.geometry)))continue;
    if(treeCorridors.some(f=>{
      const margin=f.kind==='rail'?1.5:f.width.meters/2+.9;
      return x>=f.bounds[0]-margin&&x<=f.bounds[2]+margin&&z>=f.bounds[1]-margin&&z<=f.bounds[3]+margin&&linesOf(f.geometry).some(line=>distanceToLine(point,line)<margin);
    }))continue;
    trees.push({x,z,size:.88+Math.abs(Math.sin(z*1.71))*.14,zone:'mira',source:green.id});avenueTrees++;
    const ring=Array.from({length:9},(_,i)=>[x+Math.cos(i*Math.PI/4)*.23,z+Math.sin(i*Math.PI/4)*.23]);ring[8]=ring[0];
    extrude([[ring]],0,2.6,'trunk','#7f7963');
  }
}

console.log('Dressing public corridors with shared street furniture…');
const urban = placeUrban(data, trees, streetSettings, bridgeClearances);
const kit = createUrbanKit();
urban.prototypeTriangles = Object.values(kit).flat().reduce((sum,p)=>sum+p.geometry.getAttribute('position').count/3,0);
for(const part of Object.values(kit).flat())part.geometry.dispose();
if(urban.prototypeTriangles>streetSettings.technicalFrame.maxPrototypeTriangles)throw new Error('Urban prototype triangle budget exceeded');
for(const prop of urban.street) {
  const proxy=URBAN_COLLIDERS[prop.kind]; if(!proxy)continue;
  const height=proxy.type==='box'?proxy.size[1]:proxy.height;
  const shape=proxy.type==='box'?new THREE.BoxGeometry(...proxy.size):new THREE.CylinderGeometry(proxy.radius,proxy.radius,height,8);
  shape.rotateY(prop.yaw); shape.translate(prop.x,height/2+.015,prop.z);
  const g=shape.index?shape.toNonIndexed():shape,p=g.getAttribute('position');
  for(let i=0;i<p.count;i+=3)collision.triangle(...[0,1,2].map(k=>[p.getX(i+k),p.getY(i+k),p.getZ(i+k)]));
  if(g!==shape)g.dispose();shape.dispose();
}

const exporter = new GLTFExporter(), chunks = [];
for (const bucket of [...buckets.values()].sort((a, b) => a.id.localeCompare(b.id))) {
  const group = new THREE.Group(); group.name = `sector-${bucket.id}`;
  const origin = [bucket.tx * TILE + TILE / 2, bucket.tz * TILE + TILE / 2];
  group.position.set(origin[0], 0, origin[1]);
  const bounds = [Infinity, Infinity, -Infinity, -Infinity]; let triangles = 0;
  for (const [key, buffer] of bucket.groups) {
    if (!buffer.positions.length) continue;
    const positions = new Float32Array(buffer.positions);
    for (let i = 0; i < positions.length; i += 3) {
      bounds[0] = Math.min(bounds[0], positions[i]); bounds[1] = Math.min(bounds[1], positions[i + 2]);
      bounds[2] = Math.max(bounds[2], positions[i]); bounds[3] = Math.max(bounds[3], positions[i + 2]);
      positions[i] -= origin[0]; positions[i + 2] -= origin[1];
    }
    let geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(buffer.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffer.uvs, 2));
    geometry.setAttribute('color', new THREE.Uint8BufferAttribute(buffer.colors.map(v => Math.round(Math.max(0,Math.min(1,v))*255)), 3, true));
    // Share vertices only when position, normal, UV and tint all match: hard
    // architectural edges survive while repeated quad vertices leave the file.
    const unindexed = geometry; geometry = mergeVertices(geometry, 1e-5); unindexed.dispose();
    const material = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: key === 'water' ? 0.42 : 0.95, metalness: 0 }); material.name = key;
    const mesh = new THREE.Mesh(geometry, material); mesh.name = `${bucket.id}-${key}`; group.add(mesh); triangles += buffer.triangleCount;
  }
  const binary = await exporter.parseAsync(group, { binary: true, copyright: '© OpenStreetMap contributors; data ODbL-1.0; procedural geometry' });
  const filename = `sector-${bucket.tx}_${bucket.tz}.glb`;
  await writeFile(output + filename, Buffer.from(binary));
  chunks.push({ id: bucket.id, file: filename, bounds, triangles, bytes: binary.byteLength, sha256: createHash('sha256').update(Buffer.from(binary)).digest('hex') }); stats.renderTriangles += triangles;
}

const header = new Uint32Array([0x564c4433, 1, collision.positions.length, collision.positions.length / 3]);
const positions = new Float32Array(collision.positions), indices = Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
const physics = Buffer.concat([Buffer.from(header.buffer), Buffer.from(positions.buffer), Buffer.from(indices.buffer)]);
await writeFile(output + 'collision.bin', physics);
await writeFile(output + 'walk-surfaces.json', JSON.stringify(surfaces));
const manifest = {
  authoredReplacementIds,
  schemaVersion: 1, sourceSha256: data.source.sha256, districtFileSha256: createHash('sha256').update(sourceBytes).digest('hex'),
  tileSizeMeters: TILE, bounds: data.bounds, chunks, collision: { file: 'collision.bin', bytes: physics.byteLength, triangles: collision.triangleCount, sha256: createHash('sha256').update(physics).digest('hex') },
  decorations: { trees, provenance: 'procedural placement in mapped green areas; these are not surveyed OSM tree points' },
  urban: { ...urban, settings:streetSettings },
  landmarks: art.landmarks.map(l => ({ ...l, position: l.viewTarget })),
  artDirection: art.artDirection, assetLicense: art.license,
  stats, assumptions: ['flat ground at y=0', 'water surface at y=-0.85', 'bridge decks at y=0.12', 'protective bank parapets are prototype geometry', 'four landmark heights and relief are photo-based artistic estimates; other heights retain stage-02 provenance', 'Mira heritage facade families are illustrative, not individual measured restorations', 'facade relief uses the solid building proxy; interiors are not accessible', streetSettings.provenance],
};
await writeFile(output + 'manifest.json', JSON.stringify(manifest));
console.log(JSON.stringify({ chunks: chunks.length, modelBytes: chunks.reduce((sum, c) => sum + c.bytes, 0), collisionBytes: physics.byteLength, ...stats, streetObjects:urban.street.length, furniture:urban.counts, prototypeTriangles:urban.prototypeTriangles,avenueTrees,decorativeTrees:trees.length }, null, 2));
