import type { HoleScore, Scorecard } from '@park-golf/contracts';
import type { RuleDecision } from '@park-golf/rule-engine';

export interface ScorecardState {
  readonly scorecard: Scorecard;
  /** 저장·재개할 때 점수와 함께 유지하는 라운드 내 이벤트 ID다. */
  readonly recordedEventIds: readonly string[];
}

export interface ScoreDecisionEvent {
  /** 샷 ID 또는 샷과 구분되는 규칙 선언 ID다. 재전송 시 같은 ID를 사용한다. */
  readonly eventId: string;
  readonly holeId: string;
  readonly decision: RuleDecision;
}

export function createScorecard(playerId: string, holeIds: readonly string[]): ScorecardState {
  if (!playerId.trim() || holeIds.some((id) => !id.trim()) ||
      new Set(holeIds).size !== holeIds.length) {
    throw new RangeError('플레이어와 홀 ID가 유효해야 하며 홀 ID는 중복될 수 없습니다.');
  }

  return {
    scorecard: {
      playerId,
      holes: holeIds.map((holeId) => ({ holeId, strokes: 0, penalties: [], complete: false })),
    },
    recordedEventIds: [],
  };
}

/** 하나의 최종 규칙 결정을 지정된 홀에 한 번 반영한다. */
export function recordScoreDecision(state: ScorecardState, event: ScoreDecisionEvent): ScorecardState {
  if (!event.eventId.trim()) throw new RangeError('점수 이벤트 ID가 필요합니다.');
  if (state.recordedEventIds.includes(event.eventId)) return state;

  const index = state.scorecard.holes.findIndex((hole) => hole.holeId === event.holeId);
  const hole = state.scorecard.holes[index];
  if (!hole) throw new RangeError('스코어카드에 없는 홀입니다.');
  if (hole.complete) return state;

  const { decision } = event;
  if (decision.status !== 'ready' && decision.status !== 'holed') return state;

  const penalties = decision.ruleEvents.flatMap((ruleEvent) =>
    ruleEvent.type === 'penalty-applied' ? [ruleEvent.penalty] : [],
  );
  const updated: HoleScore = {
    ...hole,
    strokes: hole.strokes + decision.strokeDelta,
    penalties: [...hole.penalties, ...penalties],
    complete: decision.status === 'holed',
  };

  const holes = [...state.scorecard.holes];
  holes[index] = updated;
  return {
    scorecard: { ...state.scorecard, holes },
    recordedEventIds: [...state.recordedEventIds, event.eventId],
  };
}

export interface RoundProgress {
  readonly currentHoleIndex: number;
  readonly score: ScorecardState;
}

export function createRound(playerId: string, holeIds: readonly string[]): RoundProgress {
  if (holeIds.length === 0) throw new RangeError('라운드에는 홀이 하나 이상 필요합니다.');
  return { currentHoleIndex: 0, score: createScorecard(playerId, holeIds) };
}

export function advanceRound(round: RoundProgress): RoundProgress | null {
  const { currentHoleIndex, score } = round;
  const next = currentHoleIndex + 1;
  if (!score.scorecard.holes[currentHoleIndex]?.complete || next >= score.scorecard.holes.length) {
    return null;
  }
  return { ...round, currentHoleIndex: next };
}

export { resolvePendingPracticeShot, type PracticeMatchShotResult } from './practiceMatch';
export { adjudicatePracticeShot, createPracticeTeeBall } from './practiceShot';
