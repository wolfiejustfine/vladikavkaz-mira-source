"""Generate two authored diorama buildings, matching the existing local footprints.
Run with background Blender. It never opens or changes the artist's hotel file.
"""
import bpy,json,math,sys
from pathlib import Path
from mathutils import Vector, Matrix
from mathutils.geometry import tessellate_polygon
from bpy_extras.object_utils import world_to_camera_view
if not bpy.app.background: raise RuntimeError('Use a background process')
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'artifacts/cozy-square-facades';OUT.mkdir(parents=True,exist_ok=True)
data=json.loads((OUT/'geometry.json').read_text(encoding='utf-8'))
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene;scene.render.engine='BLENDER_EEVEE';scene.render.resolution_x=1600;scene.render.resolution_y=1600;scene.render.resolution_percentage=100
scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
scene.view_settings.view_transform='Standard';scene.view_settings.look='None';scene.world.use_nodes=True;scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.7,.76,.81,1);scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.8
sun_data=bpy.data.lights.new('soft sun','SUN');sun_data.energy=2.2;sun_data.angle=.32;sun=bpy.data.objects.new('soft sun',sun_data);scene.collection.objects.link(sun);sun.rotation_euler=(.55,-.48,-.55)
cam_data=bpy.data.cameras.new('isometric');cam_data.type='ORTHO';cam_data.ortho_scale=130;camera=bpy.data.objects.new('isometric',cam_data);scene.collection.objects.link(camera);scene.camera=camera

def mat(name,col):
 m=bpy.data.materials.new(name);m.diffuse_color=(*col,1);m.use_nodes=True;shader=m.node_tree.nodes.get('Principled BSDF');shader.inputs['Base Color'].default_value=(*col,1);shader.inputs['Roughness'].default_value=.78;return m
coral=mat('theatre warm coral',(.56,.30,.28));cream=mat('theatre ivory details',(.91,.85,.72));slate=mat('diorama slate roof',(.28,.38,.37));gold=mat('theatre ochre',(.70,.43,.14));glass=mat('blue glass',(.10,.31,.40));frame=mat('window trim',(.82,.84,.72));dark=mat('doors and railings',(.12,.21,.24));offwall=mat('officers buff stone',(.65,.55,.42));offtrim=mat('officers limestone',(.90,.83,.70));
wall26=mat('Mira 26 warm ivory',(.75,.71,.62));wall28=mat('Mira 28 sage',(.47,.56,.43));wall30=mat('Mira 30 warm beige',(.62,.51,.41));wall32=mat('Mira 32 rosy grey',(.63,.57,.58));wall34=mat('Mira 34 blue grey',(.49,.59,.59));wall36=mat('Mira 36 pink',(.69,.51,.51));pinklight=mat('Mira 36 light pink',(.75,.62,.61));pinkpanel=mat('Mira 36 relief panels',(.55,.40,.40));wall38=mat('Mira 38 warm stone',(.70,.69,.63));wall40=mat('Mira 40 pale green',(.61,.68,.47));wall42=mat('Mira 42 soft green',(.62,.65,.47));wall44=mat('Mira 44 warm cream',(.76,.67,.49));wall46=mat('Mira 46 terracotta brick',(.56,.27,.17));wall48=mat('Mira 48 warm red brick',(.58,.30,.21));wall50=mat('Mira 50 warm stone',(.65,.65,.58));wall52=mat('Mira 52 soft lime',(.65,.68,.47));wall54=mat('Mira 54 warm cream',(.76,.69,.56));wall55=mat('Mira 55 heritage brick',(.58,.30,.20));wall31=mat('Mira 31 deep green',(.27,.37,.33));wall33=mat('Mira 33 warm white',(.80,.79,.73));wall35=mat('Mira 35 dusty rose',(.68,.52,.50));wall37=mat('Mira 37 coral',(.66,.43,.40));wall39=mat('Mira 39 pale ochre',(.73,.70,.55));wall41=mat('Mira 41 red brick',(.57,.25,.16));wall43=mat('Mira 43 dark brick',(.48,.23,.17));wall45=mat('Mira 45 ivory',(.76,.77,.72));wall47=mat('Mira 47 rose',(.72,.51,.49));wall49=mat('Mira 49 light stone',(.72,.70,.58));wall51=mat('Mira 51 ochre',(.75,.55,.25));wall53=mat('Mira 53 cinema brick',(.53,.29,.19));green45=mat('Mira 45 dark green base',(.26,.35,.29));light37=mat('Mira 37 warm pale',(.78,.77,.71));awning35=mat('Mira 35 burgundy awning',(.43,.25,.25));roofdark=mat('dark attic roof',(.29,.34,.31));bricktrim=mat('brick relief',(.70,.39,.25));burgundy=mat('burgundy awning',(.40,.12,.17));accent42=mat('Mira 42 rose trim',(.66,.45,.39));metal=mat('metal bay canopy',(.39,.48,.49));shutter=mat('closed shop shutters',(.54,.60,.59));awn=mat('awning warm terracotta',(.73,.37,.27));
def box(name,pos,dims,material,angle=0):
 bpy.ops.mesh.primitive_cube_add(size=1,location=pos);o=bpy.context.object;o.name=name;o.dimensions=dims;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);o.rotation_euler.z=angle;o.data.materials.append(material);return o
def extrusion(name,poly,h,material,holes=None):
 holes=holes or []
 if not holes:
  n=len(poly);verts=[(x,y,z) for z in [0,h] for x,y in poly];faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
 else:
  # Triangulate the real polygon with its courtyard, and verify area before rendering.
  rings=[poly]+holes;flat=[p for ring in rings for p in ring];n=len(flat)
  tris=tessellate_polygon([[Vector((x,y,0)) for x,y in ring] for ring in rings])
  def ring_area(r):return abs(sum(r[i][0]*r[(i+1)%len(r)][1]-r[(i+1)%len(r)][0]*r[i][1] for i in range(len(r)))/2)
  area=sum(abs((flat[b][0]-flat[a][0])*(flat[c][1]-flat[a][1])-(flat[b][1]-flat[a][1])*(flat[c][0]-flat[a][0]))/2 for a,b,c in tris)
  expected=ring_area(poly)-sum(ring_area(r) for r in holes)
  if abs(area-expected)>max(.01,expected*1e-5):raise RuntimeError(f'Courtyard triangulation mismatch: {area} vs {expected}')
  verts=[(x,y,z) for z in (0,h) for x,y in flat];faces=[tuple(reversed(t)) for t in tris]+[tuple(i+n for i in t) for t in tris]
  offset=0
  for ring in rings:
   for i in range(len(ring)):
    a=offset+i;b=offset+(i+1)%len(ring);faces.append((a,b,b+n,a+n))
   offset+=len(ring)
 mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],faces);mesh.update();o=bpy.data.objects.new(name,mesh);scene.collection.objects.link(o);o.data.materials.append(material);return o
