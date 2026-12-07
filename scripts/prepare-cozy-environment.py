"""Crop and package the original modeled background buildings and flowers."""
from pathlib import Path
from PIL import Image
import hashlib,json
root=Path(__file__).resolve().parents[1];out=root/'public/prototypes/lenina-2d'
for folder,catalog in [('cozy-context','cozy-context.json'),('cozy-flowers','cozy-flowers.json')]:
 src=root/'artifacts'/folder;assets={}
 for p in sorted(src.glob('*.png')):
  image=Image.open(p).convert('RGBA');b=image.getbbox()
  if not b:raise RuntimeError('Empty render '+str(p))
  if b[0]<2 or b[1]<2 or b[2]>image.width-2 or b[3]>image.height-2:raise RuntimeError('Clipped render '+str(p))
  crop=(b[0]-2,b[1]-2,b[2]+2,b[3]+2);image=image.crop(crop)
  meta=json.loads(p.with_suffix('.json').read_text(encoding='utf8'));meta['anchor']=[meta['anchor'][0]-crop[0],meta['anchor'][1]-crop[1]];meta['size']=list(image.size)
  if folder=='cozy-context' and meta['pixelsPerMeter']>12:
   factor=12/meta['pixelsPerMeter'];image=image.resize((max(1,round(image.width*factor)),max(1,round(image.height*factor))),Image.Resampling.LANCZOS)
   meta['anchor']=[v*factor for v in meta['anchor']];meta['pixelsPerMeter']*=factor;meta['size']=list(image.size)
  meta['file']='cozy-'+p.stem+'.webp';image.save(out/meta['file'],'WEBP',quality=90,method=3);meta['sha256']=hashlib.sha256((out/meta['file']).read_bytes()).hexdigest();assets[p.stem]=meta
 expected=46 if folder=='cozy-context' else 8
 if len(assets)!=expected:raise RuntimeError(f'{folder} expected {expected} images, got {len(assets)}')
 (out/catalog).write_text(json.dumps({'source':'scripts/blender/render-'+folder+'.py','assets':assets},indent=2)+'\n',encoding='utf8')
 print(folder,len(assets),'rendered views')
