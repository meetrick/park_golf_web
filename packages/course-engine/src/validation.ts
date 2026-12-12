import type {
  CourseDefinition,
  GroundPoint,
  HeightGrid,
  HoleDefinition,
  SurfaceKind,
  SurfaceZone,
  Vec3,
} from '@park-golf/contracts';
import {
  computePolygonSignedArea,
  distance2D,
  distancePointToPolygonBoundary,
  getHeightGridBounds,
  hasPolygonSelfIntersection,
  isPointInPolygon,
  isPointWithinBounds,
  sampleSurfaceAt,
  type GridBounds,
} from './geometry';

export type CourseValidationSeverity = 'error' | 'warning';

export interface CourseValidationIssue {
  readonly severity: CourseValidationSeverity;
  readonly code: string;
  readonly path: string;
  readonly message: string;
}

export type CourseValidationResult =
  | {
      readonly ok: true;
      readonly course: CourseDefinition;
      readonly issues: readonly CourseValidationIssue[];
    }
  | {
      readonly ok: false;
      readonly issues: readonly CourseValidationIssue[];
    };

const VALID_RECONSTRUCTIONS = new Set(['fictional', 'inspired', 'layout', 'detailed']);
const VALID_SURFACES = new Set<SurfaceKind>([
  'tee',
  'fairway',
  'rough',
  'green',
  'sand',
  'water',
]);
const MIN_POLYGON_AREA_M2 = 1e-4;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Three.js Float32 BufferAttribute 등 GPU·렌더러에 전달 가능한 유한수인지 확인한다. */
function isFloat32Finite(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isFinite(Math.fround(value));
}

function validateGroundPoint(
  value: unknown,
  path: string,
  issues: CourseValidationIssue[],
): GroundPoint | null {
  if (!isRecord(value)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_GROUND_POINT',
      path,
      message: '좌표 객체({ x, z })여야 합니다.',
    });
    return null;
  }

  let valid = true;
  if (!isFloat32Finite(value['x'])) {
    issues.push({
      severity: 'error',
      code: 'NON_FINITE_NUMBER',
      path: `${path}.x`,
      message: 'x 좌표는 Float32 범위 내의 유한한 숫자여야 합니다.',
    });
    valid = false;
  }
  if (!isFloat32Finite(value['z'])) {
    issues.push({
      severity: 'error',
      code: 'NON_FINITE_NUMBER',
      path: `${path}.z`,
      message: 'z 좌표는 Float32 범위 내의 유한한 숫자여야 합니다.',
    });
    valid = false;
  }

  return valid ? { x: value['x'] as number, z: value['z'] as number } : null;
}

function validateVec3(
  value: unknown,
  path: string,
  issues: CourseValidationIssue[],
): Vec3 | null {
  if (!isRecord(value)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_VEC3',
      path,
      message: '3차원 좌표 객체({ x, y, z })여야 합니다.',
    });
    return null;
  }

  let valid = true;
  for (const axis of ['x', 'y', 'z'] as const) {
    if (!isFloat32Finite(value[axis])) {
      issues.push({
        severity: 'error',
        code: 'NON_FINITE_NUMBER',
        path: `${path}.${axis}`,
        message: `${axis} 좌표는 Float32 범위 내의 유한한 숫자여야 합니다.`,
      });
      valid = false;
    }
  }

  return valid
    ? { x: value['x'] as number, y: value['y'] as number, z: value['z'] as number }
    : null;
}

function validatePolygon(
  value: unknown,
  path: string,
  issues: CourseValidationIssue[],
): GroundPoint[] | null {
  if (!Array.isArray(value)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_POLYGON',
      path,
      message: '다각형 좌표 배열이어야 합니다.',
    });
    return null;
  }

  if (value.length < 3) {
    issues.push({
      severity: 'error',
      code: 'POLYGON_TOO_FEW_VERTICES',
      path,
      message: '다각형은 최소 3개의 정점이 필요합니다.',
    });
    return null;
  }

  const points: GroundPoint[] = [];
  let allPointsValid = true;
  for (let i = 0; i < value.length; i += 1) {
    const point = validateGroundPoint(value[i], `${path}[${i}]`, issues);
    if (point) {
      points.push(point);
    } else {
      allPointsValid = false;
    }
  }

  if (!allPointsValid) {
    return null;
  }

  if (hasPolygonSelfIntersection(points)) {
    issues.push({
      severity: 'error',
      code: 'SELF_INTERSECTING_POLYGON',
      path,
      message: '다각형 경계선이 자기 교차하거나 중복 정점을 포함하고 있습니다.',
    });
    return null;
  }

  if (Math.abs(computePolygonSignedArea(points)) < MIN_POLYGON_AREA_M2) {
    issues.push({
      severity: 'error',
      code: 'DEGENERATE_POLYGON',
      path,
      message: '다각형의 넓이가 0에 가까워 유효한 영역을 이루지 않습니다.',
    });
    return null;
  }

  return points;
}

