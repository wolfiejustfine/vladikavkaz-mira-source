import type {StepSurface} from './audio-world';
import type {DoorSound} from './tram-door-audio';
import {TRAM_DOOR_SECONDS} from './activity-motion.ts';
export const dbGain=(db:number)=>10**(db/20);
function random(seed:number){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296*2-1;};}
export function makeStepSamples(rate:number,surface:StepSurface,variant:number){
  const length=Math.ceil(rate*.24),data=new Float32Array(length),noise=random(4531+variant*781+(surface==='stone'?0:surface==='asphalt'?97:231));let low=0;
  for(let i=0;i<length;i++){const t=i/rate,n=noise();low=low*.7+n*.3;const attack=Math.min(1,t/.004),decay=Math.exp(-t/(surface==='gravel'?.065:.032));const thud=Math.sin(2*Math.PI*(surface==='stone'?110:78)*t)*Math.exp(-t/.043);const crunch=surface==='gravel'?n*.28*Math.exp(-t/.085)*(1+.3*Math.sin(t*370)):0;data[i]=attack*(low*.56*decay+thud*.25+crunch);}
  return data;
}
export function makeAmbienceSamples(rate:number,kind:'river'|'tram'){
  const data=new Float32Array(rate*4),noise=random(kind==='river'?482631:85613);let brown=0,slow=0;
  for(let i=0;i<data.length;i++){const t=i/rate,n=noise();brown=.985*brown+.015*n;slow=.9995*slow+.0005*n;data[i]=kind==='river'?(brown*3.2+n*.15)*(.85+.12*Math.sin(t*Math.PI*.5)):(brown*1.7+n*.055)*( .7+.3*Math.sin(t*2*Math.PI*12)**2)+slow*.1;}
  return data;
}
/** Original synthesized pneumatic slide and latch, timed to one door movement. */
export function makeTramDoorSamples(rate:number,kind:DoorSound){
  const length=Math.ceil(rate*TRAM_DOOR_SECONDS),data=new Float32Array(length),noise=random(kind==='opening'?4913:9271);let low=0,phase=0;
  for(let i=0;i<length;i++){
    const t=i/rate,n=noise();low=low*.96+n*.04;
    const envelope=Math.sin(Math.PI*t/TRAM_DOOR_SECONDS)**2;
    phase+=2*Math.PI*(kind==='opening'?190+55*t:245-55*t)/rate;
    const latchTime=kind==='opening'?.04:.95,u=t-latchTime;
    const latch=u>=0?Math.sin(2*Math.PI*115*u)*Math.exp(-u*42)*Math.min(1,u/.004)*.12:0;
    data[i]=(.12*low+.025*n+.026*Math.sin(phase))*envelope+latch;
  }
  return data;
}
/** Original soft wheel impacts, looped and speed-scaled by the tram. */
export function makeTramWheelSamples(rate:number){
  const data=new Float32Array(rate),noise=random(91763);
  for(let i=0;i<data.length;i++){
    const t=i/rate,n=noise();let value=0;
    for(const hit of [.04,.18,.54,.68]){const u=t-hit;if(u>=0&&u<.15)value+=(.21*Math.sin(2*Math.PI*118*u)+.09*n)*Math.exp(-u*35)*Math.min(1,u/.004);}
    data[i]=value;
  }
  return data;
}
export function makeTramBellSamples(rate:number){
  const data=new Float32Array(Math.ceil(rate*1.5));
  for(let i=0;i<data.length;i++){
    const t=i/rate;let value=0;
    for(const hit of [0,.23]){const u=t-hit;if(u>=0)value+=.14*(Math.sin(2*Math.PI*830*u)+.42*Math.sin(2*Math.PI*1660*u)+.19*Math.sin(2*Math.PI*2470*u))*Math.exp(-u*4.5)*Math.min(1,u/.004);}
    data[i]=value*Math.min(1,Math.max(0,(1.5-t)/.03));
  }
  return data;
}
export function bufferFrom(context:BaseAudioContext,data:Float32Array){const buffer=context.createBuffer(1,data.length,context.sampleRate);buffer.copyToChannel(data as Float32Array<ArrayBuffer>,0);return buffer;}
export function makeSoundBank(context:BaseAudioContext){return{river:bufferFrom(context,makeAmbienceSamples(context.sampleRate,'river')),tram:bufferFrom(context,makeAmbienceSamples(context.sampleRate,'tram')),wheels:bufferFrom(context,makeTramWheelSamples(context.sampleRate)),bell:bufferFrom(context,makeTramBellSamples(context.sampleRate)),doors:{opening:bufferFrom(context,makeTramDoorSamples(context.sampleRate,'opening')),closing:bufferFrom(context,makeTramDoorSamples(context.sampleRate,'closing'))},steps:Object.fromEntries(['stone','asphalt','gravel'].map(s=>[s,Array.from({length:4},(_,i)=>bufferFrom(context,makeStepSamples(context.sampleRate,s as StepSurface,i)))])) as Record<StepSurface,AudioBuffer[]>};}
export function createSpatialPanner(context:BaseAudioContext,refDistance:number,maxDistance:number){const p=context.createPanner();p.panningModel='equalpower';p.distanceModel='inverse';p.refDistance=refDistance;p.maxDistance=maxDistance;p.rolloffFactor=.9;return p;}
/** The same headroom/limiter chain is used by the game and offline signal checks. */
export function createMixer(context:BaseAudioContext,destination:AudioNode=context.destination){const master=context.createGain(),headroom=context.createGain(),limiter=context.createDynamicsCompressor(),analyser=context.createAnalyser();headroom.gain.value=dbGain(-6);master.gain.value=0;limiter.threshold.value=-6;limiter.knee.value=3;limiter.ratio.value=12;limiter.attack.value=.003;limiter.release.value=.18;analyser.fftSize=256;master.connect(headroom).connect(limiter).connect(analyser).connect(destination);return{master,analyser};}
