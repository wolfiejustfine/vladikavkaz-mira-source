import * as THREE from 'three';
import { HISTORICAL_DETAILS } from './historical-details.ts';
import type { ImportedPoint } from './imported-models.ts';
import type { Position } from './player';
import './imported-points.css';

interface Hooks { open(): void; close(resume: boolean): void }
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
export class ImportedPoints {
  private points: ImportedPoint[];
  private markers = new Map<string, THREE.Sprite>();
  private camera: THREE.Camera;
  private hooks: Hooks;
  private dialog = el<HTMLDialogElement>('import-dialog');
  private prompt = el('import-interact');
  private raycaster = new THREE.Raycaster();
  private enabled = false;
  private nearest: ImportedPoint | null = null;
  private openedId: string | null = null;
  constructor(points: ImportedPoint[], scene: THREE.Scene, camera: THREE.Camera, hooks: Hooks) {
    this.points = points; this.camera = camera; this.hooks = hooks;
    for (const point of points) {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
      const c = canvas.getContext('2d')!; c.fillStyle = '#19383a'; c.strokeStyle = '#e8c78c'; c.lineWidth = 5;
      c.beginPath(); c.roundRect(7, 7, 114, 114, point.kind === 'poi' ? 57 : 22); c.fill(); c.stroke();
      c.fillStyle = '#f4ead7'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = point.kind === 'poi' ? 'italic 80px Georgia' : '64px Arial'; c.fillText(point.kind === 'poi' ? 'i' : '⌂', 64, 68);
      const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
      const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
      marker.name = 'place-marker-' + point.id; marker.position.copy(point.position); marker.scale.setScalar(.65); marker.visible = false; marker.userData.pointId = point.id;
      scene.add(marker); this.markers.set(point.id, marker);
    }
    el('import-continue').addEventListener('click', () => this.close(true));
    el('import-menu').addEventListener('click', () => this.close(false));
    el('import-close').addEventListener('click', () => this.close(false));
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(false); });
  }
  update(position: Position, enabled: boolean) {
    this.enabled = enabled; this.nearest = null;
    let best = Infinity;
    for (const point of this.points) {
      const distance = Math.hypot(position.x - point.position.x, position.z - point.position.z);
      const marker = this.markers.get(point.id)!; marker.visible = enabled && distance < 65;
      if (enabled && distance <= point.radius && Math.abs(position.y + .76 - point.position.y) < 2.5 && distance < best) { best = distance; this.nearest = point; }
      marker.material.opacity = distance < 18 ? 1 : .7;
    }
    this.prompt.hidden = !this.nearest || !enabled;
    if (this.nearest) el('import-interact-name').textContent = this.nearest.title;
  }
  setCamera(camera: THREE.Camera, isometric = false) {
    this.camera = camera;
    this.markers.forEach(marker => { marker.scale.setScalar(isometric ? 1.5 : .65); });
  }
  interact(position: Position, aim = false, pointer = new THREE.Vector2(0, 0)) {
    if (!this.enabled || this.dialog.open) return false;
    let point = this.nearest;
    if (aim) {
      this.raycaster.setFromCamera(pointer, this.camera);
      const hits = this.raycaster.intersectObjects([...this.markers.values()].filter(m => m.visible));
      point = hits.length ? this.points.find(p => p.id === hits[0].object.userData.pointId) ?? null : null;
    }
    if (!point || Math.hypot(position.x - point.position.x, position.z - point.position.z) > point.radius) return false;
    this.openedId = point.id; this.prompt.hidden = true; this.enabled = false; this.markers.forEach(m => { m.visible = false; });
    el('import-eyebrow').textContent = point.kind === 'poi' ? 'МЕСТО · АРХИТЕКТУРА' : 'ВИТРИНА';
    el('import-title').textContent = point.title; el('import-description').textContent = point.description;
    const details = el<HTMLDetailsElement>('import-details');
    const detailContent = el('import-details-content');
    const paragraphs = HISTORICAL_DETAILS[point.id] ?? [];
    details.open = false; details.hidden = paragraphs.length === 0; detailContent.replaceChildren();
    for (const text of paragraphs) { const paragraph = document.createElement('p'); paragraph.textContent = text; detailContent.append(paragraph); }
    const reference = el('import-reference'); reference.textContent = point.attribution ? 'Источник: ' + point.attribution : ''; reference.hidden = !point.attribution;
    el('import-address').textContent = point.address ?? ''; el('import-address').hidden = !point.address;
    const referenceLinks = el('import-reference-links'); referenceLinks.replaceChildren();
    for (const item of point.referenceLinks ?? []) {
      const url = new URL(item.url);
      if (url.protocol !== 'https:' || url.username || url.password) continue;
      const link = document.createElement('a'); link.className = 'story-dialog-source'; link.href = url.href;
      link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = item.title + ' ↗'; referenceLinks.append(link);
    }
    referenceLinks.hidden = !referenceLinks.childElementCount;
    const source = el<HTMLAnchorElement>('import-source'); source.hidden = !point.sourceUrl;
    if (point.sourceUrl) { source.href = point.sourceUrl; source.textContent = 'Место на карте ↗'; }
    else source.removeAttribute('href');
    this.hooks.open(); this.dialog.showModal(); el('import-continue').focus(); return true;
  }
  private close(resume: boolean) { if (!this.dialog.open) return; this.dialog.close(); this.openedId = null; this.hooks.close(resume); }
  hide() { this.enabled = false; this.nearest = null; this.prompt.hidden = true; this.markers.forEach(m => { m.visible = false; }); if (this.dialog.open) this.dialog.close(); }
  snapshot() { return { nearest: this.nearest?.id ?? null, open: this.openedId, dialogOpen: this.dialog.open }; }
}
