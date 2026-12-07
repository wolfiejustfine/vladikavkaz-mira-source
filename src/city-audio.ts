import {AudioWorld,StepCadence} from './audio-world';
import type {StepSurface} from './audio-world';
import {makeSoundBank,createMixer,createSpatialPanner,dbGain} from './audio-synth';
import {volumeGain} from './walk-settings';
import type {WalkSettings} from './walk-settings';
import type {Position} from './player';
import {TramDoorEvents,TramBellEvents,tramDoorDistanceFade} from './tram-door-audio';
import type {RouteStop} from './activity-motion';
import type {DoorSound} from './tram-door-audio';
export interface TramSound {x:number;y:number;z:number;speed:number;enabled:boolean}
const smooth=(parameter:AudioParam,value:number,now:number)=>{parameter.cancelScheduledValues(now);parameter.setTargetAtTime(value,now,.035);};
export class CityAudio {
  private context:AudioContext|null=null;private bank:ReturnType<typeof makeSoundBank>|null=null;private mixer:ReturnType<typeof createMixer>|null=null;
  private river:PannerNode|null=null;private tram:PannerNode|null=null;private riverGain:GainNode|null=null;private tramGain:GainNode|null=null;private doorGain:GainNode|null=null;private wheelGain:GainNode|null=null;private motor:OscillatorNode[]=[];private tramLoop:AudioBufferSourceNode|null=null;private wheelLoop:AudioBufferSourceNode|null=null;
  private settings:WalkSettings;private playing=false;private previewing=false;private unavailable=false;private epoch=0;private previewTimer=0;private updateTime=0;
  private voices=new Set<AudioBufferSourceNode>();private voiceCleanup=new Map<AudioBufferSourceNode,()=>void>();private cadence=new StepCadence();private steps=0;private surfaces={stone:0,asphalt:0,gravel:0};private lastSurface:StepSurface='stone';
  private riverDistance=Infinity;private tramDistance=Infinity;private riverLevel=0;private tramLevel=0;private peakArray=new Float32Array(256);private statusChanged:()=>void=()=>{};
  private doorEvents=new TramDoorEvents();private bellEvents=new TramBellEvents();private doorVoices=new Set<AudioBufferSourceNode>();private bellVoices=new Set<AudioBufferSourceNode>();private doorCounts={opening:0,closing:0};private bellCount=0;private doorLevel=0;private wheelLevel=0;
  constructor(readonly world:AudioWorld,settings:WalkSettings){this.settings=settings;}
  onStatus(listener:()=>void){this.statusChanged=listener;}
  status(){if(this.unavailable)return'Звук недоступен в этом браузере. Прогулка работает без него.';if(this.settings.muted||!this.settings.volume)return'Звук выключен.';if(!this.context)return'Звук включится после начала прогулки.';return this.context.state==='running'?'Звук включён.':'Звук на паузе.';}
  private init(){
    if(this.context||this.unavailable)return;
    try{const context=new AudioContext({latencyHint:'interactive'});this.context=context;this.bank=makeSoundBank(context);this.mixer=createMixer(context);this.river=createSpatialPanner(context,25,200);this.tram=createSpatialPanner(context,12,140);this.riverGain=context.createGain();this.tramGain=context.createGain();this.riverGain.gain.value=this.tramGain.gain.value=0;
      const river=context.createBufferSource();river.buffer=this.bank.river;river.loop=true;const riverFilter=context.createBiquadFilter();riverFilter.type='lowpass';riverFilter.frequency.value=2400;river.connect(riverFilter).connect(this.riverGain).connect(this.river).connect(this.mixer.master);river.start();
      const noise=context.createBufferSource();noise.buffer=this.bank.tram;noise.loop=true;const trackFilter=context.createBiquadFilter();trackFilter.type='lowpass';trackFilter.frequency.value=800;const trackGain=context.createGain();trackGain.gain.value=.7;noise.connect(trackFilter).connect(trackGain).connect(this.tramGain).connect(this.tram).connect(this.mixer.master);noise.start();this.tramLoop=noise;
      this.doorGain=context.createGain();this.doorGain.gain.value=0;this.doorGain.connect(this.tram);
      this.wheelGain=context.createGain();this.wheelGain.gain.value=0;this.wheelGain.connect(this.tram);
      this.wheelLoop=context.createBufferSource();this.wheelLoop.buffer=this.bank.wheels;this.wheelLoop.loop=true;this.wheelLoop.connect(this.wheelGain);this.wheelLoop.start();
      for(const [frequency,gain] of [[55,.1],[110,.035]]){const motor=context.createOscillator(),level=context.createGain();motor.type='sine';motor.frequency.value=frequency;level.gain.value=gain;motor.connect(level).connect(this.tramGain);motor.start();this.motor.push(motor);}
      context.addEventListener('statechange',()=>this.statusChanged());
    }catch{this.unavailable=true;if(this.context)void this.context.close().catch(()=>{});this.context=null;this.statusChanged();}
  }
  /** Call synchronously from a click/key action before waiting for pointer lock. */
  gesture(){if(this.settings.muted||this.settings.volume<=0)return;this.init();if(this.context)void this.context.resume().then(()=>this.reconcile()).catch(()=>{this.unavailable=true;this.statusChanged();});}
  applySettings(settings:WalkSettings){this.settings=settings;this.reconcile();this.statusChanged();}
  setPlaying(playing:boolean){this.playing=playing;if(!playing){this.resetSteps();this.stopVoices();}else this.cancelPreview();this.reconcile();}
  resetSteps(){this.cadence.reset();}
  private reconcile(){
    const context=this.context,mixer=this.mixer;if(!context||!mixer||context.state==='closed')return;
    const active=(this.playing||this.previewing)&&!this.settings.muted&&this.settings.volume>0&&!this.unavailable,ticket=++this.epoch;
    smooth(mixer.master.gain,active?volumeGain(this.settings.volume):0,context.currentTime);
    if(!this.playing){if(this.riverGain)this.riverGain.gain.value=0;if(this.tramGain)this.tramGain.gain.value=0;if(this.wheelGain)this.wheelGain.gain.value=0;}
    if(active){void context.resume().then(()=>{if(ticket!==this.epoch&&!this.playing&&!this.previewing)void context.suspend().catch(()=>{});}).catch(()=>{this.unavailable=true;this.statusChanged();});}
    else{this.stopVoices();void context.suspend().catch(()=>{});}
  }
  private stopVoices(){for(const voice of [...this.voices,...this.doorVoices,...this.bellVoices]){try{voice.stop();}catch{}this.voiceCleanup.get(voice)?.();}this.voices.clear();this.doorVoices.clear();this.bellVoices.clear();}
  private playDoor(kind:DoorSound){
    const context=this.context,bank=this.bank,gain=this.doorGain;if(!context||!bank||!gain||this.doorVoices.size>=2)return;
    const source=context.createBufferSource();source.buffer=bank.doors[kind];source.connect(gain);this.doorVoices.add(source);
    const cleanup=()=>{this.doorVoices.delete(source);this.voiceCleanup.delete(source);source.onended=null;source.disconnect();};
    this.voiceCleanup.set(source,cleanup);source.onended=cleanup;source.start();this.doorCounts[kind]++;
  }
  private playBell(){
    const context=this.context,bank=this.bank,gain=this.doorGain;if(!context||!bank||!gain||this.bellVoices.size>=1)return;
    const source=context.createBufferSource();source.buffer=bank.bell;source.connect(gain);this.bellVoices.add(source);
    const cleanup=()=>{this.bellVoices.delete(source);this.voiceCleanup.delete(source);source.onended=null;source.disconnect();};
    this.voiceCleanup.set(source,cleanup);source.onended=cleanup;source.start();this.bellCount++;
  }
  /** Called on each simulation step, regardless of mute or Web Audio state. */
  observeTramDoors(stop:RouteStop|null,waiting:number,position:Position,tram:TramSound){
    const event=this.doorEvents.update(stop,waiting),bell=this.bellEvents.update(stop,waiting),distance=Math.hypot(tram.x-position.x,tram.z-position.z);
    const fade=tram.enabled?tramDoorDistanceFade(distance):0;
    this.doorLevel=fade*dbGain(-7)/(1+.9*Math.max(0,distance/12-1));
    if((!event&&!bell)||!fade||!this.playing||this.settings.muted||!this.settings.volume||this.context?.state!=='running'||!this.doorGain||!this.tram)return;
    const now=this.context.currentTime;this.doorGain.gain.setValueAtTime(fade*dbGain(-7),now);
    this.context.listener.positionX.setValueAtTime(position.x,now);this.context.listener.positionY.setValueAtTime(position.y+.76,now);this.context.listener.positionZ.setValueAtTime(position.z,now);
    this.tram.positionX.setValueAtTime(tram.x,now);this.tram.positionY.setValueAtTime(tram.y+1.3,now);this.tram.positionZ.setValueAtTime(tram.z,now);
    if(event)this.playDoor(event);if(bell)this.playBell();
  }
  private playStep(surface:StepSurface,when=0){
    const context=this.context,bank=this.bank,mixer=this.mixer;if(!context||!bank||!mixer||this.voices.size>=6)return;
    const variant=this.steps%4,source=context.createBufferSource(),pan=context.createStereoPanner(),level=context.createGain();source.buffer=bank.steps[surface][variant];source.playbackRate.value=.96+(this.steps%7)*.013;pan.pan.value=this.steps%2?.065:-.065;level.gain.value=.92+(this.steps%3)*.045;source.connect(level).connect(pan).connect(mixer.master);this.voices.add(source);const cleanup=()=>{this.voices.delete(source);this.voiceCleanup.delete(source);source.onended=null;source.disconnect();level.disconnect();pan.disconnect();};this.voiceCleanup.set(source,cleanup);source.onended=cleanup;source.start(context.currentTime+when);this.steps++;this.surfaces[surface]++;this.lastSurface=surface;
  }
  step(distance:number,dt:number,grounded:boolean,sprint:boolean,position:Position){if(!this.playing||this.settings.muted||!this.settings.volume||this.context?.state!=='running'){this.cadence.reset();return;}if(this.cadence.advance(distance,dt,grounded,sprint))this.playStep(this.world.surface(position.x,position.z));}
  update(dt:number,position:Position,yaw:number,tram:TramSound|null){
    this.updateTime+=dt;if(this.updateTime<.05)return;this.updateTime=0;
    const river=this.world.riverAt(position.x,position.z);this.riverDistance=river.distance;this.tramDistance=tram?Math.hypot(tram.x-position.x,tram.z-position.z):Infinity;
    this.riverLevel=Math.max(0,Math.min(1,(180-river.distance)/100))*dbGain(2);
    this.tramLevel=tram?.enabled?Math.max(0,Math.min(1,(145-this.tramDistance)/50))*(.06+.94*Math.min(1,tram.speed/3.4)):0;
    const wheelStrength=tram?.enabled?Math.max(0,Math.min(1,(tram.speed-.05)/3.35)):0;
    const wheelFade=tram?.enabled?tramDoorDistanceFade(this.tramDistance):0;
    this.wheelLevel=wheelStrength*wheelFade*dbGain(-11)/(1+.9*Math.max(0,this.tramDistance/12-1));
    const context=this.context;if(!context||!this.playing||this.settings.muted||!this.settings.volume||!this.river||!this.tram||!this.riverGain||!this.tramGain)return;
    const now=context.currentTime,listener=context.listener;
    for(const [parameter,value] of [[listener.positionX,position.x],[listener.positionY,position.y+.76],[listener.positionZ,position.z],[listener.forwardX,-Math.sin(yaw)],[listener.forwardY,0],[listener.forwardZ,-Math.cos(yaw)],[listener.upX,0],[listener.upY,1],[listener.upZ,0]] as [AudioParam,number][])smooth(parameter,value,now);
    smooth(this.river.positionX,river.x,now);smooth(this.river.positionY,-.3,now);smooth(this.river.positionZ,river.z,now);smooth(this.riverGain.gain,this.riverLevel,now);
    if(tram){smooth(this.tram.positionX,tram.x,now);smooth(this.tram.positionY,tram.y+1.3,now);smooth(this.tram.positionZ,tram.z,now);this.motor.forEach((m,i)=>smooth(m.frequency,(i?110:55)+tram.speed*(i?15:7.5),now));if(this.tramLoop)smooth(this.tramLoop.playbackRate,.75+tram.speed*.13,now);}
    if(this.doorGain)smooth(this.doorGain.gain,tram?.enabled?dbGain(-7)*tramDoorDistanceFade(this.tramDistance):0,now);
    if(this.wheelGain)smooth(this.wheelGain.gain,dbGain(-11)*wheelStrength*wheelFade,now);
    if(this.wheelLoop)smooth(this.wheelLoop.playbackRate,.2+wheelStrength*.8,now);
    smooth(this.tramGain.gain,this.tramLevel,now);
  }
  preview(){if(this.settings.muted||!this.settings.volume)return;this.init();if(!this.context)return;this.cancelPreview();this.previewing=true;this.reconcile();void this.context.resume().then(()=>{if(!this.previewing)return;this.playStep('stone',.03);this.playStep('asphalt',.35);this.playStep('gravel',.67);}).catch(()=>{});this.previewTimer=window.setTimeout(()=>{this.previewing=false;this.reconcile();this.statusChanged();},1100);}
  cancelPreview(){window.clearTimeout(this.previewTimer);this.previewing=false;this.reconcile();}
  snapshot(){let peak=0;if(this.mixer&&this.context?.state==='running'){this.mixer.analyser.getFloatTimeDomainData(this.peakArray);for(const value of this.peakArray)peak=Math.max(peak,Math.abs(value));}return{state:this.unavailable?'unavailable':this.context?.state??'not-created',playing:this.playing,muted:this.settings.muted,volume:this.settings.volume,masterGain:this.mixer?.master.gain.value??0,contextTime:this.context?.currentTime??0,activeSteps:this.voices.size,activeDoors:this.doorVoices.size,activeBells:this.bellVoices.size,bells:this.bellCount,doorSounds:{...this.doorCounts},doorLevel:Number(this.doorLevel.toFixed(4)),wheelLevel:Number(this.wheelLevel.toFixed(4)),steps:this.steps,surfaces:{...this.surfaces},lastSurface:this.lastSurface,riverDistance:Number.isFinite(this.riverDistance)?Number(this.riverDistance.toFixed(2)):null,tramDistance:Number.isFinite(this.tramDistance)?Number(this.tramDistance.toFixed(2)):null,riverLevel:Number(this.riverLevel.toFixed(3)),tramLevel:Number(this.tramLevel.toFixed(3)),peak:Number(peak.toFixed(4)),continuousSources:this.context?5:0};}
}
