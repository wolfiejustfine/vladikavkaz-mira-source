import type { Anchor, DistrictData, DistrictFeature, DistrictReport, Geometry, Kind, Point2 } from './geo/types';
import './map.css';

type Layer = 'buildings' | 'roads' | 'paths' | 'water' | 'parks' | 'rails' | 'trees';
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = byId<HTMLCanvasElement>('map-canvas');
const ctx = canvas.getContext('2d')!;
const number = new Intl.NumberFormat('ru-RU');
const layerFor: Record<Kind, Layer> = { building: 'buildings', 'building-part': 'buildings', road: 'roads', path: 'paths', plaza: 'paths', water: 'water', waterway: 'water', park: 'parks', rail: 'rails', tree: 'trees' };
const kindNames: Record<Kind, string> = { building: 'Здание', 'building-part': 'Часть здания', road: 'Дорога', path: 'Дорожка', plaza: 'Пешеходная зона', water: 'Водоём', waterway: 'Водоток', park: 'Зелёная зона', rail: 'Трамвайный путь', tree: 'Дерево' };
const layers = new Set<Layer>(['buildings', 'roads', 'paths', 'water', 'parks', 'rails', 'trees']);
const paths = new Map<string, Path2D>();
let data: DistrictData | null = null;
let report: DistrictReport | null = null;
let center: Point2 = [0, 0];
let scale = 1, fitScale = 1, width = 1, height = 1;
let selected: DistrictFeature | null = null;
let showGaps = false, queued = false;
let dragging: { x: number; y: number; moved: boolean; id: number } | null = null;

function requestDraw() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; draw(); });
}
function resize() {
  const box = canvas.getBoundingClientRect();
  width = box.width; height = box.height;
  const ratio = Math.min(devicePixelRatio, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  if (data) {
    fitScale = Math.min((width - 90) / (data.bounds[2] - data.bounds[0]), (height - 150) / (data.bounds[3] - data.bounds[1]));
    scale = Math.max(scale, fitScale * 0.7);
  }
  requestDraw();
}
function fit() {
  if (!data) return;
  fitScale = Math.min((width - 90) / (data.bounds[2] - data.bounds[0]), (height - 150) / (data.bounds[3] - data.bounds[1]));
  scale = fitScale;
  center = [(data.bounds[0] + data.bounds[2]) / 2, (data.bounds[1] + data.bounds[3]) / 2];
  requestDraw();
}
const screen = ([x, z]: Point2): Point2 => [(x - center[0]) * scale + width / 2, (z - center[1]) * scale + height / 2];
const world = (x: number, y: number): Point2 => [(x - width / 2) / scale + center[0], (y - height / 2) / scale + center[1]];
function zoom(factor: number, at: Point2 = [width / 2, height / 2]) {
  if (!data) return;
  const before = world(...at);
  scale = Math.max(fitScale * 0.7, Math.min(8, scale * factor));
  const after = world(...at);
  center = [center[0] + before[0] - after[0], center[1] + before[1] - after[1]];
  requestDraw();
}
function pathFor(geometry: Geometry) {
  const path = new Path2D();
  const line = (positions: Point2[], close: boolean) => {
    positions.forEach(([x, z], i) => i === 0 ? path.moveTo(x, z) : path.lineTo(x, z));
    if (close) path.closePath();
  };
  if (geometry.type === 'Polygon') geometry.coordinates.forEach(ring => line(ring, true));
  if (geometry.type === 'MultiPolygon') geometry.coordinates.forEach(polygon => polygon.forEach(ring => line(ring, true)));
  if (geometry.type === 'LineString') line(geometry.coordinates, false);
  if (geometry.type === 'MultiLineString') geometry.coordinates.forEach(points => line(points, false));
  return path;
}

function draw() {
  const ratio = canvas.width / width;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = '#efece3'; ctx.fillRect(0, 0, width, height);
  if (!data) return;
  const left = world(0, 0), right = world(width, height);
  ctx.strokeStyle = '#d9ded3'; ctx.lineWidth = 0.6;
  for (let x = Math.floor(left[0] / 200) * 200; x < right[0]; x += 200) { const p = screen([x, 0]); ctx.beginPath(); ctx.moveTo(p[0], 0); ctx.lineTo(p[0], height); ctx.stroke(); }
  for (let z = Math.floor(left[1] / 200) * 200; z < right[1]; z += 200) { const p = screen([0, z]); ctx.beginPath(); ctx.moveTo(0, p[1]); ctx.lineTo(width, p[1]); ctx.stroke(); }
  ctx.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * (width / 2 - center[0] * scale), ratio * (height / 2 - center[1] * scale));
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const visible = data.features.filter(feature => layers.has(layerFor[feature.kind]) && !(feature.bounds[2] < left[0] || feature.bounds[0] > right[0] || feature.bounds[3] < left[1] || feature.bounds[1] > right[1]));
  for (const kind of ['park', 'water', 'waterway', 'road', 'plaza', 'path', 'rail', 'building', 'building-part', 'tree'] as Kind[]) {
    for (const feature of visible.filter(feature => feature.kind === kind)) {
      const path = paths.get(feature.id)!;
      if (kind === 'tree' && feature.geometry.type === 'Point') {
        ctx.beginPath(); ctx.arc(...feature.geometry.coordinates, Math.max(1.8, 1.15 / scale), 0, Math.PI * 2); ctx.fillStyle = '#86a27a'; ctx.fill(); continue;
      }
      if (['Polygon', 'MultiPolygon'].includes(feature.geometry.type)) {
        ctx.fillStyle = kind === 'park' ? '#c7d1b9' : kind === 'water' ? '#a2c6c9' : kind === 'plaza' ? '#f8f0d7' : showGaps ? (feature.height?.method === 'height-tag' ? '#3e7f80' : feature.height?.method === 'levels-derived' ? '#d6be7d' : '#c58b6c') : '#687e7f';
        ctx.fill(path, 'evenodd');
        if (kind.startsWith('building') && scale > 0.4) { ctx.strokeStyle = '#f6f0e2'; ctx.lineWidth = 0.6 / scale; ctx.stroke(path); }
      } else {
        ctx.strokeStyle = kind === 'road' ? '#cdbb9e' : kind === 'waterway' ? '#87b9bf' : kind === 'rail' ? '#6e7d7c' : '#fbf6e4';
        ctx.lineWidth = Math.max(feature.width?.meters ?? (kind === 'waterway' ? 3 : 1), (kind === 'road' ? 1.5 : 1) / scale);
        ctx.setLineDash(kind === 'rail' ? [3 / scale, 2 / scale] : []);
        ctx.stroke(path);
      }
    }
  }
  ctx.setLineDash([]);
  ctx.strokeStyle = '#7a918450'; ctx.lineWidth = 1 / scale;
  ctx.stroke(pathFor(data.aoi));
  if (selected && layers.has(layerFor[selected.kind])) { ctx.strokeStyle = '#c2773c'; ctx.lineWidth = 3 / scale; ctx.stroke(paths.get(selected.id)!); }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  drawAnchors();
  const metres = scale < 0.7 ? 200 : scale < 1.5 ? 100 : 50;
  const x = 23, y = height - 81;
  ctx.beginPath(); ctx.strokeStyle = '#496967'; ctx.lineWidth = 1.3; ctx.moveTo(x, y - 4); ctx.lineTo(x, y); ctx.lineTo(x + metres * scale, y); ctx.lineTo(x + metres * scale, y - 4); ctx.stroke();
  ctx.font = '9px Arial'; ctx.fillStyle = '#536f6a'; ctx.fillText(`${metres} м`, x, y - 9);
  byId('scale-label').textContent = `${metres} м · шаг сетки 200 м`;
}

