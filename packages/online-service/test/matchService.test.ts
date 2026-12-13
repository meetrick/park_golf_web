import { describe, expect, it } from 'vitest';
import type { CourseVersion, RulesetVersion, ShotResult } from '@park-golf/contracts';
import {
  createCourseHoleCatalog,
  createFirebaseEmulatorMatchBackend,
  createInMemoryAuthAdapter,
  createInMemoryMatchBackend,
  createOnlineMatchService,
  createOptionalAuthService,
} from '../src';

const COURSE_PRACTICE: CourseVersion = { id: 'practice-1hole', version: '0.1.0' };
const COURSE_TWO_HOLES: CourseVersion = { id: 'demo-2hole', version: '0.1.0' };
const RULESET_KPGA: RulesetVersion = { id: 'kpga-standard', version: '2026.1' };

const TRUSTED_CATALOG = createCourseHoleCatalog([
  { ref: COURSE_PRACTICE, holes: [{ id: 'practice-hole-1' }] as never },
  { ref: COURSE_TWO_HOLES, holes: [{ id: 'hole-1' }, { id: 'hole-2' }] as never },
]);

function makeShotResult(shotId: string, phase: 'at-rest' | 'holed'): ShotResult {
  return {
    shotId,
    ball: {
      phase,
      positionM: { x: 0, y: 0.05, z: phase === 'holed' ? -45 : -20 },
      velocityMps: { x: 0, y: 0, z: 0 },
    },
    elapsedTicks: 90,
    physicsEvents: [{ tick: 90, type: phase === 'holed' ? 'ball-holed' : 'ball-stopped' }],
    ruleEvents: [],
  };
}

