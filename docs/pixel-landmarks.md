# Pixel landmarks — local art pass, 18 November 2026

Alexandrovsky, the Lenin Square monument and the Soslan fountain have new code-authored isometric artwork. The reference image informed the warm peach stone, teal glazing and dark outlines; the real hotel footprint and photo references informed the shape, large arches, cornices, rounded corner and entrance canopy. This is an artistic interpretation, not a measured or pixel-for-pixel copy of the photograph or the reference artwork.

Square paving uses larger brick courses with warmer colours, while the mapped border, planting islands, flowerbeds, monument and fountain positions remain the existing shared map data. The monument and fountain use simplified, newly drawn pixel-style silhouettes. Existing pines, benches and lamps are not individually redrawn in this pass.

The renderer draws using world-space geometry and the current isometric view; sprites use 8 pixels per projected metre and are cached in the existing lifecycle. Scene canvas is displayed on a two-screen-pixel grid. Text and POI labels remain in the separate high-resolution overlay. Original hotel WebPs and their metadata are retained as historical assets but no longer requested by the game. No pixels from the supplied reference or map photographs are used as textures.

QA: 74 tests passed, build passed. Screenshots: artifacts/pixel-redraw-hotel.png and artifacts/pixel-redraw-reverse.png. Both camera views, desktop production preview, mobile emulation, journal and POI interaction checked. No physical phones tested. Work remains local; no deployment requested.
