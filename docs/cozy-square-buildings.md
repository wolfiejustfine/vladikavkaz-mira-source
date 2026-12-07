# Cozy buildings around Lenin Square

The theatre, Officers’ House and the adjacent context building use original Blender-generated low-poly imagery in the two existing isometric views. They retain the mapped footprints and the theatre and Officers’ House height volumes from the existing facade constructor. See `square-facades.md` for photo references and their limitations: the Officers’ House front is a stylised reconstruction and undocumented side openings are approximate. The adjacent building is a context estimate.

The theatre and Officers’ House use the baked views only while their facade settings match the baked default. Saved custom settings continue to render with the editable procedural facade; restoring defaults brings back the baked view. Static building shadows are baked into the Canvas ground sprite.

To regenerate, from the repository root with Node, Blender 5.2 and Python with Pillow installed:

```sh
node scripts/export-cozy-facade-geometry.mjs
blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square-facades.py
python scripts/prepare-cozy-facades.py
npm test
```

Intermediate geometry and full-size PNGs are written under `artifacts/cozy-square-facades/`; the runtime uses cropped WebPs and their anchors and original facade settings in `public/prototypes/lenina-2d/`.

## Prospekt Mira 26 and 28

Two further low-poly buildings use the same footprint and camera pipeline. No. 26 has a taller three-arch section, balcony and striped shop awnings; No. 28 has a sage facade, two balconies and a central rosette. These are simplified interpretations of the dated Rartat photographs linked in `facades.json` and described in `facade-constructor.md`; roofs, rear walls, dimensions and details remain approximate. No photo is embedded as a texture. Saved facade edits fall back to the procedural constructor rendering.

For just this pair, use `blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square-facades.py -- --only-mira` before the preparation script.

## Projection alignment

The game uses east/south ground coordinates; the Blender camera uses east/north. The building renderer reflects the entire scene geometry on the north/south axis before either camera render. It validates the projected ground basis vectors against `math.js` at render time; this keeps roofs, walls, anchors, footprints, street alignment and collision geometry in the same coordinate system. The output metadata records `game-east-south-v1`. Do not mirror sprites after rendering or rotate the footprints to compensate.

## Prospekt Mira 30 and 32

No. 30 uses ten upper windows and an asymmetric ground-floor rhythm of shop entrances and closed shutters; No. 32 has five arched upper windows with light frames and a muted rose-grey facade. The stylised 3D geometry refers to the Rartat photographs of 17 January 2020 linked in `facades.json` and `facade-constructor.md`. Dimensions, roofs, side and rear elevations are estimates; photos are not embedded as textures. Both fixed views use the corrected game east/south projection and preserve the original footprints, collision geometry and facade-editor fallback.

To rebuild only this pair, first export geometry as above, then run `blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square-facades.py -- --only-mira30-32` followed by `python scripts/prepare-cozy-facades.py mira30 mira32`.

## Prospekt Mira 34 and 36

No. 34 has a raised five-window central tier, arched windows, a pediment and balcony; No. 36 has two pink shades, raised panels and a wide closed gate. These are stylised models based on Rartat's 2020 and 2022 facade photographs listed in `facades.json` and `facade-constructor.md`; photos are not used as textures. Side and rear elevations and roof forms are estimates. The two buildings divide one mapped footprint at a documented approximate line; it is not a surveyed property boundary. Existing footprints, collision geometry and facade-editor fallback are preserved.

To rebuild only this pair, first export geometry as above, then run `blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square-facades.py -- --only-mira34-36` followed by `python scripts/prepare-cozy-facades.py mira34 mira36`.

## Prospekt Mira 38 and 40

No. 38 has wide glazed bays, metal canopies, a central entrance and a stepped attic; No. 40 has a light green facade, balcony and a corner turret. The stylised geometry uses the Rartat photographs dated 2020 and 2022 listed in `facades.json` and `facade-constructor.md`; the photos are not embedded in the assets. Rear and side elevations and details are approximate. The original non-convex mapped outlines, including the courtyard recesses, remain unchanged, as do collision geometry and facade-editor fallback.

To rebuild only this pair, first export geometry as above, then run `blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square-facades.py -- --only-mira38-40` followed by `python scripts/prepare-cozy-facades.py mira38 mira40`.

## Prospekt Mira 42 and 44

No. 42 has a pale green facade and twin rounded attic ornaments; No. 44 has a cream facade and a covered balcony with dark railings. These stylised models use the Rartat 2020 and 2022 photographs listed in `facades.json` and `facade-constructor.md` as references; no photos are embedded in the assets. Roofs, rear and side elevations, and small details are approximate. Original mapped footprints, collision geometry, the corrected game projection and the facade-editor fallback are preserved.

To rebuild only this pair, first export geometry as above, then run `blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square-facades.py -- --only-mira42-44` followed by `python scripts/prepare-cozy-facades.py mira42 mira44`.

## Prospekt Mira 46 and 48

No. 46 has a red-brick facade and projecting entrance portal; No. 48 has a covered balcony, brick attics and shopfronts. These stylised models use the Rartat 2022 photographs listed in `facades.json` and `facade-constructor.md` as references; no photographs are embedded in the assets. The historic two-storey No. 48 is separate from the five-storey building mapped nearby. Roofs, rear and side elevations and fine details are estimates. Original mapped footprints, collision geometry, corrected projection and facade-editor fallback are preserved.

