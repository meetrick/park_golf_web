import type { BallState, HoleDefinition, Vec3 } from '@park-golf/contracts';

/** apps/web 조작용 모의 샷 상태. 물리 엔진 연동 전 UX 검증용이다. */

export type PlayPhase = 'ready' | 'moving' | 'holed';

export interface PlayBall {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface PlayState {
  readonly phase: PlayPhase;
  readonly headingRad: number;
  readonly power: number;
  readonly strokes: number;
  readonly ball: PlayBall;
  readonly statusText: string;
  readonly inputLocked: boolean;
}

const MAX_SHOT_DISTANCE_M = 48;

export function vecToBall(position: Vec3): PlayBall {
  return { x: position.x, y: position.y, z: position.z };
}

export function createInitialPlayState(hole: HoleDefinition): PlayState {
  const headingRad = Math.atan2(
    hole.cup.positionM.x - hole.teeM.x,
    -(hole.cup.positionM.z - hole.teeM.z),
  );

  return {
    phase: 'ready',
    headingRad,
    power: 0.55,
    strokes: 0,
    ball: vecToBall(hole.teeM),
    statusText: '방향을 맞춘 뒤 세기를 고르고 샷을 누르세요.',
    inputLocked: false,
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
  ball: PlayBall,
  headingRad: number,
  power: number,
): PlayBall {
  const direction = headingToDirection(headingRad);
  const distance = clampPower(power) * MAX_SHOT_DISTANCE_M;
  return {
    x: ball.x + direction.x * distance,
    y: 0.043,
    z: ball.z + direction.z * distance,
  };
}

export function distanceToCup(ball: PlayBall, cup: Vec3): number {
  return Math.hypot(ball.x - cup.x, ball.z - cup.z);
}

export function isHoled(ball: PlayBall, cup: Vec3, radiusM: number): boolean {
  return distanceToCup(ball, cup) <= Math.max(0.7, radiusM * 6);
}

export interface ShotResolution {
  readonly next: PlayState;
  readonly landing: PlayBall;
  readonly flightMs: number;
}

export function beginShot(state: PlayState): ShotResolution | null {
  if (state.phase !== 'ready' || state.inputLocked) {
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
      inputLocked: true,
    },
  };
}

export function finishShot(
  state: PlayState,
  landing: PlayBall,
  hole: HoleDefinition,
): PlayState {
  if (state.phase !== 'moving') {
    return state;
  }

  if (isHoled(landing, hole.cup.positionM, hole.cup.radiusM)) {
    return {
      ...state,
      phase: 'holed',
      ball: {
        x: hole.cup.positionM.x,
        y: hole.cup.positionM.y,
        z: hole.cup.positionM.z,
      },
      statusText: `홀인! 타수 ${state.strokes}타`,
      inputLocked: true,
    };
  }

  return {
    ...state,
    phase: 'ready',
    ball: landing,
    statusText: `공이 멈췄습니다. 컵까지 약 ${distanceToCup(landing, hole.cup.positionM).toFixed(1)}m`,
    inputLocked: false,
  };
}

export function toBallState(ball: PlayBall, phase: PlayPhase): BallState {
  const mapped = phase === 'moving' ? 'in-motion' : phase === 'holed' ? 'holed' : 'at-rest';
  return {
    positionM: { x: ball.x, y: ball.y, z: ball.z },
    velocityMps: { x: 0, y: 0, z: 0 },
    phase: mapped,
  };
}

export function interpolateBall(from: PlayBall, to: PlayBall, t: number): PlayBall {
  const clamped = Math.min(1, Math.max(0, t));
  const ease = 1 - (1 - clamped) ** 2;
  return {
    x: from.x + (to.x - from.x) * ease,
    y: from.y + (to.y - from.y) * ease + Math.sin(ease * Math.PI) * 0.35,
    z: from.z + (to.z - from.z) * ease,
  };
}

export function statusTone(phase: PlayPhase): 'ready' | 'moving' | 'holed' {
  return phase;
}
