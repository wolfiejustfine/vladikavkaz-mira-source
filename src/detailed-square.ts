import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DistrictData, DistrictFeature, Point2 } from './geo/types';
import type { SceneManifest, WalkPoi } from './geo/scene-types';

export const LENIN_VIEW: WalkPoi = {
  id: 'lenin-detail', label: 'Площадь Ленина · детали',
  position: { x: -78.2, y: .9, z: -618 }, yaw: .96, pitch: .035, sourcePath: 'way/118943552',
};
export const inDetailedSquare = (x: number, z: number) => x > -146 && x < -70 && z > -710 && z < -550;
type MaterialName = 'stone' | 'glass' | 'metal' | 'foliage' | 'paving';
type XYZ = [number, number, number];
interface Frame { matrix: THREE.Matrix4; length: number; p(u: number, y: number, d?: number): XYZ }
const WHITE = '#e4e0ce';
const IDENTITY = new THREE.Matrix4();
function random(seed: number) { return Math.abs(Math.sin(seed * 127.1 + 311.7) * 43758.5453) % 1; }
function ringOf(f: DistrictFeature): Point2[] | null {
  return f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates[0][0] : null;
}
function inside(p: Point2, ring: Point2[]) {
  let value = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) value = !value;
  }
  return value;
}
function facade(a: Point2, b: Point2, ring: Point2[]): Frame {
  let length = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / length, tz = (b[1] - a[1]) / length;
  if (inside([(a[0] + b[0]) / 2 - tz * .4, (a[1] + b[1]) / 2 + tx * .4], ring)) { [a, b] = [b, a]; tx = -tx; tz = -tz; }
  const nx = -tz, nz = tx;
  const matrix = new THREE.Matrix4().makeBasis(new THREE.Vector3(tx, 0, tz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 0, nz));
  matrix.setPosition(a[0], 0, a[1]);
  return { matrix, length, p: (u, y, d = 0) => [a[0] + tx * u + nx * d, y, a[1] + tz * u + nz * d] };
}

/** Static detail is batched by material: a cornice block does not add a draw call. */
class DetailBatch {
  parts = new Map<MaterialName, THREE.BufferGeometry[]>();
  triangles = 0;
  add(geometry: THREE.BufferGeometry, p: XYZ, color: string, material: MaterialName = 'stone', matrix = IDENTITY, rotation?: THREE.Euler) {
    if (rotation) geometry.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rotation));
    geometry.translate(...p); geometry.applyMatrix4(matrix);
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const count = g.getAttribute('position').count, c = new THREE.Color(color), colors = new Float32Array(count * 3);
    for (let i = 0; i < colors.length; i += 3) { colors[i] = c.r; colors[i + 1] = c.g; colors[i + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    if (!this.parts.has(material)) this.parts.set(material, []); this.parts.get(material)!.push(g); this.triangles += count / 3;
    if (g !== geometry) geometry.dispose();
  }
  box(p: XYZ, size: XYZ, color = WHITE, matrix = IDENTITY, material: MaterialName = 'stone', rotation?: THREE.Euler) { this.add(new THREE.BoxGeometry(...size), p, color, material, matrix, rotation); }
  cylinder(p: XYZ, radius: number, height: number, color: string, matrix = IDENTITY, top = radius, material: MaterialName = 'stone', sides = 12) {
    this.add(new THREE.CylinderGeometry(top, radius, height, sides), p, color, material, matrix);
  }
  sphere(p: XYZ, scale: XYZ, color: string, material: MaterialName = 'stone', matrix = IDENTITY) {
    const g = new THREE.SphereGeometry(1, 10, 7); g.scale(...scale); this.add(g, p, color, material, matrix);
  }
  tube(points: XYZ[], radius: number, color: string, matrix = IDENTITY, material: MaterialName = 'metal') {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    this.add(new THREE.TubeGeometry(curve, Math.max(4, points.length * 3), radius, 5, false), [0, 0, 0], color, material, matrix);
  }
  flush(root: THREE.Group, materials: Record<MaterialName, THREE.Material>) {
    for (const [name, geometries] of this.parts) {
      const geometry = mergeGeometries(geometries, false)!; geometries.forEach(g => g.dispose());
      geometry.computeBoundingSphere(); const mesh = new THREE.Mesh(geometry, materials[name]); mesh.name = 'square-detail-' + name;
      mesh.castShadow = name !== 'paving' && name !== 'glass'; mesh.receiveShadow = true; root.add(mesh);
    }
    this.parts.clear();
  }
}

