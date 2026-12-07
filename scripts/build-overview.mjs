import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createProjection} from './lib/geo.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const district=JSON.parse(await readFile(root+'public/data/district.json','utf8')),nav=JSON.parse(await readFile(root+'public/scene/navigation.json','utf8'));
const projection=createProjection(district.coordinates.originWgs84);
const places=nav.pois.map(p=>{const [lon,lat]=projection.inverse([p.position.x,p.position.z]);return{id:p.id,label:p.label,lon,lat,targetHeight:680,heading:p.id==='river'?100:170,range:p.id==='square'?1150:900};});
await writeFile(root+'public/scene/overview.json',JSON.stringify({schemaVersion:1,sourceSha256:district.source.sha256,coordinateSource:'OSM navigation; inverse local transverse Mercator projection',cameraHeightMethod:'artistic estimate in WGS84 ellipsoid metres; not sampled from Google',places},null,2));
console.log(`Prepared ${places.length} overview destinations from OSM`);
