import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CourseDefinition, RulesetVersion } from '@park-golf/contracts';
import {
  buildLeaderboardEntryPath,
  buildLeaderboardScopePath,
  createCourseHoleCatalog,
  createFirebaseEmulatorAuthAdapter,
  createFirebaseEmulatorLeaderboardBackend,
  createFirebaseEmulatorMatchBackend,
  createLeaderboardService,
  createLocalEmulatorConfig,
  createOnlineMatchService,
  createOptionalAuthService,
} from '../src';

const RUN_LIVE_EMULATOR = process.env.RUN_FIREBASE_EMULATOR_TESTS === '1';

describe.runIf(RUN_LIVE_EMULATOR)('로컬 Firebase Emulator Auth + Firestore Rules 실연동 검증 (#29)', () => {
  it('실제 Auth Emulator 토큰 발급과 Firestore Rules 권한·검증 점수·순위 정렬을 통과한다', async () => {
    const songdoCourse = JSON.parse(
      readFileSync(
        resolve(import.meta.dirname, '../../../content/courses/songdo-inspired-3hole.json'),
        'utf8',
      ),
    ) as CourseDefinition;
    const practiceCourse = JSON.parse(
      readFileSync(
        resolve(import.meta.dirname, '../../../content/courses/practice-1hole.json'),
        'utf8',
      ),
    ) as CourseDefinition;

    const config = createLocalEmulatorConfig({ projectId: 'demo-park-golf-web' });
    const courseCatalog = createCourseHoleCatalog([songdoCourse, practiceCourse]);
    const suffix = Date.now();
    const ruleset: RulesetVersion = { id: 'kpga-standard', version: `2026.1-it-${suffix}` };

    const authAdapter = createFirebaseEmulatorAuthAdapter(config);
    const backend = createFirebaseEmulatorLeaderboardBackend(config);
    const leaderboard = createLeaderboardService({ backend, courseCatalog });

    const authA = createOptionalAuthService({ adapter: authAdapter });
    const authB = createOptionalAuthService({ adapter: authAdapter });
    const authC = createOptionalAuthService({ adapter: authAdapter });

    // 1. 게스트 기본 상태 및 비로그인 순위표 조회 차단 (실제 Firestore Rules 403)
    expect(authA.getSession().mode).toBe('guest');
    expect(authA.getSession().canPlaySinglePlayer).toBe(true);
    const guestRead = await leaderboard.listLeaderboard(null, {
      course: songdoCourse.ref,
      ruleset,
    });
    expect(guestRead.ok).toBe(false);
    if (!guestRead.ok) expect(guestRead.code).toBe('AUTH_REQUIRED');

    // 2. Firebase Auth Emulator 실제 계정 생성·로그인 및 프로필 저장/조회
    const signInA = await authA.signIn({
      provider: 'email',
      email: `player.a.${suffix}@demo.local`,
      password: 'password123',
      createAccount: true,
      displayName: '박철수',
      accessibilityPreset: 'large-text',
    });
    expect(signInA.ok).toBe(true);
    if (!signInA.ok) return;

    const signInB = await authB.signIn({
      provider: 'anonymous',
      displayName: '이영희',
    });
    expect(signInB.ok).toBe(true);
    if (!signInB.ok) return;

    const signInC = await authC.signIn({
      provider: 'anonymous',
      displayName: '최민수',
    });
    expect(signInC.ok).toBe(true);
    if (!signInC.ok) return;

    // 3. 실제 Firestore Rules: 본인 프로필 수정 허용, 타인 프로필 조회/수정 403 차단
    const ownUpdate = await authA.updateProfile(signInA.value.uid, { displayName: '박철수(시니어)' });
    expect(ownUpdate.ok).toBe(true);
    if (ownUpdate.ok) expect(ownUpdate.value.displayName).toBe('박철수(시니어)');

    const crossRead = await authA.getProfile(signInB.value.uid);
    expect(crossRead.ok).toBe(false);
    if (!crossRead.ok) expect(crossRead.code).toBe('FORBIDDEN_PROFILE_ACCESS');

    const crossWrite = await authA.updateProfile(signInB.value.uid, { displayName: '탈취시도' });
    expect(crossWrite.ok).toBe(false);
    if (!crossWrite.ok) expect(crossWrite.code).toBe('FORBIDDEN_PROFILE_ACCESS');

    // 4. 실제 Firestore Rules: 인증된 클라이언트의 순위표 직접 쓰기 403 차단
    const forgedWrite = await backend.attemptClientDirectWrite(
      signInA.value.idToken,
      buildLeaderboardEntryPath(songdoCourse.ref, ruleset, signInA.value.uid),
      {
        uid: signInA.value.uid,
        displayName: '박철수(시니어)',
        bestStrokes: 3,
        strokeTotal: 3,
        penaltyTotal: 0,
        roundId: 'forged-client-round',
        achievedAt: '2026-12-13T01:00:00.000Z',
        scopePath: buildLeaderboardScopePath(songdoCourse.ref, ruleset),
        entryPath: buildLeaderboardEntryPath(songdoCourse.ref, ruleset, signInA.value.uid),
      },
    );
    expect(forgedWrite.ok).toBe(false);
    expect(forgedWrite.code).toBe('FORBIDDEN_CLIENT_WRITE');

    // 5. 신뢰 서버 라운드 시드 및 검증 경계 테스트 (미검증·타인 라운드 거부)
    const makeHoles = (strokes: readonly number[], penalties: readonly number[] = [0, 0, 0]) =>
      songdoCourse.holes.map((hole, idx) => ({
        holeId: hole.id,
        strokes: strokes[idx] ?? 3,
        penalties:
          (penalties[idx] ?? 0) > 0
            ? [{ ruleId: 'ob-2-stroke', strokes: penalties[idx]! }]
            : [],
        complete: true,
      }));

    await backend.seedTrustedRound({
      roundId: `emu-unverified-${suffix}`,
      uid: signInA.value.uid,
      displayName: '박철수(시니어)',
      course: songdoCourse.ref,
      ruleset,
      scorecard: { playerId: signInA.value.uid, holes: makeHoles([3, 3, 3]) },
      submittedAt: '2026-12-13T01:00:00.000Z',
      verification: { status: 'unverified', verifiedBy: '', verifiedAt: '' },
    });
    const unverifiedRes = await leaderboard.submitVerifiedRound(
      signInA.value.idToken,
      `emu-unverified-${suffix}`,
    );
    expect(unverifiedRes.ok).toBe(false);
    if (!unverifiedRes.ok) expect(unverifiedRes.code).toBe('UNVERIFIED_SCORE');

    const roundBId = `emu-round-b-${suffix}`;
    await backend.seedTrustedRound({
      roundId: roundBId,
      uid: signInB.value.uid,
      displayName: '이영희',
      course: songdoCourse.ref,
      ruleset,
      scorecard: { playerId: signInB.value.uid, holes: makeHoles([3, 2, 3]) },
      submittedAt: '2026-12-13T01:00:00.000Z',
      verification: {
        status: 'verified',
        verifiedBy: 'emulator-verifier',
        verifiedAt: '2026-12-13T01:00:01.000Z',
      },
    });
    const spoofedRes = await leaderboard.submitVerifiedRound(signInA.value.idToken, roundBId);
    expect(spoofedRes.ok).toBe(false);
    if (!spoofedRes.ok) expect(spoofedRes.code).toBe('FORBIDDEN_UID_MISMATCH');

    // 6. 정상 검증 라운드 반영 + 중복 멱등 + 동점 경쟁 순위(1, 1, 3)
    const bRecorded = await leaderboard.submitVerifiedRound(signInB.value.idToken, roundBId);
    expect(bRecorded.ok && bRecorded.status === 'recorded').toBe(true);

    const bDup = await leaderboard.submitVerifiedRound(signInB.value.idToken, roundBId);
    expect(bDup.ok && bDup.status === 'duplicate').toBe(true);

    const roundAId = `emu-round-a-${suffix}`;
    await backend.seedTrustedRound({
      roundId: roundAId,
      uid: signInA.value.uid,
      displayName: '박철수(시니어)',
      course: songdoCourse.ref,
      ruleset,
      scorecard: { playerId: signInA.value.uid, holes: makeHoles([2, 3, 3]) },
      submittedAt: '2026-12-13T02:00:00.000Z',
      verification: {
        status: 'verified',
        verifiedBy: 'emulator-verifier',
        verifiedAt: '2026-12-13T02:00:01.000Z',
      },
    });
    const aRecorded = await leaderboard.submitVerifiedRound(signInA.value.idToken, roundAId);
    expect(aRecorded.ok && aRecorded.status === 'recorded').toBe(true);

    const roundCId = `emu-round-c-${suffix}`;
    await backend.seedTrustedRound({
      roundId: roundCId,
      uid: signInC.value.uid,
      displayName: '최민수',
      course: songdoCourse.ref,
      ruleset,
      scorecard: { playerId: signInC.value.uid, holes: makeHoles([3, 2, 3], [0, 2, 0]) },
      submittedAt: '2026-12-13T00:30:00.000Z',
      verification: {
        status: 'verified',
        verifiedBy: 'emulator-verifier',
        verifiedAt: '2026-12-13T00:30:01.000Z',
      },
    });
    const cRecorded = await leaderboard.submitVerifiedRound(signInC.value.idToken, roundCId);
    expect(cRecorded.ok && cRecorded.status === 'recorded').toBe(true);

    // 7. 인증 클라이언트 토큰으로 실제 Firestore Emulator 순위표 조회 및 순위 검증
    const board = await leaderboard.listLeaderboard(signInA.value.idToken, {
      course: songdoCourse.ref,
      ruleset,
    });
    expect(board.ok).toBe(true);
    if (!board.ok) return;
    expect(
      board.entries.map((entry) => ({
        rank: entry.rank,
        uid: entry.uid,
        bestStrokes: entry.bestStrokes,
      })),
    ).toEqual([
      { rank: 1, uid: signInB.value.uid, bestStrokes: 8 },
      { rank: 1, uid: signInA.value.uid, bestStrokes: 8 },
      { rank: 3, uid: signInC.value.uid, bestStrokes: 10 },
    ]);

    // 8. 이메일 재로그인 시 저장된 표시 이름·언어(en)·고대비(high-contrast) 보존 검증
    const prefUpdate = await authA.updateProfile(signInA.value.uid, {
      displayName: '박철수-EN',
      preferredLanguage: 'en',
      accessibilityPreset: 'high-contrast',
    });
    expect(prefUpdate.ok).toBe(true);

    authA.signOut();
    const reloginA = await authA.signIn({
      provider: 'email',
      email: `player.a.${suffix}@demo.local`,
      password: 'password123',
      displayName: '덮어쓰면안됨',
    });
    expect(reloginA.ok).toBe(true);
    if (!reloginA.ok) return;
    expect(reloginA.value.profile.displayName).toBe('박철수-EN');
    expect(reloginA.value.profile.preferredLanguage).toBe('en');
    expect(reloginA.value.profile.accessibilityPreset).toBe('high-contrast');

    // 9. 일시적 커밋 장애 후 동일 라운드 재시도 시 duplicate가 아닌 5타로 정상 반영 검증
    let failNextCommit = false;
    const faultInjectingBackend = createFirebaseEmulatorLeaderboardBackend(
      config,
      async (input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (failNextCommit && url.endsWith(':commit')) {
          failNextCommit = false;
          return new Response('Injected transient commit error', { status: 503 });
        }
        return fetch(input, init);
      },
    );
    const faultLeaderboard = createLeaderboardService({
      backend: faultInjectingBackend,
      courseCatalog,
    });

    const roundRetryId = `emu-retry-5-${suffix}`;
    await faultInjectingBackend.seedTrustedRound({
      roundId: roundRetryId,
      uid: reloginA.value.uid,
      displayName: '박철수-EN',
      course: songdoCourse.ref,
      ruleset,
      scorecard: { playerId: reloginA.value.uid, holes: makeHoles([1, 2, 2]) },
      submittedAt: '2026-12-13T03:00:00.000Z',
      verification: {
        status: 'verified',
        verifiedBy: 'emulator-verifier',
        verifiedAt: '2026-12-13T03:00:01.000Z',
      },
    });

    failNextCommit = true;
    const failedCommit = await faultLeaderboard.submitVerifiedRound(
      reloginA.value.idToken,
      roundRetryId,
    );
    expect(failedCommit.ok).toBe(false);
    if (!failedCommit.ok) expect(failedCommit.code).toBe('BACKEND_UNAVAILABLE');

    const boardAfterFail = await faultLeaderboard.listLeaderboard(reloginA.value.idToken, {
      course: songdoCourse.ref,
      ruleset,
    });
    expect(boardAfterFail.ok).toBe(true);
    if (boardAfterFail.ok) {
      expect(boardAfterFail.entries.find((e) => e.uid === reloginA.value.uid)?.bestStrokes).toBe(8);
    }

    const retriedCommit = await faultLeaderboard.submitVerifiedRound(
      reloginA.value.idToken,
      roundRetryId,
    );
    expect(retriedCommit.ok && retriedCommit.status === 'recorded').toBe(true);
    if (retriedCommit.ok) expect(retriedCommit.entry.bestStrokes).toBe(5);

    // 10. 같은 계정의 동시 제출(7타 vs 4타)에서 트랜잭션 경합 후 최저 타수(4타) 보존 검증
    const roundConc7 = `emu-conc-7-${suffix}`;
    const roundConc4 = `emu-conc-4-${suffix}`;
    await Promise.all([
      backend.seedTrustedRound({
        roundId: roundConc7,
        uid: signInB.value.uid,
        displayName: '이영희',
        course: songdoCourse.ref,
        ruleset,
        scorecard: { playerId: signInB.value.uid, holes: makeHoles([2, 2, 3]) },
        submittedAt: '2026-12-13T03:10:00.000Z',
        verification: {
          status: 'verified',
          verifiedBy: 'emulator-verifier',
          verifiedAt: '2026-12-13T03:10:01.000Z',
        },
      }),
      backend.seedTrustedRound({
        roundId: roundConc4,
        uid: signInB.value.uid,
        displayName: '이영희',
        course: songdoCourse.ref,
        ruleset,
        scorecard: { playerId: signInB.value.uid, holes: makeHoles([1, 1, 2]) },
        submittedAt: '2026-12-13T03:10:02.000Z',
        verification: {
          status: 'verified',
          verifiedBy: 'emulator-verifier',
          verifiedAt: '2026-12-13T03:10:03.000Z',
        },
      }),
    ]);

    const [concRes7, concRes4] = await Promise.all([
      leaderboard.submitVerifiedRound(signInB.value.idToken, roundConc7),
      leaderboard.submitVerifiedRound(signInB.value.idToken, roundConc4),
    ]);
    expect(concRes7.ok).toBe(true);
    expect(concRes4.ok).toBe(true);

    const finalBoard = await leaderboard.listLeaderboard(signInB.value.idToken, {
      course: songdoCourse.ref,
      ruleset,
    });
    expect(finalBoard.ok).toBe(true);
    if (finalBoard.ok) {
      expect(finalBoard.entries.find((e) => e.uid === signInB.value.uid)?.bestStrokes).toBe(4);
    }

    // 11. 커밋 요청 전 연결 예외(throw) 주입 시 롤백으로 잠금 해제 후 동일 라운드 재시도 즉시 성공 검증
    let throwBeforeNextCommit = false;
    let loseResponseAfterNextCommit = false;
    const exceptionFaultBackend = createFirebaseEmulatorLeaderboardBackend(
      config,
      async (input, init) => {
        const url = typeof input === 'string' ? input : input.toString();
        if (throwBeforeNextCommit && url.endsWith(':commit')) {
          throwBeforeNextCommit = false;
          throw new Error('ECONNRESET before commit');
        }
        if (loseResponseAfterNextCommit && url.endsWith(':commit')) {
          loseResponseAfterNextCommit = false;
          // 서버 커밋은 실제 성공시키고 응답만 유실된 상황을 재현
          const realRes = await fetch(input, init);
          expect(realRes.ok).toBe(true);
          throw new Error('Socket closed after commit');
        }
        return fetch(input, init);
      },
    );
    const exceptionLeaderboard = createLeaderboardService({
      backend: exceptionFaultBackend,
      courseCatalog,
    });

    const roundConnErrId = `emu-conn-err-4-${suffix}`;
    await exceptionFaultBackend.seedTrustedRound({
      roundId: roundConnErrId,
      uid: reloginA.value.uid,
      displayName: '박철수-EN',
      course: songdoCourse.ref,
      ruleset,
      scorecard: { playerId: reloginA.value.uid, holes: makeHoles([1, 1, 2]) },
      submittedAt: '2026-12-13T03:20:00.000Z',
      verification: {
        status: 'verified',
        verifiedBy: 'emulator-verifier',
        verifiedAt: '2026-12-13T03:20:01.000Z',
      },
    });

    throwBeforeNextCommit = true;
    const connErrRes = await exceptionLeaderboard.submitVerifiedRound(
      reloginA.value.idToken,
      roundConnErrId,
    );
    expect(connErrRes.ok).toBe(false);
    if (!connErrRes.ok) expect(connErrRes.code).toBe('BACKEND_UNAVAILABLE');

    // 잠금이 즉시 해제되었으므로 타임아웃 없이 동일 라운드 재시도가 recorded(4타)로 성공해야 한다
    const afterConnErrRetry = await exceptionLeaderboard.submitVerifiedRound(
      reloginA.value.idToken,
      roundConnErrId,
    );
    expect(afterConnErrRetry.ok && afterConnErrRetry.status === 'recorded').toBe(true);
    if (afterConnErrRetry.ok) expect(afterConnErrRetry.entry.bestStrokes).toBe(4);

    // 12. 서버 커밋 성공 후 응답만 유실된 경우 동일 라운드 재제출이 duplicate로 멱등 반환되는지 검증
    const roundLostRespId = `emu-lost-resp-3-${suffix}`;
    await exceptionFaultBackend.seedTrustedRound({
      roundId: roundLostRespId,
      uid: reloginA.value.uid,
      displayName: '박철수-EN',
      course: songdoCourse.ref,
      ruleset,
      scorecard: { playerId: reloginA.value.uid, holes: makeHoles([1, 1, 1]) },
      submittedAt: '2026-12-13T03:30:00.000Z',
      verification: {
        status: 'verified',
        verifiedBy: 'emulator-verifier',
        verifiedAt: '2026-12-13T03:30:01.000Z',
      },
    });

    loseResponseAfterNextCommit = true;
    const lostRespRes = await exceptionLeaderboard.submitVerifiedRound(
      reloginA.value.idToken,
      roundLostRespId,
    );
    expect(lostRespRes.ok).toBe(false);
    if (!lostRespRes.ok) expect(lostRespRes.code).toBe('BACKEND_UNAVAILABLE');

    const idempotentRetry = await exceptionLeaderboard.submitVerifiedRound(
      reloginA.value.idToken,
      roundLostRespId,
    );
    expect(idempotentRetry.ok && idempotentRetry.status === 'duplicate').toBe(true);
    if (idempotentRetry.ok) expect(idempotentRetry.entry.bestStrokes).toBe(3);
  }, 20_000);
});

