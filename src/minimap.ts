import type { DistrictData, DistrictFeature, Geometry, Point2 } from './geo/types';
import type { Position } from './player';

export class Minimap {
  private canvas: HTMLCanvasElement;
  private context: CanvasRenderingContext2D;
  private data: DistrictData;
  private paths = new Map<string, Path2D>();
  private lastUpdate = 0;
  private tourPath:Path2D|null=null;
  private tourTarget:Position|null=null;
  constructor(canvas: HTMLCanvasElement, data: DistrictData) {
    this.canvas = canvas; this.context = canvas.getContext('2d')!; this.data = data;
    for (const feature of data.features) this.paths.set(feature.id, this.makePath(feature.geometry));
  }
  setTourRoute(points:number[][]|null,target:Position|null) {
    this.tourPath=null;this.tourTarget=target;
    if(points?.length){const path=new Path2D();points.forEach((p,i)=>i?path.lineTo(p[0],p[1]):path.moveTo(p[0],p[1]));this.tourPath=path;}
    this.lastUpdate=0;
  }
  update(position: Position, yaw: number, now: number) {
    if (now - this.lastUpdate < 100) return;
    this.lastUpdate = now;
    const size = this.canvas.clientWidth, ratio = Math.min(devicePixelRatio, 2);
    if (size < 1) return;
    if (this.canvas.width !== Math.round(size * ratio)) { this.canvas.width = Math.round(size * ratio); this.canvas.height = Math.round(size * ratio); }
    const ctx = this.context, scale = size / 300;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.fillStyle = '#e3e6d9'; ctx.fillRect(0, 0, size, size);
    ctx.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * (size / 2 - position.x * scale), ratio * (size / 2 - position.z * scale));
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const nearby = this.data.features.filter(f => f.bounds[0] < position.x + 160 && f.bounds[2] > position.x - 160 && f.bounds[1] < position.z + 160 && f.bounds[3] > position.z - 160);
    for (const kind of ['park', 'water', 'road', 'path', 'plaza', 'building', 'building-part']) for (const feature of nearby.filter(f => f.kind === kind)) {
      const path = this.paths.get(feature.id)!;
      if (['Polygon', 'MultiPolygon'].includes(feature.geometry.type)) { ctx.fillStyle = kind === 'park' ? '#b6c8a3' : kind === 'water' ? '#78b4bc' : kind === 'plaza' ? '#f3eedb' : '#7b9091'; ctx.fill(path, 'evenodd'); }
      else { ctx.strokeStyle = kind === 'road' ? '#c2b99d' : '#f7f4e5'; ctx.lineWidth = Math.max(1.6, feature.width?.meters ?? 2); ctx.stroke(path); }
    }
    if(this.tourPath){ctx.strokeStyle='#6d5736';ctx.lineWidth=6;ctx.stroke(this.tourPath);ctx.strokeStyle='#edc574';ctx.lineWidth=3.4;ctx.stroke(this.tourPath);}
    if(this.tourTarget){ctx.fillStyle='#b67836';ctx.strokeStyle='#fff6d9';ctx.lineWidth=2;ctx.beginPath();ctx.arc(this.tourTarget.x,this.tourTarget.z,6,0,Math.PI*2);ctx.fill();ctx.stroke();}
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.save(); ctx.translate(size / 2, size / 2); ctx.rotate(-yaw);
    ctx.fillStyle = '#b56b3f'; ctx.strokeStyle = '#fff7de'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 4); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.fillStyle = '#2d5054'; ctx.font = 'bold 9px Arial'; ctx.fillText('С', 8, 14);
    ctx.strokeStyle = '#456a69'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(12, 19); ctx.lineTo(12, 29); ctx.moveTo(9, 23); ctx.lineTo(12, 19); ctx.lineTo(15, 23); ctx.stroke();
  }
  location(position: Position): string {
    const point: Point2 = [position.x, position.z];
    let nearest: DistrictFeature | null = null, best = 12;
    for (const feature of this.data.features.filter(f => f.name && ['road', 'path'].includes(f.kind) && point[0] >= f.bounds[0] - 12 && point[0] <= f.bounds[2] + 12 && point[1] >= f.bounds[1] - 12 && point[1] <= f.bounds[3] + 12)) {
      const lines = feature.geometry.type === 'LineString' ? [feature.geometry.coordinates] : feature.geometry.type === 'MultiLineString' ? feature.geometry.coordinates : [];
      for (const line of lines) for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], b = line[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
        const distance = Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dz);
        if (distance < best) { nearest = feature; best = distance; }
      }
    }
    return nearest?.name ?? 'Исторический центр';
  }
  private makePath(geometry: Geometry) {
    const path = new Path2D();
    const line = (points: Point2[], closed: boolean) => { points.forEach(([x, z], i) => i ? path.lineTo(x, z) : path.moveTo(x, z)); if (closed) path.closePath(); };
    if (geometry.type === 'Polygon') geometry.coordinates.forEach(r => line(r, true));
    if (geometry.type === 'MultiPolygon') geometry.coordinates.forEach(p => p.forEach(r => line(r, true)));
    if (geometry.type === 'LineString') line(geometry.coordinates, false);
    if (geometry.type === 'MultiLineString') geometry.coordinates.forEach(r => line(r, false));
    return path;
  }
}
