import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import osmtogeojson from 'osmtogeojson';
import { createProjection, clipGeometry, boundsOf, mapPositions, areaOf, lengthOf, representativePoint, pointInSurface, buildingHeight, roadWidth, round } from './lib/geo.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const readJson = async path => JSON.parse(await readFile(root + path, 'utf8'));
const config = await readJson('config/district.json');
const manifest = await readJson('data/osm/manifest.json');
const rawBytes = await readFile(root + 'data/osm/snapshot.json');
const digest = createHash('sha256').update(rawBytes).digest('hex');
if (digest !== manifest.sha256) throw new Error('OSM snapshot checksum mismatch');
if (JSON.stringify(config.bbox) !== JSON.stringify(manifest.bbox)) throw new Error('Config bounds do not match cached OSM bounds');
const raw = JSON.parse(rawBytes);
const index = new Map(raw.elements.map(element => [`${element.type}/${element.id}`, element]));
const projection = createProjection(config.origin);
const geographic = osmtogeojson(raw, { flatProperties: false });
const features = [], exports = [], excluded = [];
const allowedTags = new Set(['name', 'name:ru', 'name:os', 'building', 'building:part', 'height', 'building:levels', 'min_height', 'building:min_level', 'roof:height', 'roof:shape', 'building:colour', 'building:material', 'highway', 'area', 'surface', 'width', 'lanes', 'oneway', 'maxspeed', 'foot', 'bicycle', 'motor_vehicle', 'access', 'service', 'bridge', 'tunnel', 'layer', 'railway', 'natural', 'waterway', 'water', 'leisure', 'landuse', 'amenity', 'religion', 'historic', 'addr:street', 'addr:housenumber']);

function classify(tags, geometry, type) {
  const polygon = ['Polygon', 'MultiPolygon'].includes(geometry.type);
  const line = ['LineString', 'MultiLineString'].includes(geometry.type);
  if (type === 'relation' && tags.type !== 'multipolygon') return null;
  if (polygon && tags.building && tags.building !== 'no') return 'building';
  if (polygon && tags['building:part'] && tags['building:part'] !== 'no') return 'building-part';
  if (polygon && (tags.natural === 'water' || tags.waterway === 'riverbank')) return 'water';
  if (polygon && (['park', 'garden'].includes(tags.leisure) || ['grass', 'forest', 'recreation_ground'].includes(tags.landuse) || tags.natural === 'wood')) return 'park';
  if (polygon && (tags.highway || tags.place === 'square')) return 'plaza';
  if (line && tags.railway === 'tram') return 'rail';
  if (line && tags.highway) return ['footway', 'path', 'pedestrian', 'steps', 'cycleway'].includes(tags.highway) ? 'path' : 'road';
  if (line && ['river', 'stream', 'canal', 'drain'].includes(tags.waterway)) return 'waterway';
  if (geometry.type === 'Point' && tags.natural === 'tree') return 'tree';
  return null;
}

