import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {walkStart,overviewPlace,walkUrl,WALK_START_IDS} from '../src/overview-navigation.ts';
const root=fileURLToPath(new URL('../',import.meta.url));
const data=JSON.parse(await readFile(root+'public/scene/overview.json','utf8')),nav=JSON.parse(await readFile(root+'public/scene/navigation.json','utf8'));
const checks:{check:string;pass:boolean}[]=[];
function check(name:string,run:()=>void){try{run();checks.push({check:name,pass:true});}catch(error){checks.push({check:name,pass:false});console.error(name,error);}}
check('destinations belong to the same OSM snapshot',()=>assert.equal(data.sourceSha256,nav.sourceSha256));
check('all four prepared walk destinations exist once',()=>assert.deepEqual(data.places.map((p:{id:string})=>p.id).sort(),[...WALK_START_IDS].sort()));
for(const p of data.places)check('valid geographic camera and walk handoff: '+p.id,()=>{assert.ok(p.lon>44.67&&p.lon<44.69&&p.lat>43.02&&p.lat<43.04);assert.ok(p.range>=800&&p.targetHeight>0);assert.equal(walkStart(new URL(walkUrl(p.id),'http://localhost/').search),p.id);});
check('unknown walk IDs do not affect player position',()=>{for(const query of ['','?start=unknown','?start=javascript:alert(1)','?start=..%2F','?start=river&x=999999']){const value=walkStart(query);assert.ok(value===null||value==='river');}});
check('unknown overview ID falls back to the square',()=>assert.equal(overviewPlace('?place=unknown'),'square'));
const runtimeVersion=await readFile(root+'public/vendor/cesium/version.txt','utf8');
check('overview runtime is pinned and prepared',()=>assert.equal(runtimeVersion.trim(),'1.147.0'));
const report={passed:checks.every(c=>c.pass),checks};await mkdir(root+'artifacts/qa',{recursive:true});await writeFile(root+'artifacts/qa/stage8-overview.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));if(!report.passed)process.exitCode=1;
