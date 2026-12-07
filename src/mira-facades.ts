// The old isometric prototype uses a local origin [-108, -672] in metres.
// These are separate author-made GLBs, derived from its photographed facades.
// The division of the 34–36 shared OSM footprint is estimated, not cadastral.
export const MIRA_FACADES = [
  { id: 'mira34', file: 'mira34-facade.glb', chunk: '-1:-4', position: [-47.71855, 0, -754.116504] },
  { id: 'mira36', file: 'mira36-facade.glb', chunk: '-1:-4', position: [-51.4298565, 0, -779.99732] },
  { id: 'mira38', file: 'mira38-facade.glb', chunk: '-1:-5', position: [-47.7625, 0, -805.0155] },
  { id: 'mira40', file: 'mira40-facade.glb', chunk: '-1:-5', position: [-51.531, 0, -833.3] },
  { id: 'mira42', file: 'mira42-facade.glb', chunk: '-1:-5', position: [-66.176, 0, -888.2745] },
  { id: 'mira44', file: 'mira44-facade.glb', chunk: '-1:-5', position: [-68.482, 0, -911.8985] },
] as const;
