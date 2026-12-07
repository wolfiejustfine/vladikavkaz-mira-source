import * as THREE from 'three';
import type { Position } from './player';

export const ISO_SPAWN: Position = { x: -78.2, y: .9, z: -618 };
export const ISO_BOUNDS = { minX: -158, maxX: -48, minZ: -714, maxZ: -565 };

/** Orthographic neighbourhood view. World units and the physical player stay metre-scale. */
export class IsometricView {
  readonly camera = new THREE.OrthographicCamera(-80, 80, 50, -50, .5, 1200);
  readonly avatar = new THREE.Group();
  yaw = Math.PI / 4;
  private focus = new THREE.Vector3();
  private desiredFocus = new THREE.Vector3();
  private position = new THREE.Vector3();
  private previous = new THREE.Vector3();
  private torso = new THREE.Group();
  private legs: THREE.Group[] = [];
  private arms: THREE.Group[] = [];
  private phase = 0;
  private stride = 0;
  private facing = Math.PI;
  private viewHeight = 92;
  private targetHeight = 92;
  private aspect = 1;
  private initialized = false;
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private halo: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    this.camera.name = 'lenin-isometric-camera';
    this.avatar.name = 'isometric-visitor';
    this.avatar.visible = false;
    const mat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: .82 });
    const coat = mat('#d7983f'), trim = mat('#fff0cc'), skin = mat('#dcab82');
    const dark = mat('#273c43'), hair = mat('#473127'), bag = mat('#267879');
    const ghost = new THREE.MeshBasicMaterial({ color: '#ffe7a0', transparent: true, opacity: .48, depthFunc: THREE.GreaterDepth, depthWrite: false, toneMapped: false });
    const part = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh);
      // Only the fragments hidden behind buildings/foliage show this warm silhouette.
      const silhouette = new THREE.Mesh(geometry, ghost); silhouette.position.copy(mesh.position); silhouette.renderOrder = 50; parent.add(silhouette);
      return mesh;
    };
    this.avatar.add(this.torso);
    part(this.torso, new THREE.CapsuleGeometry(.25, .38, 3, 8), coat, 0, 1.04, 0);
    part(this.torso, new THREE.SphereGeometry(.24, 10, 8), trim, 0, 1.32, -.035);
    part(this.torso, new THREE.CylinderGeometry(.08, .09, .15, 8), skin, 0, 1.44, .02);
    part(this.torso, new THREE.SphereGeometry(.26, 12, 10), skin, 0, 1.71, .02);
    part(this.torso, new THREE.SphereGeometry(.27, 12, 8, 0, Math.PI * 2, 0, Math.PI * .49), hair, 0, 1.76, -.025);
    part(this.torso, new THREE.BoxGeometry(.3, .36, .16), bag, 0, 1.1, -.27);
    part(this.torso, new THREE.BoxGeometry(.22, .12, .06), trim, 0, 1.02, -.365);
    part(this.torso, new THREE.BoxGeometry(.035, .45, .03), trim, 0, 1.07, .245);
    for (const side of [-1, 1]) {
      part(this.torso, new THREE.SphereGeometry(.025, 6, 5), dark, side * .09, 1.73, .254);
      const leg = new THREE.Group(); leg.position.set(side * .14, .72, 0); this.avatar.add(leg); this.legs.push(leg);
      part(leg, new THREE.CapsuleGeometry(.105, .4, 3, 8), dark, 0, -.29, 0);
      part(leg, new THREE.BoxGeometry(.24, .14, .34), trim, 0, -.65, .065);
      const arm = new THREE.Group(); arm.position.set(side * .32, 1.25, 0); this.torso.add(arm); this.arms.push(arm);
      part(arm, new THREE.CapsuleGeometry(.085, .32, 3, 8), coat, side * .02, -.21, 0);
      part(arm, new THREE.SphereGeometry(.09, 8, 6), skin, side * .02, -.46, .02);
    }
    // A slightly larger illustrated avatar remains readable at neighbourhood scale.
    this.avatar.scale.setScalar(1.6);
    const labelCanvas = document.createElement('canvas'); labelCanvas.width = 128; labelCanvas.height = 64;
    const labelContext = labelCanvas.getContext('2d')!;
    labelContext.fillStyle = '#23443d'; labelContext.beginPath(); labelContext.roundRect(4, 4, 120, 45, 12); labelContext.fill();
    labelContext.fillStyle = '#f7d291'; labelContext.font = 'bold 28px Arial'; labelContext.textAlign = 'center'; labelContext.fillText('ВЫ', 64, 36);
    labelContext.beginPath(); labelContext.moveTo(55, 50); labelContext.lineTo(73, 50); labelContext.lineTo(64, 62); labelContext.fill();
    const labelTexture = new THREE.CanvasTexture(labelCanvas); labelTexture.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture, depthTest: false, depthWrite: false, toneMapped: false }));
    label.position.y = 2.7; label.scale.set(2.5, 1.25, 1); label.renderOrder = 52; this.avatar.add(label);
    this.halo = new THREE.Mesh(new THREE.RingGeometry(.65, .84, 40), new THREE.MeshBasicMaterial({ color: '#ffe5a4', transparent: true, opacity: .9, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.halo.rotation.x = -Math.PI / 2; this.halo.position.y = .07; this.halo.renderOrder = 51; this.avatar.add(this.halo);
    scene.add(this.avatar);
    this.reset(ISO_SPAWN);
  }

  setEnabled(enabled: boolean) { this.avatar.visible = enabled; }
  reset(position: Position) {
    this.yaw = Math.PI / 4;
    this.position.set(position.x, position.y, position.z); this.previous.copy(this.position);
    this.focus.set(position.x - 17, 1, position.z - 18); this.desiredFocus.copy(this.focus);
    this.initialized = true; this.stride = 0; this.phase = 0;
    this.placeCamera();
  }
  resize(width: number, height: number) { this.aspect = width / Math.max(height, 1); this.project(); }
  zoom(delta: number) { this.targetHeight = THREE.MathUtils.clamp(this.targetHeight * Math.exp(delta), 46, 136); }
  rotate(delta: number) {
    if (!Number.isFinite(delta)) return;
    this.yaw = Math.atan2(Math.sin(this.yaw + delta), Math.cos(this.yaw + delta));
    this.placeCamera();
  }
  resetZoom() { this.targetHeight = 92; }
  get height() { return this.targetHeight; }
  private project() {
    const half = this.viewHeight / 2;
    this.camera.left = -half * this.aspect; this.camera.right = half * this.aspect;
    this.camera.top = half; this.camera.bottom = -half; this.camera.updateProjectionMatrix();
  }
  private placeCamera() {
    const radius = Math.SQRT2 * 92;
    this.camera.position.copy(this.focus).add(new THREE.Vector3(Math.sin(this.yaw) * radius, 92, Math.cos(this.yaw) * radius));
    this.camera.lookAt(this.focus); this.camera.updateMatrixWorld();
  }
  update(dt: number, position: Position, previous: Position, alpha: number, playing: boolean, expanded = false) {
    if (!this.initialized) this.reset(position);
    this.position.set(THREE.MathUtils.lerp(previous.x, position.x, alpha), THREE.MathUtils.lerp(previous.y, position.y, alpha), THREE.MathUtils.lerp(previous.z, position.z, alpha));
    const dx = this.position.x - this.previous.x, dz = this.position.z - this.previous.z;
    const distance = Math.hypot(dx, dz), moving = playing && distance > .0005 && distance < 2;
    if (moving) { this.facing = Math.atan2(dx, dz); this.phase += distance * 5; }
    const ease = 1 - Math.exp(-12 * dt);
    this.stride = THREE.MathUtils.lerp(this.stride, moving ? 1 : 0, ease);
    const angle = Math.atan2(Math.sin(this.facing - this.avatar.rotation.y), Math.cos(this.facing - this.avatar.rotation.y));
    this.avatar.rotation.y += angle * ease;
    this.avatar.position.set(this.position.x, this.position.y - .87, this.position.z);
    const swing = Math.sin(this.phase) * .65 * this.stride;
    this.legs.forEach((leg, i) => { leg.rotation.x = (i ? -1 : 1) * swing; });
    this.arms.forEach((arm, i) => { arm.rotation.x = (i ? 1 : -1) * swing * .8; });
    this.torso.position.y = this.reducedMotion ? 0 : Math.abs(Math.sin(this.phase)) * .045 * this.stride;
    this.previous.copy(this.position);
    const targetX = expanded ? this.position.x - 17 : THREE.MathUtils.clamp(this.position.x - 17, -175, -35);
    const targetZ = expanded ? this.position.z - 18 : THREE.MathUtils.clamp(this.position.z - 18, -725, -565);
    // Three-metre deadzone keeps tiny movements and physics settling out of the camera.
    for (const [axis, target] of [['x', targetX], ['z', targetZ]] as const) {
      const difference = target - this.desiredFocus[axis];
      if (Math.abs(difference) > 3) this.desiredFocus[axis] += difference - Math.sign(difference) * 3;
    }
    this.focus.lerp(this.desiredFocus, this.reducedMotion ? 1 : 1 - Math.exp(-5 * dt));
    this.viewHeight = THREE.MathUtils.lerp(this.viewHeight, this.targetHeight, 1 - Math.exp(-10 * dt));
    this.project(); this.placeCamera();
  }
  snapshot() { return { projection: 'orthographic', yaw: this.yaw, cameraPosition: this.camera.position.toArray(), viewHeight: this.viewHeight, zoomTarget: this.targetHeight, focus: this.focus.toArray(), avatarPosition: this.avatar.position.toArray(), avatarVisible: this.avatar.visible, facing: this.avatar.rotation.y, stride: this.stride, phase: this.phase }; }
}
