"""Crop Blender square-building renders, retaining pivots and provenance."""
from pathlib import Path
import json,hashlib,sys
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];SRC=ROOT/'artifacts/cozy-square-facades';OUT=ROOT/'public/prototypes/lenina-2d'
geometry=json.loads((SRC/'geometry.json').read_text(encoding='utf-8'))
for name in (sys.argv[1:] or ['theatre','officers','annex','mira26','mira28','mira30','mira32','mira34','mira36','mira38','mira40','mira42','mira44','mira46','mira48','mira50','mira52','mira54','mira55','mira31','mira33','mira35','mira37','mira39','mira41','mira43','mira45','mira47','mira49','mira51','mira53']):
 for suffix in ['', '-sw']:
  stem=name+suffix;image=Image.open(SRC/(stem+'.png')).convert('RGBA');b=image.getbbox()
  if not b:raise RuntimeError(stem+' rendered empty')
  crop=(max(0,b[0]-3),max(0,b[1]-3),min(image.width,b[2]+3),min(image.height,b[3]+3));image=image.crop(crop)
  meta=json.loads((SRC/(stem+'.json')).read_text(encoding='utf-8'));meta['anchor']=[round(meta['anchor'][0]-crop[0],4),round(meta['anchor'][1]-crop[1],4)];meta['size']=list(image.size)
  meta['file']='cozy-'+stem+'.webp';meta['renderConfig']=geometry[name]['config'] if name!='annex' else None
  meta['sourceFootprint']=geometry[name]['volumes'];meta['geometryOrigin']=geometry[name]['origin']
  image.save(OUT/meta['file'],'WEBP',quality=92,method=6);meta['sha256']=hashlib.sha256((OUT/meta['file']).read_bytes()).hexdigest()
  (OUT/('cozy-'+stem+'.json')).write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
  print(stem,meta['size'],meta['anchor'],(OUT/meta['file']).stat().st_size)
