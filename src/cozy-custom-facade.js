import * as THREE from 'three';

// The editor's established elevation renderer defines the exact appearance of
// custom settings. Apply its transparent drawing to a real extruded footprint.
export function elevationLayout(width,height,length,facadeHeight){
  const scale=Math.min((width-70)/length,(height-65)/facadeHeight);
  return {scale,left:(width-length*scale)/(2*scale),bottom:28/scale};
}
function surface(points,holes){
  const shape=new THREE.Shape();points.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
  for(const ring of holes||[]){const hole=new THREE.Path();ring.forEach(([x,z],i)=>i?hole.lineTo(x,-z):hole.moveTo(x,-z));hole.closePath();shape.holes.push(hole);}
  return shape;
}
export function createCustomFacade({building,definition,config,facadeVolumes,facadeFrames,facadeHeight,drawElevation,textureProfile}){
  const group=new THREE.Group();group.name='custom-facade-'+building.id;
  const wall=new THREE.MeshStandardMaterial({color:config.colors.wall,roughness:.85});
  const roof=new THREE.MeshStandardMaterial({color:config.colors.roof,roughness:.9});
  const volumes=facadeVolumes(building,definition,config),frames=facadeFrames(building,definition,config);
  for(const volume of volumes){
    const geo=new THREE.ExtrudeGeometry(surface(volume.poly,volume.holes),{depth:volume.height,bevelEnabled:false});
    const mesh=new THREE.Mesh(geo,[roof,wall]);mesh.rotation.x=-Math.PI/2;group.add(mesh);
  }
  const maxHeight=facadeHeight(config);
  for(const frame of frames){
    const budget=textureProfile||{density:24,width:1530,height:760};
    const density=Math.min(budget.density,budget.width/frame.length,budget.height/maxHeight);
    const canvas=document.createElement('canvas');canvas.width=Math.ceil(frame.length*density+70);canvas.height=Math.ceil(maxHeight*density+65);
    drawElevation(canvas,building,definition,config,frame.role);
    const {scale,left,bottom}=elevationLayout(canvas.width,canvas.height,frame.length,maxHeight);
    const a=-left,b=(canvas.width/scale)-left,lo=-bottom,hi=canvas.height/scale-bottom;
    // A frontage can span several almost-collinear mapped edges. Keep the
    // drawing in front of every point along that frontage, including bends.
    const frontage=building.polygon.filter(p=>frame.along(p)>=-.01&&frame.along(p)<=1.01);
    const protrusion=Math.max(0,...frontage.map(p=>(p[0]-frame.a[0])*frame.nx+(p[1]-frame.a[1])*frame.ny));
    const points=[[a,lo],[b,lo],[b,hi],[a,hi]].map(([u,y])=>frame.point(u,y,protrusion+.08));
    const positions=points.flatMap(([x,z,y])=>[x,y,z]);
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));geo.setIndex([0,1,2,0,2,3]);geo.computeVertexNormals();
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=2;
    const material=new THREE.MeshBasicMaterial({map:texture,transparent:true,alphaTest:.025,depthWrite:false,side:THREE.DoubleSide});
    const mesh=new THREE.Mesh(geo,material);mesh.renderOrder=2;group.add(mesh);
  }
  // Unphotographed rear and side walls keep a restrained, generic window rhythm.
  // Frontages use the editor drawing above instead, so edits remain authoritative.
  const windows=[];
  for(const volume of volumes){
    const ring=volume.poly,area=ring.reduce((s,p,i)=>{const q=ring[(i+1)%ring.length];return s+p[0]*q[1]-q[0]*p[1];},0);
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);if(length<3.5)continue;
      const covered=frames.some(f=>[a,b].every(p=>f.along(p)>=-.025&&f.along(p)<=1.025&&Math.abs((p[0]-f.a[0])*f.nx+(p[1]-f.a[1])*f.ny)<.4));
      if(covered)continue;
      const ux=dx/length,uz=dz/length,nx=area>0?uz:-uz,nz=area>0?-ux:ux,angle=Math.atan2(nx,nz);
      const floors=Math.max(1,Math.min(5,Math.round(volume.height/config.floorHeight))),storey=volume.height/floors,bays=Math.max(1,Math.floor(length/3.8));
      const width=Math.min(1.55,length/bays*.48),height=Math.min(2.25,storey*.58);
      for(let row=0;row<floors;row++)for(let bay=0;bay<bays;bay++){
        const u=(bay+.5)*length/bays;windows.push({x:a[0]+ux*u+nx*.08,z:a[1]+uz*u+nz*.08,y:(row+.5)*storey,width,height,angle,nx,nz});
      }
    }
  }
  if(windows.length){
    const geometry=new THREE.PlaneGeometry(1,1),transform=new THREE.Object3D();
    const border=new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial({color:config.colors.trim,roughness:.85,side:THREE.DoubleSide}),windows.length);
    const glass=new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial({color:'#52777c',roughness:.45,side:THREE.DoubleSide}),windows.length);
    windows.forEach((w,i)=>{transform.rotation.set(0,w.angle,0);transform.position.set(w.x,w.y,w.z);transform.scale.set(w.width+.22,w.height+.22,1);transform.updateMatrix();border.setMatrixAt(i,transform.matrix);
      transform.position.set(w.x+w.nx*.018,w.y,w.z+w.nz*.018);transform.scale.set(w.width,w.height,1);transform.updateMatrix();glass.setMatrixAt(i,transform.matrix);});
    group.add(border,glass);
  }
  return group;
}
export function disposeCustomFacade(group){
  const materials=new Set(),geometries=new Set(),textures=new Set();
  group.traverse(o=>{if(!o.isMesh)return;geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){materials.add(m);if(m.map)textures.add(m.map);}});
  for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();
}
