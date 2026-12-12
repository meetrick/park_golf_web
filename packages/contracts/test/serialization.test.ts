import { describe, expect, it } from 'vitest';
import { course, multiplayerEvent, replay, session, shotResult } from './fixtures';

describe('공유 계약', () => {
  it.each([
    ['코스', course],
    ['세션', session],
    ['샷 결과', shotResult],
    ['멀티플레이 이벤트', multiplayerEvent],
    ['리플레이', replay],
  ] as const)('%s을 JSON으로 왕복할 수 있다', (_name, fixture) => {
    expect(JSON.parse(JSON.stringify(fixture))).toStrictEqual(fixture);
  });

  it('연습 홀의 그리드 크기와 세션 및 리플레이 버전이 일치한다', () => {
    const [{ terrain }] = course.holes;
    expect(terrain.heightsM).toHaveLength(terrain.rows * terrain.columns);
    expect(replay.course).toEqual(session.course);
    expect(replay.ruleset).toEqual(session.ruleset);
    expect(replay.events[0].shot.shotId).toBe(replay.events[1].event.result.shotId);
  });
});
