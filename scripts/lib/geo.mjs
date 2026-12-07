import polygonClipping from 'polygon-clipping';
import proj4 from 'proj4';

export function createProjection(origin) {
  const definition = `+proj=tmerc +lat_0=${origin.lat} +lon_0=${origin.lon} +k=1 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs`;
  const transform = proj4('EPSG:4326', definition);
  return {
    definition,
    forward: ([lon, lat]) => { const [east, north] = transform.forward([lon, lat]); return [east, -north]; },
    inverse: ([x, z]) => transform.inverse([x, -z]),
  };
}

export function visitPositions(coordinates, callback) {
  if (typeof coordinates[0] === 'number') callback(coordinates);
  else coordinates.forEach(child => visitPositions(child, callback));
}

export function mapPositions(coordinates, callback) {
  return typeof coordinates[0] === 'number' ? callback(coordinates) : coordinates.map(child => mapPositions(child, callback));
}

export function boundsOf(geometry) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  visitPositions(geometry.coordinates, ([x, y]) => {
    bounds[0] = Math.min(bounds[0], x); bounds[1] = Math.min(bounds[1], y);
    bounds[2] = Math.max(bounds[2], x); bounds[3] = Math.max(bounds[3], y);
  });
  return bounds;
}

export const insideBounds = ([x, y], [west, south, east, north]) => x >= west && x <= east && y >= south && y <= north;
const equal = (a, b) => Math.abs(a[0] - b[0]) < 1e-10 && Math.abs(a[1] - b[1]) < 1e-10;

export function clipSegment(a, b, bounds) {
  const [west, south, east, north] = bounds;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const p = [-dx, dx, -dy, dy], q = [a[0] - west, east - a[0], a[1] - south, north - a[1]];
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-15) { if (q[i] < 0) return null; }
    else {
      const r = q[i] / p[i];
      if (p[i] < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
      if (t0 > t1) return null;
    }
  }
  const result = [[a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy]];
  return equal(result[0], result[1]) ? null : result;
}

export function clipLine(line, bounds) {
  const parts = [];
  let current = [];
  const flush = () => { if (current.length > 1) parts.push(current); current = []; };
  for (let i = 1; i < line.length; i++) {
    const segment = clipSegment(line[i - 1], line[i], bounds);
    if (!segment) { flush(); continue; }
    if (current.length && equal(current.at(-1), segment[0])) current.push(segment[1]);
    else { flush(); current = segment; }
    if (!equal(segment[1], line[i])) flush();
  }
  flush();
  return parts;
}

export function clipGeometry(geometry, bounds) {
  const type = geometry.type;
  if (type === 'Point') return insideBounds(geometry.coordinates, bounds) ? geometry : null;
  if (type === 'LineString' || type === 'MultiLineString') {
    const lines = type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
    const clipped = lines.flatMap(line => clipLine(line, bounds));
    if (!clipped.length) return null;
    return clipped.length === 1 ? { type: 'LineString', coordinates: clipped[0] } : { type: 'MultiLineString', coordinates: clipped };
  }
  if (type === 'Polygon' || type === 'MultiPolygon') {
    const [w, s, e, n] = bounds;
    const result = polygonClipping.intersection(geometry.coordinates, [[[w, s], [e, s], [e, n], [w, n], [w, s]]]);
    if (!result.length) return null;
    return result.length === 1 ? { type: 'Polygon', coordinates: result[0] } : { type: 'MultiPolygon', coordinates: result };
  }
  return null;
}

export function signedRingArea(ring) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return sum / 2;
}

export function areaOf(geometry) {
  if (!['Polygon', 'MultiPolygon'].includes(geometry.type)) return 0;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.reduce((total, polygon) => total + Math.abs(signedRingArea(polygon[0])) - polygon.slice(1).reduce((sum, ring) => sum + Math.abs(signedRingArea(ring)), 0), 0);
}

export function lengthOf(geometry) {
  if (!['LineString', 'MultiLineString'].includes(geometry.type)) return 0;
  const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
  return lines.reduce((total, line) => total + line.slice(1).reduce((sum, point, i) => sum + Math.hypot(point[0] - line[i][0], point[1] - line[i][1]), 0), 0);
}

