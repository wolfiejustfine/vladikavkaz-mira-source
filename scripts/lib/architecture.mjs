import * as THREE from 'three';
import { pointInSurface } from './geo.mjs';

// Editable, deterministic mesh sources. Decoration has no collider; the OSM body
// supplies the conservative solid proxy. Ground-level posts use simple proxies.
export function architecture(api) {
  const { emit, extrude } = api;
  function mesh(geometry, center, color, material = 'stone', yaw = 0, solid = false) {
    geometry.rotateY(yaw); geometry.translate(...center);
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) emit(material, [0,1,2].map(k => [p.getX(i+k),p.getY(i+k),p.getZ(i+k)]), color, solid);
    if (g !== geometry) g.dispose(); geometry.dispose();
  }
  const box = (p, size, color, mat = 'stone', yaw = 0, solid = false) => mesh(new THREE.BoxGeometry(...size), p, color, mat, yaw, solid);
  const cylinder = (p, bottom, top, height, color, mat = 'stone', sides = 12, solid = false) => mesh(new THREE.CylinderGeometry(top,bottom,height,sides), p, color, mat, 0, solid);
  function frame(edge, feature) {
    const [a,b] = edge, length = Math.hypot(b[0]-a[0], b[1]-a[1]);
    const t = [(b[0]-a[0])/length,(b[1]-a[1])/length]; let n = [t[1],-t[0]];
    if (pointInSurface([(a[0]+b[0])/2+n[0]*.3,(a[1]+b[1])/2+n[1]*.3],feature.geometry)) n = n.map(v => -v);
    return { length, t, n, yaw: -Math.atan2(t[1],t[0]), p: (u,y,d=0) => [a[0]+t[0]*u+n[0]*d,y,a[1]+t[1]*u+n[1]*d] };
  }
  function panel(f, u, y, width, height, color, depth=.06, material='stone') { box(f.p(u,y,depth/2+.025),[width,height,depth],color,material,f.yaw); }
  function strip(f,y,height,color,depth=.22) { panel(f,f.length/2,y,f.length+.12,height,color,depth); }
  function window(f,u,bottom,width,height,trim='#eee1c5',arched=false,green=false) {
    const dark = '#314b51', bar = green ? '#426146' : '#d1c1a1';
    panel(f,u,bottom+height/2,width+.28,height+.25,trim,.12);
    panel(f,u,bottom+height/2,width,height,dark,.17,'glass');
    panel(f,u,bottom+height/2,.065,height,bar,.21); panel(f,u,bottom+height*.65,width,.065,bar,.21);
    panel(f,u,bottom-.1,width+.48,.16,trim,.32);
    if (arched) {
      const r=width/2+.16, vertices=[];
      for(let i=0;i<=10;i++) { const a=i*Math.PI/10; vertices.push(f.p(u+Math.cos(a)*r,bottom+height+Math.sin(a)*.48,.13)); }
      // Thin segmented archivolt, kept above the rectangular glass opening.
      for(let i=1;i<vertices.length;i++) {
        const a=vertices[i-1],b=vertices[i];
        const mid=a.map((v,j)=>(v+b[j])/2),len=Math.hypot(...a.map((v,j)=>v-b[j]));
        const direction=new THREE.Vector3(...b.map((v,j)=>v-a[j])).normalize();
        const g=new THREE.BoxGeometry(len,.12,.12); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1,0,0),direction)); mesh(g,mid,trim);
      }
    }
  }
  function balcony(f,u,y,width,color='#3c4743',green=false) {
    panel(f,u,y,width+.25,.22,'#d9d8c3',1.05);
    box(f.p(u,y+.72,1.03),[width,.09,.09],color,'metal',f.yaw);
    box(f.p(u,y+.15,1.03),[width,.07,.07],color,'metal',f.yaw);
    for(let x=-width/2;x<=width/2+.01;x+=.36) {
      box(f.p(u+x,y+.44,1.03),[.045,.6,.045],color,'metal');
      if(green) mesh(new THREE.TorusGeometry(.15,.025,4,8),f.p(u+x,y+.56,1.03),color,'metal',f.yaw);
    }
    for(const x of [-width/2,width/2]) box(f.p(u+x,y+.43,.55),[.06,.65,1.02],color,'metal',f.yaw);
  }
  function pediment(f,u,y,width,height,color) {
    const points=[f.p(u-width/2,y,.18),f.p(u,y+height,.18),f.p(u+width/2,y,.18)];
    const cross=new THREE.Vector3().subVectors(new THREE.Vector3(...points[1]),new THREE.Vector3(...points[0])).cross(new THREE.Vector3().subVectors(new THREE.Vector3(...points[2]),new THREE.Vector3(...points[0])));
    if(cross.x*f.n[0]+cross.z*f.n[1]<0) points.reverse(); emit('stone',points,color,false);
  }
  function profile(f,u,y,points,color) {
    const contour=points.map(p=>new THREE.Vector2(...p));
    for(const face of THREE.ShapeUtils.triangulateShape(contour,[])) {
      const p=face.map(i=>f.p(u+points[i][0],y+points[i][1],.2));
      const ab=new THREE.Vector3(...p[1]).sub(new THREE.Vector3(...p[0])),ac=new THREE.Vector3(...p[2]).sub(new THREE.Vector3(...p[0]));
      const n=ab.cross(ac); if(n.x*f.n[0]+n.z*f.n[1]<0)p.reverse(); emit('stone',p,color,false);
    }
  }
  function frontEdge(feature) {
    const ring=feature.geometry.type==='Polygon'?feature.geometry.coordinates[0]:feature.geometry.coordinates[0][0];
    const centerX=(feature.bounds[0]+feature.bounds[2])/2,centerZ=(feature.bounds[1]+feature.bounds[3])/2;
    const desired=centerX<(api.streetCenterAt?.(centerZ)??-35)?1:-1;
    return ring.slice(1).map((b,i)=>({edge:[ring[i],b],f:frame([ring[i],b],feature)})).filter(v=>v.f.n[0]*desired>.72&&v.f.length>5).sort((a,b)=>b.f.length-a.f.length)[0]?.edge;
  }
  function historic(feature, footprint, landmark=null) {
    const edge=landmark?.front??frontEdge(feature); if(!edge) return false;
    const f=frame(edge,feature), h=landmark?.bodyHeight??feature.height.meters, type=landmark?.style??'street';
    const palette=['#dec49c','#c3cbb4','#d4b1a1','#c8bb9e'];
    const body=type==='imperial'?'#d1aa65':type==='museum'?'#d9c797':palette[Math.abs(Number(feature.source.osmId.replace(/\D/g,''))||0)%palette.length];
    extrude(footprint,0,h,'masonry',body);
    const cream=type==='museum'?'#d2ceaa':'#f1dfb9', green=type==='museum';
    strip(f,.35,.45,'#8a8072',.18); strip(f,h-.15,.28,cream,.45); strip(f,h-.55,.18,cream,.25);
    const floors=type==='imperial'||type==='museum'?2:Math.max(2,Math.min(4,Math.round(h/3.6))), floor=h/floors;
    const bays=Math.max(2,Math.round(f.length/(type==='imperial'?3.5:3.8))), spacing=f.length/bays;
    for(let level=0;level<floors;level++) {
      const y=level*floor;
      if(level) strip(f,y,.17,cream,.25);
      if(type==='museum'&&level===0) panel(f,f.length/2,floor/2,f.length-.1,floor-.25,'#a76d51',.05);
      for(let b=0;b<bays;b++) {
        const u=spacing*(b+.5), w=Math.min(1.5,spacing*.52), wh=floor*.64;
        window(f,u,y+.65,w,wh,green?'#57714d':cream,type==='street'&&level===floors-1,green);
        if(level===floors-1&&type==='imperial') pediment(f,u,y+wh+.86,w+.65,.45,cream);
      }
    }
    for(let b=0;b<=bays;b++) if(b%2===0||type!=='street') panel(f,spacing*b,h/2,.32,h-.4,cream,.24);
    // Recessed front doors are visual only: interiors are outside this stage.
    panel(f,f.length/2,1.6,1.65,3.2,green?'#34593d':'#4b3830',.25,'glass');
    if(type==='imperial') {
      // Red/cream masonry courses on the restaurant level, central stacked balconies.
      for(let y=.8;y<floor;y+=.75) for(let b=0;b<=bays;b++) panel(f,b*spacing,y,.4,.27,'#975848',.27);
      balcony(f,f.length/2,floor-.2,5.5); balcony(f,f.length/2,h-.05,3.2);
      box(f.p(f.length/2,h+1.5,-1.8),[6.4,3,3.6],body,'stone',f.yaw);
      window(f,f.length/2,h+.2,1.55,2.05,cream);
      pediment(f,f.length/2,h+2.7,6.6,.95,cream);
      box(f.p(f.length/2,h+2.95,-1.7),[6.6,.25,4], '#788b8c','metal',f.yaw);
      for(const u of [f.length/2-2.7,f.length/2+2.7]) panel(f,u,h+1.4,.45,3.1,cream,.3);
      for(const u of [2,f.length-2]) { panel(f,u,h+.6,3.3,1.4,body,.28); pediment(f,u,h+1.3,3.3,.75,cream); }
    } else if(type==='museum') {
      strip(f,h-.8,.4,'#47664a',.16);
      const u1=f.length*.72,u2=f.length*.18;
      balcony(f,u1,floor-.18,5.6,'#456543',true); balcony(f,u2,floor-.18,4.5,'#456543',true);
      panel(f,u2,2.0,3.4,4,'#365a40',.28,'glass');
      for(const u of [u1-3,u1+3,u2-2.6,u2+2.6]) panel(f,u,h/2,.6,h+1.1,cream,.3);
      const curve=[[-3,0],[3,0],...Array.from({length:21},(_,i)=>[3-i*.3,.65+Math.sin(i/20*Math.PI)*.6])];
      profile(f,u1,h,curve,cream);
    } else {
      if(f.length>14) { const u=f.length/2; balcony(f,u,floor-.15,3.0); pediment(f,u,h-.05,4,.8,cream); }
    }
    return true;
  }
  function government(feature,footprint,l) {
    const f=frame(l.front,feature), h=l.bodyHeight;
    extrude(footprint,0,h,'stone','#91958d');
    // The long square-facing elevation spans the stepped footprint; columns
    // sit within its wall proxy so relief cannot snag the walking controller.
    const facade=f, ring=feature.geometry.coordinates[0], facades=[facade];
    for(let i=1;i<ring.length;i++) {
      const edge=[ring[i-1],ring[i]],side=frame(edge,feature),mid=(edge[0][1]+edge[1][1])/2;
      if(side.n[0]<-.72&&side.length>5&&(mid<-6.5||mid>46.7))facades.push(side);
    }
    for(const side of facades) {
      const bays=Math.max(2,Math.round(side.length/3.8)),spacing=side.length/bays;
      for(let level=0;level<5;level++) for(let i=0;i<bays;i++) window(side,(i+.5)*spacing,level===4?18.7:.9+level*4.1,1.25,level===4?1.6:2.7,'#d2cbb5');
      strip(side,17.8,.5,'#d8d3bf',.65); strip(side,18.5,.22,'#babba9',.35); strip(side,21.4,.25,'#d9d8c9',.4);
      for(let i=0;i<=bays;i++) {
        const u=i*spacing;
        box(side.p(u,9.1,-.05),[.6,17.4,.75],'#c9c8b5','stone',side.yaw);
        box(side.p(u,17.6,.05),[.95,.4,1.05],'#e1dcc6','stone',side.yaw);
      }
    }
    for(const u of [facade.length/2-4,facade.length/2,facade.length/2+4]) { balcony(facade,u,7.9,2.6,'#d4cfb9'); panel(facade,u,1.7,2.5,3.3,'#73503d',.18,'glass'); }
    const middle=facade.length/2;
    panel(facade,middle,22.2,20,2,'#a5aaa0',.25);
    mesh(new THREE.CircleGeometry(.72,16),facade.p(middle,22.35,.42),'#e1d3a7','stone',Math.atan2(f.n[0],f.n[1]));
    for(const [u,colors] of [[middle-6,['#eee8d9','#4876a3','#b85b50']],[middle+6,['#eee8d9','#c34e41','#d4ad58']]]) {
      const p=facade.p(u,24.3,-.4); cylinder(p,.045,.045,5,'#697571','metal',6);
      colors.forEach((c,i)=>box(facade.p(u+.9,p[1]+1-i*.36,-.4),[1.8,.36,.06],c,'stone',facade.yaw));
    }
  }
  function dome(center,radius,height,color) {
    const rings=8, sides=24;
    for(let j=0;j<rings;j++) for(let i=0;i<sides;i++) {
      const v=(k,a)=>{const q=k/rings*Math.PI/2;return[center[0]+Math.cos(a)*Math.cos(q)*radius,center[1]+Math.sin(q)*height,center[2]+Math.sin(a)*Math.cos(q)*radius];};
      const a=i/sides*Math.PI*2,b=(i+1)/sides*Math.PI*2,p=v(j,a),q=v(j+1,a),r=v(j+1,b),s=v(j,b);
      emit('metal',[p,q,r],color,false);emit('metal',[p,r,s],color,false);
    }
  }
  function mosque(feature,footprint,l) {
    const f=frame(l.front,feature),h=l.bodyHeight;
    extrude(footprint,0,h,'masonry','#b47757');
    const ring=feature.geometry.coordinates[0];
    for(let j=1;j<ring.length;j++) {
      const side=frame([ring[j-1],ring[j]],feature);
      for(let y=.6;y<h;y+=1.25) strip(side,y,.2,'#d5ccb2',.12);
      strip(side,h-.3,.5,'#c5c5b1',.35);
      const count=Math.max(2,Math.floor(side.length/3.8));
      for(let i=0;i<count;i++) { const u=(i+.5)*side.length/count; window(side,u,1.2,1.2,4.3,'#d8ccb1',true,true); pediment(side,u,5.65,1.65,1.05,'#d8ccb1'); }
      for(let u=.5;u<side.length;u+=1.1) { panel(side,u,h+.35,.45,.65,'#b47757',.25); pediment(side,u,h+.67,.65,.45,'#ccbda0'); }
    }
    for(const u of [1.7,f.length-1.7]) {
      const base=f.p(u,0,-1.7);
      box([base[0],6.2,base[2]],[3.4,12.4,3.4],'#b77958','masonry',f.yaw);
      for(let y=.5;y<12;y+=1.2) box([base[0],y,base[2]],[3.55,.22,3.55],'#d4cab3','stone',f.yaw);
      cylinder([base[0],18.1,base[2]],1.18,.97,11.4,'#b57555','masonry',8);
      for(const y of [13,16.4,20.1,23.7,27.1]) { cylinder([base[0],y,base[2]],1.45,1.45,.38,'#d0c8af','stone',8); }
      for(let i=0;i<8;i++) {
        const a=i/8*Math.PI*2; box([base[0]+Math.sin(a)*1.06,18.2,base[2]+Math.cos(a)*1.06],[.13,10.6,.13],'#d9cbb1');
      }
      cylinder([base[0],25.6,base[2]],.95,.8,3.4,'#ad7256','masonry',8);
      cylinder([base[0],28.2,base[2]],1.3,1.05,1.7,'#b57f63','stone',12);
      dome([base[0],29.05,base[2]],.78,1.3,'#788b86'); cylinder([base[0],31,base[2]],.055,.035,1.8,'#aaa88e','metal',6);
    }
    const center=f.p(f.length/2,10.5,-12.5);
    cylinder(center,4.7,4.7,1.2,'#c9c5ad','stone',24); dome([center[0],11.1,center[2]],4.7,6.0,'#739f9a');
    cylinder([center[0],17.8,center[2]],.07,.04,1.6,'#b4ad8c','metal',8);
    // A tall pointed portal and balcony read from both the river and north approach.
    panel(f,f.length/2,4.6,5.0,8.9,'#c9c8ad',.24); panel(f,f.length/2,3.4,3.1,6.7,'#344d49',.3,'glass');
    pediment(f,f.length/2,7.0,4.7,3.1,'#d6c7a8'); pediment(f,f.length/2,7.05,3.6,2.35,'#51675a');
    balcony(f,f.length/2,3.6,5.3,'#d8d0b8');
    for(const u of [f.length/2-2.6,f.length/2+2.6]) cylinder(f.p(u,1.8,.75),.18,.18,3.6,'#dbceb4','stone',10,true);
  }
  return { historic, government, mosque, box, cylinder, frame, panel };
}