for (const source of geographic.features.sort((a, b) => String(a.id).localeCompare(String(b.id), 'en'))) {
  if (!source.geometry) continue;
  const original = index.get(String(source.id));
  if (!original) continue;
  const tags = source.properties.tags ?? original.tags ?? {};
  const sourceGeometry = tags.place === 'square' && source.geometry.type === 'LineString' && source.geometry.coordinates.length > 3
    && JSON.stringify(source.geometry.coordinates[0]) === JSON.stringify(source.geometry.coordinates.at(-1))
    ? { type: 'Polygon', coordinates: [source.geometry.coordinates] } : source.geometry;
  const kind = classify(tags, sourceGeometry, original.type);
  if (!kind) continue;
  if (source.properties.tainted) { excluded.push({ id: source.id, kind, reason: 'incomplete-osm-geometry' }); continue; }
  let clipped;
  try { clipped = clipGeometry(sourceGeometry, config.bbox); }
  catch (error) { excluded.push({ id: source.id, kind, reason: 'clipping-failed', message: String(error) }); continue; }
  if (!clipped) continue;
  const geometry = { type: clipped.type, coordinates: mapPositions(clipped.coordinates, point => projection.forward(point).map(round)) };
  const area = areaOf(geometry), length = lengthOf(geometry);
  if (['Polygon', 'MultiPolygon'].includes(geometry.type) && area < 0.5) { excluded.push({ id: source.id, kind, reason: 'surface-below-half-square-meter' }); continue; }
  if (['LineString', 'MultiLineString'].includes(geometry.type) && length < 0.1) continue;
  const selectedTags = Object.fromEntries(Object.entries(tags).filter(([key]) => allowedTags.has(key)).sort(([a], [b]) => a.localeCompare(b, 'en')));
  const feature = {
    id: source.id, kind, name: tags['name:ru'] ?? tags.name ?? null,
    geometry, bounds: boundsOf(geometry),
    source: { osmId: source.id, version: original.version ?? null, url: `https://www.openstreetmap.org/${source.id}` },
    tags: selectedTags,
    ...(kind.startsWith('building') ? { height: buildingHeight(tags) } : {}),
    ...(['road', 'path'].includes(kind) ? { width: roadWidth(tags), elevation: { layer: Number(tags.layer) || 0, bridge: Boolean(tags.bridge && tags.bridge !== 'no'), tunnel: Boolean(tags.tunnel && tags.tunnel !== 'no'), meters: null } } : {}),
    ...(area ? { areaM2: round(area) } : {}),
    ...(length ? { lengthM: round(length) } : {}),
  };
  features.push(feature);
  exports.push({ type: 'Feature', id: feature.id, geometry: clipped, properties: { kind, ...selectedTags, ...(feature.height ? { render_height_m: feature.height.meters, height_method: feature.height.method } : {}) } });
}

const [w, s, e, n] = config.bbox;
// A geographic bbox edge is slightly curved in the local projection. Sample the
// edges rather than treating four projected corners as an exact metre envelope.
const corners = [[w, s], [e, s], [e, n], [w, n]], boundary = [];
for (let edge = 0; edge < 4; edge++) {
  const a = corners[edge], b = corners[(edge + 1) % 4];
  for (let step = 0; step < 64; step++) boundary.push(projection.forward([a[0] + (b[0] - a[0]) * step / 64, a[1] + (b[1] - a[1]) * step / 64]).map(round));
}
boundary.push(boundary[0]);
const aoi = { type: 'Polygon', coordinates: [boundary] };
const bounds = boundsOf(aoi);
const anchors = config.anchors.map(anchor => {
  const feature = features.find(candidate => candidate.id === anchor.osmId);
  return { ...anchor, found: Boolean(feature), position: feature ? representativePoint(feature.geometry).map(round) : null };
});

const blocked = features.filter(feature => ['building', 'building-part', 'water'].includes(feature.kind));
const square = anchors.find(anchor => anchor.id === 'freedom-square');
let spawnCandidate = null, bestDistance = Infinity;
for (const feature of features.filter(f => f.kind === 'path' && !['private', 'no'].includes(f.tags.access) && f.tags.foot !== 'no')) {
  const lines = feature.geometry.type === 'LineString' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    for (let step = 0; step <= steps; step++) {
      const point = [a[0] + (b[0] - a[0]) * step / steps, a[1] + (b[1] - a[1]) * step / steps];
      const distance = Math.hypot(point[0] - (square?.position?.[0] ?? 0), point[1] - (square?.position?.[1] ?? 0));
      if (distance > 100 || distance >= bestDistance) continue;
      if (blocked.some(obstacle => point[0] >= obstacle.bounds[0] && point[0] <= obstacle.bounds[2] && point[1] >= obstacle.bounds[1] && point[1] <= obstacle.bounds[3] && pointInSurface(point, obstacle.geometry))) continue;
      bestDistance = distance;
      spawnCandidate = { position: point.map(round), sourcePath: feature.id, distanceToSquareM: round(distance), status: 'candidate-needs-3d-collision-check', groundHeightMeters: null };
    }
  }
}

const tiles = new Map();
for (const feature of features) {
  const [minX, minZ, maxX, maxZ] = feature.bounds;
  for (let x = Math.floor(minX / config.tileSizeMeters); x <= Math.floor(maxX / config.tileSizeMeters); x++) {
    for (let z = Math.floor(minZ / config.tileSizeMeters); z <= Math.floor(maxZ / config.tileSizeMeters); z++) {
      const key = `${x}:${z}`;
      if (!tiles.has(key)) tiles.set(key, { id: key, bounds: [x * config.tileSizeMeters, z * config.tileSizeMeters, (x + 1) * config.tileSizeMeters, (z + 1) * config.tileSizeMeters], featureIds: [] });
      tiles.get(key).featureIds.push(feature.id);
    }
  }
}

