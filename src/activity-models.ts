import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

/** Original editable tram mesh. Local +Z is the first cab; no vehicle-series claim. */
export function createTramModel() {
  let pieces:THREE.BufferGeometry[]=[];
  function add(g:THREE.BufferGeometry,p:number[],color:string,rotation?:THREE.Euler){if(rotation)g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rotation));g.translate(...p as [number,number,number]);const flat=g.index?g.toNonIndexed():g,c=new THREE.Color(color),colors=new Uint8Array(flat.getAttribute('position').count*3);for(let i=0;i<colors.length;i+=3){colors[i]=Math.round(c.r*255);colors[i+1]=Math.round(c.g*255);colors[i+2]=Math.round(c.b*255);}flat.setAttribute('color',new THREE.BufferAttribute(colors,3,true));pieces.push(flat);if(flat!==g)g.dispose();}
  const box=(p:number[],s:number[],c:string)=>add(new THREE.BoxGeometry(...s as [number,number,number]),p,c);
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72});
  box([0,.95,0],[2.42,.85,11.35],'#91494b');box([0,2.15,0],[2.42,1.6,11.35],'#e0d6bc');
  box([0,3.02,0],[2.47,.18,11.45],'#acb2a7');box([0,.54,0],[2.32,.16,10.95],'#3f494a');
  for(const side of [-1,1]) {
    for(let i=0;i<7;i++){const z=(i-3)*1.37;box([side*1.222,2.24,z],[.025,.92,1.12],'#304c58');}
    for(const z of [-3.45,2.1])box([side*1.245,1.65,z],[.04,1.95,.92],'#202f32');
    box([side*.7,1.02,5.695],[.25,.16,.035],'#e7d9ad');box([side*.7,1.02,-5.695],[.25,.16,.035],'#e7d9ad');
  }
  for(const end of [-1,1]) {
    box([0,2.28,end*5.695],[1.98,1.08,.035],'#304c58');box([0,2.92,end*5.7],[1.35,.18,.045],'#324441');
    box([0,.64,end*5.79],[1.85,.18,.22],'#59605a');box([0,1.5,end*5.705],[1.95,.17,.04],'#b57262');
  }
  for(const z of [-.85,.85]) {
    const g=new THREE.BoxGeometry(.06,2.2,.07);g.rotateX(z<0?-.6:.6);add(g,[0,4.07,z*.5],'#3f494a');
  }
  box([0,5,0],[1.65,.07,.1],'#4d5958');box([0,3.17,0],[1.35,.15,1.8],'#79847c');
  const geometry=mergeGeometries(pieces,false)!;pieces.forEach(g=>g.dispose());pieces=[];
  const root=new THREE.Group(),body=new THREE.Mesh(geometry,material);body.castShadow=true;body.receiveShadow=true;root.add(body);
  // Separate sliding leaves expose a dark doorway as they open. Both sides are
  // modelled because the single game track is used in both directions.
  const leafGeometry=new THREE.BoxGeometry(.055,1.89,.43);
  const leafMaterial=new THREE.MeshStandardMaterial({color:'#506a6a',roughness:.72});
  const glassGeometry=new THREE.BoxGeometry(.065,.83,.32);
  const glassMaterial=new THREE.MeshStandardMaterial({color:'#84a9ad',roughness:.35,metalness:.08});
  const leaves:{group:THREE.Group;base:number;direction:number}[]=[];
  for(const side of [-1,1])for(const z of [-3.45,2.1])for(const direction of [-1,1]){
    const group=new THREE.Group();const base=z+direction*.215;group.position.set(side*1.275,1.66,base);
    const panel=new THREE.Mesh(leafGeometry,leafMaterial);panel.castShadow=true;group.add(panel);
    const glass=new THREE.Mesh(glassGeometry,glassMaterial);glass.position.set(side*.03,.32,0);group.add(glass);
    group.name=`tram-door-${side}-${z}-${direction}`;root.add(group);leaves.push({group,base,direction});
  }
  function updateDoors(open:number){const amount=THREE.MathUtils.clamp(open,0,1);for(const leaf of leaves)leaf.group.position.z=leaf.base+leaf.direction*.46*amount;}
  const wheelGeometry=new THREE.CylinderGeometry(.38,.38,.12,12);wheelGeometry.rotateZ(Math.PI/2);
  const wheelMaterial=new THREE.MeshStandardMaterial({color:'#343f42',roughness:.8}),wheels=new THREE.InstancedMesh(wheelGeometry,wheelMaterial,4),wheelTransform=new THREE.Object3D();
  wheels.castShadow=true;root.add(wheels);
  function updateWheels(distance:number){let index=0;for(const x of [-.8,.8])for(const z of [-3.65,3.65]){wheelTransform.position.set(x,.41,z);wheelTransform.rotation.x=distance/.38;wheelTransform.updateMatrix();wheels.setMatrixAt(index++,wheelTransform.matrix);}wheels.instanceMatrix.needsUpdate=true;}
  updateWheels(0);wheels.computeBoundingSphere();
  updateDoors(0);root.name='city-tram';return{root,updateWheels,updateDoors,triangles:geometry.getAttribute('position').count/3+wheelGeometry.index!.count/3*4+8*24};
}