describe.runIf(RUN_LIVE_EMULATOR && process.env.RUN_FIREBASE_SEED_TESTS === '1')(
  '로컬 에뮬레이터 시드(load-seed.mjs)와 인증·순위표 정합성 검증',
  () => {
    it('시드된 데모 계정으로 로그인해 프로필과 코스별 순위표를 조회하고 중복 라운드 재제출을 멱등 처리한다', async () => {
      const songdoCourse = JSON.parse(
        readFileSync(
          resolve(import.meta.dirname, '../../../content/courses/songdo-inspired-3hole.json'),
          'utf8',
        ),
      ) as CourseDefinition;
      const practiceCourse = JSON.parse(
        readFileSync(
          resolve(import.meta.dirname, '../../../content/courses/practice-1hole.json'),
          'utf8',
        ),
      ) as CourseDefinition;

      const config = createLocalEmulatorConfig({ projectId: 'demo-park-golf-web' });
      const courseCatalog = createCourseHoleCatalog([songdoCourse, practiceCourse]);
      const ruleset: RulesetVersion = { id: 'kpga-standard', version: '2026.1' };

      const auth = createOptionalAuthService({
        adapter: createFirebaseEmulatorAuthAdapter(config),
      });
      const backend = createFirebaseEmulatorLeaderboardBackend(config);
      const leaderboard = createLeaderboardService({
        backend,
        courseCatalog,
      });

      // 시드된 데모 계정 1로 로그인 -> 기존 프로필(연습선수1, large-text) 보존
      const login1 = await auth.signIn({
        provider: 'email',
        email: 'demo1@parkgolf.local',
        password: 'demo-password-1',
        displayName: '덮어쓰면안됨',
      });
      expect(login1.ok).toBe(true);
      if (!login1.ok) return;
      expect(login1.value.profile.displayName).toBe('연습선수1');
      expect(login1.value.profile.accessibilityPreset).toBe('large-text');

      // 시드된 송도 3홀 순위표 조회: 1위 연습선수1(7타), 2위 연습선수2(10타, 벌타 2타 포함)
      const songdoBoard = await leaderboard.listLeaderboard(login1.value.idToken, {
        course: songdoCourse.ref,
        ruleset,
      });
      expect(songdoBoard.ok).toBe(true);
      if (songdoBoard.ok) {
        expect(
          songdoBoard.entries.map((entry) => ({
            rank: entry.rank,
            displayName: entry.displayName,
            bestStrokes: entry.bestStrokes,
            penaltyTotal: entry.penaltyTotal,
          })),
        ).toEqual([
          { rank: 1, displayName: '연습선수1', bestStrokes: 7, penaltyTotal: 0 },
          { rank: 2, displayName: '연습선수2', bestStrokes: 10, penaltyTotal: 2 },
        ]);
      }

      // 시드된 연습 1홀 순위표 조회: 1위 연습선수1(2타)
      const practiceBoard = await leaderboard.listLeaderboard(login1.value.idToken, {
        course: practiceCourse.ref,
        ruleset,
      });
      expect(practiceBoard.ok).toBe(true);
      if (practiceBoard.ok) {
        expect(practiceBoard.entries).toHaveLength(1);
        expect(practiceBoard.entries[0]?.bestStrokes).toBe(2);
      }

      // 시드된 라운드(seed-songdo-p1)를 다시 제출하면 processedRounds 원장에 의해 duplicate 멱등 반환
      const dupRes = await leaderboard.submitVerifiedRound(login1.value.idToken, 'seed-songdo-p1');
      expect(dupRes.ok && dupRes.status === 'duplicate').toBe(true);
      if (dupRes.ok) expect(dupRes.entry.bestStrokes).toBe(7);

      // 사용자 프로필(고대비) 변경 및 1타 최고 기록 반영 후 load-seed.mjs 재적재 시 기존 데이터 보존 검증
      const prefRes = await auth.updateProfile(login1.value.uid, {
        displayName: '연습선수1-고대비',
        accessibilityPreset: 'high-contrast',
      });
      expect(prefRes.ok).toBe(true);

      const holeInOneId = `practice-hole-in-one-${Date.now()}`;
      await backend.seedTrustedRound({
        roundId: holeInOneId,
        uid: login1.value.uid,
        displayName: '연습선수1-고대비',
        course: practiceCourse.ref,
        ruleset,
        scorecard: {
          playerId: login1.value.uid,
          holes: [{ holeId: 'practice-hole-1', strokes: 1, penalties: [], complete: true }],
        },
        submittedAt: '2026-12-13T01:00:00.000Z',
        verification: {
          status: 'verified',
          verifiedBy: 'emulator-verifier',
          verifiedAt: '2026-12-13T01:00:01.000Z',
        },
      });
      const oneStrokeRes = await leaderboard.submitVerifiedRound(login1.value.idToken, holeInOneId);
      expect(oneStrokeRes.ok && oneStrokeRes.status === 'recorded').toBe(true);
      if (oneStrokeRes.ok) expect(oneStrokeRes.entry.bestStrokes).toBe(1);

      // 시드 재적재 실행
      execFileSync(
        process.execPath,
        [resolve(import.meta.dirname, '../../../firebase/seed/load-seed.mjs')],
        { stdio: 'pipe' },
      );

      // 재적재 후에도 고대비 프로필과 1타 최고 기록이 덮어쓰이지 않고 보존되어야 한다
      auth.signOut();
      const reloginAfterReseed = await auth.signIn({
        provider: 'email',
        email: 'demo1@parkgolf.local',
        password: 'demo-password-1',
        displayName: '무시될이름',
      });
      expect(reloginAfterReseed.ok).toBe(true);
      if (reloginAfterReseed.ok) {
        expect(reloginAfterReseed.value.profile.displayName).toBe('연습선수1-고대비');
        expect(reloginAfterReseed.value.profile.accessibilityPreset).toBe('high-contrast');

        const practiceAfterReseed = await leaderboard.listLeaderboard(
          reloginAfterReseed.value.idToken,
          { course: practiceCourse.ref, ruleset },
        );
        expect(practiceAfterReseed.ok).toBe(true);
        if (practiceAfterReseed.ok) {
          expect(
            practiceAfterReseed.entries.find((e) => e.uid === reloginAfterReseed.value.uid)
              ?.bestStrokes,
          ).toBe(1);
        }
      }
    }, 15_000);
  },
);

