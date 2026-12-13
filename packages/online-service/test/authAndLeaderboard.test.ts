import { describe, expect, it } from 'vitest';
import type { CourseVersion, RulesetVersion, Scorecard } from '@park-golf/contracts';
import {
  buildLeaderboardEntryPath,
  buildLeaderboardScopePath,
  createCourseHoleCatalog,
  createFirebaseEmulatorAuthAdapter,
  createFirebaseEmulatorLeaderboardBackend,
  createInMemoryAuthAdapter,
  createInMemoryLeaderboardBackend,
  createLeaderboardService,
  createOptionalAuthService,
  type ServerVerifiedRoundRecord,
} from '../src';

const COURSE_SONGDO: CourseVersion = { id: 'songdo-moonlight-inspired-3hole', version: '0.1.0' };
const COURSE_PRACTICE: CourseVersion = { id: 'practice-1hole', version: '0.1.0' };
const RULESET_KPGA: RulesetVersion = { id: 'kpga-standard', version: '2026.1' };
const SONGDO_HOLES = ['songdo-hole-1', 'songdo-hole-2', 'songdo-hole-3'] as const;

const TRUSTED_CATALOG = createCourseHoleCatalog([
  {
    ref: COURSE_SONGDO,
    holes: SONGDO_HOLES.map((id) => ({ id })) as never,
  },
  {
    ref: COURSE_PRACTICE,
    holes: [{ id: 'practice-hole-1' }] as never,
  },
]);

function makeCompletedScorecard(
  playerId: string,
  strokesPerHole: readonly number[],
  penaltiesPerHole: readonly number[] = [0, 0, 0],
): Scorecard {
  return {
    playerId,
    holes: SONGDO_HOLES.map((holeId, idx) => ({
      holeId,
      strokes: strokesPerHole[idx] ?? 3,
      penalties:
        (penaltiesPerHole[idx] ?? 0) > 0
          ? [{ ruleId: 'ob-2-stroke', strokes: penaltiesPerHole[idx]! }]
          : [],
      complete: true,
    })),
  };
}

function makeTrustedRound(
  overrides: Partial<ServerVerifiedRoundRecord> & { readonly uid: string; readonly roundId: string },
): ServerVerifiedRoundRecord {
  return {
    displayName: overrides.displayName ?? `플레이어-${overrides.uid}`,
    course: COURSE_SONGDO,
    ruleset: RULESET_KPGA,
    scorecard: makeCompletedScorecard(overrides.uid, [3, 3, 3]),
    submittedAt: '2026-12-13T01:00:00.000Z',
    verification: {
      status: 'verified',
      verifiedBy: 'trusted-round-verifier',
      verifiedAt: '2026-12-13T01:00:01.000Z',
    },
    ...overrides,
  };
}

