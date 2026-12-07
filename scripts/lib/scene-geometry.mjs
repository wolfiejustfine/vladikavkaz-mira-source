import { Color, ShapeUtils, Vector2 } from 'three';
import clipping from 'polygon-clipping';
import { signedRingArea } from './geo.mjs';

export const polygonsOf = geometry => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
export const linesOf = geometry => geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : [];
export const asGeometry = coordinates => ({ type: 'MultiPolygon', coordinates });

/** Segment rectangles and bevel discs give stable corridors even at tight joins. */
export function bufferLine(line, width) {
  const radius = width / 2, pieces = [];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length < 0.001) continue;
    const nx = -dz / length * radius, nz = dx / length * radius;
    pieces.push([[[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz], [a[0] + nx, a[1] + nz]]]);
  }
  for (const [x, z] of line) {
    const ring = Array.from({ length: 9 }, (_, i) => [x + Math.cos(i * Math.PI / 4) * radius, z + Math.sin(i * Math.PI / 4) * radius]);
    ring[8] = ring[0]; pieces.push([ring]);
  }
  return pieces.length ? clipping.union(...pieces) : [];
}

export class GeometryBuffer {
  positions = []; normals = []; uvs = []; colors = [];
  triangle(a, b, c, color = '#ffffff', uv = null) {
    const ab = b.map((v, i) => v - a[i]), ac = c.map((v, i) => v - a[i]);
    const normal = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const length = Math.hypot(...normal);
    if (length < 1e-8) return;
    const tint = color instanceof Color ? color : new Color(color);
    [a, b, c].forEach((point, i) => {
      this.positions.push(...point); this.normals.push(...normal.map(n => n / length));
      this.uvs.push(...(uv?.[i] ?? [point[0] / 8, point[2] / 8])); this.colors.push(tint.r, tint.g, tint.b);
    });
  }
  get triangleCount() { return this.positions.length / 9; }
}

export function surfaceTriangles(polygons, y, callback) {
  for (const polygon of polygons) {
    const contour = polygon[0].map(([x, z]) => new Vector2(x, z));
    const holes = polygon.slice(1).map(ring => ring.map(([x, z]) => new Vector2(x, z)));
    const faces = ShapeUtils.triangulateShape(contour, holes);
    const points = [...contour, ...holes.flat()];
    for (const face of faces) {
      const vertices = face.map(index => [points[index].x, y, points[index].y]);
      const [a, b, c] = vertices;
      if ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) < 0) vertices.reverse();
      callback(...vertices);
    }
  }
}

export function wallTriangles(polygons, minHeight, height, callback) {
  for (const polygon of polygons) polygon.forEach((source, ringIndex) => {
    let ring = source.slice();
    if ((signedRingArea(ring) > 0) !== (ringIndex === 0)) ring.reverse();
    let distance = 0;
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1], b = ring[i], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const aa = [a[0], minHeight, a[1]], ab = [a[0], height, a[1]], bb = [b[0], height, b[1]], ba = [b[0], minHeight, b[1]];
      const ua = distance / 6.4, ub = (distance + length) / 6.4, va = minHeight / 3.2, vb = height / 3.2;
      callback(aa, ab, bb, [[ua, va], [ua, vb], [ub, vb]]);
      callback(aa, bb, ba, [[ua, va], [ub, vb], [ub, va]]);
      distance += length;
    }
  });
}

export function colorFor(id) {
  const palette = ['#d3b798', '#d8c5a4', '#d9cbb5', '#bac8bd', '#c9b9aa', '#cba496', '#c9c9bd'];
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return palette[(hash >>> 0) % palette.length];
}
