from pathlib import Path
import json, hashlib
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
SRC=ROOT/'artifacts/cozy-isometric2d'
OUT=ROOT/'public/prototypes/lenina-2d'
for stem in ['alexandrovsky','alexandrovsky-sw']:
    image=Image.open(SRC/(stem+'-full.png')).convert('RGBA')
    bbox=image.getbbox()
    if not bbox: raise RuntimeError(stem+' rendered empty')
    crop=(max(0,bbox[0]-3),max(0,bbox[1]-3),min(image.width,bbox[2]+3),min(image.height,bbox[3]+3))
    image=image.crop(crop)
    suffix='-sw' if stem.endswith('-sw') else ''
    meta=json.loads((SRC/('render'+suffix+'.json')).read_text(encoding='utf-8'))
    meta['anchor']=[round(meta['anchor'][0]-crop[0],4),round(meta['anchor'][1]-crop[1],4)]
    meta['size']=list(image.size);meta['file']='cozy-'+stem+'.webp'
    meta['renderStyle']='Matte low-poly inspired material and lighting pass, derived from local authored model.'
    image.save(OUT/meta['file'],'WEBP',quality=92,method=6)
    meta['sha256']=hashlib.sha256((OUT/meta['file']).read_bytes()).hexdigest()
    (OUT/('cozy-'+stem+'.json')).write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(stem,meta['size'],meta['anchor'],(OUT/meta['file']).stat().st_size)

SQUARE=ROOT/'artifacts/cozy-square-3d'
for name in ['monument','fountain']:
    for suffix in ['', '-sw']:
        stem=name+suffix
        image=Image.open(SQUARE/(stem+'.png')).convert('RGBA');bbox=image.getbbox()
        if not bbox: raise RuntimeError(stem+' rendered empty')
        crop=(max(0,bbox[0]-3),max(0,bbox[1]-3),min(image.width,bbox[2]+3),min(image.height,bbox[3]+3));image=image.crop(crop)
        meta=json.loads((SQUARE/(stem+'.json')).read_text(encoding='utf-8'))
        meta['anchor']=[round(meta['anchor'][0]-crop[0],4),round(meta['anchor'][1]-crop[1],4)]
        meta['size']=list(image.size);meta['file']='cozy-'+stem+'.webp'
        image.save(OUT/meta['file'],'WEBP',quality=92,method=6)
        meta['sha256']=hashlib.sha256((OUT/meta['file']).read_bytes()).hexdigest()
        (OUT/('cozy-'+stem+'.json')).write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        print(stem,meta['size'],meta['anchor'],(OUT/meta['file']).stat().st_size)
