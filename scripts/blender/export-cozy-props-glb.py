"""Export original cozy props, landmarks and tram door states as GLB meshes."""
import bpy,sys,json
from pathlib import Path
if not bpy.app.background:raise RuntimeError('Use background Blender')
root=Path(__file__).resolve().parents[2];out=root/'public/cozy-3d/props';out.mkdir(parents=True,exist_ok=True)
kind=(sys.argv[sys.argv.index('--')+1:] or ['props'])[0] if '--' in sys.argv else 'props'
sources={
 'props':('render-cozy-people-props.py','\nfor name,fn,scale,target in'),
 'landmarks':('render-cozy-square.py','\nfor name,build in'),
 'tram':('render-cozy-tram.py','\nfor door in range(5):'),
 'context':('render-cozy-context.py','\nfor b in data:'),
}
if kind not in sources:raise RuntimeError('Unknown family '+kind)
filename,marker=sources[kind];path=root/'scripts/blender'/filename
source=path.read_text(encoding='utf8').split(marker,1)[0]
ns={'__file__':str(path),'__name__':'cozy_model_export'};exec(compile(source,str(path),'exec'),ns)
scene=bpy.context.scene
# Workbench-only authoring uses diffuse_color without nodes. glTF needs an
# explicit PBR shader or Blender exports those objects as uncoloured white.
for material in bpy.data.materials:
 if kind in ('props','tram'):
  color=tuple(material.diffuse_color);material.use_nodes=True
  shader=material.node_tree.nodes.get('Principled BSDF')
  shader.inputs['Base Color'].default_value=color;shader.inputs['Roughness'].default_value=.8
if kind=='props':
 jobs=[(n,ns[n]) for n in ('tree','fir','shrub','hedge','bench','lamp','stop')]+[(f'person-{n}',lambda step=step:ns['person'](step)) for n,step in [('idle',0),('left',-1),('right',1)]]
elif kind=='landmarks':jobs=[(n,ns[n]) for n in ('monument','fountain')]
elif kind=='tram':jobs=[(f'tram-{i}',lambda i=i:ns['build'](i/4)) for i in range(5)]
else:
 out=root/'public/cozy-3d/buildings';out.mkdir(parents=True,exist_ok=True)
 jobs=[(b['id'],lambda b=b:ns['building'](b)) for b in ns['data']]
manifest={}
for name,fn in jobs:
 before=set(scene.objects);fn();raw=list(set(scene.objects)-before);groups={};objects=[]
 for obj in raw:
  if obj.type!='MESH' or len(obj.data.materials)!=1:objects.append(obj);continue
  obj.data=obj.data.copy();groups.setdefault(obj.data.materials[0].name,[]).append(obj)
 for group in groups.values():
  bpy.ops.object.select_all(action='DESELECT')
  for obj in group:obj.select_set(True)
  bpy.context.view_layer.objects.active=group[0]
  if len(group)>1:bpy.ops.object.join()
  objects.append(group[0])
 parent=bpy.data.objects.new('cozy_'+name,None);scene.collection.objects.link(parent);parent.scale.y=-1
 for obj in objects:obj.parent=parent
 bpy.ops.object.select_all(action='DESELECT');parent.select_set(True)
 for obj in objects:obj.select_set(True)
 bpy.context.view_layer.objects.active=parent;target=out/(name+'.glb')
 bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB',use_selection=True,export_apply=True,export_yup=True)
 manifest[name]={'file':target.name,'source':filename}
 if kind=='context':manifest[name].update(next({k:b[k] for k in ('origin','polygon','elevation')} for b in ns['data'] if b['id']==name))
 for obj in objects+[parent]:bpy.data.objects.remove(obj,do_unlink=True)
 print('EXPORTED',name,flush=True)
(out/(kind+'-manifest.json')).write_text(json.dumps(manifest,indent=2),encoding='utf8')
