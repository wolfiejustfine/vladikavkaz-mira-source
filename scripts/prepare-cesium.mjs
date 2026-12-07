import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url),source=dirname(require.resolve('cesium/package.json'));
const root=fileURLToPath(new URL('../',import.meta.url)),target=join(root,'public/vendor/cesium');
const {version}=JSON.parse(await readFile(join(source,'package.json'),'utf8'));
let prepared='';try{prepared=await readFile(join(target,'version.txt'),'utf8');}catch{}
if(prepared!==version){
  await mkdir(target,{recursive:true});
  for(const file of ['Assets','ThirdParty','Widgets','Workers','Cesium.js'])await cp(join(source,'Build/Cesium',file),join(target,file),{recursive:true});
  for(const file of ['LICENSE.md','ThirdParty.json'])await cp(join(source,file),join(target,file));
  await writeFile(join(target,'version.txt'),version);console.log(`Prepared CesiumJS ${version} runtime assets`);
}
