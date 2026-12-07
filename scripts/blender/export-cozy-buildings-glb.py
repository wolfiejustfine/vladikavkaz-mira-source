"""Export the already-authored cozy facades as separate real-time GLBs.

Generate geometry.json with scripts/export-cozy-facade-geometry.mjs first.
Run in a background Blender; the existing sprite exports and .blend remain untouched.
"""
import bpy, sys, json, math
from pathlib import Path

if not bpy.app.background: raise RuntimeError('Use background Blender')
root=Path(__file__).resolve().parents[2]
src=root/'scripts/blender/render-cozy-square-facades.py'
source=src.read_text(encoding='utf8').split('\nfor id in (',1)[0]
ns={'__file__':str(src),'__name__':'cozy_facade_export'}
exec(compile(source,str(src),'exec'),ns)
data=ns['data'];scene=bpy.context.scene
out=root/'public/cozy-3d/buildings';out.mkdir(parents=True,exist_ok=True)

# Create shared unit meshes instead of repeatedly invoking bpy.ops per window.
cube_meshes={}
def box(name,pos,dims,material,angle=0):
 if material.name not in cube_meshes:
  mesh=bpy.data.meshes.new('cozy cube '+material.name)
  mesh.from_pydata([(-.5,-.5,-.5),(.5,-.5,-.5),(.5,.5,-.5),(-.5,.5,-.5),(-.5,-.5,.5),(.5,-.5,.5),(.5,.5,.5),(-.5,.5,.5)],[],[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
  mesh.materials.append(material);cube_meshes[material.name]=mesh
 obj=bpy.data.objects.new(name,cube_meshes[material.name]);scene.collection.objects.link(obj);obj.location=pos;obj.scale=dims;obj.rotation_euler.z=angle;return obj
ns['box']=box

requested=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
ids=requested if requested else list(data)
manifest={}
for ident in ids:
 if ident not in data: raise RuntimeError('Unknown facade '+ident)
 before=set(scene.objects);ns['build'](ident);raw=list(set(scene.objects)-before)
 # Merge by material to avoid hundreds of draw calls per building. Copy shared
 # primitive meshes before joining so subsequent buildings remain independent.
 groups={};objects=[]
 for obj in raw:
  if obj.type!='MESH' or len(obj.data.materials)!=1:objects.append(obj);continue
  obj.data=obj.data.copy();groups.setdefault(obj.data.materials[0].name,[]).append(obj)
 for group in groups.values():
  bpy.ops.object.select_all(action='DESELECT')
  for obj in group:obj.select_set(True)
  bpy.context.view_layer.objects.active=group[0]
  if len(group)>1:bpy.ops.object.join()
  objects.append(group[0])
 # Their generated coordinates use east/south; reflect south to Blender north.
 # Blender glTF's standard Y-up export then maps north to negative game Z.
 parent=bpy.data.objects.new('cozy_'+ident,None);scene.collection.objects.link(parent);parent.scale.y=-1
 for obj in objects: obj.parent=parent
 bpy.ops.object.select_all(action='DESELECT');parent.select_set(True)
 for obj in objects: obj.select_set(True)
 bpy.context.view_layer.objects.active=parent
 path=out/(ident+'.glb')
 bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_apply=True,export_yup=True)
 manifest[ident]={'file':path.name,'origin':data[ident]['origin'],'volumes':data[ident]['volumes'],'config':data[ident]['config']}
 for obj in objects+[parent]:bpy.data.objects.remove(obj,do_unlink=True)
 print('EXPORTED',ident,flush=True)
(out/'manifest.json').write_text(json.dumps({'source':'scripts/blender/render-cozy-square-facades.py','buildings':manifest},indent=2),encoding='utf8')
