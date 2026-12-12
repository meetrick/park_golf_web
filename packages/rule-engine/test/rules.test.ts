import type { BallState, PhysicsEvent, Vec3 } from '@park-golf/contracts';
import { describe, expect, it } from 'vitest';
import { adjudicateShot, adjudicateUnplayable, type ReliefOptions } from '../src';

const point = (x: number, z: number): Vec3 => ({ x, y: 0, z });
const anchor = point(0, 0);
const relief: ReliefOptions = { cupPositionM: point(0, -10), clubLengthM: 0.8, candidates: [] };

function motion(phase: BallState['phase'], physicsEvents: readonly PhysicsEvent[], elapsedTicks = 8) {
  return {
    ball: { positionM: point(2, 0), velocityMps: point(0, 0), phase },
    elapsedTicks,
    physicsEvents,
  };
}

const stopped = { tick: 8, type: 'ball-stopped' } as const;
const crossed = { tick: 5, type: 'boundary-crossed' } as const;

describe('첫 홀 스트로크 판정', () => {
  it('PG-RULE-PLAY-002 · 공이 움직이지 않은 헛스윙은 타수를 더하지 않는다', () => {
    expect(adjudicateShot({ kind: 'no-stroke' }, relief)).toEqual({
      status: 'ready', strokeDelta: 0, ruleEvents: [],
    });
  });

  it('PG-RULE-PLAY-001 · 움직이는 공은 정지 결과를 기다린다', () => {
    expect(adjudicateShot({ kind: 'stroke', motion: motion('in-motion', []) }, relief)).toEqual({
      status: 'awaiting-settlement', strokeDelta: 0, ruleEvents: [],
    });
  });

  it('PG-RULE-PLAY-004 · 컵 포착 뒤 같은 tick의 표면 변경과 중복 홀인 통지는 타수를 바꾸지 않는다', () => {
    const cup = { tick: 8, type: 'ball-holed' } as const;
    const observation = motion('holed', [cup, cup, { tick: 8, type: 'surface-changed', surface: 'green' }]);
    expect(adjudicateShot({ kind: 'stroke', motion: observation }, relief)).toEqual({
      status: 'holed', strokeDelta: 1, ruleEvents: [],
    });
  });

  it('물리 이벤트 역순, 최종 tick 뒤 이벤트, 서로 다른 종료 이벤트를 거부한다', () => {
    const badSequences = [
      [stopped, crossed],
      [stopped, { tick: 9, type: 'boundary-crossed' }],
      [stopped, { tick: 8, type: 'boundary-crossed' }],
      [stopped, { tick: 8, type: 'ball-holed' }],
    ] satisfies PhysicsEvent[][];
    for (const events of badSequences) {
      expect(() => adjudicateShot({ kind: 'stroke', motion: motion('at-rest', events) }, relief))
        .toThrow(RangeError);
    }
  });

  it('PG-RULE-PEN-007 · 투터치는 1타와 2벌타를 한 번 적용한다', () => {
    const result = adjudicateShot({
      kind: 'double-touch', motion: motion('at-rest', [stopped, stopped]), boundary: { kind: 'inside' },
    }, relief);
    expect(result).toEqual({
      status: 'ready', strokeDelta: 1,
      ruleEvents: [{ type: 'penalty-applied', penalty: { ruleId: 'PG-RULE-PEN-007', strokes: 2 } }],
    });
  });
});