export function pointInRing(point, ring) {
  let inside = false;
  const [x, y] = point;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    const cross = (x - xi) * (yj - yi) - (y - yi) * (xj - xi);
    if (Math.abs(cross) < 1e-7 && x >= Math.min(xi, xj) - 1e-8 && x <= Math.max(xi, xj) + 1e-8 && y >= Math.min(yi, yj) - 1e-8 && y <= Math.max(yi, yj) + 1e-8) return true;
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInSurface(point, geometry) {
  if (!['Polygon', 'MultiPolygon'].includes(geometry.type)) return false;
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return polygons.some(polygon => pointInRing(point, polygon[0]) && !polygon.slice(1).some(hole => pointInRing(point, hole)));
}

export function representativePoint(geometry) {
  if (geometry.type === 'Point') return geometry.coordinates;
  if (geometry.type === 'LineString') return geometry.coordinates[Math.floor(geometry.coordinates.length / 2)];
  if (geometry.type === 'MultiLineString') return representativePoint({ type: 'LineString', coordinates: geometry.coordinates[0] });
  const [w, s, e, n] = boundsOf(geometry);
  const center = [(w + e) / 2, (s + n) / 2];
  if (pointInSurface(center, geometry)) return center;
  for (let row = 1; row < 20; row++) for (let col = 1; col < 20; col++) {
    const candidate = [w + col * (e - w) / 20, s + row * (n - s) / 20];
    if (pointInSurface(candidate, geometry)) return candidate;
  }
  return geometry.type === 'Polygon' ? geometry.coordinates[0][0] : geometry.coordinates[0][0][0];
}

export function meters(value) {
  if (value === undefined || value === null) return null;
  const match = String(value).trim().replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*(m|meters?|metres?|ft|')?$/i);
  if (!match) return null;
  const amount = Number(match[1]) * (/^(ft|')$/i.test(match[2] ?? '') ? 0.3048 : 1);
  return Number.isFinite(amount) && amount > 0 && amount <= 400 ? amount : null;
}

export function buildingHeight(tags) {
  const explicit = meters(tags.height);
  const levels = Number(tags['building:levels']);
  const validLevels = Number.isFinite(levels) && levels > 0 && levels <= 100;
  const roof = meters(tags['roof:height']) ?? 0;
  let method = explicit ? 'height-tag' : validLevels ? 'levels-derived' : 'type-estimate';
  let height = explicit ?? (validLevels ? levels * 3.2 + roof : defaultHeight(tags.building ?? tags['building:part']));
  const minHeight = meters(tags.min_height) ?? Math.max(0, Number(tags['building:min_level']) || 0) * 3.2;
  const issues = [];
  if (tags.height && !explicit) issues.push('unparsed-height-tag');
  if (height <= minHeight + 0.2) { height = minHeight + 3.2; method = 'type-estimate'; issues.push('height-not-above-min-height'); }
  return { meters: round(height), minMeters: round(minHeight), method, assumed: method !== 'height-tag', levels: validLevels ? levels : null, assumedFloorMeters: method === 'levels-derived' ? 3.2 : null, issues };
}

function defaultHeight(type) {
  if (['garage', 'garages', 'shed', 'kiosk', 'roof'].includes(type)) return 3.2;
  if (['house', 'detached', 'semidetached_house'].includes(type)) return 6.4;
  if (['church', 'cathedral', 'mosque'].includes(type)) return 16;
  if (type === 'apartments') return 16;
  return 9.6;
}

export function roadWidth(tags) {
  const explicit = meters(tags.width);
  if (explicit && explicit <= 100) return { meters: explicit, method: 'width-tag', assumed: false };
  const lanes = Number(tags.lanes);
  const road = !['footway', 'path', 'steps', 'pedestrian', 'cycleway'].includes(tags.highway);
  if (road && Number.isFinite(lanes) && lanes > 0 && lanes < 12) return { meters: lanes * 3.1, method: 'lanes-derived', assumed: true };
  const presets = { motorway: 14, trunk: 12, primary: 10, secondary: 8, tertiary: 7, residential: 6, unclassified: 5, service: 3.5, living_street: 5, pedestrian: 10, footway: 2, cycleway: 2.5, path: 1.8, steps: 2 };
  return { meters: presets[tags.highway] ?? 4, method: 'class-estimate', assumed: true };
}

export const round = value => Math.round(value * 1000) / 1000;
