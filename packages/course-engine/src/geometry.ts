import type { GroundPoint, HeightGrid, HoleDefinition, SurfaceKind } from '@park-golf/contracts';

const EPSILON = 1e-9;

export interface GridBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export function distance2D(a: GroundPoint, b: GroundPoint): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function getHeightGridBounds(grid: HeightGrid): GridBounds {
  const minX = grid.originM.x;
  const minZ = grid.originM.z;
  const maxX = minX + (grid.columns - 1) * grid.spacingM;
  const maxZ = minZ + (grid.rows - 1) * grid.spacingM;
  return { minX, maxX, minZ, maxZ };
}

export function isPointWithinBounds(point: GroundPoint, bounds: GridBounds): boolean {
  return (
    point.x >= bounds.minX - EPSILON &&
    point.x <= bounds.maxX + EPSILON &&
    point.z >= bounds.minZ - EPSILON &&
    point.z <= bounds.maxZ + EPSILON
  );
}

/** 다각형의 부호 있는 넓이(m^2)를 계산한다. */
export function computePolygonSignedArea(polygon: readonly GroundPoint[]): number {
  if (polygon.length < 3) {
    return 0;
  }
  let sum = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const current = polygon[i];
    const next = polygon[(i + 1) % polygon.length];
    if (!current || !next) {
      continue;
    }
    sum += current.x * next.z - next.x * current.z;
  }
  return sum / 2;
}

function orientation(a: GroundPoint, b: GroundPoint, c: GroundPoint): number {
  const value = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  if (Math.abs(value) <= EPSILON) {
    return 0;
  }
  return value > 0 ? 1 : -1;
}

function isPointOnSegment(point: GroundPoint, a: GroundPoint, b: GroundPoint): boolean {
  if (orientation(a, b, point) !== 0) {
    return false;
  }
  return (
    point.x >= Math.min(a.x, b.x) - EPSILON &&
    point.x <= Math.max(a.x, b.x) + EPSILON &&
    point.z >= Math.min(a.z, b.z) - EPSILON &&
    point.z <= Math.max(a.z, b.z) + EPSILON
  );
}

function segmentsIntersect(
  a1: GroundPoint,
  a2: GroundPoint,
  b1: GroundPoint,
  b2: GroundPoint,
): boolean {
  const o1 = orientation(a1, a2, b1);
  const o2 = orientation(a1, a2, b2);
  const o3 = orientation(b1, b2, a1);
  const o4 = orientation(b1, b2, a2);

  if (o1 !== o2 && o3 !== o4) {
    return true;
  }
  if (o1 === 0 && isPointOnSegment(b1, a1, a2)) {
    return true;
  }
  if (o2 === 0 && isPointOnSegment(b2, a1, a2)) {
    return true;
  }
  if (o3 === 0 && isPointOnSegment(a1, b1, b2)) {
    return true;
  }
  if (o4 === 0 && isPointOnSegment(a2, b1, b2)) {
    return true;
  }
  return false;
}

/** 비인접 변이 교차하거나 연속 중복 정점이 있으면 자기교차로 판정한다. */
export function hasPolygonSelfIntersection(polygon: readonly GroundPoint[]): boolean {
  const count = polygon.length;
  if (count < 3) {
    return false;
  }

  for (let i = 0; i < count; i += 1) {
    const a1 = polygon[i];
    const a2 = polygon[(i + 1) % count];
    if (!a1 || !a2) {
      continue;
    }
    if (distance2D(a1, a2) <= EPSILON) {
      return true;
    }

    for (let j = i + 1; j < count; j += 1) {
      const isAdjacent = j === i + 1 || (i === 0 && j === count - 1);
      if (isAdjacent) {
        continue;
      }
      const b1 = polygon[j];
      const b2 = polygon[(j + 1) % count];
      if (!b1 || !b2) {
        continue;
      }
      if (segmentsIntersect(a1, a2, b1, b2)) {
        return true;
      }
    }
  }

  return false;
}

/** 점이 다각형 내부 또는 경계 위에 있는지 판정한다. */
export function isPointInPolygon(point: GroundPoint, polygon: readonly GroundPoint[]): boolean {
  const count = polygon.length;
  if (count < 3) {
    return false;
  }

  let inside = false;
  for (let i = 0, j = count - 1; i < count; j = i, i += 1) {
    const pi = polygon[i];
    const pj = polygon[j];
    if (!pi || !pj) {
      continue;
    }
    if (isPointOnSegment(point, pj, pi)) {
      return true;
    }
    const intersects =
      (pi.z > point.z) !== (pj.z > point.z) &&
      point.x < ((pj.x - pi.x) * (point.z - pi.z)) / (pj.z - pi.z) + pi.x;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

export function distancePointToSegment(
  point: GroundPoint,
  a: GroundPoint,
  b: GroundPoint,
): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq <= EPSILON) {
    return distance2D(point, a);
  }
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSq));
  return Math.hypot(point.x - (a.x + t * dx), point.z - (a.z + t * dz));
}

export function distancePointToPolygonBoundary(
  point: GroundPoint,
  polygon: readonly GroundPoint[],
): number {
  let minDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (!a || !b) {
      continue;
    }
    const d = distancePointToSegment(point, a, b);
    if (d < minDistance) {
      minDistance = d;
    }
  }
  return minDistance;
}

/**
 * 지점의 표면을 판정한다.
 * docs/COURSE_SPEC.md 기준에 따라 표면이 겹치면 뒤에 정의된 영역이 우선한다.
 */
export function sampleSurfaceAt(hole: HoleDefinition, point: GroundPoint): SurfaceKind {
  for (let i = hole.surfaceZones.length - 1; i >= 0; i -= 1) {
    const zone = hole.surfaceZones[i];
    if (zone && isPointInPolygon(point, zone.boundaryM)) {
      return zone.kind;
    }
  }
  return hole.defaultSurface;
}

/** 지형 메시와 같은 삼각형에서 높이와 X/Z 경사를 구한다. 격자 밖 좌표는 가장자리에 맞춘다. */
export function sampleHeightGridWithGradient(
  grid: HeightGrid,
  point: GroundPoint,
): { readonly heightM: number; readonly gradient: GroundPoint } {
  const x = Math.max(0, Math.min(grid.columns - 1, (point.x - grid.originM.x) / grid.spacingM));
  const z = Math.max(0, Math.min(grid.rows - 1, (point.z - grid.originM.z) / grid.spacingM));
  const col = Math.min(grid.columns - 2, Math.floor(x));
  const row = Math.min(grid.rows - 2, Math.floor(z));

  const cell = row * grid.columns + col;
  const h00 = grid.heightsM[cell];
  const h10 = grid.heightsM[cell + 1];
  const h01 = grid.heightsM[cell + grid.columns];
  const h11 = grid.heightsM[cell + grid.columns + 1];
  if (h00 === undefined || h10 === undefined || h01 === undefined || h11 === undefined) {
    throw new RangeError('지형 높이 격자에서 셀 꼭짓점을 찾을 수 없습니다.');
  }

  const u = x - col;
  const v = z - row;
  const upper = u + v > 1;
  const riseX = upper ? h11 - h01 : h10 - h00;
  const riseZ = upper ? h11 - h10 : h01 - h00;
  return {
    heightM: upper ? h11 - (1 - u) * riseX - (1 - v) * riseZ : h00 + u * riseX + v * riseZ,
    gradient: { x: riseX / grid.spacingM, z: riseZ / grid.spacingM },
  };
}

export function sampleHeightGridAt(grid: HeightGrid, point: GroundPoint): number {
  return sampleHeightGridWithGradient(grid, point).heightM;
}
