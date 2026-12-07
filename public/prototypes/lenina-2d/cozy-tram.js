import {project, getView} from './math.js';
import {rotateTramPoint} from './tram-geometry.js';

// Preserve the projected ground centreline and the vertical vector exactly.
// A 2D sprite cannot rotate its transverse axis independently; at the route's
// small bends that axis is slightly approximated while the wheels stay on rail.
export function tramSpriteTransform(yaw,view=getView()){
  const old=project(0,1,0,view),p=rotateTramPoint([0,1,0],yaw),next=project(...p,view);
  return {a:next.x/old.x,c:(next.y-old.y)/old.x};
}
export function transformTramSprite(base,yaw,view=getView()){
  const {a,c}=tramSpriteTransform(yaw,view),[ax,ay]=base.anchor,w=base.image.width,h=base.image.height;
  const corners=[[0,0],[w,0],[w,h],[0,h]].map(([x,y])=>[a*(x-ax),c*(x-ax)+y-ay]);
  const minX=Math.floor(Math.min(...corners.map(p=>p[0])))-2,minY=Math.floor(Math.min(...corners.map(p=>p[1])))-2;
  const maxX=Math.ceil(Math.max(...corners.map(p=>p[0])))+2,maxY=Math.ceil(Math.max(...corners.map(p=>p[1])))+2;
  const image=document.createElement('canvas');image.width=maxX-minX;image.height=maxY-minY;
  const ctx=image.getContext('2d');ctx.setTransform(a,c,0,1,-a*ax-minX,-c*ax-ay-minY);ctx.drawImage(base.image,0,0);
  return {image,ppm:base.ppm,anchor:[-minX,-minY]};
}