function drawAnchors() {
  if (!data) return;
  const rectangles: [number, number, number, number][] = [];
  for (const anchor of data.anchors) {
    if (!anchor.position) continue;
    const [x, y] = screen(anchor.position);
    if (x < 4 || x > width - 4 || y < 4 || y > height - 45) continue;
    ctx.font = '11px Arial';
    const boxWidth = ctx.measureText(anchor.label).width + 16;
    let bx = x + 12, by = y - 25;
    if (bx + boxWidth > width - 10) bx = x - 12 - boxWidth;
    bx = Math.max(5, bx); by = Math.max(130, Math.min(height - 95, by));
    for (let attempt = 0; attempt < 5 && rectangles.some(([rx, ry, rw, rh]) => bx < rx + rw && bx + boxWidth > rx && by < ry + rh && by + 25 > ry); attempt++) by += 28;
    if (by + 25 > height - 45) by = y - 55;
    rectangles.push([bx, by, boxWidth, 25]);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(bx + boxWidth / 2, by + 12); ctx.strokeStyle = '#6c837a80'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#fcfaf2ed'; ctx.fillRect(bx, by, boxWidth, 25);
    ctx.strokeStyle = '#c8d0c0'; ctx.strokeRect(bx, by, boxWidth, 25);
    ctx.fillStyle = '#2c4b4e'; ctx.fillText(anchor.label, bx + 8, by + 16);
    ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fillStyle = '#c68f56'; ctx.fill(); ctx.strokeStyle = '#fff9e9'; ctx.lineWidth = 1.5; ctx.stroke();
  }
}

