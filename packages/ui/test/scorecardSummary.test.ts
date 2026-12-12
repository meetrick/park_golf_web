import { describe, expect, it } from 'vitest';
import type { Scorecard } from '@park-golf/contracts';
import { summarizeScorecard } from '../src/scorecardSummary';

const sample: Scorecard = {
  playerId: 'player-1',
  holes: [
    {
      holeId: 'hole-1',
      strokes: 4,
      penalties: [{ ruleId: 'ob', strokes: 1 }],
      complete: true,
    },
    {
      holeId: 'hole-2',
      strokes: 2,
      penalties: [],
      complete: false,
    },
    {
      holeId: 'hole-3',
      strokes: 3,
      penalties: [],
      complete: true,
    },
  ],
};

describe('스코어카드 요약', () => {
  it('완료 홀만 타수·벌타 합계에 넣는다', () => {
    const summary = summarizeScorecard(sample);
    expect(summary.holes[0]?.total).toBe(5);
    expect(summary.penaltyTotal).toBe(1);
    // hole-2(미완료 strokes 2)는 합계에서 제외 → 4+3=7
    expect(summary.strokeTotal).toBe(7);
    expect(summary.grandTotal).toBe(8);
  });

  it('미완료 홀을 구분한다', () => {
    const summary = summarizeScorecard(sample);
    expect(summary.completedHoles).toBe(2);
    expect(summary.incompleteHoles).toBe(1);
    expect(summary.holes[1]?.complete).toBe(false);
  });
});
