export type HelperKind = 'col' | 'poi' | 'biz' | 'light';
export interface ModelSpec {
  id: string; title: string; file: string; position: [number, number, number]; yaw: number;
  replaceFeatures: string[];
  view?: { label: string; position: [number, number, number]; yaw: number; pitch: number };
}
export interface ModelManifest { schemaVersion: 1; models: (ModelSpec & { sha256: string; bytes: number })[] }
export interface PointContent { title: string; description: string; address?: string; sourceUrl?: string; radius: number }
const ID = /^[a-z0-9][a-z0-9_.-]{0,79}$/i;
export function helperOf(name: string): { kind: HelperKind; id: string } | null {
  const match = /^(col|poi|biz|light)_(.+)$/i.exec(name);
  if (!match) return null;
  if (!ID.test(match[2])) throw new Error(`Недопустимый ID объекта: ${name}`);
  return { kind: match[1].toLowerCase() as HelperKind, id: match[2] };
}
function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`Нужно заполнить ${field} (до ${max} символов)`);
  return value.trim();
}
export function boundedNumber(value: unknown, fallback: number, min: number, max: number, field: string): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new Error(`Неверное ${field}: допустимо ${min}…${max}`);
  return value;
}
function vector(value: unknown, field: string): [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e6)) throw new Error(`Неверная позиция ${field}`);
  return [...value] as [number, number, number];
}
export function pointContent(data: Record<string, unknown>, nodeName: string): PointContent {
  const result: PointContent = {
    title: text(data.title, `${nodeName}.title`, 160),
    description: text(data.description, `${nodeName}.description`, 6000),
    radius: boundedNumber(data.radius, 4, 1, 12, `${nodeName}.radius`),
  };
  if (data.address !== undefined) result.address = text(data.address, `${nodeName}.address`, 240);
  if (data.sourceUrl !== undefined) {
    const url = new URL(text(data.sourceUrl, `${nodeName}.sourceUrl`, 1500));
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error(`Нужна обычная ссылка http/https: ${nodeName}`);
    result.sourceUrl = url.href;
  }
  return result;
}
export function lightContent(data: Record<string, unknown>, name: string) {
  const color = data.color ?? '#ffd7a3';
  if (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color)) throw new Error(`Нужен цвет #RRGGBB: ${name}`);
  return { color, intensity: boundedNumber(data.intensity, 42, 0, 200, `${name}.intensity`), distance: boundedNumber(data.distance, 13, 1, 40, `${name}.distance`) };
}
export function modelSpecs(input: unknown): ModelSpec[] {
  const value = input as { schemaVersion?: unknown; models?: unknown[] };
  if (value?.schemaVersion !== 1 || !Array.isArray(value.models)) throw new Error('Нужен список моделей schemaVersion: 1');
  const ids = new Set<string>(), files = new Set<string>(), features = new Set<string>();
  return value.models.map(raw => {
    if (!raw || typeof raw !== 'object') throw new Error('Неверная запись модели');
    const data = raw as Record<string, unknown>, id = text(data.id, 'model.id', 80), file = text(data.file, 'model.file', 160);
    if (!ID.test(id) || ids.has(id)) throw new Error(`Повторный или неверный ID модели: ${id}`);
    if (!/^[a-z0-9][a-z0-9_.-]*\.glb$/i.test(file) || files.has(file)) throw new Error(`Нужно уникальное имя GLB без пути: ${file}`);
    ids.add(id); files.add(file);
    const replaceFeatures = data.replaceFeatures ?? [];
    if (!Array.isArray(replaceFeatures) || !replaceFeatures.every(f => typeof f === 'string' && /^(way|relation)\/\d+$/.test(f) && !features.has(f))) throw new Error(`Неверные или повторные replaceFeatures: ${id}`);
    for (const f of replaceFeatures) features.add(f);
    const spec: ModelSpec = { id, file, title: text(data.title, `${id}.title`, 160), position: vector(data.position, id), yaw: boundedNumber(data.yaw, 0, -Math.PI * 2, Math.PI * 2, `${id}.yaw`), replaceFeatures };
    if (data.view !== undefined) {
      const view = data.view as Record<string, unknown>;
      spec.view = { label: text(view.label, `${id}.view.label`, 160), position: vector(view.position, `${id}.view`), yaw: boundedNumber(view.yaw, 0, -Math.PI * 2, Math.PI * 2, 'view.yaw'), pitch: boundedNumber(view.pitch, 0, -1.3, 1.3, 'view.pitch') };
    }
    return spec;
  });
}
