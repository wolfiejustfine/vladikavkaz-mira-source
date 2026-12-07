// A conservative ground-plane radius for a 30-degree orthographic view.
export function streamingRadius(width,height,ppm){return Math.max(190,Math.hypot(width/(2*ppm),height/ppm)+35);}
export function buildingDistance(record,focus){return Math.max(0,Math.hypot(record.meta.origin[0]-focus.x,record.meta.origin[1]-focus.y)-record.extent);}
