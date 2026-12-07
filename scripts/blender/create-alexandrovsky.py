"""Create the editable example once in a separate background Blender process.

Blender axes: +X east, +Y north, +Z up. The GLB exporter maps these to the game axes.
The .blend is the editable source; normal subsequent exports never rerun this generator.
"""
import bpy
import bmesh
import math
import sys
import importlib.util
from pathlib import Path
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
BLEND = ROOT / 'assets/blender/alexandrovsky.blend'
GLB = ROOT / 'public/models/alexandrovsky.glb'
ORIGIN = (-108, -672)
if not bpy.app.background:
    raise RuntimeError('Run this seed generator in background Blender, not an open artist scene')
if BLEND.exists():
    raise RuntimeError(f'Editable source already exists; export it instead: {BLEND}')
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.context.scene.unit_settings.system = 'METRIC'
bpy.context.scene.unit_settings.scale_length = 1
collection = bpy.data.collections.new('EXPORT_alexandrovsky')
bpy.context.scene.collection.children.link(collection)
buffers, materials = {}, {}
SECTION = 'shell'


def srgb(v):
    return v / 12.92 if v < .04045 else ((v + .055) / 1.055) ** 2.4


def material(name, color, rough=.85, metal=0, emission=None):
    mat = bpy.data.materials.new('alex_' + name)
    mat.use_nodes = True
    shader = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    rgb = tuple(srgb(int(color[i:i+2], 16) / 255) for i in (1, 3, 5))
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Roughness'].default_value = rough
    shader.inputs['Metallic'].default_value = metal
    if emission:
        shader.inputs['Emission Color'].default_value = (*rgb, 1)
        shader.inputs['Emission Strength'].default_value = emission
    mat.diffuse_color = (*rgb, 1)
    materials[name] = mat


for name, color in [('plaster', '#bfc2b3'), ('ivory', '#e4e0ce'), ('stone', '#929b8e'),
                    ('base', '#858c83'), ('pilaster', '#c4c8b7'), ('course', '#aab29f'),
                    ('date', '#7b6046'), ('flag', '#a83436')]:
    material(name, color)
material('glass', '#426066', .18, .28)
material('reflection', '#739092', .2, .35)
material('iron', '#253c37', .49, .6)
material('mullion', '#8d927f', .5, .5)
material('gold', '#c3a364', .4, .65)
material('bulb', '#ffd7a3', .3, 0, 2)


def convert(p):
    return (p[0] - ORIGIN[0], -(p[2] - ORIGIN[1]), p[1])


def add(vertices, faces, mat, section=None):
    key = (section or SECTION, mat)
    v, f = buffers.setdefault(key, ([], []))
    offset = len(v)
    v.extend(convert(p) for p in vertices)
    f.extend(tuple(offset + i for i in face) for face in faces)


class Front:
    def __init__(self, a, b):
        self.a = a
        self.length = math.dist(a, b)
        self.tx, self.tz = ((b[i] - a[i]) / self.length for i in (0, 1))
        self.nx, self.nz = -self.tz, self.tx

    def p(self, u, y, d=0):
        return (self.a[0] + self.tx * u + self.nx * d, y, self.a[1] + self.tz * u + self.nz * d)


FACES = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
def box(p, size, mat, front=None, section=None):
    w, h, d = (v / 2 for v in size)
    local = [(-w,-h,-d), (w,-h,-d), (w,h,-d), (-w,h,-d), (-w,-h,d), (w,-h,d), (w,h,d), (-w,h,d)]
    vertices = [tuple(a + b for a, b in zip(p, q)) for q in local]
    if front:
        vertices = [front.p(*q) for q in vertices]
    add(vertices, FACES, mat, section)


def cylinder(x, y, z, radius, height, mat, sides=32):
    vertices = [(x + math.cos(i * math.tau / sides) * radius, y + sign * height / 2, z + math.sin(i * math.tau / sides) * radius) for sign in (-1, 1) for i in range(sides)]
    faces = [tuple(range(sides-1, -1, -1)), tuple(range(sides, sides*2))]
    faces.extend((i, (i+1) % sides, (i+1) % sides + sides, i+sides) for i in range(sides))
    add(vertices, faces, mat)


def shape(front, u, bottom, width, height, back, depth, mat):
    r = width / 2
    outline = [(-r, 0), (r, 0)] + [(math.cos(i * math.pi / 18) * r, height-r + math.sin(i * math.pi / 18) * r) for i in range(19)]
    vertices = [front.p(u+x, bottom+y, d) for d in (back, back+depth) for x, y in outline]
    n = len(outline)
    faces = [tuple(range(n-1, -1, -1)), tuple(range(n, n*2))]
    faces.extend((i, (i+1) % n, (i+1) % n+n, i+n) for i in range(n))
    add(vertices, faces, mat)


