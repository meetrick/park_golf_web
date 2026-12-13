import type { CourseVersion, RulesetVersion, Scorecard } from '@park-golf/contracts';
import type { AuthSession } from './authService';
import { buildLeaderboardEntryPath, buildLeaderboardScopePath } from './emulatorConfig';

export type ScoreVerificationStatus = 'verified' | 'unverified' | 'rejected';

export interface ScoreVerificationRecord {
  readonly status: ScoreVerificationStatus;
  readonly verifiedBy: string;
  readonly verifiedAt: string;
}

export interface VerifiedRoundSubmission {
  readonly submissionId: string;
  readonly uid: string;
  readonly displayName: string;
  readonly course: CourseVersion;
  readonly ruleset: RulesetVersion;
  readonly expectedHoleIds: readonly string[];
  readonly scorecard: Scorecard;
  readonly submittedAt: string;
  readonly verification: ScoreVerificationRecord;
}

export interface LeaderboardActor {
  readonly role: 'client' | 'trusted-verifier';
  readonly session: AuthSession;
}

export interface LeaderboardScope {
  readonly course: CourseVersion;
  readonly ruleset: RulesetVersion;
}

export interface LeaderboardEntry {
  readonly rank: number;
  readonly uid: string;
  readonly displayName: string;
  readonly bestStrokes: number;
  readonly strokeTotal: number;
  readonly penaltyTotal: number;
  readonly submissionId: string;
  readonly achievedAt: string;
  readonly scopePath: string;
  readonly entryPath: string;
}

export type LeaderboardErrorCode =
  | 'AUTH_REQUIRED'
  | 'FORBIDDEN_CLIENT_WRITE'
  | 'FORBIDDEN_UID_MISMATCH'
  | 'UNVERIFIED_SCORE'
  | 'INCOMPLETE_SCORECARD'
  | 'INVALID_SCORE_DATA';

export type ScoreSubmissionResult =
  | {
      readonly ok: true;
      readonly status: 'recorded' | 'duplicate' | 'not-improved';
      readonly entry: LeaderboardEntry;
    }
  | {
      readonly ok: false;
      readonly code: LeaderboardErrorCode;
      readonly message: string;
    };

export type LeaderboardQueryResult =
  | {
      readonly ok: true;
      readonly scopePath: string;
      readonly entries: readonly LeaderboardEntry[];
    }
  | {
      readonly ok: false;
      readonly code: 'AUTH_REQUIRED';
      readonly message: string;
    };

export interface LeaderboardService {
  submitVerifiedScore(
    actor: LeaderboardActor,
    submission: VerifiedRoundSubmission,
  ): ScoreSubmissionResult;
  listLeaderboard(
    session: AuthSession,
    scope: LeaderboardScope,
    options?: { readonly limit?: number },
  ): LeaderboardQueryResult;
}

interface StoredLeaderboardRecord {
  readonly uid: string;
  readonly displayName: string;
  readonly bestStrokes: number;
  readonly strokeTotal: number;
  readonly penaltyTotal: number;
  readonly submissionId: string;
  readonly achievedAt: string;
  readonly achievedAtMs: number;
  readonly scopePath: string;
  readonly entryPath: string;
}

interface ScopeStore {
  readonly entriesByUid: Map<string, StoredLeaderboardRecord>;
  readonly processedSubmissionOwners: Map<string, string>;
}

