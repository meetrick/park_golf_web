import type { CourseDefinition, CourseVersion, RulesetVersion, Scorecard } from '@park-golf/contracts';
import type { TokenVerifier } from './authService';
import { buildLeaderboardEntryPath, buildLeaderboardScopePath } from './emulatorConfig';

export type ScoreVerificationStatus = 'verified' | 'unverified' | 'rejected';

export interface ScoreVerificationRecord {
  readonly status: ScoreVerificationStatus;
  readonly verifiedBy: string;
  readonly verifiedAt: string;
}

/**
 * 신뢰 백엔드 전용 저장소(/rounds/{roundId})에서 읽는 서버 검증 라운드 기록.
 * 클라이언트는 이 구조를 직접 제출하거나 수정할 수 없다(firestore.rules: allow write: if false).
 */
export interface ServerVerifiedRoundRecord {
  readonly roundId: string;
  readonly uid: string;
  readonly displayName: string;
  readonly course: CourseVersion;
  readonly ruleset: RulesetVersion;
  readonly scorecard: Scorecard;
  readonly submittedAt: string;
  readonly verification: ScoreVerificationRecord;
}

export interface LeaderboardScope {
  readonly course: CourseVersion;
  readonly ruleset: RulesetVersion;
}

export interface StoredLeaderboardRecord {
  readonly uid: string;
  readonly displayName: string;
  readonly bestStrokes: number;
  readonly strokeTotal: number;
  readonly penaltyTotal: number;
  readonly roundId: string;
  readonly achievedAt: string;
  readonly scopePath: string;
  readonly entryPath: string;
}

export interface LeaderboardEntry extends StoredLeaderboardRecord {
  readonly rank: number;
}

export type LeaderboardErrorCode =
  | 'AUTH_REQUIRED'
  | 'FORBIDDEN_CLIENT_WRITE'
  | 'FORBIDDEN_UID_MISMATCH'
  | 'ROUND_NOT_FOUND'
  | 'UNKNOWN_COURSE'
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
      readonly code: 'AUTH_REQUIRED' | 'FORBIDDEN_CLIENT_WRITE';
      readonly message: string;
    };

/**
 * 신뢰 서버가 보유한 코스별 기준 홀 카탈로그.
 * 호출 인자가 아닌 서버 측 등록 코스 정의에서만 기준 홀 목록을 취득한다.
 */
export interface CourseHoleCatalog {
  getExpectedHoleIds(course: CourseVersion): readonly string[] | null;
}

export function createCourseHoleCatalog(
  courses: readonly Pick<CourseDefinition, 'ref' | 'holes'>[],
): CourseHoleCatalog {
  const byScope = new Map<string, readonly string[]>();
  for (const course of courses) {
    const key = `${encodeURIComponent(course.ref.id)}@${encodeURIComponent(course.ref.version)}`;
    byScope.set(
      key,
      Object.freeze(course.holes.map((hole) => hole.id)),
    );
  }
  return {
    getExpectedHoleIds(course) {
      const key = `${encodeURIComponent(course.id)}@${encodeURIComponent(course.version)}`;
      return byScope.get(key) ?? null;
    },
  };
}

export interface LeaderboardBackend {
  verifyIdToken(idToken: string): Promise<{ readonly ok: true; readonly uid: string } | { readonly ok: false; readonly message: string }>;
  getTrustedRound(roundId: string): Promise<ServerVerifiedRoundRecord | null>;
  getProcessedRoundOwner(scopePath: string, roundId: string): Promise<string | null>;
  markRoundProcessed(scopePath: string, roundId: string, uid: string): Promise<void>;
  readTrustedEntries(scopePath: string): Promise<readonly StoredLeaderboardRecord[]>;
  writeTrustedEntry(entryPath: string, record: StoredLeaderboardRecord): Promise<void>;
  listEntriesAsClient(
    idToken: string | null,
    scopePath: string,
  ): Promise<
    | { readonly ok: true; readonly entries: readonly StoredLeaderboardRecord[] }
    | { readonly ok: false; readonly code: 'AUTH_REQUIRED'; readonly message: string }
  >;
  attemptClientDirectWrite(
    idToken: string | null,
    entryPath: string,
    record: StoredLeaderboardRecord,
  ): Promise<{ readonly ok: false; readonly code: 'AUTH_REQUIRED' | 'FORBIDDEN_CLIENT_WRITE'; readonly message: string }>;
}

export interface LeaderboardServiceOptions {
  readonly backend: LeaderboardBackend;
  readonly courseCatalog: CourseHoleCatalog;
}

