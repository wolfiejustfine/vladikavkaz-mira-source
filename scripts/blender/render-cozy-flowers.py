"""Render reusable low-poly flower clusters for the mapped flowerbeds."""
import bpy,math,json
from pathlib import Path
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
if not bpy.app.background:raise RuntimeError('Use background Blender')
root=Path(__file__).resolve().parents[2];out=root/'artifacts/cozy-flowers';out.mkdir(parents=True,exist_ok=True)
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene;scene.render.engine='BLENDER_WORKBENCH';scene.display.shading.light='STUDIO';scene.display.shading.color_type='MATERIAL';scene.display.shading.show_cavity=True
scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA';scene.render.resolution_x=192;scene.render.resolution_y=192;scene.render.resolution_percentage=100
cd=bpy.data.cameras.new('isometric');cd.type='ORTHO';cd.ortho_scale=2.8;cam=bpy.data.objects.new('isometric',cd);scene.collection.objects.link(cam);scene.camera=cam
def mat(name,c):
 m=bpy.data.materials.new(name);m.diffuse_color=(*c,1);return m
leaf=mat('leaf',(.24,.55,.25));palettes=[(.93,.36,.25),(.98,.69,.24),(.96,.84,.55),(.85,.37,.49)]
flowers=[mat('petals '+str(i),c) for i,c in enumerate(palettes)];center=mat('flower centres',(1,.82,.29))
def ico(pos,scale,m):
 bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=1,location=pos);o=bpy.context.object;o.scale=scale;o.data.materials.append(m)
def stem(x,y,z):
 bpy.ops.mesh.primitive_cylinder_add(vertices=5,radius=.035,depth=z,location=(x,y,z/2));bpy.context.object.data.materials.append(leaf)
for variant in range(4):
 before=set(scene.objects)
 for i,(x,y,h) in enumerate([(-.31,-.16,.40),(.12,-.23,.48),(.33,.18,.37),(-.18,.24,.44)]):
  stem(x,y,h);ico((x+.09,y,h*.45),(.15,.08,.05),leaf)
  for j in range(5):
   a=j*math.tau/5;ico((x+math.cos(a)*.105,y+math.sin(a)*.105,h),(.11,.11,.07),flowers[(variant+i%2)%4])
  ico((x,y,h+.035),(.075,.075,.05),center)
 for suffix,sign in [('',1),('-sw',-1)]:
  target=Vector((0,0,.32));cam.location=target+Vector((sign*80,-80,math.sqrt(2)*80*math.tan(math.pi/6)));cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler();bpy.context.view_layer.update()
  a=world_to_camera_view(scene,cam,Vector((0,0,0)));stemname=f'flower-{variant}{suffix}'
  (out/(stemname+'.json')).write_text(json.dumps({'anchor':[a.x*192,(1-a.y)*192],'pixelsPerMeter':192/2.8,'view':sign,'variant':variant}),encoding='utf8');scene.render.filepath=str(out/(stemname+'.png'));bpy.ops.render.render(write_still=True)
 for o in set(scene.objects)-before:bpy.data.objects.remove(o,do_unlink=True)
