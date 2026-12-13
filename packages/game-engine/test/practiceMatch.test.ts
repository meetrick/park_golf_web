import { readFileSync } from 'node:fs';
import type { CourseDefinition, MatchDefinition, MultiplayerEvent, MultiplayerPayload, ShotInput } from '@park-golf/contracts';
import { createGroundShotEnvironment } from '@park-golf/physics-engine';
import { PRACTICE_RULESET } from '@park-golf/rule-engine';
import { describe, expect, it } from 'vitest';
import { createPracticeTeeBall, resolvePendingPracticeShot } from '../src';

const course = JSON.parse(
  readFileSync(new URL('../../../content/courses/practice-1hole.json', import.meta.url), 'utf8'),
) as CourseDefinition;
const hole = course.holes[0]!;
const definition: MatchDefinition = {
  matchId: 'practice-match',
  course: course.ref,
  ruleset: PRACTICE_RULESET,
  holeIds: [hole.id],
};

function event(sequence: number, payload: MultiplayerPayload): MultiplayerEvent {
  return {
    schemaVersion: 1,
    matchId: definition.matchId,
    eventId: `practice-event-${sequence}`,
    sequence,
    payload,
  };
}

function start(match: MatchDefinition): MultiplayerEvent {
  return event(1, {
    type: 'match-started',
    playerIds: ['alice', 'bob'],
    course: match.course,
    ruleset: match.ruleset,
  });
}

function accepted(sequence: number, playerId: string, input: Partial<ShotInput> = {}): MultiplayerEvent {
  return event(sequence, {
    type: 'shot-accepted',
    shot: {
      shotId: `practice-shot-${sequence}`,
      playerId,
      holeId: hole.id,
      mode: 'stroke',
      headingRad: 0,
      power: 0.72,
      ...input,
    },
  });
}

function resolve(events: readonly MultiplayerEvent[], match = definition, playableCourse = course) {
  const outcome = resolvePendingPracticeShot(match, playableCourse, events);
  if (!outcome.ok) throw new Error(outcome.code);
  return outcome.result;
}

describe('서버 연습 매치 샷 판정', () => {
  it('재시작한 서버가 로그에서 두 플레이어의 공을 따로 복원하고 같은 샷 결과를 계산한다', () => {
    const aliceTee = [start(definition), accepted(2, 'alice')];
    const first = resolve(aliceTee);
    expect(first.ball.phase).toBe('at-rest');
    expect(first.ball.positionM).not.toEqual(createPracticeTeeBall(hole).positionM);
    expect(resolve(JSON.parse(JSON.stringify(aliceTee)))).toEqual(first);
    const bobTee = [
      ...aliceTee,
      event(3, { type: 'shot-resolved', result: first }),
      event(4, { type: 'turn-changed', playerId: 'bob' }),
      accepted(5, 'bob'),
    ];
    const second = resolve(bobTee);
    expect(second.ball).toEqual(first.ball);
    expect(second.shotId).not.toBe(first.shotId);

    const alicePutt = [
      ...bobTee,
      event(6, { type: 'shot-resolved', result: second }),
      event(7, { type: 'turn-changed', playerId: 'alice' }),
      accepted(8, 'alice', { mode: 'putt', headingRad: 294 * Math.PI / 180, power: 0.47 }),
    ];
    expect(resolve(alicePutt).ball).toMatchObject({
      phase: 'holed',
      positionM: createGroundShotEnvironment(hole).cup.positionM,
    });
  });

  it('연습 경계 이탈 시 어드레스 위치로 돌아가고 저장 가능한 결과를 반환한다', () => {
    const result = resolve([start(definition), accepted(2, 'alice', { headingRad: Math.PI / 2, power: 1 })]);
    expect(result.ball).toEqual(createPracticeTeeBall(hole));
    expect(result.physicsEvents.at(-1)?.type).toBe('boundary-crossed');
    expect(result.ruleEvents).toEqual([{
      type: 'ball-relocated', ruleId: 'practice-first-exit', positionM: createPracticeTeeBall(hole).positionM,
    }]);
  });

  it('홀 전환 시 앞 홀의 공 위치를 버리고 다음 홀 티에서 시작한다', () => {
    const secondHole = { ...hole, id: 'practice-hole-2' };
    const twoHoleCourse = { ...course, holes: [hole, secondHole] };
    const match = { ...definition, holeIds: twoHoleCourse.holes.map(({ id }) => id) };
    const alpha = [start(match), accepted(2, 'alice')];
    const first = resolve(alpha, match, twoHoleCourse);
    const beta = [
      ...alpha,
      event(3, { type: 'shot-resolved', result: { ...first, ball: { ...first.ball, phase: 'holed' } } }),
      event(4, { type: 'turn-changed', playerId: 'bob' }),
      accepted(5, 'bob'),
    ];
    const second = resolve(beta, match, twoHoleCourse);
    const newHole = [
      ...beta,
      event(6, { type: 'shot-resolved', result: { ...second, ball: { ...second.ball, phase: 'holed' } } }),
      event(7, { type: 'hole-changed', holeId: secondHole.id }),
      accepted(8, 'alice', { holeId: secondHole.id, power: 0 }),
    ];
    expect(resolve(newHole, match, twoHoleCourse).ball).toEqual(createPracticeTeeBall(secondHole));
  });

  it('지원하지 않는 규칙, 코스 버전 불일치, 비연속 로그, 대기 샷 부재를 구분한다', () => {
    expect(resolvePendingPracticeShot({ ...definition, ruleset: { ...definition.ruleset, version: '0' } }, course, []))
      .toEqual({ ok: false, code: 'unsupported-ruleset' });
    expect(resolvePendingPracticeShot(definition, { ...course, ref: { ...course.ref, version: '0' } }, []))
      .toEqual({ ok: false, code: 'incompatible-course' });
    expect(resolvePendingPracticeShot(definition, course, [start(definition), accepted(3, 'alice')]))
      .toEqual({ ok: false, code: 'invalid-event-log' });
    expect(resolvePendingPracticeShot(definition, course, [start(definition)]))
      .toEqual({ ok: false, code: 'no-pending-shot' });
  });

  it('물리 시뮬레이션이 제한 tick까지 멈추지 않으면 결과를 확정하지 않는다', () => {
    const slope = {
      ...hole,
      terrain: {
        ...hole.terrain,
        heightsM: hole.terrain.heightsM.map((height, index) => height + Math.floor(index / hole.terrain.columns) * 2),
      },
      inBoundsM: [{ x: -10000, z: -10000 }, { x: 10000, z: -10000 }, { x: 10000, z: 10000 }, { x: -10000, z: 10000 }],
    };
    expect(resolvePendingPracticeShot(definition, { ...course, holes: [slope] }, [
      start(definition), accepted(2, 'alice', { power: 1 }),
    ])).toEqual({ ok: false, code: 'unresolved-shot' });
  });
});