export interface LeaderboardService {
  submitVerifiedRound(idToken: string | null, roundId: string): Promise<ScoreSubmissionResult>;
  listLeaderboard(
    idToken: string | null,
    scope: LeaderboardScope,
    options?: { readonly limit?: number },
  ): Promise<LeaderboardQueryResult>;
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
  const aMs = parseTimestampMs(a.achievedAt) ?? Number.MAX_SAFE_INTEGER;
  const bMs = parseTimestampMs(b.achievedAt) ?? Number.MAX_SAFE_INTEGER;
  if (aMs !== bMs) {
    return aMs - bMs;
  }
  return a.uid.localeCompare(b.uid);
}

export function rankLeaderboardRecords(
  records: readonly StoredLeaderboardRecord[],
): readonly LeaderboardEntry[] {
  const sorted = [...records].sort(compareRecords);
  const ranked: LeaderboardEntry[] = [];
  let previousStrokes: number | null = null;
  let currentRank = 0;

  for (const [index, record] of sorted.entries()) {
    if (previousStrokes === null || record.bestStrokes !== previousStrokes) {
      currentRank = index + 1;
      previousStrokes = record.bestStrokes;
    }
    ranked.push(Object.freeze({ ...record, rank: currentRank }));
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
 * - 호출자는 오직 idToken과 roundId만 전달하며, 검증 권한·검증 라운드·기준 홀 목록은
 *   모두 신뢰 백엔드(LeaderboardBackend)와 서버 코스 카탈로그(CourseHoleCatalog)에서 취득한다.
 * - 조회(listLeaderboard)는 클라이언트 경계(idToken)로 실행되어 Firestore Rules의 인증 제약을 따른다.
 */
export function createLeaderboardService(options: LeaderboardServiceOptions): LeaderboardService {
  const { backend, courseCatalog } = options;

  return {
    async submitVerifiedRound(idToken, roundId) {
      if (!idToken || idToken.trim().length === 0) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: '게스트 상태에서는 온라인 순위표에 점수를 등록할 수 없습니다.',
        };
      }

      const verifiedToken = await backend.verifyIdToken(idToken);
      if (!verifiedToken.ok) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: verifiedToken.message,
        };
      }

      const normalizedRoundId = roundId.trim();
      if (normalizedRoundId.length === 0) {
        return {
          ok: false,
          code: 'INVALID_SCORE_DATA',
          message: '라운드 ID가 비어 있습니다.',
        };
      }

      const round = await backend.getTrustedRound(normalizedRoundId);
      if (!round) {
        return {
          ok: false,
          code: 'ROUND_NOT_FOUND',
          message: `서버에 검증 기록이 없는 라운드입니다: ${normalizedRoundId}`,
        };
      }

      if (round.uid !== verifiedToken.uid || round.scorecard.playerId !== verifiedToken.uid) {
        return {
          ok: false,
          code: 'FORBIDDEN_UID_MISMATCH',
          message: '인증된 사용자와 서버 라운드 기록의 소유자가 일치하지 않습니다.',
        };
      }

      if (
        round.verification.status !== 'verified' ||
        round.verification.verifiedBy.trim().length === 0 ||
        parseTimestampMs(round.verification.verifiedAt) === null
      ) {
        return {
          ok: false,
          code: 'UNVERIFIED_SCORE',
          message: '서버 검증을 통과한 점수만 순위표에 반영할 수 있습니다.',
        };
      }

      const expectedHoleIds = courseCatalog.getExpectedHoleIds(round.course);
      if (!expectedHoleIds) {
        return {
          ok: false,
          code: 'UNKNOWN_COURSE',
          message: `신뢰 카탈로그에 등록되지 않은 코스 버전입니다 (${round.course.id}@${round.course.version}).`,
        };
      }

      const displayName = round.displayName.trim();
      if (displayName.length === 0 || parseTimestampMs(round.submittedAt) === null) {
        return {
          ok: false,
          code: 'INVALID_SCORE_DATA',
          message: '라운드 표시 이름 또는 제출 시각이 유효하지 않습니다.',
        };
      }

      const totals = validateScorecardTotals(round.scorecard, expectedHoleIds);
      if (!totals.ok) {
        return totals;
      }

      const scopePath = buildLeaderboardScopePath(round.course, round.ruleset);
      const entryPath = buildLeaderboardEntryPath(round.course, round.ruleset, verifiedToken.uid);

      const processedOwner = await backend.getProcessedRoundOwner(scopePath, normalizedRoundId);
      if (processedOwner !== null) {
        if (processedOwner !== verifiedToken.uid) {
          return {
            ok: false,
            code: 'FORBIDDEN_UID_MISMATCH',
            message: '다른 사용자가 이미 처리한 라운드 ID입니다.',
          };
        }
        const entries = await backend.readTrustedEntries(scopePath);
        const existingEntry = rankLeaderboardRecords(entries).find(
          (entry) => entry.uid === verifiedToken.uid,
        )!;
        return { ok: true, status: 'duplicate', entry: existingEntry };
      }

      const currentEntries = await backend.readTrustedEntries(scopePath);
      const previous = currentEntries.find((entry) => entry.uid === verifiedToken.uid);
      await backend.markRoundProcessed(scopePath, normalizedRoundId, verifiedToken.uid);

      if (previous && totals.grandTotal >= previous.bestStrokes) {
        const existingEntry = rankLeaderboardRecords(currentEntries).find(
          (entry) => entry.uid === verifiedToken.uid,
        )!;
        return { ok: true, status: 'not-improved', entry: existingEntry };
      }

      const nextRecord: StoredLeaderboardRecord = Object.freeze({
        uid: verifiedToken.uid,
        displayName,
        bestStrokes: totals.grandTotal,
        strokeTotal: totals.strokeTotal,
        penaltyTotal: totals.penaltyTotal,
        roundId: normalizedRoundId,
        achievedAt: round.submittedAt,
        scopePath,
        entryPath,
      });
      await backend.writeTrustedEntry(entryPath, nextRecord);

      const updatedEntries = await backend.readTrustedEntries(scopePath);
      const recordedEntry = rankLeaderboardRecords(updatedEntries).find(
        (entry) => entry.uid === verifiedToken.uid,
      )!;
      return { ok: true, status: 'recorded', entry: recordedEntry };
    },

    async listLeaderboard(idToken, scope, options = {}) {
      const scopePath = buildLeaderboardScopePath(scope.course, scope.ruleset);
      const clientResult = await backend.listEntriesAsClient(idToken, scopePath);
      if (!clientResult.ok) {
        return clientResult;
      }

      const ranked = rankLeaderboardRecords(clientResult.entries);
      const limit = options.limit;
      const entries =
        limit !== undefined && Number.isInteger(limit) && limit >= 0
          ? ranked.slice(0, limit)
          : ranked;

      return { ok: true, scopePath, entries };
    },
  };
}

