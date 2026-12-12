import type {
  CourseDefinition,
  GroundPoint,
  HoleDefinition,
  SurfaceKind,
  SurfaceZone,
} from '@park-golf/contracts';
import {
  parseCourseJson,
  sampleHeightGridAt,
  validateCourse,
  type CourseValidationIssue,
  type CourseValidationResult,
} from '@park-golf/course-engine';
import defaultCourseJson from '../../../content/courses/practice-1hole.json?raw';

export interface RectBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export type ExportResult =
  | { readonly ok: true; readonly json: string; readonly issues: readonly CourseValidationIssue[] }
  | { readonly ok: false; readonly issues: readonly CourseValidationIssue[] };

export function createDefaultEditorCourse(): CourseDefinition {
  const parsed = parseCourseJson(defaultCourseJson);
  if (!parsed.ok) {
    throw new Error('기본 연습 코스 데이터를 로드할 수 없습니다.');
  }
  return parsed.course;
}

export function importCourseJson(jsonText: string): CourseValidationResult {
  return parseCourseJson(jsonText);
}

export function exportCourseJson(course: CourseDefinition): ExportResult {
  const validation = validateCourse(course);
  if (!validation.ok) {
    return { ok: false, issues: validation.issues };
  }
  return {
    ok: true,
    json: `${JSON.stringify(validation.course, null, 2)}\n`,
    issues: validation.issues,
  };
}

function updateHoleAt(
  course: CourseDefinition,
  holeIndex: number,
  updater: (hole: HoleDefinition) => HoleDefinition,
): CourseDefinition {
  const target = course.holes[holeIndex];
  if (!target) {
    return course;
  }
  const holes = [...course.holes];
  holes[holeIndex] = updater(target);
  return { ...course, holes };
}

export function updateCourseMeta(
  course: CourseDefinition,
  patch: {
    readonly name?: string;
    readonly id?: string;
    readonly version?: string;
    readonly reconstruction?: CourseDefinition['reconstruction'];
  },
): CourseDefinition {
  return {
    ...course,
    name: patch.name ?? course.name,
    ref: {
      id: patch.id ?? course.ref.id,
      version: patch.version ?? course.ref.version,
    },
    reconstruction: patch.reconstruction ?? course.reconstruction,
  };
}

export function updateHolePar(
  course: CourseDefinition,
  holeIndex: number,
  par: number,
): CourseDefinition {
  return updateHoleAt(course, holeIndex, (hole) => ({ ...hole, par }));
}

export function updateTeePosition(
  course: CourseDefinition,
  holeIndex: number,
  point: GroundPoint,
): CourseDefinition {
  return updateHoleAt(course, holeIndex, (hole) => ({
    ...hole,
    teeM: {
      x: point.x,
      y: Number(sampleHeightGridAt(hole.terrain, point).toFixed(4)),
      z: point.z,
    },
  }));
}

export function updateCupPosition(
  course: CourseDefinition,
  holeIndex: number,
  point: GroundPoint,
): CourseDefinition {
  return updateHoleAt(course, holeIndex, (hole) => ({
    ...hole,
    cup: {
      ...hole.cup,
      positionM: {
        x: point.x,
        y: Number(sampleHeightGridAt(hole.terrain, point).toFixed(4)),
        z: point.z,
      },
    },
  }));
}

export function updateTerrainCellHeight(
  course: CourseDefinition,
  holeIndex: number,
  col: number,
  row: number,
  heightM: number,
): CourseDefinition {
  return updateHoleAt(course, holeIndex, (hole) => {
    const index = row * hole.terrain.columns + col;
    if (index < 0 || index >= hole.terrain.heightsM.length) {
      return hole;
    }
    const heightsM = [...hole.terrain.heightsM];
    heightsM[index] = heightM;
    const terrain = { ...hole.terrain, heightsM };
    return {
      ...hole,
      terrain,
      teeM: {
        ...hole.teeM,
        y: Number(sampleHeightGridAt(terrain, hole.teeM).toFixed(4)),
      },
      cup: {
        ...hole.cup,
        positionM: {
          ...hole.cup.positionM,
          y: Number(sampleHeightGridAt(terrain, hole.cup.positionM).toFixed(4)),
        },
      },
    };
  });
}

function rectToPolygon(rect: RectBounds): readonly GroundPoint[] {
  return [
    { x: rect.minX, z: rect.minZ },
    { x: rect.maxX, z: rect.minZ },
    { x: rect.maxX, z: rect.maxZ },
    { x: rect.minX, z: rect.maxZ },
  ];
}

export function addRectangularSurfaceZone(
  course: CourseDefinition,
  holeIndex: number,
  kind: SurfaceKind,
  rect: RectBounds,
): CourseDefinition {
  const zone: SurfaceZone = { kind, boundaryM: rectToPolygon(rect) };
  return updateHoleAt(course, holeIndex, (hole) => ({
    ...hole,
    surfaceZones: [...hole.surfaceZones, zone],
  }));
}

export function removeSurfaceZone(
  course: CourseDefinition,
  holeIndex: number,
  zoneIndex: number,
): CourseDefinition {
  return updateHoleAt(course, holeIndex, (hole) => ({
    ...hole,
    surfaceZones: hole.surfaceZones.filter((_, index) => index !== zoneIndex),
  }));
}

export function updateRectangularInBounds(
  course: CourseDefinition,
  holeIndex: number,
  rect: RectBounds,
): CourseDefinition {
  return updateHoleAt(course, holeIndex, (hole) => ({
    ...hole,
    inBoundsM: rectToPolygon(rect),
  }));
}