def make_face(face,origin,role,config,kind):
 a=Vector((face['a'][0],face['a'][1],0));b=Vector((face['b'][0],face['b'][1],0));u=(b-a).normalized();n=Vector((face['nx'],face['ny'],0));length=face['length'];angle=math.atan2(u.y,u.x)
 trim=cream if kind in ('theatre','mira26','mira28','mira30','mira32','mira34','mira36','mira38','mira40','mira42','mira44','mira46','mira48','mira50','mira52','mira54','mira55','mira31','mira33','mira35','mira37','mira39','mira41','mira43','mira45','mira47','mira49','mira51','mira53') else offtrim;h=config['floorHeight'];front=role=='front'
 def part(name,x,z,w,ht,depth,material,offset=.08):
  p=a+u*x+n*offset;p.z=z;return box(name,p,(w,depth,ht),material,angle)
 def window(x,z,w,ht,entry=False):
  part('window surround',x,z,w+.32,ht+.30,.16,trim,.11)
  part('glazed opening',x,z,w,ht,.16,dark if entry else glass,.21)
  part('window centre',x,z,.055,ht,.17,frame,.30)
  if not entry:part('window crossbar',x,z+.10,w,.06,.17,frame,.30)
  part('window sill',x,z-ht/2-.14,w+.40,.14,.36,trim,.23)
 # Mira 26 and 28 retain the photo-informed compositions from the facade catalog.
 if kind in ('mira26','mira28','mira30','mira32','mira34','mira36','mira38','mira40','mira42','mira44','mira46','mira48','mira50','mira52','mira54','mira55','mira31','mira33','mira35','mira37','mira39','mira41','mira43','mira45','mira47','mira49','mira51','mira53'):
  def opening(x,z,w,ht,arched=False,door=False):
   window(x,z,w,ht,door)
   if arched:
    # A shallow polygonal arch and light trim read clearly at game scale.
    def archmesh(width,rise,offset,material,zbase):
     xy=[(x-width/2,zbase),(x-width/2,zbase+rise*.48)]
     for k in range(9):
      t=math.pi-math.pi*k/8;xy.append((x+width/2*math.cos(t),zbase+rise*.48+rise*.52*math.sin(t)))
     xy.append((x+width/2,zbase));verts=[]
     for depth in (offset,offset+.08):
      for xx,zz in xy:
       q=a+u*xx+n*depth;verts.append((q.x,q.y,zz))
     count=len(xy);faces=[tuple(reversed(range(count))),tuple(range(count,2*count))]+[(i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count)]
     mesh=bpy.data.meshes.new('arched top');mesh.from_pydata(verts,[],faces);mesh.update();o=bpy.data.objects.new('arched top',mesh);scene.collection.objects.link(o);o.data.materials.append(material)
    archmesh(w+.32,.65,.12,trim,z+ht/2-.10);archmesh(w,.54,.22,glass,z+ht/2-.10)
  def balcony(x,width):
   part('balcony slab',x,h+.16,width,.18,.8,trim,.43)
   part('balcony rail',x,h+.85,width,.09,.1,dark,.8)
   for j in range(7):part('balcony baluster',x-width*.45+j*width*.15,h+.52,.045,.65,.1,dark,.8)
  def awning(x,width):
   part('awning',x,h-.55,width,.15,1.0,awn,.55)
   for j in range(4):part('awning stripe',x-width*.38+j*width*.25,h-.47,width*.105,.07,1.02,cream,.56)
  if front and kind=='mira26':
   # Three tall arched axes and a lower five-window shop wing.
   for f in (.13,.25,.37):
    opening(length*f,h+1.75,1.65,2.55,True);opening(length*f,1.65,1.55,2.8,True,True)
   balcony(length*.25,4.5);awning(length*.25,4.9)
   for k in range(5):
    x=length*(.53+k*.10);opening(x,h+1.65,1.35,2.35);opening(x,1.55,1.75,2.65,False,k==2);awning(x,2.0)
   for f in (.07,.19,.31,.43):part('pilaster',length*f,4.4,.25,8.5,.24,trim,.15)
   part('cornice',length/2,8.15,length,.22,.3,trim,.12)
  elif front and kind=='mira28':
   for k in range(13):
    x=length*(.05+k*.075);opening(x,h+1.65,1.30,2.3)
    opening(x,1.5,1.65,2.55,False,k==6)
   for f in (.24,.76):balcony(length*f,3.0)
   part('centre doorway',length*.5,1.65,1.7,2.9,.18,dark,.24)
   for f in (.43,.57):part('pilaster',length*f,4.3,.27,8.3,.24,trim,.15)
   part('cornice',length/2,8.35,length,.25,.3,trim,.12)
   part('central attic',length*.5,8.8,5.4,.95,.3,trim,.18)
   p=a+u*(length*.5)+n*.37;p.z=8.85
   bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.36,depth=.1,location=p);o=bpy.context.object;o.name='central rosette';o.rotation_euler=Vector((n.x,n.y,0)).to_track_quat('Z','Y').to_euler();o.data.materials.append(gold)
  elif front and kind in ('mira30','mira32'):
   # The 2020 facade photographs show a straight cornice and two storeys.
   count=10 if kind=='mira30' else 5
   for k in range(count):
    x=length*(k+.5)/count
    w=min(1.32,length/count*.58) if kind=='mira30' else min(1.65,length/count*.60)
    opening(x,h+1.62,w,2.30,kind=='mira32')
    if kind=='mira30':
     part('window hood',x,h+2.85,w+.25,.12,.22,trim,.15)
    else:
     part('arch lintel',x,h+3.24,w+.55,.16,.28,trim,.15)
   # Individual closed shutters and narrow doors are deliberately asymmetric.
   slots=8 if kind=='mira30' else 5
   for k in range(slots):
    x=length*(k+.5)/slots;width=min(2.1,length/slots*.68);door=(kind=='mira30' and k in (1,4,6)) or (kind=='mira32' and k==0)
    part('shopframe',x,1.48,width+.18,2.85,.15,trim,.11)
    part('door' if door else 'shutter',x,1.48,width,2.68,.16,dark if door else shutter,.21)
    if not door:
     for j in range(5):part('shutter rib',x,.52+j*.40,width,.025,.17,frame,.30)
   part('street plinth',length/2,.27,length,.5,.22,offtrim,.14)
   for z in (h-.02,h+.22,2*h-.10):part('street cornice',length/2,z,length,.18,.28,trim,.14)
   if kind=='mira32':
    for f in (.025,.975):part('end pilaster',length*f,4.05,.32,7.65,.25,trim,.15)
  elif front and kind=='mira34':
   # Five-axis taller centre, arched middle storey and two lower wings.
   for k in range(11):
    x=length*(.045+k*.091);opening(x,h+1.68,1.25,2.2,True)
    part('moulded window hood',x,h+3.02,1.7,.15,.27,trim,.18)
   for k in range(5):
    x=length*(.317+k*.091);opening(x,h*2+1.10,1.15,1.55,True)
   for k in range(11):
    x=length*(.045+k*.091);opening(x,1.5,1.3,2.65,False,k in (5,9))
   balcony(length*.5,4.0)
   for f in (.26,.74):part('corner pilaster',length*f,4.3,.32,8.2,.32,trim,.15)
   for z in (.55,h-.06,h+.22,h*2-.03):part('facade cornice',length/2,z,length,.19,.3,trim,.15)
   part('upper centre cornice',length*.5,11.48,length*.46,.22,.35,trim,.18)
   # Low polygonal pediment, capped by a small central shield.
   z=11.55;L=length*.20;center=length*.5;vertices=[]
   for depth in (.16,.29):
    for x,zz in ((center-L,z),(center+L,z),(center,z+1.15)):
     q=a+u*x+n*depth;vertices.append((q.x,q.y,zz))
   mesh=bpy.data.meshes.new('mansion pediment');mesh.from_pydata(vertices,[],[(0,1,2),(3,5,4),(0,3,4,1),(1,4,5,2),(2,5,3,0)]);mesh.update();o=bpy.data.objects.new('mansion pediment',mesh);scene.collection.objects.link(o);o.data.materials.append(trim)
   part('central shield',center,z+.52,.56,.6,.18,wall34,.32)
  elif front and kind=='mira36':
   # Two subtly different pink sections with raised panels and a wide gate.
   part('lighter facade section',length*.25,h, length*.5,h*2,.08,pinklight,.06)
   for k in range(9):
    x=length*(k+.5)/9;opening(x,h+1.42,1.05,2.08)
    part('raised panel',x+length/9*.42,h+1.42,.30,2.2,.12,pinkpanel,.15)
    part('under-window panel',x,h-.28,1.3,.36,.12,pinkpanel,.15)
    part('parapet panel',x,h*2-.35,1.4,.30,.12,pinkpanel,.15)
   for f in (.08,.22,.36,.56,.88):opening(length*f,1.42,1.55,2.5,False,f in (.22,.88))
   part('wide closed gate frame',length*.70,1.55,3.5,2.85,.18,trim,.12)
   part('wide closed gate',length*.70,1.55,3.3,2.70,.18,dark,.22)
   part('gate seam',length*.70,1.55,.07,2.65,.20,frame,.32)
   part('dark plinth',length/2,.29,length,.55,.24,dark,.12)
   part('upper cornice',length/2,h*2-.05,length,.18,.3,trim,.14)
  elif front and kind=='mira38':
   # Broad glazed bay windows with a narrower central opening and metal canopies.
   for frac,width in ((.25,length*.29),(.5,length*.13),(.75,length*.29)):
    x=length*frac
    part('glazing frame',x,6.35,width,2.95,.25,trim,.13)
    part('blue bay glazing',x,6.35,width-.25,2.7,.25,glass,.30)
    count=4 if width>4 else 2
    for j in range(1,count):part('bay mullion',x-width/2+width*j/count,6.35,.08,2.7,.28,frame,.44)
    part('bay transom',x,6.45,width-.22,.07,.28,frame,.44)
    part('metal canopy',x,7.92,width+.20,.28,.72,metal,.42)
    if frac==.5:
     part('central shop opening',x,1.55,width,2.9,.18,shutter,.19)
     part('door canopy',x,3.13,width+.25,.22,.7,metal,.40)
    else:
     part('shopfront frame',x,1.62,width,2.9,.18,trim,.12)
     part('shop glazing',x,1.62,width-.22,2.65,.18,glass,.23)
     for j in range(1,4):part('shop mullion',x-width/2+width*j/4,1.62,.07,2.65,.2,frame,.34)
   for frac in (.06,.94):
    opening(length*frac,5.9,1.25,2.2);opening(length*frac,1.5,1.25,2.6,False,True)
   part('street plinth',length/2,.25,length,.45,.25,offtrim,.13)
   # Shallow stepped attic, with central decorative diamond.
   part('attic lower',length*.5,9.35,length*.76,.52,.22,wall38,.12)
   part('attic middle',length*.5,9.62,length*.40,.52,.24,wall38,.14)
   part('attic crown',length*.5,9.91,length*.20,.18,.25,trim,.16)
   q=a+u*(length*.5)+n*.30;q.z=9.65
   o=box('diamond ornament',q,(.65,.12,.65),trim,angle);o.rotation_euler.rotate_axis('Y',math.pi/4)
  elif front and kind=='mira40':
   # Seven upper bays, white decorative pilasters and a central iron balcony.
   for k in range(7):
    x=length*(.17+k*.12);opening(x,h+1.65,1.55,2.3,True)
    part('window cap',x,h+2.99,1.98,.15,.3,trim,.15)
    opening(x,1.55,2.25,2.75,False,k==3)
   for k in range(8):part('facade pilaster',length*(.11+k*.12),4.3,.34,8.2,.28,trim,.15)
   for z in (.4,h-.05,h+.2,h*2-.05):part('cornice',length/2,z,length,.22,.35,trim,.15)
   balcony(length*.53,3.8)
   part('decorative attic',length*.53,8.95,length*.43,.75,.28,trim,.16)
   for j in range(7):part('attic recess',length*(.35+j*.06),9.01,.45,.43,.1,wall40,.36)
   # Turret sits by the cross-street end of the existing mapped footprint.
   q=a+u*1.45+n*.25
   bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=1.45,depth=5.6,location=(q.x,q.y,7.0));o=bpy.context.object;o.name='corner turret';o.data.materials.append(wall40)
   part('turret window surround',1.45,6.4,1.05,2.4,.12,trim,1.74)
   part('turret window glass',1.45,6.4,.78,2.13,.12,glass,1.83)
   part('turret window crossbar',1.45,6.42,.78,.06,.12,frame,1.92)
   for z,rad,depth in ((9.85,1.6,.22),(10.15,1.42,.38),(10.53,1.0,.38)):
    bpy.ops.mesh.primitive_cone_add(vertices=16,radius1=rad,radius2=rad*.68,depth=depth,location=(q.x,q.y,z));o=bpy.context.object;o.name='turret roof tier';o.data.materials.append(slate)
   bpy.ops.mesh.primitive_cone_add(vertices=10,radius1=.18,radius2=0,depth=1.15,location=(q.x,q.y,11.25));bpy.context.object.name='turret spire';bpy.context.object.data.materials.append(slate)
  elif front and kind=='mira42':
   # Two raised end bays with round ornaments, a pale green body and rose trim.
   count=10
   for k in range(count):
    x=length*(k+.5)/count;opening(x,h+1.65,1.05,2.35)
    part('window cap',x,h+2.92,1.35,.15,.25,trim,.15)
    opening(x,1.55,1.15,2.7,False,k==1)
   for z in (.34,h-.08,h+.20,h*2-.12):part('cornice',length/2,z,length,.2,.3,trim,.14)
   part('rose facade band',length/2,h+.38,length,.14,.18,accent42,.18)
   for f in (.22,.78):part('projecting bay pilaster',length*f,4.3,.26,8.2,.26,trim,.16)
   balcony(length*.12,2.65)
   for f in (.14,.86):
    x=length*f;part('attic base',x,8.48,3.0,.42,.25,trim,.14)
    q=a+u*x+n*.26;q.z=8.92
    for radius,depth,material in ((.83,.16,trim),(.53,.20,wall42),(.29,.24,accent42)):
     bpy.ops.mesh.primitive_cylinder_add(vertices=20,radius=radius,depth=depth,location=q);o=bpy.context.object;o.name='round attic ornament';o.rotation_euler=Vector((n.x,n.y,0)).to_track_quat('Z','Y').to_euler();o.data.materials.append(material);q=q+n*.08
  elif front and kind=='mira44':
   # A broad wrought-iron balcony and roof are the key feature of this corner.
   count=9
   for k in range(count):
    x=length*(k+.5)/count;opening(x,h+1.65,1.12,2.45)
    part('upper window trim',x,h+3.03,1.42,.15,.26,trim,.16)
    opening(x,1.55,1.2,2.7,False,k in (1,7))
   for z in (.3,h-.04,h+.22,h*2-.12):part('cornice',length/2,z,length,.2,.28,trim,.14)
   # Simplified rusticated first storey and dark base.
   for z in (.85,1.55,2.25,2.95):part('rustication line',length/2,z,length,.07,.11,trim,.08)
   part('dark base',length/2,.24,length,.4,.20,dark,.10)
   x=length*.64;width=length*.34
   part('balcony slab',x,h+.12,width,.22,1.2,trim,.62)
   part('iron balcony rail',x,h+1.0,width,.10,.12,dark,1.18)
   for j in range(10):part('iron baluster',x-width*.46+j*width*.102,h+.59,.045,.8,.12,dark,1.18)
   part('canopy roof',x,8.22,width+.5,.18,1.85,dark,.85)
   for j in range(7):part('canopy cross rib',x-width*.43+j*width*.143,8.12,.055,.12,1.8,dark,.85)
   for f in (-.46,.46):part('canopy support',x+width*f,6.48,.10,3.3,.10,dark,1.16)
  elif front and kind in ('mira46','mira48'):
   # Simplified brick courses, tall white-framed windows and stone base.
   for z in (0.75,1.45,2.15,2.85,3.55,4.65,5.35,6.05,6.75,7.45):
    part('brick course',length/2,z,length,.045,.08,bricktrim,.06)
   for k in range(8):
    x=length*(k+.5)/8;opening(x,h+1.65,1.25,2.45,True)
    part('arched window hood',x,h+3.08,1.62,.14,.22,bricktrim,.14)
   for z in (h-.04,h+.18,h*2-.12):part('brick cornice',length/2,z,length,.18,.28,bricktrim,.15)
   part('light stone base',length/2,.25,length,.47,.22,offtrim,.12)
   if kind=='mira46':
    # Raised brick pylons emphasize the entrance portal; other openings are shop windows.
    for f in (.34,.51):
     part('portal pylon',length*f,4.32,.55,8.5,.38,bricktrim,.20)
     part('pylon capital',length*f,8.65,1.12,.46,.52,bricktrim,.25)
    for k in range(5):
     x=length*(k+.5)/5;opening(x,1.62,2.65,2.85,False,k==2)
    part('portal dark entry',length*.425,1.65,1.5,2.9,.22,dark,.25)
    part('portal crown',length*.425,8.62,length*.2,.38,.38,bricktrim,.18)
   else:
    for k in range(4):
     x=length*(k+.5)/4;opening(x,1.62,3.0,2.85,False,k==2)
    x=length*.57;width=length*.30
    part('balcony slab',x,h+.12,width,.22,1.15,trim,.60)
    part('iron balcony rail',x,h+1.0,width,.10,.12,dark,1.10)
    for j in range(9):part('iron baluster',x-width*.44+j*width*.11,h+.59,.05,.8,.12,dark,1.10)
    part('dark balcony canopy',x,8.35,width+.25,.18,1.7,dark,.83)
    for f in (-.45,.45):part('canopy support',x+width*f,6.52,.10,3.4,.10,dark,1.08)
    part('shop awning',x,3.58,width*.72,.16,1.15,burgundy,.61)
    for f in (.13,.87):
     part('raised brick attic',length*f,8.66,2.8,.45,.24,bricktrim,.14)
     q=a+u*(length*f)+n*.28;q.z=8.85
     bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.48,depth=.14,location=q);o=bpy.context.object;o.name='brick attic medallion';o.rotation_euler=Vector((n.x,n.y,0)).to_track_quat('Z','Y').to_euler();o.data.materials.append(bricktrim)
  elif kind=='mira50':
   # Five storeys: a glazed ground floor plus four horizontal window ribbons.
   if front:
    width=length*.82;centre=length*.42
    part('ground-floor glazing',centre,1.55,width,2.8,.17,glass,.20)
    for k in range(1,13):part('shop mullion',centre-width/2+width*k/13,1.55,.08,2.8,.18,frame,.31)
    for floor in range(1,5):
     z=h*floor+1.47
     part('window ribbon frame',centre,z,width,1.8,.15,trim,.13)
     part('window ribbon glass',centre,z,width-.15,1.58,.16,glass,.23)
     for k in range(1,15):part('ribbon mullion',centre-width/2+width*k/15,z,.06,1.58,.17,frame,.33)
     part('ribbon sill',centre,z-.96,width,.11,.25,trim,.18)
    part('solid wall end',length*.91,8.6,length*.18,16.8,.09,wall50,.08)
    # The 2020 photo's House of Fashion sign is an important landmark.
    font_path=next((p for p in (Path('C:/Windows/Fonts/arial.ttf'),Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'),Path('/System/Library/Fonts/Supplemental/Arial.ttf')) if p.exists()),None)
    if font_path is None:raise RuntimeError('A Cyrillic Arial or DejaVu Sans font is required for the landmark sign')
    bpy.ops.object.text_add();o=bpy.context.object;o.name='House of Fashion sign';o.data.body='ДОМ\nМОДЫ';o.data.font=bpy.data.fonts.load(str(font_path));o.data.size=1.1;o.data.align_x='CENTER';o.data.align_y='CENTER';o.data.space_line=1.05;o.data.materials.append(dark)
    q=a+u*(length*.91)+n*.19
    o.matrix_world=Matrix(((u.x,0,n.x,q.x),(u.y,0,n.y,q.y),(0,1,0,9.4),(0,0,0,1)))
   else:
    count=max(2,round(length/4.0))
    for floor in range(5):
     for k in range(count):opening(length*(k+.5)/count,h*floor+1.54,min(1.45,length/count*.5),2.18)
    for floor in range(1,5):part('floor seam',length/2,floor*h,length,.10,.2,trim,.12)
   part('modern roof cornice',length/2,16.92,length,.20,.28,trim,.13)
  elif kind=='mira52' and role in ('front','corner','return'):
   # Historic two-storey corner with arched windows and a chamfered corner.
   count=9 if front else 1 if role=='corner' else 6
   for k in range(count):
    x=length*(k+.5)/count;w=min(1.35,length/count*.54)
    opening(x,h+1.57,w,2.28,True)
    part('arched lintel',x,h+2.9,w+.35,.15,.25,trim,.15)
    opening(x,1.53,min(1.55,length/count*.62),2.7,False,front and k in (2,7))
   for z in (.33,h-.05,h+.20,h*2-.1):part('stone cornice',length/2,z,length,.20,.3,trim,.14)
   part('stone base',length/2,.28,length,.5,.24,offtrim,.14)
   if front:
    for f in (.2,.72):balcony(length*f,min(2.7,length*.15))
   if role=='corner':balcony(length*.5,min(2.5,length*.85))
   # Gabled attic and small round opening on the two corner-facing facades.
   if role in ('front','corner'):
    x=length*(.82 if front else .5);w=3.1 if front else min(2.6,length*.95);z=h*2
    part('attic base',x,z+.28,w,.56,.35,trim,.16)
    verts=[]
    for depth in (.14,.30):
     for xx,zz in ((x-w/2,z+.52),(x+w/2,z+.52),(x,z+1.55)):
      q=a+u*xx+n*depth;verts.append((q.x,q.y,zz))
    mesh=bpy.data.meshes.new('corner pediment');mesh.from_pydata(verts,[],[(0,1,2),(3,5,4),(0,3,4,1),(1,4,5,2),(2,5,3,0)]);mesh.update();o=bpy.data.objects.new('corner pediment',mesh);scene.collection.objects.link(o);o.data.materials.append(trim)
    q=a+u*x+n*.38;q.z=z+.82
    bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.22,depth=.1,location=q);o=bpy.context.object;o.name='attic round window';o.rotation_euler=Vector((n.x,n.y,0)).to_track_quat('Z','Y').to_euler();o.data.materials.append(dark)
  elif kind in ('mira54','mira55') and role!='context':
   # Street and corner facades follow their existing mapped edges.
   corner=role.startswith('corner');count=1 if corner else (12 if kind=='mira54' else 9) if front else max(2,round(length/3.3))
   for k in range(count):
    x=length*(k+.5)/count;w=min(1.35,length/count*.52)
    opening(x,h+1.6,w,2.35)
    part('window hood',x,h+2.9,w+.30,.13,.22,trim if kind=='mira54' else bricktrim,.15)
    opening(x,1.53,min(1.65,length/count*.60),2.72,False,k%4==1 or corner)
   mould=trim if kind=='mira54' else bricktrim
   for z in (.35,h-.06,h+.20,h*2-.1):part('facade course',length/2,z,length,.18,.28,mould,.14)
   part('street stone base',length/2,.23,length,.4,.22,offtrim,.12)
   for f in ((.04,.48,.96) if not corner else (.1,.9)):part('facade pier',length*f,4.2,.24,7.9,.24,mould,.14)
   if not corner:
    for f in ((.23,.65) if front else (.36,.72)):balcony(length*f,min(2.8,length*.15))
   elif role in ('corner','corner-a'):balcony(length*.5,min(2.5,length*.8))
   if kind=='mira54' and (front or role=='return'):
    # Rounded attics silhouette the cornice, without changing the roof footprint.
    for f in (.12,.53,.88):
     x=length*f;part('attic pedestal',x,8.35,2.3,.35,.25,trim,.14)
     q=a+u*x+n*.25;q.z=8.55
     bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.56,depth=.18,location=q);o=bpy.context.object;o.name='rounded attic';o.rotation_euler=Vector((n.x,n.y,0)).to_track_quat('Z','Y').to_euler();o.data.materials.append(trim)
   if kind=='mira55' and role=='corner':
    # Low brick drum with a dark oval opening at the chamfered corner.
    q=a+u*(length*.5)-n*.25
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=1.75,depth=1.30,location=(q.x,q.y,8.9));o=bpy.context.object;o.name='corner drum';o.data.materials.append(wall55)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12,radius=1.88,depth=.18,location=(q.x,q.y,9.63));o=bpy.context.object;o.name='drum cap';o.data.materials.append(bricktrim)
    part('drum window surround',length*.5,8.92,1.15,.72,.12,trim,1.46)
    part('drum window glass',length*.5,8.92,.86,.48,.12,dark,1.56)
  elif front and kind in ('mira31','mira33'):
   def triangular(name,x,width,z,rise,material,offset=.2):
    verts=[]
    for depth in (offset,offset+.16):
     for xx,zz in ((x-width/2,z),(x+width/2,z),(x,z+rise)):
      q=a+u*xx+n*depth;verts.append((q.x,q.y,zz))
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(verts,[],[(0,1,2),(3,5,4),(0,3,4,1),(1,4,5,2),(2,5,3,0)]);mesh.update();o=bpy.data.objects.new(name,mesh);scene.collection.objects.link(o);o.data.materials.append(material)
   if kind=='mira31':
    for k in range(7):
     x=length*(k+.5)/7;opening(x,h+1.55,1.15,2.25,True)
     part('window header',x,h+2.85,1.47,.13,.24,offtrim,.15)
    for k in range(4):
     x=length*(k+.5)/4;opening(x,1.55,2.2,2.75,False,k in (0,2))
    for f in (.02,.32,.69,.98):part('green facade pier',length*f,4.15,.26,8,.22,offtrim,.13)
    for z in (.3,h-.05,h+.18,h*2-.10):part('facade course',length/2,z,length,.2,.28,offtrim,.14)
    part('dark ground plinth',length/2,.26,length,.48,.24,dark,.14)
    balcony(length*.14,2.8)
    part('left balcony canopy',length*.14,8.03,3.0,.18,1.35,roofdark,.65)
    for f in (.38,.50,.62):
     x=length*f;part('stepped attic pier',x,8.88,.36,1.3,.30,offtrim,.15)
    triangular('pointed central attic',length*.50,3.6,8.38,1.9,offtrim)
    triangular('pointed central opening',length*.50,1.9,8.42,1.18,dark,.38)
   else:
    for k in range(5):
     x=length*(k+.5)/5;opening(x,h+1.55,1.22,2.35)
     part('window cap',x,h+2.92,1.62,.15,.28,cream,.16)
     opening(x,1.55,2.0,2.75,False,k in (0,2))
     balcony(x,2.05 if k!=2 else 2.7)
    for z in (.3,h-.05,h+.18,h*2-.1):part('facade course',length/2,z,length,.2,.28,cream,.14)
    for f in (.02,.20,.40,.60,.80,.98):part('white facade pilaster',length*f,4.15,.24,8,.25,cream,.13)
    # Five sculpted attic shapes, with taller centre and small dark openings.
    for k in range(5):
     x=length*(k+.5)/5;z=8.35;rise=1.65 if k==2 else 1.15;width=2.12 if k==2 else 1.85
     part('attic body',x,z+.36,width,.72,.35,wall33,.16)
     part('attic window',x,z+.39,.55,.52,.15,dark,.38)
     triangular('attic crown',x,width,z+.70,rise*.48,cream)
     if k==2:part('attic finial',x,z+rise+.18,.14,.45,.18,bricktrim,.18)
  elif front and kind=='mira35':
   # Rose facade, two corner oculi and a central stepped parapet.
   for k in range(11):
    x=length*(k+.5)/11;opening(x,h+1.6,.66,2.2)
    part('upper window cap',x,h+2.83,.82,.14,.22,trim,.15)
   for k in range(7):
    x=length*(k+.5)/7;opening(x,1.48,1.45,2.65,False,k==3)
    part('awning fabric',x,3.08,1.48,.16,.7,awning35,.42)
    for j in range(3):part('awning stripe',x-.48+j*.48,3.17,.16,.04,.72,cream,.42)
   for z in (.3,h-.04,h+.20,2*h-.1):part('facade cornice',length/2,z,length,.18,.25,trim,.14)
   part('dark plinth',length/2,.25,length,.42,.22,dark,.12)
   balcony(length*.50,1.6)
   part('central attic parapet',length*.5,8.47,length*.28,.42,.26,trim,.14)
   for f in (.08,.92):
    x=length*f;part('corner attic block',x,8.55,1.65,.55,.3,trim,.16)
    q=a+u*x+n*.32;q.z=8.95
    for radius,depth,material in ((.52,.14,trim),(.25,.18,dark)):
     bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=radius,depth=depth,location=q);o=bpy.context.object;o.name='corner oculus';o.rotation_euler=Vector((n.x,n.y,0)).to_track_quat('Z','Y').to_euler();o.data.materials.append(material);q=q+n*.06
  elif front and kind=='mira37':
   # Front starts at the southern end: 54% light building, 46% coral.
   split=length*.54
   part('light facade',split/2,4.18,split,8.28,.1,light37,.06)
   for k in range(11):
    x=split*(k+.5)/11;opening(x,h+1.6,1.05,2.25,True)
   for k in range(7):
    x=split*(k+.5)/7;opening(x,1.52,1.6,2.72,False,k in (2,5))
   for k in range(10):
    x=split+(length-split)*(k+.5)/10;opening(x,h+1.6,.98,2.25)
    part('window cap',x,h+2.86,1.15,.12,.22,trim,.15)
   for k in range(5):
    x=split+(length-split)*(k+.5)/5;opening(x,1.52,2.0,2.72,False,k in (2,4))
   for z in (.28,h-.04,h+.18,h*2-.1):part('facade course',length/2,z,length,.18,.28,trim,.14)
   for f in (.015,.17,.37,.54,.75,.985):part('facade pilaster',length*f,4.15,.25,8.0,.26,trim,.14)
   balcony(split*.5,3.2);balcony(split+(length-split)*.50,3.0)
   for f in (.08,.27,.46):
    x=length*f;part('white attic',x,8.53,3.0,.55,.30,trim,.16)
    part('white attic inset',x,8.58,1.65,.25,.12,light37,.34)
   for f in (.64,.90):
    x=length*f;part('coral attic',x,8.48,2.6,.42,.25,trim,.16)
    q=a+u*x+n*.28;q.z=8.64
    bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.32,depth=.14,location=q);o=bpy.context.object;o.name='round attic';o.rotation_euler=Vector((n.x,n.y,0)).to_track_quat('Z','Y').to_euler();o.data.materials.append(wall37)
  elif kind=='mira39':
   # Three storeys: dark storefront below two rows of residential windows.
   count=10 if front else max(2,round(length/4.5))
   if front:part('dark shop frontage',length/2,h*.5,length,h,.1,dark,.06)
   for k in range(count):
    x=length*(k+.5)/count;w=min(1.65,length/count*.5)
    for floor in (1,2):opening(x,h*floor+1.42,w,2.20)
    opening(x,1.43,min(2.0,length/count*.65),2.45,False,front and k in (1,7))
   for z in (h-.04,h+.12,2*h-.05,3*h-.08):part('floor cornice',length/2,z,length,.16,.25,trim,.13)
   if front:
    for frac in (.23,.72):
     x=length*frac;width=2.4
     for floor in (1,2):
      z=floor*h;part('balcony slab',x,z+.15,width,.18,.72,trim,.42)
      part('balcony rail',x,z+.88,width,.08,.1,frame,.74)
      for j in range(5):part('balcony baluster',x-width*.4+j*width*.2,z+.54,.055,.65,.1,frame,.74)
     part('upper balcony canopy',x,3*h-.20,width+.25,.14,.95,metal,.50)
  elif kind=='mira41':
   # One-storey brick corner, with distinct street and chamfered entry faces.
   decorated=role in ('front','return','corner')
   count=1 if role=='corner' else max(2,round(length/(5 if decorated else 6)))
   for k in range(count):
    x=length*(k+.5)/count;w=min(3.5,length/count*.72)
    part('shop frame',x,2.03,w+.2,3.45,.15,bricktrim,.12)
    part('dark glazed storefront',x,2.03,w,3.2,.17,glass if role!='corner' else dark,.22)
    part('window divider',x,2.03,.08,3.2,.18,dark,.32)
    if decorated:part('black awning',x,3.9,w+.15,.22,.95,dark,.53)
   for z in (.4,4.10,4.34,5.26):part('brick horizontal band',length/2,z,length,.13,.22,bricktrim,.13)
   for z in (.8,1.5,2.2,2.9,3.6):part('brick course',length/2,z,length,.035,.08,bricktrim,.06)
   part('stone plinth',length/2,.18,length,.32,.20,offtrim,.12)
   if decorated:
    for frac in ((.5,) if role=='corner' else (.25,.75)):
     x=length*frac;width=min(3.6,length*.35)
     part('raised brick attic',x,5.55,width,.62,.28,wall41,.16)
     part('attic cornice',x,5.9,width+.3,.16,.34,bricktrim,.18)
     if role=='corner':
      q=a+u*x+n*.36;q.z=5.55
      bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.25,depth=.1,location=q);o=bpy.context.object;o.name='corner oculus';o.rotation_euler=Vector((n.x,n.y,0)).to_track_quat('Z','Y').to_euler();o.data.materials.append(dark)
  elif kind in ('mira43','mira45','mira47','mira49','mira51','mira53') and role!='context':
   corner=role.startswith('corner')
   count=1 if corner else {'mira43':8,'mira45':12,'mira47':8,'mira49':6,'mira51':10,'mira53':12}[kind]
   # Shared frame vocabulary; bay count, material, decorations and entrances differ per facade.
   for k in range(count):
    x=length*(k+.5)/count;w=min(1.35,length/count*.54)
    opening(x,h+1.52,w,min(2.3,h-.85),kind in ('mira47','mira51','mira53'))
    part('window header',x,2*h-.84,w+.25,.14,.22,trim if kind!='mira53' else bricktrim,.15)
   if kind=='mira45':part('green shopfront base',length/2,h*.50,length,h,.10,green45,.06)
   slots=1 if corner else {'mira43':8,'mira45':8,'mira47':4,'mira49':6,'mira51':8,'mira53':8}[kind]
   for k in range(slots):
    x=length*(k+.5)/slots;w=min(2.8,length/slots*.72);door=corner or k in (1,slots-2)
    opening(x,1.45,w,min(2.6,h-.55),False,door)
    if kind=='mira45' and k in (0,2,4,6):
     part('decorative niche',x,1.52,min(.45,w*.25),1.6,.18,offtrim,.34)
    if kind=='mira47':
     for j in (-1,1):part('shop mullion',x+j*w*.18,1.45,.06,2.4,.20,frame,.34)
   mould=bricktrim if kind in ('mira43','mira53') else trim
   for z in (.30,h-.05,h+.17,2*h-.12):part('facade course',length/2,z,length,.18,.28,mould,.14)
   part('stone plinth',length/2,.23,length,.38,.22,offtrim,.12)
   if kind in ('mira43','mira45','mira47'):
    for f in (.02,.25,.5,.75,.98):part('facade pilaster',length*f,h*1.0,.24,h*1.94,.24,mould,.14)
   if kind=='mira45':
    for f in (.18,.40,.62,.84):part('decorative window pediment',length*f,2*h-.55,1.1,.25,.25,trim,.18)
   if kind=='mira47' and not corner:
    for f in (.18,.82):part('stepped attic',length*f,2*h+.28,2.5,.56,.32,trim,.16)
   if kind=='mira49':
    for z in (.65,1.25,1.85,2.45,3.05):part('rustication course',length/2,z,length,.055,.10,trim,.07)
    if corner:balcony(length*.5,min(2.5,length*.8))
    else:
     for f in (.31,.68):part('window pediment',length*f,2*h-.55,1.5,.24,.25,trim,.17)
     part('entry canopy',length*.85,h-.30,2.1,.15,.85,metal,.45)
   if kind=='mira51' and not corner:
    x=length*.57;w=length*.13;opening(x,1.55,w,2.8,True,True)
    balcony(x,min(4.2,length*.20));part('covered balcony roof',x,2*h-.05,min(4.7,length*.22),.18,1.20,roofdark,.60)
   if kind=='mira53' and not corner:
    x=length*.50;w=min(7.5,length*.29);balcony(x,w)
    for f in (.39,.61):part('cinema balcony column',length*f,h*.51,.15,h*.96,.16,trim,1.0)
    for f in (.15,.38,.62,.85):
     x=length*f;part('cinema raised attic',x,2*h+.55,2.0,1.1,.35,wall53,.16)
     part('attic cap',x,2*h+1.15,2.3,.18,.4,bricktrim,.18)
     q=a+u*x+n*.2
     bpy.ops.mesh.primitive_cone_add(vertices=6,radius1=.23,radius2=0,depth=.9,location=(q.x,q.y,2*h+1.68));o=bpy.context.object;o.name='cinema attic spire';o.data.materials.append(bricktrim)
  else:
   count=max(2,round(length/4.5))
   for floor in range(2):
    for k in range(count):opening(length*(k+.5)/count,.6+h*floor+1.13,min(1.5,length/count*.45),2.2)
   part('side cornice',length/2,8.15,length,.2,.3,trim,.12)
  return
 # Face windows use the photographed front and approximate side rhythm.
 if kind=='theatre' and front:
  for f in [.36,.50,.64]:window(length*f,h*.43,2.05,3.0,True)
  for i in range(7):window(length*(.14+.12*i),h*1.43,1.25,2.55)
  for f in [.30,.39,.61,.70]:window(length*f,h*2.36,1.12,1.1)
  for f in [.12,.28,.72,.88]:
   part('front pilaster',length*f,h*1.35,.32,h*2.65,.28,trim,.18)
   part('pilaster capital',length*f,h*2.63,.72,.22,.38,trim,.22)
  part('first floor course',length/2,h+.08,length,.23,.30,trim,.14)
  part('central cornice',length/2,h*2.72,length*.76,.27,.38,trim,.16)
  # Shallow balcony above the central entrances.
  part('balcony slab',length*.5,h+0.15,length*.45,.22,1.0,trim,.48)
  part('balcony rail',length*.5,h+.9,length*.45,.08,.12,dark,.98)
  for i in range(12):part('baluster',length*(.28+i*.04),h+.55,.08,.72,.1,dark,.98)
  # Raised central gable gives the theatre its familiar clock silhouette.
  centre=length*.5;half=length*.20;z=h*2.72
  base=[a+u*(centre-half)+n*.18,a+u*(centre+half)+n*.18,a+u*centre+n*.18]
  verts=[(base[0].x,base[0].y,z),(base[1].x,base[1].y,z),(base[2].x,base[2].y,z+1.3)]
  verts+= [(x+n.x*.16,y+n.y*.16,z0) for x,y,z0 in verts]
  mesh=bpy.data.meshes.new('theatre gable');mesh.from_pydata(verts,[],[(0,1,2),(3,5,4),(0,3,4,1),(1,4,5,2),(2,5,3,0)]);mesh.update();o=bpy.data.objects.new('theatre gable',mesh);scene.collection.objects.link(o);o.data.materials.append(trim)
  # Clock and twin lyre-shaped roof ornaments.
  p=a+u*(length*.5)+n*.24;p.z=h*2.47
  bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=.65,depth=.12,location=p);o=bpy.context.object;o.name='theatre clock';o.rotation_euler=Vector((n.x,n.y,0)).to_track_quat('Z','Y').to_euler();o.data.materials.append(frame)
  part('clock hand',length*.5,h*2.47,.06,.7,.16,dark,.35);part('clock hand',length*.5+.18,h*2.47,.4,.06,.16,dark,.35)
  for f in [.20,.80]:
   x=length*f;part('lyre base',x,h*2.75,.7,.18,.3,gold,.18)
   for d in [-.22,.22]:part('lyre side',x+d,h*2.88,.10,.92,.15,gold,.18)
   part('lyre crossbar',x,h*2.90,.52,.08,.15,gold,.18)
 else:
  floors=3 if kind=='annex' or kind=='officers' and front else 2
  count=config['wingBays'] if kind=='officers' and front else max(4,round(length/4.5))
  for floor in range(floors):
   z=.6+h*floor+1.13
   for i in range(count):
    x=(i+.5)*length/count;w=min(1.65,length/count*.48);entry=front and floor==0 and i in [count//2-1,count//2]
    window(x,z,w,2.25,entry)
  for j in range(1,floors+1):part('floor course',length/2,j*h-.12,length,.23,.35,trim,.15)
  if kind=='officers' and front:
   part('central balcony slab',length*.5,h+.1,length*.27,.22,1.0,trim,.48)
   part('balcony rail',length*.5,h+.85,length*.27,.1,.12,dark,.94)
   for i in range(7):part('baluster',length*(.38+i*.04),h+.51,.08,.65,.1,dark,.94)
   for f in [.12,.5,.88]:part('roof pediment',length*f,3*h+.25,length*.12,.7,.55,trim,.2)

def build(id):
 d=data[id];config=d['config'];wall=coral if id=='theatre' else wall26 if id=='mira26' else wall28 if id=='mira28' else wall30 if id=='mira30' else wall32 if id=='mira32' else wall34 if id=='mira34' else wall36 if id=='mira36' else wall38 if id=='mira38' else wall40 if id=='mira40' else wall42 if id=='mira42' else wall44 if id=='mira44' else wall46 if id=='mira46' else wall48 if id=='mira48' else wall50 if id=='mira50' else wall52 if id=='mira52' else wall54 if id=='mira54' else wall55 if id=='mira55' else wall31 if id=='mira31' else wall33 if id=='mira33' else wall35 if id=='mira35' else wall37 if id=='mira37' else wall39 if id=='mira39' else wall41 if id=='mira41' else wall43 if id=='mira43' else wall45 if id=='mira45' else wall47 if id=='mira47' else wall49 if id=='mira49' else wall51 if id=='mira51' else wall53 if id=='mira53' else offwall
 for i,v in enumerate(d['volumes']):
  extrusion(id+' volume '+str(i),v['poly'],v['height'],wall,v['holes'])
  # Thin roof cap follows exactly the same polygon; shared footprint remains authoritative.
  roof=extrusion(id+' roof '+str(i),v['poly'],.18,slate,v['holes']);roof.location.z=v['height']
 for f in d['faces']:make_face(f,d['origin'],f['role'],config,id)
for id in (['mira43','mira45','mira47','mira49','mira51','mira53'] if '--only-mira-finish' in sys.argv else ['mira39','mira41'] if '--only-mira39-41' in sys.argv else ['mira35','mira37'] if '--only-mira35-37' in sys.argv else ['mira31','mira33'] if '--only-mira31-33' in sys.argv else ['mira54','mira55'] if '--only-mira54-55' in sys.argv else ['mira50'] if '--only-mira50' in sys.argv else ['mira50','mira52'] if '--only-mira50-52' in sys.argv else ['mira46','mira48'] if '--only-mira46-48' in sys.argv else ['mira44'] if '--only-mira44' in sys.argv else ['mira42','mira44'] if '--only-mira42-44' in sys.argv else ['mira40'] if '--only-mira40' in sys.argv else ['mira38','mira40'] if '--only-mira38-40' in sys.argv else ['mira34','mira36'] if '--only-mira34-36' in sys.argv else ['mira30','mira32'] if '--only-mira30-32' in sys.argv else ['mira26','mira28'] if '--only-mira' in sys.argv else ['annex'] if '--only-annex' in sys.argv else ['theatre'] if '--only-theatre' in sys.argv else ['theatre','officers','annex','mira26','mira28','mira30','mira32','mira34','mira36','mira38','mira40','mira42','mira44','mira46','mira48','mira50','mira52','mira54','mira55','mira31','mira33','mira35','mira37','mira39','mira41','mira43','mira45','mira47','mira49','mira51','mira53']):
 before=set(scene.objects);build(id)
 # Game uses east/south coordinates; Blender camera sees east/north.
 # Reflect the authored geometry, including details, before projection.
 root=bpy.data.objects.new('game south to Blender north',None);scene.collection.objects.link(root);root.scale.y=-1
 for obj in set(scene.objects)-before-{root}:obj.parent=root
 for suffix,sign in [('',1),('-sw',-1)]:
  target=Vector((0,0,5));camera.location=target+Vector((sign*80,-80,math.sqrt(2)*80*math.tan(math.pi/6)));camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler();bpy.context.view_layer.update()
  anchor=world_to_camera_view(scene,camera,Vector((0,0,0)))
  # Check both ground basis vectors against math.js: x=(x-sign*y)/sqrt(2), y=(sign*x+y)/(2*sqrt(2)).
  for point in [(1,0),(0,1)]:
   q=world_to_camera_view(scene,camera,Vector((point[0],-point[1],0)))
   actual=((q.x-anchor.x)*130,(anchor.y-q.y)*130);expected=((point[0]-sign*point[1])/math.sqrt(2),(sign*point[0]+point[1])/(2*math.sqrt(2)))
   if any(abs(a-b)>1e-5 for a,b in zip(actual,expected)):raise RuntimeError(f'Projection mismatch: {id} {sign} {point}: {actual} != {expected}')
  (OUT/(id+suffix+'.json')).write_text(json.dumps({'asset':id,'pixelsPerMeter':1600/130,'anchor':[anchor.x*1600,(1-anchor.y)*1600],'view':sign,'projection':'game-east-south-v1','source':'scripts/blender/render-cozy-square-facades.py'},indent=2),encoding='utf-8')
  scene.render.filepath=str(OUT/(id+suffix+'.png'));bpy.ops.render.render(write_still=True)
 for obj in set(scene.objects)-before:bpy.data.objects.remove(obj,do_unlink=True)
