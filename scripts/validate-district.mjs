import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { ShapeUtils, Vector2 } from 'three';
import { areaOf, pointInRing, pointInSurface, visitPositions } from './lib/geo.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = async path => JSON.parse(await readFile(root + path, 'utf8'));
const [config, data, report, geographic, tiles, manifest] = await Promise.all(['config/district.json', 'public/data/district.json', 'public/data/district-report.json', 'public/data/district.geojson', 'public/data/district-tiles.json', 'data/osm/manifest.json'].map(read));
const raw = await readFile(root + 'data/osm/snapshot.json');
assert.equal(createHash('sha256').update(raw).digest('hex'), manifest.sha256, 'raw snapshot checksum');
assert.equal(data.source.sha256, manifest.sha256, 'data checksum reference');
assert.equal(report.snapshotSha256, manifest.sha256, 'report checksum reference');
assert.equal(data.coordinates.units, 'metres');
assert.deepEqual(data.coordinates.axes, { x: 'east', z: 'south', y: 'up' });
const ids = new Set(), problems = [];
let polygons = 0, holes = 0, triangles = 0, points = 0;

for (const feature of data.features) {
  assert.ok(!ids.has(feature.id), `duplicate feature ${feature.id}`); ids.add(feature.id);
  assert.match(feature.id, /^(node|way|relation)\/\d+$/);
  assert.ok(feature.geometry && feature.source.version !== null, `source metadata for ${feature.id}`);
  visitPositions(feature.geometry.coordinates, ([x, z]) => {
    points++;
    assert.ok(Number.isFinite(x) && Number.isFinite(z), `finite coordinate in ${feature.id}`);
    assert.ok(x >= data.bounds[0] - 0.002 && x <= data.bounds[2] + 0.002 && z >= data.bounds[1] - 0.002 && z <= data.bounds[3] + 0.002, `clipped coordinate in ${feature.id}`);
  });
  if (feature.height) assert.ok(feature.height.meters > feature.height.minMeters && ['height-tag', 'levels-derived', 'type-estimate'].includes(feature.height.method));
  if (feature.geometry.type !== 'Polygon' && feature.geometry.type !== 'MultiPolygon') continue;
  const surfaces = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  for (const polygon of surfaces) {
    polygons++; holes += polygon.length - 1;
    for (const ring of polygon) {
      assert.ok(ring.length >= 4, `ring has enough vertices in ${feature.id}`);
      assert.deepEqual(ring[0], ring.at(-1), `closed ring in ${feature.id}`);
      assert.ok(new Set(ring.map(p => p.join(','))).size >= 3, `distinct ring vertices in ${feature.id}`);
    }
    for (const hole of polygon.slice(1)) assert.ok(pointInRing(hole[0], polygon[0]), `hole inside exterior in ${feature.id}`);
    const contour = polygon[0].map(([x, z]) => new Vector2(x, z));
    const voids = polygon.slice(1).map(ring => ring.map(([x, z]) => new Vector2(x, z)));
    const faces = ShapeUtils.triangulateShape(contour, voids);
    const vertices = [...contour, ...voids.flat()];
    const actual = faces.reduce((sum, [i, j, k]) => {
      const a = vertices[i], b = vertices[j], c = vertices[k];
      return sum + Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2;
    }, 0);
    const expected = areaOf({ type: 'Polygon', coordinates: polygon });
    triangles += faces.length;
    if (Math.abs(actual - expected) > Math.max(0.05, expected * 0.00001)) problems.push({ id: feature.id, expectedAreaM2: expected, triangulatedAreaM2: actual });
  }
}
assert.equal(problems.length, 0, JSON.stringify(problems));
assert.equal(data.features.length, report.featureCount);
assert.equal(geographic.features.length, data.features.length);
for (const feature of geographic.features) visitPositions(feature.geometry.coordinates, ([lon, lat]) => assert.ok(lon >= config.bbox[0] - 1e-10 && lon <= config.bbox[2] + 1e-10 && lat >= config.bbox[1] - 1e-10 && lat <= config.bbox[3] + 1e-10, `WGS84 clip ${feature.id}`));
assert.ok(data.anchors.every(a => a.found && a.position && ids.has(a.osmId)), 'all required anchors');
assert.equal(report.buildings.explicitHeight + report.buildings.derivedFromLevels + report.buildings.typeEstimate, report.buildings.count);
assert.ok(report.counts.water > 0 && report.counts.path > 0 && report.counts.road > 0);
assert.ok(data.spawnCandidate && ids.has(data.spawnCandidate.sourcePath), 'spawn candidate on a sourced path');
assert.ok(!data.features.some(f => ['building', 'building-part', 'water'].includes(f.kind) && pointInSurface(data.spawnCandidate.position, f.geometry)), 'spawn candidate outside buildings and water');
const indexed = new Set();
for (const tile of tiles.tiles) for (const id of tile.featureIds) { assert.ok(ids.has(id), `tile reference ${id}`); indexed.add(id); }
assert.equal(indexed.size, ids.size, 'every feature is indexed');
assert.equal(report.unresolvedSurfaceRelations.length, 0);
assert.equal(report.readyForNextStage, true);
const result = { passed: true, snapshotSha256: manifest.sha256, features: ids.size, points, polygons, interiorRings: holes, triangulationTriangles: triangles, triangulationAreaMismatches: problems, anchors: data.anchors.length, tiles: tiles.tiles.length, coordinates: 'local metres; geographic GeoJSON checked separately', spawnCandidate: '2D only; 3D clearance not yet tested' };
await mkdir(root + 'artifacts/qa', { recursive: true });
await writeFile(root + 'artifacts/qa/stage2-data-validation.json', JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
