# Cozy modeled people and street furniture

The Canvas prototype uses original low-poly meshes, authored and rendered by `scripts/blender/render-cozy-people-props.py`, for the player and NPCs, leafy trees, firs, shrubs, hedges, benches, lamps and tram-stop signs. Each is rendered independently for the two fixed isometric views. Characters have an idle pose and two walking poses; their jacket colors are applied to the red material in the cached sprite, leaving the shading intact. The same meshes are reused across the scene. Furniture rotations and existing position/collision geometry remain independent.

Run Blender in background with `blender -b -t 2 --python scripts/blender/render-cozy-people-props.py`, then `python scripts/prepare-cozy-people-props.py` to crop and compress transparent WebPs and update the manifest and hashes. Rendered geometry is authored in the script, without third-party textures. The game still composites pre-rendered images on Canvas; it is not a real-time 3D scene.

The tram now uses independently rendered low-poly images for both views, directions and five door positions; see `docs/cozy-tram.md`. Background building and flower models and the matching projected ground art are documented in `docs/cozy-environment.md`.
