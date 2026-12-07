# 3D camera orbit preview

The existing Three.js isometric view at `/?view=iso` has an azimuth orbit control. Drag the centre of the control or use the step buttons. It orbits the existing follow target at a fixed elevation; movement uses the current camera yaw. Resetting to the square restores the original camera angle.

This preview is the older real-time 3D district, not the cozy Canvas scene. The latter uses pre-rendered views of many Blender models, and its ground, interactions and camera projection are Canvas-specific. True continuous orbit in that game requires exporting and integrating its models into a real-time scene and adapting its gameplay, UI, collisions, quests, tram and saved facade settings. The preview does not perform that migration.

An experimental cozy 3D version is now available separately; see `docs/cozy-realtime.md` for the current implementation and remaining gaps.
