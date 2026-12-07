"""Crop and compress the original Blender renders while retaining ground anchors."""
from pathlib import Path
from PIL import Image
import json, hashlib
root=Path(__file__).resolve().parents[1]
src=root/'artifacts/cozy-people-props'
out=root/'public/prototypes/lenina-2d'
manifest={}
names=['tree','pine','shrub','hedge','hedge-1','bench','bench-1','bench-2','bench-3','lamp','stop','person-idle','person-left','person-right']
for name in names:
 for suffix in ('','-sw'):
  stem=name+suffix
  image=Image.open(src/(stem+'.png')).convert('RGBA')
  bbox=image.getbbox()
  if not bbox: raise RuntimeError('Empty render: '+stem)
  crop=(max(0,bbox[0]-2),max(0,bbox[1]-2),min(image.width,bbox[2]+2),min(image.height,bbox[3]+2))
  image=image.crop(crop)
  meta=json.loads((src/(stem+'.json')).read_text(encoding='utf8'))
  meta['anchor']=[meta['anchor'][0]-crop[0],meta['anchor'][1]-crop[1]]
  meta['file']='cozy-prop-'+stem+'.webp'
  # Lossless preserves the recolorable red jacket and avoids halos.
  image.save(out/meta['file'],format='WEBP',lossless=True,method=6)
  meta['size']=list(image.size); meta['sha256']=hashlib.sha256((out/meta['file']).read_bytes()).hexdigest()
  manifest[stem]=meta
(out/'cozy-people-props.json').write_text(json.dumps({'source':'scripts/blender/render-cozy-people-props.py','assets':manifest},indent=2)+'\n',encoding='utf8')
print('Prepared',len(manifest),'original Blender renders')
