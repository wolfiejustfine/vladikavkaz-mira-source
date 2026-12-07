"""Original low-poly car 485 interpretation, rendered in both views and door states.

Game-space x points east and y south. A parent reflects y for Blender's camera.
Run only in background Blender; no existing .blend is modified.
"""
import bpy, math, json
from pathlib import Path
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

if not bpy.app.background: raise RuntimeError('Use background Blender')
root=Path(__file__).resolve().parents[2]; out=root/'artifacts/cozy-tram-3d'; out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene; scene.render.engine='BLENDER_WORKBENCH'; scene.display.shading.light='STUDIO'; scene.display.shading.color_type='MATERIAL'
scene.display.shading.show_shadows=True; scene.display.shading.show_cavity=True; scene.display.shading.cavity_type='BOTH'
scene.render.film_transparent=True; scene.render.image_settings.file_format='PNG'; scene.render.image_settings.color_mode='RGBA'
scene.render.resolution_x=640; scene.render.resolution_y=640; scene.render.resolution_percentage=100
camera_data=bpy.data.cameras.new('isometric'); camera_data.type='ORTHO'; camera_data.ortho_scale=24
camera=bpy.data.objects.new('isometric',camera_data); scene.collection.objects.link(camera); scene.camera=camera
def mat(name,color):
 m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); return m
blue=mat('blue enamel',(.23,.46,.76)); blue_light=mat('blue panel',(.29,.50,.72)); red=mat('red stripe',(.95,.27,.22)); cream=mat('cream roof',(.92,.94,.85)); glass=mat('teal windows',(.36,.59,.63)); reflection=mat('window reflection',(.64,.77,.74)); dark=mat('underframe',(.18,.26,.27)); rubber=mat('wheel',(.10,.13,.13)); metal=mat('metal',(.58,.66,.62)); warm=mat('headlamps',(.95,.84,.53))
def box(name,loc,dim,material):
 bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=name; o.dimensions=dim; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); o.data.materials.append(material); return o
def bar(name,a,b,r,material):
 v=Vector(b)-Vector(a); bpy.ops.mesh.primitive_cylinder_add(vertices=6,radius=r,depth=v.length,location=(Vector(a)+Vector(b))/2); o=bpy.context.object;o.name=name; o.rotation_euler=v.to_track_quat('Z','Y').to_euler(); o.data.materials.append(material); return o
def wheel(x,y):
 bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.37,depth=.14,location=(x,y,.40),rotation=(0,math.pi/2,0)); bpy.context.object.data.materials.append(rubber)
 bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=.17,depth=.155,location=(x,y,.40),rotation=(0,math.pi/2,0)); bpy.context.object.data.materials.append(metal)
def build(doors):
 box('underframe',(0,0,.46),(2.15,15.8,.40),dark)
 for y in (-5.8,-4.6,4.6,5.8):
  for x in (-1.03,1.03): wheel(x,y)
 box('lower body',(0,0,.94),(2.48,15.6,.88),blue)
 box('interior',(0,0,2.01),(2.3,15.55,1.45),dark)
 box('red stripe',(0,0,1.02),(2.52,15.62,.16),red)
 box('upper frame',(0,0,2.95),(2.5,15.6,.24),blue)
 for side in (-1,1):
  x=side*1.255
  for i in range(10):
   y=-7.1+i*1.55
   if side==-1 and any(abs(y-d)<1.05 for d in (-5.35,0,5.2)): continue
   box('window',(x,y,2.14),(.045,1.36,1.35),glass)
   box('light in glass',(x+side*.027,y-.34,2.15),(.018,.12,1.14),reflection)
   box('window divider',(x+side*.028,y+.65,2.14),(.035,.06,1.38),cream)
  if side==-1:
   for y in (-5.35,0,5.2):
    box('doorway',(x,y,1.75),(.06,1.56,2.4),dark)
    box('door step',(x-.04,y,.58),(.14,1.5,.12),cream)
    for s in (-1,1):
     yy=y+s*(.38+.57*doors)
     box('sliding door',(x-.06,yy,1.74),(.07,.71,2.37),blue)
     box('door window',(x-.105,yy,2.08),(.025,.55,1.33),glass)
     box('door trim',(x-.125,yy,1.48),(.025,.55,.07),cream)
 # Front (+y), rear and glazing.
 for s in (-1,1):
  box('end wall',(0,s*7.81,1.92),(2.43,.08,2.12),blue)
  box('cab glass',(0,s*7.87,2.18),(1.98,.04,1.27),glass)
  box('windscreen separator',(0,s*7.9,2.18),(.05,.035,1.27),cream)
  for x in (-.8,.8): box('lamp',(x,s*7.89,.84),(.22,.08,.22),warm if s==1 else red)
 box('roof',(0,0,3.14),(2.6,15.8,.25),cream)
 box('roof vent',(0,-1.8,3.38),(1.45,2.3,.25),metal)
 box('roof housing',(0,4.0,3.36),(1.15,1.3,.23),cream)
 for x in (-.37,.37):
  pts=[(x,-2.4,3.5),(x,-4.1,4.35),(x,-2.2,5.15),(x,-.5,4.35),(x,-2.4,3.5)]
  for a,b in zip(pts,pts[1:]): bar('pantograph',a,b,.055,red)
 bar('contact shoe',(-.8,-2.2,5.2),(.8,-2.2,5.2),.07,dark)

for door in range(5):
 for direction in (-1,1):
  before=set(scene.objects); build(door/4)
  # Turn the car around in game space, then convert game south to Blender north.
  turn=bpy.data.objects.new('direction',None); scene.collection.objects.link(turn); turn.rotation_euler.z=0 if direction==1 else math.pi
  reflect=bpy.data.objects.new('south-to-north',None);scene.collection.objects.link(reflect);reflect.scale.y=-1;turn.parent=reflect
  for obj in set(scene.objects)-before-{turn,reflect}: obj.parent=turn
  for suffix,sign in [('',1),('-sw',-1)]:
   target=Vector((0,0,2.2)); camera.location=target+Vector((sign*80,-80,math.sqrt(2)*80*math.tan(math.pi/6)));camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler();bpy.context.view_layer.update()
   anchor=world_to_camera_view(scene,camera,Vector((0,0,0)));stem=f'tram-{direction}-{door}{suffix}'
   (out/(stem+'.json')).write_text(json.dumps({'anchor':[anchor.x*640,(1-anchor.y)*640],'pixelsPerMeter':640/24,'view':sign,'direction':direction,'door':door,'baseYaw':0}),encoding='utf8')
   scene.render.filepath=str(out/(stem+'.png'));bpy.ops.render.render(write_still=True)
  for obj in set(scene.objects)-before: bpy.data.objects.remove(obj,do_unlink=True)
