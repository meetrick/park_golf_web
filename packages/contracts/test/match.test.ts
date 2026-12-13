import { describe, expect, it } from 'vitest';
import {
  applyMatchEvent,
  decideMatchShot,
  replayMatchEvents,
  type MatchDefinition,
  type MatchShotRequest,
  type MatchState,
  type MultiplayerEvent,
  type MultiplayerPayload,
  type ShotInput,
} from '../src';
import { shotResult } from './fixtures';

const definition: MatchDefinition = {
  matchId: 'match-1',
  course: { id: 'course', version: '1' },
  ruleset: { id: 'rules', version: '2' },
  holeIds: ['first', 'second'],
};

function event(sequence: number, payload: MultiplayerPayload): MultiplayerEvent {
  return { schemaVersion: 1, matchId: definition.matchId, eventId: `event-${sequence}`, sequence, payload };
}

function shot(playerId = 'alice', holeId = 'first'): ShotInput {
  return { shotId: `shot-${playerId}-${holeId}`, playerId, holeId, mode: 'putt', headingRad: 0, power: 0.4 };
}

function resolved(sequence: number, input: ShotInput, phase: 'at-rest' | 'holed' | 'in-motion' = 'holed') {
  return event(sequence, {
    type: 'shot-resolved',
    result: { ...shotResult, shotId: input.shotId, ball: { ...shotResult.ball, phase } },
  });
}

const start = event(1, {
  type: 'match-started', playerIds: ['alice', 'bob'], course: definition.course, ruleset: definition.ruleset,
});
const aliceFirst = shot();
const aliceAccepted = event(2, { type: 'shot-accepted', shot: aliceFirst });
const firstHole = [
  start,
  aliceAccepted,
  resolved(3, aliceFirst),
  event(4, { type: 'turn-changed', playerId: 'bob' }),
  event(5, { type: 'shot-accepted', shot: shot('bob') }),
  resolved(6, shot('bob')),
];

function checkpoint(events: readonly MultiplayerEvent[] = [start]): MatchState {
  const result = replayMatchEvents(definition, null, events);
  if (!result.ok || !result.state) throw new Error('expected a valid checkpoint');
  return result.state;
}

const request: MatchShotRequest = {
  schemaVersion: 1, matchId: definition.matchId, eventId: aliceAccepted.eventId, afterSequence: 1, shot: aliceFirst,
};
const noReceipts = { byEventId: null, byShotId: null };

describe('멀티플레이 샷 입장 규약', () => {
  it('인증된 참가자의 현재 홀과 타순 및 연결된 순번만 수락한다', () => {
    const state = checkpoint();
    const decide = (actorId: string, changes: Partial<MatchShotRequest>) =>
      decideMatchShot(definition, state, actorId, { ...request, ...changes }, noReceipts);
    expect(decide('alice', {})).toEqual({ ok: true, status: 'accepted', event: aliceAccepted });
    expect(decide('stranger', {})).toEqual({ ok: false, code: 'not-a-member' });
    expect(decide('bob', {})).toEqual({ ok: false, code: 'player-mismatch' });
    expect(decide('bob', { shot: shot('bob') })).toEqual({ ok: false, code: 'wrong-turn' });
    expect(decide('alice', { shot: shot('alice', 'second') })).toEqual({ ok: false, code: 'wrong-hole' });
    expect(decide('alice', { afterSequence: 0 })).toEqual({ ok: false, code: 'stale-sequence' });
    expect(decide('alice', { shot: { ...aliceFirst, power: Infinity } })).toEqual({ ok: false, code: 'invalid-shot' });
  });

  it('타순이 넘어간 뒤의 동일 요청에 기존 결과를 반환하고 ID 재사용을 거부한다', () => {
    const state = checkpoint(firstHole.slice(0, 4));
    const accepted = decideMatchShot(definition, checkpoint(), 'alice', request, noReceipts);
    if (!accepted.ok) throw new Error('expected the original shot to be accepted');
    const receipts = { byEventId: accepted.event, byShotId: accepted.event };

    expect(decideMatchShot(definition, state, 'alice', request, receipts))
      .toEqual({ ok: true, status: 'duplicate', event: accepted.event });
    expect(decideMatchShot(definition, state, 'alice', {
      ...request, shot: { ...request.shot, power: 0.8 },
    }, receipts)).toEqual({ ok: false, code: 'id-conflict' });
    expect(decideMatchShot(definition, state, 'alice', { ...request, eventId: 'other-event' }, {
      byEventId: null, byShotId: receipts.byShotId,
    })).toEqual({ ok: false, code: 'id-conflict' });
    expect(decideMatchShot(definition, state, 'alice', request, {
      byEventId: start, byShotId: null,
    })).toEqual({ ok: false, code: 'id-conflict' });
  });
});

