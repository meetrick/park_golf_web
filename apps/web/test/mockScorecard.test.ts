import { describe, expect, it } from 'vitest';
import { summarizeScorecard } from '@park-golf/ui';
import { createDemoScorecard } from '../src/mockScorecard';
import { createInitialPlayState, type PlayState } from '../src/playState';
import { createDemoHole } from '@park-golf/renderer';

function withPlay(partial: Partial<PlayState>): PlayState {
  return { ...createInitialPlayState(createDemoHole()), ...partial };
}

describe('모의 스코어카드', () => {
  it('미플레이 홀과 모의 벌타를 결과 합계에 넣지 않는다', () => {
    const scorecard = createDemoScorecard(
      withPlay({ phase: 'holed', strokes: 3 }),
    );
    expect(scorecard.holes[0]?.complete).toBe(true);
    expect(scorecard.holes[0]?.strokes).toBe(3);
    expect(scorecard.holes[0]?.penalties).toEqual([]);
    expect(scorecard.holes[2]?.strokes).toBe(0);
    expect(scorecard.holes[2]?.complete).toBe(false);

    const summary = summarizeScorecard(scorecard);
    expect(summary.strokeTotal).toBe(3);
    expect(summary.penaltyTotal).toBe(0);
    expect(summary.grandTotal).toBe(3);
  });
});
