import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {layoutInventory,footprintArea} from '../public/prototypes/lenina-2d/layout-metrics.js';
const json=async path=>JSON.parse(await readFile(new URL('../'+path,import.meta.url),'utf8'));
const [district,catalog,source]=await Promise.all(['public/prototypes/lenina-2d/district.json','public/prototypes/lenina-2d/facades.json','public/data/district.json'].map(json));
const buildings=layoutInventory(district,catalog),sourceMap=new Map(source.features.map(f=>[f.id,f]));
const checks=[...district.buildings,...district.contextBuildings].map(b=>{
  const original=sourceMap.get(b.osmId),ring=original.geometry.coordinates[0].slice(0,-1).map(([x,y])=>[+(x+108).toFixed(3),+(y+672).toFixed(3)]);
  return {id:b.id,osmId:b.osmId,exactOuterRing:JSON.stringify(b.polygon)===JSON.stringify(ring),estimatedSubdivision:b.placement?.method==='estimated-subdivision',area:footprintArea(b)};
});
if(checks.some(c=>!c.exactOuterRing&&!c.estimatedSubdivision))throw new Error('Unexpected footprint change');
const report={source:'Existing OSM snapshot 2026-11-09. Visual cross-check: user 2GIS screenshots 01–13, received 2026-11-15.',units:'metres; model grid is unscaled. These are cartographic measurements, not a cadastral survey.',exactFootprints:checks.filter(c=>c.exactOuterRing).length,estimatedSubdivisions:checks.filter(c=>c.estimatedSubdivision).length,contextCount:district.contextBuildings.length,buildings,checks};
const out=new URL('../artifacts/qa/layout/',import.meta.url);await mkdir(out,{recursive:true});
await writeFile(new URL('audit.json',out),JSON.stringify(report,null,2)+'\n');
const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';
const rows=[['id','OSM','frontage_m','depth_m','area_m2','north_neighbour','frontage_gap_m','method'],...buildings.map(b=>[b.id,b.osmId,b.frontage?.length.toFixed(1),b.frontage?.depth.toFixed(1),b.area.toFixed(1),b.northNeighbour,b.gapNorth?.toFixed(1),b.method])];
await writeFile(new URL('measurements.csv',out),'\uFEFF'+rows.map(r=>r.map(quote).join(';')).join('\n')+'\n');
console.log(JSON.stringify({exactFootprints:report.exactFootprints,estimatedSubdivisions:report.estimatedSubdivisions,contextCount:report.contextCount,measurements:buildings.filter(b=>['mira35','mira39','mira43','mira47','mira50'].includes(b.id)).map(b=>({id:b.id,frontage:b.frontage.length.toFixed(1),depth:b.frontage.depth.toFixed(1),north:b.northNeighbour,gap:b.gapNorth?.toFixed(1)}))},null,2));
