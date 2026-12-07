import {inDetailedSquare} from './detailed-square';
import { MIRA_FACADES } from './mira-facades.ts';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { decodeCollision } from './geo/collision';
import type { DistrictData } from './geo/types';
import type { SceneChunk, SceneManifest, WalkNavigation } from './geo/scene-types';
import { createUrbanKit, type UrbanProp, type UrbanKind } from './urban-models';
import type {ActivityData} from './activity-motion';
import {installWindowLighting} from './window-lighting';
import {createGroundLighting} from './ground-lighting';
import {installRiverLighting} from './river-lighting';

type Progress = (done: number, total: number) => void;
type Place = { x: number; z: number };
const distance = (bounds: number[], point: Place) => Math.hypot(Math.max(bounds[0] - point.x, 0, point.x - bounds[2]), Math.max(bounds[1] - point.z, 0, point.z - bounds[3]));

export class DistrictScene {
  readonly root = new THREE.Group();
  readonly data: DistrictData;
  readonly manifest: SceneManifest;
  readonly navigation: WalkNavigation;
  readonly activity: ActivityData;
  readonly collision: ReturnType<typeof decodeCollision>;
  private loader = new GLTFLoader();
  private loaded = new Map<string, THREE.Group>();
  private pending = new Map<string, Promise<void>>();
  private queue: (() => void)[] = [];
  private active = 0;
  private materials: Record<string, THREE.MeshStandardMaterial>;
  private sceneUrl = new URL('scene/', document.baseURI);
  private lastUpdate = 0;
  private failure: ((error: unknown) => void) | null = null;
  private urbanKit = createUrbanKit();
  private urbanBuckets = new Map<string,UrbanProp[]>();
  private reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private visualNight={value:0};
  private visualTime={value:0};
  setVisualNight(value:number,time:number){this.visualNight.value=value;this.visualTime.value=time;}

