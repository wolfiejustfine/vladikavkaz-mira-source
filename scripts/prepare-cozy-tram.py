"""Crop Blender tram renders while retaining the world-origin anchors."""
from pathlib import Path
from PIL import Image
import json, hashlib
root=Path(__file__).resolve().parents[1]; src=root/'artifacts/cozy-tram-3d'; out=root/'public/prototypes/lenina-2d'
assets={}
for direction in (-1,1):
 for door in range(5):
  for suffix in ('','-sw'):
   stem=f'tram-{direction}-{door}{suffix}'; image=Image.open(src/(stem+'.png')).convert('RGBA'); bbox=image.getbbox()
   if not bbox: raise RuntimeError('Empty tram: '+stem)
   crop=(max(0,bbox[0]-3),max(0,bbox[1]-3),min(image.width,bbox[2]+3),min(image.height,bbox[3]+3)); image=image.crop(crop)
   meta=json.loads((src/(stem+'.json')).read_text(encoding='utf8')); meta['anchor']=[meta['anchor'][0]-crop[0],meta['anchor'][1]-crop[1]]
   meta['file']='cozy-'+stem+'.webp'; meta['size']=list(image.size)
   image.save(out/meta['file'],'WEBP',lossless=True,method=6); meta['sha256']=hashlib.sha256((out/meta['file']).read_bytes()).hexdigest()
   assets[stem]=meta
(out/'cozy-tram.json').write_text(json.dumps({'source':'scripts/blender/render-cozy-tram.py','assets':assets},indent=2)+'\n',encoding='utf8')
print('Prepared',len(assets),'tram states')
