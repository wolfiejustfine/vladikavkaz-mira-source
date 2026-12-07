import {matchesBakedFacade} from './cozy-facades.js';
import {transformTramSprite} from './cozy-tram.js';
import {achievementProgress,newlyEarned,badgeChip} from './achievements.js';
import {createJournalView} from './quest-journal.js';
import {QUESTS,questObjective,createQuestJournal} from './quests.js';
import {NPCS,npcPoi,WALKERS,walkerAtTime} from './people.js';
import {createTouchControls} from './touch-controls.js';
import {rotateTramPoint,tramRenderYaw,TRAM_CACHE_LIMIT} from './tram-geometry.js';
import {PLAYER_SPEED,PLAYER_SPAWN,canBoard,doorsOpen,landingPoint,shouldExit} from './passenger.js';
import {createCityAudio} from './city-audio.js';
import {TRAM} from './tram-route.js';
import {createMinimap} from './minimap.js';
import {WALK_LIMITS,project,rect,bounds,clamp,moveCircle,screenDirection,depthCompare,setView,getView} from './math.js';
import {buildingSprite,pineSprite,alleyTreeSprite,shrubSprite,benchSprite,alleyLampSprite,squareBenchSprite,hedgeSprite,lampSprite,monumentSprite,fountainSprite,stopSprite,tramSprite,groundSprite,drawPerson} from './art.js';
import {facadeSprite,frontFrame,facadeView,facadeVolumes,facadeFrames,drawElevation} from './facades.js';
import {facadeHeight} from './facade-model.js';
import {createFacadeEditor} from './facade-editor.js';
import {tramPosition} from './avenue.js';
import {LANDSCAPE_PROPS,MONUMENT,MONUMENT_FOOTPRINT,FOUNTAIN,promenadeX,PATHS,SQUARE,SQUARE_BEDS,SQUARE_FLOWERS,ALLEY_FLOWERS,ribbon} from './landscape.js';
import {PARKS,CROSS_STREETS,AVENUE,avenueSamples,trackCenterX} from './avenue.js';

const real3d=new URLSearchParams(location.search).get('render')==='3d';
const $=id=>document.getElementById(id),canvas=$('city'),ctx=canvas.getContext('2d',{alpha:real3d});
let realtime=null;
const labels=$('city-labels'),labelCtx=labels.getContext('2d');
const startedAt=performance.now(),keys=new Set(),visited=new Set();
const SPAWN=PLAYER_SPAWN,LIMITS=WALK_LIMITS;
const state={x:SPAWN.x,y:SPAWN.y,time:0,walking:false,facing:1,heading:0,zoom:1,paused:false,ready:false};
const camera={x:SPAWN.x-10,y:SPAWN.y-22};
const entities=[],colliders=[],sprites=new Set(),poiHits=[],drawTimes=[],intervals=[];
let width=0,height=0,dpr=1,ppm=11,frame=0,lastTime=0,hint=null,toastTimer,readyMs=0;
let ground,hotel,tram,nearest=null,district,editor,minimap;
let northHeading=null,ride=null,boardable=null,mobile=null,selectedDestination=null,journalView,lastQuestStage='';
const navigationTarget=()=>POIS.find(p=>p.id===(selectedDestination||questObjective(quests.snapshot())))||null;
mobile=createTouchControls({enabled:()=>state.ready&&!state.paused&&!ride,onAction:interact});
const quests=createQuestJournal({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)});
const cityAudio=createCityAudio($('city-sound'));
const fleet=()=>[tramPosition(state.time,-1),tramPosition(state.time,1)];
const hotelViews=new Map(),landmarkViews=new Map(),buildingViews=new Map(),facadeDefinitions=new Map();
const propViews=new Map(),personColors=new Map(),tramViews=new Map(),flowerViews=new Map();
setView(1);
const POIS=[
  {id:'alexandrovsky',x:-5,y:22,height:2,title:'«Александровский»',eyebrow:'ПРОСПЕКТ МИРА, 29',radius:8,
    text:'Высокие арочные окна, тонкие переплёты, широкие карнизы и скруглённый угол — характерные детали гостиницы у площади Ленина.',
    observe:'Обойдите угол и сравните два фасада. Заметьте, как карнизы объединяют их в одно здание.',source:'https://www.openstreetmap.org/way/165504111'},
  {id:'monument',x:10.15,y:61,height:1.6,title:'Памятник Ленину',eyebrow:'ПЛОЩАДЬ ЛЕНИНА',radius:7,
    text:'Бронзовая фигура в длинном пальто стоит на тёмном цилиндрическом постаменте. Ступенчатая площадка, цветочная кайма и высокие ели обрамляют памятник со стороны театра.',
    observe:'Рассмотрите ступени, цветники и ели вокруг памятника. Найдите скамейку для следующей остановки.',source:'https://commons.wikimedia.org/wiki/File:Памятник_Ленина_во_Владикавказе.jpg'},
  {id:'fountain',x:FOUNTAIN.x+6.4,y:FOUNTAIN.y,height:1.6,radius:5,title:'Танцующий Сослан',eyebrow:'ФОНТАН НА ПЛОЩАДИ ЛЕНИНА',
    text:'В центре круглого фонтана — нарт Сослан, танцующий на чаше Уацамонга. Вокруг фигурного основания расположены скульптурные водомёты. Зелёная патина бронзы контрастирует с красноватым камнем борта.',
    observe:'Обойдите фонтан по круговой дорожке. Рассмотрите поднятое колено Сослана, орнамент чаши и изгибы водомётов. В игре формы стилизованы, размеры оценочные.',source:'https://commons.wikimedia.org/wiki/File:Vladikavkaz_Pamiatnik_David-Soslan.JPG'},
  ...NPCS.map(npcPoi)
];
function makeEntity(id,x,y,sprite,polygon,solid=true,holes=[]) {
  const e={id,x,y,sprite,polygon,bounds:bounds(polygon)};entities.push(e);sprites.add(sprite);
  if(solid)colliders.push({polygon,holes,bounds:e.bounds});return e;
}
function resize(){width=innerWidth;height=innerHeight;dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.imageSmoothingEnabled=true;const labelDpr=Math.min(devicePixelRatio||1,2);labels.width=Math.round(width*labelDpr);labels.height=Math.round(height*labelDpr);labelCtx.setTransform(labelDpr,0,0,labelDpr,0,0);ppm=(width<700?6.2:width<1100?9.1:11)*state.zoom;realtime?.resize(width,height,ppm);}
function toScreen(x,y,z=0){if(realtime)return realtime.screen(x,y,z);const p=project(x-camera.x,y-camera.y,z);return{x:width*.52+p.x*ppm,y:height*.57+p.y*ppm};}
function spriteRect(e){const p=toScreen(e.x,e.y),s=ppm/e.sprite.ppm;return{x:p.x-e.sprite.anchor[0]*s,y:p.y-e.sprite.anchor[1]*s,w:e.sprite.image.width*s,h:e.sprite.image.height*s};}
function drawSprite(e,alpha=1){const b=spriteRect(e);if(b.x+b.w<0||b.x>width||b.y+b.h<0||b.y>height)return;ctx.globalAlpha=alpha;ctx.drawImage(e.sprite.image,b.x,b.y,b.w,b.h);ctx.globalAlpha=1;}
function drawShadow(e){
  const p=toScreen(e.x,e.y),radius=ppm*(e.id.startsWith('tree')?2.5:1.3);
  if(p.x < -radius*2 || p.x > width+radius*2 || p.y < -radius*2 || p.y > height+radius*2)return;
  ctx.fillStyle='#304e412d';ctx.beginPath();ctx.ellipse(p.x+ppm*.7,p.y+ppm*.25,radius,ppm*.65,-.2,0,Math.PI*2);ctx.fill();
}