  private constructor(data: DistrictData, manifest: SceneManifest, navigation: WalkNavigation, collision: ReturnType<typeof decodeCollision>, activity:ActivityData) {
    this.data = data; this.manifest = manifest; this.navigation = navigation; this.collision = collision;this.activity=activity;
    this.root.name = 'vladikavkaz-osm-district';
    const material = (name: string, roughness = 0.95) => { const m = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness }); m.name = name; return m; };
    this.materials = Object.fromEntries(['facade', 'roof', 'ground', 'paving', 'boulevard', 'road', 'park', 'bank', 'trunk', 'rail', 'water', 'stone', 'masonry', 'metal', 'glass', 'urban', 'lantern'].map(key => [key, material(key, key === 'water' || key === 'glass' ? 0.4 : 0.95)]));
    this.materials.facade.map = facadeTexture();
    this.materials.masonry.map = brickTexture();
    this.materials.metal.roughness = 0.65;
    this.materials.urban.roughness = 0.84;
    this.materials.lantern.emissive.set('#e7c68a'); this.materials.lantern.emissiveIntensity=.25;
    this.materials.water.normalMap = waterNormalTexture(); this.materials.water.normalScale.set(.3,.4);
    this.materials.water.color.set('#82aeb5');
    installRiverLighting(this.materials.water,this.visualNight,this.visualTime);
    for(const key of ['facade','glass','lantern'] as const)installWindowLighting(this.materials[key],key,this.visualNight);
    const groundLight=createGroundLighting(manifest.urban.street.filter(p=>p.kind==='lamp'),data.bounds,this.visualNight);
    for(const key of ['ground','paving','boulevard','road','park'])groundLight.install(this.materials[key]);
    for(const prop of manifest.urban.street) {
      const key=`${Math.floor(prop.x/manifest.tileSizeMeters)}:${Math.floor(prop.z/manifest.tileSizeMeters)}`;
      if(!this.urbanBuckets.has(key))this.urbanBuckets.set(key,[]); this.urbanBuckets.get(key)!.push(prop);
    }
    this.materials.paving.map = pavingTexture();
    this.materials.boulevard.map = this.materials.paving.map;
    this.materials.boulevard.polygonOffset=true;this.materials.boulevard.polygonOffsetFactor=-.5;this.materials.boulevard.polygonOffsetUnits=-.5;
    ['park', 'road', 'paving', 'rail'].forEach((key, i) => { this.materials[key].polygonOffset = true; this.materials[key].polygonOffsetFactor = -(i + 1); this.materials[key].polygonOffsetUnits = -(i + 1); });
    this.addTrees();
    this.addSigns();
  }

  static async load(onProgress: Progress) {
    const [dataResponse, manifestResponse, navigationResponse,activityResponse] = await Promise.all([
      fetch(new URL('data/district.json', document.baseURI), { cache: 'no-cache' }),
      fetch(new URL('scene/manifest.json', document.baseURI), { cache: 'no-cache' }),
      fetch(new URL('scene/navigation.json', document.baseURI), { cache: 'no-cache' }),
      fetch(new URL('scene/activity.json', document.baseURI), { cache:'no-cache' }),
    ]);
    if (![dataResponse, manifestResponse, navigationResponse,activityResponse].every(response => response.ok)) throw new Error('Prepared district files are missing');
    const bytes = await dataResponse.arrayBuffer();
    const data: DistrictData = JSON.parse(new TextDecoder().decode(bytes));
    const manifest: SceneManifest = await manifestResponse.json(), navigation: WalkNavigation = await navigationResponse.json();
    const activity:ActivityData=await activityResponse.json();
    if(activity.schemaVersion!==1||activity.sourceSha256!==manifest.sourceSha256||activity.collisionSha256!==manifest.collision.sha256)throw new Error('Activity snapshot mismatch');
    if(navigation.tour?.stops.length!==6||navigation.tour.legs.length!==6)throw new Error('Prepared walking tour is missing');
    if (manifest.schemaVersion !== 1 || navigation.schemaVersion !== 1 || data.schemaVersion !== 1 || data.source.sha256 !== manifest.sourceSha256 || navigation.sourceSha256 !== manifest.sourceSha256 || navigation.collisionSha256 !== manifest.collision.sha256) throw new Error('District snapshot mismatch');
    const hash = await sha256(bytes);
    if (hash !== manifest.districtFileSha256) throw new Error('3D assets were built from a different district file');
    const collisionResponse = await fetch(new URL(`${manifest.collision.file}?v=${manifest.collision.sha256.slice(0, 12)}`, new URL('scene/', document.baseURI)));
    if (!collisionResponse.ok) throw new Error('Collision file unavailable');
    const collisionBytes = await collisionResponse.arrayBuffer();
    if (await sha256(collisionBytes) !== manifest.collision.sha256) throw new Error('Collision checksum mismatch');
    const district = new DistrictScene(data, manifest, navigation, decodeCollision(collisionBytes),activity);
    await district.prepareNear(navigation.spawn, onProgress);
    return district;
  }

  addPhysics(world: RAPIER.World) {
    return world.createCollider(RAPIER.ColliderDesc.trimesh(this.collision.positions, this.collision.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES));
  }
  onFailure(handler: (error: unknown) => void) { this.failure = handler; }
  async prepareNear(point: Place, progress: Progress = () => {}) {
    const needed = this.manifest.chunks.filter(chunk => distance(chunk.bounds, point) < 360).sort((a, b) => distance(a.bounds, point) - distance(b.bounds, point));
    let complete = 0; progress(0, needed.length);
    await Promise.all(needed.map(chunk => this.request(chunk).then(() => progress(++complete, needed.length))));
    this.updateVisibility(point);
  }
  tick(point: Place, now: number) {
    if(!this.reduceMotion)this.materials.water.normalMap!.offset.set(now*.000018,now*.00004);
    if (now - this.lastUpdate < 400) return;
    this.lastUpdate = now;
    this.updateVisibility(point);
    const nearby = this.manifest.chunks.filter(chunk => distance(chunk.bounds, point) < 360).sort((a, b) => distance(a.bounds, point) - distance(b.bounds, point));
    for (const chunk of nearby) void this.request(chunk).catch(error => this.failure?.(error));
  }
  readyAt(point: Place) { return this.loaded.has(`${Math.floor(point.x / this.manifest.tileSizeMeters)}:${Math.floor(point.z / this.manifest.tileSizeMeters)}`); }
  get loadedChunks() { return this.loaded.size; }
  get visibleChunks() { return [...this.loaded.values()].filter(group => group.visible).length; }
  get visibleStreetProps() { return [...this.loaded].reduce((sum,[id,group])=>sum+(group.visible?(this.urbanBuckets.get(id)?.length??0):0),0); }
  get streetInstanceCount() {
    let count=0;
    for(const group of this.loaded.values())if(group.visible)group.traverse(object=>{
      if(object instanceof THREE.InstancedMesh&&object.name.startsWith('street-')&&object.material!==this.materials.lantern)count+=object.count;
    });
    return count;
  }
  get waterOffset() { const p=this.materials.water.normalMap!.offset;return{x:p.x,y:p.y}; }
  private updateVisibility(point: Place) { for (const chunk of this.manifest.chunks) { const group = this.loaded.get(chunk.id); if (group) group.visible = distance(chunk.bounds, point) < 365; } }
  private request(chunk: SceneChunk): Promise<void> {
    if (this.loaded.has(chunk.id)) return Promise.resolve();
    if (this.pending.has(chunk.id)) return this.pending.get(chunk.id)!;
    const promise = new Promise<void>((resolve, reject) => {
      this.queue.push(() => {
        this.active++;
        this.loader.loadAsync(new URL(`${chunk.file}?v=${chunk.sha256.slice(0, 12)}`, this.sceneUrl).href).then(async gltf => {
          const group = gltf.scene;
          group.traverse(object => {
            if (!(object instanceof THREE.Mesh)) return;
            const original = object.material as THREE.Material;
            const key = original.name;
            object.material = this.materials[key] ?? this.materials.ground;
            object.castShadow = ['facade', 'roof', 'bank', 'trunk', 'stone', 'masonry', 'metal'].includes(key);
            object.receiveShadow = key !== 'water';
            original.dispose();
          });
          // Attach these models to the same streamed sector as their source footprint.
          // Preserve their authored materials; sector materials only apply above.
          const facades = MIRA_FACADES.filter(item => item.chunk === chunk.id);
          const models = await Promise.all(facades.map(item => this.loader.loadAsync(new URL(`models/${item.file}`, document.baseURI).href)));
          models.forEach((model, index) => {
            const spec = facades[index], root = model.scene;
            root.name = `photo-facade-${spec.id}`; root.position.set(spec.position[0], spec.position[1], spec.position[2]);
            root.traverse(object => { if (object instanceof THREE.Mesh) { object.castShadow = true; object.receiveShadow = true; } });
            group.add(root);
          });
          this.addUrban(group,chunk.id);
          group.visible = false; this.root.add(group); this.loaded.set(chunk.id, group); resolve();
        }).catch(reject).finally(() => { this.active--; this.pump(); });
      });
      this.pump();
    });
    this.pending.set(chunk.id, promise);
    return promise;
  }
  private pump() { while (this.active < 3 && this.queue.length) this.queue.shift()!(); }
  private addUrban(group:THREE.Group,id:string) {
    const props=this.urbanBuckets.get(id)??[], temp=new THREE.Object3D();
    for(const kind of Object.keys(this.urbanKit) as UrbanKind[]) {
      const items=props.filter(p=>p.kind===kind); if(!items.length)continue;
      for(const part of this.urbanKit[kind]) {
        const mesh=new THREE.InstancedMesh(part.geometry,this.materials[part.material],items.length);
        items.forEach((p,i)=>{temp.position.set(p.x,.015,p.z);temp.rotation.set(0,p.yaw,0);temp.scale.set(p.kind==='railing'?(p.length??3)/3:1,1,1);temp.updateMatrix();mesh.setMatrixAt(i,temp.matrix);});
        mesh.computeBoundingSphere();mesh.castShadow=part.material!=='lantern';mesh.receiveShadow=true;mesh.name=`street-${kind}-${id}`;group.add(mesh);
      }
    }
  }
  private addTrees() {
    const trees = this.manifest.decorations.trees.filter(t=>!inDetailedSquare(t.x,t.z)), count = trees.length * 3;
    const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), count);
    const temp = new THREE.Object3D(), colors = ['#859e69', '#91a975', '#78966a', '#a3b982'];
    trees.forEach((tree, index) => {
      for (let part = 0; part < 3; part++) {
        temp.position.set(tree.x + (part - 1) * 0.9 * tree.size, (part === 1 ? 5.3 : 4.5) * tree.size, tree.z + (part - 1) * 0.7 * tree.size);
        temp.scale.set(1.65 * tree.size, 1.8 * tree.size, 1.65 * tree.size); temp.rotation.y = index * 0.71; temp.updateMatrix();
        leaves.setMatrixAt(index * 3 + part, temp.matrix); leaves.setColorAt(index * 3 + part, new THREE.Color(colors[index % colors.length]));
      }
    });
    leaves.computeBoundingSphere(); leaves.castShadow = true; leaves.receiveShadow = true; leaves.name = 'procedural-park-canopies'; this.root.add(leaves);
  }
  private addSigns() {
    for (const landmark of this.manifest.landmarks.filter(l => ['imperial','museum'].includes(l.id))) {
      const [a,b]=landmark.front, length=Math.hypot(b[0]-a[0],b[1]-a[1]), t=[(b[0]-a[0])/length,(b[1]-a[1])/length];
      // Both Mira fronts face east; text sits just above the ground-storey windows.
      const n=[t[1],-t[0]], u=landmark.id==='imperial'?length*.23:length*.18;
      const canvas=document.createElement('canvas'); canvas.width=1024; canvas.height=128;
      const ctx=canvas.getContext('2d')!; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillStyle=landmark.id==='imperial'?'#fff3d9':'#cfcca8'; ctx.font=landmark.id==='imperial'?'bold 92px Georgia':'bold 58px Arial';
      ctx.fillText(landmark.id==='imperial'?'Империал':'НАЦИОНАЛЬНЫЙ МУЗЕЙ',512,64);
      const texture=new THREE.CanvasTexture(canvas); texture.colorSpace=THREE.SRGBColorSpace; texture.anisotropy=4;
      const sign=new THREE.Mesh(new THREE.PlaneGeometry(landmark.id==='imperial'?7.4:3.5,landmark.id==='imperial'?0.92:0.44),new THREE.MeshBasicMaterial({map:texture,transparent:true,alphaTest:.05,depthWrite:false}));
      sign.position.set(a[0]+t[0]*u+n[0]*.38,landmark.id==='imperial'?4.2:4.25,a[1]+t[1]*u+n[1]*.38); sign.rotation.y=Math.atan2(n[0],n[1]); sign.name=`sign-${landmark.id}`; this.root.add(sign);
    }
  }
}