function arched(width: number, height: number, radius = width / 2) {
  const w = width / 2, r = Math.min(radius, w), shape = new THREE.Shape();
  shape.moveTo(-w, 0); shape.lineTo(w, 0); shape.lineTo(w, height - r);
  shape.quadraticCurveTo(w, height, w - r, height); shape.lineTo(-w + r, height);
  shape.quadraticCurveTo(-w, height, -w, height - r); shape.closePath(); return shape;
}
function textureFromCanvas(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8; return texture;
}
function pavingTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d')!; c.fillStyle = '#817e71'; c.fillRect(0, 0, 1024, 1024);
  for (let row = 0; row < 16; row++) for (let col = 0; col < 16; col++) {
    const tone = 153 + random(row * 20 + col) * 33, pink = col === 0 || row === 0;
    c.fillStyle = pink ? `rgb(${tone + 4},${tone - 23},${tone - 20})` : `rgb(${tone + 8},${tone + 7},${tone + 1})`;
    c.fillRect(col * 64 + 1, row * 64 + 1, 62, 62);
    c.fillStyle = '#ffffff1b'; c.fillRect(col * 64 + 2, row * 64 + 2, 60, 1);
    for (let i = 0; i < 18; i++) { c.fillStyle = i % 2 ? '#00000008' : '#ffffff0a'; c.fillRect(col * 64 + random(i * 23 + row) * 62, row * 64 + random(i * 53 + col) * 62, 2, 2); }
  }
  const texture = textureFromCanvas(canvas); texture.wrapS = texture.wrapT = THREE.RepeatWrapping; return texture;
}
function needleTexture() {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 256;
  const c = canvas.getContext('2d')!;
  for (let branch = 0; branch < 36; branch++) {
    const t = branch / 36, side = branch % 2 ? -1 : 1, x = 256 + side * (1 - t) * 227, y = 235 - t * 205;
    const originX = 256, originY = y - 25;
    c.strokeStyle = '#354f3b'; c.lineWidth = 2.7; c.beginPath(); c.moveTo(originX, originY); c.quadraticCurveTo((originX + x) / 2, y + 10, x, y); c.stroke();
    for (let i = 0; i < 34; i++) {
      const s = i / 34, px = originX + (x - originX) * s, py = originY + (y - originY) * s;
      const green = 105 + Math.round(random(branch * 71 + i) * 60);
      c.strokeStyle = `rgb(${Math.round(green * .7)},${green},${Math.round(green * .9)})`; c.lineWidth = 1.5;
      for (const sign of [-1, 1]) { c.beginPath(); c.moveTo(px, py); c.lineTo(px + side * (8 + random(i) * 9), py + sign * (8 + random(i * 3) * 11)); c.stroke(); }
    }
  }
  return textureFromCanvas(canvas);
}

function outdoorEnvironment() {
  const images = Array.from({ length: 6 }, (_, face) => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
    const c = canvas.getContext('2d')!, gradient = c.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, face === 3 ? '#8b947d' : '#b7cdd2');
    gradient.addColorStop(.48, '#e0e3d7'); gradient.addColorStop(1, face === 2 ? '#b7cdd2' : '#a7ae96');
    c.fillStyle = gradient; c.fillRect(0, 0, 256, 256);
    if (face !== 2 && face !== 3) {
      c.fillStyle = '#78877e';
      for (let i = 0; i < 12; i++) {
        const x = i * 24 - 4, h = 8 + random(i + face * 13) * 32;
        c.fillRect(x, 154 - h, 16 + random(i + 1) * 12, h + 40);
      }
    }
    return canvas;
  });
  const texture = new THREE.CubeTexture(images); texture.colorSpace = THREE.SRGBColorSpace; texture.needsUpdate = true;
  return texture;
}

