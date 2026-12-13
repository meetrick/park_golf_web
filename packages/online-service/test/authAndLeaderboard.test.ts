import { describe, expect, it } from 'vitest';
import type { CourseVersion, RulesetVersion, Scorecard } from '@park-golf/contracts';
import {
  buildLeaderboardEntryPath,
  buildLeaderboardScopePath,
  createGuestSession,
  createLeaderboardService,
  createOptionalAuthService,
  type VerifiedRoundSubmission,
} from '../src';

const COURSE_SONGDO: CourseVersion = { id: 'songdo-moonlight-inspired-3hole', version: '0.1.0' };
const COURSE_PRACTICE: CourseVersion = { id: 'practice-1hole', version: '0.1.0' };
const RULESET_KPGA: RulesetVersion = { id: 'kpga-standard', version: '2026.1' };
const SONGDO_HOLES = ['songdo-hole-1', 'songdo-hole-2', 'songdo-hole-3'] as const;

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

function makeSubmission(
  overrides: Partial<VerifiedRoundSubmission> & { readonly uid: string; readonly submissionId: string },
): VerifiedRoundSubmission {
  return {
    displayName: overrides.displayName ?? `플레이어-${overrides.uid}`,
    course: COURSE_SONGDO,
    ruleset: RULESET_KPGA,
    expectedHoleIds: SONGDO_HOLES,
    scorecard: makeCompletedScorecard(overrides.uid, [3, 3, 3]),
    submittedAt: '2026-12-13T01:00:00.000Z',
    verification: {
      status: 'verified',
      verifiedBy: 'emulator-verifier',
      verifiedAt: '2026-12-13T01:00:01.000Z',
    },
    ...overrides,
  };
}

describe('선택형 인증 및 사용자 프로필 권한 (#29)', () => {
  it('로그인 없이 게스트 모드로 싱글 플레이가 가능하며 선택 로그인·로그아웃이 동작한다', () => {
    let tick = 0;
    const auth = createOptionalAuthService({
      now: () => `2026-12-13T01:00:0${tick++}.000Z`,
    });

    const initial = auth.getSession();
    expect(initial.mode).toBe('guest');
    expect(initial.isAuthenticated).toBe(false);
    expect(initial.canPlaySinglePlayer).toBe(true);
    expect(initial.canSubmitLeaderboard).toBe(false);

    const signedIn = auth.signIn({
      uid: 'senior_user_1',
      provider: 'email',
      displayName: '김영수',
      accessibilityPreset: 'large-text',
    });
    expect(signedIn.ok).toBe(true);
    if (!signedIn.ok) return;
    expect(signedIn.value.profile.preferredLanguage).toBe('ko');
    expect(signedIn.value.profile.accessibilityPreset).toBe('large-text');

    const updated = auth.updateProfile('senior_user_1', { displayName: '김영수 프로' });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.value.displayName).toBe('김영수 프로');
    expect(updated.value.createdAt).toBe(signedIn.value.profile.createdAt);

    const signedOut = auth.signOut();
    expect(signedOut.mode).toBe('guest');
    expect(auth.getSession().isAuthenticated).toBe(false);
  });

  it('게스트 접근, 타인 프로필 접근, 잘못된 프로필 입력을 거부한다', () => {
    const auth = createOptionalAuthService();

    // 게스트 상태에서 프로필 조회·수정 불가
    const guestRead = auth.getProfile('user_a');
    expect(guestRead.ok).toBe(false);
    if (!guestRead.ok) expect(guestRead.code).toBe('AUTH_REQUIRED');

    const guestUpdate = auth.updateProfile('user_a', { displayName: '변경' });
    expect(guestUpdate.ok).toBe(false);
    if (!guestUpdate.ok) expect(guestUpdate.code).toBe('AUTH_REQUIRED');

    // 잘못된 uid / 빈 이름 / 32자 초과 이름 거부
    const badUid = auth.signIn({ uid: 'x', provider: 'anonymous', displayName: '짧은ID' });
    expect(badUid.ok).toBe(false);
    if (!badUid.ok) expect(badUid.code).toBe('INVALID_UID');

    const longName = auth.signIn({
      uid: 'user_a',
      provider: 'email',
      displayName: '가'.repeat(33),
    });
    expect(longName.ok).toBe(false);
    if (!longName.ok) expect(longName.code).toBe('INVALID_PROFILE');

    // 로그인 후 타인 프로필 조회·수정 시도 차단
    expect(auth.signIn({ uid: 'user_a', provider: 'email', displayName: '유저A' }).ok).toBe(true);
    const otherRead = auth.getProfile('user_b');
    expect(otherRead.ok).toBe(false);
    if (!otherRead.ok) expect(otherRead.code).toBe('FORBIDDEN_PROFILE_ACCESS');

    const otherWrite = auth.updateProfile('user_b', { displayName: '탈취' });
    expect(otherWrite.ok).toBe(false);
    if (!otherWrite.ok) expect(otherWrite.code).toBe('FORBIDDEN_PROFILE_ACCESS');
  });
});

