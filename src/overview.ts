import type * as CesiumTypes from 'cesium';
import {overviewPlace,walkUrl} from './overview-navigation';
import type {WalkStartId} from './overview-navigation';
import './overview.css';

type CesiumLibrary=typeof CesiumTypes&{VERSION:string};
interface Place {id:WalkStartId;label:string;lon:number;lat:number;targetHeight:number;heading:number;range:number}
type State='idle'|'loading'|'connected'|'stopped'|'error'|'unconfigured';
declare global {interface Window {Cesium?:CesiumLibrary;CESIUM_BASE_URL?:string;__overviewDebug?:{snapshot:()=>unknown}}}
const element=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const connect=element<HTMLButtonElement>('overview-connect'),disconnect=element<HTMLButtonElement>('overview-disconnect'),status=element('overview-status');
const walk=element<HTMLAnchorElement>('walk-here'),placeholder=element('overview-placeholder'),navigation=element('photo-navigation'),loading=element('overview-loading');
const key=String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY??'').trim();
let places:Place[]=[],selected=overviewPlace(location.search),state:State='idle',viewer:CesiumTypes.Viewer|null=null,generation=0,visibleTileEvents=0;
let libraryPromise:Promise<CesiumLibrary>|null=null,connectionTimer=0;
function setState(next:State,message:string){state=next;status.textContent=message;connect.hidden=next==='loading'||next==='connected';connect.disabled=next==='unconfigured';disconnect.hidden=!['loading','connected'].includes(next);navigation.hidden=next!=='connected'&&next!=='loading';placeholder.hidden=!!viewer;document.body.dataset.state=next;}
function library(){
  if(window.Cesium)return Promise.resolve(window.Cesium);
  if(libraryPromise)return libraryPromise;
  libraryPromise=new Promise<CesiumLibrary>((resolve,reject)=>{
    window.CESIUM_BASE_URL=new URL('vendor/cesium/',document.baseURI).href;
    const script=document.createElement('script');script.src=new URL('Cesium.js',window.CESIUM_BASE_URL).href;
    script.onload=()=>window.Cesium?resolve(window.Cesium):reject(new Error('Cesium initialization failed'));
    script.onerror=()=>{script.remove();libraryPromise=null;reject(new Error('Cesium runtime unavailable'));};document.head.append(script);
  });return libraryPromise;
}
function place(){return places.find(p=>p.id===selected)!;}
function center(animated=true){
  if(!viewer||!window.Cesium)return;const C=window.Cesium,p=place();
  const target=C.Cartesian3.fromDegrees(p.lon,p.lat,p.targetHeight),sphere=new C.BoundingSphere(target,1);
  viewer.camera.flyToBoundingSphere(sphere,{duration:animated&&!matchMedia('(prefers-reduced-motion: reduce)').matches?1.4:0,offset:new C.HeadingPitchRange(C.Math.toRadians(p.heading),C.Math.toRadians(-42),p.range)});
}
function select(id:WalkStartId){selected=id;walk.href=walkUrl(id);walk.setAttribute('aria-label',`Начать прогулку: ${place().label}`);for(const button of element('overview-places').querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.place===id));history.replaceState(null,'',`?place=${encodeURIComponent(id)}`);center();}
function stop(message='Фотообзор отключён. Можно подключить снова.'){
  generation++;window.clearTimeout(connectionTimer);if(viewer&&!viewer.isDestroyed())viewer.destroy();viewer=null;element('photo-map').replaceChildren();loading.textContent='';setState(key?'stopped':'unconfigured',message);
}
async function start(){
  if(!key||state==='loading'||state==='connected')return;const ticket=++generation;visibleTileEvents=0;setState('loading','Подключаем Google Maps…');
  try{
    const C=await library();if(ticket!==generation)return;
    // No ion/Bing/geocoding/imagery service is needed for these Google tiles.
    C.Ion.defaultAccessToken='';C.RequestScheduler.maximumRequestsPerServer=6;
    const current=new C.Viewer('photo-map',{baseLayer:false,baseLayerPicker:false,geocoder:false,timeline:false,animation:false,homeButton:false,sceneModePicker:false,navigationHelpButton:false,fullscreenButton:false,infoBox:false,selectionIndicator:false,requestRenderMode:true,maximumRenderTimeChange:Infinity,scene3DOnly:true,skyBox:false,skyAtmosphere:false});
    viewer=current;current.resolutionScale=.85;current.scene.globe.show=false;current.scene.backgroundColor=C.Color.fromCssColorString('#29454f');
    current.scene.screenSpaceCameraController.minimumZoomDistance=900;current.scene.screenSpaceCameraController.maximumZoomDistance=6000;
    current.scene.renderError.addEventListener(()=>{if(ticket===generation){stop('Не удалось отрисовать фотообзор. Обнови страницу или вернись к прогулке.');setState('error',status.textContent!);}});
    setState('loading','Загружаем район…');center(false);
    // Credits supplied by Google remain on screen; no tile data is exported.
    const tileset=await C.createGooglePhotorealistic3DTileset({key,onlyUsingWithGoogleGeocoder:true},{showCreditsOnScreen:true,maximumScreenSpaceError:16,cacheBytes:192*1024*1024,maximumCacheOverflowBytes:64*1024*1024,enableCollision:false});
    if(ticket!==generation||current.isDestroyed()){tileset.destroy();return;}
    current.scene.primitives.add(tileset);
    tileset.tileVisible.addEventListener(()=>{if(ticket===generation)visibleTileEvents++;});
    tileset.initialTilesLoaded.addEventListener(()=>{if(ticket===generation){window.clearTimeout(connectionTimer);center(false);setState('connected','Фотообзор подключён. Выбери место или начни прогулку.');}});
    tileset.loadProgress.addEventListener((pending:number,processing:number)=>{if(ticket===generation)loading.textContent=pending+processing?`Загрузка деталей: ${pending+processing}`:'';});
    tileset.tileFailed.addEventListener(()=>{if(ticket===generation){loading.textContent='Часть деталей не загрузилась';if(!visibleTileEvents)status.textContent='Не удалось загрузить район. Проверь доступ к Map Tiles API.';}});
    connectionTimer=window.setTimeout(()=>{if(ticket===generation&&state==='loading'){if(visibleTileEvents){setState('connected','Фотообзор открыт. Детали ещё загружаются.');}else{stop('Район не загрузился. Проверь доступ к Map Tiles API и повтори подключение.');setState('error',status.textContent!);}}},25000);
    current.scene.requestRender();
  }catch{if(ticket===generation){stop('Не удалось подключить Google Maps. Проверь Map Tiles API, квоту и ограничения ключа.');setState('error',status.textContent!);}}
}
connect.addEventListener('click',()=>{void start();});disconnect.addEventListener('click',()=>stop());element('overview-center').addEventListener('click',()=>center());
document.addEventListener('visibilitychange',()=>{if(document.hidden&&['loading','connected'].includes(state))stop('Вкладка была скрыта. Подключи фотообзор для продолжения.');});
window.addEventListener('blur',()=>{if(['loading','connected'].includes(state))stop('Фотообзор на паузе. Подключи его для продолжения.');});
window.addEventListener('pagehide',()=>{if(viewer||state==='loading')stop();});
Object.defineProperty(window,'__overviewDebug',{value:Object.freeze({snapshot:()=>({state,selected,viewerActive:!!viewer&&!viewer.isDestroyed(),visibleTileEvents,cesiumVersion:window.Cesium?.VERSION??null,googleConfigured:!!key,place:places.find(p=>p.id===selected)??null})})});
try{
  const response=await fetch(new URL('scene/overview.json',document.baseURI),{cache:'no-cache'});if(!response.ok)throw new Error('Missing overview destinations');const data=await response.json();
  if(data.schemaVersion!==1||!Array.isArray(data.places)||data.places.length!==4)throw new Error('Invalid overview destinations');places=data.places;
  for(const p of places){const button=document.createElement('button');button.type='button';button.textContent=p.label;button.dataset.place=p.id;button.addEventListener('click',()=>select(p.id));element('overview-places').append(button);}
  select(selected);connect.disabled=false;setState(key?'idle':'unconfigured',key?'Фотообзор готов. Подключение начнётся по кнопке.':'API-ключ не настроен. Прогулка остаётся доступна.');connect.focus({preventScroll:true});
}catch{setState('error','Точки района не загрузились. Обнови страницу.');connect.disabled=true;}
