"""Export only the artist's EXPORT_* collection, including hidden helper meshes and extras."""
import bpy
import json
import sys
from pathlib import Path


def export_model(output, collection_name):
    collection = bpy.data.collections.get(collection_name)
    if collection is None:
        raise RuntimeError(f"Missing export collection: {collection_name}")
    bpy.ops.object.select_all(action='DESELECT')
    for obj in collection.all_objects:
        obj.hide_set(False)
        obj.select_set(True)
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    options = dict(filepath=str(output), export_format='GLB', use_selection=True,
                   use_visible=False, use_renderable=False, export_extras=True,
                   export_yup=True, export_animations=False, export_cameras=False,
                   export_lights=False, export_apply=True, export_materials='EXPORT',
                   export_texcoords=True, export_normals=True, export_image_format='AUTO',
                   export_copyright='Original stylized geometry; OSM footprint, ODbL attribution in app')
    available = bpy.ops.export_scene.gltf.get_rna_type().properties
    for name, value in options.items():
        if name not in available:
            raise RuntimeError(f"This Blender exporter is missing {name}")
        prop = available[name]
        enum_values = {item.identifier for item in prop.enum_items} if prop.type == 'ENUM' else set()
        if enum_values and value not in enum_values:
            raise RuntimeError(f"Unsupported exporter setting: {name}={value}")
    result = bpy.ops.export_scene.gltf(**options)
    if 'FINISHED' not in result:
        raise RuntimeError('GLB export did not finish')
    print(json.dumps({'exported': str(output), 'objects': len(collection.all_objects), 'bytes': output.stat().st_size}))


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    export_model(args[0], args[1])