To rebuild only this pair, first export geometry as above, then run `blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square-facades.py -- --only-mira46-48` followed by `python scripts/prepare-cozy-facades.py mira46 mira48`.

## Prospekt Mira 50 and 52

No. 50 is the five-storey House of Fashion with horizontal glass bands and a sign based on the 2020 facade reference. No. 52 is a two-storey green historic corner building with arched windows, balconies, gabled attics and a chamfered corner. The stylised models use Rartat's 2020 and 2022 photographs listed in `facades.json` and `facade-constructor.md`; photographs are not embedded in the assets. Roofs, hidden elevations and small details remain approximations. The mapped outlines, including No. 52's courtyard recess, corrected projection, collision geometry and facade-editor fallback are preserved. No. 50 retains the project's documented address mapping between the source OSM tag and the photographed building.

To rebuild only this pair, first export geometry as above, then run `blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square-facades.py -- --only-mira50-52` followed by `python scripts/prepare-cozy-facades.py mira50 mira52`. The sign requires an installed Cyrillic Arial or DejaVu Sans font; the font is used only to render the sign.

## Prospekt Mira 54 and 55

No. 54 has a light facade, balconies and rounded attic details; No. 55 has brick walls, balconies and a low drum at the corner. The stylised models use the Rartat 2022 and Bok 2016 photographs listed in `facades.json` and `facade-constructor.md`; photographs are not embedded in the assets. Roofs, unseen elevations and small decorative details are approximate. Original mapped outlines, corrected projection, collision geometry and facade-editor fallback are preserved.

No. 54's inner courtyard is a true opening in both the wall volume and roof. The Blender generator tessellates the mapped polygon with its inner ring and checks the triangulated area against outer area minus courtyard area before rendering. The static ground shadow also uses the courtyard ring.

To rebuild only this pair, first export geometry as above, then run `blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square-facades.py -- --only-mira54-55` followed by `python scripts/prepare-cozy-facades.py mira54 mira55`.

## Prospekt Mira 31 and 33

No. 31 has a deep green facade, balcony canopy and pointed central attic; No. 33 has a warm white facade, five roof ornaments and multiple balconies. These stylised models use Rartat's 2020 and 2022 photographs listed in `facades.json` and `facade-constructor.md`; photos are not embedded. The mapped address attribution for No. 31 and the subdivision between Nos. 33 and 35 are approximate, not cadastral boundaries. Roofs, rear elevations and decorative details are simplified. Existing mapped outlines, corrected projection, collision geometry and facade-editor fallback are preserved.

To rebuild only this pair, first export geometry as above, then run `blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square-facades.py -- --only-mira31-33` followed by `python scripts/prepare-cozy-facades.py mira31 mira33`.

## Prospekt Mira 35 and 37

No. 35 has a dusty-pink facade, striped awnings and circular attic openings. No. 37 has adjoining light and coral facades with balconies and roof ornaments. These stylised models use Rartat's 2020 photographs listed in `facades.json` and `facade-constructor.md`; photos are not embedded. The map attribution and division between Nos. 33 and 35, and the 54/46 split between No. 37's two frontages, are estimates. Roofs, rear elevations and fine details are simplified. Existing outlines, corrected projection, collision geometry and facade-editor fallback are preserved.

To rebuild only this pair, first export geometry as above, then run `blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square-facades.py -- --only-mira35-37` followed by `python scripts/prepare-cozy-facades.py mira35 mira37`.

## Prospekt Mira 39 and 41

No. 39 has a dark storefront and two residential floors with balconies; No. 41 is a single-storey red brick corner with shop windows, dark awnings and a chamfered entry. These stylised models use Rartat's 2020 and 2022 photographs listed in `facades.json` and `facade-constructor.md`; photos are not embedded. Roofs, rear elevations and fine details are simplified. Existing mapped outlines, corrected projection, collision geometry and facade-editor fallback are preserved.

To rebuild only this pair, first export geometry as above, then run `blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square-facades.py -- --only-mira39-41` followed by `python scripts/prepare-cozy-facades.py mira39 mira41`.

## Prospekt Mira 43, 45, 47, 49, 51 and 53

The last six photo-referenced avenue facades now have stylised renders in both camera views. The treatment distinguishes No. 43's brick and pale frames, No. 45's light facade and green ground floor, No. 47's rose upper storey and stepped attics, No. 49's rusticated lower level and corner balcony, No. 51's ochre frontage and covered balcony, and the former Gigant cinema's brick facade and roof spires. These are original stylised models based on dated photographs listed in `facades.json` and `facade-constructor.md`; no photos are embedded. Roofs, rear elevations and small details are approximate. The corrected projection, source outlines, collision geometry and facade-editor fallback remain unchanged.

To rebuild these six, first export geometry as above, then run `blender --factory-startup -b -t 4 --python-exit-code 1 --python scripts/blender/render-cozy-square-facades.py -- --only-mira-finish` followed by `python scripts/prepare-cozy-facades.py mira43 mira45 mira47 mira49 mira51 mira53`.
