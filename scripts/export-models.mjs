import { readdir, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { modelSpecs } from '../src/model-contract.ts';
import { prepareModels } from './prepare-models.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
let blender = process.env.BLENDER_PATH;
if (!blender && process.platform === 'win32') {
  const directory = 'C:/Program Files/Blender Foundation';
  const candidates = (await readdir(directory)).filter(n => /^Blender \d/.test(n)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  for (const candidate of candidates) {
    const file = `${directory}/${candidate}/blender.exe`;
    if (await stat(file).then(s => s.isFile()).catch(() => false)) { blender = file; break; }
  }
}
blender ??= 'blender';
const requested = process.argv[2], specs = modelSpecs(JSON.parse(await readFile(root + 'config/authored-models.json', 'utf8'))).filter(s => !requested || s.id === requested);
if (!specs.length) throw new Error(`Неизвестная модель: ${requested}`);
for (const spec of specs) {
  const source = root + `assets/blender/${spec.id}.blend`;
  await stat(source);
  const code = await new Promise((resolve, reject) => {
    // Factory startup isolates export from the artist's installed UI add-ons and open Blender.
    const child = spawn(blender, ['--background', '--factory-startup', source, '--python-exit-code', '1', '--python', root + 'scripts/blender/export-model.py', '--', root + 'public/models/' + spec.file, 'EXPORT_' + spec.id], { stdio: 'inherit', windowsHide: true });
    child.on('error', reject); child.on('exit', resolve);
  });
  if (code !== 0) throw new Error(`Экспорт Blender не завершён: ${spec.id}`);
}
console.log(JSON.stringify(await prepareModels()));
