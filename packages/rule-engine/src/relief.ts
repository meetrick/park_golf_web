import type { Vec3 } from '@park-golf/contracts';

export interface ReliefCandidate {
  readonly positionM: Vec3;
  /** 코스와 공의 위치에 근거해 호출자가 플레이 가능 여부를 확인한다. */
  readonly playable: boolean;
}

export interface ReliefOptions {
  readonly cupPositionM: Vec3;
  readonly clubLengthM: number;
  readonly candidates: readonly ReliefCandidate[];
}

function distanceSq(a: Vec3, b: Vec3): number {
  return (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
}

export function playablePosition(candidate: ReliefCandidate | undefined): Vec3 | undefined {
  const position = candidate?.positionM;
  return candidate?.playable && position && [position.x, position.y, position.z].every(Number.isFinite)
    ? position
    : undefined;
}

/** 2클럽 이내에서 홀에 가까워지지 않는 플레이 가능 지점을 찾는다. */
export function selectReliefPosition(
  anchor: Vec3,
  options: ReliefOptions,
  area: 'rear-semicircle' | 'near-side' = 'rear-semicircle',
): Vec3 | undefined {
  if (!Number.isFinite(options.clubLengthM) || options.clubLengthM <= 0) {
    throw new RangeError('클럽 길이는 0보다 큰 유한한 값이어야 합니다.');
  }

  const cup = options.cupPositionM;
  const towardCupX = cup.x - anchor.x;
  const towardCupZ = cup.z - anchor.z;
  const anchorToCupSq = distanceSq(anchor, cup);
  const limitSq = (2 * options.clubLengthM) ** 2;
  let closestDistanceSq = Infinity;
  let closest: Vec3 | undefined;

  for (const candidate of options.candidates) {
    const position = playablePosition(candidate);
    if (!position) continue;

    const distance = distanceSq(anchor, position);
    const forward = (position.x - anchor.x) * towardCupX + (position.z - anchor.z) * towardCupZ;
    if (distance <= limitSq && distance < closestDistanceSq &&
        (area === 'near-side' || forward <= 0) &&
        distanceSq(position, cup) >= anchorToCupSq) {
      closestDistanceSq = distance;
      closest = position;
    }
  }
  return closest;
}
