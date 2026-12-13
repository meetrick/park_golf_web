import type { BallState, Vec3 } from '@park-golf/contracts';

/** 볼 기준 캐릭터 스탠스(어드레스) 오프셋. */
export const CHARACTER_STANCE_BACK_M = 0.55;
export const CHARACTER_STANCE_SIDE_M = 0.7;
/** 렌더 프레임당 스탠스 보간 비율. */
export const CHARACTER_STANCE_LERP = 0.14;

export interface StanceXZ {
  readonly x: number;
  readonly z: number;
}

export interface StanceXYZ {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * 조준 방향을 기준으로 볼 옆·약간 뒤(플레이어 왼쪽) 스탠스 XZ를 계산한다.
 * headingRad: 0이면 -Z 전방(기존 코스 카메라와 동일).
 */
export function stanceBesideBall(
  ball: Pick<Vec3, 'x' | 'z'>,
  headingRad: number,
  backM = CHARACTER_STANCE_BACK_M,
  sideM = CHARACTER_STANCE_SIDE_M,
): StanceXZ {
  const forwardX = Math.sin(headingRad);
  const forwardZ = -Math.cos(headingRad);
  const rightX = Math.cos(headingRad);
  const rightZ = Math.sin(headingRad);
  return {
    x: ball.x - forwardX * backM - rightX * sideM,
    z: ball.z - forwardZ * backM - rightZ * sideM,
  };
}

/** 티 옆 초기 스탠스(홀 시작·재시작). */
export function stanceBesideTee(tee: Pick<Vec3, 'x' | 'z'>, headingRad: number): StanceXZ {
  return stanceBesideBall(tee, headingRad);
}

/**
 * 한 프레임의 캐릭터 스탠스 위치.
 * 공이 움직이는 동안은 현재 위치를 고정하고, 모션 감소 시에는 목표로 즉시 맞춘다.
 */
export function stepStancePosition(
  current: StanceXYZ,
  target: StanceXYZ,
  options: {
    readonly ballPhase: BallState['phase'];
    readonly reducedMotion: boolean;
    readonly lerpFactor?: number;
  },
): StanceXYZ {
  if (options.ballPhase === 'in-motion') {
    return { x: current.x, y: current.y, z: current.z };
  }
  if (options.reducedMotion) {
    return { x: target.x, y: target.y, z: target.z };
  }
  const t = options.lerpFactor ?? CHARACTER_STANCE_LERP;
  return {
    x: current.x + (target.x - current.x) * t,
    y: current.y + (target.y - current.y) * t,
    z: current.z + (target.z - current.z) * t,
  };
}