describe('PG-RULE-PEN-001 · 경계 판정과 구제', () => {
  it('일시 이탈과 물 표면 이벤트는 최종 인바운드 판정에 벌타를 추가하지 않는다', () => {
    const result = adjudicateShot({
      kind: 'stroke',
      motion: motion('at-rest', [crossed, { tick: 7, type: 'surface-changed', surface: 'water' }, stopped]),
      boundary: { kind: 'inside' },
    }, relief);
    expect(result).toEqual({ status: 'ready', strokeDelta: 1, ruleEvents: [] });
  });

  it('경계 접촉과 연습 물리의 첫 이탈을 공식 OB로 확정하지 않는다', () => {
    const contact = adjudicateShot({
      kind: 'stroke', motion: motion('at-rest', [stopped]), boundary: { kind: 'uncertain-contact' },
    }, relief);
    const firstExit = adjudicateShot({ kind: 'stroke', motion: motion('at-rest', [crossed], 5) }, relief);
    expect(contact).toEqual({ status: 'awaiting-boundary', strokeDelta: 1, ruleEvents: [] });
    expect(firstExit).toEqual(contact);
  });

  it('마지막 이탈점을 기준으로 2클럽 안의 후방 플레이 지점과 2벌타를 내보낸다', () => {
    const valid = point(1.6, 0);
    const result = adjudicateShot({
      kind: 'stroke',
      motion: motion('at-rest', [crossed, { ...crossed, tick: 7 }, stopped]),
      boundary: { kind: 'confirmed-ob', lastExitM: anchor },
    }, {
      ...relief,
      candidates: [
        { positionM: point(0, -0.25), playable: true },
        { positionM: point(1.61, 0), playable: true },
        { positionM: point(0, 0.25), playable: false },
        { positionM: valid, playable: true },
      ],
    });
    expect(result).toEqual({
      status: 'ready', strokeDelta: 1,
      ruleEvents: [
        { type: 'penalty-applied', penalty: { ruleId: 'PG-RULE-PEN-001', strokes: 2 } },
        { type: 'ball-relocated', ruleId: 'PG-RULE-PEN-001', positionM: valid },
      ],
    });
  });

  it('마지막 이탈점이 없으면 구제를 유보하고, 가능한 자리가 없으면 지정 OB 티를 쓴다', () => {
    const tee = { positionM: point(4, 0), playable: true };
    const observed = motion('at-rest', [crossed, stopped]);
    const pending = adjudicateShot({
      kind: 'stroke', motion: observed, boundary: { kind: 'confirmed-ob', designatedTee: tee },
    }, relief);
    const placed = adjudicateShot({
      kind: 'stroke', motion: observed, boundary: { kind: 'confirmed-ob', lastExitM: anchor, designatedTee: tee },
    }, relief);

    expect(pending.status).toBe('relief-required');
    expect(pending.ruleEvents).toHaveLength(1);
    expect(placed.status).toBe('ready');
    expect(placed.ruleEvents[1]).toEqual({
      type: 'ball-relocated', ruleId: 'PG-RULE-PEN-001', positionM: tee.positionM,
    });
  });

  it('명시적으로 선택한 연습 모드는 이전 위치로 복귀하고 별도의 규칙을 기록한다', () => {
    const result = adjudicateShot({
      kind: 'stroke',
      motion: motion('at-rest', [crossed], 5),
      boundary: { kind: 'practice-exit', returnPositionM: anchor },
    }, relief);
    expect(result).toEqual({
      status: 'ready', strokeDelta: 1,
      ruleEvents: [{ type: 'ball-relocated', ruleId: 'practice-first-exit', positionM: anchor }],
    });
  });
});

describe('언플레이어블 선언', () => {
  it.each([
    ['unplayable', 'PG-RULE-PEN-002'],
    ['water-hazard', 'PG-RULE-PEN-003'],
  ] as const)('%s 선언은 스트로크 없이 2벌타와 확인된 대체 위치를 적용한다', (kind, ruleId) => {
    const fallback = { positionM: point(0, 3), playable: true };
    expect(adjudicateUnplayable({ kind, anchorM: anchor, fallback }, relief)).toEqual({
      status: 'ready', strokeDelta: 0,
      ruleEvents: [
        { type: 'penalty-applied', penalty: { ruleId, strokes: 2 } },
        { type: 'ball-relocated', ruleId, positionM: fallback.positionM },
      ],
    });
  });
});