function showToast(text){clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,2700);}
function zoomBy(value){state.zoom=clamp(Math.round((state.zoom+value)*100)/100,.7,1.65);resize();$('zoom-label').value=Math.round(state.zoom*100)+'%';$('zoom-in').disabled=state.zoom>=1.65;$('zoom-out').disabled=state.zoom<=.7;}
function clearInput(){keys.clear();mobile?.reset();state.walking=false;}
function updateDiscovery(){
  $('discovery-count').textContent=`Открыто ${visited.size} из ${POIS.length} мест`;
  $('discovery-title').textContent=visited.size===POIS.length?'Вы познакомились с площадью':'Арки, сквер и городские истории';
}
function reset(){clearInput();ride=null;state.time=0;state.x=SPAWN.x;state.y=SPAWN.y;state.heading=0;camera.x=SPAWN.x-10;camera.y=SPAWN.y-22;showToast('Вы снова на площади Ленина');}
function pause(){if(!state.ready||$('place-dialog').open||$('pause-dialog').open||$('facade-dialog').open||$('journal-dialog').open)return;clearInput();state.paused=true;$('pause-dialog').showModal();}
function resume(){clearInput();state.paused=false;canvas.focus({preventScroll:true});}
function openPlace(poi){
  if(state.paused||!state.ready)return;
  if(ride){showToast('Сначала выйдите из трамвая на остановке');return;}
  if(Math.hypot(state.x-poi.x,state.y-poi.y)>poi.radius){showToast('Подойдите ближе к отмеченному месту');return;}
  clearInput();state.paused=true;visited.add(poi.id);updateDiscovery();
  if(poi.npc){openConversation(poi);return;}
  if(quests.dispatch({type:'inspect',poi:poi.id},state,POIS)){showToast('Место осмотрено! Вернитесь к персонажу');updateQuestPanel();}
  $('npc-quest').hidden=true;$('card-fiction').hidden=true;$('card-topics').hidden=true;$('card-observe-box').hidden=false;
  $('card-title').textContent=poi.title;$('card-eyebrow').textContent=poi.eyebrow;$('card-body').textContent=poi.text;$('card-observe').textContent=poi.observe;
  $('card-source').hidden=!poi.source;if(poi.source)$('card-source').href=poi.source;
  $('interact').hidden=true;$('place-dialog').showModal();
}
function openConversation(npc){
  $('card-title').textContent=npc.name;$('card-eyebrow').textContent=npc.role.toUpperCase();
  $('card-body').textContent=npc.greeting;$('card-source').hidden=true;$('card-observe-box').hidden=true;
  const topics=$('card-topics');topics.hidden=false;topics.replaceChildren();
  for(const [question,answer] of npc.topics){
    const button=document.createElement('button');button.type='button';button.textContent=question;button.setAttribute('aria-pressed','false');
    button.onclick=()=>{for(const b of topics.children)b.setAttribute('aria-pressed','false');button.setAttribute('aria-pressed','true');$('card-body').textContent=answer;};topics.append(button);
  }
  renderNpcQuest(npc);$('card-fiction').hidden=false;if(!$('place-dialog').open)$('place-dialog').showModal();
}
function renderNpcQuest(npc){
  const q=QUESTS.find(q=>q.giver===npc.id),progress=quests.snapshot(),box=$('npc-quest');box.hidden=!q;box.replaceChildren();if(!q)return;
  const title=document.createElement('strong');title.textContent=q.title;box.append(title);
  const reward=achievementProgress(progress).find(a=>a.quest===q.id);if(reward)box.append(badgeChip(reward,progress.completed.includes(q.id)));
  const text=document.createElement('p'),button=document.createElement('button');button.type='button';
  if(progress.completed.includes(q.id)){text.textContent='✓ Поручение выполнено. '+q.thanks;box.append(text);return;}
  const own=progress.active?.id===q.id;
  if(own&&progress.active.stage==='return'){
    text.textContent='Вы осмотрели нужное место. Расскажете о прогулке?';button.textContent='Завершить задание';
    button.onclick=()=>{const before=quests.snapshot();if(quests.dispatch({type:'finish',id:q.id},state,POIS)){$('card-body').textContent=q.thanks;const rewards=newlyEarned(before,quests.snapshot());showToast('Получен'+(rewards.length>1?'ы значки: ':' значок: ')+rewards.map(a=>'«'+a.title+'»').join(', '));updateQuestPanel();renderNpcQuest(npc);if(rewards.length){const notice=document.createElement('p');notice.className='reward-notice';notice.setAttribute('role','status');notice.textContent='Награда: '+rewards.map(a=>'«'+a.title+'»').join(', ')+'. Все значки — в журнале.';$('npc-quest').append(notice);}}};
  }else if(own){text.textContent='Сначала осмотрите '+POIS.find(p=>p.id===q.target).title+', затем возвращайтесь ко мне.';box.append(text);return;}
  else if(progress.active){text.textContent='Сначала закончите текущее поручение или отмените его в панели задания.';box.append(text);return;}
  else{text.textContent=q.offer;button.textContent='Взять задание';button.onclick=()=>{if(quests.dispatch({type:'accept',id:q.id},state,POIS)){updateQuestPanel();renderNpcQuest(npc);showToast('Задание принято. Цель отмечена золотым');}};}
  box.append(text,button);
}
function updateQuestPanel(){
  const p=quests.snapshot(),q=QUESTS.find(q=>q.id===p.active?.id),target=POIS.find(poi=>poi.id===questObjective(p));
  document.documentElement.classList.toggle('quest-active',!!q);$('quest-panel').hidden=!q;$('quest-total').textContent=`Журнал · ${p.completed.length} / ${QUESTS.length}`;
  const stage=[p.active?.id,p.active?.stage].join(':');if(stage!==lastQuestStage){selectedDestination=null;lastQuestStage=stage;}
  if(!q||!target)return;
  const label=(p.active.stage==='inspect'?'Осмотрите: ':'Вернитесь: ')+(target.name||target.title);
  if($('quest-goal').textContent!==label)$('quest-goal').textContent=label;
  $('quest-step').textContent=p.active.stage==='inspect'?'1 / 2 · Найдите и откройте карточку':'2 / 2 · Поговорите и завершите задание';
  const dx=target.x-state.x,dy=target.y-state.y,dir=realtime?(()=>{const a=toScreen(state.x,state.y),b=toScreen(target.x,target.y);return{x:b.x-a.x,y:b.y-a.y};})():project(dx,dy),angle=Math.atan2(dir.y,dir.x)*180/Math.PI;
  $('quest-arrow').style.transform=`rotate(${angle}deg)`;$('quest-distance').textContent=Math.round(Math.hypot(dx,dy))+' м';
  $('quest-save').hidden=quests.isSaved();
}
function openJournal(){
  if(!state.ready||state.paused)return;clearInput();state.paused=true;journalView.render();$('journal-dialog').showModal();
}
function navigateTo(id){
  const poi=POIS.find(p=>p.id===id);if(!poi)return;
  selectedDestination=id;$('journal-dialog').close();
  showToast((poi.name||poi.title)+' отмечен на мини-карте');
}
function updateNavigation(){
  const target=navigationTarget();$('minimap-destination').hidden=!target;
  if(!target)return;
  const distance=Math.round(Math.hypot(target.x-state.x,target.y-state.y)),text=(target.name||target.title)+' · '+distance+'\u00a0м';
  if($('destination-name').textContent!==text)$('destination-name').textContent=text;
  $('destination-clear').hidden=!selectedDestination;
}
function closePlace(){$('place-dialog').close();}
function followTarget(){
  // The square frames the hotel to the left; farther north, frame the new row
  // around the player. Blend gradually so walking never snaps the camera.
  const north=clamp((-state.y-5)/25,0,1),offset=-14*getView();
  return {x:clamp(state.x+(-10+(offset+10)*north)/state.zoom,-15,75),y:clamp(state.y-(22-8*north)/state.zoom,LIMITS.minY-30,100)};
}
function update(dt){
  if(state.paused)return;
  state.time+=dt;
  if(ride){
    const travel=tramPosition(state.time,ride.direction);
    state.x=travel.x;state.y=travel.y;state.heading=travel.direction===-1?-travel.yaw:Math.PI-travel.yaw;state.walking=false;
    if(shouldExit(ride,travel))exitTram(travel);
  }else{
    let h=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
    let v=Number(keys.has('KeyS')||keys.has('ArrowDown'))-Number(keys.has('KeyW')||keys.has('ArrowUp'));
    if(!h&&!v){const stick=mobile.read();h=stick.x;v=stick.y;}
    const strength=Math.min(1,Math.hypot(h,v));
    const dir=realtime?realtime.direction(h/(Math.hypot(h,v)||1),v/(Math.hypot(h,v)||1)):screenDirection(h,v),speed=keys.has('ShiftLeft')||keys.has('ShiftRight')?PLAYER_SPEED.run:PLAYER_SPEED.walk;
    const next=moveCircle(state,dir.x*speed*strength*dt,dir.y*speed*strength*dt,.48,colliders,LIMITS);
    const distance=Math.hypot(next.x-state.x,next.y-state.y);state.walking=distance>.0001;
    if(distance>.0001)state.heading=Math.atan2(next.x-state.x,state.y-next.y);
    state.x=next.x;state.y=next.y;if(h)state.facing=Math.sign(h);
  }
  const t=1-Math.exp(-dt*3.5),target=followTarget();camera.x+=(target.x-camera.x)*t;camera.y+=(target.y-camera.y)*t;
  const north=state.y<-22;
  if(north!==northHeading){northHeading=north;$('title').textContent=north?'Проспект Мира':'Площадь Ленина';document.querySelector('.place-heading>span').textContent=north?'Две стороны проспекта · фасады и истории':'Знакомый город. Новый ракурс.';}
  const goal=questObjective(quests.snapshot());
  nearest=POIS.filter(p=>Math.hypot(state.x-p.x,state.y-p.y)<=p.radius).sort((a,b)=>Number(b.id===goal)-Number(a.id===goal)||Number(!!b.npc)-Number(!!a.npc)||Math.hypot(state.x-a.x,state.y-a.y)-Math.hypot(state.x-b.x,state.y-b.y))[0]||null;
  if(nearest!==hint){hint=nearest;if(nearest)$('interact-title').textContent=nearest.title;}
  updateTransit();updateQuestPanel();
}
function interact(){if(!state.ready||state.paused)return;if(!transitAction()&&nearest)openPlace(nearest);}
function exitTram(travel){
  const point=landingPoint(travel,colliders);if(!point)return false;
  ride=null;clearInput();Object.assign(state,point);showToast('Остановка «'+travel.stop.name+'». Приятной прогулки!');return true;
}
function transitAction(){
  if(!state.ready||state.paused)return false;
  if(ride){
    const travel=tramPosition(state.time,ride.direction);
    if(doorsOpen(travel))exitTram(travel);
    else {ride.exitRequested=!ride.exitRequested;showToast(ride.exitRequested?'Выход на следующей остановке заказан':'Продолжаем поездку');}
    updateTransit();return true;
  }
  const travel=fleet().find(t=>canBoard(state,t,colliders));if(!travel)return false;
  ride={direction:travel.direction,boardedStop:travel.stop.id,exitRequested:false};clearInput();state.x=travel.x;state.y=travel.y;
  showToast(document.documentElement.classList.contains('touch-ui')?'Вы в трамвае. Кнопка справа — выход на остановке':'Вы в трамвае. E — выйти или заказать следующую остановку');updateTransit();return true;
}
function updateTransit(){
  boardable=ride?null:fleet().find(t=>canBoard(state,t,colliders));
  $('tram-panel').hidden=!ride&&!boardable;$('interact').hidden=!!ride||!!boardable||!nearest;
  let status='',action='';
  if(ride){const t=tramPosition(state.time,ride.direction),open=doorsOpen(t);
    status=t.phase==='stopped'?'Остановка: '+t.stop.name:'Следующая: '+(t.stop?.name||'конечная');
    action=open?'Выйти из трамвая':ride.exitRequested?'Выход заказан · отменить':'Выйти на следующей';
  }else if(boardable){status=boardable.stop.name+' · '+(boardable.direction===-1?'в сторону Кирова':'к площади Ленина');action='Сесть в трамвай';}
  if($('tram-status').textContent!==status)$('tram-status').textContent=status;
  if($('tram-action-label').textContent!==action)$('tram-action-label').textContent=action;
  mobile.setAction(ride?(doorsOpen(tramPosition(state.time,ride.direction))?'Выйти':ride.exitRequested?'Отменить выход':'Следующая остановка'):boardable?'Сесть':nearest?(nearest.npc?'Поговорить':'Осмотреть'):'Подойдите ближе',!!ride||!!boardable||!!nearest);
}
function personEntity(id,x,y,color,time,moving=false,facing=1){return{id,x,y,bounds:bounds(rect(x,y,.7,.7)),person:{color,time,moving,facing}};}
function personSprite(person){
  const pose=person.moving?(Math.sin(person.time*10)>0?'person-left':'person-right'):'person-idle';
  const key=[pose,getView(),person.color].join(':');if(personColors.has(key))return personColors.get(key);
  const base=propViews.get(pose+':'+getView());if(!base)return null;
  const c=document.createElement('canvas');c.width=base.image.width;c.height=base.image.height;
  const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(base.image,0,0);
  const pixels=g.getImageData(0,0,c.width,c.height),data=pixels.data;
  const color=person.color.match(/[\da-f]{2}/gi).map(x=>parseInt(x,16));
  for(let i=0;i<data.length;i+=4)if(data[i]>55&&data[i]>data[i+1]*2.2&&data[i]>data[i+2]*2.2){
    const shade=Math.min(1.15,data[i]/190);for(let j=0;j<3;j++)data[i+j]=Math.min(255,Math.round(color[j]*shade));
  }
  g.putImageData(pixels,0,0);const sprite={...base,image:c,ppm:base.ppm/1.25};personColors.set(key,sprite);return sprite;
}
function drawPersonEntity(e,ghost=false){
  const p=toScreen(e.x,e.y),sprite=personSprite(e.person);ctx.globalAlpha=ghost?.58:1;
  if(sprite&&!ghost){ctx.fillStyle='#264e452b';ctx.beginPath();ctx.ellipse(p.x,p.y,ppm*.6,ppm*.23,0,0,Math.PI*2);ctx.fill();}
  if(!sprite){drawPerson(ctx,p.x,p.y,ppm*1.12,e.person.time,e.person.moving,e.person.color,e.person.facing,ghost,e.look);}
  else {const s=ppm/sprite.ppm;ctx.save();ctx.translate(p.x,p.y);ctx.scale(e.person.facing<0?-1:1,1);ctx.drawImage(sprite.image,-sprite.anchor[0]*s,-sprite.anchor[1]*s,sprite.image.width*s,sprite.image.height*s);ctx.restore();}
  ctx.globalAlpha=1;
}
function render(){
  labelCtx.clearRect(0,0,width,height);
  ctx.setTransform(dpr,0,0,dpr,0,0);if(realtime){ctx.clearRect(0,0,width,height);realtime.setFocus(state);}else{ctx.fillStyle='#e7ecde';ctx.fillRect(0,0,width,height);drawSprite({x:0,y:0,sprite:ground});
  for(const e of entities)if(e.id.startsWith('tree')||e.id.startsWith('lamp')||e.id==='monument'||e.id==='fountain')drawShadow(e);}
  const hero=personEntity('player',state.x,state.y,'#c99a43',state.time,state.walking,state.facing);
  const pedestrians=NPCS.map(n=>({...personEntity(n.id,n.x,n.y,n.color,state.time,false,1),look:n.look}));
  for(const w of WALKERS){
    const p=walkerAtTime(w,state.time),q=toScreen(p.x,p.y);if(q.x< -80||q.x>width+80||q.y< -80||q.y>height+100)continue;
    const projected=project(p.dx,p.dy);pedestrians.push({...personEntity(p.id,p.x,p.y,p.color,p.animationTime,p.moving,projected.x>=0?1:-1),look:p.look,heading:Math.atan2(p.dx,-p.dy)});
  }
  const vehicles=fleet().map(travel=>{
    const yaw=tramRenderYaw(travel.yaw),footprint=rect(0,0,TRAM.width,TRAM.length).map(p=>{const [x,y]=rotateTramPoint(p,yaw);return [x+travel.x,y+travel.y];});
    return {id:'tram-'+travel.direction,x:travel.x,y:travel.y,bounds:bounds(footprint),sprite:realtime?null:vehicleSprite(travel,yaw),opacity:travel.opacity,travel};
  });
  const sorted=[...entities,...(ride?[]:[hero]),...pedestrians,...vehicles].sort(depthCompare);
  let passedHero=false,covered=false;
  const hp=toScreen(state.x,state.y,2.2);
  if(realtime){realtime.render({focus:state,people:[{id:'player',x:hero.x,y:hero.y,color:hero.person.color,moving:hero.person.moving,time:hero.person.time,heading:state.heading},...pedestrians.map(e=>({id:e.id,x:e.x,y:e.y,color:e.person.color,moving:e.person.moving,time:e.person.time,heading:e.heading||0}))],trams:vehicles.map(v=>v.travel),ride});}
  else for(const e of sorted){
    if(e===hero){passedHero=true;drawPersonEntity(e);continue;}
    if(e.person){drawPersonEntity(e);continue;}
    drawSprite(e,e.opacity??1);
    if(passedHero&&(e.opacity??1)>.2){const r=spriteRect(e);if(hp.x>r.x&&hp.x<r.x+r.w&&hp.y>r.y&&hp.y<r.y+r.h){
      // Sample the cached alpha mask, not the framebuffer: transparent roof corners do not hide the player.
      if(e.sprite.mask){const px=Math.floor((hp.x-r.x)/r.w*e.sprite.image.width),py=Math.floor((hp.y-r.y)/r.h*e.sprite.image.height);if(e.sprite.mask[py*e.sprite.image.width+px]>100)covered=true;}
      else covered=true;
    }}
  }
  if(covered&&!realtime)drawPersonEntity(hero,true);
  const p=toScreen(state.x,state.y);
  if(!ride){ctx.strokeStyle=covered?'#fff1b9':'#f4edc8';ctx.lineWidth=1.5;ctx.beginPath();ctx.ellipse(p.x,p.y+1,ppm*.8,ppm*.35,0,0,Math.PI*2);ctx.stroke();}
  labelCtx.font='700 9px Arial';labelCtx.textAlign='center';labelCtx.fillStyle='#fff8e2';labelCtx.shadowColor='#244536';labelCtx.shadowBlur=3;if(!ride||tramPosition(state.time,ride.direction).phase!=='stopped')labelCtx.fillText(ride?'ВЫ В ТРАМВАЕ':'ВЫ',p.x,p.y-ppm*(ride?6.5:3.9));labelCtx.shadowBlur=0;
  poiHits.length=0;
  const objective=navigationTarget()?.id;
  for(const poi of POIS){
    const isGoal=poi.id===objective;
    const q=toScreen(poi.x,poi.y,poi.height+.3),near=poi===nearest;
    const bob=Math.sin(state.time*2+poi.x)*1.7;
    if(isGoal){ctx.beginPath();ctx.arc(q.x,q.y+bob,17,0,Math.PI*2);ctx.strokeStyle='#c79a42';ctx.lineWidth=3;ctx.stroke();}
    ctx.fillStyle=visited.has(poi.id)?'#75945f':near?'#c39d56':'#f6f0da';ctx.strokeStyle=near?'#faf2d4':'#729075';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.arc(q.x,q.y+bob,near?13:10,0,Math.PI*2);ctx.fill();ctx.stroke();
    labelCtx.fillStyle=visited.has(poi.id)||near?'#fff8df':'#4d7057';labelCtx.font='bold 12px Arial';labelCtx.textAlign='center';labelCtx.textBaseline='middle';labelCtx.fillText(isGoal?'!':visited.has(poi.id)?'✓':poi.npc?'…':'i',q.x,q.y+bob);labelCtx.textBaseline='alphabetic';
    if(poi.npc&&Math.hypot(state.x-poi.x,state.y-poi.y)<18){
      labelCtx.font='600 10px Arial';labelCtx.fillStyle='#f8f3df';labelCtx.shadowColor='#294d42';labelCtx.shadowBlur=3;labelCtx.fillText(poi.name,q.x,q.y+bob-18);labelCtx.shadowBlur=0;
    }
    poiHits.push({poi,x:q.x,y:q.y+bob,r:18});
  }
  for(const {travel,x:tx,y:ty} of vehicles)if(travel.phase==='stopped'&&Math.hypot(state.x-tx,state.y-ty)<65){
    const p=toScreen(tx,ty,6);labelCtx.font='600 11px Arial';labelCtx.textAlign='center';const label=(ride?.direction===travel.direction?'ВЫ · ':'')+travel.stop.name+' · остановка';
    const w=labelCtx.measureText(label).width+18;labelCtx.fillStyle='#36584ee8';labelCtx.fillRect(p.x-w/2,p.y-15,w,23);labelCtx.fillStyle='#fff0cc';labelCtx.fillText(label,p.x,p.y);
  }
  // A subtle edge veil keeps the prototype boundary out of the central composition.
  const fade=ctx.createLinearGradient(0,height-140,0,height);fade.addColorStop(0,'#e7ecde00');fade.addColorStop(1,'#e7ecde7a');ctx.fillStyle=fade;ctx.fillRect(0,height-140,width,140);
  return {covered,drawables:sorted.length};
}
let lastRender={covered:false,drawables:0};
function tick(now){
  const delta=lastTime?now-lastTime:16.67;lastTime=now;
  if(delta<150){intervals.push(delta);if(intervals.length>180)intervals.shift();}
  update(Math.min(delta/1000,.04));mobile.setPaused(state.paused);cityAudio.setQuiet(state.paused||document.hidden);cityAudio.updateTrams(state,fleet(),state.time);
  const before=performance.now();lastRender=render();updateNavigation();minimap?.draw(state,visited,now,navigationTarget());drawTimes.push(performance.now()-before);if(drawTimes.length>180)drawTimes.shift();
  if(++frame%30===0&&!$('diagnostics').hidden){const s=snapshot();$('diagnostics').textContent=`Canvas 2D · один участок\n${s.fps} FPS · рисование p95 ${s.drawMsP95} мс\nОбъектов ${s.drawables} · спрайтов ${s.spriteCount}\nРастр + маски ≈ ${s.rasterMiB} МиБ\nx ${s.player.x} / y ${s.player.y}\nF3 — скрыть`;}
  requestAnimationFrame(tick);
}
function snapshot(){
  const ordered=[...drawTimes].sort((a,b)=>a-b),rasterBytes=[...new Set([...sprites,...hotelViews.values(),...landmarkViews.values(),...buildingViews.values()])].reduce((s,a)=>s+a.image.width*a.image.height*4+(a.mask?.byteLength||0),0);
  return {renderMode:realtime?'3d':'2d',cameraYaw:realtime?.yaw??null,realtimeStats:realtime?.stats??null,cozyBuildings:realtime?realtime.buildingIds:entities.filter(e=>e.sprite===buildingViews.get(e.id+':'+getView())).map(e=>e.id),achievements:achievementProgress(quests.snapshot()).filter(a=>a.earned).map(a=>a.id),navigation:navigationTarget()?.id||null,quests:quests.snapshot(),people:{walkers:WALKERS.map(w=>walkerAtTime(w,state.time)),npcs:NPCS.map(n=>({id:n.id,x:n.x,y:n.y}))},tramCacheSize:tram?.size||0,ride:ride?{...ride}:null,boardable:boardable?.stop.id||null,audio:cityAudio.snapshot(),trams:fleet(),tram:tramPosition(state.time),minimap:minimap?.snapshot(),heading:state.heading,view:getView()===-1?'southwest':'southeast',facades:editor?.configs(),ready:state.ready,paused:state.paused,player:{x:+state.x.toFixed(3),y:+state.y.toFixed(3),walking:state.walking},camera:{...camera},zoom:state.zoom,nearest:nearest?.id??null,visited:[...visited],covered:lastRender.covered,drawables:lastRender.drawables,spriteCount:sprites.size,rasterMiB:+(rasterBytes/1048576).toFixed(1),readyMs:Math.round(readyMs),fps:intervals.length?Math.round(1000/(intervals.reduce((a,b)=>a+b,0)/intervals.length)):0,drawMsP95:+(ordered[Math.floor(ordered.length*.95)]||0).toFixed(2),resources:performance.getEntriesByType('resource').map(r=>({name:r.name.split('/').slice(-2).join('/'),bytes:r.encodedBodySize}))};
}
window.__iso2dDebug=Object.freeze({snapshot,project:(x,y,z=0)=>toScreen(x,y,z),pois:()=>POIS.map(p=>({id:p.id,x:p.x,y:p.y,radius:p.radius})),colliders:()=>colliders.map(c=>({polygon:c.polygon,holes:c.holes}))});

