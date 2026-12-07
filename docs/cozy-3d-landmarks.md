# Alexandrovsky and Lenin Square — cozy 3D landmark pass

Local preview: http://127.0.0.1:5189/prototypes/lenina-2d/index.html

The hotel uses the existing authored Blender model, recoloured with matte stone, blue glazing and a softer sun, then rendered orthographically for both camera angles. Its real-world footprint and interaction point remain unchanged. The monument and fountain are newly built low-poly meshes, rendered in the same two views and lighting. Their forms are deliberately simplified artistic interpretations. The square retains the mapped paving, planting beds, trees, benches and routes; its flowers and greenery use the previous warm/faceted pass.

The actual game is still Canvas 2D: six cropped WebP sprites are pre-rendered from 3D and composited in depth order. This supports the existing gameplay and phone controls without claiming real-time 3D lighting or freely rotating the camera. It is an exploratory visual slice and surrounding buildings still use their previous procedural style.

Reproduce (Blender 5.2, installed locally):

1. `blender --factory-startup -b assets/blender/alexandrovsky.blend -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-isometric.py`
2. Repeat with `-- --southwest`.
3. `blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square.py`
4. `python scripts/prepare-cozy-sprites.py` crops transparency, adjusts anchors, writes WebP and SHA-256 metadata. Background Blender never saves to the original .blend.

Source renders and QA captures in artifacts/cozy-isometric2d/, artifacts/cozy-square-3d/ and artifacts/cozy-3d-square*.png. The generated WebPs/metadata are in public/prototypes/lenina-2d/. Each view is independently rendered; anchors and hashes have automated checks. The source user reference image and map photographs are not game textures.

Verification: 75 tests, desktop both views and phone emulation, POI, quest journal and tram boarding; no JS errors. Production build passed. Physical phones are not tested. The prototype is local and has not been published.
