/** 승인된 물리/규칙 엔진 없이 조작 UX만 검증하는 모의 상태. */

export type MockPhase = 'ready' | 'moving' | 'holed';

export interface MockBall {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface MockPlayState {
  readonly phase: MockPhase;
  readonly headingRad: number;
  readonly power: number;
  readonly strokes: number;
  readonly ball: MockBall;
  readonly statusText: string;
}

/** 연습 HeightGrid 기준 티·컵 (-Z 전방). */
export const CUP_POSITION = { x: 0, y: 0, z: -46 } as const;
export const TEE_POSITION = { x: 0, y: 0.043, z: -2 } as const;

const MAX_SHOT_DISTANCE_M = 48;

export function createInitialPlayState(): MockPlayState {
  return {
    phase: 'ready',
    headingRad: 0,
    power: 0.55,
    strokes: 0,
    ball: { ...TEE_POSITION },
    statusText: '방향을 맞춘 뒤 세기를 고르고 샷을 누르세요.',
  };
}

export function clampPower(power: number): number {
  return Math.min(1, Math.max(0.05, power));
}

export function rotateHeading(headingRad: number, deltaRad: number): number {
  const next = headingRad + deltaRad;
  const twoPi = Math.PI * 2;
  return ((next % twoPi) + twoPi) % twoPi;
}

export function headingToDirection(headingRad: number): { x: number; z: number } {
  return {
    x: Math.sin(headingRad),
    z: -Math.cos(headingRad),
  };
}

export function projectShotLanding(
  ball: MockBall,
  headingRad: number,
  power: number,
): MockBall {
  const direction = headingToDirection(headingRad);
  const distance = clampPower(power) * MAX_SHOT_DISTANCE_M;
  return {
    x: ball.x + direction.x * distance,
    y: 0.043,
    z: ball.z + direction.z * distance,
  };
}

export function distanceToCup(ball: MockBall): number {
  const dx = ball.x - CUP_POSITION.x;
  const dz = ball.z - CUP_POSITION.z;
  return Math.hypot(dx, dz);
}

export function isHoled(ball: MockBall): boolean {
  return distanceToCup(ball) <= 0.7;
}

export interface ShotResolution {
  readonly next: MockPlayState;
  readonly landing: MockBall;
  readonly flightMs: number;
}

export function beginShot(state: MockPlayState): ShotResolution | null {
  if (state.phase !== 'ready') {
    return null;
  }

  const landing = projectShotLanding(state.ball, state.headingRad, state.power);
  const flightMs = 700 + state.power * 900;

  return {
    flightMs,
    landing,
    next: {
      ...state,
      phase: 'moving',
      strokes: state.strokes + 1,
      statusText: '공이 움직이는 중입니다.',
    },
  };
}

export function finishShot(state: MockPlayState, landing: MockBall): MockPlayState {
  if (state.phase !== 'moving') {
    return state;
  }

  if (isHoled(landing)) {
    return {
      ...state,
      phase: 'holed',
      ball: { x: CUP_POSITION.x, y: 0, z: CUP_POSITION.z },
      statusText: `홀인! 타수 ${state.strokes}타`,
    };
  }

  return {
    ...state,
    phase: 'ready',
    ball: landing,
    statusText: `공이 멈췄습니다. 컵까지 약 ${distanceToCup(landing).toFixed(1)}m`,
  };
}
