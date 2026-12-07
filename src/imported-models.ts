import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { boundedNumber, helperOf, lightContent, modelSpecs, pointContent } from './model-contract.ts';
import type { ModelSpec, PointContent } from './model-contract.ts';
import type { Position } from './player';
import type { Quality } from './walk-settings';
import type { WalkPoi } from './geo/scene-types';

export interface ImportedPoint extends PointContent { id: string; kind: 'poi' | 'biz'; position: THREE.Vector3; modelId: string; attribution?: string; referenceLinks?: { title: string; url: string }[] }
interface ImportedLight { id: string; position: THREE.Vector3; color: string; intensity: number; distance: number }
export interface ImportedRecord {
  spec: ModelSpec; root: THREE.Group; points: ImportedPoint[]; lights: ImportedLight[];
  colliders: RAPIER.Collider[]; triangles: number; visibleMeshes: number; materialNames: string[];
  emissive: { material: THREE.MeshStandardMaterial; strength: number }[];
}

/** Bake every node's complete world transform; proxies may be parented, scaled or mirrored in Blender. */
export function collisionGeometry(node: THREE.Object3D) {
  const positions: number[] = [], indices: number[] = [];
  node.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    if (object instanceof THREE.SkinnedMesh) throw new Error(`Коллизия должна быть статической: ${node.name}`);
    const attribute = object.geometry.getAttribute('position'), index = object.geometry.index, offset = positions.length / 3;
    if (!attribute || (index?.count ?? attribute.count) % 3) throw new Error(`Нужны треугольники: ${node.name}`);
    const point = new THREE.Vector3(), mirrored = object.matrixWorld.determinant() < 0;
    for (let i = 0; i < attribute.count; i++) {
      point.set(attribute.getX(i), attribute.getY(i), attribute.getZ(i)).applyMatrix4(object.matrixWorld);
      if (![point.x, point.y, point.z].every(Number.isFinite)) throw new Error(`Неверный масштаб коллизии: ${node.name}`);
      positions.push(point.x, point.y, point.z);
    }
    const count = index?.count ?? attribute.count;
    for (let i = 0; i < count; i += 3) {
      const a = index?.getX(i) ?? i, b = index?.getX(i + 1) ?? i + 1, c = index?.getX(i + 2) ?? i + 2;
      indices.push(offset + a, offset + (mirrored ? c : b), offset + (mirrored ? b : c));
    }
  });
  if (!indices.length || positions.length > 900000) throw new Error(`Нужен упрощённый меш col_: ${node.name}`);
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

export function registerImportedModel(gltf: THREE.Group, spec: ModelSpec, world: RAPIER.World): ImportedRecord {
  const root = new THREE.Group(); root.name = `imported-${spec.id}`; root.position.fromArray(spec.position); root.rotation.y = spec.yaw; root.add(gltf); root.updateMatrixWorld(true);
  const record: ImportedRecord = { spec, root, points: [], lights: [], colliders: [], triangles: 0, visibleMeshes: 0, materialNames: [], emissive: [] };
  const ids = new Set<string>(), proxies: ReturnType<typeof collisionGeometry>[] = [], helpers = new Set<THREE.Object3D>(), materials = new Set<string>();
  // Validate all metadata before mutating the physics world.
  root.traverse(node => {
    const helper = helperOf(node.name);
    if (!helper) return;
    for (let parent = node.parent; parent && parent !== root; parent = parent.parent) {
      const ancestor = helperOf(parent.name);
      if (ancestor?.kind === 'col' && helper.kind === 'col') return; // One aggregate proxy, including multi-primitive glTF meshes.
      if (ancestor) throw new Error(`Служебные узлы нельзя вкладывать друг в друга: ${node.name}`);
    }
    const id = `${spec.id}:${helper.kind}:${helper.id}`;
    if (ids.has(id)) throw new Error(`Повторный ID: ${id}`); ids.add(id); helpers.add(node);
    const position = node.getWorldPosition(new THREE.Vector3());
    if (helper.kind === 'col') proxies.push(collisionGeometry(node));
    else if (helper.kind === 'light') record.lights.push({ id, position, ...lightContent(node.userData, node.name) });
    else record.points.push({ id, kind: helper.kind, modelId: spec.id, position, ...pointContent(node.userData, node.name) });
  });
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    for (let p: THREE.Object3D | null = object; p && p !== root; p = p.parent) if (helpers.has(p)) return;
    const list = Array.isArray(object.material) ? object.material : [object.material];
    list.forEach(m => materials.add(m.name));
    object.castShadow = !list.every(m => m.transparent); object.receiveShadow = true;
    record.triangles += (object.geometry.index?.count ?? object.geometry.getAttribute('position').count) / 3; record.visibleMeshes++;
    if (object.userData.nightEmissive !== undefined) {
      const strength = boundedNumber(object.userData.nightEmissive, 1, 0, 8, `${object.name}.nightEmissive`);
      const clones = list.map(material => {
        if (!(material instanceof THREE.MeshStandardMaterial)) throw new Error(`Для ночного свечения нужен PBR-материал: ${object.name}`);
        const clone = material.clone(); clone.emissiveIntensity = 0; record.emissive.push({ material: clone, strength }); return clone;
      });
      object.material = Array.isArray(object.material) ? clones : clones[0];
    }
  });
  for (const node of helpers) node.visible = false;
  try {
    for (const proxy of proxies) record.colliders.push(world.createCollider(RAPIER.ColliderDesc.trimesh(proxy.positions, proxy.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES)));
  } catch (error) { record.colliders.forEach(c => world.removeCollider(c, true)); throw error; }
  record.materialNames = [...materials]; return record;
}

