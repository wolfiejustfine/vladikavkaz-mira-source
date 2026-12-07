import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {ActivitySimulation} from './activity-simulation.ts';
import {angleLerp,tramDoorOpening,populateSquareCrowd} from './activity-motion.ts';
import {createTramModel} from './activity-models';
import type {ActivityData,PathPose} from './activity-motion.ts';
import type {Position} from './player';

/** Fixed actor pool, shared geometry and two instanced batches for the crowd. */
export class CityActivity {
  readonly simulation:ActivitySimulation;
  readonly root=new THREE.Group();
  private people:THREE.InstancedMesh;
  private shoes:THREE.InstancedMesh;
  private tram=createTramModel();
  private wires:THREE.Line;
  private temp=new THREE.Object3D();
  private colors=new Map<string,THREE.Color>();
  private visiblePeople=0;private tramVisible=false;
  private stepMilliseconds=0;private renderMilliseconds=0;
  private crowdTriangles:number;
  constructor(world:RAPIER.World,data:ActivityData,scene:THREE.Scene) {
    // Add a small crowd around the square using the existing pedestrian route.
    const populated=populateSquareCrowd(data);
    this.simulation=new ActivitySimulation(world,populated);this.root.name='city-activity';scene.add(this.root);
    const tramActor=this.simulation.actors.find(a=>a.spec.kind==='tram')!;
    // Approximate game stops projected onto the existing track.
    const locations=[['kirova','Кирова',-1020],['dzhanaeva','Джанаева',-860],['theatre','Театральная площадь',-630],['imperial','Империал',-445],['museum','Национальный музей',-315]] as const;
    const stops=locations.map(([id,name,z])=>{
      let best=Infinity,distance=0;
      tramActor.path.route.points.forEach((point,i)=>{const d=Math.abs(point[2]-z);if(d<best){best=d;distance=tramActor.path.distances[i];}});
      return{id,name,distance};
    });
    tramActor.motion.setStops(stops);
    const signs=new THREE.Group();signs.name='tram-stop-signs';scene.add(signs);
    const poleMaterial=new THREE.MeshStandardMaterial({color:'#52685d',roughness:.8});
    for(const stop of stops){
      const pose=tramActor.path.sample(stop.distance,3.5,3);
      const sign=new THREE.Group();sign.position.set(pose.x,pose.y,pose.z);sign.rotation.y=pose.yaw;
      const pole=new THREE.Mesh(new THREE.CylinderGeometry(.065,.08,2.8,6),poleMaterial);pole.position.y=1.4;sign.add(pole);
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;const ctx=canvas.getContext('2d')!;
      ctx.fillStyle='#245c8b';ctx.fillRect(0,0,512,128);ctx.fillStyle='#fff9df';ctx.font='bold 34px Arial';ctx.textAlign='center';ctx.fillText('ТРАМВАЙ',256,42);ctx.font='bold 29px Arial';ctx.fillText(stop.name,256,90,490);
      const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
      const board=new THREE.Mesh(new THREE.PlaneGeometry(3.3,.83),new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide}));board.position.y=2.65;sign.add(board);signs.add(sign);
    }
    const count=populated.actors.filter(a=>a.kind==='pedestrian').length;
    const capsule=new THREE.CapsuleGeometry(1,1,2,6),box=new THREE.BoxGeometry(1,1,1),material=new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.94});
    this.people=new THREE.InstancedMesh(capsule,material,count*16);this.shoes=new THREE.InstancedMesh(box,material,count*2);
    this.people.frustumCulled=this.shoes.frustumCulled=false;
    this.people.castShadow=this.shoes.castShadow=true;this.people.receiveShadow=this.shoes.receiveShadow=true;
    this.people.name='instanced-pedestrians';this.shoes.name='instanced-pedestrian-shoes';this.root.add(this.people,this.shoes,this.tram.root);
    this.crowdTriangles=(capsule.index!.count/3)*15+24;
    const route=data.routes.find(r=>r.id==='tram-mira')!;
    this.wires=new THREE.Line(new THREE.BufferGeometry().setFromPoints(route.points.map(p=>new THREE.Vector3(p[0],p[1]+5.04,p[2]))),new THREE.LineBasicMaterial({color:'#798480',transparent:true,opacity:.75}));
    this.wires.name='prototype-tram-contact-wire';this.root.add(this.wires);
  }
  setEnabled(enabled:boolean,player:Position){this.simulation.setEnabled(enabled,player);this.root.visible=enabled;}
  setTramEnabled(enabled:boolean){this.simulation.tramEnabled=enabled;const actor=this.simulation.actors.find(a=>a.spec.kind==='tram')!;actor.body.setEnabled(enabled&&this.simulation.enabled&&!actor.suppressed);}
  relocatePlayer(player:Position){this.simulation.relocatePlayer(player);}
  get tramLightingPose(){const p=this.tram.root.position;return{x:p.x,y:p.y,z:p.z,yaw:this.tram.root.rotation.y,enabled:this.simulation.enabled&&this.tramVisible};}
  step(dt:number,player:Position){if(!this.simulation.enabled){this.stepMilliseconds=0;return;}const t=performance.now();this.simulation.step(dt,player);this.stepMilliseconds+=(performance.now()-t-this.stepMilliseconds)*.08;}
  private color(hex:string){if(!this.colors.has(hex))this.colors.set(hex,new THREE.Color(hex));return this.colors.get(hex)!;}
  render(alpha:number,player:Position,readyAt:(p:Position)=>boolean,isometric=false) {
    if(!this.simulation.enabled){this.visiblePeople=0;this.tramVisible=false;this.renderMilliseconds=0;return;}
    const start=performance.now();let capIndex=0,shoeIndex=0;this.visiblePeople=0;this.tramVisible=false;
    const jackets=['#647c7c','#8a5555','#8d795c','#547264','#6e6b82','#6c8298'],skins=['#d8ac85','#bc8e6c','#e3c2a2','#a57755'],hair=['#494238','#685843','#403b37','#a68c61'];
    for(const actor of this.simulation.actors) {
      const p:PathPose={x:THREE.MathUtils.lerp(actor.previous.x,actor.pose.x,alpha),y:THREE.MathUtils.lerp(actor.previous.y,actor.pose.y,alpha),z:THREE.MathUtils.lerp(actor.previous.z,actor.pose.z,alpha),yaw:angleLerp(actor.previous.yaw,actor.pose.yaw,alpha)};
      const distance=Math.hypot(player.x-p.x,player.z-p.z);
      const visible=!actor.suppressed&&readyAt({x:p.x,y:p.y,z:p.z})&&distance<(actor.spec.kind==='tram'?this.simulation.data.settings.behaviour.visibleTramRadius:this.simulation.data.settings.behaviour.visiblePedestrianRadius);
      if(actor.spec.kind==='tram') {
        if(!this.simulation.tramEnabled){this.tram.root.visible=false;continue;}
        this.tram.root.visible=visible;this.tramVisible=visible;
        this.tram.root.position.set(p.x,p.y+.015,p.z);this.tram.root.rotation.y=p.yaw;
        this.tram.updateWheels(actor.motion.distance);
        this.tram.updateDoors(tramDoorOpening(actor.motion.currentStop,actor.motion.waiting));
        continue;
      }
      if(!visible)continue;this.visiblePeople++;
      // The illustrated player is enlarged for readability in the overhead view.
      // Match its visible height while retaining small differences between people.
      const seed=actor.spec.seed,scale=(isometric?1.82:1)*(.94+(seed%4)*.035),sin=Math.sin(p.yaw),cos=Math.cos(p.yaw),phase=actor.walked*7.5,amplitude=actor.stride*.42;
      const bob=Math.abs(Math.sin(phase))*.015*actor.stride,skin=skins[seed%skins.length];
      const emit=(mesh:THREE.InstancedMesh,index:number,x:number,y:number,z:number,sx:number,sy:number,sz:number,color:string,rx=0)=>{
        this.temp.position.set(p.x+(x*cos+z*sin)*scale,p.y+.015+y*scale,p.z+(-x*sin+z*cos)*scale);this.temp.rotation.set(rx,p.yaw,0,'YXZ');this.temp.scale.set(sx*scale,sy*scale,sz*scale);this.temp.updateMatrix();mesh.setMatrixAt(index,this.temp.matrix);mesh.setColorAt(index,this.color(color));
      };
      const cap=(x:number,y:number,z:number,sx:number,sy:number,sz:number,color:string,rx=0)=>emit(this.people,capIndex++,x,y,z,sx,sy,sz,color,rx);
      cap(0,1.09+bob,0,.21,.20,.135,jackets[seed%jackets.length]);cap(0,.78,0,.18,.075,.12,'#455156');
      cap(0,1.42+bob,0,.065,.045,.065,skin);cap(0,1.57+bob,0,.125,.082,.12,skin);cap(0,1.675+bob,-.012,.135,.035,.125,hair[seed%hair.length]);
      for(const side of [-1,1]) {
        cap(side*.18,1.26+bob,0,.1,.05,.1,jackets[seed%jackets.length]);
        cap(side*.043,1.585+bob,.116,.012,.007,.014,'#394044');
        const swing=Math.sin(phase+(side<0?Math.PI:0))*amplitude;
        cap(side*.1,.78-Math.cos(swing)*.34,-Math.sin(swing)*.34,.072,.225,.077,seed%2?'#4a505d':'#53605a',swing);
        emit(this.shoes,shoeIndex++,side*.1,.78-Math.cos(swing)*.68,-Math.sin(swing)*.68+.035,.15,.115,.28,'#364044',swing);
        const arm=-swing*.8;
        cap(side*.255,1.34+bob-Math.cos(arm)*.255,-Math.sin(arm)*.255,.062,.17,.065,jackets[seed%jackets.length],arm);
        cap(side*.255,1.34+bob-Math.cos(arm)*.55,-Math.sin(arm)*.55,.057,.035,.056,skin,arm);
      }
    }
    this.people.count=capIndex;this.shoes.count=shoeIndex;this.people.visible=capIndex>0;this.shoes.visible=shoeIndex>0;
    this.people.instanceMatrix.needsUpdate=this.shoes.instanceMatrix.needsUpdate=true;
    if(this.people.instanceColor)this.people.instanceColor.needsUpdate=true;if(this.shoes.instanceColor)this.shoes.instanceColor.needsUpdate=true;
    this.renderMilliseconds+=(performance.now()-start-this.renderMilliseconds)*.08;
  }
  snapshot(){return{...this.simulation.snapshot(),visiblePedestrians:this.visiblePeople,tramVisible:this.tramVisible,stepMilliseconds:Number(this.stepMilliseconds.toFixed(3)),renderMilliseconds:Number(this.renderMilliseconds.toFixed(3)),tramTriangles:this.tram.triangles,pedestrianTriangles:this.crowdTriangles};}
}
