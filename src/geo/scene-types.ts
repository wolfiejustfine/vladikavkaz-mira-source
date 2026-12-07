import type { Position } from '../player';
import type { UrbanProp, UrbanKind } from '../urban-models';
import type { TourDefinition } from '../tour';

export interface SceneChunk { id: string; file: string; bounds: number[]; triangles: number; bytes: number; sha256: string }
export interface SceneManifest {
  schemaVersion: 1;
  sourceSha256: string;
  districtFileSha256: string;
  tileSizeMeters: number;
  bounds: number[];
  chunks: SceneChunk[];
  collision: { file: string; bytes: number; triangles: number; sha256: string };
  decorations: { trees: { x: number; z: number; size: number }[]; provenance: string };
  urban: { street: UrbanProp[]; counts: Record<UrbanKind,number>; prototypeTriangles:number; provenance:string };
  stats: { buildingSources: number; renderTriangles: number; bridgeSources: number };
  landmarks: { id: string; label: string; osmId: string; position: number[]; front: number[][]; style: string; bodyHeight: number; references: string[] }[];
  assumptions: string[];
}
export interface WalkPoi { id: string; label: string; position: Position; yaw: number; pitch?: number; sourcePath: string }
export interface WalkNavigation {
  schemaVersion: 1;
  sourceSha256: string;
  collisionSha256: string;
  spawn: Position;
  pois: WalkPoi[];
  landmarkViews: WalkPoi[];
  tour: TourDefinition;
  routes: { id: string; label: string; points: number[][]; lengthMeters: number }[];
}