function pointInRing([x, y]: Point2, ring: Point2[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function hit(feature: DistrictFeature, point: Point2) {
  const geometry = feature.geometry;
  if (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') {
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    return polygons.some(p => pointInRing(point, p[0]) && !p.slice(1).some(ring => pointInRing(point, ring)));
  }
  if (geometry.type === 'Point') return Math.hypot(point[0] - geometry.coordinates[0], point[1] - geometry.coordinates[1]) < 7 / scale;
  const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dz) < Math.max(5 / scale, (feature.width?.meters ?? 2) / 2)) return true;
  }
  return false;
}
function choose(feature: DistrictFeature | null) {
  selected = feature;
  const container = byId('feature-detail'); container.replaceChildren(); container.hidden = !feature;
  const close = document.createElement('button'); close.type = 'button'; close.className = 'close-detail'; close.textContent = '×'; close.setAttribute('aria-label', 'Закрыть сведения об объекте'); close.addEventListener('click', () => choose(null)); container.append(close);
  const heading = document.createElement('h2'); heading.textContent = feature?.name ?? (feature ? kindNames[feature.kind] : 'Объект не выбран'); container.append(heading);
  if (!feature) { requestDraw(); return; }
  const list = document.createElement('dl');
  const entry = (key: string, value: string) => { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = key; dd.textContent = value; list.append(dt, dd); };
  entry('Тип', kindNames[feature.kind]); entry('OSM', feature.id);
  if (feature.height) {
    entry('Высота', `${feature.height.meters.toLocaleString('ru-RU')} м`);
    entry('Основание', feature.height.method === 'height-tag' ? 'Тег height' : feature.height.method === 'levels-derived' ? 'Этажность × 3,2 м' : 'Оценка по типу');
    if (feature.height.levels !== null) entry('Этажность OSM', String(feature.height.levels));
  }
  if (feature.width) { entry('Ширина', `${feature.width.meters.toLocaleString('ru-RU')} м`); entry('Основание', feature.width.method === 'width-tag' ? 'Тег width' : feature.width.method === 'lanes-derived' ? 'По числу полос' : 'Оценка по классу'); }
  if (feature.elevation?.bridge) entry('Мост', 'Есть в OSM; высоту уточним');
  if (feature.tags.access) entry('Доступ', feature.tags.access);
  if (feature.areaM2) entry('Площадь', `${number.format(Math.round(feature.areaM2))} м²`);
  container.append(list);
  const link = document.createElement('a'); link.textContent = 'Посмотреть в OpenStreetMap ↗';
  if (/^(node|way|relation)\/\d+$/.test(feature.id)) link.href = `https://www.openstreetmap.org/${feature.id}`;
  link.target = '_blank'; link.rel = 'noopener'; container.append(link);
  requestDraw();
}
function focusAnchor(anchor: Anchor) {
  if (!data || !anchor.position) return;
  const feature = data.features.find(f => f.id === anchor.osmId);
  if (feature) layers.add(layerFor[feature.kind]);
  document.querySelectorAll<HTMLInputElement>('[data-layer]').forEach(input => { input.checked = layers.has(input.dataset.layer as Layer); });
  center = [...anchor.position]; scale = Math.max(fitScale * 2.8, 0.8);
  choose(feature ?? null);
}

async function load() {
  const status = byId('map-status'); status.hidden = false;
  byId('retry-map').hidden = true;
  status.querySelector('strong')!.textContent = 'Загружаем карту';
  status.querySelector('p')!.textContent = 'Читаем подготовленный снимок района.';
  document.body.dataset.mapState = 'loading';
  try {
    const [dataResponse, reportResponse] = await Promise.all([fetch(new URL('data/district.json', document.baseURI)), fetch(new URL('data/district-report.json', document.baseURI))]);
    if (!dataResponse.ok || !reportResponse.ok) throw new Error('Prepared district files are unavailable');
    const nextData: DistrictData = await dataResponse.json(), nextReport: DistrictReport = await reportResponse.json();
    if (nextData.schemaVersion !== 1 || nextReport.schemaVersion !== 1 || !Array.isArray(nextData.features) || nextData.source.sha256 !== nextReport.snapshotSha256) throw new Error('Inconsistent district schema or snapshot');
    data = nextData; report = nextReport; paths.clear();
    for (const feature of data.features) paths.set(feature.id, pathFor(feature.geometry));
    byId('building-count').textContent = number.format(report.buildings.count);
    byId('area-value').textContent = report.areaKm2.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
    for (const layer of ['buildings', 'roads', 'paths', 'water', 'parks', 'rails', 'trees'] as Layer[]) byId(`layer-count-${layer}`).textContent = number.format(data.features.filter(f => layerFor[f.kind] === layer).length);
    byId('height-direct').textContent = number.format(report.buildings.explicitHeight);
    byId('height-levels').textContent = number.format(report.buildings.derivedFromLevels);
    byId('height-estimate').textContent = number.format(report.buildings.typeEstimate);
    byId('snapshot-time').textContent = `Снимок: ${new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Moscow' }).format(new Date(report.snapshotRetrievedAt))} МСК. Высоты рельефа уточняются отдельно.`;
    const anchors = byId('anchors'); anchors.replaceChildren();
    data.anchors.forEach((anchor, i) => {
      const button = document.createElement('button'); button.disabled = !anchor.found;
      const id = document.createElement('span'), text = document.createElement('span'), arrow = document.createElement('span');
      id.textContent = String(i + 1).padStart(2, '0'); text.textContent = anchor.label; arrow.textContent = '↗'; button.append(id, text, arrow); button.addEventListener('click', () => focusAnchor(anchor)); anchors.append(button);
    });
    byId<HTMLFieldSetElement>('layers').disabled = false;
    byId<HTMLInputElement>('show-gaps').disabled = false;
    for (const id of ['zoom-in', 'zoom-out', 'fit-map']) byId<HTMLButtonElement>(id).disabled = false;
    status.hidden = true; document.body.dataset.mapState = 'ready'; fit();
  } catch {
    document.body.dataset.mapState = 'error';
    status.querySelector('strong')!.textContent = 'Карта пока недоступна';
    status.querySelector('p')!.textContent = 'Не удалось прочитать данные района. Повтори загрузку или вернись к тестовой прогулке.';
    byId('retry-map').hidden = false;
  }
}

