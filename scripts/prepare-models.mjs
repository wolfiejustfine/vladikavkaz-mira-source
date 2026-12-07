import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { helperOf, lightContent, modelSpecs, pointContent } from '../src/model-contract.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
export function readGlbDocument(bytes) {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) throw new Error('Нужен целый GLB 2.0');
  const length = bytes.readUInt32LE(12);
  if (bytes.readUInt32LE(16) !== 0x4e4f534a || 20 + length > bytes.length) throw new Error('Нет JSON-части GLB');
  return JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
}
export function validateModelDocument(doc) {
  for (const item of [...(doc.buffers ?? []), ...(doc.images ?? [])]) if (item.uri) throw new Error('Встраивайте текстуры и буферы в GLB; внешние файлы не поддерживаются этим пакетом');
  const helpers = { col: 0, poi: 0, biz: 0, light: 0 }, ids = new Set(), seen = new Set();
  function visit(index, parentKind = null) {
    if (seen.has(index)) throw new Error('Повторный узел или цикл в GLB'); seen.add(index);
    const node = doc.nodes?.[index]; if (!node) throw new Error('Неверный узел GLB');
    const helper = helperOf(node.name ?? '');
    if (helper && parentKind && !(parentKind === 'col' && helper.kind === 'col')) throw new Error(`Вложенные служебные узлы: ${node.name}`);
    if (helper && !parentKind) {
      const key = `${helper.kind}:${helper.id}`;
      if (ids.has(key)) throw new Error(`Повторный ID ${node.name}`); ids.add(key); helpers[helper.kind]++;
      if (helper.kind === 'poi' || helper.kind === 'biz') pointContent(node.extras ?? {}, node.name);
      if (helper.kind === 'light') lightContent(node.extras ?? {}, node.name);
    }
    let meshes = 0;
    if (node.mesh !== undefined) {
      const mesh = doc.meshes?.[node.mesh];
      if (!mesh?.primitives?.length) throw new Error(`Пустой меш: ${node.name}`);
      if (helper?.kind === 'col' || parentKind === 'col') {
        for (const primitive of mesh.primitives) {
          const count = doc.accessors?.[primitive.indices ?? primitive.attributes?.POSITION]?.count;
          if ((primitive.mode ?? 4) !== 4 || !count || count % 3) throw new Error(`В col_ нужны треугольники: ${node.name}`);
        }
      }
      meshes++;
    }
    for (const child of node.children ?? []) meshes += visit(child, parentKind ?? helper?.kind ?? null);
    if (helper?.kind === 'col' && !meshes) throw new Error(`В col_ должен быть меш: ${node.name}`);
    return meshes;
  }
  const scene = doc.scenes?.[doc.scene ?? 0]; if (!scene?.nodes?.length) throw new Error('В GLB нет сцены');
  scene.nodes.forEach(index => visit(index)); return helpers;
}
export async function prepareModels() {
  const specs = modelSpecs(JSON.parse(await readFile(root + 'config/authored-models.json', 'utf8')));
  const scene = JSON.parse(await readFile(root + 'public/scene/manifest.json', 'utf8'));
  const replacements = specs.flatMap(s => s.replaceFeatures).sort();
  if (JSON.stringify(replacements) !== JSON.stringify([...(scene.authoredReplacementIds ?? [])].sort())) throw new Error('Изменены replaceFeatures. Сначала выполните npm run scene:build');
  const models = [];
  for (const spec of specs) {
    const bytes = await readFile(root + 'public/models/' + spec.file);
    const helpers = validateModelDocument(readGlbDocument(bytes));
    if (spec.replaceFeatures.length && helpers.col === 0) throw new Error(`${spec.id}: замена здания требует col_`);
    models.push({ ...spec, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), helpers });
  }
  const output = JSON.stringify({ schemaVersion: 1, models }, null, 2) + '\n', target = root + 'public/models/manifest.json';
  await mkdir(root + 'public/models', { recursive: true });
  let current = ''; try { current = await readFile(target, 'utf8'); } catch { /* First preparation. */ }
  if (current !== output) await writeFile(target, output);
  return models.map(m => ({ id: m.id, bytes: m.bytes, helpers: m.helpers }));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(JSON.stringify(await prepareModels()));