export interface InMemoryLeaderboardBackend extends LeaderboardBackend {
  seedTrustedRound(round: ServerVerifiedRoundRecord): void;
}

/**
 * 단위 테스트 전용 인메모리 LeaderboardBackend(테스트 더블).
 * 실제 Firebase Rules·인증 토큰 검증은 createFirebaseEmulatorLeaderboardBackend를 사용한다.
 */
export function createInMemoryLeaderboardBackend(
  tokenVerifier: TokenVerifier,
): InMemoryLeaderboardBackend {
  const rounds = new Map<string, ServerVerifiedRoundRecord>();
  const entriesByScope = new Map<string, Map<string, StoredLeaderboardRecord>>();
  const processedByScope = new Map<string, Map<string, string>>();

  return {
    seedTrustedRound(round) {
      rounds.set(round.roundId, round);
    },

    async verifyIdToken(idToken) {
      const verified = await tokenVerifier.verifyIdToken(idToken);
      if (!verified.ok) {
        return { ok: false, message: verified.message };
      }
      return { ok: true, uid: verified.value.uid };
    },

    async getTrustedRound(roundId) {
      return rounds.get(roundId) ?? null;
    },

    async getProcessedRoundOwner(scopePath, roundId) {
      return processedByScope.get(scopePath)?.get(roundId) ?? null;
    },

    async markRoundProcessed(scopePath, roundId, uid) {
      let map = processedByScope.get(scopePath);
      if (!map) {
        map = new Map();
        processedByScope.set(scopePath, map);
      }
      map.set(roundId, uid);
    },

    async readTrustedEntries(scopePath) {
      const map = entriesByScope.get(scopePath);
      return map ? [...map.values()] : [];
    },

    async writeTrustedEntry(entryPath, record) {
      let map = entriesByScope.get(record.scopePath);
      if (!map) {
        map = new Map();
        entriesByScope.set(record.scopePath, map);
      }
      map.set(record.uid, { ...record, entryPath });
    },

    async listEntriesAsClient(idToken, scopePath) {
      if (!idToken) {
        return { ok: false, code: 'AUTH_REQUIRED', message: '순위표 조회는 로그인 후 이용할 수 있습니다.' };
      }
      const verified = await tokenVerifier.verifyIdToken(idToken);
      if (!verified.ok) {
        return { ok: false, code: 'AUTH_REQUIRED', message: verified.message };
      }
      const map = entriesByScope.get(scopePath);
      return { ok: true, entries: map ? [...map.values()] : [] };
    },

    async attemptClientDirectWrite(idToken) {
      if (!idToken) {
        return { ok: false, code: 'AUTH_REQUIRED', message: '인증이 필요합니다.' };
      }
      return {
        ok: false,
        code: 'FORBIDDEN_CLIENT_WRITE',
        message: '클라이언트는 순위표에 직접 쓸 수 없습니다 (firestore.rules: allow write: if false).',
      };
    },
  };
}
