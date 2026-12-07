import { HISTORICAL_PLACES, withHistoricalContext } from './historical-places.ts';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { DistrictScene } from './district-scene';
import { Minimap } from './minimap';
import { TourProgress, TourStore } from './tour';
import { TourView } from './tour-view';
import {CityActivity} from './city-activity';
import {tramDoorOpening,TRAM_DOOR_SECONDS} from './activity-motion';
import {createTramTransfer,tramTransferPosition} from './tram-transfer';
import {createTouch3D} from './touch-3d';
import {Npc3D} from './npc-3d';
import './touch-3d.css';
import type {TramTransfer} from './tram-transfer';
import { EYE_OFFSET, FIXED_STEP, Player } from './player';
import type { WalkPoi } from './geo/scene-types';
import './style.css';
import './tour.css';
import './activity.css';
import './overview-link.css';
import {walkStart} from './overview-navigation';

import {WalkSettingsStore,qualityProfile} from './walk-settings';
import {SettingsView} from './settings-view';
import {CityAudio} from './city-audio';
import {AudioWorld} from './audio-world';
import './settings.css';
import {CityVisuals} from './city-visuals';
import {isVisualMode,nextVisualMode} from './visual-model';
import type {VisualMode} from './visual-model';
import './visual.css';
import {Adventure} from './adventure';
import {DetailedSquare,LENIN_VIEW} from './detailed-square';
import { ImportedModels } from './imported-models.ts';
import { ImportedPoints } from './imported-points.ts';
import { IsometricView, ISO_SPAWN, ISO_BOUNDS } from './isometric';
import './isometric.css';

type State = 'loading' | 'ready' | 'playing' | 'paused' | 'card' | 'story' | 'asset' | 'error';
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = element<HTMLCanvasElement>('world'), menu = element('menu'), button = element<HTMLButtonElement>('start');
const label = element('start-label'), notice = element('notice'), diagnostics = element<HTMLOutputElement>('diagnostics');
let state: State = 'loading'; document.body.dataset.state = state;
let fatalHandler: (() => void) | null = null;
function fail(error: unknown) {
  if (state === 'error') return;
  fatalHandler?.(); state = 'error'; document.body.dataset.state = state; menu.hidden = false;
  element('menu-title').innerHTML = 'Не получилось<br />открыть город<span>.</span>';
  element('menu-description').textContent = 'Обнови страницу, чтобы повторить загрузку. Для прогулки нужен браузер с WebGL 2.';
  label.textContent = 'Повторить загрузку'; button.disabled = false; button.onclick = () => location.reload();
  notice.textContent = 'Снимок карты и файлы района должны загружаться вместе.';
  console.error('District initialization failed:', error);
}
void start().catch(fail);

