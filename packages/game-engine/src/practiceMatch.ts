import {
  applyMatchEvent,
  type BallState,
  type CourseDefinition,
  type MatchDefinition,
  type MatchState,
  type MultiplayerEvent,
  type ShotInput,
  type ShotResult,
} from '@park-golf/contracts';
import { createGroundShotEnvironment, simulateGroundShot } from '@park-golf/physics-engine';
import { PRACTICE_RULESET } from '@park-golf/rule-engine';
import { adjudicatePracticeShot, createPracticeTeeBall } from './practiceShot';

export type PracticeMatchShotResult =
  | { readonly ok: true; readonly result: ShotResult }
  | {
      readonly ok: false;
      readonly code:
        | 'unsupported-ruleset'
        | 'incompatible-course'
        | 'invalid-event-log'
        | 'no-pending-shot'
        | 'unresolved-shot';
    };

/** Resolve the pending shot from a server-owned, complete event log for a practice match. */
export function resolvePendingPracticeShot(
  definition: MatchDefinition,
  course: CourseDefinition,
  events: readonly MultiplayerEvent[],
): PracticeMatchShotResult {
  if (definition.ruleset.id !== PRACTICE_RULESET.id || definition.ruleset.version !== PRACTICE_RULESET.version) {
    return { ok: false, code: 'unsupported-ruleset' };
  }
  if (
    course.ref.id !== definition.course.id ||
    course.ref.version !== definition.course.version ||
    course.holes.length !== definition.holeIds.length ||
    course.holes.some((hole, index) => hole.id !== definition.holeIds[index])
  ) {
    return { ok: false, code: 'incompatible-course' };
  }

  const ballsByPlayer = new Map<string, BallState>();
  let state: MatchState | null = null;
  let pending: ShotInput | null = null;
  for (const event of events) {
    const applied = applyMatchEvent(definition, state, event);
    if (!applied.ok) return { ok: false, code: 'invalid-event-log' };
    state = applied.state;

    const { payload } = event;
    if (payload.type === 'shot-accepted') {
      pending = payload.shot;
    } else if (payload.type === 'shot-resolved' && pending) {
      ballsByPlayer.set(pending.playerId, payload.result.ball);
      pending = null;
    } else if (payload.type === 'hole-changed') {
      ballsByPlayer.clear();
    }
  }

  if (!pending || state?.turn?.stage !== 'awaiting-result') {
    return { ok: false, code: 'no-pending-shot' };
  }
  const hole = course.holes[state.holeIndex];
  if (!hole) return { ok: false, code: 'incompatible-course' };

  const environment = createGroundShotEnvironment(hole);
  const address = ballsByPlayer.get(pending.playerId) ?? createPracticeTeeBall(hole);
  const motion = simulateGroundShot(environment, address, pending);
  const { decision, result } = adjudicatePracticeShot(address, motion, environment);
  if (decision.status !== 'ready' && decision.status !== 'holed') {
    return { ok: false, code: 'unresolved-shot' };
  }
  return { ok: true, result };
}