export class ImportedModels {
  readonly records: ImportedRecord[] = [];
  readonly points: ImportedPoint[] = [];
  readonly views: WalkPoi[] = [];
  private pool: THREE.PointLight[];
  private assignments: (string | null)[] = [null, null, null, null];
  constructor(scene: THREE.Scene) {
    this.pool = Array.from({ length: 4 }, (_, i) => {
      const light = new THREE.PointLight('#ffd7a3', 0, 13, 2); light.name = `imported-night-light-${i}`; light.visible = false; scene.add(light); return light;
    });
  }
  static async load(scene: THREE.Scene, world: RAPIER.World) {
    const base = new URL('models/', document.baseURI), response = await fetch(new URL('manifest.json', base), { cache: 'no-cache' });
    if (!response.ok) throw new Error('Нет манифеста моделей. Выполните npm run models:prepare');
    const manifest = await response.json(), specs = modelSpecs(manifest), result = new ImportedModels(scene);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    try {
      for (const spec of specs) {
        const version = manifest.models.find((entry: { id: string }) => entry.id === spec.id)?.sha256 ?? '';
        // Re-exporting the same file during development must not retain an old browser cache entry.
        const url = new URL(spec.file, base); url.searchParams.set('v', version);
        const asset = await fetch(url, { cache: 'no-cache' });
        if (!asset.ok) throw new Error(`Не загрузилась модель ${spec.file}`);
        const gltf = await loader.parseAsync(await asset.arrayBuffer(), base.href);
        const record = registerImportedModel(gltf.scene, spec, world);
        result.records.push(record); result.points.push(...record.points); scene.add(record.root);
        if (spec.view) result.views.push({ id: `model-${spec.id}`, label: spec.view.label, position: { x: spec.view.position[0], y: spec.view.position[1], z: spec.view.position[2] }, yaw: spec.view.yaw, pitch: spec.view.pitch, sourcePath: spec.replaceFeatures[0] ?? spec.id });
      }
    } catch (error) {
      for (const record of result.records) { record.colliders.forEach(c => world.removeCollider(c, true)); scene.remove(record.root); }
      result.pool.forEach(light => scene.remove(light)); throw error;
    }
    return result;
  }
  update(position: Position, night: number, quality: Quality) {
    const budget = quality === 'low' ? 1 : quality === 'balanced' ? 2 : 4;
    for (const record of this.records) {
      record.root.visible = Math.hypot(position.x - record.root.position.x, position.z - record.root.position.z) < 460;
      record.emissive.forEach(e => { e.material.emissiveIntensity = e.strength * night; });
    }
    const nearby = this.records.filter(r => r.root.visible).flatMap(r => r.lights).filter(l => l.position.distanceTo(new THREE.Vector3(position.x, position.y, position.z)) < l.distance + 32).sort((a, b) => Math.hypot(a.position.x - position.x, a.position.z - position.z) - Math.hypot(b.position.x - position.x, b.position.z - position.z)).slice(0, budget);
    this.pool.forEach((light, i) => {
      const anchor = nearby[i]; this.assignments[i] = anchor?.id ?? null; light.visible = Boolean(anchor) && night > .025;
      if (anchor) { light.position.copy(anchor.position); light.color.set(anchor.color); light.distance = anchor.distance; light.intensity = anchor.intensity * night; }
      else light.intensity = 0;
    });
  }
  snapshot() {
    return { models: this.records.map(r => ({ id: r.spec.id, file: r.spec.file, visible: r.root.visible, triangles: r.triangles, meshes: r.visibleMeshes, materials: r.materialNames, colliders: r.colliders.length, points: r.points.map(p => ({ id: p.id, kind: p.kind, title: p.title, radius: p.radius, position: { x: p.position.x, y: p.position.y, z: p.position.z } })), lightAnchors: r.lights.length })), activeLights: this.pool.filter(l => l.visible).length, lights: this.pool.map((l, i) => ({ id: this.assignments[i], intensity: Number(l.intensity.toFixed(3)), visible: l.visible })) };
  }
}
