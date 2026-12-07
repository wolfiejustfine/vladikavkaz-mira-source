"""Render stylised background buildings from existing mapped footprints."""
import bpy,json,math,sys
from pathlib import Path
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
if not bpy.app.background: raise RuntimeError('Use background Blender')
root=Path(__file__).resolve().parents[2]; out=root/'artifacts/cozy-context'
data=json.loads((out/'geometry.json').read_text(encoding='utf8'))
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene; scene.render.engine='BLENDER_EEVEE'; scene.render.resolution_x=1024; scene.render.resolution_y=1024; scene.render.resolution_percentage=100
scene.render.film_transparent=True; scene.render.image_settings.file_format='PNG'; scene.render.image_settings.color_mode='RGBA'
scene.view_settings.view_transform='Standard';scene.view_settings.look='None';scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.7,.76,.81,1);scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.8
sd=bpy.data.lights.new('soft sun','SUN');sd.energy=2.2;sd.angle=.32;sun=bpy.data.objects.new('soft sun',sd);scene.collection.objects.link(sun);sun.rotation_euler=(.55,-.48,-.55)
cd=bpy.data.cameras.new('isometric');cd.type='ORTHO';cam=bpy.data.objects.new('isometric',cd);scene.collection.objects.link(cam);scene.camera=cam
def material(name,c):
 m=bpy.data.materials.new(name);m.diffuse_color=(*c,1);m.use_nodes=True;s=m.node_tree.nodes.get('Principled BSDF');s.inputs['Base Color'].default_value=(*c,1);s.inputs['Roughness'].default_value=.8;return m
walls=[material('warm ivory',(.73,.69,.61)),material('pale sage',(.57,.64,.55)),material('warm beige',(.68,.60,.51)),material('dusty rose',(.69,.57,.54)),material('soft blue',(.60,.67,.66))]
trim=material('limestone trim',(.88,.85,.75));roof=material('muted green roof',(.34,.43,.41));glass=material('blue glazing',(.18,.36,.40));dark=material('door',(.16,.27,.27))
cube_meshes={}
def box(name,p,d,m,angle=0):
 # Reuse one unit cube per material: bpy.ops per window scales quadratically
 # as buildings become more complex and would make batch rendering very slow.
 if m.name not in cube_meshes:
  mesh=bpy.data.meshes.new('unit cube '+m.name);mesh.from_pydata([(-.5,-.5,-.5),(.5,-.5,-.5),(.5,.5,-.5),(-.5,.5,-.5),(-.5,-.5,.5),(.5,-.5,.5),(.5,.5,.5),(-.5,.5,.5)],[],[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]);mesh.materials.append(m);cube_meshes[m.name]=mesh
 o=bpy.data.objects.new(name,cube_meshes[m.name]);scene.collection.objects.link(o);o.location=p;o.scale=d;o.rotation_euler.z=angle
def extrusion(poly,h,mat):
 n=len(poly);verts=[(x,y,z) for z in (0,h) for x,y in poly];faces=[tuple(reversed(range(n))),tuple(range(n,n*2))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
 mesh=bpy.data.meshes.new('footprint');mesh.from_pydata(verts,[],faces);mesh.update();o=bpy.data.objects.new('mapped footprint',mesh);scene.collection.objects.link(o);o.data.materials.append(mat);return o
def building(b):
 poly=b['polygon'];h=b['elevation']['cornice'];floors=b['elevation']['storeys'];extrusion(poly,h,walls[b['index']%len(walls)])
 cap=extrusion(poly,.18,roof);cap.location.z=h
 signed=sum(poly[i][0]*poly[(i+1)%len(poly)][1]-poly[(i+1)%len(poly)][0]*poly[i][1] for i in range(len(poly)))
 for i,a in enumerate(poly):
  q=poly[(i+1)%len(poly)];dx=q[0]-a[0];dy=q[1]-a[1];length=math.hypot(dx,dy)
  if length<3.3: continue
  ux=dx/length;uy=dy/length;nx=uy if signed>0 else -uy;ny=-ux if signed>0 else ux;angle=math.atan2(uy,ux)
  def part(name,u,z,w,ht,depth,mat,offset):
   box(name,(a[0]+ux*u+nx*offset,a[1]+uy*u+ny*offset,z),(w,depth,ht),mat,angle)
  part('cornice',length/2,h-.12,length,.3,.24,trim,.12)
  step=h/floors;count=max(1,int(length/3.5));width=min(1.55,length/count*.46)
  for f in range(floors):
   z=(f+.5)*step+.12;wh=min(step*.60,2.2)
   for j in range(count):
    u=(j+.5)*length/count
    part('window surround',u,z,width+.24,wh+.22,.10,trim,.055)
    part('window glass',u,z,width,wh,.10,glass,.12)
    part('window divider',u,z,.05,wh,.09,trim,.18)
    part('sill',u,z-wh/2-.13,width+.34,.12,.25,trim,.16)
  if length>9:
   part('entrance frame',length/2,1.25,1.6,2.45,.14,trim,.14);part('entrance',length/2,1.2,1.25,2.25,.12,dark,.24)
for b in data:
 if '--resume' in sys.argv and all((out/(b['id']+suffix+'.png')).exists() and (out/(b['id']+suffix+'.json')).exists() for suffix in ('','-sw')):continue
 before=set(scene.objects);building(b)
 reflect=bpy.data.objects.new('game south to Blender north',None);scene.collection.objects.link(reflect);reflect.scale.y=-1
 for o in set(scene.objects)-before-{reflect}:o.parent=reflect
 pts=b['polygon'];h=b['elevation']['cornice'];spanx=max(p[0] for p in pts)-min(p[0] for p in pts);spany=max(p[1] for p in pts)-min(p[1] for p in pts)
 scale=max(45,(spanx+spany)*.82+h+8);cd.ortho_scale=scale
 for suffix,sign in [('',1),('-sw',-1)]:
  target=Vector((0,0,h/2));cam.location=target+Vector((sign*80,-80,math.sqrt(2)*80*math.tan(math.pi/6)));cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();bpy.context.view_layer.update()
  a=world_to_camera_view(scene,cam,Vector((0,0,0)));stem=b['id']+suffix
  meta={'id':b['id'],'origin':b['origin'],'sourceFootprint':b['polygon'],'elevation':b['elevation'],'view':sign,'pixelsPerMeter':1024/scale,'anchor':[a.x*1024,(1-a.y)*1024]}
  (out/(stem+'.json')).write_text(json.dumps(meta),encoding='utf8');scene.render.filepath=str(out/(stem+'.png'));bpy.ops.render.render(write_still=True)
 for o in set(scene.objects)-before:bpy.data.objects.remove(o,do_unlink=True)
