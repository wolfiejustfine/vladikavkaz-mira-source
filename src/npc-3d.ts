import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {ActivityPath} from './activity-motion.ts';
import type {ActorRoute} from './activity-motion';
import type {Position} from './player';

interface NpcSpec {id:string;name:string;role:string;z:number;offset:number;color:string;greeting:string;topics:[string,string,string?][]}
export const NPCS_3D:NpcSpec[]=[
  {id:'azamat',name:'Азамат',role:'Любит прогулки по площади',z:-608,offset:-1.4,color:'#557f86',greeting:'Привет! Я Азамат. Люблю гулять здесь и замечать детали. Куда отправимся?',topics:[
    ['Как появился проспект?', 'В 1861 году начались работы по устройству дороги и бульвара на Дворянской улице. Позже она стала Александровским проспектом, а название «проспект Мира» получила в 1961 году.', '«Аудиогид», раздел «Проспект Мира», по материалам Феликса Киреева и Марины Плиевой.'],
    ['Что посмотреть на площади?','Обрати внимание на арочные окна и скруглённый угол «Александровского». Потом можно пройти к памятнику и фонтану.'],
    ['Как сесть в трамвай?','Подойди к остановке, дождись открытых дверей и выбери «Сесть». В поездке можно попросить выйти на следующей остановке.']
  ]},
  {id:'zarina',name:'Зарина',role:'Художница на прогулке',z:-657,offset:1.3,color:'#b76d62',greeting:'Здравствуй! Я Зарина. Собираю в блокноте окна и балконы — у каждого дома свой характер.',topics:[
    ['Как замечать архитектуру?','Выбери одну деталь — арку, карниз или балкон — и сравни её у соседних домов. Так проще заметить их характер.'],
    ['Что ты рисуешь?','Сегодня пробую быстрые зарисовки: сначала силуэт крыши и цвет стены, потом тени и мелкие детали.']
  ]},
  {id:'soslan',name:'Сослан',role:'Студент с фотоаппаратом',z:-695,offset:-1.3,color:'#758855',greeting:'Привет, я Сослан. Вышел пройтись и поснимать проспект. Знакомый дом выглядит иначе с другого ракурса.',topics:[
    ['Где искать хороший ракурс?','Попробуй встать у поперечной дорожки: в кадр попадут и аллея, и фасады. Камеру можно повернуть кнопками или перетянуть её значок.'],
    ['Пешком или на трамвае?','Пешком удобно разглядывать детали, а из трамвая — наблюдать, как меняется проспект. Можно выйти на следующей остановке.']
  ]},
  {id:'bella',name:'Белла',role:'Любит неспешные прогулки',z:-570,offset:1.3,color:'#9175a0',greeting:'Добрый день! Я Белла. Остановилась немного отдохнуть и полюбоваться проспектом. Как ваша прогулка?',topics:[
    ['Что тебе здесь нравится?','Деревья, скамейки, разговоры и звон трамвая. Иногда достаточно просто пройти одну остановку пешком.'],
    ['Как вернуться к площади?','Следуйте по аллее или нажмите кнопку «На площадь». В трамвае можно выйти на одной из ближайших остановок.']
  ]}
];

export function locateNpc(route:ActivityRouteLike,z:number,offset:number):Position {
  const path=route instanceof ActivityPath?route:new ActivityPath(route);
  let best=Infinity,distance=0;
  path.route.points.forEach((p,i)=>{const d=Math.abs(p[2]-z);if(d<best){best=d;distance=path.distances[i];}});
  const p=path.sample(distance,offset,1);return{x:p.x,y:p.y+.9,z:p.z};
}
type ActivityRouteLike=ActorRoute|ActivityPath;
export function nearestNpc<T extends {position:Position}>(npcs:T[],position:Position,radius=4.8):T|null {
  let result:T|null=null,best=radius;
  for(const npc of npcs){const distance=Math.hypot(npc.position.x-position.x,npc.position.z-position.z);if(distance<=best&&Math.abs(npc.position.y-position.y)<2.5){best=distance;result=npc;}}
  return result;
}