describe('멀티플레이 이벤트 투영 및 재접속', () => {
  it('시작할 때 버전과 참가자 순서를 고정한다', () => {
    expect(checkpoint()).toMatchObject({
      course: definition.course, ruleset: definition.ruleset, holeIndex: 0, lastSequence: 1,
      turn: { playerId: 'alice', stage: 'ready' },
    });
    const otherCourse = { ...definition, course: { ...definition.course, version: '0' } };
    const otherRules = { ...definition, ruleset: { ...definition.ruleset, id: 'other' } };
    expect(applyMatchEvent(otherCourse, null, start)).toEqual({ ok: false, code: 'incompatible-match' });
    expect(applyMatchEvent(otherRules, null, start)).toEqual({ ok: false, code: 'incompatible-match' });
    expect(replayMatchEvents(otherRules, checkpoint(), [])).toEqual({ ok: false, code: 'incompatible-match' });
    expect(applyMatchEvent(definition, null, event(1, {
      type: 'match-started', playerIds: ['alice', 'alice'], course: definition.course, ruleset: definition.ruleset,
    }))).toEqual({ ok: false, code: 'invalid-event' });
  });

  it('샷 결과 전 타순 이동과 모든 참가자가 홀인하기 전 홀 이동을 거부한다', () => {
    const pending = checkpoint([start, aliceAccepted]);
    expect(applyMatchEvent(definition, pending, event(3, { type: 'turn-changed', playerId: 'bob' })))
      .toEqual({ ok: false, code: 'invalid-transition' });
    expect(applyMatchEvent(definition, pending, resolved(3, shot('bob'))))
      .toEqual({ ok: false, code: 'invalid-transition' });
    expect(applyMatchEvent(definition, pending, resolved(3, aliceFirst, 'in-motion')))
      .toEqual({ ok: false, code: 'invalid-transition' });
    const partial = checkpoint(firstHole.slice(0, 3));
    expect(applyMatchEvent(definition, partial, event(4, { type: 'hole-changed', holeId: 'second' })))
      .toEqual({ ok: false, code: 'invalid-transition' });
    expect(applyMatchEvent(definition, partial, event(4, { type: 'turn-changed', playerId: 'alice' })))
      .toEqual({ ok: false, code: 'invalid-transition' });
    expect(applyMatchEvent(definition, checkpoint(firstHole), event(7, { type: 'match-completed' })))
      .toEqual({ ok: false, code: 'invalid-transition' });
  });

  it('홀인한 참가자를 건너뛰고 남은 한 명의 차례를 유지한다', () => {
    const state = checkpoint([...firstHole.slice(0, 5), resolved(6, shot('bob'), 'at-rest')]);
    expect(applyMatchEvent(definition, state, event(7, { type: 'turn-changed', playerId: 'bob' })))
      .toMatchObject({ ok: true, state: { turn: { stage: 'ready', playerId: 'bob' } } });
  });

  it('재접속 시 순서대로 받은 증분 로그와 전체 로그가 같은 완료 상태를 만든다', () => {
    const aliceSecond = shot('alice', 'second');
    const bobSecond = shot('bob', 'second');
    const secondHole = [
      event(7, { type: 'hole-changed', holeId: 'second' }),
      event(8, { type: 'shot-accepted', shot: aliceSecond }),
      resolved(9, aliceSecond),
      event(10, { type: 'turn-changed', playerId: 'bob' }),
      event(11, { type: 'shot-accepted', shot: bobSecond }),
      resolved(12, bobSecond),
      event(13, { type: 'match-completed' }),
    ];
    const log = [...firstHole, ...secondHole];
    const saved = checkpoint(log.slice(0, 2));
    expect(saved.turn).toMatchObject({ stage: 'awaiting-result', shotId: aliceFirst.shotId });
    const completed = checkpoint(log);
    expect(completed).toMatchObject({ holeIndex: 1, lastSequence: 13, turn: null });
    expect(replayMatchEvents(definition, saved, log.slice(2))).toEqual({ ok: true, state: completed });
    expect(replayMatchEvents(definition, saved, log.slice(1))).toEqual({ ok: false, code: 'invalid-sequence' });
    expect(replayMatchEvents(definition, saved, log.slice(3))).toEqual({ ok: false, code: 'invalid-sequence' });
    expect(replayMatchEvents(definition, saved, [log[3]!, log[2]!])).toEqual({ ok: false, code: 'invalid-sequence' });
    expect(replayMatchEvents(definition, null, [])).toEqual({ ok: true, state: null });
    expect(applyMatchEvent(definition, completed, event(14, { type: 'match-completed' })))
      .toEqual({ ok: false, code: 'invalid-transition' });
  });
});
