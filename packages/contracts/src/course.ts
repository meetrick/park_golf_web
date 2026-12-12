/** 오른손 좌표계. X는 오른쪽, Y는 위, -Z는 전방이다. */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface GroundPoint {
  readonly x: number;
  readonly z: number;
}

export interface VersionRef {
  readonly id: string;
  readonly version: string;
}

export type CourseVersion = VersionRef;
export type RulesetVersion = VersionRef;

export type SurfaceKind = 'tee' | 'fairway' | 'rough' | 'green' | 'sand' | 'water';

export interface SurfaceZone {
  readonly kind: SurfaceKind;
  readonly boundaryM: readonly GroundPoint[];
}

export interface HeightGrid {
  readonly originM: GroundPoint;
  readonly spacingM: number;
  readonly columns: number;
  readonly rows: number;
  /** Z 행, X 열 순서로 펼친 Y 고도 배열이다. */
  readonly heightsM: readonly number[];
}

export interface HoleDefinition {
  readonly id: string;
  readonly par: number;
  readonly teeM: Vec3;
  readonly cup: { readonly positionM: Vec3; readonly radiusM: number };
  readonly terrain: HeightGrid;
  readonly defaultSurface: SurfaceKind;
  readonly surfaceZones: readonly SurfaceZone[];
  readonly inBoundsM: readonly GroundPoint[];
}

export interface CourseDefinition {
  readonly schemaVersion: 1;
  readonly ref: CourseVersion;
  readonly name: string;
  readonly reconstruction: 'fictional' | 'inspired' | 'layout' | 'detailed';
  readonly holes: readonly HoleDefinition[];
}
