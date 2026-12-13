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

export type TerrainCellEditResult =
  | { readonly ok: true; readonly course: CourseDefinition }
  | { readonly ok: false; readonly course: CourseDefinition; readonly message: string };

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

export function clampTerrainCellCoords(
  hole: HoleDefinition,
  col: number,
  row: number,
): { readonly col: number; readonly row: number; readonly heightM: number } {
  const maxCol = Math.max(0, hole.terrain.columns - 1);
  const maxRow = Math.max(0, hole.terrain.rows - 1);
  const nextCol = Number.isInteger(col) ? Math.min(maxCol, Math.max(0, col)) : 0;
  const nextRow = Number.isInteger(row) ? Math.min(maxRow, Math.max(0, row)) : 0;
  const heightM = hole.terrain.heightsM[nextRow * hole.terrain.columns + nextCol] ?? 0;
  return { col: nextCol, row: nextRow, heightM };
}

export function updateTerrainCellHeight(
  course: CourseDefinition,
  holeIndex: number,
  col: number,
  row: number,
  heightM: number,
): TerrainCellEditResult {
  const hole = course.holes[holeIndex];
  if (!hole) {
    return { ok: false, course, message: `유효하지 않은 홀 인덱스(${holeIndex})입니다.` };
  }
  const { columns, rows, heightsM } = hole.terrain;
  if (!Number.isInteger(col) || col < 0 || col >= columns) {
    return {
      ok: false,
      course,
      message: `열(col)은 0~${columns - 1} 범위의 정수여야 합니다 (입력값: ${col}).`,
    };
  }
  if (!Number.isInteger(row) || row < 0 || row >= rows) {
    return {
      ok: false,
      course,
      message: `행(row)은 0~${rows - 1} 범위의 정수여야 합니다 (입력값: ${row}).`,
    };
  }
  if (!Number.isFinite(heightM)) {
    return {
      ok: false,
      course,
      message: '고도(m)는 유한한 숫자여야 합니다.',
    };
  }
  const index = row * columns + col;
  if (index < 0 || index >= heightsM.length) {
    return {
      ok: false,
      course,
      message: `지형 격자 인덱스(${col}, ${row})가 배열 범위를 벗어났습니다.`,
    };
  }

  const nextCourse = updateHoleAt(course, holeIndex, (target) => {
    const nextHeights = [...target.terrain.heightsM];
    nextHeights[index] = heightM;
    const terrain = { ...target.terrain, heightsM: nextHeights };
    return {
      ...target,
      terrain,
      teeM: {
        ...target.teeM,
        y: Number(sampleHeightGridAt(terrain, target.teeM).toFixed(4)),
      },
      cup: {
        ...target.cup,
        positionM: {
          ...target.cup.positionM,
          y: Number(sampleHeightGridAt(terrain, target.cup.positionM).toFixed(4)),
        },
      },
    };
  });

  return { ok: true, course: nextCourse };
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
