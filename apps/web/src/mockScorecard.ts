import type { Scorecard } from '@park-golf/contracts';
import type { PlayState } from './playState';

/** #20 엔진 연동 전, 현재 플레이 홀만 반영하는 모의 Scorecard. */
export function createDemoScorecard(play: PlayState): Scorecard {
  return {
    playerId: 'local-player',
    holes: [
      {
        holeId: 'demo-hole-1',
        strokes: play.strokes,
        penalties: [],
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
        strokes: 0,
        penalties: [],
        complete: false,
      },
    ],
  };
}