describe('온라인 매치 서비스 — 비공개 로비·초대·권한·턴·중복·재접속 (#30)', () => {
  it('비공개 매치 생성·초대 코드·방장 시작·정원(2~4명) 및 비참가자 접근 차단을 검증한다', async () => {
    const authAdapter = createInMemoryAuthAdapter();
    const matchBackend = createInMemoryMatchBackend(authAdapter);
    const service = createOnlineMatchService({
      backend: matchBackend,
      courseCatalog: TRUSTED_CATALOG,
    });

    const signInUser = async (name: string) => {
      const auth = createOptionalAuthService({ adapter: authAdapter });
      const res = await auth.signIn({ provider: 'anonymous', displayName: name });
      if (!res.ok) throw new Error('signIn failed');
      return res.value;
    };

    const host = await signInUser('방장');
    const p2 = await signInUser('참가자2');
    const p3 = await signInUser('참가자3');
    const p4 = await signInUser('참가자4');
    const outsider = await signInUser('비참가자');

    // 게스트는 매치 생성 불가
    const guestCreate = await service.createPrivateMatch(null, {
      course: COURSE_PRACTICE,
      ruleset: RULESET_KPGA,
    });
    expect(guestCreate.ok).toBe(false);
    if (!guestCreate.ok) expect(guestCreate.code).toBe('AUTH_REQUIRED');

    // 방장이 비공개 매치 생성
    const created = await service.createPrivateMatch(host.idToken, {
      course: COURSE_PRACTICE,
      ruleset: RULESET_KPGA,
      inviteCode: 'PG2026',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const { matchId, inviteCode } = created.value;
    expect(inviteCode).toBe('PG2026');

    // 1명만 있을 때는 시작 거부
    const aloneStart = await service.startMatch(host.idToken, matchId);
    expect(aloneStart.ok).toBe(false);
    if (!aloneStart.ok) expect(aloneStart.code).toBe('NOT_ENOUGH_PLAYERS');

    // 잘못된 초대 코드 거부
    const wrongInvite = await service.joinPrivateMatch(p2.idToken, {
      matchId,
      inviteCode: 'WRONG1',
    });
    expect(wrongInvite.ok).toBe(false);
    if (!wrongInvite.ok) expect(wrongInvite.code).toBe('INVALID_INVITE_CODE');

    // 정상 초대 코드로 2~4명 참가 성공, 5번째 사용자는 정원 초과 거부
    expect((await service.joinPrivateMatch(p2.idToken, { matchId, inviteCode })).ok).toBe(true);
    expect((await service.joinPrivateMatch(p3.idToken, { matchId, inviteCode })).ok).toBe(true);
    expect((await service.joinPrivateMatch(p4.idToken, { matchId, inviteCode })).ok).toBe(true);

    const fifthJoin = await service.joinPrivateMatch(outsider.idToken, { matchId, inviteCode });
    expect(fifthJoin.ok).toBe(false);
    if (!fifthJoin.ok) expect(fifthJoin.code).toBe('MATCH_FULL');

    // 방장이 아닌 참가자가 시작 시도 -> NOT_HOST
    const nonHostStart = await service.startMatch(p2.idToken, matchId);
    expect(nonHostStart.ok).toBe(false);
    if (!nonHostStart.ok) expect(nonHostStart.code).toBe('NOT_HOST');

    // 방장 시작 성공
    const started = await service.startMatch(host.idToken, matchId);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.value.event.sequence).toBe(1);
    expect(started.value.match.state?.turn).toEqual({ stage: 'ready', playerId: host.uid });

    // 비참가자는 샷 제출·재접속·presence 조회/갱신 모두 거부
    const outsiderShot = await service.submitMatchShot(outsider.idToken, {
      schemaVersion: 1,
      matchId,
      eventId: 'evt-outsider',
      afterSequence: 1,
      shot: {
        shotId: 'shot-outsider',
        playerId: outsider.uid,
        holeId: 'practice-hole-1',
        mode: 'stroke',
        headingRad: 0,
        power: 0.6,
      },
    });
    expect(outsiderShot.ok).toBe(false);
    if (!outsiderShot.ok) expect(outsiderShot.code).toBe('not-a-member');

    const outsiderReconnect = await service.reconnectMatch(outsider.idToken, {
      matchId,
      afterSequence: 0,
      checkpoint: null,
    });
    expect(outsiderReconnect.ok).toBe(false);
    if (!outsiderReconnect.ok) expect(outsiderReconnect.code).toBe('NOT_A_MEMBER');

    const outsiderPresence = await service.updatePresence(outsider.idToken, matchId, {
      online: true,
      lastSeen: 1700000000000,
    });
    expect(outsiderPresence.ok).toBe(false);
    if (!outsiderPresence.ok) expect(outsiderPresence.code).toBe('NOT_A_MEMBER');
  });

  it('잘못된 턴·중복 샷 멱등·ID 충돌·홀 전환·재접속 증분 재생이 프로토콜 계약과 일치한다', async () => {
    const authAdapter = createInMemoryAuthAdapter();
    const matchBackend = createInMemoryMatchBackend(authAdapter);
    const service = createOnlineMatchService({
      backend: matchBackend,
      courseCatalog: TRUSTED_CATALOG,
    });

    const authA = createOptionalAuthService({ adapter: authAdapter });
    const authB = createOptionalAuthService({ adapter: authAdapter });
    const alice = await authA.signIn({ provider: 'anonymous', displayName: '앨리스' });
    const bob = await authB.signIn({ provider: 'anonymous', displayName: '밥' });
    if (!alice.ok || !bob.ok) throw new Error('signIn failed');

    const created = await service.createPrivateMatch(alice.value.idToken, {
      course: COURSE_TWO_HOLES,
      ruleset: RULESET_KPGA,
      inviteCode: 'DUO2026',
    });
    if (!created.ok) throw new Error('create failed');
    const { matchId, inviteCode } = created.value;

    expect((await service.joinPrivateMatch(bob.value.idToken, { matchId, inviteCode })).ok).toBe(true);
    const started = await service.startMatch(alice.value.idToken, matchId);
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    // 잘못된 턴(밥이 앨리스 차례에 샷 시도) -> wrong-turn
    const wrongTurn = await service.submitMatchShot(bob.value.idToken, {
      schemaVersion: 1,
      matchId,
      eventId: 'evt-wrong-turn',
      afterSequence: 1,
      shot: {
        shotId: 'shot-wrong-turn',
        playerId: bob.value.uid,
        holeId: 'hole-1',
        mode: 'stroke',
        headingRad: 0,
        power: 0.5,
      },
    });
    expect(wrongTurn.ok).toBe(false);
    if (!wrongTurn.ok) expect(wrongTurn.code).toBe('wrong-turn');

    // 앨리스 1번 홀 샷 수락 (seq 2)
    const aliceShot1Req = {
      schemaVersion: 1 as const,
      matchId,
      eventId: 'evt-a-h1-1',
      afterSequence: 1,
      shot: {
        shotId: 'shot-a-h1-1',
        playerId: alice.value.uid,
        holeId: 'hole-1',
        mode: 'stroke' as const,
        headingRad: 0.12,
        power: 0.72,
      },
    };
    const accepted = await service.submitMatchShot(alice.value.idToken, aliceShot1Req);
    expect(accepted.ok && accepted.status === 'accepted' && accepted.event.sequence === 2).toBe(true);
    if (!accepted.ok) return;
    const checkpointSeq2 = accepted.state;

    // 동일 ID 쌍 + 동일 입력 재전송 -> duplicate
    const dup1 = await service.submitMatchShot(alice.value.idToken, aliceShot1Req);
    expect(dup1.ok && dup1.status === 'duplicate' && dup1.event.sequence === 2).toBe(true);

    // 동일 eventId에 다른 power -> id-conflict
    const conflict = await service.submitMatchShot(alice.value.idToken, {
      ...aliceShot1Req,
      shot: { ...aliceShot1Req.shot, power: 0.9 },
    });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) expect(conflict.code).toBe('id-conflict');

    // 서버가 앨리스 홀인 확정 (seq 3 shot-resolved, seq 4 turn-changed -> bob)
    const res1 = await service.recordServerShotResolution({
      matchId,
      eventId: 'evt-res-a-h1',
      followUpEventId: 'evt-turn-b-h1',
      result: makeShotResult('shot-a-h1-1', 'holed'),
    });
    expect(res1.ok).toBe(true);
    if (!res1.ok) return;
    expect(res1.value.state.lastSequence).toBe(4);
    expect(res1.value.state.turn).toEqual({ stage: 'ready', playerId: bob.value.uid });

    // 타순이 넘어간 뒤에도 원래 샷 ID 쌍으로 재시도하면 duplicate(seq 2)를 멱등 반환
    const lateDup = await service.submitMatchShot(alice.value.idToken, aliceShot1Req);
    expect(lateDup.ok && lateDup.status === 'duplicate' && lateDup.event.sequence === 2).toBe(true);

    // 밥 1번 홀 샷(seq 5) -> 홀인 확정(seq 6) + hole-changed(seq 7, hole-2, alice 차례)
    const bobH1 = await service.submitMatchShot(bob.value.idToken, {
      schemaVersion: 1,
      matchId,
      eventId: 'evt-b-h1-1',
      afterSequence: 4,
      shot: {
        shotId: 'shot-b-h1-1',
        playerId: bob.value.uid,
        holeId: 'hole-1',
        mode: 'stroke',
        headingRad: 0,
        power: 0.65,
      },
    });
    expect(bobH1.ok && bobH1.event.sequence === 5).toBe(true);

    const res2 = await service.recordServerShotResolution({
      matchId,
      eventId: 'evt-res-b-h1',
      followUpEventId: 'evt-hole-2',
      result: makeShotResult('shot-b-h1-1', 'holed'),
    });
    expect(res2.ok).toBe(true);
    if (!res2.ok) return;
    expect(res2.value.state.holeIndex).toBe(1);
    expect(res2.value.state.turn).toEqual({ stage: 'ready', playerId: alice.value.uid });

    // 2번 홀 앨리스·밥 각각 홀인 -> match-completed(seq 13)
    expect(
      (
        await service.submitMatchShot(alice.value.idToken, {
          schemaVersion: 1,
          matchId,
          eventId: 'evt-a-h2-1',
          afterSequence: 7,
          shot: {
            shotId: 'shot-a-h2-1',
            playerId: alice.value.uid,
            holeId: 'hole-2',
            mode: 'stroke',
            headingRad: 0,
            power: 0.7,
          },
        })
      ).ok,
    ).toBe(true);
    expect(
      (
        await service.recordServerShotResolution({
          matchId,
          eventId: 'evt-res-a-h2',
          followUpEventId: 'evt-turn-b-h2',
          result: makeShotResult('shot-a-h2-1', 'holed'),
        })
      ).ok,
    ).toBe(true);
    expect(
      (
        await service.submitMatchShot(bob.value.idToken, {
          schemaVersion: 1,
          matchId,
          eventId: 'evt-b-h2-1',
          afterSequence: 10,
          shot: {
            shotId: 'shot-b-h2-1',
            playerId: bob.value.uid,
            holeId: 'hole-2',
            mode: 'stroke',
            headingRad: 0,
            power: 0.7,
          },
        })
      ).ok,
    ).toBe(true);
    const completed = await service.recordServerShotResolution({
      matchId,
      eventId: 'evt-res-b-h2',
      followUpEventId: 'evt-match-complete',
      result: makeShotResult('shot-b-h2-1', 'holed'),
    });
    expect(completed.ok && completed.value.status === 'completed' && completed.value.state.turn === null).toBe(true);

    // 재접속: 순번 0 전체 재생과 체크포인트(seq 2) 증분 재생이 동일한 완료 상태를 복원해야 한다
    const fullReplay = await service.reconnectMatch(bob.value.idToken, {
      matchId,
      afterSequence: 0,
      checkpoint: null,
    });
    const incrementalReplay = await service.reconnectMatch(alice.value.idToken, {
      matchId,
      afterSequence: 2,
      checkpoint: checkpointSeq2,
    });
    expect(fullReplay.ok).toBe(true);
    expect(incrementalReplay.ok).toBe(true);
    if (fullReplay.ok && incrementalReplay.ok) {
      expect(fullReplay.value.events).toHaveLength(13);
      expect(incrementalReplay.value.events).toHaveLength(11);
      expect(incrementalReplay.value.state).toEqual(fullReplay.value.state);
      expect(fullReplay.value.state?.lastSequence).toBe(13);
      expect(fullReplay.value.state?.turn).toBeNull();
    }
    // 재접속: 체크포인트·afterSequence·서버 순번 불일치 거부 (빈 응답으로 가려지지 않아야 함)
    const noCheckpointNonZero = await service.reconnectMatch(alice.value.idToken, {
      matchId,
      afterSequence: 1,
      checkpoint: null,
    });
    expect(noCheckpointNonZero.ok).toBe(false);
    if (!noCheckpointNonZero.ok) expect(noCheckpointNonZero.code).toBe('invalid-sequence');

    const mismatchedCheckpoint = await service.reconnectMatch(alice.value.idToken, {
      matchId,
      afterSequence: 3,
      checkpoint: checkpointSeq2,
    });
    expect(mismatchedCheckpoint.ok).toBe(false);
    if (!mismatchedCheckpoint.ok) expect(mismatchedCheckpoint.code).toBe('invalid-sequence');

    const beyondServerSeq = await service.reconnectMatch(alice.value.idToken, {
      matchId,
      afterSequence: 99,
      checkpoint: { ...checkpointSeq2, lastSequence: 99 },
    });
    expect(beyondServerSeq.ok).toBe(false);
    if (!beyondServerSeq.ok) expect(beyondServerSeq.code).toBe('invalid-sequence');
  });

  it('서버 결과 반영에서 예약된 이벤트 ID 충돌을 차단하고 기존 수락 원장을 보존한다', async () => {
    const authAdapter = createInMemoryAuthAdapter();
    const matchBackend = createInMemoryMatchBackend(authAdapter);
    const service = createOnlineMatchService({
      backend: matchBackend,
      courseCatalog: TRUSTED_CATALOG,
    });

    const authA = createOptionalAuthService({ adapter: authAdapter });
    const authB = createOptionalAuthService({ adapter: authAdapter });
    const alice = await authA.signIn({ provider: 'anonymous', displayName: '앨리스' });
    const bob = await authB.signIn({ provider: 'anonymous', displayName: '밥' });
    if (!alice.ok || !bob.ok) throw new Error('signIn failed');

    const created = await service.createPrivateMatch(alice.value.idToken, {
      course: COURSE_PRACTICE,
      ruleset: RULESET_KPGA,
      inviteCode: 'CONF30',
    });
    if (!created.ok) throw new Error('create failed');
    const { matchId, inviteCode } = created.value;

    await service.joinPrivateMatch(bob.value.idToken, { matchId, inviteCode });
    await service.startMatch(alice.value.idToken, matchId);

    const shotReq = {
      schemaVersion: 1 as const,
      matchId,
      eventId: 'evt-shot-accepted-1',
      afterSequence: 1,
      shot: {
        shotId: 'shot-1',
        playerId: alice.value.uid,
        holeId: 'practice-hole-1',
        mode: 'stroke' as const,
        headingRad: 0.1,
        power: 0.7,
      },
    };
    const accepted = await service.submitMatchShot(alice.value.idToken, shotReq);
    expect(accepted.ok && accepted.event.sequence === 2).toBe(true);

    // 이전 샷 수락 이벤트 ID를 followUpEventId로 재사용 -> id-conflict, 기존 원장 유지
    const followUpConflict = await service.recordServerShotResolution({
      matchId,
      eventId: 'evt-res-fresh',
      followUpEventId: 'evt-shot-accepted-1',
      result: makeShotResult('shot-1', 'holed'),
    });
    expect(followUpConflict.ok).toBe(false);
    if (!followUpConflict.ok) expect(followUpConflict.code).toBe('id-conflict');

    // 이전 샷 수락 이벤트 ID를 eventId로 재사용 -> id-conflict
    const resolvedIdConflict = await service.recordServerShotResolution({
      matchId,
      eventId: 'evt-shot-accepted-1',
      followUpEventId: 'evt-turn-fresh',
      result: makeShotResult('shot-1', 'holed'),
    });
    expect(resolvedIdConflict.ok).toBe(false);
    if (!resolvedIdConflict.ok) expect(resolvedIdConflict.code).toBe('id-conflict');

    // 기존 샷 재전송은 여전히 원래 수락 이벤트(duplicate, seq 2)를 반환해야 한다
    const stillDup = await service.submitMatchShot(alice.value.idToken, shotReq);
    expect(stillDup.ok && stillDup.status === 'duplicate' && stillDup.event.sequence === 2).toBe(true);

    // 정상 새 ID 쌍으로 결과 반영 -> 동일 쌍 재시도는 멱등, 다른 결과/후속 ID 조합은 id-conflict
    const validRes = await service.recordServerShotResolution({
      matchId,
      eventId: 'evt-res-1',
      followUpEventId: 'evt-turn-1',
      result: makeShotResult('shot-1', 'holed'),
    });
    expect(validRes.ok).toBe(true);

    const exactRetry = await service.recordServerShotResolution({
      matchId,
      eventId: 'evt-res-1',
      followUpEventId: 'evt-turn-1',
      result: makeShotResult('shot-1', 'holed'),
    });
    expect(exactRetry.ok).toBe(true);

    const diffFollowUp = await service.recordServerShotResolution({
      matchId,
      eventId: 'evt-res-1',
      followUpEventId: 'evt-turn-other',
      result: makeShotResult('shot-1', 'holed'),
    });
    expect(diffFollowUp.ok).toBe(false);
    if (!diffFollowUp.ok) expect(diffFollowUp.code).toBe('id-conflict');

    const diffResult = await service.recordServerShotResolution({
      matchId,
      eventId: 'evt-res-1',
      followUpEventId: 'evt-turn-1',
      result: makeShotResult('shot-1', 'at-rest'),
    });
    expect(diffResult.ok).toBe(false);
    if (!diffResult.ok) expect(diffResult.code).toBe('id-conflict');
  });

  it('Firebase Emulator 매치 백엔드는 프로덕션 설정 생성을 원천 차단한다', () => {
    expect(() =>
      createFirebaseEmulatorMatchBackend({
        projectId: 'prod-park-golf-web',
        useEmulators: true,
        auth: { host: '127.0.0.1', port: 9099 },
        firestore: { host: '127.0.0.1', port: 8080 },
        database: { host: '127.0.0.1', port: 9000 },
      }),
    ).toThrow(/demo-/);
  });
});