describe('선택형 인증 및 프로필 소유권 경계 (#29)', () => {
  it('게스트 싱글 플레이를 기본 유지하고, AuthAdapter 발급 토큰 기반 로그인·프로필·로그아웃을 수행한다', async () => {
    let tick = 0;
    const adapter = createInMemoryAuthAdapter();
    const auth = createOptionalAuthService({
      adapter,
      now: () => `2026-12-13T01:00:0${tick++}.000Z`,
    });

    const initial = auth.getSession();
    expect(initial.mode).toBe('guest');
    expect(initial.idToken).toBeNull();
    expect(initial.canPlaySinglePlayer).toBe(true);
    expect(initial.canSubmitLeaderboard).toBe(false);

    const signedIn = await auth.signIn({
      provider: 'email',
      email: 'senior1@example.com',
      password: 'password123',
      createAccount: true,
      displayName: '김영수',
      accessibilityPreset: 'large-text',
    });
    expect(signedIn.ok).toBe(true);
    if (!signedIn.ok) return;
    expect(signedIn.value.uid).toMatch(/^email_/);
    expect(signedIn.value.idToken.length).toBeGreaterThan(0);
    expect(signedIn.value.profile.preferredLanguage).toBe('ko');
    expect(signedIn.value.profile.accessibilityPreset).toBe('large-text');

    const updated = await auth.updateProfile(signedIn.value.uid, { displayName: '김영수 프로' });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.value.displayName).toBe('김영수 프로');
    expect(updated.value.createdAt).toBe(signedIn.value.profile.createdAt);

    const signedOut = auth.signOut();
    expect(signedOut.mode).toBe('guest');
    expect(auth.getSession().isAuthenticated).toBe(false);

    // 언어 en·고대비 프리셋으로 수정 후 로그아웃·재로그인 시 기존 설정이 보존되어야 한다
    const reloginForUpdate = await auth.signIn({
      provider: 'email',
      email: 'senior1@example.com',
      password: 'password123',
      displayName: '무시될입력',
    });
    expect(reloginForUpdate.ok).toBe(true);
    if (!reloginForUpdate.ok) return;
    expect(reloginForUpdate.value.profile.displayName).toBe('김영수 프로');

    const prefUpdated = await auth.updateProfile(reloginForUpdate.value.uid, {
      displayName: '영수 English',
      preferredLanguage: 'en',
      accessibilityPreset: 'high-contrast',
    });
    expect(prefUpdated.ok).toBe(true);

    auth.signOut();
    const relogin = await auth.signIn({
      provider: 'email',
      email: 'senior1@example.com',
      password: 'password123',
      displayName: '덮어쓰면안됨',
    });
    expect(relogin.ok).toBe(true);
    if (!relogin.ok) return;
    expect(relogin.value.profile.displayName).toBe('영수 English');
    expect(relogin.value.profile.preferredLanguage).toBe('en');
    expect(relogin.value.profile.accessibilityPreset).toBe('high-contrast');
  });

  it('게스트 접근, 타인 프로필 접근, 잘못된 자격·프로필 입력을 모두 거부한다', async () => {
    const adapter = createInMemoryAuthAdapter();
    const authA = createOptionalAuthService({ adapter });
    const authB = createOptionalAuthService({ adapter });

    const guestRead = await authA.getProfile('email_1');
    expect(guestRead.ok).toBe(false);
    if (!guestRead.ok) expect(guestRead.code).toBe('AUTH_REQUIRED');

    const longName = await authA.signIn({
      provider: 'anonymous',
      displayName: '가'.repeat(33),
    });
    expect(longName.ok).toBe(false);
    if (!longName.ok) expect(longName.code).toBe('INVALID_PROFILE');

    const badPass = await authA.signIn({
      provider: 'email',
      email: 'bad@example.com',
      password: '123',
      createAccount: true,
      displayName: '짧은비번',
    });
    expect(badPass.ok).toBe(false);
    if (!badPass.ok) expect(badPass.code).toBe('AUTH_PROVIDER_ERROR');

    const resA = await authA.signIn({ provider: 'anonymous', displayName: '유저A' });
    const resB = await authB.signIn({ provider: 'anonymous', displayName: '유저B' });
    if (!resA.ok || !resB.ok) throw new Error('signIn failed');

    const crossRead = await authA.getProfile(resB.value.uid);
    expect(crossRead.ok).toBe(false);
    if (!crossRead.ok) expect(crossRead.code).toBe('FORBIDDEN_PROFILE_ACCESS');

    const crossWrite = await authA.updateProfile(resB.value.uid, { displayName: '탈취' });
    expect(crossWrite.ok).toBe(false);
    if (!crossWrite.ok) expect(crossWrite.code).toBe('FORBIDDEN_PROFILE_ACCESS');
  });

  it('Firebase Emulator 어댑터는 프로덕션·비루프백 설정 생성을 원천 차단한다', () => {
    const badConfig = {
      projectId: 'prod-park-golf-web',
      useEmulators: true as const,
      auth: { host: '127.0.0.1', port: 9099 },
      firestore: { host: '127.0.0.1', port: 8080 },
      database: { host: '127.0.0.1', port: 9000 },
    };

    expect(() => createFirebaseEmulatorAuthAdapter(badConfig)).toThrow(/demo-/);
    expect(() => createFirebaseEmulatorLeaderboardBackend(badConfig)).toThrow(/demo-/);
  });
});

