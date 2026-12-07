"""Prepare the small, standalone Canvas prototype from existing local source assets.

First run scripts/blender/render-isometric-sprite.py in background Blender.
Requires Pillow. Does not fetch remote imagery or modify source models.
"""
from pathlib import Path
import hashlib
import json
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'artifacts/isometric2d'
OUT = ROOT / 'public/prototypes/lenina-2d'
OUT.mkdir(parents=True, exist_ok=True)
views = []
for suffix in ['', '-sw']:
    if not (SOURCE / f'render{suffix}.json').exists():
        continue
    image = Image.open(SOURCE / f'alexandrovsky{suffix}-full.png').convert('RGBA')
    b = image.getbbox()
    if not b:
        raise RuntimeError('Rendered hotel is empty')
    crop = (max(0,b[0]-3), max(0,b[1]-3), min(image.width,b[2]+3), min(image.height,b[3]+3))
    image = image.crop(crop)
    meta = json.loads((SOURCE / f'render{suffix}.json').read_text(encoding='utf-8'))
    meta['anchor'] = [round(meta['anchor'][0]-crop[0],4), round(meta['anchor'][1]-crop[1],4)]
    meta['size'] = list(image.size)
    meta['file'] = f'alexandrovsky{suffix}.webp'
    image.save(OUT / meta['file'], 'WEBP', quality=91, method=6)
    (OUT / f'alexandrovsky{suffix}.json').write_text(json.dumps(meta, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    views.append(meta)

district = json.loads((ROOT / 'public/data/district.json').read_text(encoding='utf-8'))
elevations = json.loads((ROOT / 'config/isometric-elevations.json').read_text(encoding='utf-8'))['buildings']
ids = {'way/165504111':'hotel','way/269615186':'mira26','way/332187574':'mira28',
       'way/943235074':'mira30','way/943235073':'mira32',
       'way/943235071':'mira34',
       'way/329527257':'mira47','way/269614976':'mira49','way/386485886':'mira43','way/331712070':'mira45','way/323443252':'mira39','way/323444830':'mira41','way/323443617':'mira37','way/943236543':'mira31','way/323444825':'mira33',
       'way/202260343':'mira50','way/332189281':'mira52',
       'way/394353589':'mira51','way/331713886':'mira53','relation/4851706':'mira54','way/202259074':'mira55',
       'way/378185716':'mira42','way/269617706':'mira44','way/323240658':'mira46','way/323240653':'mira48',
       'way/378201408':'mira38','way/323444824':'mira40',
       'way/323445842':'annex','way/165503117':'theatre','way/332179770':'officers'}
# Adjacent wings and corner buildings visible in the supplied plan views.
# Keep them distinct from the authored avenue facades; do not merge by proximity.
context_ids = ['way/202259079','way/331713880','way/329630141','way/943238122',
 'way/202260345','way/202260340','way/332380685',
 'way/331712073','way/331712072','way/386485884','way/323444829',
 'way/323444827','way/378182282','way/323445841','way/332184339',
 'way/332184337','way/323444826','way/1276048267','way/1276048268',
 'way/285879858','way/943008810','way/943008811','way/943008812']
# All IDs must resolve; a stale identifier must not silently disappear.
buildings = []
context_buildings = []
assert set(context_ids).issubset({f['id'] for f in district['features']})
for feature in district['features']:
    if feature['id'] not in ids and feature['id'] not in context_ids:
        continue
    ring = feature['geometry']['coordinates'][0]
    if ring[0] == ring[-1]:
        ring = ring[:-1]
    building = {'id':ids.get(feature['id'],'context-'+feature['id'].replace('/','-')), 'osmId':feature['id'],
      'name':feature.get('name') or feature['tags'].get('addr:housenumber') or '',
      'polygon':[[round(x+108,3),round(y+672,3)] for x,y in ring],
      'height':feature['height'], 'sourceUrl':feature['source']['url']}
    if feature['id'] in elevations:
        building['elevation']=elevations[feature['id']]
    if len(feature['geometry']['coordinates'])>1:
        building['holes']=[[[round(x+108,3),round(y+672,3)] for x,y in (r[:-1] if r[0]==r[-1] else r)] for r in feature['geometry']['coordinates'][1:]]
    if feature['id'] in context_ids:
        building['address']=' '.join(filter(None,[feature['tags'].get('addr:street'),feature['tags'].get('addr:housenumber')]))
        building['role']='context'
        building['placement']={'method':'source-footprint','note':'Exact OSM outline; adjacent massing corroborated by user 2GIS screenshots. Height and facade details are approximate.'}
        context_buildings.append(building)
        continue
    if feature['id'] == 'way/943235071':
        # This snapshot merges the frontages of 34 and 36 in one footprint.
        # Keep its external outline; only the internal dividing line is estimated.
        poly = building['polygon']
        ax, ay = poly[0]; bx, by = poly[1]
        dx, dy = bx-ax, by-ay
        split = .42  # north 42%: no. 36; south 58%: no. 34, photo-based estimate
        def along(p):
            return ((p[0]-ax)*dx+(p[1]-ay)*dy)/(dx*dx+dy*dy)
        def part(south):
            points = []
            for i, a in enumerate(poly):
                b = poly[(i+1) % len(poly)]
                da, db = along(a)-split, along(b)-split
                ina, inb = (da >= 0, db >= 0) if south else (da <= 0, db <= 0)
                if ina: points.append(a)
                if ina != inb:
                    t = da/(da-db)
                    points.append([round(a[0]+t*(b[0]-a[0]),6),round(a[1]+t*(b[1]-a[1]),6)])
            return points
        for id, south in [('mira34',True),('mira36',False)]:
            buildings.append({**building, 'id':id, 'name':f'Проспект Мира, {id[4:]}', 'polygon':part(south),
                'placement':{'method':'estimated-subdivision','parentOsmId':feature['id'],
                  'frontSplit':split,'part':'south' if south else 'north',
                  'note':'Shared OSM footprint; internal boundary estimated from facade proportions. Not a separate surveyed building polygon.'}})
    elif feature['id'] == 'way/323444825':
        # The unaddressed source combines the next two frontages and rear wings.
        # Cut from the street midpoint to an existing courtyard corner. This
        # preserves the entire parent outline without spanning the courtyard gap.
        poly=building['polygon']; a,b=poly[15],poly[16]
        mid=[round((a[i]+b[i])/2,6) for i in range(2)]
        pieces=[('mira33', [poly[i] for i in [12,13,14,15]]+[mid,poly[11]], 'south'),
                ('mira35', poly[:12]+[mid]+poly[16:], 'north')]
        for id,ring,part in pieces:
            buildings.append({**building,'id':id,'name':f'Проспект Мира, {id[4:]}',
              'polygon':ring,'placement':{'method':'estimated-subdivision','parentOsmId':feature['id'],'frontSplit':.5,'part':part,
                'note':'Unaddressed shared source outline; frontage assignment and internal division estimated from neighboring facades. Not cadastral boundaries.'}})
    else:
        if building['id']=='mira31':
            building['placement']={'method':'reference-address-match','note':'Source has no address; assigned from adjacency to hotel 29 and facade reference. Footprint unchanged.'}
        if building['id'] in ['mira42','mira44','mira48']:
            building['placement']={'method':'reference-address-match','note':'Historical avenue frontage matched by cross-street address and adjacency; exact source outline retained. No. 48 here is the two-storey Nikitina 22 frontage, not the separate five-storey Dom Mody.'}
        if building['id']=='mira50':
            building['placement']={'method':'reference-address-match','sourceAddress':'проспект Мира, 48','displayAddress':'проспект Мира, 50','note':'Source labels Dom Mody as 48; Rartat photo 2020-01-17 and address references identify it as 50. Original footprint and source tags retained.'}
        buildings.append(building)
(OUT / 'district.json').write_text(json.dumps({'origin':[-108,-672], 'buildings':buildings,'contextBuildings':context_buildings,
    'source':'OpenStreetMap contributors, ODbL 1.0; existing snapshot 2026-11-09'},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')

meta = views[0]
manifest = {'status':'prototype', 'view':{'azimuthDegrees':45,'elevationDegrees':30},
  'hotel':{'file':meta['file'],'bytes':(OUT/meta['file']).stat().st_size,
    'sha256':hashlib.sha256((OUT/meta['file']).read_bytes()).hexdigest(),
    'source':'assets/blender/alexandrovsky.blend','provenance':'Existing original project model rendered offline. See public/data/detail-sources.json for its reference history.'},
  'environment':{'source':'art.js','squareRenderer':'square-art.js','squareReferences':'square-sources.json','alleyReferences':'alley-sources.json','tramReferences':'tram-sources.json','tramRenderer':'tram-art.js','provenance':'Original procedural Canvas drawings. Neighbouring facades, landscaping and tram are stylised approximations.'},
  'geography':{'source':'district.json','license':'ODbL-1.0','attribution':'OpenStreetMap contributors','url':'https://www.openstreetmap.org/copyright'}}
manifest['hotelViews'] = [{'file':m['file'],'bytes':(OUT/m['file']).stat().st_size,'sha256':hashlib.sha256((OUT/m['file']).read_bytes()).hexdigest(),'azimuthDegrees':m['cameraAzimuthDegrees']} for m in views]
manifest['facades'] = {'buildings':['mira26','mira28','mira30','mira32','mira34','mira36','mira38','mira40','mira31','mira33','mira35','mira37','mira39','mira41','mira43','mira45','mira47','mira49','mira42','mira44','mira46','mira48','mira50','mira52','mira51','mira53','mira54','mira55','theatre','officers'],'source':'facades.json','renderer':['facades.js','facade-landmarks.js','facade-west.js','facade-northwest.js','facade-dzhanaeva.js','facade-artisan.js','facade-nikitina.js','facade-east-north.js','facade-petrovsky.js','facade-kirova.js','facade-square.js'],'provenance':'Original procedural drawings informed by Rartat and Bok photos on Wikimedia Commons (CC-BY-SA-4.0, 2016/2020/2022/2023). Individual links in facades.json. No photographic textures. Nos. 51/53/54/55 complete the northern avenue to Kirova. Exact outlines are retained, including the inner courtyard of 54; dated source photos and approximations are documented in the catalog. Heights and rear elevations estimated. Nos. 34/36 subdivide shared way/943235071; their internal boundary is estimated, not separately surveyed. No. 31 matches an unaddressed footprint beside hotel 29. No. 33 is an estimated southern subdivision of unaddressed way/323444825; the northern remainder is now attributed to No. 35; both preserve the earlier estimated subdivision. No. 37 uses exact way/323443617; its two photographic frontages have an estimated 54/46 width ratio. Nos. 39/41 retain their individual footprints; photo-based visual heights show three floors at 39 and one storey at 41. No. 41 has two street elevations and its mapped chamfered entrance. Nos. 47/49 retain their exact separate outlines and mapped chamfers; references from 2020 and 2022. The north-facing corner at 47 is inspected in the editor. Nos. 43/45 retain exact source footprints and use 2020 facade references; No. 45 has an approximate decorated chamfer based on the partially visible corner. Nos. 42/44/46/48 retain four separate footprints. Reference cross-addresses match 42 to Dzhanaeva 19, 44 to Mayakovskogo 22, and historical 48 to Nikitina 22 (way/323240653), not the separate five-storey Dom Mody way/202260343. No. 50 is Dom Mody way/202260343, source address 48 matched to 50 by the 2020 photo; five photo-based storeys and the original outline retained. No. 52 uses exact way/332189281 with front, southern chamfer and Petrovsky side based on 2020/2022 photos. Nos. 38/40 retain their separate source footprints, including courtyard recesses.'}
manifest['navigation']={'source':'avenue-data.js','generator':'scripts/prepare-isometric2d.py','license':'ODbL-1.0','minimap':'minimap.js','landscape':'landscape.js','note':'OSM rail, park, central promenade and square coordinates. 13 user-supplied 2GIS views (2026-11-15) informed original procedural landscaping; no 2GIS imagery, meshes or business database included. Path widths, transverse connectors, planting and furniture are approximate. Fountain centre inferred from OSM circular footway, basin size estimated.'}
manifest['elevations']={'catalog':'facades.json','metrics':'elevation.js','review':'docs/mira-height-audit.md','note':'30 facade compositions checked against photographs; the assembly is a labelled reconstruction, its front checked against an archival view and its side against 2022 photos. Cornice heights remain visual estimates, not surveyed heights. Context buildings use explicit source levels when available; untagged storeys remain provisional.'}
manifest['layout']={'source':'district.json','mainBuildings':len(buildings),'contextBuildings':len(context_buildings),'plan':'layout-plan.html','measurements':'layout-metrics.js','note':'Exact source outlines except two documented shared-footprint subdivisions. Source road widths are estimates in world metres. Additional corner and rear buildings checked against user 2GIS views; their heights and facade details remain approximate.'}
manifest['hotel']['runtimeRenderer'] = 'cozy-alexandrovsky.json / cozy-alexandrovsky-sw.json'
manifest['hotel']['runtimeNote'] = 'Blender model rendered in isolated background process with low-poly inspired matte materials; original WebPs retained.'
manifest['environment']['squareRenderer'] = 'cozy-monument and cozy-fountain WebP views baked from scripts/blender/render-cozy-square.py; art.js paving and planting'
manifest['environment']['cozyReferences'] = ['cozy-monument.json','cozy-monument-sw.json','cozy-fountain.json','cozy-fountain-sw.json']
manifest['environment']['cozySquareBuildings'] = {'views':[f'cozy-{name}{suffix}.json' for name in ('theatre','officers','annex','mira26','mira28','mira30','mira32','mira34','mira36','mira38','mira40','mira42','mira44','mira46','mira48','mira50','mira52','mira54','mira55','mira31','mira33','mira35','mira37','mira39','mira41','mira43','mira45','mira47','mira49','mira51','mira53') for suffix in ('','-sw')], 'generator':'scripts/blender/render-cozy-square-facades.py', 'note':'Stylised original geometry derived from existing footprints and facade data; side elevations and the Officers House restoration are approximate. Custom facade settings use the procedural renderer.'}
manifest['environment']['cozyPeopleProps'] = {'catalog':'cozy-people-props.json','generator':'scripts/blender/render-cozy-people-props.py','note':'Original low-poly models rendered for both views; the tram and ground remain procedural.'}
manifest['environment']['cozyPeopleProps']['note'] = 'Original low-poly models rendered for both views; ground remains procedural.'
manifest['environment']['cozyTram'] = {'catalog':'cozy-tram.json','generator':'scripts/blender/render-cozy-tram.py','note':'Original low-poly 71-412 interpretation rendered for both views and five door states; see tram-sources.json.'}
manifest['environment']['cozyEnvironment'] = {'catalogs':['cozy-context.json','cozy-flowers.json'],'generators':['scripts/blender/render-cozy-context.py','scripts/blender/render-cozy-flowers.py'],'note':'Original models on existing mapped footprints; context facades and road marking details are approximate. Ground uses projected Canvas art.'}
(OUT / 'asset-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(f"Canvas hotel: {manifest['hotel']['bytes']} bytes; {len(buildings)} main + {len(context_buildings)} context footprints prepared.")

# Shared, local street reference for ground rendering, tram and minimap.
features={f['id']:f for f in district['features']}
def local(points):
    return [[round(x+108,3),round(y+672,3)] for x,y in points]
street={'rails':[{'osmId':id,'points':local(features[id]['geometry']['coordinates'])} for id in ['way/120275226','way/262055403']],
 'parks':[{'osmId':id,'polygon':local(features[id]['geometry']['coordinates'][0][:-1])} for id in ['way/122975609','way/122975610','way/122975611']],
 'promenade':{'osmId':'way/179293470','points':local(features['way/179293470']['geometry']['coordinates'])},
 'square':{'osmId':'way/165503848','polygon':local(features['way/165503848']['geometry']['coordinates'][0][:-1])},
 'fountainWalk':{'osmId':'way/178603329','points':local(features['way/178603329']['geometry']['coordinates'])},
 'crossPaths':[{'osmId':id,'points':local(features[id]['geometry']['coordinates'])} for id in ['way/1303664074','way/1303664075','way/1303664076','way/1303664077','way/1303664078','way/635779728','way/635779729','way/502887663']],
 'crossStreets':[{'osmId':id,'name':features[id].get('name',''),'points':local(features[id]['geometry']['coordinates']),
                 'width':features[id]['width']['meters'],'widthMethod':features[id]['width']['method'],'widthAssumed':features[id]['width']['assumed']}
                for id in ['way/239439289','way/1418325306','way/178257761','way/1420950054',
                           'way/769775909','way/35078470','way/181051229','way/181050999','way/35078471',
                           'way/91619735','way/91619737','way/91619736','way/1303664493',
                           'way/35078686','way/35073256','way/35079755']]}
(OUT/'avenue-data.js').write_text('// Generated from the local OSM snapshot by prepare-isometric2d.py. ODbL-1.0.\nexport const STREET_DATA='+json.dumps(street,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf-8')
