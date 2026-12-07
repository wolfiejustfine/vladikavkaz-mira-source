import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { ActivityPath } from './activity-motion';
import { createTramModel } from './activity-models';
import { StoryProgress, STORY_STAGES } from './story-progress';
import type { StoryStage } from './story-progress';
import type { DistrictScene } from './district-scene';
import type { Position } from './player';
import type { TourStop } from './tour';
import './adventure.css';

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
interface Hooks {
  travel(position: Position, yaw: number): Promise<void>;
  modal(): void;
  close(resume: boolean): void;
  beginRide(): void;
  endRide(position: Position, yaw: number): void;
  route(points: number[][] | null, target: Position | null): void;
  changed(active: boolean): void;
  toast(message: string): void;
}
const TITLES: Record<StoryStage, string> = {
  guide: 'Познакомьтесь с Азаматом', museum: 'Рассмотрите фасад музея',
  imperial: 'Найдите гостиницу «Империал»', tram: 'Садитесь в прогулочный трамвай',
  return: 'Вернитесь к Азамату', complete: 'У города появилась ещё одна история',
};

/** A self-contained episode, using prepared geography and an original tram mesh. */
export class Adventure {
  readonly progress: StoryProgress;
  readonly guidePosition: Position;
  readonly startPosition: Position;
  private guide = new THREE.Group();
  private marker = new THREE.Group();
  private markerLabel: THREE.Sprite;
  private ring: THREE.Mesh;
  private labelTexture: THREE.CanvasTexture | null = null;
  private tram = createTramModel();
  private tramBody: RAPIER.RigidBody;
  private tramPath: ActivityPath;
  private boardDistance: number;
  private endDistance: number;
  private rideTime = 0;
  private duration = 22;
  private boarding: Position;
  private running = false;
  private startedThisSession = false;
  private camera: THREE.PerspectiveCamera | null = null;
  private position: Position;
  private museum: TourStop;
  private imperial: TourStop;
  private dialog = el<HTMLDialogElement>('story-dialog');
  private hud = el('story-hud');
  private prompt = el('story-interact');
  riding = false;

