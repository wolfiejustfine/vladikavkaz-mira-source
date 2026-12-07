"""Author and render game-scaled low-poly people and props; run in background Blender."""
import bpy, math, json
from pathlib import Path
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

if not bpy.app.background: raise RuntimeError('Use background Blender')
root=Path(__file__).resolve().parents[2]
out=root/'artifacts/cozy-people-props'; out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene
scene.render.engine='BLENDER_WORKBENCH'; scene.display.shading.light='STUDIO'; scene.display.shading.color_type='MATERIAL'
scene.display.shading.show_shadows=True; scene.display.shading.show_cavity=True
scene.display.shading.cavity_type='BOTH'; scene.render.film_transparent=True
scene.render.image_settings.file_format='PNG'; scene.render.image_settings.color_mode='RGBA'
scene.render.resolution_x=256; scene.render.resolution_y=256; scene.render.resolution_percentage=100
camdata=bpy.data.cameras.new('camera'); camdata.type='ORTHO'
cam=bpy.data.objects.new('camera',camdata); scene.collection.objects.link(cam); scene.camera=cam
def mat(name,color):
 m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); return m
green=mat('leaf',(.25,.60,.31)); green2=mat('leaf light',(.42,.70,.37)); pine=mat('pine',(.18,.49,.32)); bark=mat('bark',(.42,.29,.19)); white=mat('white',(.88,.87,.77)); metal=mat('iron',(.19,.29,.25)); gold=mat('wood',(.72,.45,.24)); glass=mat('sign blue',(.23,.43,.52)); skin=mat('skin',(.83,.60,.42)); hair=mat('hair',(.19,.17,.13)); jacket=mat('recolor jacket',(.95,.025,.025)); pants=mat('trousers',(.16,.25,.27)); black=mat('shoes',(.17,.20,.19))
def box(pos,dim,m):
 bpy.ops.mesh.primitive_cube_add(size=1,location=pos); o=bpy.context.object; o.dimensions=dim; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); o.data.materials.append(m); return o
def ico(pos,scale,m):
 bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=1,location=pos); o=bpy.context.object; o.scale=scale; o.data.materials.append(m); return o
def cyl(pos,r,depth,m,n=8):
 bpy.ops.mesh.primitive_cylinder_add(vertices=n,radius=r,depth=depth,location=pos); o=bpy.context.object; o.data.materials.append(m); return o
def cone(pos,r,depth,m):
 bpy.ops.mesh.primitive_cone_add(vertices=8,radius1=r,radius2=.12,depth=depth,location=pos); bpy.context.object.data.materials.append(m)
def person(step):
 for side in (-1,1):
  box((side*.18,side*step*.2,.45),(.24,.28,.8),pants); box((side*.18,side*step*.2-.06,.1),(.27,.39,.16),black)
  box((side*.43,-side*step*.12,1.34),(.18,.23,.66),jacket); ico((side*.43,-side*step*.12,1.0),(.1,.1,.1),skin)
 box((0,0,1.28),(.72,.4,.83),jacket); ico((0,0,1.94),(.31,.28,.34),skin); ico((0,0,2.19),(.32,.29,.19),hair)
 # a small backpack makes the player silhouette easy to read
 box((0,.27,1.4),(.46,.16,.52),metal)
def tree():
 cyl((0,0,2.8),.20,5.6,bark); cyl((0,0,.65),.21,1.3,white)
 for x,y,z,s in [(0,0,6.9,2),(-1,0,6.3,1.3),(1,.3,6.6,1.4),(0,-.9,7,1.3),(.3,.6,8,1.35)]: ico((x,y,z),(s,s*.85,s*.8),green if x<=0 else green2)
def fir():
 cyl((0,0,3.7),.22,7.4,bark)
 for i in range(4): cone((0,0,2.6+i*1.5),2.6-i*.47,3.4,pine if i%2 else green)
def shrub():
 box((0,0,.1),(.85,.85,.2),white); ico((0,0,.53),(.45,.45,.47),green)
def hedge():
 box((0,0,.12),(6.1,.8,.24),white); box((0,0,.62),(6,.65,.8),green)
def bench():
 for x in (-.95,.95):
  for y in (-.25,.25): box((x,y,.27),(.09,.09,.54),metal)
  box((x,.28,.69),(.09,.09,.95),metal)
 for y in (-.22,0,.22): box((0,y,.55),(2.5,.16,.09),gold)
 for z in (.75,1,1.2): box((0,.29,z),(2.5,.09,.14),gold)
def lamp():
 box((0,0,.18),(.5,.5,.36),metal); cyl((0,0,2.9),.09,5.2,metal)
 box((0,0,5.6),(.46,.46,.65),white); box((0,0,5.98),(.58,.58,.12),metal); cone((0,0,6.2),.37,.35,metal)
def stop():
 cyl((0,0,1.65),.07,3.3,metal); box((0,0,3.05),(.85,.1,.85),glass); box((0,-.06,3.05),(.56,.04,.45),white)
 box((0,0,2.35),(2.1,.12,.32),white)
def render(name,fn,scale,target,rotation=0):
 before=set(scene.objects); fn()
 for o in set(scene.objects)-before:
  o.location=Vector((math.cos(rotation)*o.location.x-math.sin(rotation)*o.location.y,math.sin(rotation)*o.location.x+math.cos(rotation)*o.location.y,o.location.z)); o.rotation_euler.z+=rotation
 for suffix,sign in [('',1),('-sw',-1)]:
  camdata.ortho_scale=scale; t=Vector((0,0,target)); cam.location=t+Vector((sign*80,-80,math.sqrt(2)*80*math.tan(math.pi/6))); cam.rotation_euler=(t-cam.location).to_track_quat('-Z','Y').to_euler(); bpy.context.view_layer.update()
  a=world_to_camera_view(scene,cam,Vector((0,0,0))); stem=name+suffix
  (out/(stem+'.json')).write_text(json.dumps({'anchor':[a.x*256,(1-a.y)*256],'pixelsPerMeter':256/scale,'view':sign}),encoding='utf8')
  scene.render.filepath=str(out/(stem+'.png')); bpy.ops.render.render(write_still=True)
 for o in set(scene.objects)-before: bpy.data.objects.remove(o,do_unlink=True)
for name,fn,scale,target in [('tree',tree,13,4),('pine',fir,13,4),('shrub',shrub,3,1),('hedge',hedge,9,1),('bench',bench,4,1),('lamp',lamp,9,3),('stop',stop,5,2),('person-idle',lambda:person(0),4,1.2),('person-left',lambda:person(-1),4,1.2),('person-right',lambda:person(1),4,1.2)]: render(name,fn,scale,target)
for n in (1,2,3): render('bench-'+str(n),bench,4,1,n*math.pi/2)
render('hedge-1',hedge,9,1,math.pi/2)
