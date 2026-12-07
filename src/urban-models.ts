import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type UrbanKind = 'lamp' | 'bench' | 'planter' | 'bin' | 'railing';
export type UrbanProp = { id: string; kind: UrbanKind; x: number; z: number; yaw: number; length?: number; zone: string; source: string };
export type UrbanPart = { geometry: THREE.BufferGeometry; material: 'urban' | 'lantern' };
export const URBAN_COLLIDERS: Record<Exclude<UrbanKind,'railing'>, { type:'box'; size:number[] } | { type:'cylinder'; radius:number; height:number }> = {
  lamp:{type:'cylinder',radius:.22,height:4.6},bench:{type:'box',size:[1.94,1.02,.72]},
  planter:{type:'cylinder',radius:.68,height:.68},bin:{type:'cylinder',radius:.27,height:.82},
};

/** Metre-scale, ground-centred sources; all repeated parts are merged before instancing. */
export function createUrbanKit(): Record<UrbanKind, UrbanPart[]> {
  const colors={metal:'#384e50',brass:'#aa9768',wood:'#956b48',stone:'#c8c5b4',leaf:'#6d8d58',glass:'#eddbab'};
  let pieces: THREE.BufferGeometry[]=[];
  function part(g: THREE.BufferGeometry,p: number[],color: string,rotation?: THREE.Euler) {
    if(rotation)g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rotation)); g.translate(p[0],p[1],p[2]);
    const flat=g.index?g.toNonIndexed():g;
    const c=new THREE.Color(color),n=flat.getAttribute('position').count,values=new Uint8Array(n*3);
    for(let i=0;i<n;i++){values[i*3]=Math.round(c.r*255);values[i*3+1]=Math.round(c.g*255);values[i*3+2]=Math.round(c.b*255);}
    flat.setAttribute('color',new THREE.BufferAttribute(values,3,true)); pieces.push(flat); if(flat!==g)g.dispose();
  }
  const box=(p:number[],s:number[],c:string)=>part(new THREE.BoxGeometry(s[0],s[1],s[2]),p,c);
  const cyl=(p:number[],r:number,h:number,c:string,top=r,sides=8)=>part(new THREE.CylinderGeometry(top,r,h,sides),p,c);
  function finish(material:UrbanPart['material']='urban'):UrbanPart {
    const geometry=mergeGeometries(pieces,false)!;pieces.forEach(g=>g.dispose());pieces=[];geometry.computeBoundingSphere();return{geometry,material};
  }
  cyl([0,.12,0],.23,.24,colors.metal);cyl([0,.45,0],.14,.52,colors.metal,.09);
  cyl([0,2.15,0],.065,3.5,colors.metal);for(const y of [.75,3.55,3.7])cyl([0,y,0],.115,.1,colors.brass);
  for(const side of [-1,1]) {
    const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,3.65,0),new THREE.Vector3(side*.4,3.95,0),new THREE.Vector3(side*.85,3.9,0)]);
    part(new THREE.TubeGeometry(curve,6,.045,4,false),[0,0,0],colors.metal);
    cyl([side*.85,4.02,0],.23,.09,colors.metal);
    part(new THREE.ConeGeometry(.26,.25,4),[side*.85,4.48,0],colors.metal,new THREE.Euler(0,Math.PI/4,0));
    for(const x of [-.16,.16])for(const z of [-.16,.16])box([side*.85+x,4.23,z],[.035,.36,.035],colors.metal);
    cyl([side*.85,4.63,0],.045,.13,colors.brass);
  }
  const lampBody=finish();
  for(const side of [-1,1])box([side*.85,4.23,0],[.28,.32,.28],colors.glass);
  const lamp=[lampBody,finish('lantern')];

  for(let i=0;i<5;i++)box([0,.48,-.28+i*.13],[1.9,.085,.105],i%2?colors.wood:'#a47a51');
  for(let i=0;i<4;i++)box([0,.67+i*.105,-.32],[1.9,.075,.07],colors.wood);
  for(const x of [-.72,.72]) {
    box([x,.25,0],[.075,.5,.5],colors.metal);box([x,.7,-.34],[.06,.62,.075],colors.metal);
    box([x,.68,0],[.065,.07,.55],colors.metal);box([x,.54,.23],[.055,.3,.055],colors.metal);
  }
  const bench=[finish()];

  cyl([0,.32,0],.62,.64,colors.stone,.68,12);cyl([0,.64,0],.7,.1,'#d8d0b8',.7,12);
  cyl([0,.71,0],.59,.04,'#575d47',.59,12);
  for(const [x,y,z,r,c] of [[0,1.03,0,.57,colors.leaf],[-.27,.92,.1,.35,'#78945c'],[.27,.98,-.12,.36,'#5c7e50']] as [number,number,number,number,string][])part(new THREE.IcosahedronGeometry(r,0),[x,y,z],c);
  const planter=[finish()];

  cyl([0,.39,0],.25,.7,colors.metal,.25,10);cyl([0,.78,0],.29,.08,colors.brass,.29,10);
  cyl([0,.82,0],.22,.02,'#182e31',.22,10);cyl([0,.05,0],.28,.1,colors.metal,.28,10);
  for(let i=0;i<8;i++){const a=i*Math.PI/4;box([Math.sin(a)*.252,.42,Math.cos(a)*.252],[.025,.58,.025],colors.brass);}
  const bin=[finish()];

  for(const x of [-1.48,1.48]){box([x,.9,0],[.085,.63,.085],colors.metal);cyl([x,1.23,0],.09,.08,colors.brass);}
  for(const y of [.72,1.13])box([0,y,0],[3,.055,.055],colors.metal);
  for(let x=-1.25;x<1.4;x+=.25)box([x,.92,0],[.025,.38,.025],colors.metal);
  part(new THREE.TorusGeometry(.13,.02,4,12),[0,.925,-.035],colors.brass);
  const railing=[finish()];
  return{lamp,bench,planter,bin,railing};
}
