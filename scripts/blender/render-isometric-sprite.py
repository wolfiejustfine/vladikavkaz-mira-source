"""Bake the existing, unchanged hotel into an RGBA sprite for the Canvas prototype.

Run in an isolated background Blender with alexandrovsky.blend already loaded.
World axes: x east, y south (game z). Camera elevation 30 degrees, azimuth 45.
No save_as_mainfile: the artist's .blend and the live Blender session are untouched.
"""
import bpy
import json
import math
import sys
from pathlib import Path
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

if not bpy.app.background:
    raise RuntimeError('Use a separate background Blender process')
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'artifacts/isometric2d'
OUT.mkdir(parents=True, exist_ok=True)
southwest = '--southwest' in sys.argv
suffix = '-sw' if southwest else ''
scene = bpy.context.scene
collection = bpy.data.collections['EXPORT_alexandrovsky']
for obj in scene.objects:
    obj.hide_render = obj not in list(collection.all_objects) or not obj.name.startswith('vis_')

camera_data = bpy.data.cameras.new('Canvas bake camera')
camera = bpy.data.objects.new('Canvas bake camera', camera_data)
scene.collection.objects.link(camera)
target = Vector((0, 0, 5))
camera.location = target + Vector((-80 if southwest else 80, -80, math.sqrt(2) * 80 * math.tan(math.pi / 6)))
camera.rotation_euler = (target-camera.location).to_track_quat('-Z', 'Y').to_euler()
camera_data.type = 'ORTHO'
camera_data.ortho_scale = 64
scene.camera = camera

sun_data = bpy.data.lights.new('Canvas soft sun', 'SUN')
sun_data.energy = 2.1
sun_data.angle = .16
sun = bpy.data.objects.new('Canvas soft sun', sun_data)
scene.collection.objects.link(sun)
sun.rotation_euler = (.55, -.48, -.55)
scene.world.use_nodes = True
scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value = (.58, .64, .71, 1)
scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value = .65
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 1600
scene.render.resolution_y = 1600
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.filepath = str(OUT / f'alexandrovsky{suffix}-full.png')
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'None'
scene.view_settings.exposure = 0
scene.view_settings.gamma = 1
bpy.context.view_layer.update()
anchor = world_to_camera_view(scene, camera, Vector((0, 0, 0)))
meta = {'asset': 'alexandrovsky', 'pixelsPerMeter': 25,
        'anchor': [anchor.x * 1600, (1-anchor.y) * 1600],
        'cameraElevationDegrees': 30, 'cameraAzimuthDegrees': -45 if southwest else 45,
        'source': 'assets/blender/alexandrovsky.blend',
        'gameOrigin': [-108, 0, -672]}
(OUT / f'render{suffix}.json').write_text(json.dumps(meta, indent=2), encoding='utf-8')
bpy.ops.render.render(write_still=True)
print('Canvas source render:', scene.render.filepath)