describe('검증 점수 순위표 권한·중복·정렬 (#29)', () => {
  it('권한 위반(클라이언트 직접 쓰기, 게스트, UID 불일치)과 미검증·미완료 점수를 모두 거부한다', () => {
    const auth = createOptionalAuthService();
    const leaderboard = createLeaderboardService();
    const guest = createGuestSession();

    // 게스트 조회·제출 거부
    const guestList = leaderboard.listLeaderboard(guest, {
      course: COURSE_SONGDO,
      ruleset: RULESET_KPGA,
    });
    expect(guestList.ok).toBe(false);
    if (!guestList.ok) expect(guestList.code).toBe('AUTH_REQUIRED');

    const guestSubmit = leaderboard.submitVerifiedScore(
      { role: 'trusted-verifier', session: guest },
      makeSubmission({ uid: 'user_a', submissionId: 'sub-guest' }),
    );
    expect(guestSubmit.ok).toBe(false);
    if (!guestSubmit.ok) expect(guestSubmit.code).toBe('AUTH_REQUIRED');

    const sessionA = auth.signIn({ uid: 'user_a', provider: 'email', displayName: '유저A' });
    expect(sessionA.ok).toBe(true);
    if (!sessionA.ok) return;

    // 클라이언트 직접 쓰기 전면 금지 (firestore.rules allow write: if false 대응)
    const clientWrite = leaderboard.submitVerifiedScore(
      { role: 'client', session: sessionA.value },
      makeSubmission({ uid: 'user_a', submissionId: 'sub-client' }),
    );
    expect(clientWrite.ok).toBe(false);
    if (!clientWrite.ok) expect(clientWrite.code).toBe('FORBIDDEN_CLIENT_WRITE');

    // 인증 세션과 다른 uid로 대리 제출 차단
    const spoofedUid = leaderboard.submitVerifiedScore(
      { role: 'trusted-verifier', session: sessionA.value },
      makeSubmission({ uid: 'user_b', submissionId: 'sub-spoof' }),
    );
    expect(spoofedUid.ok).toBe(false);
    if (!spoofedUid.ok) expect(spoofedUid.code).toBe('FORBIDDEN_UID_MISMATCH');

    // 미검증 점수 거부
    const unverified = leaderboard.submitVerifiedScore(
      { role: 'trusted-verifier', session: sessionA.value },
      makeSubmission({
        uid: 'user_a',
        submissionId: 'sub-unverified',
        verification: { status: 'unverified', verifiedBy: '', verifiedAt: '' },
      }),
    );
    expect(unverified.ok).toBe(false);
    if (!unverified.ok) expect(unverified.code).toBe('UNVERIFIED_SCORE');

    // 미완료 홀 포함 스코어카드 거부
    const incomplete = leaderboard.submitVerifiedScore(
      { role: 'trusted-verifier', session: sessionA.value },
      makeSubmission({
        uid: 'user_a',
        submissionId: 'sub-incomplete',
        scorecard: {
          playerId: 'user_a',
          holes: [
            { holeId: 'songdo-hole-1', strokes: 2, penalties: [], complete: true },
            { holeId: 'songdo-hole-2', strokes: 3, penalties: [], complete: true },
            { holeId: 'songdo-hole-3', strokes: 2, penalties: [], complete: false },
          ],
        },
      }),
    );
    expect(incomplete.ok).toBe(false);
    if (!incomplete.ok) expect(incomplete.code).toBe('INCOMPLETE_SCORECARD');
  });

  it('중복 submissionId를 멱등 처리하고 타 사용자 재사용을 차단하며, 개선된 저타수 기록만 반영한다', () => {
    const authA = createOptionalAuthService();
    const authB = createOptionalAuthService();
    const sessionA = authA.signIn({ uid: 'user_a', provider: 'email', displayName: '유저A' });
    const sessionB = authB.signIn({ uid: 'user_b', provider: 'email', displayName: '유저B' });
    if (!sessionA.ok || !sessionB.ok) throw new Error('signIn failed');

    const leaderboard = createLeaderboardService();

    // 최초 9타 제출
    const first = leaderboard.submitVerifiedScore(
      { role: 'trusted-verifier', session: sessionA.value },
      makeSubmission({
        uid: 'user_a',
        submissionId: 'round-1',
        scorecard: makeCompletedScorecard('user_a', [3, 3, 3]),
        submittedAt: '2026-12-13T01:00:00.000Z',
      }),
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.status).toBe('recorded');
    expect(first.entry.bestStrokes).toBe(9);

    // 동일 submissionId 재전송 -> duplicate 멱등 응답
    const dup = leaderboard.submitVerifiedScore(
      { role: 'trusted-verifier', session: sessionA.value },
      makeSubmission({
        uid: 'user_a',
        submissionId: 'round-1',
        scorecard: makeCompletedScorecard('user_a', [3, 3, 3]),
      }),
    );
    expect(dup.ok).toBe(true);
    if (!dup.ok) return;
    expect(dup.status).toBe('duplicate');
    expect(dup.entry.bestStrokes).toBe(9);

    // 타 사용자가 이미 처리된 submissionId 재사용 시도 -> 차단
    const hijack = leaderboard.submitVerifiedScore(
      { role: 'trusted-verifier', session: sessionB.value },
      makeSubmission({
        uid: 'user_b',
        submissionId: 'round-1',
        scorecard: makeCompletedScorecard('user_b', [2, 2, 2]),
      }),
    );
    expect(hijack.ok).toBe(false);
    if (!hijack.ok) expect(hijack.code).toBe('FORBIDDEN_UID_MISMATCH');

    // 더 나쁜 점수(11타, 벌타 포함) 제출 -> not-improved, 기존 9타 유지
    const worse = leaderboard.submitVerifiedScore(
      { role: 'trusted-verifier', session: sessionA.value },
      makeSubmission({
        uid: 'user_a',
        submissionId: 'round-2',
        scorecard: makeCompletedScorecard('user_a', [3, 3, 3], [0, 2, 0]),
        submittedAt: '2026-12-13T02:00:00.000Z',
      }),
    );
    expect(worse.ok).toBe(true);
    if (!worse.ok) return;
    expect(worse.status).toBe('not-improved');
    expect(worse.entry.bestStrokes).toBe(9);

    // 더 좋은 점수(7타) 제출 -> recorded, 최고 기록 갱신
    const improved = leaderboard.submitVerifiedScore(
      { role: 'trusted-verifier', session: sessionA.value },
      makeSubmission({
        uid: 'user_a',
        submissionId: 'round-3',
        scorecard: makeCompletedScorecard('user_a', [2, 2, 3]),
        submittedAt: '2026-12-13T03:00:00.000Z',
      }),
    );
    expect(improved.ok).toBe(true);
    if (!improved.ok) return;
    expect(improved.status).toBe('recorded');
    expect(improved.entry.bestStrokes).toBe(7);
  });

  it('저타수 우선·달성 시각 우선 경쟁 순위(1, 1, 3)로 정렬하고 코스별 순위표를 격리한다', () => {
    const authA = createOptionalAuthService();
    const authB = createOptionalAuthService();
    const authC = createOptionalAuthService();
    const sessionA = authA.signIn({ uid: 'user_a', provider: 'email', displayName: '박철수' });
    const sessionB = authB.signIn({ uid: 'user_b', provider: 'google', displayName: '이영희' });
    const sessionC = authC.signIn({ uid: 'user_c', provider: 'anonymous', displayName: '최민수' });
    if (!sessionA.ok || !sessionB.ok || !sessionC.ok) throw new Error('signIn failed');

    const leaderboard = createLeaderboardService();

    // user_a: 8타 (나중 달성)
    leaderboard.submitVerifiedScore(
      { role: 'trusted-verifier', session: sessionA.value },
      makeSubmission({
        uid: 'user_a',
        displayName: '박철수',
        submissionId: 's-a',
        scorecard: makeCompletedScorecard('user_a', [2, 3, 3]),
        submittedAt: '2026-12-13T02:00:00.000Z',
      }),
    );

    // user_b: 8타 (먼저 달성 -> 동점 공동 1위이되 앞 순서)
    leaderboard.submitVerifiedScore(
      { role: 'trusted-verifier', session: sessionB.value },
      makeSubmission({
        uid: 'user_b',
        displayName: '이영희',
        submissionId: 's-b',
        scorecard: makeCompletedScorecard('user_b', [3, 2, 3]),
        submittedAt: '2026-12-13T01:00:00.000Z',
      }),
    );

    // user_c: 10타 (벌타 2타 포함 -> 3위)
    leaderboard.submitVerifiedScore(
      { role: 'trusted-verifier', session: sessionC.value },
      makeSubmission({
        uid: 'user_c',
        displayName: '최민수',
        submissionId: 's-c',
        scorecard: makeCompletedScorecard('user_c', [3, 2, 3], [0, 2, 0]),
        submittedAt: '2026-12-13T00:30:00.000Z',
      }),
    );

    // 다른 코스(practice-1hole) 제출 -> 송도 순위표와 완전히 격리
    leaderboard.submitVerifiedScore(
      { role: 'trusted-verifier', session: sessionC.value },
      {
        submissionId: 'p-c',
        uid: 'user_c',
        displayName: '최민수',
        course: COURSE_PRACTICE,
        ruleset: RULESET_KPGA,
        expectedHoleIds: ['practice-hole-1'],
        scorecard: {
          playerId: 'user_c',
          holes: [{ holeId: 'practice-hole-1', strokes: 2, penalties: [], complete: true }],
        },
        submittedAt: '2026-12-13T00:10:00.000Z',
        verification: {
          status: 'verified',
          verifiedBy: 'emulator-verifier',
          verifiedAt: '2026-12-13T00:10:01.000Z',
        },
      },
    );

    const songdoBoard = leaderboard.listLeaderboard(sessionA.value, {
      course: COURSE_SONGDO,
      ruleset: RULESET_KPGA,
    });
    expect(songdoBoard.ok).toBe(true);
    if (!songdoBoard.ok) return;
    expect(songdoBoard.scopePath).toBe(buildLeaderboardScopePath(COURSE_SONGDO, RULESET_KPGA));
    expect(songdoBoard.entries.map((e) => ({ rank: e.rank, uid: e.uid, bestStrokes: e.bestStrokes }))).toEqual([
      { rank: 1, uid: 'user_b', bestStrokes: 8 },
      { rank: 1, uid: 'user_a', bestStrokes: 8 },
      { rank: 3, uid: 'user_c', bestStrokes: 10 },
    ]);
    expect(songdoBoard.entries[0]?.entryPath).toBe(
      buildLeaderboardEntryPath(COURSE_SONGDO, RULESET_KPGA, 'user_b'),
    );
    expect(songdoBoard.entries[2]?.penaltyTotal).toBe(2);

    const top2 = leaderboard.listLeaderboard(
      sessionA.value,
      { course: COURSE_SONGDO, ruleset: RULESET_KPGA },
      { limit: 2 },
    );
    expect(top2.ok).toBe(true);
    if (top2.ok) expect(top2.entries).toHaveLength(2);

    const practiceBoard = leaderboard.listLeaderboard(sessionA.value, {
      course: COURSE_PRACTICE,
      ruleset: RULESET_KPGA,
    });
    expect(practiceBoard.ok).toBe(true);
    if (practiceBoard.ok) {
      expect(practiceBoard.entries).toHaveLength(1);
      expect(practiceBoard.entries[0]?.uid).toBe('user_c');
      expect(practiceBoard.entries[0]?.bestStrokes).toBe(2);
    }
  });
});
