import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {CitySky} from './city-sky';
import {visualConfig} from './visual-model';
import {StreetLightSelection} from './street-lighting';
import type {VisualMode} from './visual-model';
import type {Quality} from './walk-settings';
import type {DistrictScene} from './district-scene';
import type {Position} from './player';
const COLOR_KEYS=['zenith','middle','horizon','cloudLight','cloudShade','fog','sun','ambientSky','ambientGround'] as const;
interface VisualTram {x:number;y:number;z:number;yaw:number;direction:number;enabled:boolean}
export class CityVisuals {
  mode:VisualMode='sunset';private sky:CitySky;private colors:Record<typeof COLOR_KEYS[number],THREE.Color>;private targets:Record<typeof COLOR_KEYS[number],THREE.Color>;
  private sunDirection=new THREE.Vector3();private night=.55;private quality:Quality='balanced';private skyTime=0;private reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
  private lamps:DistrictScene['manifest']['urban']['street'];private fills:THREE.PointLight[]=[];private streetSelection:StreetLightSelection;
  private tramSpot=new THREE.SpotLight('#ffe0ab',0,38,.3,.65,2);private headlights:THREE.InstancedMesh;private headMaterial=new THREE.MeshBasicMaterial({color:new THREE.Color(3.8,2.7,1.5)});
  private composer:EffectComposer|null=null;private bloom:UnrealBloomPass|null=null;private width=1;private height=1;private bloomActive=false;
  private temp=new THREE.Object3D();private lastLightX=Infinity;private lastLightZ=Infinity;private lightRefresh=0;
  constructor(private renderer:THREE.WebGLRenderer,private scene:THREE.Scene,private camera:THREE.Camera,private ambient:THREE.HemisphereLight,private sun:THREE.DirectionalLight,private district:DistrictScene){
    this.sky=new CitySky(scene);this.colors=Object.fromEntries(COLOR_KEYS.map(k=>[k,new THREE.Color(visualConfig.presets.sunset[k])])) as typeof this.colors;
    this.targets=Object.fromEntries(COLOR_KEYS.map(k=>[k,this.colors[k].clone()])) as typeof this.targets;
    this.sunDirection.fromArray(visualConfig.presets.sunset.sunDirection).normalize();this.sun.shadow.camera.far=300;
    this.scene.background=null;this.scene.fog=new THREE.Fog(this.colors.fog,170,390);
    this.lamps=district.manifest.urban.street.filter(p=>p.kind==='lamp');
    const settings=visualConfig.streetLighting;
    this.streetSelection=new StreetLightSelection(this.lamps,visualConfig.budgets.streetLights,settings.hysteresisMeters,settings.selectionDistance,settings.fadeSeconds);
    for(let i=0;i<visualConfig.budgets.streetLights;i++){const light=new THREE.PointLight('#ffd49a',0,18,2);light.name='district-lamp-fill-'+i;scene.add(light);this.fills.push(light);}
    this.headlights=new THREE.InstancedMesh(new THREE.PlaneGeometry(.25,.17),this.headMaterial,2);this.headlights.frustumCulled=false;this.headlights.name='tram-headlamp-lenses';scene.add(this.headlights,this.tramSpot,this.tramSpot.target);
    this.tramSpot.name='tram-headlight';this.renderer.info.autoReset=false;
  }
  setMode(mode:VisualMode){this.mode=mode;const p=visualConfig.presets[mode];for(const key of COLOR_KEYS)this.targets[key].set(p[key]);}
  setCamera(camera:THREE.Camera){this.camera=camera;if(this.composer)for(const pass of this.composer.passes)if(pass instanceof RenderPass)pass.camera=camera;}
  get nightAmount(){return this.night;}
  setQuality(quality:Quality){this.quality=quality;this.lastLightX=Infinity;if(quality==='low'&&this.composer){for(const pass of this.composer.passes)pass.dispose();this.composer.dispose();this.composer=null;this.bloom=null;}this.resize(this.width,this.height);}
  resize(width:number,height:number){this.width=width;this.height=height;if(this.composer){const ratio=this.renderer.getPixelRatio();this.composer.setPixelRatio(ratio);this.composer.setSize(width,height);const scale=this.quality==='high'?1:visualConfig.budgets.balancedBloomScale;this.bloom!.setSize(width*ratio*scale,height*ratio*scale);}}
  private postprocess(){if(this.composer)return;const target=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples:2});this.composer=new EffectComposer(this.renderer,target);this.bloom=new UnrealBloomPass(new THREE.Vector2(1,1),.15,.3,1.15);this.composer.addPass(new RenderPass(this.scene,this.camera));this.composer.addPass(this.bloom);this.composer.addPass(new OutputPass());this.resize(this.width,this.height);}
  update(dt:number,position:Position,playing:boolean,tram:VisualTram){
    const preset=visualConfig.presets[this.mode],factor=1-Math.exp(-Math.min(dt,.1)*4);for(const key of COLOR_KEYS)this.colors[key].lerp(this.targets[key],factor);
    this.night=THREE.MathUtils.lerp(this.night,preset.night,factor);this.sunDirection.lerp(new THREE.Vector3().fromArray(preset.sunDirection).normalize(),factor).normalize();
    this.ambient.color.copy(this.colors.ambientSky);this.ambient.groundColor.copy(this.colors.ambientGround);this.ambient.intensity=THREE.MathUtils.lerp(this.ambient.intensity,preset.ambientPower,factor);
    this.sun.color.copy(this.colors.sun);this.sun.intensity=THREE.MathUtils.lerp(this.sun.intensity,preset.sunPower,factor);this.sun.position.copy(this.sunDirection).multiplyScalar(180).add(new THREE.Vector3(position.x,0,position.z));this.sun.target.position.set(position.x,0,position.z);
    this.renderer.toneMappingExposure=THREE.MathUtils.lerp(this.renderer.toneMappingExposure,preset.exposure,factor);
    this.scene.environmentIntensity=THREE.MathUtils.lerp(.5,.06,this.night);
    const fog=this.scene.fog as THREE.Fog;fog.color.copy(this.colors.fog);fog.near=THREE.MathUtils.lerp(fog.near,preset.fogNear,factor);fog.far=THREE.MathUtils.lerp(fog.far,preset.fogFar,factor);
    for(const key of ['zenith','middle','horizon','cloudLight','cloudShade'] as const)this.sky.uniforms[key].value.copy(this.colors[key]);this.sky.uniforms.sunColor.value.copy(this.colors.sun);this.sky.uniforms.sunDirection.value.copy(this.sunDirection);this.sky.uniforms.night.value=this.night;
    if(playing&&!this.reduceMotion)this.skyTime+=Math.min(dt,.1);this.sky.update(this.camera,this.skyTime,this.quality);this.district.setVisualNight(this.night,this.skyTime);
    this.lightRefresh+=dt;
    if(Math.hypot(position.x-this.lastLightX,position.z-this.lastLightZ)>4||this.lightRefresh>1){this.streetSelection.select(position,this.quality==='low'?1:this.fills.length,p=>this.district.readyAt(p));this.lastLightX=position.x;this.lastLightZ=position.z;this.lightRefresh=0;}
    this.streetSelection.update(dt);
    this.fills.forEach((light,i)=>{const slot=this.streetSelection.slots[i],p=slot.current;light.visible=this.night>.02&&(this.quality!=='low'||i===0);if(p){light.position.set(p.x,4.2,p.z);light.intensity=this.night*26*slot.gain;}else light.intensity=0;});
    const visible=tram.enabled&&this.night>.02;this.headlights.visible=visible;this.tramSpot.visible=visible&&this.quality!=='low';this.tramSpot.intensity=visible?this.night*90:0;
    if(visible){const sin=Math.sin(tram.yaw),cos=Math.cos(tram.yaw),front=tram.direction*5.81;for(let i=0;i<2;i++){const side=i===0?-.7:.7;this.temp.position.set(tram.x+sin*front+cos*side,tram.y+1.04,tram.z+cos*front-sin*side);this.temp.rotation.set(0,tram.yaw+(tram.direction<0?Math.PI:0),0);this.temp.scale.set(1,1,1);this.temp.updateMatrix();this.headlights.setMatrixAt(i,this.temp.matrix);}this.headlights.instanceMatrix.needsUpdate=true;
      this.headMaterial.color.setRGB(3.8*this.night,2.7*this.night,1.5*this.night);this.tramSpot.position.set(tram.x+sin*front,tram.y+1.04,tram.z+cos*front);this.tramSpot.target.position.set(tram.x+sin*(front+tram.direction*21),.035,tram.z+cos*(front+tram.direction*21));}
    this.bloomActive=this.quality!=='low'&&this.night>.035;
  }
  render(dt:number){this.renderer.info.reset();if(this.bloomActive){this.postprocess();this.bloom!.strength=.035+this.night*.025;this.composer!.render(dt);}else this.renderer.render(this.scene,this.camera);}
  snapshot(){return{mode:this.mode,night:Number(this.night.toFixed(3)),cloudTime:Number(this.skyTime.toFixed(2)),reducedMotion:this.reduceMotion,bloom:this.bloomActive,streetFillLights:this.fills.filter(l=>l.visible&&l.intensity>.01).length,allocatedStreetLights:this.fills.length,streetAssignments:this.streetSelection.slots.map((s,i)=>({id:s.current?.id??null,target:s.target?.id??null,gain:Number(s.gain.toFixed(3)),intensity:Number(this.fills[i].intensity.toFixed(2)),x:s.current?.x,z:s.current?.z})),tramSpot:this.tramSpot.visible,lightPools:this.lamps.length,lightmapBytes:visualConfig.budgets.lightmapSize**2,quality:this.quality,coverage:visualConfig.coverage.scope};}
}
