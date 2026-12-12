import type { Scorecard } from '@park-golf/contracts';
import type { PlayState } from './playState';

/** #20 엔진 연동 전, 계약 Scorecard 형태로 화면을 검증하는 모의 데이터. */
export function createDemoScorecard(play: PlayState): Scorecard {
  const hole1Complete = play.phase === 'holed' || play.strokes > 0;
  return {
    playerId: 'local-player',
    holes: [
      {
        holeId: 'demo-hole-1',
        strokes: Math.max(play.strokes, hole1Complete ? play.strokes : 0),
        penalties:
          play.strokes >= 3
            ? [{ ruleId: 'mock-practice-penalty', strokes: 1 }]
            : [],
        complete: play.phase === 'holed',
      },
      {
        holeId: 'demo-hole-2',
        strokes: 0,
        penalties: [],
        complete: false,
      },
      {
        holeId: 'demo-hole-3',
        strokes: play.phase === 'holed' ? 4 : 0,
        penalties: [],
        complete: play.phase === 'holed',
      },
    ],
  };
}