function validateHeightGrid(
  value: unknown,
  path: string,
  issues: CourseValidationIssue[],
): HeightGrid | null {
  if (!isRecord(value)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_HEIGHT_GRID',
      path,
      message: '지형 높이 격자(HeightGrid) 객체여야 합니다.',
    });
    return null;
  }

  let valid = true;
  const originM = validateGroundPoint(value['originM'], `${path}.originM`, issues);
  if (!originM) {
    valid = false;
  }

  const spacingM = value['spacingM'];
  if (!isFloat32Finite(spacingM) || spacingM <= 0) {
    issues.push({
      severity: 'error',
      code: 'INVALID_GRID_SPACING',
      path: `${path}.spacingM`,
      message: '격자 간격(spacingM)은 Float32 범위 내의 양수여야 합니다.',
    });
    valid = false;
  }

  const columns = value['columns'];
  if (!isFiniteNumber(columns) || !Number.isInteger(columns) || columns < 2) {
    issues.push({
      severity: 'error',
      code: 'INVALID_GRID_COLUMNS',
      path: `${path}.columns`,
      message: '격자 열 수(columns)는 2 이상의 정수여야 합니다.',
    });
    valid = false;
  }

  const rows = value['rows'];
  if (!isFiniteNumber(rows) || !Number.isInteger(rows) || rows < 2) {
    issues.push({
      severity: 'error',
      code: 'INVALID_GRID_ROWS',
      path: `${path}.rows`,
      message: '격자 행 수(rows)는 2 이상의 정수여야 합니다.',
    });
    valid = false;
  }

  const heightsRaw = value['heightsM'];
  const heightsM: number[] = [];
  if (!Array.isArray(heightsRaw)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_HEIGHTS_ARRAY',
      path: `${path}.heightsM`,
      message: '고도 배열(heightsM)이어야 합니다.',
    });
    valid = false;
  } else {
    if (
      isFiniteNumber(columns) &&
      Number.isInteger(columns) &&
      columns >= 2 &&
      isFiniteNumber(rows) &&
      Number.isInteger(rows) &&
      rows >= 2 &&
      heightsRaw.length !== columns * rows
    ) {
      issues.push({
        severity: 'error',
        code: 'HEIGHTS_LENGTH_MISMATCH',
        path: `${path}.heightsM`,
        message: `고도 배열 길이(${heightsRaw.length})가 rows×columns(${rows * columns})와 일치해야 합니다.`,
      });
      valid = false;
    }

    for (let i = 0; i < heightsRaw.length; i += 1) {
      const h = heightsRaw[i];
      if (!isFloat32Finite(h)) {
        issues.push({
          severity: 'error',
          code: 'NON_FINITE_NUMBER',
          path: `${path}.heightsM[${i}]`,
          message: '고도 값은 Float32 범위 내의 유한한 숫자여야 합니다.',
        });
        valid = false;
      } else {
        heightsM.push(h);
      }
    }
  }

  if (
    originM &&
    isFiniteNumber(spacingM) &&
    spacingM > 0 &&
    isFiniteNumber(columns) &&
    Number.isInteger(columns) &&
    columns >= 2 &&
    isFiniteNumber(rows) &&
    Number.isInteger(rows) &&
    rows >= 2
  ) {
    const widthM = (columns - 1) * spacingM;
    const depthM = (rows - 1) * spacingM;
    const maxX = originM.x + widthM;
    const maxZ = originM.z + depthM;
    if (
      !isFloat32Finite(widthM) ||
      !isFloat32Finite(depthM) ||
      !isFloat32Finite(maxX) ||
      !isFloat32Finite(maxZ)
    ) {
      issues.push({
        severity: 'error',
        code: 'NON_FINITE_TERRAIN_BOUNDS',
        path,
        message: '계산된 지형 격자 범위(originM + spacingM×(크기-1))가 Float32 유한 범위를 초과합니다.',
      });
      valid = false;
    }
  }

  if (!valid || !originM) {
    return null;
  }

  return {
    originM,
    spacingM: spacingM as number,
    columns: columns as number,
    rows: rows as number,
    heightsM,
  };
}