function parseTimestampMs(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

function compareRecords(a: StoredLeaderboardRecord, b: StoredLeaderboardRecord): number {
  if (a.bestStrokes !== b.bestStrokes) {
    return a.bestStrokes - b.bestStrokes;
  }
  if (a.achievedAtMs !== b.achievedAtMs) {
    return a.achievedAtMs - b.achievedAtMs;
  }
  return a.uid.localeCompare(b.uid);
}

function buildRankedEntries(records: Iterable<StoredLeaderboardRecord>): LeaderboardEntry[] {
  const sorted = [...records].sort(compareRecords);
  const ranked: LeaderboardEntry[] = [];
  let previousStrokes: number | null = null;
  let currentRank = 0;

  for (const [index, record] of sorted.entries()) {
    if (previousStrokes === null || record.bestStrokes !== previousStrokes) {
      currentRank = index + 1;
      previousStrokes = record.bestStrokes;
    }
    ranked.push(
      Object.freeze({
        rank: currentRank,
        uid: record.uid,
        displayName: record.displayName,
        bestStrokes: record.bestStrokes,
        strokeTotal: record.strokeTotal,
        penaltyTotal: record.penaltyTotal,
        submissionId: record.submissionId,
        achievedAt: record.achievedAt,
        scopePath: record.scopePath,
        entryPath: record.entryPath,
      }),
    );
  }

  return ranked;
}

function validateScorecardTotals(
  scorecard: Scorecard,
  expectedHoleIds: readonly string[],
):
  | { readonly ok: true; readonly strokeTotal: number; readonly penaltyTotal: number; readonly grandTotal: number }
  | { readonly ok: false; readonly code: 'INCOMPLETE_SCORECARD' | 'INVALID_SCORE_DATA'; readonly message: string } {
  if (expectedHoleIds.length === 0) {
    return {
      ok: false,
      code: 'INVALID_SCORE_DATA',
      message: '코스의 기준 홀 목록이 비어 있습니다.',
    };
  }

  if (scorecard.holes.length !== expectedHoleIds.length) {
    return {
      ok: false,
      code: 'INCOMPLETE_SCORECARD',
      message: `홀 수가 일치하지 않습니다 (기대 ${expectedHoleIds.length}홀, 제출 ${scorecard.holes.length}홀).`,
    };
  }

  let strokeTotal = 0;
  let penaltyTotal = 0;

  for (let i = 0; i < expectedHoleIds.length; i += 1) {
    const expectedHoleId = expectedHoleIds[i];
    const hole = scorecard.holes[i];
    if (!hole || hole.holeId !== expectedHoleId) {
      return {
        ok: false,
        code: 'INCOMPLETE_SCORECARD',
        message: `홀 구성이 코스 정의와 일치하지 않습니다 (${expectedHoleId}).`,
      };
    }
    if (!hole.complete) {
      return {
        ok: false,
        code: 'INCOMPLETE_SCORECARD',
        message: `미완료 홀(${hole.holeId})이 포함되어 순위표에 반영할 수 없습니다.`,
      };
    }
    if (!Number.isInteger(hole.strokes) || hole.strokes < 1) {
      return {
        ok: false,
        code: 'INVALID_SCORE_DATA',
        message: `홀(${hole.holeId})의 타수는 1 이상의 정수여야 합니다.`,
      };
    }
    strokeTotal += hole.strokes;

    for (const penalty of hole.penalties) {
      if (!Number.isInteger(penalty.strokes) || penalty.strokes < 0) {
        return {
          ok: false,
          code: 'INVALID_SCORE_DATA',
          message: `홀(${hole.holeId})의 벌타가 유효하지 않습니다.`,
        };
      }
      penaltyTotal += penalty.strokes;
    }
  }

  return {
    ok: true,
    strokeTotal,
    penaltyTotal,
    grandTotal: strokeTotal + penaltyTotal,
  };
}

/**
 * 코스·규칙 버전별 순위표 서비스.
 * - 클라이언트 직접 쓰기 전면 금지(신뢰 검증자 역할만 반영 가능)
 * - 검증된 완료 스코어카드만 허용
 * - submissionId 기준 중복 제출 멱등 처리 및 동일 사용자의 최고(최소 타수) 기록 유지
 * - 저타수 우선·달성 시각 우선 경쟁 순위(1, 1, 3) 정렬
 */
export function createLeaderboardService(): LeaderboardService {
  const scopes = new Map<string, ScopeStore>();

  function getOrCreateScope(scopePath: string): ScopeStore {
    const existing = scopes.get(scopePath);
    if (existing) return existing;
    const created: ScopeStore = {
      entriesByUid: new Map(),
      processedSubmissionOwners: new Map(),
    };
    scopes.set(scopePath, created);
    return created;
  }

  return {
    submitVerifiedScore(actor, submission) {
      if (actor.role !== 'trusted-verifier') {
        return {
          ok: false,
          code: 'FORBIDDEN_CLIENT_WRITE',
          message: '클라이언트는 순위표에 직접 점수를 쓸 수 없습니다. 신뢰 검증 경로를 사용하세요.',
        };
      }

      if (!actor.session.isAuthenticated) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: '게스트 상태에서는 온라인 순위표에 점수를 등록할 수 없습니다.',
        };
      }

      if (
        actor.session.uid !== submission.uid ||
        submission.scorecard.playerId !== submission.uid
      ) {
        return {
          ok: false,
          code: 'FORBIDDEN_UID_MISMATCH',
          message: '제출 사용자 ID와 인증 세션 또는 스코어카드 플레이어 ID가 일치하지 않습니다.',
        };
      }

      if (
        submission.verification.status !== 'verified' ||
        submission.verification.verifiedBy.trim().length === 0 ||
        parseTimestampMs(submission.verification.verifiedAt) === null
      ) {
        return {
          ok: false,
          code: 'UNVERIFIED_SCORE',
          message: '서버 검증을 통과한 점수만 순위표에 반영할 수 있습니다.',
        };
      }

      const submissionId = submission.submissionId.trim();
      const displayName = submission.displayName.trim();
      const achievedAtMs = parseTimestampMs(submission.submittedAt);
      if (submissionId.length === 0 || displayName.length === 0 || achievedAtMs === null) {
        return {
          ok: false,
          code: 'INVALID_SCORE_DATA',
          message: '제출 ID, 표시 이름, 제출 시각이 유효해야 합니다.',
        };
      }

      const totals = validateScorecardTotals(submission.scorecard, submission.expectedHoleIds);
      if (!totals.ok) {
        return totals;
      }

      const scopePath = buildLeaderboardScopePath(submission.course, submission.ruleset);
      const entryPath = buildLeaderboardEntryPath(
        submission.course,
        submission.ruleset,
        submission.uid,
      );
      const store = getOrCreateScope(scopePath);

      // 동일 submissionId 중복 제출은 소유자 일치 시에만 멱등 처리하고, 타 사용자 재사용은 차단
      const existingOwner = store.processedSubmissionOwners.get(submissionId);
      if (existingOwner !== undefined) {
        if (existingOwner !== submission.uid) {
          return {
            ok: false,
            code: 'FORBIDDEN_UID_MISMATCH',
            message: '다른 사용자가 이미 사용한 제출 ID입니다.',
          };
        }
        const ranked = buildRankedEntries(store.entriesByUid.values());
        const existingEntry = ranked.find((entry) => entry.uid === submission.uid)!;
        return { ok: true, status: 'duplicate', entry: existingEntry };
      }

      store.processedSubmissionOwners.set(submissionId, submission.uid);
      const previous = store.entriesByUid.get(submission.uid);

      // 파크골프는 타수가 낮을수록 우수하므로 기존 기록보다 개선된 경우에만 갱신
      if (previous && totals.grandTotal >= previous.bestStrokes) {
        const ranked = buildRankedEntries(store.entriesByUid.values());
        const existingEntry = ranked.find((entry) => entry.uid === submission.uid)!;
        return { ok: true, status: 'not-improved', entry: existingEntry };
      }

      store.entriesByUid.set(submission.uid, {
        uid: submission.uid,
        displayName,
        bestStrokes: totals.grandTotal,
        strokeTotal: totals.strokeTotal,
        penaltyTotal: totals.penaltyTotal,
        submissionId,
        achievedAt: submission.submittedAt,
        achievedAtMs,
        scopePath,
        entryPath,
      });

      const ranked = buildRankedEntries(store.entriesByUid.values());
      const recordedEntry = ranked.find((entry) => entry.uid === submission.uid)!;
      return { ok: true, status: 'recorded', entry: recordedEntry };
    },

    listLeaderboard(session, scope, options = {}) {
      if (!session.isAuthenticated) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: '순위표 조회는 로그인 후 이용할 수 있습니다.',
        };
      }

      const scopePath = buildLeaderboardScopePath(scope.course, scope.ruleset);
      const store = scopes.get(scopePath);
      if (!store) {
        return { ok: true, scopePath, entries: [] };
      }

      const ranked = buildRankedEntries(store.entriesByUid.values());
      const limit = options.limit;
      const entries =
        limit !== undefined && Number.isInteger(limit) && limit >= 0
          ? ranked.slice(0, limit)
          : ranked;

      return { ok: true, scopePath, entries };
    },
  };
}
