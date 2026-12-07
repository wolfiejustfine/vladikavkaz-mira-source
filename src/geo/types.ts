export type Point2 = [number, number];
export type Geometry =
  | { type: 'Point'; coordinates: Point2 }
  | { type: 'LineString'; coordinates: Point2[] }
  | { type: 'MultiLineString'; coordinates: Point2[][] }
  | { type: 'Polygon'; coordinates: Point2[][] }
  | { type: 'MultiPolygon'; coordinates: Point2[][][] };
export type Kind = 'building' | 'building-part' | 'road' | 'path' | 'plaza' | 'water' | 'waterway' | 'park' | 'rail' | 'tree';
export interface DistrictFeature {
  id: string;
  kind: Kind;
  name: string | null;
  geometry: Geometry;
  bounds: [number, number, number, number];
  source: { osmId: string; version: number | null; url: string };
  tags: Record<string, string>;
  height?: { meters: number; minMeters: number; method: 'height-tag' | 'levels-derived' | 'type-estimate'; assumed: boolean; levels: number | null; assumedFloorMeters: number | null; issues: string[] };
  width?: { meters: number; method: 'width-tag' | 'lanes-derived' | 'class-estimate'; assumed: boolean };
  elevation?: { layer: number; bridge: boolean; tunnel: boolean; meters: null };
  areaM2?: number;
  lengthM?: number;
}
export interface Anchor { id: string; label: string; osmId: string; found: boolean; position: Point2 | null }
export interface DistrictData {
  schemaVersion: 1;
  id: string;
  name: string;
  coordinates: { units: 'metres'; axes: { x: 'east'; z: 'south'; y: 'up' }; originWgs84: { lon: number; lat: number }; projection: string; precisionMeters: number };
  source: { snapshotRetrievedAt: string; sha256: string; attribution: string; attributionUrl: string; license: string; licenseUrl: string };
  bounds: [number, number, number, number];
  aoi: Geometry;
  anchors: Anchor[];
  spawnCandidate: { position: Point2; sourcePath: string; distanceToSquareM: number; status: string; groundHeightMeters: null } | null;
  features: DistrictFeature[];
}
export interface DistrictReport {
  schemaVersion: 1;
  snapshotRetrievedAt: string;
  snapshotSha256: string;
  featureCount: number;
  counts: Partial<Record<Kind, number>>;
  areaKm2: number;
  sizeM: { width: number; depth: number };
  buildings: { count: number; explicitHeight: number; derivedFromLevels: number; typeEstimate: number };
  readyForNextStage: boolean;
  excluded: { id: string; kind: Kind; reason: string }[];
  unresolvedSurfaceRelations: unknown[];
  warnings: string[];
}
