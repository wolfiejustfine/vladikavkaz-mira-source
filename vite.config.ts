import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cp } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
const execFileAsync=promisify(execFile);
const publicRoot=fileURLToPath(new URL('./public',import.meta.url));
// A cancelled nested Vite build left copies of public/ under this prototype.
// They are not game assets and must not be packaged as part of a normal build.
const excludedCopies=new Set(['prototypes/lenina-2d/cozy-3d','prototypes/lenina-2d/data','prototypes/lenina-2d/models','prototypes/lenina-2d/prototypes']);
export default defineConfig({
  base: './',
  plugins:[{
    name:'city-public-copy',apply:'build',
    async writeBundle(options){
      const outDir=resolve(options.dir||'dist');
      await cp(publicRoot,outDir,{recursive:true,force:true,filter(source){const name=relative(publicRoot,source).replaceAll('\\','/');return ![...excludedCopies].some(excluded=>name===excluded||name.startsWith(excluded+'/'));}});
    }
  },{
    name:'city-blender-reexport',
    async handleHotUpdate(context){
      const file=context.file.replaceAll('\\','/');
      if(!file.endsWith('/config/authored-models.json')&&!/\/public\/models\/[^/]+\.glb$/i.test(file))return;
      try{
        await execFileAsync(process.execPath,['--experimental-strip-types',fileURLToPath(new URL('./scripts/prepare-models.mjs',import.meta.url))],{cwd:fileURLToPath(new URL('.',import.meta.url)),windowsHide:true});
        context.server.ws.send({type:'full-reload',path:'*'});
      }catch(error){
        const message=error instanceof Error?error.message:String(error);
        context.server.config.logger.error(message);
        context.server.ws.send({type:'error',err:{message,stack:'',plugin:'city-blender-reexport'}});
      }
      return [];
    }
  }],
  server: { host: '127.0.0.1', port: 5189, strictPort: true },
  build: { target: 'es2022', copyPublicDir:false, rolldownOptions: {
    input: { game: fileURLToPath(new URL('./index.html', import.meta.url)), map: fileURLToPath(new URL('./map.html', import.meta.url)) },
    output: { manualChunks(id) { if (id.includes('@dimforge/rapier3d-compat')) return 'physics'; if (id.includes('node_modules/three/')) return 'three'; } }
  } }
});
