# Cozy tram

The player rides the same route and car with the same stop and door timing. Its appearance is now an original stylized Blender mesh: blue body, red stripe, glazed panels, three sliding doors and a raised pantograph. The model follows the project's existing 71-412/car 485 reference notes in `public/prototypes/lenina-2d/tram-sources.json`; no source photographs are distributed. It is an interpretation rather than a measured model.

Reproduce with `blender --factory-startup -b -t 2 --python-exit-code 1 --python scripts/blender/render-cozy-tram.py`, then `python scripts/prepare-cozy-tram.py`. The generated manifest contains five door states for each direction and each independent view, cropped ground anchors and hashes. The 2D Canvas prototype composites these pre-rendered images; it does not render the mesh in real time.

`cozy-tram.js` transforms the rendered sprite using the track chord's existing quarter-degree yaw. It maps the long centreline exactly to the new projected rail direction and keeps verticals upright; the transverse cross-section is an approximation at bends. The transformed images and alpha masks use the existing bounded LRU cache. Track placement, colliders, door timing, boarding and sound logic are unchanged.