async function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#bed5dc'); scene.fog = new THREE.Fog('#bed5dc', 170, 340);
  const camera = new THREE.PerspectiveCamera(68, 1, 0.2, 1400); camera.rotation.order = 'YXZ';
  const iso = new IsometricView(scene);
  let isometric = false;
  // The public entry point always opens the rotating-camera square walk.
  const requestedIso = true;
  const ambient=new THREE.HemisphereLight('#e1eff2', '#a59d82', 2.0);scene.add(ambient);
  const sun = new THREE.DirectionalLight('#fff0d0', 2.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -95; sun.shadow.camera.right = sun.shadow.camera.top = 95;
  sun.shadow.camera.near = 0.5; sun.shadow.camera.far = 230; sun.shadow.normalBias = 0.08; sun.shadow.bias = -0.0001;
  scene.add(sun, sun.target);
  const resize = () => { const width = canvas.clientWidth, height = canvas.clientHeight; renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); iso.resize(width,height); };
  window.addEventListener('resize', resize); resize();
  const districtPromise = DistrictScene.load((done, total) => { label.textContent = 'Готовим кварталы…'; notice.textContent = `Загружаем центр города · ${done} из ${total} секторов рядом с площадью`; });
  const [district] = await Promise.all([districtPromise, RAPIER.init()]); scene.add(district.root);
  const world = new RAPIER.World({ x: 0, y: -18, z: 0 }); world.timestep = FIXED_STEP; district.addPhysics(world);
  const detailedSquare=new DetailedSquare(district.data,district.manifest,scene);detailedSquare.addPhysics(world);
  label.textContent='Открываем «Александровский»…';
  const importedModels=await ImportedModels.load(scene,world);
  const player = new Player(world, district.navigation.spawn);
  const controls = new PointerLockControls(camera, canvas); controls.pointerSpeed = 0.7; controls.minPolarAngle = 0.18; controls.maxPolarAngle = Math.PI - 0.18;
  const minimap = new Minimap(element<HTMLCanvasElement>('mini-map-canvas'), district.data);
  let storage:Storage|null=null;try{storage=window.localStorage;}catch{/* In-memory progress remains playable. */}
  const settings=new WalkSettingsStore(storage),audio=new CityAudio(new AudioWorld(district.data),settings.value);
  // Keep progress from the other experiences intact while they are not exposed.
  const tour=new TourProgress(district.navigation.tour,new TourStore(requestedIso ? null : storage)),tourView=new TourView(tour,scene);
  const card=element<HTMLDialogElement>('place-card');
  const pressed = new Set<string>(); let accumulator = 0, lastTime = performance.now(), frameTime = 16.7, simulationSteps = 0, lastHud = 0;
  let touch:ReturnType<typeof createTouch3D>|undefined;
  let poiBusy = false, activePoi = 'square', toastTimer = 0;
  let story:Adventure|undefined;
  let npc:Npc3D|undefined;
  let importedPoints:ImportedPoints|undefined;
  const poiButtons = new Map<string, HTMLButtonElement>();
  const landmarkSelect = element<HTMLSelectElement>('landmark-select');
  const toast = (message: string) => { element('toast').textContent = message; element('toast').hidden = false; window.clearTimeout(toastTimer); toastTimer = window.setTimeout(() => { element('toast').hidden = true; }, 3200); };
  if(tour.active) {
    const checkpoint=tour.count?tour.checkpoint:null;
    if(checkpoint){label.textContent='Восстанавливаем маршрут…';await district.prepareNear(checkpoint.position);player.teleport(checkpoint.position);audio.resetSteps();activePoi=checkpoint.id;}
    camera.rotation.set(checkpoint?.pitch??.12,checkpoint?.yaw??-1.65,0);
  }
  const cityLife=new CityActivity(world,district.activity,scene),activityReady=district.readyAt.bind(district);
  const requestedStart=requestedIso ? null : walkStart(location.search);
  if(requestedStart){const poi=district.navigation.pois.find(p=>p.id===requestedStart)!;tour.disable();await district.prepareNear(poi.position);cityLife.relocatePlayer(poi.position);player.teleport(poi.position);audio.resetSteps();camera.rotation.set(poi.pitch??0,poi.yaw,0);activePoi=poi.id;}
  const lifeToggle=element<HTMLInputElement>('city-life-toggle');lifeToggle.checked=!matchMedia('(prefers-reduced-motion: reduce)').matches;lifeToggle.disabled=false;
  cityLife.setEnabled(lifeToggle.checked,player.current);
  lifeToggle.addEventListener('change',()=>cityLife.setEnabled(lifeToggle.checked,player.current));
  const visuals=new CityVisuals(renderer,scene,camera,ambient,sun,district);
  function setViewMode(enabled:boolean) {
    isometric=enabled;document.body.dataset.view=enabled?'isometric':'first-person';
    story?.setIsometric(enabled);
    iso.setEnabled(enabled);controls.enabled=!enabled;
    visuals.setCamera(enabled?iso.camera:camera);importedPoints?.setCamera(enabled?iso.camera:camera,enabled);
    element('iso-hud').hidden=!enabled||state!=='playing';
    element('camera-control-key').textContent=enabled?'Колесо':'Мышь';
    element('camera-control-description').textContent=enabled?'масштаб':'осмотреться';
    element('episode-title').innerHTML=enabled?'Знакомый город.<br/>Новый ракурс.':'Архитектура<br/>на уровне глаз.';
  }
  function resume() {
    audio.gesture();pressed.clear();lastTime=performance.now();
    if(isometric){setState('playing');(document.activeElement as HTMLElement|null)?.blur();canvas.focus();}
    else controls.lock();
  }
  const visualButtons=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-visual-mode]'));
  const chooseVisual=(mode:VisualMode)=>{visuals.setMode(mode);visualButtons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.visualMode===mode)));element('visual-mode-label').textContent=mode==='day'?'ДЕНЬ':mode==='sunset'?'ЗАКАТ':'НОЧЬ';};
  visualButtons.forEach(b=>b.addEventListener('click',()=>{if(isVisualMode(b.dataset.visualMode))chooseVisual(b.dataset.visualMode);}));chooseVisual('day');
  const resizeVisual=()=>visuals.resize(canvas.clientWidth,canvas.clientHeight);window.addEventListener('resize',resizeVisual);resizeVisual();
  let appliedQuality='';
  const applySettings=()=>{
    controls.pointerSpeed=.7*settings.value.sensitivity;audio.applySettings(settings.value);
    if(appliedQuality!==settings.value.quality){appliedQuality=settings.value.quality;const profile=qualityProfile(settings.value.quality,devicePixelRatio);
      if(matchMedia('(pointer: coarse)').matches&&settings.value.quality==='balanced'){profile.pixelRatio=Math.min(profile.pixelRatio,1);profile.shadowSize=Math.min(profile.shadowSize,1024);}
      renderer.setPixelRatio(profile.pixelRatio);renderer.shadowMap.enabled=profile.shadows;
      const size=Math.min(profile.shadowSize,renderer.capabilities.maxTextureSize);if(sun.shadow.mapSize.x!==size){sun.shadow.map?.dispose();sun.shadow.map=null;sun.shadow.mapSize.set(size,size);}
      scene.traverse(object=>{if(object instanceof THREE.Mesh)for(const material of Array.isArray(object.material)?object.material:[object.material])material.needsUpdate=true;});resize();visuals.setQuality(settings.value.quality);resizeVisual();
    }
  };
  settings.subscribe(applySettings);applySettings();
  const settingsView=new SettingsView(settings,audio,()=>openSettings());
  const audioTram=cityLife.simulation.actors.find(actor=>actor.spec.kind==='tram')!;
  player.setTramCollider(audioTram.collider);
  let tramPassenger=false, tramExitSide=1, expandedWalk=false, boardedStop='', exitRequested=false;
  let tramTransfer:TramTransfer|null=null,tramDoor:number|undefined;
  const tramButton=element<HTMLButtonElement>('tram-interact');
  const tramDoorsOpen=()=>tramDoorOpening(audioTram.motion.currentStop,audioTram.motion.waiting)>=.98;
  function tramNearby() {
    if(!isometric||!cityLife.simulation.enabled||!cityLife.simulation.tramEnabled||audioTram.suppressed||!audioTram.motion.currentStop)return false;
    const dx=player.current.x-audioTram.pose.x,dz=player.current.z-audioTram.pose.z,yaw=audioTram.pose.yaw;
    const side=dx*Math.cos(yaw)-dz*Math.sin(yaw),along=dx*Math.sin(yaw)+dz*Math.cos(yaw);
    return Math.abs(side)<4.5&&Math.abs(along)<7;
  }
  function leaveTram() {
    if(tramTransfer)return true;
    exitRequested=false;pressed.clear();
    tramTransfer=createTramTransfer('exit',audioTram.pose,player.current,tramExitSide,tramDoor);
    audioTram.motion.waiting=Math.max(audioTram.motion.waiting,5);
    player.teleport(tramTransferPosition(tramTransfer));iso.setEnabled(true);audio.resetSteps();
    return true;
  }
  function interactTram() {
    if(state!=='playing'||!isometric)return false;
    if(tramTransfer)return true;
    const p=audioTram.pose;
    if(tramPassenger){
      if(audioTram.motion.currentStop&&audioTram.motion.currentStop.id!==boardedStop&&tramDoorsOpen())return leaveTram();
      exitRequested=true;toast(audioTram.motion.currentStop&&audioTram.motion.currentStop.id!==boardedStop&&audioTram.motion.waiting>=TRAM_DOOR_SECONDS?'Дождитесь открытия дверей':'Выйдете на следующей остановке');return true;
    }
    if(!tramNearby())return false;
    if(!tramDoorsOpen()){toast(audioTram.motion.waiting<TRAM_DOOR_SECONDS?'Двери закрываются. Дождитесь следующего трамвая.':'Дождитесь открытия дверей');return true;}
    const dx=player.current.x-p.x,dz=player.current.z-p.z;
    tramExitSide=(dx*Math.cos(p.yaw)-dz*Math.sin(p.yaw))<0?-1:1;
    tramPassenger=true;boardedStop=audioTram.motion.currentStop!.id;exitRequested=false;expandedWalk=true;pressed.clear();touch?.reset();player.stop();player.collider.setEnabled(false);lifeToggle.disabled=true;
    tramTransfer=createTramTransfer('board',p,player.current,tramExitSide);tramDoor=tramTransfer.door;
    audioTram.motion.waiting=Math.max(audioTram.motion.waiting,5);
    audio.resetSteps();return true;
  }
  tramButton.addEventListener('click',()=>{interactTram();canvas.focus();});
  function openSettings(){if(['ready','paused','playing'].includes(state)){pause();settingsView.show();}}

  function setState(next: State) {
    state = next; document.body.dataset.state = next;
    const active = next === 'playing'; menu.hidden = active||next==='card'||next==='story'||next==='asset';tourView.setPlaying(active&&!story?.active);
    if(!active)importedPoints?.hide();else importedPoints?.update(player.current,!story?.active&&!tour.active);
    audio.setPlaying(active);
    for (const id of ['location', 'crosshair', 'walk-hint', 'minimap','visual-hud']) element(id).hidden = !active;
    element('iso-hud').hidden=!active||!isometric;
    if (!active) { pressed.clear();touch?.reset();player.stop(); accumulator = 0; }
    if(!active){const nearest=district.navigation.pois.reduce((a,b)=>Math.hypot(a.position.x-player.current.x,a.position.z-player.current.z)<Math.hypot(b.position.x-player.current.x,b.position.z-player.current.z)?a:b);element<HTMLAnchorElement>('photo-overview').href='./map.html';void nearest;}
    if (next === 'paused') {
      element('menu-title').innerHTML = 'Город подождёт<span>.</span>';
      element('menu-description').innerHTML = isometric?(document.documentElement.classList.contains('touch-ui')?'Продолжи прогулку по площади и проспекту.':'Продолжи изометрическую прогулку.<br />Колесо мыши меняет масштаб, WASD — движение.'):'Продолжи прогулку или выбери другую точку.<br />Площадь, проспект, парк и Терек связаны улицами.';
      label.textContent = 'Продолжить прогулку'; notice.textContent = isometric?(document.documentElement.classList.contains('touch-ui')?'Нажмите «Продолжить прогулку», чтобы вернуться в город.':'Esc — пауза · R — вернуться на площадь'):'Esc освобождает мышь и останавливает движение';
    }
    applyStartLabel();
    if(next==='paused'||next==='ready')button.focus({preventScroll:true});
  }
  function pause() { pressed.clear(); player.stop();audio.cancelPreview(); if (controls.isLocked) controls.unlock(); if (state === 'playing') setState('paused');else audio.setPlaying(false); }
  fatalHandler = ()=>{pause();if(card.open)card.close();importedPoints?.hide();}; district.onFailure(fail);
  controls.addEventListener('lock', () => { if (state !== 'error') { lastTime = performance.now(); setState('playing'); } });
  controls.addEventListener('unlock', () => { if (state === 'playing') setState('paused'); });
  document.addEventListener('pointerlockerror', () => { notice.textContent = 'Захват мыши недоступен. Открой прогулку в отдельной вкладке Chrome или Edge и нажми кнопку ещё раз.'; });
  button.onclick = () => { if (!poiBusy && state !== 'error') {if(state==='ready'&&!isometric)story?.disable();resume();} };

  function applyStartLabel() {
    if(poiBusy||state==='loading'||state==='error')return;
    if(isometric){label.textContent=state==='paused'?'Продолжить прогулку':'Начать прогулку';return;}
    label.textContent=tour.active&&!tour.complete?(tour.count?'Продолжить маршрут':'Начать маршрут'):state==='paused'?'Продолжить прогулку':activePoi===LENIN_VIEW.id?'Выйти на площадь':'Начать прогулку';
  }
  function travelBusy(value:boolean) {
    poiBusy=value;button.disabled=value;landmarkSelect.disabled=value;poiButtons.forEach(b=>{b.disabled=value;});
    element<HTMLButtonElement>('tour-toggle').disabled=value;element<HTMLButtonElement>('tour-restart').disabled=value;
    element<HTMLButtonElement>('iso-start').disabled=value;
  }
  const updateTour=()=>{if(story?.active)return;minimap.setTourRoute(tour.active?tour.leg?.points??null:null,tour.active?tour.current?.position??null:null);applyStartLabel();};
  tour.onChange(updateTour);updateTour();
  story=new Adventure(district,scene,world,requestedIso ? null : storage,{
    async travel(position,yaw){
      pause();setViewMode(false);travelBusy(true);
      try { await district.prepareNear(position);cityLife.relocatePlayer(position);player.teleport(position);audio.resetSteps();camera.rotation.set(.02,yaw,0);accumulator=0;activePoi='museum'; }
      finally {travelBusy(false);}
      resume();
    },
    modal(){setState('story');controls.unlock();},
    close(continuePlaying){setState('paused');if(continuePlaying)resume();},
    beginRide(){player.stop();player.collider.setEnabled(false);camera.rotation.set(.025,story!.rideYaw,0);audio.resetSteps();},
    endRide(position,yaw){player.collider.setEnabled(true);cityLife.relocatePlayer(position);player.teleport(position);audio.resetSteps();camera.rotation.set(.02,yaw,0);accumulator=0;},
    route(points,target){minimap.setTourRoute(points,target);},
    changed(active){cityLife.setTramEnabled(!active);if(active&&tour.active)tour.disable();},
    toast,
  });
  if(!requestedIso&&!walkStart(location.search)&&!tour.active){
    await district.prepareNear(LENIN_VIEW.position);player.teleport(LENIN_VIEW.position);cityLife.relocatePlayer(LENIN_VIEW.position);camera.rotation.set(LENIN_VIEW.pitch??0,LENIN_VIEW.yaw,0);activePoi=LENIN_VIEW.id;
  }
  importedPoints=new ImportedPoints([...withHistoricalContext(importedModels.points), ...HISTORICAL_PLACES],scene,camera,{
    open(){setState('asset');controls.unlock();},
    close(continuePlaying){setState('paused');if(continuePlaying)resume();},
  });
  npc=new Npc3D(district.activity.routes.find(route=>route.id==='mira')!,scene,world,{
    open(){setState('story');controls.unlock();},
    close(){setState('paused');resume();},
  });
  canvas.tabIndex=0;
  async function enterIsometric() {
    if(poiBusy||!['ready','paused','playing'].includes(state))return;
    pause();story?.disable();tour.disable();travelBusy(true);
    try {
      await district.prepareNear(ISO_SPAWN);cityLife.relocatePlayer(ISO_SPAWN);player.teleport(ISO_SPAWN);audio.resetSteps();accumulator=0;
      activePoi=LENIN_VIEW.id;iso.reset(ISO_SPAWN);iso.resetZoom();setViewMode(true);resume();
      toast('Вы — путешественник в золотистой куртке. WASD — идти, колесо — масштаб.');
    } catch(error){fail(error);} finally{if(document.body.dataset.state!=='error')travelBusy(false);}
  }
  element('iso-start').addEventListener('click',()=>{void enterIsometric();});
  element('iso-pause').addEventListener('click',pause);
  element('iso-first-person').addEventListener('click',()=>{pause();setViewMode(false);camera.rotation.set(.02,iso.yaw,0);resume();});
  element('iso-zoom-in').addEventListener('click',()=>iso.zoom(-.18));
  element('iso-zoom-out').addEventListener('click',()=>iso.zoom(.18));
  element('iso-orbit-left').addEventListener('click',()=>iso.rotate(-Math.PI/8));
  element('iso-orbit-right').addEventListener('click',()=>iso.rotate(Math.PI/8));
  const orbitDrag=element<HTMLButtonElement>('iso-orbit-drag');let orbitPointer:number|null=null,orbitX=0;
  orbitDrag.addEventListener('pointerdown',event=>{if(!isometric||state!=='playing')return;orbitPointer=event.pointerId;orbitX=event.clientX;orbitDrag.setPointerCapture(event.pointerId);event.preventDefault();});
  orbitDrag.addEventListener('pointermove',event=>{if(event.pointerId!==orbitPointer)return;const dx=event.clientX-orbitX;orbitX=event.clientX;iso.rotate(dx*.012);});
  const endOrbit=(event:PointerEvent)=>{if(event.pointerId===orbitPointer)orbitPointer=null;};
  orbitDrag.addEventListener('pointerup',endOrbit);orbitDrag.addEventListener('pointercancel',endOrbit);orbitDrag.addEventListener('lostpointercapture',endOrbit);
  element('iso-reset').addEventListener('click',()=>{
    if(state!=='playing')return;if(tramPassenger){tramPassenger=false;tramTransfer=null;exitRequested=false;player.collider.setEnabled(true);iso.setEnabled(true);lifeToggle.disabled=false;}player.teleport(ISO_SPAWN);cityLife.relocatePlayer(ISO_SPAWN);audio.resetSteps();iso.reset(ISO_SPAWN);accumulator=0;pressed.clear();
  });
  canvas.addEventListener('wheel',event=>{if(isometric&&state==='playing'){event.preventDefault();iso.zoom(THREE.MathUtils.clamp(event.deltaY,-150,150)*.0015);}},{passive:false});
  if(requestedIso){
    story.disable();tour.disable();await district.prepareNear(ISO_SPAWN);player.teleport(ISO_SPAWN);cityLife.relocatePlayer(ISO_SPAWN);iso.reset(ISO_SPAWN);setViewMode(true);
    element('menu-title').innerHTML='Площадь Ленина.<br/>Прогулка по городу<span>.</span>';
    element('menu-description').textContent='Пройдитесь по площади с персонажем: «Александровский», памятник и проспект Мира — в одном кадре.';
  }

  async function chooseTour(restart=false) {
    if(poiBusy||!['ready','paused'].includes(state))return;
    setViewMode(false);
    story?.disable();
    if(tour.active&&!restart){tour.disable();notice.textContent='Свободная прогулка. Отметки маршрута сохранены.';button.focus({preventScroll:true});return;}
    travelBusy(true);label.textContent='Готовим маршрут…';
    try {
      if(restart)tour.restart();else tour.enable();
      const checkpoint=tour.count?tour.checkpoint:null,position=checkpoint?.position??district.navigation.spawn;
      await district.prepareNear(position);cityLife.relocatePlayer(position);player.teleport(position);audio.resetSteps();camera.rotation.set(checkpoint?.pitch??.12,checkpoint?.yaw??-1.65,0);accumulator=0;activePoi=checkpoint?.id??'square';
      landmarkSelect.value='';poiButtons.forEach((b,id)=>b.setAttribute('aria-pressed',String(id===activePoi)));
      notice.textContent=tour.complete?'Все остановки уже найдены. Можно продолжить прогулку.':`Маршрут готов · следующая остановка: ${tour.current!.title}.`;
    }catch(error){fail(error);}finally{if(document.body.dataset.state!=='error'){travelBusy(false);applyStartLabel();button.focus({preventScroll:true});}}
  }
  element('tour-toggle').addEventListener('click',()=>{void chooseTour();});
  element('tour-restart').addEventListener('click',()=>{void chooseTour(true);});
  function closeCard(continuePlaying:boolean) {
    if(state!=='card')return;card.close();setState('paused');
    if(continuePlaying)resume();
  }
  element('place-card-continue').addEventListener('click',()=>closeCard(true));
  element('place-card-menu').addEventListener('click',()=>closeCard(false));
  card.addEventListener('cancel',event=>{event.preventDefault();closeCard(false);});

  async function selectPoi(poi: WalkPoi) {
    if (poiBusy || !['ready','paused'].includes(state)) return;
    setViewMode(false);
    story?.disable();travelBusy(true);if(tour.active)tour.disable();label.textContent = 'Готовим место…';
    try {
      await district.prepareNear(poi.position);
      cityLife.relocatePlayer(poi.position);player.teleport(poi.position);audio.resetSteps(); camera.rotation.set(poi.pitch ?? 0, poi.yaw, 0); accumulator = 0; activePoi = poi.id;
      landmarkSelect.value = district.navigation.landmarkViews.some(l => l.id === poi.id) ? poi.id : '';
      poiButtons.forEach((b, id) => b.setAttribute('aria-pressed', String(id === poi.id)));
      notice.textContent = `Точка старта: ${poi.label}. Нажми кнопку прогулки.`;
      label.textContent = state === 'paused' ? 'Продолжить прогулку' : 'Начать прогулку';
    } catch (error) { fail(error); }
    finally { if(document.body.dataset.state!=='error'){travelBusy(false);applyStartLabel();} }
  }
  for (const poi of [LENIN_VIEW,...importedModels.views,...district.navigation.pois]) {
    const item = document.createElement('button'); item.type = 'button'; item.textContent = poi.label; item.setAttribute('aria-pressed', String(poi.id === activePoi)); item.addEventListener('click', () => { void selectPoi(poi); });
    element('poi-list').append(item); poiButtons.set(poi.id, item);
  }
  const showcaseButton=element<HTMLButtonElement>('visual-showcase');showcaseButton.hidden=requestedIso;showcaseButton.disabled=false;showcaseButton.addEventListener('click',()=>{void selectPoi(district.navigation.pois.find(p=>p.id==='mira')!);});
  for (const poi of district.navigation.landmarkViews) { const option = document.createElement('option'); option.value = poi.id; option.textContent = poi.label; landmarkSelect.append(option); }
  landmarkSelect.disabled = false;
  landmarkSelect.addEventListener('change', () => { const poi = district.navigation.landmarkViews.find(l => l.id === landmarkSelect.value); if (poi) void selectPoi(poi); });
  function performAction(){
    if(state!=='playing')return;
    if(interactTram())return;if(npc?.interact())return;if(story?.interact(player.current))return;
    if(!story?.active&&!tour.active&&importedPoints?.interact(player.current))return;
    const stop=tour.visit(player.current,true);
    if(stop){element('toast').hidden=true;setState('card');controls.unlock();tourView.fillCard(stop);card.showModal();element('place-card-continue').focus();}
    else if(tour.active&&!tour.complete)toast('Подойди к отмеченной точке маршрута');
  }
  touch=createTouch3D(()=>state==='playing'&&isometric,()=>!tramPassenger&&!tramTransfer,performAction);
  window.addEventListener('keydown', event => {
    if(settingsView.dialog.open)return;
    if(event.code==='KeyT'&&!event.repeat&&state!=='card'&&state!=='story'&&state!=='asset'){event.preventDefault();chooseVisual(nextVisualMode(visuals.mode));return;}
    if(event.code==='KeyO'&&!event.repeat){event.preventDefault();openSettings();return;}
    if(state==='card'||state==='story'||state==='asset')return;
    if (event.code === 'Escape' && state === 'playing') { event.preventDefault(); pause(); return; }
    if (event.code === 'F3') { event.preventDefault(); diagnostics.hidden = !diagnostics.hidden; }
    if (state !== 'playing') return;
    if(event.code==='KeyE'&&!event.repeat) {
      event.preventDefault();performAction();return;
    }
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    pressed.add(event.code);
    if (event.code === 'KeyR' && !event.repeat) {
      if(isometric){element('iso-reset').click();toast('Вернулись на площадь Ленина');return;}
      if(story?.active){void story.recover().catch(fail);return;}
      pressed.clear();
      const checkpoint = [LENIN_VIEW,...importedModels.views,...district.navigation.pois,...district.navigation.landmarkViews].find(p=>p.id===activePoi);
      const position=checkpoint?.position??player.spawn;
      cityLife.relocatePlayer(position);player.teleport(position);audio.resetSteps();camera.rotation.set(checkpoint?.pitch??0,checkpoint?.yaw??0,0);accumulator=0;
      toast(`Вернулись к точке: ${checkpoint?.label??'площадь Свободы'}`);
    }
  });
  window.addEventListener('keyup', event => pressed.delete(event.code)); window.addEventListener('blur', pause);
  canvas.addEventListener('click',event=>{if(state==='playing'&&!story?.active&&!tour.active){const rect=canvas.getBoundingClientRect();const pointer=isometric?new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1):undefined;importedPoints?.interact(player.current,true,pointer);}});
  window.addEventListener('pagehide',pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); fail(new Error('Graphics context lost')); });
  const key = (a: string, b: string) => Number(pressed.has(a) || pressed.has(b));
  const updateHud = (now: number) => {
    const p = player.current, nearPoi = district.navigation.pois.find(poi => Math.hypot(poi.position.x - p.x, poi.position.z - p.z) < 35);
    const nearLandmark = district.manifest.landmarks.map(l => ({ landmark: l, distance: Math.hypot(l.position[0]-p.x,l.position[1]-p.z) })).sort((a,b)=>a.distance-b.distance)[0];
    const selectedView = district.navigation.landmarkViews.find(l => l.id === activePoi && Math.hypot(l.position.x-p.x,l.position.z-p.z)<20);
    element('location-name').textContent = Math.hypot(p.x-LENIN_VIEW.position.x,p.z-LENIN_VIEW.position.z)<55?'Площадь Ленина':selectedView?.label ?? (nearLandmark?.distance < 50 ? nearLandmark.landmark.label : nearPoi?.label ?? minimap.location(p));
    element('location-distance').textContent = `${Math.round(Math.hypot(p.x - player.spawn.x, p.z - player.spawn.z))} м от площади`;
    minimap.update(p, isometric?iso.yaw:camera.rotation.y, now);tourView.update(p,camera.rotation.y);
    tramButton.hidden=state!=='playing'||(!tramPassenger&&!tramNearby());
    const stop=audioTram.motion.currentStop,next=audioTram.motion.nextStop;
    const doorMessage=audioTram.motion.waiting<TRAM_DOOR_SECONDS?'Двери закрываются':'Двери открываются';
    element('tram-interact-label').textContent=tramTransfer?(tramTransfer.kind==='board'?'Посадка в трамвай':'Выход из трамвая'):tramPassenger?(stop&&stop.id!==boardedStop?(tramDoorsOpen()?`Выйти: ${stop.name}`:doorMessage):exitRequested?'Выход на следующей остановке':`Выйти на следующей${next?`: ${next.name}`:''}`):(tramDoorsOpen()?`Сесть: ${stop?.name??'трамвай'}`:doorMessage);
    const nearby=tramNearby(),person=npc?.nearby,place=Boolean(importedPoints?.snapshot().nearest);
    const touchLabel=tramTransfer?(tramTransfer.kind==='board'?'Посадка…':'Выход…'):tramPassenger?(stop&&stop.id!==boardedStop&&tramDoorsOpen()?'Выйти':exitRequested?'Выход запрошен':'Выйти на следующей'):nearby?(tramDoorsOpen()?'Сесть':doorMessage):person?`Поговорить: ${person}`:place?'Осмотреть':'Подойдите ближе';
    touch?.setAction(touchLabel,!tramTransfer&&(tramPassenger||(nearby?tramDoorsOpen():Boolean(person)||place)));
    element<HTMLButtonElement>('iso-zoom-in').disabled=iso.height<=46.01;element<HTMLButtonElement>('iso-zoom-out').disabled=iso.height>=135.99;
    if (!diagnostics.hidden) diagnostics.value = `ЭТАП 11 · ОГНИ ЦЕНТРА\n${Math.round(1000 / frameTime)} FPS · ${frameTime.toFixed(1)} ms\n${renderer.info.render.calls} draw calls\n${renderer.info.render.triangles.toLocaleString('ru-RU')} треугольников\n${district.visibleChunks} видимых / ${district.loadedChunks} загруженных секторов\n${cityLife.simulation.enabled?`${cityLife.snapshot().pedestrians} прохожих · 1 трамвай`:'Городское движение выключено'}\nX ${p.x.toFixed(2)} · Y ${p.y.toFixed(2)} · Z ${p.z.toFixed(2)}\n${player.grounded ? 'На земле' : 'В воздухе'} · физика 60 Гц`;
  };
  Object.defineProperty(window, '__cityDebug', { value: Object.freeze({ snapshot: () => ({
    state, view:isometric?'isometric':'first-person',isometric:iso.snapshot(), scene: 'vladikavkaz-osm-district', position: { ...player.current }, camera: { yaw: camera.rotation.y, pitch: camera.rotation.x }, grounded: player.grounded, steps: simulationSteps,
    frameMs: Number(frameTime.toFixed(2)), drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
    activePoi, poiBusy, loadedChunks: district.loadedChunks, visibleChunks: district.visibleChunks, snapshotSha256: district.data.source.sha256, landmarkCount: district.manifest.landmarks.length,
    streetProps: district.manifest.urban.counts, visibleStreetProps: district.visibleStreetProps, streetInstanceCount: district.streetInstanceCount, waterOffset: district.waterOffset,
    tour:{...tour.snapshot(),complete:tour.complete,next:tour.current?.id??null,distanceToStop:Number(tour.distanceToStop(player.current).toFixed(2)),storageAvailable:tour.storageAvailable},
    activity:cityLife.snapshot(),npcs:npc?.snapshot(),touch:touch?.read(),tramPassenger,tramTransfer:tramTransfer?{kind:tramTransfer.kind,elapsed:tramTransfer.elapsed,duration:tramTransfer.duration,door:tramTransfer.door}:null,tramStop:audioTram.motion.currentStop,tramNextStop:audioTram.motion.nextStop,tramDoors:tramDoorOpening(audioTram.motion.currentStop,audioTram.motion.waiting),exitRequested,story:story?.snapshot(),detail:{...detailedSquare.stats,visible:detailedSquare.root.visible},imports:importedModels.snapshot(),importInteraction:importedPoints?.snapshot(),
    settings:{...settings.value,storageAvailable:settings.available,pointerSpeed:controls.pointerSpeed,pixelRatio:renderer.getPixelRatio(),shadows:renderer.shadowMap.enabled,shadowSize:sun.shadow.mapSize.x},audio:audio.snapshot(),
    visual:visuals.snapshot(),
  }) }), configurable: true });
  // A distant stylized southern backdrop, not a measured terrain reconstruction.
  addMountains(scene);
  travelBusy(false);notice.textContent=isometric?(document.documentElement.classList.contains('touch-ui')?'Джойстик — идти · кнопки + / − — масштаб':'WASD — идти · колесо — масштаб · мышь свободна'):tour.active?'Сохранённый маршрут готов к продолжению.':'Нажатие захватит мышь. Esc — пауза.';setState('ready');
  renderer.setAnimationLoop((now: number) => {
    const elapsed = Math.max(0, now - lastTime), dt = Math.min(elapsed / 1000, 0.1); lastTime = now;
    if (elapsed > 0 && elapsed < 1000) frameTime += (elapsed - frameTime) * 0.06;
    district.tick(player.current, now);detailedSquare.update(player.current);
    if (state === 'playing') {
      if (district.readyAt(player.current)) accumulator = Math.min(accumulator + dt, FIXED_STEP * 5); else accumulator = 0;
      while (accumulator >= FIXED_STEP) {
        if(tramTransfer)audioTram.motion.waiting=Math.max(audioTram.motion.waiting,3);
        cityLife.step(FIXED_STEP,tramPassenger?{x:player.current.x+10000,y:player.current.y,z:player.current.z+10000}:player.current);
        audio.observeTramDoors(audioTram.motion.currentStop,audioTram.motion.waiting,player.current,{...audioTram.pose,speed:audioTram.motion.speed,enabled:cityLife.simulation.enabled&&cityLife.simulation.tramEnabled&&!audioTram.suppressed});
        if(tramPassenger&&!tramTransfer&&exitRequested&&audioTram.motion.currentStop&&audioTram.motion.currentStop.id!==boardedStop&&tramDoorsOpen())leaveTram();
        if(tramTransfer){
          const transfer=tramTransfer;transfer.elapsed=Math.min(transfer.duration,transfer.elapsed+FIXED_STEP);player.teleport(tramTransferPosition(transfer));world.step();
          if(transfer.elapsed>=transfer.duration){tramTransfer=null;if(transfer.kind==='board'){iso.setEnabled(false);toast('Вы в трамвае. E — выйти на следующей остановке');}else{tramPassenger=false;player.collider.setEnabled(true);lifeToggle.disabled=false;audioTram.motion.waiting=Math.max(audioTram.motion.waiting,3);toast('Вы вышли из трамвая');}}
        }
        else if(tramPassenger){player.teleport({x:audioTram.pose.x,y:audioTram.pose.y+.9,z:audioTram.pose.z});world.step();}
        else if(story?.riding){world.step();}else {const stick=touch?.read()??{x:0,y:0};player.step({ forward: key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown')-stick.y, right: key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft')+stick.x, sprint: pressed.has('ShiftLeft') || pressed.has('ShiftRight'), yaw: isometric?iso.yaw:camera.rotation.y });
        audio.step(Math.hypot(player.current.x-player.previous.x,player.current.z-player.previous.z),FIXED_STEP,player.grounded,pressed.has('ShiftLeft')||pressed.has('ShiftRight'),player.current);
        }
        simulationSteps++; accumulator -= FIXED_STEP;
      }
      const p = player.current, b = district.data.bounds;
      if(isometric&&!tramPassenger&&!expandedWalk&&(p.x<ISO_BOUNDS.minX||p.x>ISO_BOUNDS.maxX||p.z<ISO_BOUNDS.minZ||p.z>ISO_BOUNDS.maxZ)){
        player.teleport({x:THREE.MathUtils.clamp(p.x,ISO_BOUNDS.minX,ISO_BOUNDS.maxX),y:p.y,z:THREE.MathUtils.clamp(p.z,ISO_BOUNDS.minZ,ISO_BOUNDS.maxZ)});accumulator=0;toast('Край пробного участка · R — вернуться на площадь');
      }
      if (p.x < b[0] + 0.5 || p.x > b[2] - 0.5 || p.z < b[1] + 0.5 || p.z > b[3] - 0.5) {cityLife.relocatePlayer(player.spawn); player.reset();audio.resetSteps(); camera.rotation.set(0, 0, 0); accumulator = 0; toast('Граница района. Вернулись к площади Свободы'); }
    }
    const alpha = state === 'playing' ? accumulator / FIXED_STEP : 1;
    camera.position.set(THREE.MathUtils.lerp(player.previous.x, player.current.x, alpha), THREE.MathUtils.lerp(player.previous.y, player.current.y, alpha) + EYE_OFFSET, THREE.MathUtils.lerp(player.previous.z, player.current.z, alpha));
    if(isometric)iso.update(dt,player.current,player.previous,alpha,state==='playing',expandedWalk);
    cityLife.render(alpha,player.current,activityReady,isometric);
    story?.update(dt,state==='playing',player.current,camera,now);
    if(state==='playing')audio.update(dt,player.current,isometric?iso.yaw:camera.rotation.y,{x:audioTram.pose.x,y:audioTram.pose.y,z:audioTram.pose.z,speed:audioTram.motion.speed,enabled:cityLife.simulation.enabled&&cityLife.simulation.tramEnabled&&!audioTram.suppressed&&district.readyAt(audioTram.pose)});
    visuals.update(dt,player.current,state==='playing',{...cityLife.tramLightingPose,direction:audioTram.motion.direction});
    importedModels.update(player.current,visuals.nightAmount,settings.value.quality);
    npc?.update(player.current,state==='playing',now,isometric&&!tramPassenger&&!story?.active&&!tour.active&&!tramNearby());
    importedPoints?.update(player.current,state==='playing'&&!story?.active&&!tour.active&&!npc?.nearby);
    visuals.render(dt);
    if (now - lastHud > 200) { updateHud(now); lastHud = now; }
  });
}

function addMountains(scene: THREE.Scene) {
  const geometry = new THREE.ConeGeometry(170, 150, 5), material = new THREE.MeshLambertMaterial({ color: '#a5bbc0', fog: false });
  for (let i = 0; i < 12; i++) { const mountain = new THREE.Mesh(geometry, material); mountain.position.set((i - 6) * 210, 22, 650 + (i % 2) * 180); mountain.scale.y = 0.7 + (i % 3) * 0.25; mountain.rotation.y = i * 0.63; scene.add(mountain); }
}
