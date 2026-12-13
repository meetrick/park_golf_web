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
  | 'INVALID_SCORE_DATA'
  | 'BACKEND_UNAVAILABLE';

export type AtomicRoundCommitResult =
  | {
      readonly ok: true;
      readonly status: 'recorded' | 'duplicate' | 'not-improved';
      readonly record: StoredLeaderboardRecord;
    }
  | {
      readonly ok: false;
      readonly code: 'FORBIDDEN_UID_MISMATCH' | 'BACKEND_UNAVAILABLE';
      readonly message: string;
    };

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
  /**
   * 처리 원장 확인·기록과 최고 기록 비교·갱신을 단일 원자 트랜잭션으로 수행한다.
   * 커밋 실패 시 원장과 순위표 모두 반영되지 않아 동일 라운드 재시도가 안전하게 성공한다.
   */
  commitVerifiedRoundAtomically(candidate: StoredLeaderboardRecord): Promise<AtomicRoundCommitResult>;
  readTrustedEntries(scopePath: string): Promise<readonly StoredLeaderboardRecord[]>;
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

      const candidateRecord: StoredLeaderboardRecord = Object.freeze({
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

      const commitResult = await backend.commitVerifiedRoundAtomically(candidateRecord);
      if (!commitResult.ok) {
        return commitResult;
      }

      const updatedEntries = await backend.readTrustedEntries(scopePath);
      const resolvedEntry = rankLeaderboardRecords(updatedEntries).find(
        (entry) => entry.uid === verifiedToken.uid,
      );
      if (!resolvedEntry) {
        return {
          ok: false,
          code: 'BACKEND_UNAVAILABLE',
          message: '순위표 항목을 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.',
        };
      }
      return { ok: true, status: commitResult.status, entry: resolvedEntry };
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
  setFailNextCommit(shouldFail: boolean): void;
}

/**
 * 단위 테스트 전용 인메모리 LeaderboardBackend(테스트 더블).
 * 실제 Firebase Rules·인증 토큰·Firestore 트랜잭션 검증은 createFirebaseEmulatorLeaderboardBackend를 사용한다.
 */
export function createInMemoryLeaderboardBackend(
  tokenVerifier: TokenVerifier,
): InMemoryLeaderboardBackend {
  const rounds = new Map<string, ServerVerifiedRoundRecord>();
  const entriesByScope = new Map<string, Map<string, StoredLeaderboardRecord>>();
  const processedByScope = new Map<string, Map<string, string>>();
  let failNextCommit = false;

  return {
    seedTrustedRound(round) {
      rounds.set(round.roundId, round);
    },

    setFailNextCommit(shouldFail) {
      failNextCommit = shouldFail;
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

    async commitVerifiedRoundAtomically(candidate) {
      if (failNextCommit) {
        failNextCommit = false;
        return {
          ok: false,
          code: 'BACKEND_UNAVAILABLE',
          message: '일시적인 순위표 트랜잭션 커밋 오류가 발생했습니다.',
        };
      }

      let processedMap = processedByScope.get(candidate.scopePath);
      if (!processedMap) {
        processedMap = new Map();
        processedByScope.set(candidate.scopePath, processedMap);
      }

      let entriesMap = entriesByScope.get(candidate.scopePath);
      if (!entriesMap) {
        entriesMap = new Map();
        entriesByScope.set(candidate.scopePath, entriesMap);
      }

      const existingOwner = processedMap.get(candidate.roundId);
      if (existingOwner !== undefined) {
        if (existingOwner !== candidate.uid) {
          return {
            ok: false,
            code: 'FORBIDDEN_UID_MISMATCH',
            message: '다른 사용자가 이미 처리한 라운드 ID입니다.',
          };
        }
        const existingEntry = entriesMap.get(candidate.uid);
        if (!existingEntry) {
          return {
            ok: false,
            code: 'BACKEND_UNAVAILABLE',
            message: '기존 순위표 항목을 찾을 수 없습니다.',
          };
        }
        return { ok: true, status: 'duplicate', record: existingEntry };
      }

      const previous = entriesMap.get(candidate.uid);
      processedMap.set(candidate.roundId, candidate.uid);

      if (previous && candidate.bestStrokes >= previous.bestStrokes) {
        return { ok: true, status: 'not-improved', record: previous };
      }

      entriesMap.set(candidate.uid, candidate);
      return { ok: true, status: 'recorded', record: candidate };
    },

    async readTrustedEntries(scopePath) {
      const map = entriesByScope.get(scopePath);
      return map ? [...map.values()] : [];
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
