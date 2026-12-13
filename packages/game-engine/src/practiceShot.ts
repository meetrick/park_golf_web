import type { BallState, HoleDefinition, ShotResult } from '@park-golf/contracts';
import { BALL_RADIUS_M, type GroundShotEnvironment, type GroundShotResult } from '@park-golf/physics-engine';
import { adjudicateShot, type RuleDecision } from '@park-golf/rule-engine';

export function createPracticeTeeBall(hole: HoleDefinition): BallState {
  return {
    phase: 'at-rest',
    positionM: { ...hole.teeM, y: hole.teeM.y + BALL_RADIUS_M },
    velocityMps: { x: 0, y: 0, z: 0 },
  };
}

/** Apply the existing practice boundary policy to a settled simulation result. */
export function adjudicatePracticeShot(
  address: BallState,
  shot: Pick<GroundShotResult, 'shotId' | 'ball' | 'elapsedTicks' | 'physicsEvents' | 'endReason'>,
  environment: Pick<GroundShotEnvironment, 'cup'>,
): { readonly decision: RuleDecision; readonly result: ShotResult } {
  const decision = adjudicateShot({
    kind: 'stroke',
    motion: shot,
    boundary: shot.endReason === 'boundary'
      ? { kind: 'practice-exit', returnPositionM: address.positionM }
      : { kind: 'inside' },
  }, { cupPositionM: environment.cup.positionM, clubLengthM: 0.86, candidates: [] });

  const relocation = decision.ruleEvents.find((event) => event.type === 'ball-relocated');
  return {
    decision,
    result: {
      shotId: shot.shotId,
      ball: relocation ? { ...address, positionM: relocation.positionM } : shot.ball,
      elapsedTicks: shot.elapsedTicks,
      physicsEvents: shot.physicsEvents,
      ruleEvents: decision.ruleEvents,
    },
  };
}
