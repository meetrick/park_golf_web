import type { RuleDecision } from '@park-golf/rule-engine';
import { describe, expect, it } from 'vitest';
import { createScorecard, recordScoreDecision, type ScorecardState, type ScoreDecisionEvent } from '../src';

const stroke = { status: 'ready', strokeDelta: 1, ruleEvents: [] } as const satisfies RuleDecision;
const holed = { ...stroke, status: 'holed' } as const satisfies RuleDecision;
const penalty = { ruleId: 'PG-RULE-PEN-002', strokes: 2 };
const penaltyDecision = {
  status: 'ready',
  strokeDelta: 0,
  ruleEvents: [
    { type: 'penalty-applied', penalty },
    { type: 'ball-relocated', ruleId: penalty.ruleId, positionM: { x: 1, y: 0, z: 0 } },
  ],
} as const satisfies RuleDecision;
const event = (eventId: string, holeId: string, decision: RuleDecision): ScoreDecisionEvent =>
  ({ eventId, holeId, decision });

describe('로컬 스코어카드', () => {
  it('복수 홀의 순서와 홀별 타수, 벌타 및 완료 여부를 보존한다', () => {
    const initial = createScorecard('local', ['hole-a', 'hole-b', 'hole-c']);
    const result = [
      event('shot-a1', 'hole-a', stroke),
      event('relief-a1', 'hole-a', penaltyDecision),
      event('shot-a2', 'hole-a', holed),
      event('shot-b1', 'hole-b', stroke),
      event('relief-b1', 'hole-b', penaltyDecision),
    ].reduce(recordScoreDecision, initial);

    expect(result.scorecard).toEqual({
      playerId: 'local',
      holes: [
        { holeId: 'hole-a', strokes: 2, penalties: [penalty], complete: true },
        { holeId: 'hole-b', strokes: 1, penalties: [penalty], complete: false },
        { holeId: 'hole-c', strokes: 0, penalties: [], complete: false },
      ],
    });
    expect(initial.scorecard.holes.every((hole) => hole.strokes === 0)).toBe(true);
  });

  it('중복 이벤트는 재개 후에도 다른 홀이나 벌타에 적용되지 않는다', () => {
    const initial = createScorecard('local', ['a', 'b']);
    const scored = recordScoreDecision(initial, event('shot-1', 'a', {
      ...penaltyDecision, strokeDelta: 1,
    }));
    const restored: ScorecardState = JSON.parse(JSON.stringify(scored));

    expect(recordScoreDecision(restored, event('shot-1', 'a', stroke))).toBe(restored);
    expect(recordScoreDecision(restored, event('shot-1', 'b', holed))).toBe(restored);
    expect(restored.scorecard.holes[0]).toMatchObject({ strokes: 1, penalties: [penalty] });
  });

  it.each(['awaiting-settlement', 'awaiting-boundary', 'relief-required'] as const)(
    '중단 상태 %s는 점수와 이벤트 ID를 확정하지 않는다',
    (status) => {
      const initial = recordScoreDecision(createScorecard('local', ['a']), event('first', 'a', stroke));
      const pending = recordScoreDecision(initial, event('retry', 'a', { ...penaltyDecision, status }));
      expect(pending).toBe(initial);
      expect(pending.scorecard.holes[0]).toMatchObject({ strokes: 1, complete: false });
      expect(pending.recordedEventIds).toEqual(['first']);

      const final = recordScoreDecision(pending, event('retry', 'a', holed));
      expect(final.scorecard.holes[0]).toMatchObject({ strokes: 2, complete: true });
      expect(final.recordedEventIds).toEqual(['first', 'retry']);
    },
  );

  it('홀인 재전송과 완료된 홀의 늦은 이벤트를 무시한다', () => {
    const initial = createScorecard('local', ['a']);
    const final = recordScoreDecision(initial, event('shot-1', 'a', holed));
    expect(recordScoreDecision(final, event('shot-1', 'a', holed))).toBe(final);
    expect(recordScoreDecision(final, event('late', 'a', stroke))).toBe(final);
  });

  it('정상적인 0타 결정의 중복을 차단하고 알 수 없는 홀을 거부한다', () => {
    const initial = createScorecard('local', ['a']);
    const missed = recordScoreDecision(initial, event('whiff', 'a', { ...stroke, strokeDelta: 0 }));
    expect(missed.scorecard.holes[0]).toMatchObject({ strokes: 0, complete: false });
    expect(recordScoreDecision(missed, event('whiff', 'a', stroke))).toBe(missed);
    expect(() => recordScoreDecision(missed, event('shot', 'invalid', holed))).toThrow(RangeError);
    expect(() => createScorecard('local', ['a', 'a'])).toThrow(RangeError);
  });
});