async function sha256(buffer: ArrayBuffer) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))].map(value => value.toString(16).padStart(2, '0')).join(''); }
function baseTexture(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.anisotropy = 4; return texture;
}
function facadeTexture() {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 128;
  const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#f5f1e8'; ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = '#d1cbbf'; ctx.fillRect(0, 0, 256, 5); ctx.fillStyle = '#fff9e8'; ctx.fillRect(0, 5, 256, 4);
  for (const x of [39, 167]) {
    ctx.fillStyle = '#fffbea'; ctx.fillRect(x - 5, 27, 56, 78);
    ctx.fillStyle = '#526871'; ctx.fillRect(x, 32, 46, 65);
    ctx.fillStyle = '#8b9b9b'; ctx.fillRect(x + 3, 35, 18, 27);
    ctx.fillStyle = '#dbd8ca'; ctx.fillRect(x + 21, 32, 4, 65); ctx.fillRect(x, 64, 46, 4);
    ctx.fillStyle = '#b8b4a5'; ctx.fillRect(x - 8, 105, 62, 4); ctx.fillStyle = '#fff9e8'; ctx.fillRect(x - 8, 101, 62, 4);
  }
  return baseTexture(canvas);
}
function pavingTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#bab9b1'; ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 32; row++) for (let col = -1; col < 16; col++) {
    const tone = 220 + ((row * 13 + col * 19 + 97) % 25); ctx.fillStyle = `rgb(${tone},${tone},${tone - 4})`; ctx.fillRect(col * 16 + (row % 2) * 8 + 0.7, row * 8 + 0.7, 14.6, 6.6);
  }
  return baseTexture(canvas);
}

function brickTexture() {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 256;
  const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#bdbbb0'; ctx.fillRect(0,0,512,256);
  for (let row = 0; row < 16; row++) for (let col = -1; col < 16; col++) {
    const tone = 223 + ((row * 11 + col * 17 + 67) % 27); ctx.fillStyle = `rgb(${tone},${tone},${tone-3})`;
    ctx.fillRect(col*32+(row%2)*16+1,row*16+1,30,14);
  }
  return baseTexture(canvas);
}

function waterNormalTexture() {
  const size=128, data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
    const u=x/size*Math.PI*2,v=y/size*Math.PI*2;
    const nx=Math.sin(u*5+v*7)*.22+Math.sin(u*11-v*3)*.1,ny=Math.cos(u*5+v*7)*.19+Math.sin(v*13)*.08;
    const length=Math.hypot(nx,ny,1),i=(y*size+x)*4;
    data[i]=Math.round((nx/length*.5+.5)*255);data[i+1]=Math.round((ny/length*.5+.5)*255);data[i+2]=Math.round((1/length*.5+.5)*255);data[i+3]=255;
  }
  const texture=new THREE.DataTexture(data,size,size);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;return texture;
}
