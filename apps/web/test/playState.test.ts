import { describe, expect, it } from 'vitest';
import { createGroundShotEnvironment } from '@park-golf/physics-engine';
import { summarizeScorecard } from '@park-golf/ui';
import { beginShot, createInitialPlayState, finishShot, goToNextHole, rotateHeading } from '../src/playState';
import { playableCourses, practice } from '../src/playableCourses';

const practiceHole = practice.holes[0]!;

const environment = createGroundShotEnvironment(practiceHole);
const degrees = Math.PI / 180;

describe('첫 홀 플레이부터 스코어카드까지', () => {
  it('실제 1홀에서 화면의 입력 단위로 티샷과 퍼트로 2타를 기록한다', () => {
    expect(practice.holes).toHaveLength(1);
    let play = createInitialPlayState(practice);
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
    expect(play.round.score.scorecard.holes).toEqual([
      { holeId: practiceHole.id, strokes: 2, complete: true, penalties: [] },
    ]);
    expect(summarizeScorecard(play.round.score.scorecard).grandTotal).toBe(2);
  });

  it('연습 경계를 벗어나면 이전 위치에서 다시 준비하고 샷만 1타 기록한다', () => {
    const ready = createInitialPlayState(practice);
    const moving = beginShot({ ...ready, headingRad: 90 * degrees, power: 1 }, environment);
    expect(moving.pendingShot?.endReason).toBe('boundary');
    const finished = finishShot(moving, moving.pendingShot!, environment);

    expect(finished.phase).toBe('ready');
    expect(finished.ball).toEqual(ready.ball);
    expect(finished.round.score.scorecard.holes[0]).toMatchObject({ strokes: 1, penalties: [], complete: false });
  });

  it('다시 시작하면 이전 샷 콜백이 초기 상태나 새 샷에 영향을 주지 않는다', () => {
    const old = beginShot(createInitialPlayState(practice), environment);
    const reset = createInitialPlayState(practice);
    const next = beginShot(reset, environment);
    expect(finishShot(reset, old.pendingShot!, environment)).toBe(reset);
    expect(finishShot(next, old.pendingShot!, environment)).toBe(next);
    expect(reset.round.score.scorecard.holes[0]).toMatchObject({ strokes: 0, complete: false });
  });

  it('방향 회전이 정규화된다', () => {
    expect(rotateHeading(0, -0.1)).toBeGreaterThan(6);
    expect(rotateHeading(6.2, 0.2)).toBeLessThan(1);
  });
});

describe('송도 영감 코스 3홀 라운드', () => {
  it('완료한 홀만 넘어가고, 반복 입력 후에도 홀별·누적 타수를 한 번씩 기록한다', () => {
    const course = playableCourses[1]!;
    const route = [
      [[0, 77], [199, 18]],
      [[0, 92], [325, 16]],
      [[0, 98], [0, 68], [181, 17]],
    ] as const;
    const cumulative = [2, 4, 7];
    let play = createInitialPlayState(course);

    for (const [index, hole] of course.holes.entries()) {
      expect(play.round.currentHoleIndex).toBe(index);
      expect(play.ball.positionM).toMatchObject({ x: hole.teeM.x, z: hole.teeM.z });
      expect(goToNextHole(course, play)).toBe(play);
      const context = createGroundShotEnvironment(hole);

      for (const [angle, percent] of route[index]!) {
        const moving = beginShot({ ...play, headingRad: angle * degrees, power: percent / 100 }, context);
        const shot = moving.pendingShot!;
        play = finishShot(moving, shot, context);
        expect(finishShot(play, shot, context)).toBe(play);
      }

      expect(play.phase).toBe('holed');
      expect(play.statusText).toContain(`${route[index]!.length}타`);
      expect(summarizeScorecard(play.round.score.scorecard).grandTotal).toBe(cumulative[index]);
      const next = goToNextHole(course, play);
      expect(next.round.score).toBe(play.round.score);
      if (index === course.holes.length - 1) expect(next).toBe(play);
      play = next;
    }
    expect(play.round.score.recordedEventIds).toHaveLength(7);
  });
});