describe('신뢰 서버 경계 기반 순위표 권한·중복·정렬 (#29)', () => {
  it('게스트·미등록 라운드·타인 라운드·미검증/미완료 점수·미등록 코스 및 클라이언트 직접 쓰기를 거부한다', async () => {
    const authAdapter = createInMemoryAuthAdapter();
    const authA = createOptionalAuthService({ adapter: authAdapter });
    const authB = createOptionalAuthService({ adapter: authAdapter });
    const sessionA = await authA.signIn({ provider: 'anonymous', displayName: '유저A' });
    const sessionB = await authB.signIn({ provider: 'anonymous', displayName: '유저B' });
    if (!sessionA.ok || !sessionB.ok) throw new Error('signIn failed');

    const backend = createInMemoryLeaderboardBackend(authAdapter);
    const leaderboard = createLeaderboardService({ backend, courseCatalog: TRUSTED_CATALOG });

    // 게스트 조회·제출 차단
    const guestList = await leaderboard.listLeaderboard(null, {
      course: COURSE_SONGDO,
      ruleset: RULESET_KPGA,
    });
    expect(guestList.ok).toBe(false);
    if (!guestList.ok) expect(guestList.code).toBe('AUTH_REQUIRED');

    const guestSubmit = await leaderboard.submitVerifiedRound(null, 'round-any');
    expect(guestSubmit.ok).toBe(false);
    if (!guestSubmit.ok) expect(guestSubmit.code).toBe('AUTH_REQUIRED');

    // 클라이언트 직접 쓰기 차단
    const directWrite = await backend.attemptClientDirectWrite(
      sessionA.value.idToken,
      buildLeaderboardEntryPath(COURSE_SONGDO, RULESET_KPGA, sessionA.value.uid),
      {
        uid: sessionA.value.uid,
        displayName: '유저A',
        bestStrokes: 3,
        strokeTotal: 3,
        penaltyTotal: 0,
        roundId: 'forged',
        achievedAt: '2026-12-13T01:00:00.000Z',
        scopePath: buildLeaderboardScopePath(COURSE_SONGDO, RULESET_KPGA),
        entryPath: buildLeaderboardEntryPath(COURSE_SONGDO, RULESET_KPGA, sessionA.value.uid),
      },
    );
    expect(directWrite.ok).toBe(false);
    expect(directWrite.code).toBe('FORBIDDEN_CLIENT_WRITE');

    // 서버에 없는 라운드 ID 거부
    const missing = await leaderboard.submitVerifiedRound(sessionA.value.idToken, 'missing-round');
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.code).toBe('ROUND_NOT_FOUND');

    // 타인 소유 라운드 대리 제출 거부
    backend.seedTrustedRound(makeTrustedRound({ uid: sessionB.value.uid, roundId: 'round-of-b' }));
    const spoofed = await leaderboard.submitVerifiedRound(sessionA.value.idToken, 'round-of-b');
    expect(spoofed.ok).toBe(false);
    if (!spoofed.ok) expect(spoofed.code).toBe('FORBIDDEN_UID_MISMATCH');

    // 미검증 라운드 거부
    backend.seedTrustedRound(
      makeTrustedRound({
        uid: sessionA.value.uid,
        roundId: 'round-unverified',
        verification: { status: 'unverified', verifiedBy: '', verifiedAt: '' },
      }),
    );
    const unverified = await leaderboard.submitVerifiedRound(sessionA.value.idToken, 'round-unverified');
    expect(unverified.ok).toBe(false);
    if (!unverified.ok) expect(unverified.code).toBe('UNVERIFIED_SCORE');

    // 미완료 홀 포함 스코어카드 거부
    backend.seedTrustedRound(
      makeTrustedRound({
        uid: sessionA.value.uid,
        roundId: 'round-incomplete',
        scorecard: {
          playerId: sessionA.value.uid,
          holes: [
            { holeId: 'songdo-hole-1', strokes: 2, penalties: [], complete: true },
            { holeId: 'songdo-hole-2', strokes: 3, penalties: [], complete: true },
            { holeId: 'songdo-hole-3', strokes: 2, penalties: [], complete: false },
          ],
        },
      }),
    );
    const incomplete = await leaderboard.submitVerifiedRound(sessionA.value.idToken, 'round-incomplete');
    expect(incomplete.ok).toBe(false);
    if (!incomplete.ok) expect(incomplete.code).toBe('INCOMPLETE_SCORECARD');

    // 신뢰 카탈로그에 없는 코스 거부
    backend.seedTrustedRound(
      makeTrustedRound({
        uid: sessionA.value.uid,
        roundId: 'round-unknown-course',
        course: { id: 'unregistered-course', version: '9.9.9' },
      }),
    );
    const unknownCourse = await leaderboard.submitVerifiedRound(
      sessionA.value.idToken,
      'round-unknown-course',
    );
    expect(unknownCourse.ok).toBe(false);
    if (!unknownCourse.ok) expect(unknownCourse.code).toBe('UNKNOWN_COURSE');
  });

  it('중복 roundId를 멱등 처리하고 개선된 저타수만 반영하며, 동점 경쟁 순위(1, 1, 3)와 코스 격리를 보장한다', async () => {
    const authAdapter = createInMemoryAuthAdapter();
    const authA = createOptionalAuthService({ adapter: authAdapter });
    const authB = createOptionalAuthService({ adapter: authAdapter });
    const authC = createOptionalAuthService({ adapter: authAdapter });
    const sessionA = await authA.signIn({ provider: 'anonymous', displayName: '박철수' });
    const sessionB = await authB.signIn({ provider: 'anonymous', displayName: '이영희' });
    const sessionC = await authC.signIn({ provider: 'anonymous', displayName: '최민수' });
    if (!sessionA.ok || !sessionB.ok || !sessionC.ok) throw new Error('signIn failed');

    const backend = createInMemoryLeaderboardBackend(authAdapter);
    const leaderboard = createLeaderboardService({ backend, courseCatalog: TRUSTED_CATALOG });

    // userA: 9타 -> 중복 제출 -> 11타(벌타 포함, not-improved) -> 8타(개선, recorded)
    backend.seedTrustedRound(
      makeTrustedRound({
        uid: sessionA.value.uid,
        displayName: '박철수',
        roundId: 'a-1',
        scorecard: makeCompletedScorecard(sessionA.value.uid, [3, 3, 3]),
        submittedAt: '2026-12-13T01:30:00.000Z',
      }),
    );
    const r1 = await leaderboard.submitVerifiedRound(sessionA.value.idToken, 'a-1');
    expect(r1.ok && r1.status === 'recorded' && r1.entry.bestStrokes === 9).toBe(true);

    const dup = await leaderboard.submitVerifiedRound(sessionA.value.idToken, 'a-1');
    expect(dup.ok && dup.status === 'duplicate' && dup.entry.bestStrokes === 9).toBe(true);

    backend.seedTrustedRound(
      makeTrustedRound({
        uid: sessionA.value.uid,
        displayName: '박철수',
        roundId: 'a-2',
        scorecard: makeCompletedScorecard(sessionA.value.uid, [3, 3, 3], [0, 2, 0]),
        submittedAt: '2026-12-13T01:40:00.000Z',
      }),
    );
    const worse = await leaderboard.submitVerifiedRound(sessionA.value.idToken, 'a-2');
    expect(worse.ok && worse.status === 'not-improved' && worse.entry.bestStrokes === 9).toBe(true);

    backend.seedTrustedRound(
      makeTrustedRound({
        uid: sessionA.value.uid,
        displayName: '박철수',
        roundId: 'a-3',
        scorecard: makeCompletedScorecard(sessionA.value.uid, [2, 3, 3]),
        submittedAt: '2026-12-13T02:00:00.000Z',
      }),
    );
    const improved = await leaderboard.submitVerifiedRound(sessionA.value.idToken, 'a-3');
    expect(improved.ok && improved.status === 'recorded' && improved.entry.bestStrokes === 8).toBe(true);

    // userB: 8타 (먼저 달성 -> 동점 공동 1위이되 앞 순서)
    backend.seedTrustedRound(
      makeTrustedRound({
        uid: sessionB.value.uid,
        displayName: '이영희',
        roundId: 'b-1',
        scorecard: makeCompletedScorecard(sessionB.value.uid, [3, 2, 3]),
        submittedAt: '2026-12-13T01:00:00.000Z',
      }),
    );
    expect((await leaderboard.submitVerifiedRound(sessionB.value.idToken, 'b-1')).ok).toBe(true);

    // userC: 10타(벌타 2타 포함 -> 3위) + 별도 코스 practice-1hole(2타)
    backend.seedTrustedRound(
      makeTrustedRound({
        uid: sessionC.value.uid,
        displayName: '최민수',
        roundId: 'c-1',
        scorecard: makeCompletedScorecard(sessionC.value.uid, [3, 2, 3], [0, 2, 0]),
        submittedAt: '2026-12-13T00:30:00.000Z',
      }),
    );
    expect((await leaderboard.submitVerifiedRound(sessionC.value.idToken, 'c-1')).ok).toBe(true);

    backend.seedTrustedRound({
      roundId: 'c-practice',
      uid: sessionC.value.uid,
      displayName: '최민수',
      course: COURSE_PRACTICE,
      ruleset: RULESET_KPGA,
      scorecard: {
        playerId: sessionC.value.uid,
        holes: [{ holeId: 'practice-hole-1', strokes: 2, penalties: [], complete: true }],
      },
      submittedAt: '2026-12-13T00:10:00.000Z',
      verification: {
        status: 'verified',
        verifiedBy: 'trusted-round-verifier',
        verifiedAt: '2026-12-13T00:10:01.000Z',
      },
    });
    expect((await leaderboard.submitVerifiedRound(sessionC.value.idToken, 'c-practice')).ok).toBe(true);

    const songdo = await leaderboard.listLeaderboard(sessionA.value.idToken, {
      course: COURSE_SONGDO,
      ruleset: RULESET_KPGA,
    });
    expect(songdo.ok).toBe(true);
    if (!songdo.ok) return;
    expect(songdo.entries.map((e) => ({ rank: e.rank, uid: e.uid, bestStrokes: e.bestStrokes }))).toEqual([
      { rank: 1, uid: sessionB.value.uid, bestStrokes: 8 },
      { rank: 1, uid: sessionA.value.uid, bestStrokes: 8 },
      { rank: 3, uid: sessionC.value.uid, bestStrokes: 10 },
    ]);

    const practice = await leaderboard.listLeaderboard(sessionA.value.idToken, {
      course: COURSE_PRACTICE,
      ruleset: RULESET_KPGA,
    });
    expect(practice.ok).toBe(true);
    if (practice.ok) {
      expect(practice.entries).toHaveLength(1);
      expect(practice.entries[0]?.uid).toBe(sessionC.value.uid);
      expect(practice.entries[0]?.bestStrokes).toBe(2);
    }
  });

  it('커밋 일시 실패 후 동일 라운드 재시도가 duplicate로 누락되지 않고, 동시 제출에서도 최저 타수가 유지된다', async () => {
    const authAdapter = createInMemoryAuthAdapter();
    const auth = createOptionalAuthService({ adapter: authAdapter });
    const session = await auth.signIn({ provider: 'anonymous', displayName: '동시성유저' });
    if (!session.ok) throw new Error('signIn failed');

    const backend = createInMemoryLeaderboardBackend(authAdapter);
    const leaderboard = createLeaderboardService({ backend, courseCatalog: TRUSTED_CATALOG });

    // 기존 8타 기록
    backend.seedTrustedRound(
      makeTrustedRound({
        uid: session.value.uid,
        displayName: '동시성유저',
        roundId: 'retry-base-8',
        scorecard: makeCompletedScorecard(session.value.uid, [3, 2, 3]),
      }),
    );
    const baseRes = await leaderboard.submitVerifiedRound(session.value.idToken, 'retry-base-8');
    expect(baseRes.ok && baseRes.entry.bestStrokes === 8).toBe(true);

    // 5타 제출 시 트랜잭션 일시 실패 -> 8타 유지, 재시도 시 duplicate가 아닌 recorded로 5타 반영
    backend.seedTrustedRound(
      makeTrustedRound({
        uid: session.value.uid,
        displayName: '동시성유저',
        roundId: 'retry-improved-5',
        scorecard: makeCompletedScorecard(session.value.uid, [1, 2, 2]),
      }),
    );
    backend.setFailNextCommit(true);
    const failed = await leaderboard.submitVerifiedRound(session.value.idToken, 'retry-improved-5');
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.code).toBe('BACKEND_UNAVAILABLE');

    const afterFailBoard = await leaderboard.listLeaderboard(session.value.idToken, {
      course: COURSE_SONGDO,
      ruleset: RULESET_KPGA,
    });
    expect(afterFailBoard.ok && afterFailBoard.entries[0]?.bestStrokes === 8).toBe(true);

    const retried = await leaderboard.submitVerifiedRound(session.value.idToken, 'retry-improved-5');
    expect(retried.ok && retried.status === 'recorded' && retried.entry.bestStrokes === 5).toBe(true);

    // 같은 사용자의 동시 제출 (7타 vs 4타) -> 최종 4타 유지
    backend.seedTrustedRound(
      makeTrustedRound({
        uid: session.value.uid,
        displayName: '동시성유저',
        roundId: 'concurrent-7',
        scorecard: makeCompletedScorecard(session.value.uid, [2, 2, 3]),
      }),
    );
    backend.seedTrustedRound(
      makeTrustedRound({
        uid: session.value.uid,
        displayName: '동시성유저',
        roundId: 'concurrent-4',
        scorecard: makeCompletedScorecard(session.value.uid, [1, 1, 2]),
      }),
    );

    const [res7, res4] = await Promise.all([
      leaderboard.submitVerifiedRound(session.value.idToken, 'concurrent-7'),
      leaderboard.submitVerifiedRound(session.value.idToken, 'concurrent-4'),
    ]);
    expect(res7.ok).toBe(true);
    expect(res4.ok).toBe(true);

    const finalBoard = await leaderboard.listLeaderboard(session.value.idToken, {
      course: COURSE_SONGDO,
      ruleset: RULESET_KPGA,
    });
    expect(finalBoard.ok && finalBoard.entries[0]?.bestStrokes === 4).toBe(true);
  });
});