function validateSurfaceKind(
  value: unknown,
  path: string,
  issues: CourseValidationIssue[],
): SurfaceKind | null {
  if (typeof value !== 'string' || !VALID_SURFACES.has(value as SurfaceKind)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_SURFACE_KIND',
      path,
      message: '허용된 표면 종류(tee, fairway, rough, green, sand, water)여야 합니다.',
    });
    return null;
  }
  return value as SurfaceKind;
}

function validateHole(
  value: unknown,
  path: string,
  seenHoleIds: Set<string>,
  issues: CourseValidationIssue[],
): HoleDefinition | null {
  if (!isRecord(value)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_HOLE',
      path,
      message: '홀 정의 객체여야 합니다.',
    });
    return null;
  }

  let valid = true;

  const id = value['id'];
  if (!isNonEmptyString(id)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_HOLE_ID',
      path: `${path}.id`,
      message: '홀 ID는 비어 있지 않은 문자열이어야 합니다.',
    });
    valid = false;
  } else if (seenHoleIds.has(id)) {
    issues.push({
      severity: 'error',
      code: 'DUPLICATE_HOLE_ID',
      path: `${path}.id`,
      message: `중복된 홀 ID입니다: ${id}`,
    });
    valid = false;
  } else {
    seenHoleIds.add(id);
  }

  const par = value['par'];
  if (!isFiniteNumber(par) || !Number.isInteger(par) || par < 1) {
    issues.push({
      severity: 'error',
      code: 'INVALID_PAR',
      path: `${path}.par`,
      message: '파(par)는 1 이상의 정수여야 합니다.',
    });
    valid = false;
  } else if (par < 3 || par > 5) {
    issues.push({
      severity: 'warning',
      code: 'NON_STANDARD_PAR',
      path: `${path}.par`,
      message: `대한파크골프협회 표준 파(3~5) 범위를 벗어났습니다: ${par}`,
    });
  }

  const teeM = validateVec3(value['teeM'], `${path}.teeM`, issues);
  if (!teeM) {
    valid = false;
  }

  let cupPositionM: Vec3 | null = null;
  let cupRadiusM: number | null = null;
  const cupRaw = value['cup'];
  if (!isRecord(cupRaw)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_CUP',
      path: `${path}.cup`,
      message: '컵 정의 객체({ positionM, radiusM })여야 합니다.',
    });
    valid = false;
  } else {
    cupPositionM = validateVec3(cupRaw['positionM'], `${path}.cup.positionM`, issues);
    if (!cupPositionM) {
      valid = false;
    }
    const r = cupRaw['radiusM'];
    if (!isFiniteNumber(r) || r <= 0) {
      issues.push({
        severity: 'error',
        code: 'INVALID_CUP_RADIUS',
        path: `${path}.cup.radiusM`,
        message: '컵 반지름(radiusM)은 0보다 큰 유한한 숫자여야 합니다.',
      });
      valid = false;
    } else {
      cupRadiusM = r;
      if (Math.abs(r - 0.1) > 0.02) {
        issues.push({
          severity: 'warning',
          code: 'NON_STANDARD_CUP_RADIUS',
          path: `${path}.cup.radiusM`,
          message: `공인 파크골프 홀컵 반지름(0.1m, 지름 200mm)과 차이가 있습니다: ${r}m`,
        });
      }
    }
  }

  const terrain = validateHeightGrid(value['terrain'], `${path}.terrain`, issues);
  if (!terrain) {
    valid = false;
  }

  const defaultSurface = validateSurfaceKind(
    value['defaultSurface'],
    `${path}.defaultSurface`,
    issues,
  );
  if (!defaultSurface) {
    valid = false;
  }

  const surfaceZones: SurfaceZone[] = [];
  const zonesRaw = value['surfaceZones'];
  if (!Array.isArray(zonesRaw)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_SURFACE_ZONES',
      path: `${path}.surfaceZones`,
      message: '표면 영역 배열(surfaceZones)이어야 합니다.',
    });
    valid = false;
  } else {
    for (let i = 0; i < zonesRaw.length; i += 1) {
      const zoneRaw = zonesRaw[i];
      const zonePath = `${path}.surfaceZones[${i}]`;
      if (!isRecord(zoneRaw)) {
        issues.push({
          severity: 'error',
          code: 'INVALID_SURFACE_ZONE',
          path: zonePath,
          message: '표면 영역 객체({ kind, boundaryM })여야 합니다.',
        });
        valid = false;
        continue;
      }
      const kind = validateSurfaceKind(zoneRaw['kind'], `${zonePath}.kind`, issues);
      const boundaryM = validatePolygon(zoneRaw['boundaryM'], `${zonePath}.boundaryM`, issues);
      if (kind && boundaryM) {
        surfaceZones.push({ kind, boundaryM });
      } else {
        valid = false;
      }
    }
  }

  const inBoundsM = validatePolygon(value['inBoundsM'], `${path}.inBoundsM`, issues);
  if (!inBoundsM) {
    valid = false;
  }

  // 기하 및 배치 교차 검증
  const gridBounds: GridBounds | null = terrain ? getHeightGridBounds(terrain) : null;

  if (gridBounds && inBoundsM) {
    for (let i = 0; i < inBoundsM.length; i += 1) {
      const pt = inBoundsM[i];
      if (pt && !isPointWithinBounds(pt, gridBounds)) {
        issues.push({
          severity: 'error',
          code: 'IN_BOUNDS_OUTSIDE_TERRAIN',
          path: `${path}.inBoundsM[${i}]`,
          message: '경기 경계 정점이 지형 높이 격자(terrain) 범위를 벗어났습니다.',
        });
        valid = false;
      }
    }
  }

  if (teeM && gridBounds && !isPointWithinBounds(teeM, gridBounds)) {
    issues.push({
      severity: 'error',
      code: 'TEE_OUTSIDE_TERRAIN',
      path: `${path}.teeM`,
      message: '티 위치가 지형 높이 격자(terrain) 범위를 벗어났습니다.',
    });
    valid = false;
  }

  if (teeM && inBoundsM && !isPointInPolygon(teeM, inBoundsM)) {
    issues.push({
      severity: 'error',
      code: 'TEE_OUT_OF_BOUNDS',
      path: `${path}.teeM`,
      message: '티 위치가 경기 경계(inBoundsM) 밖에 있습니다.',
    });
    valid = false;
  }

  if (cupPositionM && gridBounds && !isPointWithinBounds(cupPositionM, gridBounds)) {
    issues.push({
      severity: 'error',
      code: 'CUP_OUTSIDE_TERRAIN',
      path: `${path}.cup.positionM`,
      message: '컵 위치가 지형 높이 격자(terrain) 범위를 벗어났습니다.',
    });
    valid = false;
  }

  if (cupPositionM && inBoundsM) {
    if (!isPointInPolygon(cupPositionM, inBoundsM)) {
      issues.push({
        severity: 'error',
        code: 'CUP_OUT_OF_BOUNDS',
        path: `${path}.cup.positionM`,
        message: '컵 위치가 경기 경계(inBoundsM) 밖에 있습니다.',
      });
      valid = false;
    } else if (
      cupRadiusM !== null &&
      distancePointToPolygonBoundary(cupPositionM, inBoundsM) + 1e-9 < cupRadiusM
    ) {
      issues.push({
        severity: 'error',
        code: 'CUP_RIM_OUT_OF_BOUNDS',
        path: `${path}.cup`,
        message: '컵 반지름이 경기 경계(inBoundsM) 밖으로 돌출됩니다.',
      });
      valid = false;
    }
  }

  if (teeM && cupPositionM && cupRadiusM !== null) {
    if (distance2D(teeM, cupPositionM) <= cupRadiusM) {
      issues.push({
        severity: 'error',
        code: 'TEE_CUP_OVERLAP',
        path: `${path}.cup.positionM`,
        message: '티 위치와 컵 위치가 겹쳐 플레이할 수 없습니다.',
      });
      valid = false;
    }
  }

  if (
    !valid ||
    !isNonEmptyString(id) ||
    !teeM ||
    !cupPositionM ||
    cupRadiusM === null ||
    !terrain ||
    !defaultSurface ||
    !inBoundsM
  ) {
    return null;
  }

  const hole: HoleDefinition = {
    id,
    par: par as number,
    teeM,
    cup: { positionM: cupPositionM, radiusM: cupRadiusM },
    terrain,
    defaultSurface,
    surfaceZones,
    inBoundsM,
  };

  if (sampleSurfaceAt(hole, teeM) === 'water') {
    issues.push({
      severity: 'error',
      code: 'TEE_ON_WATER',
      path: `${path}.teeM`,
      message: '티 위치가 워터해저드(water) 표면 위에 있습니다.',
    });
    return null;
  }

  if (sampleSurfaceAt(hole, cupPositionM) === 'water') {
    issues.push({
      severity: 'error',
      code: 'CUP_ON_WATER',
      path: `${path}.cup.positionM`,
      message: '컵 위치가 워터해저드(water) 표면 위에 있습니다.',
    });
    return null;
  }

  return hole;
}

