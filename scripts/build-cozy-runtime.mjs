import {build} from 'vite';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
await build({root,configFile:false,publicDir:false,logLevel:'warn',build:{target:'es2022',outDir:'public/prototypes/lenina-2d',emptyOutDir:false,lib:{entry:'src/cozy-realtime.js',formats:['es'],fileName:()=> 'cozy-runtime.js'},rollupOptions:{output:{codeSplitting:false}}}});