function makePerson(color:string){
  const pieces:THREE.BufferGeometry[]=[];
  function add(geometry:THREE.BufferGeometry,x:number,y:number,z:number,hex:string){
    geometry.translate(x,y,z);const flat=geometry.index?geometry.toNonIndexed():geometry,c=new THREE.Color(hex),colors=new Uint8Array(flat.getAttribute('position').count*3);
    for(let i=0;i<colors.length;i+=3){colors[i]=Math.round(c.r*255);colors[i+1]=Math.round(c.g*255);colors[i+2]=Math.round(c.b*255);}
    flat.setAttribute('color',new THREE.BufferAttribute(colors,3,true));pieces.push(flat);if(flat!==geometry)geometry.dispose();
  }
  add(new THREE.CapsuleGeometry(.23,.38,3,7),0,1.04,0,color);
  add(new THREE.SphereGeometry(.22,9,7),0,1.67,0,'#d6aa85');
  add(new THREE.SphereGeometry(.225,9,6,0,Math.PI*2,0,Math.PI*.46),0,1.72,-.015,'#4b3e35');
  for(const side of [-1,1]){
    add(new THREE.CapsuleGeometry(.09,.43,3,6),side*.12,.43,0,'#435259');
    add(new THREE.BoxGeometry(.2,.13,.3),side*.12,.08,.055,'#e0d6c1');
    add(new THREE.CapsuleGeometry(.075,.35,3,6),side*.29,1.08,0,color);
    add(new THREE.SphereGeometry(.075,7,5),side*.3,.82,0,'#d6aa85');
  }
  const merged=mergeGeometries(pieces,false)!;pieces.forEach(p=>p.dispose());
  const mesh=new THREE.Mesh(merged,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86}));mesh.castShadow=true;mesh.receiveShadow=true;return mesh;
}

export class Npc3D {
  private entries:{spec:NpcSpec;position:Position;root:THREE.Group;person:THREE.Mesh;label:THREE.Sprite}[]=[];
  private near:typeof this.entries[number]|null=null;
  private dialog=document.getElementById('npc-dialog') as HTMLDialogElement;
  private prompt=document.getElementById('npc-prompt')!;
  private reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  private hooks:{open:()=>void;close:()=>void};
  constructor(route:ActorRoute,scene:THREE.Scene,world:RAPIER.World,hooks:{open:()=>void;close:()=>void}){
    this.hooks=hooks;
    const path=new ActivityPath(route);
    for(const spec of NPCS_3D){
      const position=locateNpc(path,spec.z,spec.offset),root=new THREE.Group(),person=makePerson(spec.color);person.scale.setScalar(1.75);root.add(person);root.position.set(position.x,position.y-.9,position.z);root.name='npc-'+spec.id;
      const canvas=document.createElement('canvas');canvas.width=256;canvas.height=80;const ctx=canvas.getContext('2d')!;
      ctx.fillStyle='#1c4942';ctx.beginPath();ctx.roundRect(4,5,248,65,16);ctx.fill();ctx.fillStyle='#f9e4b6';ctx.font='bold 34px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('•••  '+spec.name,128,39,235);
      const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
      const label=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false}));label.position.y=4.35;label.scale.set(5.3,1.65,1);root.add(label);scene.add(root);
      world.createCollider(RAPIER.ColliderDesc.capsule(.55,.32).setTranslation(position.x,position.y,position.z));
      this.entries.push({spec,position,root,person,label});
    }
    document.getElementById('npc-close')!.addEventListener('click',()=>this.close());
    this.dialog.addEventListener('cancel',event=>{event.preventDefault();this.close();});
  }
  update(position:Position,playing:boolean,time:number,available:boolean){
    this.near=playing&&available?nearestNpc(this.entries,position):null;
    this.prompt.hidden=!this.near;
    if(this.near)document.getElementById('npc-prompt-name')!.textContent='Поговорить: '+this.near.spec.name;
    for(const entry of this.entries){
      const distance=Math.hypot(position.x-entry.position.x,position.z-entry.position.z);entry.root.visible=distance<125;
      entry.label.visible=distance<65;
      if(playing&&distance<10)entry.person.rotation.y=Math.atan2(position.x-entry.position.x,position.z-entry.position.z);
      entry.person.position.y=playing&&!this.reduced&&distance<65?Math.sin(time*.0018+entry.position.x)*.025:0;
    }
  }
  get nearby(){return this.near?.spec.name??null;}
  interact(){
    const npc=this.near;if(!npc||this.dialog.open)return false;
    this.near=null;this.prompt.hidden=true;
    document.getElementById('npc-name')!.textContent=npc.spec.name;
    document.getElementById('npc-role')!.textContent=npc.spec.role+' · вымышленный персонаж';
    const body=document.getElementById('npc-text')!;body.textContent=npc.spec.greeting;
    const reference=document.getElementById('npc-reference')!;reference.hidden=true;reference.textContent='';
    const topics=document.getElementById('npc-topics')!;topics.replaceChildren();
    for(const [question,answer,source] of npc.spec.topics){const button=document.createElement('button');button.type='button';button.className='story-choice';button.textContent=question;button.addEventListener('click',()=>{body.textContent=answer;reference.textContent=source?'Источник: '+source:'';reference.hidden=!source;});topics.append(button);}
    this.hooks.open();this.dialog.showModal();(topics.querySelector('button') as HTMLButtonElement|null)?.focus();return true;
  }
  close(){if(!this.dialog.open)return;this.dialog.close();this.hooks.close();}
  snapshot(){return{near:this.near?.spec.id??null,dialogOpen:this.dialog.open,people:this.entries.map(e=>({id:e.spec.id,name:e.spec.name,position:e.position,visible:e.root.visible}))};}
}
