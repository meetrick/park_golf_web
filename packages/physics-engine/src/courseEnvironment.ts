import type { GroundPoint, HoleDefinition } from '@park-golf/contracts';
import {
  isPointInPolygon,
  sampleHeightGridWithGradient as sampleHeightGrid,
  sampleSurfaceAt,
} from '@park-golf/course-engine';
import type { GroundObstacle, GroundShotEnvironment } from './groundShot';

export { sampleHeightGrid };

function firstExitFraction(
  boundary: readonly GroundPoint[],
  from: GroundPoint,
  to: GroundPoint,
): number | null {
  if (!isPointInPolygon(from, boundary)) return 0;

  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const travelSq = dx * dx + dz * dz;
  if (travelSq === 0) return null;

  // 모든 교차점에서 구간을 나누면 오목한 경계를 벗어났다 돌아오는 경우도 찾을 수 있다.
  const fractions = [0, 1];
  for (let i = 0; i < boundary.length; i += 1) {
    const a = boundary[i];
    const b = boundary[(i + 1) % boundary.length];
    if (a === undefined || b === undefined) continue;

    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const ax = a.x - from.x;
    const az = a.z - from.z;
    const determinant = dx * ez - dz * ex;
    if (determinant === 0) {
      if (ax * dz - az * dx === 0) {
        // 경계선을 따라 움직이면 겹치는 변의 끝도 구간 분할점으로 사용한다.
        for (const point of [a, b]) {
          const t = ((point.x - from.x) * dx + (point.z - from.z) * dz) / travelSq;
          if (t > 0 && t < 1) fractions.push(t);
        }
      }
      continue;
    }
    const t = (ax * ez - az * ex) / determinant;
    const u = (ax * dz - az * dx) / determinant;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) fractions.push(t);
  }

  fractions.sort((a, b) => a - b);
  let previous = 0;
  for (const end of fractions) {
    if (end <= previous) continue;
    const midpoint = previous + (end - previous) / 2;
    if (!isPointInPolygon({ x: from.x + dx * midpoint, z: from.z + dz * midpoint }, boundary)) {
      return previous;
    }
    previous = end;
  }
  return null;
}

/** 런타임 코스 검증을 통과한 홀을 지면 샷 질의로 변환한다. */
export function createGroundShotEnvironment(
  hole: HoleDefinition,
  obstacles: readonly GroundObstacle[] = [],
): GroundShotEnvironment {
  const cupPosition = hole.cup.positionM;
  const cupHeight = sampleHeightGrid(hole.terrain, cupPosition).heightM;
  return {
    holeId: hole.id,
    cup: {
      positionM: { ...cupPosition, y: cupHeight },
      radiusM: hole.cup.radiusM,
    },
    obstacles,
    sampleGround: (point) => ({
      ...sampleHeightGrid(hole.terrain, point),
      surface: sampleSurfaceAt(hole, point),
    }),
    firstExitFraction: (from, to) => firstExitFraction(hole.inBoundsM, from, to),
  };
}