/**
 * 외부 코스 입력 객체의 버전·형식·유한값·메시 격자·경계·홀 배치를 런타임 검증한다.
 */
export function validateCourse(input: unknown): CourseValidationResult {
  const issues: CourseValidationIssue[] = [];

  if (!isRecord(input)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_ROOT',
      path: '$',
      message: '코스 데이터는 JSON 객체여야 합니다.',
    });
    return { ok: false, issues };
  }

  let valid = true;

  if (input['schemaVersion'] !== 1) {
    issues.push({
      severity: 'error',
      code: 'UNSUPPORTED_SCHEMA_VERSION',
      path: '$.schemaVersion',
      message: '지원하는 schemaVersion은 1입니다.',
    });
    valid = false;
  }

  let refId = '';
  let refVersion = '';
  const refRaw = input['ref'];
  if (!isRecord(refRaw)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_COURSE_REF',
      path: '$.ref',
      message: '코스 버전 참조 객체({ id, version })여야 합니다.',
    });
    valid = false;
  } else {
    if (!isNonEmptyString(refRaw['id'])) {
      issues.push({
        severity: 'error',
        code: 'INVALID_COURSE_ID',
        path: '$.ref.id',
        message: '코스 ID는 비어 있지 않은 문자열이어야 합니다.',
      });
      valid = false;
    } else {
      refId = refRaw['id'];
    }
    if (!isNonEmptyString(refRaw['version'])) {
      issues.push({
        severity: 'error',
        code: 'INVALID_COURSE_VERSION',
        path: '$.ref.version',
        message: '코스 버전은 비어 있지 않은 문자열이어야 합니다.',
      });
      valid = false;
    } else {
      refVersion = refRaw['version'];
    }
  }

  const name = input['name'];
  if (!isNonEmptyString(name)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_COURSE_NAME',
      path: '$.name',
      message: '코스 이름은 비어 있지 않은 문자열이어야 합니다.',
    });
    valid = false;
  }

  const reconstruction = input['reconstruction'];
  if (typeof reconstruction !== 'string' || !VALID_RECONSTRUCTIONS.has(reconstruction)) {
    issues.push({
      severity: 'error',
      code: 'INVALID_RECONSTRUCTION',
      path: '$.reconstruction',
      message: 'reconstruction은 fictional, inspired, layout, detailed 중 하나여야 합니다.',
    });
    valid = false;
  }

  const holesRaw = input['holes'];
  const holes: HoleDefinition[] = [];
  if (!Array.isArray(holesRaw) || holesRaw.length === 0) {
    issues.push({
      severity: 'error',
      code: 'INVALID_HOLES',
      path: '$.holes',
      message: '코스에는 최소 1개 이상의 홀이 포함되어야 합니다.',
    });
    valid = false;
  } else {
    const seenHoleIds = new Set<string>();
    for (let i = 0; i < holesRaw.length; i += 1) {
      const hole = validateHole(holesRaw[i], `$.holes[${i}]`, seenHoleIds, issues);
      if (hole) {
        holes.push(hole);
      } else {
        valid = false;
      }
    }
  }

  const hasErrors = issues.some((issue) => issue.severity === 'error');
  if (!valid || hasErrors || !isNonEmptyString(name)) {
    return { ok: false, issues };
  }

  const course: CourseDefinition = {
    schemaVersion: 1,
    ref: { id: refId, version: refVersion },
    name,
    reconstruction: reconstruction as CourseDefinition['reconstruction'],
    holes,
  };

  return { ok: true, course, issues };
}

/**
 * JSON 문자열을 파싱하고 코스 스키마 런타임 검증을 수행한다.
 */
export function parseCourseJson(jsonText: string): CourseValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (error) {
    const detail = error instanceof Error ? error.message : '알 수 없는 파싱 오류';
    return {
      ok: false,
      issues: [
        {
          severity: 'error',
          code: 'INVALID_JSON',
          path: '$',
          message: `JSON 구문이 올바르지 않습니다: ${detail}`,
        },
      ],
    };
  }
  return validateCourse(parsed);
}
