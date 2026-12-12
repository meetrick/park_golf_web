import type { BallState, HoleDefinition, ShotInput, Vec3 } from '@park-golf/contracts';
import { createScorecard, recordScoreDecision, type ScorecardState } from '@park-golf/game-engine';
import {
  BALL_RADIUS_M,
  simulateGroundShot,
  type GroundShotEnvironment,
  type GroundShotResult,
} from '@park-golf/physics-engine';
import { adjudicateShot } from '@park-golf/rule-engine';

export type PlayPhase = 'ready' | 'moving' | 'holed' | 'paused';

export interface PlayState {
  readonly phase: PlayPhase;
  readonly headingRad: number;
  readonly power: number;
  readonly mode: ShotInput['mode'];
  readonly score: ScorecardState;
  readonly ball: BallState;
  readonly statusText: string;
  readonly pendingShot: GroundShotResult | null;
}

export function createInitialPlayState(hole: HoleDefinition): PlayState {
  return {
    phase: 'ready',
    headingRad: Math.atan2(hole.cup.positionM.x - hole.teeM.x, hole.teeM.z - hole.cup.positionM.z),
    power: 0.55,
    mode: 'stroke',
    score: createScorecard('local-player', [hole.id]),
    ball: {
      phase: 'at-rest',
      positionM: { ...hole.teeM, y: hole.teeM.y + BALL_RADIUS_M },
      velocityMps: { x: 0, y: 0, z: 0 },
    },
    statusText: '방향과 세기를 고른 뒤 샷을 하세요.',
    pendingShot: null,
  };
}

export function clampPower(power: number): number {
  return Math.min(1, Math.max(0.05, power));
}

export function rotateHeading(headingRad: number, deltaRad: number): number {
  const turn = 2 * Math.PI;
  return ((headingRad + deltaRad) % turn + turn) % turn;
}

function distanceToCup(ball: Vec3, cup: Vec3): number {
  return Math.hypot(ball.x - cup.x, ball.z - cup.z);
}

export function beginShot(state: PlayState, environment: GroundShotEnvironment): PlayState {
  if (state.phase !== 'ready') return state;
  const shot = simulateGroundShot(environment, state.ball, {
    shotId: `shot-${state.score.recordedEventIds.length + 1}`,
    playerId: state.score.scorecard.playerId,
    holeId: environment.holeId,
    mode: state.mode,
    headingRad: state.headingRad,
    power: state.power,
  });
  return { ...state, phase: 'moving', pendingShot: shot, statusText: '공이 움직이는 중입니다.' };
}

export function finishShot(
  state: PlayState,
  shot: GroundShotResult,
  environment: GroundShotEnvironment,
): PlayState {
  if (state.pendingShot !== shot) return state;
  const crossed = shot.endReason === 'boundary';
  const decision = adjudicateShot({
    kind: 'stroke',
    motion: shot,
    boundary: crossed
      ? { kind: 'practice-exit', returnPositionM: state.ball.positionM }
      : { kind: 'inside' },
  }, { cupPositionM: environment.cup.positionM, clubLengthM: 0.86, candidates: [] });

  const score = recordScoreDecision(state.score, { eventId: shot.shotId, holeId: environment.holeId, decision });
  const relocation = decision.ruleEvents.find((event) => event.type === 'ball-relocated');
  const ball = relocation ? { ...state.ball, positionM: relocation.positionM } : shot.ball;
  const next = { ...state, score, ball, pendingShot: null } satisfies PlayState;

  if (decision.status === 'holed') {
    return { ...next, phase: 'holed', statusText: `홀인! ${score.scorecard.holes[0]?.strokes ?? 0}타입니다.` };
  }
  if (decision.status !== 'ready') {
    return { ...next, phase: 'paused', statusText: '샷을 확정하지 못했습니다. 다시 시작할 수 있습니다.' };
  }
  return {
    ...next,
    phase: 'ready',
    statusText: crossed
      ? '연습 경계를 벗어나 이전 위치로 돌아왔습니다. 1타가 기록됐습니다.'
      : `공이 멈췄습니다. 컵까지 ${distanceToCup(ball.positionM, environment.cup.positionM).toFixed(1)}m입니다.`,
  };
}