describe.runIf(RUN_LIVE_EMULATOR)(
  '로컬 Firebase Emulator Auth + Firestore + RTDB 온라인 매치 실연동 검증 (#30)',
  () => {
    it('비공개 매치·초대·권한·턴·중복 샷·재접속 및 RTDB presence 규칙을 에뮬레이터에서 통과한다', async () => {
      const practiceCourse = JSON.parse(
        readFileSync(
          resolve(import.meta.dirname, '../../../content/courses/practice-1hole.json'),
          'utf8',
        ),
      ) as CourseDefinition;

      const config = createLocalEmulatorConfig({ projectId: 'demo-park-golf-web' });
      const courseCatalog = createCourseHoleCatalog([practiceCourse]);
      const ruleset: RulesetVersion = { id: 'kpga-standard', version: '2026.1' };

      const authAdapter = createFirebaseEmulatorAuthAdapter(config);
      const matchBackend = createFirebaseEmulatorMatchBackend(config);
      const matchService = createOnlineMatchService({
        backend: matchBackend,
        courseCatalog,
      });

      const authHost = createOptionalAuthService({ adapter: authAdapter });
      const authGuest = createOptionalAuthService({ adapter: authAdapter });
      const authOutsider = createOptionalAuthService({ adapter: authAdapter });

      const host = await authHost.signIn({ provider: 'anonymous', displayName: '매치방장' });
      const playerB = await authGuest.signIn({ provider: 'anonymous', displayName: '매치참가자' });
      const outsider = await authOutsider.signIn({ provider: 'anonymous', displayName: '외부인' });
      if (!host.ok || !playerB.ok || !outsider.ok) throw new Error('signIn failed');

      // 1. 비공개 매치 생성 및 초대 참가
      const created = await matchService.createPrivateMatch(host.value.idToken, {
        course: practiceCourse.ref,
        ruleset,
        inviteCode: 'EMU30A',
      });
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const { matchId, inviteCode } = created.value;

      const badInvite = await matchService.joinPrivateMatch(outsider.value.idToken, {
        matchId,
        inviteCode: 'WRONG9',
      });
      expect(badInvite.ok).toBe(false);
      if (!badInvite.ok) expect(badInvite.code).toBe('INVALID_INVITE_CODE');

      const joined = await matchService.joinPrivateMatch(playerB.value.idToken, {
        matchId,
        inviteCode,
      });
      expect(joined.ok).toBe(true);

      const started = await matchService.startMatch(host.value.idToken, matchId);
      expect(started.ok).toBe(true);
      if (!started.ok) return;

      // 2. 실제 Firestore/RTDB Rules 권한 검증: 비참가자 조회·presence 차단 및 클라이언트 직접 쓰기 403 차단
      const outsiderReconnect = await matchService.reconnectMatch(outsider.value.idToken, {
        matchId,
        afterSequence: 0,
        checkpoint: null,
      });
      expect(outsiderReconnect.ok).toBe(false);
      if (!outsiderReconnect.ok) expect(outsiderReconnect.code).toBe('NOT_A_MEMBER');

      const outsiderPresenceWrite = await matchService.updatePresence(outsider.value.idToken, matchId, {
        online: true,
        lastSeen: Date.now(),
      });
      expect(outsiderPresenceWrite.ok).toBe(false);
      if (!outsiderPresenceWrite.ok) expect(outsiderPresenceWrite.code).toBe('NOT_A_MEMBER');

      const directWrite = await matchBackend.attemptClientDirectMatchWrite(
        host.value.idToken,
        matchId,
        { status: 'completed' },
      );
      expect(directWrite.ok).toBe(false);
      expect(directWrite.code).toBe('FORBIDDEN_CLIENT_WRITE');

      // 검증된 참가자는 RTDB presence 갱신·조회 허용
      const nowMs = Date.now();
      const hostPresence = await matchService.updatePresence(host.value.idToken, matchId, {
        online: true,
        lastSeen: nowMs,
      });
      expect(hostPresence.ok).toBe(true);

      const presenceRead = await matchService.readPresence(playerB.value.idToken, matchId);
      expect(presenceRead.ok).toBe(true);
      if (presenceRead.ok) {
        expect(presenceRead.value[host.value.uid]?.online).toBe(true);
      }

      // 3. 잘못된 턴 거부 + 방장 샷 수락(부동소수점 heading/power 보존) + 중복/충돌 검증
      const wrongTurn = await matchService.submitMatchShot(playerB.value.idToken, {
        schemaVersion: 1,
        matchId,
        eventId: 'emu-wrong-turn',
        afterSequence: 1,
        shot: {
          shotId: 'emu-shot-wrong',
          playerId: playerB.value.uid,
          holeId: 'practice-hole-1',
          mode: 'stroke',
          headingRad: 0,
          power: 0.5,
        },
      });
      expect(wrongTurn.ok).toBe(false);
      if (!wrongTurn.ok) expect(wrongTurn.code).toBe('wrong-turn');

      const hostShotReq = {
        schemaVersion: 1 as const,
        matchId,
        eventId: 'emu-evt-host-1',
        afterSequence: 1,
        shot: {
          shotId: 'emu-shot-host-1',
          playerId: host.value.uid,
          holeId: 'practice-hole-1',
          mode: 'stroke' as const,
          headingRad: 0.15,
          power: 0.72,
        },
      };
      const hostAccepted = await matchService.submitMatchShot(host.value.idToken, hostShotReq);
      expect(hostAccepted.ok && hostAccepted.status === 'accepted' && hostAccepted.event.sequence === 2).toBe(true);
      if (!hostAccepted.ok) return;
      const checkpointSeq2 = hostAccepted.state;

      const hostDup = await matchService.submitMatchShot(host.value.idToken, hostShotReq);
      expect(hostDup.ok && hostDup.status === 'duplicate' && hostDup.event.sequence === 2).toBe(true);

      const hostConflict = await matchService.submitMatchShot(host.value.idToken, {
        ...hostShotReq,
        shot: { ...hostShotReq.shot, power: 0.99 },
      });
      expect(hostConflict.ok).toBe(false);
      if (!hostConflict.ok) expect(hostConflict.code).toBe('id-conflict');

      // 4. 서버 결과 반영 시 이전 샷 수락 ID 재사용 충돌 차단(id-conflict) 및 기존 수락 원장 보존 검증
      const followUpConflict = await matchService.recordServerShotResolution({
        matchId,
        eventId: 'emu-res-conflict-1',
        followUpEventId: 'emu-evt-host-1',
        result: {
          shotId: 'emu-shot-host-1',
          ball: { phase: 'holed', positionM: { x: 0, y: 0.05, z: -45 }, velocityMps: { x: 0, y: 0, z: 0 } },
          elapsedTicks: 80,
          physicsEvents: [{ tick: 80, type: 'ball-holed' }],
          ruleEvents: [],
        },
      });
      expect(followUpConflict.ok).toBe(false);
      if (!followUpConflict.ok) expect(followUpConflict.code).toBe('id-conflict');

      const stillHostDupBeforeResolve = await matchService.submitMatchShot(host.value.idToken, hostShotReq);
      expect(
        stillHostDupBeforeResolve.ok &&
          stillHostDupBeforeResolve.status === 'duplicate' &&
          stillHostDupBeforeResolve.event.sequence === 2,
      ).toBe(true);

      // 정상 서버 샷 결과 반영(홀인 -> playerB 차례) 후 동일 쌍 재시도는 멱등, 다른 결과 재시도는 id-conflict
      const hostShotResult = {
        shotId: 'emu-shot-host-1',
        ball: { phase: 'holed' as const, positionM: { x: 0, y: 0.05, z: -45 }, velocityMps: { x: 0, y: 0, z: 0 } },
        elapsedTicks: 80,
        physicsEvents: [{ tick: 80, type: 'ball-holed' as const }],
        ruleEvents: [],
      };
      const resHost = await matchService.recordServerShotResolution({
        matchId,
        eventId: 'emu-res-host-1',
        followUpEventId: 'emu-turn-b',
        result: hostShotResult,
      });
      expect(resHost.ok).toBe(true);

      const resHostRetry = await matchService.recordServerShotResolution({
        matchId,
        eventId: 'emu-res-host-1',
        followUpEventId: 'emu-turn-b',
        result: hostShotResult,
      });
      expect(resHostRetry.ok).toBe(true);

      const resHostDiff = await matchService.recordServerShotResolution({
        matchId,
        eventId: 'emu-res-host-1',
        followUpEventId: 'emu-turn-b',
        result: { ...hostShotResult, elapsedTicks: 99 },
      });
      expect(resHostDiff.ok).toBe(false);
      if (!resHostDiff.ok) expect(resHostDiff.code).toBe('id-conflict');

      const lateDup = await matchService.submitMatchShot(host.value.idToken, hostShotReq);
      expect(lateDup.ok && lateDup.status === 'duplicate' && lateDup.event.sequence === 2).toBe(true);

      // 5. playerB 샷 수락(seq 5) -> 서버 홀인 확정(seq 6) + match-completed(seq 7)
      const bAccepted = await matchService.submitMatchShot(playerB.value.idToken, {
        schemaVersion: 1,
        matchId,
        eventId: 'emu-evt-b-1',
        afterSequence: 4,
        shot: {
          shotId: 'emu-shot-b-1',
          playerId: playerB.value.uid,
          holeId: 'practice-hole-1',
          mode: 'stroke',
          headingRad: 0.05,
          power: 0.68,
        },
      });
      expect(bAccepted.ok && bAccepted.event.sequence === 5).toBe(true);

      const resB = await matchService.recordServerShotResolution({
        matchId,
        eventId: 'emu-res-b-1',
        followUpEventId: 'emu-match-done',
        result: {
          shotId: 'emu-shot-b-1',
          ball: { phase: 'holed', positionM: { x: 0, y: 0.05, z: -45 }, velocityMps: { x: 0, y: 0, z: 0 } },
          elapsedTicks: 85,
          physicsEvents: [{ tick: 85, type: 'ball-holed' }],
          ruleEvents: [],
        },
      });
      expect(resB.ok && resB.value.status === 'completed').toBe(true);

      // 6. 재접속: 전체 재생(seq 0)과 체크포인트 증분 재생(seq 2)이 동일한 완료 상태(seq 7)를 복원
      const fullReplay = await matchService.reconnectMatch(playerB.value.idToken, {
        matchId,
        afterSequence: 0,
        checkpoint: null,
      });
      const incReplay = await matchService.reconnectMatch(host.value.idToken, {
        matchId,
        afterSequence: 2,
        checkpoint: checkpointSeq2,
      });
      expect(fullReplay.ok).toBe(true);
      expect(incReplay.ok).toBe(true);
      if (fullReplay.ok && incReplay.ok) {
        expect(fullReplay.value.events).toHaveLength(7);
        expect(incReplay.value.events).toHaveLength(5);
        expect(incReplay.value.state).toEqual(fullReplay.value.state);
        expect(fullReplay.value.state?.lastSequence).toBe(7);
        expect(fullReplay.value.state?.turn).toBeNull();
      }

      // 7. 재접속 순번 불일치 거부 검증 (체크포인트 없이 afterSequence>0, 체크포인트 불일치, 서버 순번 초과)
      const invalidNullCkpt = await matchService.reconnectMatch(host.value.idToken, {
        matchId,
        afterSequence: 7,
        checkpoint: null,
      });
      expect(invalidNullCkpt.ok).toBe(false);
      if (!invalidNullCkpt.ok) expect(invalidNullCkpt.code).toBe('invalid-sequence');

      const invalidCkptSeq = await matchService.reconnectMatch(host.value.idToken, {
        matchId,
        afterSequence: 3,
        checkpoint: checkpointSeq2,
      });
      expect(invalidCkptSeq.ok).toBe(false);
      if (!invalidCkptSeq.ok) expect(invalidCkptSeq.code).toBe('invalid-sequence');

      const beyondSeq = await matchService.reconnectMatch(host.value.idToken, {
        matchId,
        afterSequence: 10,
        checkpoint: { ...checkpointSeq2, lastSequence: 10 },
      });
      expect(beyondSeq.ok).toBe(false);
      if (!beyondSeq.ok) expect(beyondSeq.code).toBe('invalid-sequence');
    }, 20_000);
  },
);