def panel(front, u, y, w, h, mat='ivory', depth=.2, d=.15):
    box((u, y, d), (w, h, depth), mat, front)


font_path = Path('C:/Windows/Fonts/georgia.ttf')
font = bpy.data.fonts.load(str(font_path)) if font_path.exists() else None
def label(front, u, y, d, body, size, name):
    curve = bpy.data.curves.new(name, 'FONT')
    curve.body, curve.size, curve.align_x, curve.align_y = body, size, 'CENTER', 'CENTER'
    curve.extrude, curve.resolution_u = .002, 4
    if font:
        curve.font = font
    obj = bpy.data.objects.new('vis_' + name, curve)
    collection.objects.link(obj)
    obj.location = convert(front.p(u, y, d))
    basis = Matrix(((front.tx, 0, front.nx), (-front.tz, 0, -front.nz), (0, 1, 0)))
    obj.rotation_euler = basis.to_euler()
    curve.materials.append(materials['gold'])


ring = [(-124.108,-685.591), (-122.487,-671.527), (-120.335,-654.552), (-97.874,-656.895), (-94.695,-658.617), (-93.212,-660.895), (-95.534,-689.234), (-110.351,-687.024)]
verts = [(x, y, z) for y in (.04, 13.15) for x,z in ring]
n = len(ring)
shell_faces = [tuple(range(n-1,-1,-1)), tuple(range(n,n*2))] + [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
add(verts, shell_faces, 'plaster')
add(verts, shell_faces, 'base', 'COL_BODY')
fronts = [Front((-120.335,-654.552),(-97.874,-656.895)), Front((-93.212,-660.895),(-95.534,-689.234))]
for index, front in enumerate(fronts):
    SECTION = 'square' if index == 0 else 'mira'
    bays = 4 if index == 0 else 5
    step = front.length / bays
    for y, h, mat, d in [(.35,.65,'base',.38), (10.25,.4,'ivory',.58), (10.65,.19,'stone',.32), (12.48,.22,'ivory',.55), (12.85,.34,'pilaster',.85), (13.1,.15,'ivory',1.05)]:
        panel(front, front.length/2, y, front.length+.3, h, mat, d)
    for i in range(bays):
        u, w = (i+.5)*step, step*.65
        shape(front, u, .73, w+.46, 8.97, .06, .3, 'ivory')
        shape(front, u, .85, w, 8.7, .38, .025, 'glass')
        panel(front, u, .72, w+.75, .18, 'ivory', .65, .25)
        for row in range(1,7):
            panel(front, u, .85+8.7/7*row, w, .045, 'mullion', .055, .45)
        for offset in (-.31,.31):
            panel(front, u+w*offset, 5.15, .055, 8.6, 'mullion', .055, .45)
        panel(front, u-w*.22, 5.2, w*.17, 6.0, 'reflection', .009, .425)
        panel(front, u, 5.1, w, .43, 'date', .11, .51)
        label(front, u, 5.12, .59, '2012' if i == 1 else '1935', .19, f'date_{index}_{i}')
        panel(front, u, 11.52, w*.68+.34, 1.31, 'ivory', .22, .16)
        panel(front, u, 11.52, w*.68, .97, 'glass', .09, .32)
        panel(front, u, 11.52, .055, .97, 'ivory', .07, .41)
        panel(front, u, 11.56, w*.68, .055, 'ivory', .07, .41)
    for i in range(bays+1):
        u = i*step
        panel(front,u,5.35,.72,9.7,'pilaster',.6,.26)
        panel(front,u,10.12,1.08,.32,'ivory',.75,.28)
        panel(front,u,.55,.96,.65,'stone',.66,.27)
        for j in range(9):
            panel(front,u,1.1+j*.44,.73,.025,'stone',.012,.568)
        for offset in (-.19,-.09,0,.09,.19):
            panel(front,u+offset,7.9,.025,3.6,'ivory',.045,.585)
    for i in range(int(front.length/.52)):
        panel(front,.28+i*.52,12.54,.2,.24,'ivory',.28,.58)
    label(front,front.length/2,13.55,.72,'ГРАНД-ОТЕЛЬ  АЛЕКСАНДРОВСКИЙ',.42,f'roof_sign_{index}')

SECTION = 'corner'
cylinder(-96.4,6.65,-660.2,3.14,13.3,'plaster')
SECTION = 'COL_CORNER'
cylinder(-96.4,6.65,-660.2,3.14,13.3,'base',16)
SECTION = 'corner'
for i in range(18):
    cylinder(-96.4,1.1+i*.5,-660.2,3.18,.035,'course')
for y in (.38,10.3,12.55,13.1):
    cylinder(-96.4,y,-660.2,3.38 if y>12 else 3.18,.22,'ivory')
for i in range(14):
    a = i*math.pi/26
    cylinder(-96.4+math.cos(a)*3.17,11.35,-660.2+math.sin(a)*3.17,.035,1.55,'ivory',8)
SECTION = 'entrance'
front = fronts[0]
panel(front,front.length/2,2.9,8,.22,'iron',2.5,1.3)
for i, u in enumerate((front.length/2-3.8,front.length/2+3.8)):
    box((u,1.48,2.35),(.085,2.8,.085),'iron',front)
    box((u,1.48,2.35),(.13,2.8,.13),'base',front,f'COL_POST_{i}')
panel(front,front.length/2,2.67,8.05,.21,'iron',.12,2.55)
label(front,front.length/2,2.67,2.64,'АЛЕКСАНДРОВСКИЙ',.22,'canopy_sign')
for i in range(4):
    u = front.length/2-2.2+i*1.5
    box((u,3.62,1.15),(.025,1.35,.025),'mullion',front)
    panel(front,u+.27,4.05,.6,.38,'flag',.025,1.18)
for u in (front.length/2-2.8,front.length/2+2.8):
    panel(front,u,2.72,.5,.05,'bulb',.38,1.5)

for (section, mat), (vertices, faces) in buffers.items():
    name = 'col_body' if section == 'COL_BODY' else 'col_corner' if section == 'COL_CORNER' else 'col_post_' + section[-1] if section.startswith('COL_POST') else f'vis_{section}_{mat}'
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.validate()
    bm = bmesh.new(); bm.from_mesh(mesh); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new(name, mesh); collection.objects.link(obj)
    mesh.materials.append(materials[mat])
    if name.startswith('col_'):
        obj.display_type = 'WIRE'; obj.hide_render = True
    elif mat == 'bulb':
        obj['nightEmissive'] = 2.5


def anchor(name, position, **extras):
    obj = bpy.data.objects.new(name, None); collection.objects.link(obj)
    obj.empty_display_type = 'SPHERE'; obj.empty_display_size = .3
    obj.location = convert(position)
    for key,value in extras.items():
        obj[key] = value
    return obj


anchor('poi_architecture', (-113,1.8,-651), title='Архитектура «Александровского»',
       description='Перед вами гостиница «Александровский» у площади Ленина. Обратите внимание на высокие арочные окна, переплёты, широкие карнизы и скруглённый угол.\n\nОбойдите угол здания: так лучше видны рустовка и ритм бокового фасада.',
       radius=7.0, sourceUrl='https://www.openstreetmap.org/way/165504111')
anchor('biz_hotel', (-95,1.8,-653), title='Гранд-отель «Александровский»',
       description='Гостиница на проспекте Мира, рядом с площадью Ленина.\n\nОсмотрите главный вход и угловой фасад, затем продолжите прогулку по историческому центру.',
       address='Проспект Мира, 29', radius=6.0, sourceUrl='https://www.openstreetmap.org/way/165504111')
for i,u in enumerate((front.length/2-2.8, front.length/2+2.8)):
    anchor('light_canopy_' + str(i+1), front.p(u,2.65,1.55), intensity=42.0, distance=13.0, color='#ffd7a3')

# Preview camera and lights are outside the exported collection.
preview = bpy.data.collections.new('PREVIEW_ONLY'); bpy.context.scene.collection.children.link(preview)
camera_data = bpy.data.cameras.new('Preview camera'); camera = bpy.data.objects.new('Preview camera',camera_data); preview.objects.link(camera)
camera.location = (39,-47,20); camera.rotation_euler = (Vector((0,0,6))-camera.location).to_track_quat('-Z','Y').to_euler()
bpy.context.scene.camera = camera
sun_data = bpy.data.lights.new('Preview sun','SUN'); sun = bpy.data.objects.new('Preview sun',sun_data); preview.objects.link(sun); sun.rotation_euler = (.6,-.5,-.4); sun_data.energy = 2
bpy.context.scene.world.color = (.3,.3,.3)
bpy.context.scene['asset_id'] = 'alexandrovsky'
bpy.context.scene['game_origin'] = '[-108, 0, -672]'
bpy.context.scene['export_collection'] = collection.name
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == 'VIEW_3D':
            space = area.spaces.active
            space.shading.color_type = 'MATERIAL'
            space.region_3d.view_location = (0,0,7)
            space.region_3d.view_rotation = camera.rotation_euler.to_quaternion()
            space.region_3d.view_distance = 55
BLEND.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND), compress=True)
spec = importlib.util.spec_from_file_location('city_export', Path(__file__).with_name('export-model.py'))
module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
module.export_model(GLB,collection.name)
print('Editable Blender source and GLB example are ready.')
