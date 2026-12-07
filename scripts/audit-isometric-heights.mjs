import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {facadeCornices,facadeStoreys} from '../public/prototypes/lenina-2d/facade-model.js';
import {genericElevation} from '../public/prototypes/lenina-2d/elevation.js';
const read=async p=>JSON.parse(await readFile(new URL(p,import.meta.url),'utf8'));
const district=await read('../public/prototypes/lenina-2d/district.json'),catalog=await read('../public/prototypes/lenina-2d/facades.json');
const rows=[...district.buildings,...district.contextBuildings].map(b=>{
  const d=catalog.buildings.find(d=>d.id===b.id),e=genericElevation(b);
  if(d&&JSON.stringify(d.elevation.storeys)!==JSON.stringify(facadeStoreys(d.config)))throw new Error('Storeys disagree: '+b.id);
  return {id:b.id,osmId:b.osmId,address:d?.title||b.address||b.name,
    storeys:d?facadeStoreys(d.config):[e.storeys],status:d?'photo-checked':e.storeysStatus,
    corniceMetres:d?facadeCornices(d.config):b.id==='hotel'?null:[e.cornice],heightStatus:b.id==='hotel'?'authored-baked-model':'estimated',
    source:d?.sources[0].url||e.sourceUrl||b.sourceUrl,
    note:d?.elevation.note||e.note||(b.id==='hotel'?'Existing Blender sprite; its actual cornice is not inferred from the map height.':'Storeys from map tags where available; otherwise provisional. No facade photo verification.'),
    rawSourceHeight:b.height};
});
const counts=Object.fromEntries(['photo-checked','document-checked','map-tag','unverified'].map(k=>[k,rows.filter(r=>r.status===k).length]));
const out=new URL('../artifacts/qa/heights/',import.meta.url);await mkdir(out,{recursive:true});
await writeFile(new URL('audit.json',out),JSON.stringify({reviewed:'2026-11-15',counts,note:'Photo review records are human visual observations. This script checks data consistency, not the photographs. All metre heights are model estimates.',buildings:rows},null,2)+'\n');
const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';
const csv=[['id','address','storeys','evidence','model_cornice_m_estimated','source','note'],...rows.map(r=>[r.id,r.address,r.storeys.join('/'),r.status,r.corniceMetres?.map(n=>n.toFixed(2)).join('/'),r.source,r.note])];
await writeFile(new URL('building-heights.csv',out),'\uFEFF'+csv.map(r=>r.map(quote).join(';')).join('\n')+'\n');
console.log(JSON.stringify(counts));