const buildings = features.filter(f => f.kind === 'building');
const counts = Object.fromEntries([...new Set(features.map(f => f.kind))].sort().map(kind => [kind, features.filter(f => f.kind === kind).length]));
const warnings = [
  'Building heights derived from levels assume 3.2 m per level; other missing heights use type presets.',
  'Road widths without width tags are inferred from lanes or road class.',
  'No terrain or bank/bridge elevation model is included; layer is topological, not height in metres.',
  'OSM bbox API can omit crossing ways without a node inside the window; coverage is not a survey of completeness.',
  'The proposed spawn point is a 2D candidate; 3D clearance and route continuity require stage 03.',
];
const report = {
  schemaVersion: 1, snapshotRetrievedAt: manifest.retrievedAt, snapshotSha256: digest,
  bboxWgs84: config.bbox, sizeM: { width: round(bounds[2] - bounds[0]), depth: round(bounds[3] - bounds[1]) }, areaKm2: round(areaOf(aoi) / 1e6),
  rawCounts: manifest.counts, featureCount: features.length, counts,
  buildings: { count: buildings.length, explicitHeight: buildings.filter(f => f.height.method === 'height-tag').length, derivedFromLevels: buildings.filter(f => f.height.method === 'levels-derived').length, typeEstimate: buildings.filter(f => f.height.method === 'type-estimate').length, issues: buildings.flatMap(f => f.height.issues.map(issue => ({ id: f.id, issue }))) },
  linearKm: Object.fromEntries(['road', 'path', 'waterway', 'rail'].map(kind => [kind, round(features.filter(f => f.kind === kind).reduce((sum, f) => sum + f.lengthM, 0) / 1000)])),
  roadsWithExplicitWidth: features.filter(f => f.width?.method === 'width-tag').length,
  waterSurfaceM2: round(features.filter(f => f.kind === 'water').reduce((sum, f) => sum + f.areaM2, 0)),
  anchorChecks: anchors, spawnCandidate, tileCount: tiles.size, excluded, unresolvedSurfaceRelations: manifest.unresolvedSurfaceRelations,
  readyForNextStage: anchors.every(anchor => anchor.found) && buildings.length > 100 && Boolean(counts.path) && Boolean(counts.water) && Boolean(spawnCandidate) && manifest.unresolvedSurfaceRelations.length === 0 && !excluded.some(f => f.reason === 'incomplete-osm-geometry' || f.reason === 'clipping-failed'),
  warnings,
};
const data = {
  schemaVersion: 1, id: config.id, name: config.name,
  coordinates: { units: 'metres', axes: { x: 'east', z: 'south', y: 'up' }, originWgs84: config.origin, projection: projection.definition, precisionMeters: 0.001 },
  source: { snapshotRetrievedAt: manifest.retrievedAt, sha256: digest, attribution: '© OpenStreetMap contributors', attributionUrl: 'https://www.openstreetmap.org/copyright', license: 'ODbL-1.0', licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/' },
  bounds, aoi, anchors, spawnCandidate, features,
};
const output = root + 'public/data/';
await mkdir(output, { recursive: true });
for (const [filename, value] of [
  ['district.json', data],
  ['district.geojson', { type: 'FeatureCollection', name: config.name, attribution: data.source.attribution, license: data.source.licenseUrl, bbox: config.bbox, features: exports }],
  ['district-report.json', report],
  ['district-tiles.json', { schemaVersion: 1, tileSizeMeters: config.tileSizeMeters, note: 'Conservative feature-bounds index; geometry is not cut into tiles yet.', tiles: [...tiles.values()].sort((a, b) => a.id.localeCompare(b.id, 'en')) }],
]) await writeFile(output + filename, JSON.stringify(value) + '\n');
console.log(JSON.stringify({ featureCount: report.featureCount, counts, buildings: report.buildings, anchors: anchors.map(a => ({ label: a.label, found: a.found })), excluded, readyForNextStage: report.readyForNextStage }, null, 2));
if (!report.readyForNextStage) process.exitCode = 1;
