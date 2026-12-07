export interface TouchVector {x:number;y:number}
export function stickVector(dx:number,dy:number,radius:number,dead=.12):TouchVector {
  const distance=Math.hypot(dx,dy),amount=Math.min(1,distance/Math.max(1,radius));
  if(amount<=dead||!distance)return{x:0,y:0};
  const scale=(amount-dead)/(1-dead)/distance;return{x:dx*scale,y:dy*scale};
}

/** One pointer owns the stick; a second pointer can independently tap actions. */
export function createTouch3D(enabled:()=>boolean,canMove:()=>boolean,onAction:()=>void){
  const root=document.documentElement,stick=document.getElementById('touch-stick')!,knob=document.getElementById('touch-knob')!,button=document.getElementById('touch-action') as HTMLButtonElement;
  const coarse=matchMedia('(any-pointer: coarse)');let pointer:number|null=null,actionPointer:number|null=null,vector:TouchVector={x:0,y:0};
  const reveal=()=>{if(coarse.matches||navigator.maxTouchPoints>0)root.classList.add('touch-ui');};reveal();coarse.addEventListener('change',reveal);
  function reset(all=true){if(all){const actionId=actionPointer;actionPointer=null;if(actionId!==null&&button.hasPointerCapture(actionId))button.releasePointerCapture(actionId);}const id=pointer;pointer=null;vector={x:0,y:0};knob.style.transform='translate(0px,0px)';if(id!==null&&stick.hasPointerCapture(id))stick.releasePointerCapture(id);}
  function move(event:PointerEvent){const rect=stick.getBoundingClientRect(),dx=event.clientX-rect.left-rect.width/2,dy=event.clientY-rect.top-rect.height/2,radius=rect.width*.32,d=Math.hypot(dx,dy)||1,scale=Math.min(1,radius/d);vector=stickVector(dx,dy,radius);knob.style.transform=`translate(${dx*scale}px,${dy*scale}px)`;}
  stick.addEventListener('pointerdown',event=>{if(pointer!==null||!enabled()||!canMove()||event.button!==0)return;event.preventDefault();pointer=event.pointerId;stick.setPointerCapture(pointer);move(event);});
  stick.addEventListener('pointermove',event=>{if(event.pointerId!==pointer)return;event.preventDefault();if(!enabled()||!canMove())reset();else move(event);});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(name,event=>{if((event as PointerEvent).pointerId===pointer)reset(false);});
  button.addEventListener('pointerdown',event=>{if(event.button!==0||button.disabled||actionPointer!==null||!enabled())return;event.preventDefault();actionPointer=event.pointerId;button.setPointerCapture(event.pointerId);});
  button.addEventListener('pointerup',event=>{if(event.pointerId!==actionPointer)return;event.preventDefault();actionPointer=null;setTimeout(()=>{if(enabled()&&!button.disabled)onAction();},0);});
  for(const name of ['pointercancel','lostpointercapture'])button.addEventListener(name,event=>{if((event as PointerEvent).pointerId===actionPointer)actionPointer=null;});
  button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(event.detail===0&&enabled()&&!button.disabled)onAction();});
  window.addEventListener('pointerdown',event=>{if(event.pointerType==='touch')root.classList.add('touch-ui');});
  window.addEventListener('blur',()=>reset());window.addEventListener('resize',()=>reset());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});
  return {read:()=>vector,reset,setAction(label:string,available:boolean){if(button.textContent!==label)button.textContent=label;button.disabled=!available;stick.setAttribute('aria-disabled',String(!canMove()));}};
}
