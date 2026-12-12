import { describe, expect, it } from 'vitest';
import { createGroundShotEnvironment } from '@park-golf/physics-engine';
import { summarizeScorecard } from '@park-golf/ui';
import { beginShot, createInitialPlayState, finishShot, rotateHeading } from '../src/playState';
import { practiceCourse, practiceHole } from '../src/practiceCourse';

const environment = createGroundShotEnvironment(practiceHole);
const degrees = Math.PI / 180;

describe('첫 홀 플레이부터 스코어카드까지', () => {
  it('실제 1홀에서 화면의 입력 단위로 티샷과 퍼트로 2타를 기록한다', () => {
    expect(practiceCourse.holes).toHaveLength(1);
    let play = createInitialPlayState(practiceHole);
    const inputs = [
      { mode: 'stroke', headingRad: 0, power: 0.72 },
      { mode: 'putt', headingRad: 294 * degrees, power: 0.47 },
    ] as const;

    for (const input of inputs) {
      const moving = beginShot({ ...play, ...input }, environment);
      expect(moving.phase).toBe('moving');
      expect(beginShot(moving, environment)).toBe(moving);
      const shot = moving.pendingShot!;
      expect(shot.frames.length).toBeGreaterThan(1);
      play = finishShot(moving, shot, environment);
      expect(finishShot(play, shot, environment)).toBe(play);
    }

    expect(play.phase).toBe('holed');
    expect(play.ball.positionM).toEqual(environment.cup.positionM);
    expect(play.score.scorecard.holes).toEqual([
      { holeId: practiceHole.id, strokes: 2, complete: true, penalties: [] },
    ]);
    expect(summarizeScorecard(play.score.scorecard).grandTotal).toBe(2);
  });

  it('연습 경계를 벗어나면 이전 위치에서 다시 준비하고 샷만 1타 기록한다', () => {
    const ready = createInitialPlayState(practiceHole);
    const moving = beginShot({ ...ready, headingRad: 90 * degrees, power: 1 }, environment);
    expect(moving.pendingShot?.endReason).toBe('boundary');
    const finished = finishShot(moving, moving.pendingShot!, environment);

    expect(finished.phase).toBe('ready');
    expect(finished.ball).toEqual(ready.ball);
    expect(finished.score.scorecard.holes[0]).toMatchObject({ strokes: 1, penalties: [], complete: false });
  });

  it('다시 시작하면 이전 샷 콜백이 초기 상태나 새 샷에 영향을 주지 않는다', () => {
    const old = beginShot(createInitialPlayState(practiceHole), environment);
    const reset = createInitialPlayState(practiceHole);
    const next = beginShot(reset, environment);
    expect(finishShot(reset, old.pendingShot!, environment)).toBe(reset);
    expect(finishShot(next, old.pendingShot!, environment)).toBe(next);
    expect(reset.score.scorecard.holes[0]).toMatchObject({ strokes: 0, complete: false });
  });

  it('방향 회전이 정규화된다', () => {
    expect(rotateHeading(0, -0.1)).toBeGreaterThan(6);
    expect(rotateHeading(6.2, 0.2)).toBeLessThan(1);
  });
});
