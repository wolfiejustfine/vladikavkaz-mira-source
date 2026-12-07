import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {bounds} from '../public/prototypes/lenina-2d/math.js';
import {genericElevation} from '../public/prototypes/lenina-2d/elevation.js';
const district=JSON.parse(await readFile(new URL('../public/prototypes/lenina-2d/district.json',import.meta.url),'utf8'));
const buildings=district.contextBuildings.map((b,index)=>{
  const B=bounds(b.polygon),origin=[(B.minX+B.maxX)/2,(B.minY+B.maxY)/2];
  if(b.holes?.length)throw new Error('Context courtyard needs explicit triangulation: '+b.id);
  return {id:b.id,index,origin,polygon:b.polygon.map(([x,y])=>[x-origin[0],y-origin[1]]),elevation:genericElevation(b)};
});
const out=new URL('../artifacts/cozy-context/',import.meta.url);await mkdir(out,{recursive:true});await writeFile(new URL('geometry.json',out),JSON.stringify(buildings,null,2));
console.log(`Prepared ${buildings.length} OSM context footprints`);
