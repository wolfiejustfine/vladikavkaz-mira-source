"""Render standalone low-poly landmark sprites in both game camera views.
Run in background Blender only; no changes to the artist's .blend files.
"""
import bpy, json, math
from pathlib import Path
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
if not bpy.app.background: raise RuntimeError('Use background Blender')
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'artifacts/cozy-square-3d';OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene
scene.render.engine='BLENDER_EEVEE';scene.render.resolution_x=832;scene.render.resolution_y=832;scene.render.resolution_percentage=100
scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
scene.view_settings.view_transform='Standard';scene.view_settings.look='None';scene.world.color=(.55,.59,.6)
scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.7,.76,.81,1);scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.8
sun_data=bpy.data.lights.new('soft sun','SUN');sun_data.energy=2.2;sun_data.angle=.35
sun=bpy.data.objects.new('soft sun',sun_data);scene.collection.objects.link(sun);sun.rotation_euler=(.55,-.48,-.55)
cam_data=bpy.data.cameras.new('isometric');cam_data.type='ORTHO';cam_data.ortho_scale=26
camera=bpy.data.objects.new('isometric',cam_data);scene.collection.objects.link(camera);scene.camera=camera

def material(name,color):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True
 shader=m.node_tree.nodes.get('Principled BSDF');shader.inputs['Base Color'].default_value=(*color,1);shader.inputs['Roughness'].default_value=.78;return m
stone=material('stone',(.53,.59,.57));lightstone=material('light stone',(.75,.78,.72));dark=material('dark granite',(.18,.24,.26));bronze=material('bronze',(.23,.34,.30));water=material('water',(.19,.62,.73));rim=material('sandstone',(.73,.51,.43));white=material('water jets',(.72,.91,.94));
def box(name,location,dimensions,mat):
 bpy.ops.mesh.primitive_cube_add(size=1,location=location);o=bpy.context.object;o.name=name;o.dimensions=dimensions;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);o.data.materials.append(mat);return o
def cylinder(name,radius,depth,z,mat,vertices=12,x=0,y=0):
 bpy.ops.mesh.primitive_cylinder_add(vertices=vertices,radius=radius,depth=depth,location=(x,y,z));o=bpy.context.object;o.name=name;o.data.materials.append(mat);return o
def ico(name,location,scale,mat):
 bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=1,location=location);o=bpy.context.object;o.name=name;o.scale=scale;o.data.materials.append(mat);return o
def bar(name,a,b,r,mat):
 v=Vector(b)-Vector(a);o=cylinder(name,r,v.length,0,mat,6);o.location=(Vector(a)+Vector(b))/2;o.rotation_euler=v.to_track_quat('Z','Y').to_euler();return o
def monument():
 for i in range(4):box('platform',(0,0,.075+i*.15),(10.5-i*.65,8.6-i*.65,.15),lightstone if i%2 else stone)
 box('plinth',(0,0,.72),(4.45,4.2,.24),dark)
 cylinder('pedestal base',1.85,.35,1.0,dark,16);cylinder('pedestal ring',1.55,.28,1.32,stone,16)
 cylinder('pedestal shaft',1.24,3.12,3.02,dark,16);cylinder('capital',1.5,.25,4.71,stone,16);cylinder('capital upper',1.38,.32,5.0,dark,16)
 box('coat',(0,0,6.4),(.8,.95,2.25),bronze);box('left leg',(-.22,0,5.6),(.26,.36,.6),dark);box('right leg',(.22,0,5.6),(.26,.36,.6),dark)
 ico('head',(0,0,7.95),(.29,.29,.4),bronze);bar('left arm',(-.42,0,7.2),(-.48,0,6.4),.12,bronze);bar('right arm',(.42,0,7.2),(.13,-.05,6.85),.12,bronze)
 return 5

def fountain():
 cylinder('basin wall',4.1,.5,.25,rim,24);cylinder('water surface',3.8,.06,.52,water,24)
 for i in range(24):
  a=i*math.tau/24;b=(i+1)*math.tau/24;bar('coping',(4*math.cos(a),4*math.sin(a),.56),(4*math.cos(b),4*math.sin(b),.56),.08,lightstone)
 cylinder('pedestal',1.4,.3,.7,rim);cylinder('pedestal slope',.95,.55,1.1,lightstone);cylinder('stem',.42,1.4,2.05,bronze)
 cylinder('bowl',.95,.35,2.82,bronze);cylinder('bowl water',.83,.06,3.03,water)
 for i in range(8):
  a=i*math.tau/8;bar('jet',(math.cos(a)*.8,math.sin(a)*.8,3.08),(math.cos(a)*2.9,math.sin(a)*2.9,.67),.045,white)
  ico('spout',(math.cos(a)*3,math.sin(a)*3,.65),(.22,.22,.22),bronze)
 box('dancer body',(0,0,3.88),(.5,.4,1.4),bronze);ico('dancer head',(0,0,4.82),(.23,.23,.29),bronze)
 bar('raised arm',(.25,0,4.25),(.55,0,5.35),.1,bronze);bar('raised leg',(.15,0,3.6),(.82,0,3.9),.11,bronze)
 return 3
for name,build in [('monument',monument),('fountain',fountain)]:
 before=set(scene.objects);height=build()
 for suffix,sign in [('',1),('-sw',-1)]:
  target=Vector((0,0,height));camera.location=target+Vector((sign*80,-80,math.sqrt(2)*80*math.tan(math.pi/6)));camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler();bpy.context.view_layer.update()
  anchor=world_to_camera_view(scene,camera,Vector((0,0,0)))
  (OUT/(name+suffix+'.json')).write_text(json.dumps({'asset':name,'pixelsPerMeter':32,'anchor':[anchor.x*832,(1-anchor.y)*832],'view':sign,'source':'scripts/blender/render-cozy-square.py'},indent=2),encoding='utf-8')
  scene.render.filepath=str(OUT/(name+suffix+'.png'));bpy.ops.render.render(write_still=True)
 for obj in set(scene.objects)-before:bpy.data.objects.remove(obj,do_unlink=True)
