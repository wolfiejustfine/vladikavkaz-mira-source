import * as THREE from 'three';
import { TourProgress, tourGuidance, type TourStop } from './tour';
import type { Position } from './player';

const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
export class TourView {
  private progress:TourProgress;
  private root=new THREE.Group();
  private route=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:'#d5ac62',transparent:true,opacity:.82}));
  private marker=new THREE.Group();
  private playing=false;
  constructor(progress:TourProgress,scene:THREE.Scene) {
    this.progress=progress;this.root.name='walking-tour-guidance';this.root.add(this.route,this.marker);scene.add(this.root);
    const gold=new THREE.MeshBasicMaterial({color:'#f0c778'});
    const ring=new THREE.Mesh(new THREE.TorusGeometry(1,.055,6,32),gold);ring.rotation.x=-Math.PI/2;ring.position.y=.12;this.marker.add(ring);
    const diamond=new THREE.Mesh(new THREE.OctahedronGeometry(.22),gold);diamond.position.y=1.5;this.marker.add(diamond);
    progress.onChange(()=>this.refresh());this.refresh();
  }
  refresh() {
    const p=this.progress,definition=p.definition;
    el('tour-title').textContent=definition.title;
    el('tour-summary').textContent=`${(definition.totalLengthMeters/1000).toFixed(1).replace('.',',')} км · ${definition.stops.length} остановок`;
    el('tour-progress-text').textContent=`Найдено ${p.count} из ${definition.stops.length}`;
    el<HTMLProgressElement>('tour-progress').value=p.count;
    el<HTMLButtonElement>('tour-toggle').textContent=p.active?'Свободная прогулка':p.complete?'Вернуться на набережную':p.count?'Продолжить маршрут':'Выбрать маршрут';
    el('tour-restart').hidden=p.count===0;
    el('tour-save-note').textContent=p.storageAvailable?'Отметки сохраняются в этом браузере.':'Хранилище недоступно; отметки останутся в этой вкладке.';
    const list=el('tour-stop-list');list.replaceChildren();
    definition.stops.forEach((stop,i)=>{
      const item=document.createElement('li'),number=document.createElement('span'),name=document.createElement('span');
      number.textContent=i<p.count?'✓':String(i+1);name.textContent=stop.title;item.dataset.visited=String(i<p.count);
      if(i===p.count)item.setAttribute('aria-current','step');item.append(number,name);list.append(item);
    });
    this.route.geometry.dispose();this.route.geometry=new THREE.BufferGeometry().setFromPoints((p.leg?.points??[]).map(point=>new THREE.Vector3(point[0],.2,point[1])));
    if(p.current)this.marker.position.set(p.current.position.x,0,p.current.position.z);
    el('tour-hud-progress').textContent=`${p.count} / ${definition.stops.length}`;
    el('tour-hud-title').textContent=p.current?.title??'Маршрут пройден';
    el('tour-hud-label').textContent=p.complete?'ВСЕ ОСТАНОВКИ НАЙДЕНЫ':'СЛЕДУЮЩАЯ ОСТАНОВКА';
    this.setPlaying(this.playing);
  }
  setPlaying(playing:boolean) {
    this.playing=playing;this.root.visible=playing&&this.progress.active&&!this.progress.complete;
    el('tour-hud').hidden=!playing||!this.progress.active;
    if(!playing||!this.progress.active)el('tour-interact').hidden=true;
  }
  update(position:Position,yaw:number) {
    const p=this.progress;if(!this.playing||!p.active)return;
    if(!p.current||!p.leg){el('tour-hud-distance').textContent='Можно продолжить свободную прогулку';el('tour-direction').hidden=true;el('tour-interact').hidden=true;return;}
    const guide=tourGuidance(p.leg.points,position),dx=guide.target[0]-position.x,dz=guide.target[1]-position.z;
    const heading=Math.atan2(-dx,-dz),near=p.distanceToStop(position)<=p.current.radius;
    el('tour-direction').hidden=near;el('tour-direction').style.transform=`rotate(${-(heading-yaw)*180/Math.PI}deg)`;
    el('tour-hud-distance').textContent=near?'Нажми E, чтобы осмотреть место':guide.offRoute?'Вернись к золотой линии':`${Math.max(0,Math.round(guide.remainingMeters))} м по маршруту`;
    el('tour-interact').hidden=!near;el('tour-interact-name').textContent=p.current.title;
  }
  fillCard(stop:TourStop) {
    const p=this.progress;
    el('place-card-step').textContent=`ОСТАНОВКА ${p.count} / ${p.definition.stops.length}`;
    el('place-card-title').textContent=stop.title;el('place-card-subtitle').textContent=stop.subtitle;
    el('place-card-body').textContent=stop.body;el('place-card-look').textContent=stop.lookFor;
    const link=el<HTMLAnchorElement>('place-card-source');link.href=stop.sourceUrl;link.textContent=stop.sourceLabel;
    el('tour-finished').hidden=!p.complete;
    el('place-card-continue').textContent=p.complete?'Продолжить прогулку':'Дальше по маршруту';
  }
}