  constructor(private district: DistrictScene, scene: THREE.Scene, world: RAPIER.World,
    storage: Storage | null, private hooks: Hooks) {
    this.progress = new StoryProgress(storage);
    this.museum = district.navigation.tour.stops.find(s => s.id === 'museum')!;
    this.imperial = district.navigation.tour.stops.find(s => s.id === 'imperial')!;
    this.startPosition = { ...this.museum.position, z: this.museum.position.z - 2 };
    this.position = { ...this.startPosition };
    this.guidePosition = { ...this.museum.position, z: this.museum.position.z - 8, x: this.museum.position.x - .7 };
    this.createGuide(scene, world);
    this.tramPath = new ActivityPath(district.activity.routes.find(r => r.id === 'tram-mira')!);
    this.boardDistance = this.project(this.imperial.position);
    this.endDistance = this.project(this.museum.position);
    const stop = this.tramPath.sample(this.boardDistance, 3.1);
    this.boarding = { x: stop.x, y: .9, z: stop.z };
    this.tram.root.name = 'story-tram'; scene.add(this.tram.root);
    const pose = this.tramPose(this.boardDistance);
    this.tramBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pose.x, pose.y + 1.85, pose.z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(1.23, 1.4, 5.75), this.tramBody);
    this.placeTram(this.boardDistance);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(.68, .77, 48), new THREE.MeshBasicMaterial({ color: '#f2cb7d', side: THREE.DoubleSide, transparent: true, opacity: .85, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = .06;
    this.markerLabel = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false }));
    this.markerLabel.position.y = 3; this.markerLabel.scale.set(3.2, .8, 1); this.markerLabel.renderOrder = 15;
    this.marker.add(this.ring, this.markerLabel); scene.add(this.marker);
    this.progress.subscribe(() => this.refresh());
    el('story-start').addEventListener('click', () => { void this.begin().catch(error => { console.error(error); this.hooks.toast('Не удалось подготовить историю. Попробуйте ещё раз.'); }); });
    el('story-dialog-close').addEventListener('click', () => this.close(false));
    this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(false); });
    this.refresh();
  }

  private project(p: Position) {
    let best = Infinity, distance = 0;
    const points = this.tramPath.route.points;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], dx = b[0] - a[0], dz = b[2] - a[2];
      const t = THREE.MathUtils.clamp(((p.x - a[0]) * dx + (p.z - a[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const d = Math.hypot(p.x - a[0] - dx * t, p.z - a[2] - dz * t);
      if (d < best) { best = d; distance = this.tramPath.distances[i - 1] + Math.hypot(dx, dz) * t; }
    }
    return distance;
  }
  private tramPose(distance: number) {
    const pose = this.tramPath.sample(distance, 0, 3);
    if (this.endDistance < this.boardDistance) pose.yaw += Math.PI;
    return pose;
  }
  private placeTram(distance: number) {
    const p = this.tramPose(distance);
    this.tram.root.position.set(p.x, p.y + .015, p.z); this.tram.root.rotation.y = p.yaw;
    this.tram.updateWheels(distance);
    this.tramBody.setTranslation({ x: p.x, y: p.y + 1.85, z: p.z }, true);
    this.tramBody.setNextKinematicTranslation({ x: p.x, y: p.y + 1.85, z: p.z });
    this.tramBody.setRotation({ x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) }, true);
    return p;
  }
  private createGuide(scene: THREE.Scene, world: RAPIER.World) {
    const material = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: .86 });
    const skin = material('#c99b77'), coat = material('#315e60'), trousers = material('#34404b'), hair = material('#40372e');
    const mesh = (geometry: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const object = new THREE.Mesh(geometry, mat); object.position.set(x, y, z); object.castShadow = true; this.guide.add(object); return object;
    };
    mesh(new THREE.CapsuleGeometry(.22, .4, 4, 10), coat, 0, 1.03, 0);
    for (const side of [-1, 1]) {
      mesh(new THREE.CapsuleGeometry(.082, .51, 3, 8), trousers, side * .12, .42, 0);
      mesh(new THREE.BoxGeometry(.19, .13, .32), hair, side * .12, .075, .045);
      const arm = mesh(new THREE.CapsuleGeometry(.073, .4, 3, 8), coat, side * .3, 1.03, 0); arm.rotation.z = side * .12;
      mesh(new THREE.SphereGeometry(.068, 8, 6), skin, side * .34, .73, .03);
      mesh(new THREE.SphereGeometry(.018, 8, 6), hair, side * .065, 1.635, .153);
    }
    mesh(new THREE.CylinderGeometry(.075, .085, .13, 10), skin, 0, 1.41, 0);
    mesh(new THREE.SphereGeometry(.17, 12, 10), skin, 0, 1.61, 0);
    const cap = mesh(new THREE.SphereGeometry(.177, 12, 8, 0, Math.PI * 2, 0, Math.PI * .48), hair, 0, 1.65, -.012);
    cap.scale.set(1, .65, 1);
    mesh(new THREE.BoxGeometry(.19, .24, .022), material('#d2a15c'), 0, 1.22, .218);
    this.guide.position.set(this.guidePosition.x, .035, this.guidePosition.z); this.guide.name = 'azamat-guide'; scene.add(this.guide);
    world.createCollider(RAPIER.ColliderDesc.capsule(.55, .27).setTranslation(this.guidePosition.x, .9, this.guidePosition.z));
  }
  get active() { return this.progress.active; }
  setIsometric(enabled: boolean) { this.guide.scale.setScalar(enabled ? 1.77 : 1); }
  get target(): Position | null {
    if (!this.active || this.progress.stage === 'complete') return null;
    switch (this.progress.stage) {
      case 'guide': case 'return': return this.guidePosition;
      case 'museum': return this.museum.position;
      case 'imperial': return this.imperial.position;
      case 'tram': return this.boarding;
    }
  }
  get spawn(): Position {
    return this.progress.stage === 'tram'
      ? { ...this.imperial.position, z: this.imperial.position.z + 10 } : this.startPosition;
  }
  private refresh() {
    const stage = this.progress.stage, active = this.active;
    el<HTMLButtonElement>('story-start').disabled = false;
    el('story-start-label').textContent = stage === 'complete' ? 'Пройти историю ещё раз' : active ? 'Продолжить историю' : 'Начать историю';
    el('story-menu-status').textContent = stage === 'complete' ? 'История пройдена · можно повторить' : active ? 'Сохранено · ' + TITLES[stage] : 'Одна улица. Два фасада. Ваша первая история.';
    el('story-save-note').textContent = this.progress.storageAvailable ? 'Прогресс сохраняется в этом браузере' : 'Прогресс доступен до закрытия страницы';
    el('story-objective').textContent = TITLES[stage];
    const index = STORY_STAGES.indexOf(stage);
    el('story-step').textContent = stage === 'complete' ? 'ГОТОВО' : `${index + 1} / 5`;
    el<HTMLProgressElement>('story-progress').value = index;
    this.hooks.changed(active);
    const target = this.target; this.marker.visible = Boolean(target);
    this.tram.root.visible = active && ['tram', 'return', 'complete'].includes(stage);
    this.tramBody.setEnabled(this.tram.root.visible);
    if (target) {
      this.marker.position.set(target.x, 0, target.z);
      const label = stage === 'guide' || stage === 'return' ? 'АЗАМАТ' : stage === 'tram' ? 'ТРАМВАЙ' : stage === 'museum' ? 'МУЗЕЙ' : 'ИМПЕРИАЛ';
      const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 128;
      const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#173b3a'; ctx.beginPath(); ctx.roundRect(8, 8, 496, 112, 22); ctx.fill();
      ctx.strokeStyle = '#dfbd77'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = '#fff1d3'; ctx.font = '600 32px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, 256, 67);
      this.labelTexture?.dispose(); this.labelTexture = new THREE.CanvasTexture(canvas);
      (this.markerLabel.material as THREE.SpriteMaterial).map = this.labelTexture; (this.markerLabel.material as THREE.SpriteMaterial).needsUpdate = true;
    }
    let points: number[][] | null = target ? [[this.position.x, this.position.z], [target.x, target.z]] : null;
    if (stage === 'imperial') points = this.district.navigation.tour.legs.find(l => l.from === 'museum' && l.to === 'imperial')!.points;
    this.hooks.route(active ? points : null, target);
  }
  async begin() {
    if (this.startedThisSession && this.active && this.progress.stage !== 'complete') {
      this.hooks.close(true); return;
    }
    this.abortRide(); this.startedThisSession = true; this.rideTime = 0; this.progress.start();
    this.placeTram(this.boardDistance); await this.hooks.travel(this.spawn, 0);
  }
  disable() { this.abortRide(); this.progress.disable(); }
  async recover() {
    this.abortRide(); await this.hooks.travel(this.spawn, 0); this.hooks.toast('Вернулись к началу текущего шага');
  }
  private show(eyebrow: string, title: string, body: string, choices: { label: string; action: () => void }[], source?: TourStop) {
    this.hooks.modal(); el('story-dialog-eyebrow').textContent = eyebrow; el('story-dialog-title').textContent = title;
    el('story-dialog-body').textContent = body;
    const link = el<HTMLAnchorElement>('story-dialog-source'); link.hidden = !source;
    if (source) { link.href = source.sourceUrl; link.textContent = source.sourceLabel + ' ↗'; }
    const actions = el('story-dialog-actions'); actions.replaceChildren();
    for (const [i, choice] of choices.entries()) {
      const button = document.createElement('button'); button.className = i === 0 ? 'story-choice main-choice' : 'story-choice'; button.textContent = choice.label;
      button.addEventListener('click', choice.action); actions.append(button);
    }
    if (!this.dialog.open) this.dialog.showModal();
    actions.querySelector('button')?.focus();
  }
  private close(resume = true) { if (this.dialog.open) this.dialog.close(); this.hooks.close(resume); }
  interact(position: Position) {
    if (!this.active) return false;
    if (this.riding) { this.abortRide(); this.hooks.toast('Поездка прервана. Можно сесть снова.'); return true; }
    const target = this.target;
    if (!target || Math.hypot(target.x - position.x, target.z - position.z) > (this.progress.stage === 'tram' ? 9 : 7)) return false;
    const stage = this.progress.stage;
    if (stage === 'guide') this.show('АЗАМАТ · ВАШ ПРОВОДНИК', 'Город узнают пешком.', 'Салам! Я Азамат. Пройдём немного по проспекту Мира? Здесь каждый фасад хранит свою историю. Посмотрим на музей, найдём «Империал», а обратно прокатимся на трамвае.', [
      { label: 'Давай, показывай город →', action: () => { this.progress.advance('guide'); this.close(); } },
      { label: 'Что мне нужно сделать?', action: () => this.show('АЗАМАТ · НЕБОЛЬШАЯ ПРОГУЛКА', 'Смотрите на детали.', 'Подойдите к отмеченному месту и нажмите E. Сначала — музей, потом — гостиница «Империал». На остановке вас будет ждать прогулочный трамвай. И возвращайтесь: мне интересно, что вам запомнится.', [{ label: 'Начнём прогулку →', action: () => { this.progress.advance('guide'); this.close(); } }]) },
    ]);
    else if (stage === 'museum' || stage === 'imperial') {
      const stop = stage === 'museum' ? this.museum : this.imperial;
      this.camera?.rotation.set(stop.pitch ?? .1, stop.yaw, 0);
      this.show(stage === 'museum' ? 'ПЕРВОЕ ОТКРЫТИЕ · 01' : 'ВТОРОЕ ОТКРЫТИЕ · 02', stop.title, stop.body + '\n\n' + stop.lookFor, [
        { label: stage === 'museum' ? 'Нашёл. Дальше к «Империалу» →' : 'К прогулочному трамваю →', action: () => { this.progress.advance(stage); this.close(); } },
      ], stop);
    } else if (stage === 'tram') this.show('ПРОГУЛОЧНЫЙ ТРАМВАЙ · ПРЯМОЙ ПУТЬ', 'Обратно — с другим видом.', 'Займите место в прогулочном трамвае. Он провезёт вас по проспекту обратно к музею. Поездка занимает около 22 секунд; мышью можно осматриваться. E прерывает поездку, Esc ставит её на паузу.', [
      { label: 'Сесть в трамвай →', action: () => { this.riding = true; this.rideTime = 0; this.hooks.beginRide(); this.close(); } },
      { label: 'Ещё немного погуляю', action: () => this.close() },
    ]);
    else if (stage === 'return') this.show('АЗАМАТ · С ВОЗВРАЩЕНИЕМ', 'Что запомнилось?', 'С одной улицы можно начать знакомство с целым городом. Что понравилось больше — детали музейного фасада или старая гостиница?', [
      { label: 'Музей — хочется рассмотреть поближе', action: () => this.finish('Тогда в следующий раз задержитесь у балконов. Когда начинаешь замечать детали, город становится знакомым.') },
      { label: '«Империал» и прогулка на трамвае', action: () => this.finish('У проспекта свой ритм. Теперь у вас есть повод вернуться и пройти дальше.') },
    ]);
    return true;
  }
  private finish(reply: string) {
    this.progress.advance('return');
    this.show('ИСТОРИЯ ПРОЙДЕНА · ПРОСПЕКТ МИРА', 'Теперь вы немного местный.', reply + '\n\nВы познакомились с Азаматом, нашли два здания и прокатились по проспекту. Можно продолжить свободную прогулку: впереди парк, площадь и Терек.', [
      { label: 'Остаться в городе →', action: () => this.close() },
      { label: 'Вернуться в меню', action: () => this.close(false) },
    ]);
  }
  abortRide() {
    if (!this.riding) return;
    this.riding = false; this.hooks.endRide({ ...this.imperial.position }, 0); this.placeTram(this.boardDistance); el('ride-hud').hidden = true;
  }
  update(dt: number, playing: boolean, position: Position, camera: THREE.PerspectiveCamera, now: number) {
    this.position = { ...position }; this.running = playing; this.camera = camera;
    this.hud.hidden = !playing || !this.active || this.riding;
    const target = this.target, stage = this.progress.stage;
    this.marker.visible = Boolean(target) && !this.riding && this.active;
    this.markerLabel.position.y = 3 + Math.sin(now * .002) * .08;
    const near = target && Math.hypot(target.x - position.x, target.z - position.z) <= (stage === 'tram' ? 9 : 7);
    this.prompt.hidden = !playing || !near || this.riding;
    el('story-interact-name').textContent = stage === 'guide' || stage === 'return' ? 'Поговорить с Азаматом' : stage === 'tram' ? 'Сесть в трамвай' : 'Рассмотреть здание';
    el('story-distance').textContent = target ? `${Math.round(Math.hypot(target.x - position.x, target.z - position.z))} м · следуйте отметке` : 'Можно продолжить свободную прогулку';
    if (target) {
      const bearing = Math.atan2(-(target.x - position.x), -(target.z - position.z));
      el('story-direction').style.transform = `rotate(${camera.rotation.y - bearing}rad)`;
    }
    const rideHud = el('ride-hud'); rideHud.hidden = !this.riding || !playing;
    if (this.riding && playing) {
      this.rideTime = Math.min(this.duration, this.rideTime + dt);
      const t = this.rideTime / this.duration, smooth = t * t * (3 - 2 * t);
      const distance = THREE.MathUtils.lerp(this.boardDistance, this.endDistance, smooth), p = this.placeTram(distance);
      const seat = { x: p.x + Math.sin(p.yaw) * 6.05, y: p.y + 1.56, z: p.z + Math.cos(p.yaw) * 6.05 };
      // The passenger camera is separate from pedestrian collision movement.
      Object.assign(position, seat);
      camera.position.set(seat.x, seat.y + .76, seat.z);
      el<HTMLProgressElement>('ride-progress').value = t;
      el('ride-time').textContent = `${Math.ceil(this.duration - this.rideTime)} с до остановки`;
      if (t >= 1) {
        this.riding = false; this.hooks.endRide(this.startPosition, 0); this.progress.advance('tram'); rideHud.hidden = true;
        this.hooks.toast('Остановка «Музей». Азамат ждёт неподалёку.');
      }
    }
  }
  get rideYaw() { return this.tram.root.rotation.y + Math.PI; }
  snapshot() { return { ...this.progress.snapshot(), riding: this.riding, rideSeconds: Number(this.rideTime.toFixed(2)), playing: this.running, target: this.target, guide: this.guidePosition, boarding: this.boarding, start: this.startPosition, storageAvailable: this.progress.storageAvailable }; }
}