canvas.addEventListener('pointerdown', event => { if (!data) return; dragging = { x: event.clientX, y: event.clientY, moved: false, id: event.pointerId }; canvas.setPointerCapture(event.pointerId); canvas.classList.add('dragging'); });
canvas.addEventListener('pointermove', event => {
  if (!dragging) return;
  const dx = event.clientX - dragging.x, dy = event.clientY - dragging.y;
  if (Math.hypot(dx, dy) > 2) dragging.moved = true;
  center = [center[0] - dx / scale, center[1] - dy / scale]; dragging.x = event.clientX; dragging.y = event.clientY; requestDraw();
});
canvas.addEventListener('pointerup', event => {
  if (!dragging) return;
  if (!dragging.moved && data) {
    const rect = canvas.getBoundingClientRect(), point = world(event.clientX - rect.left, event.clientY - rect.top);
    const priority: Kind[] = ['building-part', 'building', 'tree', 'path', 'plaza', 'road', 'rail', 'water', 'waterway', 'park'];
    choose(priority.flatMap(kind => data!.features.filter(f => f.kind === kind && layers.has(layerFor[f.kind]))).find(f => hit(f, point)) ?? null);
  }
  if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  dragging = null; canvas.classList.remove('dragging');
});
const cancelDrag = () => { dragging = null; canvas.classList.remove('dragging'); };
canvas.addEventListener('pointercancel', cancelDrag); canvas.addEventListener('lostpointercapture', cancelDrag);
canvas.addEventListener('wheel', event => { event.preventDefault(); const rect = canvas.getBoundingClientRect(); zoom(Math.exp(-Math.max(-200, Math.min(200, event.deltaY)) * 0.003), [event.clientX - rect.left, event.clientY - rect.top]); }, { passive: false });
canvas.addEventListener('keydown', event => {
  if (!data) return;
  const delta = 80 / scale;
  if (event.key === 'ArrowLeft') center[0] -= delta;
  else if (event.key === 'ArrowRight') center[0] += delta;
  else if (event.key === 'ArrowUp') center[1] -= delta;
  else if (event.key === 'ArrowDown') center[1] += delta;
  else if (event.key === '+' || event.key === '=') zoom(1.4);
  else if (event.key === '-') zoom(1 / 1.4);
  else if (event.key === 'Home') fit();
  else if (event.key === 'Escape') choose(null);
  else return;
  event.preventDefault(); requestDraw();
});
document.querySelectorAll<HTMLInputElement>('[data-layer]').forEach(input => input.addEventListener('change', () => { const key = input.dataset.layer as Layer; if (input.checked) layers.add(key); else layers.delete(key); requestDraw(); }));
byId<HTMLInputElement>('show-gaps').addEventListener('change', event => { showGaps = (event.target as HTMLInputElement).checked; byId('height-legend').hidden = !showGaps; requestDraw(); });
byId('zoom-in').addEventListener('click', () => zoom(1.5)); byId('zoom-out').addEventListener('click', () => zoom(1 / 1.5)); byId('fit-map').addEventListener('click', fit);
byId('retry-map').addEventListener('click', load);
Object.defineProperty(window, '__districtDebug', { value: Object.freeze({ snapshot: () => ({ state: document.body.dataset.mapState, featureCount: data?.features.length ?? 0, selected: selected?.id ?? null, center: [...center], scale, layers: [...layers], showGaps, readyForNextStage: report?.readyForNextStage ?? false }) }), configurable: true });
new ResizeObserver(resize).observe(canvas); resize(); void load();