export class DetailedSquare {
  readonly root = new THREE.Group();
  readonly stats = { facadeCount: 0, archedBays: 0, trees: 0, flowers: 0, bollards: 0, triangles: 0, batches: 0 };
  private batch = new DetailBatch();
  private boxes: { p: XYZ; size: XYZ; yaw: number }[] = [];
  private cylinders: { p: XYZ; radius: number; height: number }[] = [];
  private signs: THREE.Object3D[] = [];
  constructor(data: DistrictData, manifest: SceneManifest, scene: THREE.Scene) {
    this.root.name = 'lenin-square-crafted-detail'; scene.add(this.root);
    scene.environment = outdoorEnvironment(); scene.environmentIntensity = .5;
    const materials: Record<MaterialName, THREE.Material> = {
      stone: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88 }),
      glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .18, metalness: .28, envMapIntensity: 1.5 }),
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .49, metalness: .6 }),
      foliage: new THREE.MeshStandardMaterial({ vertexColors: true, map: needleTexture(), alphaTest: .3, side: THREE.DoubleSide, roughness: .95 }),
      paving: new THREE.MeshStandardMaterial({ vertexColors: true, map: pavingTexture(), roughness: .94 }),
    };
    const hotel = data.features.find(f => f.id === 'way/165504111')!;
    for (const feature of data.features) {
      if (feature.kind !== 'building' || !feature.height || feature.id === hotel.id || ['way/331659798', 'way/142886679', 'way/943235071', 'way/378201408', 'way/323444824', 'way/378185716', 'way/269617706'].includes(feature.id)) continue;
      const b = feature.bounds, z = (b[1] + b[3]) / 2, x = (b[0] + b[2]) / 2;
      if (z < -940 || z > -260 || Math.abs(x - (z * .12 - 2)) > 115) continue;
      this.streetFacade(feature);
    }
    this.plaza();
    for (const [i, tree] of manifest.decorations.trees.filter(t => inDetailedSquare(t.x, t.z)).entries()) {
      this.spruce(tree.x, tree.z, 10.5 + tree.size * 2.1, i); this.stats.trees++;
    }
    this.batch.flush(this.root, materials); this.root.add(...this.signs);
    this.stats.triangles = this.batch.triangles; this.stats.batches = this.root.children.length;
  }
  private panel(f: Frame, u: number, y: number, w: number, h: number, color: string, depth = .2, d = .15, material: MaterialName = 'stone') {
    this.batch.box([u, y, d], [w, h, depth], color, f.matrix, material);
  }
  private strip(f: Frame, y: number, h: number, color = WHITE, depth = .4, d = .15) { this.panel(f, f.length / 2, y, f.length + .3, h, color, depth, d); }
  private archWindow(f: Frame, u: number, bottom: number, w: number, h: number, large = false) {
    const b = this.batch, radius = large ? w * .42 : w * .5;
    const outer = new THREE.ExtrudeGeometry(arched(w + .46, h + .27, radius + .2), { depth: .3, bevelEnabled: false, curveSegments: 10 });
    b.add(outer, [u, bottom - .12, .06], WHITE, 'stone', f.matrix);
    const glass = new THREE.ShapeGeometry(arched(w, h, radius), 14);
    b.add(glass, [u, bottom, .39], large ? '#426066' : '#3f5559', 'glass', f.matrix);
    this.panel(f, u, bottom - .13, w + .75, .18, '#d6d4c4', .65, .25);
    const rows = large ? 7 : 2;
    for (let i = 1; i < rows; i++) this.panel(f, u, bottom + h / rows * i, w, .045, '#7c8178', .055, .43, 'metal');
    for (const offset of large ? [-.31, .31] : [0]) this.panel(f, u + w * offset, bottom + h / 2, .055, h - .1, '#8d927f', .055, .43, 'metal');
    // Uneven narrow reflections break the repeated dark rectangles.
    this.panel(f, u - w * .22, bottom + h * .5, w * .17, h * .69, '#739092', .009, .435, 'glass');
    this.stats.archedBays++;
  }
  private rectangularWindow(f: Frame, u: number, bottom: number, w: number, h: number, trim: string) {
    this.panel(f, u, bottom + h / 2, w + .34, h + .34, trim, .22, .16);
    this.panel(f, u, bottom + h / 2, w, h, '#354b50', .09, .32, 'glass');
    this.panel(f, u - w * .21, bottom + h * .53, w * .16, h * .8, '#789295', .012, .375, 'glass');
    this.panel(f, u, bottom + h * .55, w, .055, trim, .07, .41);
    this.panel(f, u, bottom + h * .5, .055, h, trim, .07, .41);
    this.panel(f, u, bottom - .12, w + .65, .18, trim, .53, .19);
    this.panel(f, u, bottom + h + .26, w + .65, .18, trim, .38, .15);
  }
  private balcony(f: Frame, u: number, y: number, w: number) {
    const b = this.batch;
    this.panel(f, u, y, w + .3, .2, WHITE, 1.18, .65);
    for (const height of [y + .18, y + .95]) this.panel(f, u, height, w, .055, '#32463e', .055, 1.21, 'metal');
    for (let x = -w / 2; x <= w / 2; x += .26) {
      this.panel(f, u + x, y + .56, .033, .76, '#32463e', .033, 1.21, 'metal');
      const torus = new THREE.TorusGeometry(.105, .012, 4, 10);
      b.add(torus, [u + x, y + .55, 1.21], '#3d4e44', 'metal', f.matrix);
    }
    for (const side of [-1, 1]) b.box([u + side * w / 2, y + .55, .73], [.045, .82, .95], '#33463e', f.matrix, 'metal');
  }
  private streetFacade(feature: DistrictFeature) {
    const ring = ringOf(feature); if (!ring) return;
    const x = (feature.bounds[0] + feature.bounds[2]) / 2, z = (feature.bounds[1] + feature.bounds[3]) / 2;
    const desired = x < z * .12 - 2 ? 1 : -1;
    const frames = ring.slice(1).map((p, i) => facade(ring[i], p, ring)).filter(f => f.length > 7 && f.matrix.elements[8] * desired > .7).sort((a, b) => b.length - a.length);
    const f = frames[0]; if (!f || f.length > 95) return;
    const h = feature.height!.meters, floors = Math.max(2, Math.min(4, Math.round(h / 3.7))), fh = h / floors;
    const seed = Number(feature.id.replace(/\D/g, '')) % 100, palettes = ['#c9c4ad', '#d2b5a2', '#c6cfbc', '#d5c9ae', '#b5c3bd'];
    const color = palettes[seed % palettes.length], trim = '#e0ddcc';
    this.panel(f, f.length / 2, h / 2, f.length, h, color, .2, .02);
    this.strip(f, .3, .5, '#7c8177', .35); this.strip(f, h - .1, .28, trim, .55); this.strip(f, h + .16, .16, '#a5ab99', .65);
    this.strip(f, h - .55, .16, trim, .3);
    const bays = Math.max(2, Math.floor(f.length / 3.7)), step = f.length / bays;
    for (let floor = 0; floor < floors; floor++) {
      if (floor > 0) this.strip(f, floor * fh, .17, trim, .35);
      for (let i = 0; i < bays; i++) {
        const u = (i + .5) * step, bottom = floor * fh + .65, w = Math.min(1.55, step * .52), wh = fh * .65;
        if (floor === floors - 1 && seed % 3 === 0) this.archWindow(f, u, bottom, w, wh);
        else this.rectangularWindow(f, u, bottom, w, wh, trim);
        if (floor === floors - 1 && i % 3 === 1) {
          const s = new THREE.Shape(); s.moveTo(-1.1, 0); s.lineTo(0, .6); s.lineTo(1.1, 0); s.closePath();
          this.batch.add(new THREE.ExtrudeGeometry(s, { depth: .28, bevelEnabled: false }), [u, bottom + wh + .45, .13], trim, 'stone', f.matrix);
        }
      }
    }
    for (const u of [.25, f.length - .25]) for (let y = .8; y < h - .6; y += .5) this.panel(f, u, y, .6, .36, '#dcd8c7', .35, .24);
    for (let u = 1; u < f.length; u += .7) this.panel(f, u, h - .3, .2, .24, trim, .2, .4);
    if (f.length > 13) this.balcony(f, f.length * (seed % 2 ? .35 : .65), fh + .05, 2.5);
    this.panel(f, f.length * .5, 1.35, 1.5, 2.6, '#344844', .14, .42, 'glass');
    this.panel(f, f.length * .5, 2.86, 2.4, .14, '#304b43', 1.12, .8, 'metal');
    // A pitched roof rim and chimney break the flat extruded silhouette.
    this.batch.box([f.length / 2, h + .65, -1.8], [f.length + .6, .13, 4.2], '#59655f', f.matrix, 'metal', new THREE.Euler(-.31, 0, 0));
    this.batch.box([f.length * .18, h + .95, -3], [.58, 1.35, .65], '#9d8971', f.matrix);
    this.stats.facadeCount++;
  }
  private sign(f: Frame, u: number, y: number, w: number, h: number, text: string, color: string, depth = .72) {
    const canvas = document.createElement('canvas'); canvas.width = 2048; canvas.height = 160;
    const c = canvas.getContext('2d')!; c.fillStyle = color; c.font = '600 75px Georgia'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 1024, 85, 2000);
    const material = new THREE.MeshStandardMaterial({ map: textureFromCanvas(canvas), transparent: true, alphaTest: .1, roughness: .55, metalness: .25, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); mesh.applyMatrix4(f.matrix); mesh.position.set(...f.p(u, y, depth)); this.signs.push(mesh);
  }
  private paving(p: XYZ, w: number, d: number) {
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
    const positions = g.getAttribute('position'), uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (positions.getX(i) + p[0]) / 5.8, (positions.getZ(i) + p[2]) / 5.8);
    this.batch.add(g, p, '#ffffff', 'paving');
  }
  private plaza() {
    const b = this.batch, cx = -97.85, cz = -618.7;
    this.paving([-103, .065, -633], 64, 82);
    this.paving([-105, .075, -625], 38, 39);
    this.paving([-109, .082, -647], 32, 10);
    for (const [x, z, w, d] of [[-105, -644.5, 38, .3], [-105, -605.5, 38, .3], [-86, -625, .3, 39], [-124, -625, .3, 39]]) b.box([x, .13, z], [w, .18, d], '#b8b6a6');
    // Monument footprint comes from OSM node/1770438061, not the screenshot.
    for (let step = 0; step < 3; step++) {
      const size: XYZ = [10.5 - step * .8, .16, 8.6 - step * .8], p: XYZ = [cx, .16 + step * .16, cz];
      b.box(p, size, step % 2 ? '#6b706a' : '#80847b'); this.boxes.push({ p, size, yaw: 0 });
    }
    b.box([cx, .67, cz], [3.6, .36, 3.2], '#656d66');
    b.box([cx, 2.43, cz], [2.6, 3.3, 2.5], '#535e57');
    for (const y of [.95, 1.15, 3.7, 3.95, 4.16]) b.box([cx, y, cz], [y > 3.7 ? 3.05 : 2.85, .16, y > 3.7 ? 2.9 : 2.72], '#414e48');
    for (let y = 1.3; y < 3.7; y += .4) b.box([cx + 1.306, y, cz], [.012, .018, 2.48], '#8b9583');
    this.boxes.push({ p: [cx, 2.5, cz], size: [2.7, 4.2, 2.6], yaw: 0 });
    this.statue(cx, 4.2, cz);
    for (let i = 0; i < 19; i++) {
      const p: XYZ = [-124 + i * 2.1, .51, -643.2]; b.cylinder(p, .065, .9, '#51443a', IDENTITY, .07, 'metal', 10); b.sphere([p[0], 1.0, p[2]], [.075, .075, .075], '#a49575', 'metal');
      this.cylinders.push({ p, radius: .08, height: .95 }); this.stats.bollards++;
    }
    this.hedge(-109, -635, 10, 2.8); this.hedge(-119, -616, 3, 15); this.hedge(-102, -601, 18, 2.2);
    for (const side of [-1, 1]) {
      b.box([cx, .1, cz + side * 5], [12.6, .055, .65], '#655d43');
      b.box([cx + side * 6, .1, cz], [.65, .055, 10.6], '#655d43');
      b.box([cx, .14, cz + side * 5], [12.1, .04, .45], '#496039');
      b.box([cx + side * 6, .14, cz], [.45, .04, 10.1], '#496039');
    }
    const flower = new THREE.CircleGeometry(1, 10), petals = flower.getAttribute('position');
    for (let v = 1; v < petals.count; v++) if (v % 2 === 0) petals.setXYZ(v, petals.getX(v) * .55, petals.getY(v) * .55, 0);
    flower.rotateX(-Math.PI / 2);
    for (let i = 0; i < 1320; i++) {
      const side = i % 4, t = (Math.floor(i / 4) + random(i + 7)) / 330;
      const x = side < 2 ? cx - 6 + t * 12 : cx + (side === 2 ? -6 : 6) + (random(i) - .5) * .42;
      const z = side >= 2 ? cz - 5 + t * 10 : cz + (side === 0 ? -5 : 5) + (random(i) - .5) * .42;
      const y = .19 + random(i + 1) * .11, radius = .038 + random(i + 3) * .023;
      b.cylinder([x, (y + .14) / 2, z], .005, y - .14, '#52713c', IDENTITY, .004, 'stone', 4);
      const head = flower.clone(); head.scale(radius, radius, radius);
      b.add(head, [x, y, z], ['#e4a42e', '#db7930', '#edba42', '#cb632a'][i % 4]);
      b.cylinder([x, y + .006, z], radius * .26, .014, '#90652d', IDENTITY, radius * .2, 'stone', 5);
      this.stats.flowers++;
    }
    flower.dispose();
    for (const [x, z] of [[-82, -642], [-122, -642], [-83, -611], [-124, -600], [-68, -657]]) this.lamp(x, z);
    this.bench(-113, -608, 0); this.bench(-114, -633, Math.PI / 2);
    this.car(-108.5, -649.3, 1.69, '#333d40'); this.car(-99.7, -650.3, 1.69, '#626b67');
    this.noticeColumn(-87.2, -648.8);
    const wireMaterial = new THREE.LineBasicMaterial({ color: '#64756e', transparent: true, opacity: .8 });
    const wirePoints: THREE.Vector3[] = [];
    for (const z of [-645, -608, -684]) { wirePoints.push(new THREE.Vector3(-124, 7.1, z), new THREE.Vector3(-30, 6.7, z - 10)); }
    const wires = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wirePoints), wireMaterial); this.signs.push(wires);
  }
  private spruce(x: number, z: number, height: number, seed: number) {
    const b = this.batch; b.cylinder([x, height * .45, z], .19, height * .86, '#665846', IDENTITY, .05, 'stone', 9);
    for (let tier = 0; tier < 17; tier++) {
      const t = tier / 17, y = 1.25 + t * (height - 1.5) + (random(tier + seed * 13) - .5) * .25, radius = (1 - t) ** .85 * 3.15 + .15;
      for (let plane = 0; plane < 7; plane++) {
        const size = radius * (1.55 + random(tier * 7 + plane + seed) * .55);
        const g = new THREE.PlaneGeometry(size, Math.max(.65, height * .18));
        b.add(g, [x + (random(tier * 4 + plane) - .5) * .55, y, z + (random(tier * 17 + plane) - .5) * .45], plane % 2 ? '#f1f3e9' : '#d5e2d0', 'foliage', IDENTITY,
          new THREE.Euler((random(tier + plane) - .5) * .36, plane * Math.PI / 7 + tier * .48 + seed, (random(plane + seed) - .5) * .26));
      }
    }
  }
  private hedge(x: number, z: number, w: number, d: number) {
    this.batch.box([x, .45, z], [w, .85, d], '#496347');
    for (let i = 0; i < Math.ceil(w * d * 2); i++) this.batch.sphere([x + (random(i * 3) - .5) * w, .85, z + (random(i * 5 + 3) - .5) * d], [.25, .2, .25], i % 2 ? '#627a4f' : '#4e6b43');
    this.boxes.push({ p: [x, .4, z], size: [w, .8, d], yaw: 0 });
  }
  private statue(x: number, y: number, z: number) {
    const m = new THREE.Matrix4().makeRotationY(Math.PI / 2); m.setPosition(x, y, z); const b = this.batch, color = '#3b4a43';
    for (const side of [-1, 1]) {
      b.box([side * .27, .12, .08], [.32, .22, .63], color, m, 'metal');
      b.cylinder([side * .26, .64, 0], .18, 1.2, color, m, .22, 'metal', 10);
    }
    const profile = [[.55, .75], [.61, .9], [.49, 1.8], [.58, 2.3], [.32, 2.62], [.17, 2.7]].map(p => new THREE.Vector2(...p as [number, number]));
    b.add(new THREE.LatheGeometry(profile, 18), [0, 0, 0], color, 'metal', m);
    b.sphere([0, 2.99, .015], [.23, .32, .23], color, 'metal', m);
    b.sphere([0, 2.79, .21], [.17, .14, .18], color, 'metal', m);
    b.sphere([0, 3.04, .25], [.07, .07, .12], '#4c5c51', 'metal', m);
    b.tube([[-.5, 2.35, 0], [-.62, 1.76, .08], [-.59, 1.25, .19]], .14, color, m);
    b.tube([[.5, 2.35, 0], [.6, 1.89, .22], [.14, 2.17, .38]], .14, color, m);
    b.sphere([.14, 2.17, .38], [.12, .14, .1], color, 'metal', m);
    for (const side of [-1, 1]) b.box([side * .16, 2.2, .45], [.1, .6, .05], '#596357', m, 'metal', new THREE.Euler(0, 0, side * .2));
  }
  private lamp(x: number, z: number) {
    const b = this.batch, color = '#b8beb1';
    b.box([x, .12, z], [.74, .23, .74], color); b.box([x, .63, z], [.46, .8, .46], '#aeb6a9');
    b.cylinder([x, 1.18, z], .29, .26, color, IDENTITY, .18);
    b.cylinder([x, 3.84, z], .125, 5.1, color, IDENTITY, .08, 'metal', 16);
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; b.cylinder([x + Math.cos(a) * .12, 1.95, z + Math.sin(a) * .12], .018, 1.7, '#d1d5c6', IDENTITY, .018, 'metal', 5); }
    for (const y of [1.4, 2.5, 5.5, 6.3]) b.cylinder([x, y, z], .18, .07, '#d1d5c6', IDENTITY, .18, 'metal', 12);
    for (const side of [-1, 1]) {
      b.tube([[x, 5.5, z], [x + side * .55, 6.15, z], [x + side * 1.03, 6.1, z], [x + side * 1.15, 5.88, z]], .048, color);
      b.box([x + side * 1.15, 5.64, z], [.28, .47, .28], '#c1c4a4', IDENTITY, 'glass');
      for (const dx of [-.15, .15]) for (const dz of [-.15, .15]) b.cylinder([x + side * 1.15 + dx, 5.65, z + dz], .018, .53, '#788778', IDENTITY, .018, 'metal', 5);
      b.add(new THREE.ConeGeometry(.27, .23, 4), [x + side * 1.15, 5.99, z], '#7c8879', 'metal', IDENTITY, new THREE.Euler(0, Math.PI / 4, 0));
    }
    this.cylinders.push({ p: [x, 1.7, z], radius: .25, height: 3.4 });
  }
  private bench(x: number, z: number, yaw: number) {
    const m = new THREE.Matrix4().makeRotationY(yaw); m.setPosition(x, 0, z);
    for (let i = 0; i < 5; i++) this.batch.box([0, .53, -.25 + i * .12], [2.4, .065, .09], '#92714f', m);
    for (let i = 0; i < 4; i++) this.batch.box([0, .76 + i * .12, -.3], [2.4, .09, .07], '#92714f', m);
    for (const side of [-1, 1]) this.batch.tube([[side * .91, .05, .25], [side * .91, .55, .25], [side * .91, .66, -.28], [side * .91, 1.1, -.28]], .045, '#3d4a40', m);
    this.boxes.push({ p: [x, .55, z], size: [2.4, 1.1, .7], yaw });
  }
  private car(x: number, z: number, yaw: number, color: string) {
    const m = new THREE.Matrix4().makeRotationY(yaw); m.setPosition(x, .05, z); const b = this.batch;
    const shape = new THREE.Shape(); shape.moveTo(-.88, .4); shape.lineTo(-.89, .82); shape.lineTo(-.6, 1.02); shape.lineTo(.6, 1.02); shape.lineTo(.89, .82); shape.lineTo(.88, .4); shape.closePath();
    b.add(new THREE.ExtrudeGeometry(shape, { depth: 4.2, bevelEnabled: true, bevelThickness: .06, bevelSize: .06, bevelSegments: 2, steps: 1 }), [0, 0, -2.1], color, 'metal', m);
    b.box([0, 1.15, -.03], [1.54, .55, 2.2], '#3c555b', m, 'glass'); b.box([0, 1.49, -.02], [1.56, .08, 1.8], color, m, 'metal');
    for (const side of [-1, 1]) {
      b.box([side * .78, 1.15, -.02], [.06, .68, .075], color, m, 'metal');
      b.box([side * .87, .83, .48], [.035, .035, .22], '#9da59b', m, 'metal');
      for (const zz of [-1.35, 1.35]) {
        const wheel = new THREE.CylinderGeometry(.34, .34, .2, 16); wheel.rotateZ(Math.PI / 2); b.add(wheel, [side * .9, .38, zz], '#263333', 'stone', m);
        const rim = new THREE.CylinderGeometry(.22, .22, .21, 12); rim.rotateZ(Math.PI / 2); b.add(rim, [side * .91, .38, zz], '#939c95', 'metal', m);
      }
      for (const zz of [-2.13, 2.13]) b.box([side * .58, .76, zz], [.38, .18, .045], zz > 0 ? '#d0c5a0' : '#9d453d', m, 'glass');
    }
    this.boxes.push({ p: [x, .8, z], size: [1.9, 1.5, 4.4], yaw });
  }
  private noticeColumn(x: number, z: number) {
    const b = this.batch; b.box([x, .11, z], [1.13, .2, 1.13], '#858e81'); b.box([x, 1.62, z], [.92, 2.9, .92], '#d1cbb7'); b.box([x, 3.13, z], [1.1, .16, 1.1], '#9eaa98');
    const f: Frame = { length: .9, matrix: new THREE.Matrix4().makeTranslation(x - .45, 0, z + .465), p: (u, y, d = 0) => [x - .45 + u, y, z + .465 + d] };
    this.sign(f, .45, 2.54, .75, .3, 'ТЕАТР', '#334d44', .01);
    this.sign(f, .45, 1.87, .75, .75, 'АФИША', '#6d4a40', .01);
    this.sign(f, .45, .95, .75, .34, 'ВЛАДИКАВКАЗ', '#42534b', .01);
    this.boxes.push({ p: [x, 1.6, z], size: [1, 3.2, 1], yaw: 0 });
  }
  addPhysics(world: RAPIER.World) {
    for (const { p, size, yaw } of this.boxes) {
      const collider = RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2).setTranslation(...p).setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
      world.createCollider(collider);
    }
    for (const { p, radius, height } of this.cylinders) world.createCollider(RAPIER.ColliderDesc.cylinder(height / 2, radius).setTranslation(...p));
  }
  update(position: { x: number; z: number }) {
    // One detailed district plus cheap distant city: no per-prop CPU update.
    this.root.visible = Math.hypot(position.x + 105, position.z + 630) < 460;
  }
}
