// Copy only the public 3D runtime to the separate Pages checkout.
// Existing files are retained so older builds and their URLs remain recoverable.
import {cp,mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const source=path.join(root,'dist'),target=path.join(root,'artifacts','github-pages');
const secret=/gh[pousr]_[A-Za-z0-9_]{20,}|AIza[A-Za-z0-9_-]{25,}|sk-[A-Za-z0-9_-]{20,}|BEGIN .*PRIVATE KEY/;
async function scan(dir){for(const entry of await readdir(dir,{withFileTypes:true}) ){const file=path.join(dir,entry.name);if(entry.isDirectory())await scan(file);else if(entry.isFile()&&/\.(?:js|json|html|css|txt)$/i.test(entry.name)&&secret.test(await readFile(file,'utf8')))throw new Error('Credential-like content in '+path.relative(source,file));}}
const html=await readFile(path.join(source,'index.html'),'utf8');
if(!html.includes('id="iso-hud"'))throw new Error('Build is not the 3D square walk. Run npm run build first.');
for(const name of ['assets','scene','models'])await scan(path.join(source,name));
for(const name of ['district.json','LICENSE.txt','detail-sources.json']){const text=await readFile(path.join(source,'data',name),'utf8');if(secret.test(text))throw new Error('Credential-like content in data/'+name);}
if(secret.test(html))throw new Error('Credential-like content in index.html');
await mkdir(target,{recursive:true});
for(const name of ['assets','scene','models'])await cp(path.join(source,name),path.join(target,name),{recursive:true,force:true});
await mkdir(path.join(target,'data'),{recursive:true});
for(const name of ['district.json','LICENSE.txt','detail-sources.json'])await cp(path.join(source,'data',name),path.join(target,'data',name));
await writeFile(path.join(target,'index.html'),html.replace(/\r\n/g,'\n').replace(/^[ \t]+$/gm,''));
await cp(path.join(source,'favicon.svg'),path.join(target,'favicon.svg'));
await writeFile(path.join(target,'.nojekyll'),'');
console.log(JSON.stringify({target,version:'3d-square',live:'https://wolfiejustfine.github.io/vladikavkaz-mira/'}));