function alphaMask(sprite){
  const c=document.createElement('canvas');c.width=sprite.image.width;c.height=sprite.image.height;
  const m=c.getContext('2d',{willReadFrequently:true});m.drawImage(sprite.image,0,0);const rgba=m.getImageData(0,0,c.width,c.height).data;
  sprite.mask=new Uint8Array(c.width*c.height);for(let i=0;i<sprite.mask.length;i++)sprite.mask[i]=rgba[i*4+3];c.width=c.height=1;
}
function releaseSprite(sprite){sprite.mask=null;if(sprite.image instanceof HTMLCanvasElement)sprite.image.width=sprite.image.height=1;}
function bakeScene(){
  for(const sprite of sprites)releaseSprite(sprite);
  entities.length=colliders.length=0;sprites.clear();hotel=hotelViews.get(getView());
  if(realtime){
    const dummy={image:document.createElement('canvas'),ppm:1,anchor:[0,0]};
    for(const b of [...(district.contextBuildings||[]),...district.buildings]){const B=bounds(b.polygon);b.x=(B.minX+B.maxX)/2;b.y=(B.minY+B.maxY)/2;makeEntity(b.id,b.x,b.y,dummy,b.polygon,true,b.holes);}
    makeEntity('monument',MONUMENT.x,MONUMENT.y,dummy,MONUMENT_FOOTPRINT);
    for(const p of LANDSCAPE_PROPS)makeEntity(p.id,p.x,p.y,dummy,p.polygon);
    tram=new Map();return;
  }
  ground=groundSprite([...(district.contextBuildings||[]),...district.buildings.filter(b=>['hotel','theatre','officers','annex','mira26','mira28','mira30','mira32','mira34','mira36','mira38','mira40','mira42','mira44','mira46','mira48','mira50','mira52','mira54','mira55','mira31','mira33','mira35','mira37','mira39','mira41','mira43','mira45','mira47','mira49','mira51','mira53'].includes(b.id))],Array.from({length:4},(_,i)=>flowerViews.get(i+':'+getView())));sprites.add(ground);
  [...(district.contextBuildings||[]),...district.buildings].forEach((b,i)=>{
    const B=bounds(b.polygon);b.x=(B.minX+B.maxX)/2;b.y=(B.minY+B.maxY)/2;
    if(b.id==='hotel')makeEntity('hotel',0,0,hotel,b.polygon);
    else makeEntity(b.id,b.x,b.y,sceneBuildingSprite(b,facadeDefinitions.get(b.id),editor.get(b.id),i),b.polygon,true,b.holes);
  });
  makeEntity('monument',MONUMENT.x,MONUMENT.y,landmarkViews.get('monument:'+getView()),MONUMENT_FOOTPRINT);
  const propSprites=new Map();
  const spriteFor=p=>{
    const key=[p.kind,p.variant,p.w,p.d].join(':');if(propSprites.has(key))return propSprites.get(key);
    const benchTurn=p.kind==='avenueBench'?(p.variant===-1?3:1):(p.variant||0);
    const kind=p.kind==='alleyTree'?'tree':p.kind==='avenueBench'||p.kind==='squareBench'||p.kind==='bench'?'bench'+(benchTurn?'-'+benchTurn:''):p.kind==='hedge'?(p.polygon&&Math.abs(p.polygon[1][0]-p.polygon[0][0])<2?'hedge-1':'hedge'):p.kind==='alleyLamp'?'lamp':p.kind;
    const source=propViews.get(kind+':'+getView());
    const scale=p.kind==='pine'?[.76,.88,.68][p.variant]:p.kind==='alleyTree'?[1,1.12,.85,.94][p.variant]:1;
    const sprite=source?{...source,ppm:source.ppm/scale}:landmarkViews.get('fountain:'+getView());
    propSprites.set(key,sprite);return sprite;
  };
  for(const p of LANDSCAPE_PROPS)makeEntity(p.id,p.x,p.y,spriteFor(p),p.polygon);
  tram=new Map();
  for(const sprite of sprites)if(sprite!==ground)alphaMask(sprite);
}
// Only the encountered angle/door combinations are baked. LRU eviction releases
// both the canvas and alpha mask, so following bends cannot grow memory forever.
function vehicleSprite(travel,yaw){
  const door=Math.round(travel.doors*4),key=[travel.direction,yaw,door].join(':');
  if(tram.has(key)){const cached=tram.get(key);tram.delete(key);tram.set(key,cached);return cached;}
  const base=tramViews.get([travel.direction,door,getView()].join(':'));
  const sprite=base?transformTramSprite(base,yaw):tramSprite(door/4,travel.direction,yaw);alphaMask(sprite);sprites.add(sprite);tram.set(key,sprite);
  if(tram.size>TRAM_CACHE_LIMIT){const first=tram.keys().next().value,old=tram.get(first);tram.delete(first);sprites.delete(old);releaseSprite(old);}
  return sprite;
}
function sceneBuildingSprite(building,definition,config,index=0){
  const baked=buildingViews.get(building.id+':'+getView());
  if(baked&&(!definition||matchesBakedFacade(config,baked.renderConfig)))return baked;
  return definition?facadeSprite(building,definition,config):buildingSprite(building,index);
}
function changeView(sign){
  if(getView()===sign)return;
  clearInput();setView(sign);bakeScene();updateViewLabel();
  showToast(sign===-1?'Вид к фасадам чётной стороны проспекта':'Вид к нечётной стороне: «Александровский» и дома №31–55');
}
function updateViewLabel(){$('view-label').textContent=realtime?'Повернуть вид':getView()===-1?'К нечётной стороне':'К чётной стороне';}
function applyFacades(configs,selected){
  if(realtime){realtime.applyFacades(configs,[...facadeDefinitions.values()],{facadeVolumes,facadeFrames,facadeHeight,drawElevation,matchesBakedFacade});focusHouse(selected);showToast('Фасады обновлены. '+facadeDefinitions.get(selected).title);return;}
  changeView(facadeView(district.buildings.find(b=>b.id===selected),facadeDefinitions.get(selected)));
  const prepared=Object.entries(configs).map(([id,config])=>{const e=entities.find(e=>e.id===id),b=district.buildings.find(b=>b.id===id),sprite=sceneBuildingSprite(b,facadeDefinitions.get(id),config);if(!sprite.mask)alphaMask(sprite);return {e,sprite};});
  for(const {e,sprite} of prepared){if(e.sprite===sprite)continue;sprites.delete(e.sprite);releaseSprite(e.sprite);e.sprite=sprite;sprites.add(sprite);}
  focusHouse(selected);
  showToast('Фасады обновлены. '+facadeDefinitions.get(selected).title);
}
function focusHouse(id){
  const poi=POIS.find(p=>p.id===id);if(!poi)return;
  clearInput();state.x=poi.x;state.y=poi.y;Object.assign(camera,followTarget());
}
async function boot(){
  if(!ctx)throw new Error('Этот браузер не поддерживает Canvas 2D.');
  const fetchJson=async name=>{const r=await fetch(new URL(name,import.meta.url));if(!r.ok)throw new Error(`Не удалось загрузить ${name}`);return r.json();};
  const names=['cozy-alexandrovsky.json','cozy-alexandrovsky-sw.json','cozy-monument.json','cozy-monument-sw.json','cozy-fountain.json','cozy-fountain-sw.json','cozy-theatre.json','cozy-theatre-sw.json','cozy-officers.json','cozy-officers-sw.json','cozy-annex.json','cozy-annex-sw.json','cozy-mira26.json','cozy-mira26-sw.json','cozy-mira28.json','cozy-mira28-sw.json','cozy-mira30.json','cozy-mira30-sw.json','cozy-mira32.json','cozy-mira32-sw.json','cozy-mira34.json','cozy-mira34-sw.json','cozy-mira36.json','cozy-mira36-sw.json','cozy-mira38.json','cozy-mira38-sw.json','cozy-mira40.json','cozy-mira40-sw.json','cozy-mira42.json','cozy-mira42-sw.json','cozy-mira44.json','cozy-mira44-sw.json','cozy-mira46.json','cozy-mira46-sw.json','cozy-mira48.json','cozy-mira48-sw.json','cozy-mira50.json','cozy-mira50-sw.json','cozy-mira52.json','cozy-mira52-sw.json','cozy-mira54.json','cozy-mira54-sw.json','cozy-mira55.json','cozy-mira55-sw.json','cozy-mira31.json','cozy-mira31-sw.json','cozy-mira33.json','cozy-mira33-sw.json','cozy-mira35.json','cozy-mira35-sw.json','cozy-mira37.json','cozy-mira37-sw.json','cozy-mira39.json','cozy-mira39-sw.json','cozy-mira41.json','cozy-mira41-sw.json','cozy-mira43.json','cozy-mira43-sw.json','cozy-mira45.json','cozy-mira45-sw.json','cozy-mira47.json','cozy-mira47-sw.json','cozy-mira49.json','cozy-mira49-sw.json','cozy-mira51.json','cozy-mira51-sw.json','cozy-mira53.json','cozy-mira53-sw.json'];
  const [data,catalog,...resources]=await Promise.all((real3d?['district.json','facades.json']:['district.json','facades.json','cozy-people-props.json','cozy-tram.json','cozy-context.json','cozy-flowers.json',...names]).map(fetchJson));
  const [propCatalog,tramCatalog,contextCatalog,flowerCatalog,...metas]=resources;
  district=data;
  if(!real3d){await Promise.all(Object.entries(propCatalog.assets).map(async ([name,meta])=>{const image=new Image();image.src=new URL(meta.file,import.meta.url).href;await image.decode();propViews.set(name.replace(/-sw$/,'')+':'+(name.endsWith('-sw')?-1:1),{image,ppm:meta.pixelsPerMeter,anchor:meta.anchor});}));
  await Promise.all(Object.values(tramCatalog.assets).map(async meta=>{const image=new Image();image.src=new URL(meta.file,import.meta.url).href;await image.decode();tramViews.set([meta.direction,meta.door,meta.view].join(':'),{image,ppm:meta.pixelsPerMeter,anchor:meta.anchor});}));
  await Promise.all(Object.values(contextCatalog.assets).map(async meta=>{const image=new Image();image.src=new URL(meta.file,import.meta.url).href;await image.decode();buildingViews.set(meta.id+':'+meta.view,{image,ppm:meta.pixelsPerMeter,anchor:meta.anchor});}));
  await Promise.all(Object.values(flowerCatalog.assets).map(async meta=>{const image=new Image();image.src=new URL(meta.file,import.meta.url).href;await image.decode();flowerViews.set(meta.variant+':'+meta.view,{image,ppm:meta.pixelsPerMeter,anchor:meta.anchor});}));
  await Promise.all(metas.map(async (meta,i)=>{const image=new Image();image.src=new URL(meta.file,import.meta.url).href;await image.decode();const sprite={image,ppm:meta.pixelsPerMeter,anchor:meta.anchor,renderConfig:meta.renderConfig};if(i<2)hotelViews.set(i===0?1:-1,sprite);else if(i<6)landmarkViews.set((i<4?'monument':'fountain')+':'+(i%2===0?1:-1),sprite);else buildingViews.set((['theatre','officers','annex','mira26','mira28','mira30','mira32','mira34','mira36','mira38','mira40','mira42','mira44','mira46','mira48','mira50','mira52','mira54','mira55','mira31','mira33','mira35','mira37','mira39','mira41','mira43','mira45','mira47','mira49','mira51','mira53'][Math.floor((i-6)/2)])+':'+(i%2===0?1:-1),sprite);}));
  }else{
    const {createCozyRealtime}=await import('./cozy-runtime.js');
    const params=new URLSearchParams(location.search),house=params.get('house'),building=district.buildings.find(b=>b.id===house),B=building?bounds(building.polygon):null,place=params.get('place');
    const initialPosition=B?{x:(B.minX+B.maxX)/2,y:(B.minY+B.maxY)/2}:params.get('preview')==='tram'?{x:36,y:41}:place==='alley'?{x:promenadeX(-265),y:-265}:place==='fountain'?{x:FOUNTAIN.x+6.4,y:FOUNTAIN.y}:place==='monument'?{x:MONUMENT.x,y:MONUMENT.y}:SPAWN;
    realtime=await createCozyRealtime({mount:$('app'),base:new URL('../../cozy-3d/',import.meta.url),district,initialPosition,landscape:{props:LANDSCAPE_PROPS,monument:MONUMENT,paths:PATHS,square:SQUARE,squareBeds:SQUARE_BEDS,squareFlowers:SQUARE_FLOWERS,alleyFlowers:ALLEY_FLOWERS,ribbon},avenue:{parks:PARKS,crossStreets:CROSS_STREETS,samples:avenueSamples,trackCenterX,trackHalfWidth:AVENUE.trackHalfWidth,halfGauge:AVENUE.halfGauge}});
    document.documentElement.classList.add('cozy-real3d');$('cozy-orbit').hidden=false;document.querySelector('.mode').textContent='3D · ПРОБНАЯ ПРОГУЛКА';
    document.querySelector('.compare').href='./index.html';document.querySelector('.compare').textContent='Вернуться в 2D ↗';
  }
  for(const b of district.buildings){const B=bounds(b.polygon);b.x=(B.minX+B.maxX)/2;b.y=(B.minY+B.maxY)/2;}
  for(const definition of catalog.buildings){
    facadeDefinitions.set(definition.id,definition);
    const building=district.buildings.find(b=>b.id===definition.id),f=frontFrame(building,definition),point=f.point(f.length*.5,0,7);
    POIS.push({id:definition.id,x:point[0],y:point[1],height:1.5,radius:7,title:definition.title,eyebrow:definition.eyebrow||'ФАСАДЫ ПРОСПЕКТА МИРА',text:definition.note,observe:definition.subtitle+'. Рассмотрите детали фасада с разных ракурсов.',source:definition.sources[0].url});
  }
  editor=createFacadeEditor({catalog:catalog.buildings,buildings:district.buildings,onApply:applyFacades,onOpen(){clearInput();state.paused=true;},onClose(note){resume();if(note)showToast(note);}});
  if(realtime)try{realtime.applyFacades(editor.configs(),catalog.buildings,{facadeVolumes,facadeFrames,facadeHeight,drawElevation,matchesBakedFacade});}
  catch(error){console.warn('Не удалось отобразить сохранённые фасады в 3D',error);showToast('Сохранённые настройки остались в браузере. Откройте их в 2D-конструкторе.');}
  $('open-facades').onclick=()=>{if(ride){showToast('Конструктор доступен после выхода из трамвая');return;}if(state.ready&&!state.paused)editor.open(nearest?.id);};
  $('view-toggle').onclick=()=>{if(state.ready&&!state.paused){if(realtime)realtime.rotate(Math.PI/2);else changeView(-getView());}};
  minimap=createMinimap($('minimap-canvas'),$('minimap-location'),{buildings:[...(district.contextBuildings||[]),...district.buildings],pois:POIS});
  journalView=createJournalView($('journal-dialog'),{progress:()=>quests.snapshot(),pois:POIS,onNavigate:navigateTo});
  bakeScene();updateViewLabel();updateDiscovery();updateQuestPanel();
  const requestedHouse=new URLSearchParams(location.search).get('house');
  if(facadeDefinitions.has(requestedHouse)){changeView(facadeView(district.buildings.find(b=>b.id===requestedHouse),facadeDefinitions.get(requestedHouse)));focusHouse(requestedHouse);}
  const requestedPlace=new URLSearchParams(location.search).get('place');
  if(!facadeDefinitions.has(requestedHouse)&&['monument','fountain'].includes(requestedPlace)){changeView(1);focusHouse(requestedPlace);}
  if(!facadeDefinitions.has(requestedHouse)&&requestedPlace==='alley'){changeView(1);state.x=promenadeX(-265);state.y=-265;Object.assign(camera,followTarget());}
  if(!facadeDefinitions.has(requestedHouse)&&new URLSearchParams(location.search).get('preview')==='tram'){changeView(1);Object.assign(state,landingPoint(tramPosition(0,-1),colliders));Object.assign(camera,followTarget());}
  resize();state.ready=true;readyMs=performance.now()-startedAt;$('loading').hidden=true;canvas.focus({preventScroll:true});requestAnimationFrame(tick);
  if(new URLSearchParams(location.search).get('facades')==='1'){
    $('open-facades').hidden=false;
    editor.open(facadeDefinitions.has(requestedHouse)?requestedHouse:nearest?.id);
  }
}
window.addEventListener('resize',resize);
window.addEventListener('keydown',e=>{
  if(!state.ready)return;
  if(e.code==='F3'){e.preventDefault();if(!e.repeat)$('diagnostics').hidden=!$('diagnostics').hidden;return;}
  if($('place-dialog').open||$('pause-dialog').open||$('facade-dialog').open||$('journal-dialog').open)return;
  const controlled=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','ShiftLeft','ShiftRight','KeyE','KeyR','KeyQ','KeyJ','Escape','Equal','Minus'];
  if(!controlled.includes(e.code))return;e.preventDefault();keys.add(e.code);if(e.repeat)return;
  if(e.code==='KeyJ')openJournal();
  if(e.code==='KeyE')interact();
  if(e.code==='KeyQ'){if(realtime)realtime.rotate(Math.PI/2);else changeView(-getView());}if(e.code==='KeyR')reset();if(e.code==='Escape')pause();if(e.code==='Equal')zoomBy(.1);if(e.code==='Minus')zoomBy(-.1);
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',()=>{clearInput();pause();cityAudio.setQuiet(true);});
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInput();pause();cityAudio.setQuiet(true);}});
canvas.addEventListener('wheel',e=>{e.preventDefault();if(state.ready&&!state.paused)zoomBy(e.deltaY>0?-.08:.08);},{passive:false});
canvas.addEventListener('pointermove',e=>{canvas.style.cursor=poiHits.some(p=>Math.hypot(p.x-e.clientX,p.y-e.clientY)<p.r)?'pointer':'default';});
canvas.addEventListener('click',e=>{if(!state.ready||state.paused)return;canvas.focus({preventScroll:true});const hit=poiHits.find(p=>Math.hypot(p.x-e.clientX,p.y-e.clientY)<p.r);if(hit)openPlace(hit.poi);});
$('zoom-in').onclick=()=>zoomBy(.1);$('zoom-out').onclick=()=>zoomBy(-.1);$('reset').onclick=reset;$('pause').onclick=pause;
$('cozy-orbit-left').onclick=()=>realtime?.rotate(-Math.PI/8);$('cozy-orbit-right').onclick=()=>realtime?.rotate(Math.PI/8);
let cozyOrbitPointer=null,cozyOrbitX=0;const cozyOrbitDrag=$('cozy-orbit-drag');
cozyOrbitDrag.addEventListener('pointerdown',e=>{if(!realtime||state.paused)return;cozyOrbitPointer=e.pointerId;cozyOrbitX=e.clientX;cozyOrbitDrag.setPointerCapture(e.pointerId);e.preventDefault();});
cozyOrbitDrag.addEventListener('pointermove',e=>{if(e.pointerId!==cozyOrbitPointer)return;realtime?.rotate((e.clientX-cozyOrbitX)*.012);cozyOrbitX=e.clientX;});
for(const type of ['pointerup','pointercancel','lostpointercapture'])cozyOrbitDrag.addEventListener(type,e=>{if(e.pointerId===cozyOrbitPointer)cozyOrbitPointer=null;});
$('card-close').onclick=closePlace;$('card-x').onclick=closePlace;$('place-dialog').addEventListener('close',resume);
$('resume').onclick=()=>$('pause-dialog').close();$('pause-reset').onclick=()=>{reset();$('pause-dialog').close();};$('pause-dialog').addEventListener('close',resume);
$('tram-action').onclick=transitAction;
$('quest-total').onclick=openJournal;
$('journal-x').onclick=()=>{ $('journal-dialog').close(); };$('journal-close').onclick=()=>{ $('journal-dialog').close(); };$('journal-dialog').addEventListener('close',resume);
$('destination-clear').onclick=()=>{selectedDestination=null;updateNavigation();};
$('quest-cancel').onclick=()=>{quests.dispatch({type:'cancel'},state,POIS);updateQuestPanel();showToast('Поручение отменено');};
$('retry').onclick=()=>location.reload();
boot().catch(error=>{console.error(error);$('loading').querySelector('strong').textContent='Не удалось открыть площадь';$('loading').querySelector('p').textContent=error.message;$('loading').querySelector('.spinner').hidden=true;$('retry').hidden=false;});



