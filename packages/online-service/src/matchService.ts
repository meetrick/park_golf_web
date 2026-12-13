import {
  applyMatchEvent,
  decideMatchShot,
  replayMatchEvents,
  type CourseVersion,
  type MatchDefinition,
  type MatchShotAccepted,
  type MatchShotDecision,
  type MatchShotReceipts,
  type MatchShotRequest,
  type MatchState,
  type MultiplayerEvent,
  type MultiplayerPayload,
  type RulesetVersion,
  type ShotResult,
} from '@park-golf/contracts';
import type { TokenVerifier } from './authService';
import type { CourseHoleCatalog } from './leaderboardService';

export type MatchLobbyStatus = 'lobby' | 'in-progress' | 'completed';

export interface MatchRecord {
  readonly matchId: string;
  readonly inviteCode: string;
  readonly hostUid: string;
  readonly course: CourseVersion;
  readonly ruleset: RulesetVersion;
  readonly holeIds: readonly string[];
  readonly status: MatchLobbyStatus;
  readonly memberUids: readonly string[];
  readonly lastEventSequence: number;
  readonly state: MatchState | null;
  readonly createdAt: string;
}

export interface MatchPresenceRecord {
  readonly online: boolean;
  readonly lastSeen: number;
}

export type MatchServiceErrorCode =
  | 'AUTH_REQUIRED'
  | 'UNKNOWN_COURSE'
  | 'INVALID_MATCH_REQUEST'
  | 'MATCH_NOT_FOUND'
  | 'INVALID_INVITE_CODE'
  | 'MATCH_ALREADY_STARTED'
  | 'MATCH_FULL'
  | 'NOT_ENOUGH_PLAYERS'
  | 'NOT_HOST'
  | 'NOT_A_MEMBER'
  | 'FORBIDDEN_CLIENT_WRITE'
  | 'BACKEND_UNAVAILABLE'
  | 'unsupported-version'
  | 'wrong-match'
  | 'incompatible-match'
  | 'not-a-member'
  | 'player-mismatch'
  | 'invalid-shot'
  | 'id-conflict'
  | 'stale-sequence'
  | 'match-completed'
  | 'wrong-turn'
  | 'wrong-hole'
  | 'invalid-event'
  | 'invalid-sequence'
  | 'invalid-transition';

export type MatchResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly code: MatchServiceErrorCode; readonly message: string };

export type MatchShotSubmitResult =
  | {
      readonly ok: true;
      readonly status: 'accepted' | 'duplicate';
      readonly event: MatchShotAccepted;
      readonly state: MatchState;
    }
  | { readonly ok: false; readonly code: MatchServiceErrorCode; readonly message: string };

export interface MatchResolutionResult {
  readonly events: readonly MultiplayerEvent[];
  readonly state: MatchState;
  readonly status: MatchLobbyStatus;
}

export interface MatchReconnectResult {
  readonly definition: MatchDefinition;
  readonly events: readonly MultiplayerEvent[];
  readonly state: MatchState | null;
  readonly lastSequence: number;
}

export interface CreatePrivateMatchInput {
  readonly course: CourseVersion;
  readonly ruleset: RulesetVersion;
  readonly inviteCode?: string;
}

export interface JoinPrivateMatchInput {
  readonly matchId: string;
  readonly inviteCode: string;
}

export interface ResolveMatchShotInput {
  readonly matchId: string;
  readonly eventId: string;
  readonly followUpEventId: string;
  readonly result: ShotResult;
}

export interface ReconnectMatchInput {
  readonly matchId: string;
  readonly afterSequence: number;
  readonly checkpoint: MatchState | null;
}

export interface MatchBackend {
  verifyIdToken(
    idToken: string,
  ): Promise<{ readonly ok: true; readonly uid: string } | { readonly ok: false; readonly message: string }>;
  createMatch(record: MatchRecord): Promise<MatchResult<MatchRecord>>;
  joinMatchAtomically(
    matchId: string,
    uid: string,
    inviteCode: string,
  ): Promise<MatchResult<MatchRecord>>;
  startMatchAtomically(
    matchId: string,
    actorUid: string,
    startEventId: string,
  ): Promise<MatchResult<{ readonly match: MatchRecord; readonly event: MultiplayerEvent }>>;
  submitShotAtomically(
    actorUid: string,
    request: MatchShotRequest,
  ): Promise<MatchShotSubmitResult>;
  resolveShotAtomically(
    input: ResolveMatchShotInput,
  ): Promise<MatchResult<MatchResolutionResult>>;
  readMatchAndEventsAsClient(
    idToken: string,
    matchId: string,
    afterSequence: number,
  ): Promise<
    MatchResult<{
      readonly match: MatchRecord;
      readonly events: readonly MultiplayerEvent[];
    }>
  >;
  updatePresenceAsClient(
    idToken: string,
    matchId: string,
    uid: string,
    presence: MatchPresenceRecord,
  ): Promise<MatchResult<MatchPresenceRecord>>;
  readPresenceAsClient(
    idToken: string,
    matchId: string,
  ): Promise<MatchResult<Record<string, MatchPresenceRecord>>>;
  attemptClientDirectMatchWrite(
    idToken: string | null,
    matchId: string,
    payload: Record<string, unknown>,
  ): Promise<{
    readonly ok: false;
    readonly code: 'AUTH_REQUIRED' | 'FORBIDDEN_CLIENT_WRITE';
    readonly message: string;
  }>;
}

export interface OnlineMatchServiceOptions {
  readonly backend: MatchBackend;
  readonly courseCatalog: CourseHoleCatalog;
  readonly now?: () => string;
  readonly generateId?: (prefix: string) => string;
}

export interface OnlineMatchService {
  createPrivateMatch(
    idToken: string | null,
    input: CreatePrivateMatchInput,
  ): Promise<MatchResult<MatchRecord>>;
  joinPrivateMatch(
    idToken: string | null,
    input: JoinPrivateMatchInput,
  ): Promise<MatchResult<MatchRecord>>;
  startMatch(
    idToken: string | null,
    matchId: string,
  ): Promise<MatchResult<{ readonly match: MatchRecord; readonly event: MultiplayerEvent }>>;
  submitMatchShot(
    idToken: string | null,
    request: MatchShotRequest,
  ): Promise<MatchShotSubmitResult>;
  recordServerShotResolution(
    input: ResolveMatchShotInput,
  ): Promise<MatchResult<MatchResolutionResult>>;
  reconnectMatch(
    idToken: string | null,
    input: ReconnectMatchInput,
  ): Promise<MatchResult<MatchReconnectResult>>;
  updatePresence(
    idToken: string | null,
    matchId: string,
    presence: MatchPresenceRecord,
  ): Promise<MatchResult<MatchPresenceRecord>>;
  readPresence(
    idToken: string | null,
    matchId: string,
  ): Promise<MatchResult<Record<string, MatchPresenceRecord>>>;
}

const INVITE_CODE_PATTERN = /^[A-Z0-9]{4,12}$/;
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function toMatchDefinition(match: Pick<MatchRecord, 'matchId' | 'course' | 'ruleset' | 'holeIds'>): MatchDefinition {
  return {
    matchId: match.matchId,
    course: match.course,
    ruleset: match.ruleset,
    holeIds: match.holeIds,
  };
}

export function normalizeInviteCode(code: string): string | null {
  const normalized = code.trim().toUpperCase();
  return INVITE_CODE_PATTERN.test(normalized) ? normalized : null;
}

function generateDefaultInviteCode(): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    const idx = Math.floor(Math.random() * INVITE_ALPHABET.length);
    code += INVITE_ALPHABET[idx] ?? 'P';
  }
  return code;
}

export function sameShotResult(a: ShotResult, b: ShotResult): boolean {
  if (
    a.shotId !== b.shotId ||
    a.elapsedTicks !== b.elapsedTicks ||
    a.ball.phase !== b.ball.phase ||
    a.ball.positionM.x !== b.ball.positionM.x ||
    a.ball.positionM.y !== b.ball.positionM.y ||
    a.ball.positionM.z !== b.ball.positionM.z ||
    a.ball.velocityMps.x !== b.ball.velocityMps.x ||
    a.ball.velocityMps.y !== b.ball.velocityMps.y ||
    a.ball.velocityMps.z !== b.ball.velocityMps.z ||
    a.physicsEvents.length !== b.physicsEvents.length ||
    a.ruleEvents.length !== b.ruleEvents.length
  ) {
    return false;
  }
  for (let i = 0; i < a.physicsEvents.length; i += 1) {
    const p1 = a.physicsEvents[i]!;
    const p2 = b.physicsEvents[i]!;
    if (p1.tick !== p2.tick || p1.type !== p2.type) return false;
    if (p1.type === 'surface-changed' && p2.type === 'surface-changed' && p1.surface !== p2.surface) {
      return false;
    }
    if (p1.type === 'ball-collision' && p2.type === 'ball-collision' && p1.objectId !== p2.objectId) {
      return false;
    }
  }
  for (let i = 0; i < a.ruleEvents.length; i += 1) {
    const r1 = a.ruleEvents[i]!;
    const r2 = b.ruleEvents[i]!;
    if (r1.type !== r2.type) return false;
    if (r1.type === 'penalty-applied' && r2.type === 'penalty-applied') {
      if (r1.penalty.ruleId !== r2.penalty.ruleId || r1.penalty.strokes !== r2.penalty.strokes) {
        return false;
      }
    }
    if (r1.type === 'ball-relocated' && r2.type === 'ball-relocated') {
      if (
        r1.ruleId !== r2.ruleId ||
        r1.positionM.x !== r2.positionM.x ||
        r1.positionM.y !== r2.positionM.y ||
        r1.positionM.z !== r2.positionM.z
      ) {
        return false;
      }
    }
  }
  return true;
}

export type ResolutionReceiptCheck =
  | { readonly kind: 'proceed' }
  | { readonly kind: 'duplicate'; readonly events: readonly [MultiplayerEvent, MultiplayerEvent] }
  | { readonly kind: 'conflict' };

export function checkResolutionReceipts(
  input: ResolveMatchShotInput,
  existingResolved: MultiplayerEvent | null,
  existingFollowUp: MultiplayerEvent | null,
): ResolutionReceiptCheck {
  if (!existingResolved && !existingFollowUp) {
    return { kind: 'proceed' };
  }
  if (
    existingResolved &&
    existingFollowUp &&
    existingResolved.matchId === input.matchId &&
    existingResolved.eventId === input.eventId &&
    existingResolved.payload.type === 'shot-resolved' &&
    sameShotResult(existingResolved.payload.result, input.result) &&
    existingFollowUp.matchId === input.matchId &&
    existingFollowUp.eventId === input.followUpEventId &&
    existingFollowUp.sequence === existingResolved.sequence + 1 &&
    (existingFollowUp.payload.type === 'turn-changed' ||
      existingFollowUp.payload.type === 'hole-changed' ||
      existingFollowUp.payload.type === 'match-completed')
  ) {
    return { kind: 'duplicate', events: [existingResolved, existingFollowUp] };
  }
  return { kind: 'conflict' };
}

export function computeNextServerFollowUpPayload(
  definition: MatchDefinition,
  stateAfterResolution: MatchState,
): MultiplayerPayload | null {
  const { turn, playerIds, completedPlayerIds, holeIndex } = stateAfterResolution;
  if (!turn || turn.stage !== 'resolved') return null;

  if (completedPlayerIds.length === playerIds.length) {
    if (holeIndex === definition.holeIds.length - 1) {
      return { type: 'match-completed' };
    }
    const nextHoleId = definition.holeIds[holeIndex + 1];
    return nextHoleId ? { type: 'hole-changed', holeId: nextHoleId } : null;
  }

  const start = playerIds.indexOf(turn.playerId);
  for (let offset = 1; offset <= playerIds.length; offset += 1) {
    const candidate = playerIds[(start + offset) % playerIds.length];
    if (candidate && !completedPlayerIds.includes(candidate)) {
      return { type: 'turn-changed', playerId: candidate };
    }
  }
  return null;
}

/**
 * 비공개 온라인 매치 서비스 (#30).
 * - 인증된 사용자만 비공개 매치 생성·초대 참가·시작·샷 제출·재접속이 가능하다.
 * - 샷 수락·중복·충돌·타순 검증은 @park-golf/contracts(#28)의 decideMatchShot/applyMatchEvent/replayMatchEvents를
 *   백엔드 단일 트랜잭션 경계에서 호출하여 수행한다.
 */
export function createOnlineMatchService(
  options: OnlineMatchServiceOptions,
): OnlineMatchService {
  const { backend, courseCatalog } = options;
  const now = options.now ?? (() => new Date().toISOString());
  let idCounter = 1;
  const generateId =
    options.generateId ?? ((prefix: string) => `${prefix}-${Date.now()}-${idCounter++}`);

  async function requireAuthenticatedUid(
    idToken: string | null,
  ): Promise<MatchResult<string>> {
    if (!idToken || idToken.trim().length === 0) {
      return {
        ok: false,
        code: 'AUTH_REQUIRED',
        message: '온라인 매치는 로그인 후 이용할 수 있습니다.',
      };
    }
    const verified = await backend.verifyIdToken(idToken);
    if (!verified.ok) {
      return { ok: false, code: 'AUTH_REQUIRED', message: verified.message };
    }
    return { ok: true, value: verified.uid };
  }

  return {
    async createPrivateMatch(idToken, input) {
      const auth = await requireAuthenticatedUid(idToken);
      if (!auth.ok) return auth;

      const holeIds = courseCatalog.getExpectedHoleIds(input.course);
      if (!holeIds || holeIds.length === 0) {
        return {
          ok: false,
          code: 'UNKNOWN_COURSE',
          message: `신뢰 카탈로그에 등록되지 않은 코스입니다 (${input.course.id}@${input.course.version}).`,
        };
      }

      if (!input.ruleset.id.trim() || !input.ruleset.version.trim()) {
        return {
          ok: false,
          code: 'INVALID_MATCH_REQUEST',
          message: '규칙 ID와 버전이 필요합니다.',
        };
      }

      const inviteCode = input.inviteCode
        ? normalizeInviteCode(input.inviteCode)
        : generateDefaultInviteCode();
      if (!inviteCode) {
        return {
          ok: false,
          code: 'INVALID_INVITE_CODE',
          message: '초대 코드는 영문 대문자·숫자 4~12자여야 합니다.',
        };
      }

      const record: MatchRecord = Object.freeze({
        matchId: generateId('match'),
        inviteCode,
        hostUid: auth.value,
        course: { id: input.course.id, version: input.course.version },
        ruleset: { id: input.ruleset.id, version: input.ruleset.version },
        holeIds: [...holeIds],
        status: 'lobby',
        memberUids: [auth.value],
        lastEventSequence: 0,
        state: null,
        createdAt: now(),
      });

      return backend.createMatch(record);
    },

    async joinPrivateMatch(idToken, input) {
      const auth = await requireAuthenticatedUid(idToken);
      if (!auth.ok) return auth;

      const matchId = input.matchId.trim();
      const inviteCode = normalizeInviteCode(input.inviteCode);
      if (!matchId || !inviteCode) {
        return {
          ok: false,
          code: 'INVALID_INVITE_CODE',
          message: '유효한 매치 ID와 초대 코드가 필요합니다.',
        };
      }

      return backend.joinMatchAtomically(matchId, auth.value, inviteCode);
    },

    async startMatch(idToken, matchId) {
      const auth = await requireAuthenticatedUid(idToken);
      if (!auth.ok) return auth;

      const normalizedMatchId = matchId.trim();
      if (!normalizedMatchId) {
        return {
          ok: false,
          code: 'INVALID_MATCH_REQUEST',
          message: '매치 ID가 필요합니다.',
        };
      }

      return backend.startMatchAtomically(
        normalizedMatchId,
        auth.value,
        generateId('evt-start'),
      );
    },

    async submitMatchShot(idToken, request) {
      const auth = await requireAuthenticatedUid(idToken);
      if (!auth.ok) return auth;

      return backend.submitShotAtomically(auth.value, request);
    },

    async recordServerShotResolution(input) {
      if (!input.matchId.trim() || !input.eventId.trim() || !input.followUpEventId.trim()) {
        return {
          ok: false,
          code: 'INVALID_MATCH_REQUEST',
          message: '매치 ID와 서버 이벤트 ID가 필요합니다.',
        };
      }
      if (input.eventId === input.followUpEventId) {
        return {
          ok: false,
          code: 'INVALID_MATCH_REQUEST',
          message: '결과 이벤트 ID와 후속 전환 이벤트 ID는 서로 달라야 합니다.',
        };
      }
      return backend.resolveShotAtomically(input);
    },

    async reconnectMatch(idToken, input) {
      const auth = await requireAuthenticatedUid(idToken);
      if (!auth.ok) return auth;

      if (
        !input.matchId.trim() ||
        !Number.isInteger(input.afterSequence) ||
        input.afterSequence < 0
      ) {
        return {
          ok: false,
          code: 'INVALID_MATCH_REQUEST',
          message: '매치 ID와 0 이상의 정수 순번(afterSequence)이 필요합니다.',
        };
      }

      if (input.checkpoint === null) {
        if (input.afterSequence !== 0) {
          return {
            ok: false,
            code: 'invalid-sequence',
            message: '체크포인트 없이 재접속할 때는 afterSequence가 0이어야 합니다.',
          };
        }
      } else if (input.afterSequence !== input.checkpoint.lastSequence) {
        return {
          ok: false,
          code: 'invalid-sequence',
          message: 'afterSequence는 전달한 체크포인트의 lastSequence와 일치해야 합니다.',
        };
      }

      const fetched = await backend.readMatchAndEventsAsClient(
        idToken!,
        input.matchId.trim(),
        input.afterSequence,
      );
      if (!fetched.ok) return fetched;

      const { match, events } = fetched.value;
      if (!match.memberUids.includes(auth.value)) {
        return {
          ok: false,
          code: 'NOT_A_MEMBER',
          message: '매치 참가자만 재접속 이벤트를 조회할 수 있습니다.',
        };
      }

      if (input.afterSequence > match.lastEventSequence) {
        return {
          ok: false,
          code: 'invalid-sequence',
          message: `요청 순번(${input.afterSequence})이 서버 최신 순번(${match.lastEventSequence})을 초과했습니다.`,
        };
      }

      const definition = toMatchDefinition(match);
      const sortedEvents = [...events].sort((a, b) => a.sequence - b.sequence);
      const replayed = replayMatchEvents(definition, input.checkpoint, sortedEvents);
      if (!replayed.ok) {
        return {
          ok: false,
          code: replayed.code,
          message: `재접속 이벤트 재생 실패: ${replayed.code}`,
        };
      }

      const lastSequence =
        sortedEvents.length > 0
          ? sortedEvents[sortedEvents.length - 1]!.sequence
          : input.checkpoint?.lastSequence ?? input.afterSequence;

      return {
        ok: true,
        value: {
          definition,
          events: sortedEvents,
          state: replayed.state,
          lastSequence,
        },
      };
    },

    async updatePresence(idToken, matchId, presence) {
      const auth = await requireAuthenticatedUid(idToken);
      if (!auth.ok) return auth;
      if (typeof presence.online !== 'boolean' || !Number.isFinite(presence.lastSeen)) {
        return {
          ok: false,
          code: 'INVALID_MATCH_REQUEST',
          message: '접속 상태(online, lastSeen) 형식이 올바르지 않습니다.',
        };
      }
      return backend.updatePresenceAsClient(idToken!, matchId.trim(), auth.value, presence);
    },

    async readPresence(idToken, matchId) {
      const auth = await requireAuthenticatedUid(idToken);
      if (!auth.ok) return auth;
      return backend.readPresenceAsClient(idToken!, matchId.trim());
    },
  };
}

/**
 * 단위 테스트 전용 인메모리 MatchBackend(테스트 더블).
 * 실제 Firebase Rules·Firestore 트랜잭션·RTDB presence 검증은 createFirebaseEmulatorMatchBackend를 사용한다.
 */
export function createInMemoryMatchBackend(tokenVerifier: TokenVerifier): MatchBackend {
  const matches = new Map<string, MatchRecord>();
  const eventsByMatch = new Map<string, MultiplayerEvent[]>();
  const eventReceiptsByMatch = new Map<string, Map<string, MultiplayerEvent>>();
  const shotReceiptsByMatch = new Map<string, Map<string, MatchShotAccepted>>();
  const rtdbMembers = new Map<string, Set<string>>();
  const rtdbPresence = new Map<string, Map<string, MatchPresenceRecord>>();

  return {
    async verifyIdToken(idToken) {
      const verified = await tokenVerifier.verifyIdToken(idToken);
      if (!verified.ok) return { ok: false, message: verified.message };
      return { ok: true, uid: verified.value.uid };
    },

    async createMatch(record) {
      matches.set(record.matchId, record);
      eventsByMatch.set(record.matchId, []);
      eventReceiptsByMatch.set(record.matchId, new Map());
      shotReceiptsByMatch.set(record.matchId, new Map());
      rtdbMembers.set(record.matchId, new Set(record.memberUids));
      rtdbPresence.set(record.matchId, new Map());
      return { ok: true, value: record };
    },

    async joinMatchAtomically(matchId, uid, inviteCode) {
      const match = matches.get(matchId);
      if (!match) {
        return { ok: false, code: 'MATCH_NOT_FOUND', message: '매치를 찾을 수 없습니다.' };
      }
      if (match.inviteCode !== inviteCode) {
        return { ok: false, code: 'INVALID_INVITE_CODE', message: '초대 코드가 일치하지 않습니다.' };
      }
      if (match.memberUids.includes(uid)) {
        return { ok: true, value: match };
      }
      if (match.status !== 'lobby') {
        return { ok: false, code: 'MATCH_ALREADY_STARTED', message: '이미 시작된 매치에는 참가할 수 없습니다.' };
      }
      if (match.memberUids.length >= 4) {
        return { ok: false, code: 'MATCH_FULL', message: '매치 정원(최대 4명)이 가득 찼습니다.' };
      }

      const updated: MatchRecord = Object.freeze({
        ...match,
        memberUids: [...match.memberUids, uid],
      });
      matches.set(matchId, updated);
      rtdbMembers.get(matchId)?.add(uid);
      return { ok: true, value: updated };
    },

    async startMatchAtomically(matchId, actorUid, startEventId) {
      const match = matches.get(matchId);
      if (!match) {
        return { ok: false, code: 'MATCH_NOT_FOUND', message: '매치를 찾을 수 없습니다.' };
      }
      if (match.hostUid !== actorUid) {
        return { ok: false, code: 'NOT_HOST', message: '매치 방장만 경기를 시작할 수 있습니다.' };
      }
      if (match.status !== 'lobby') {
        return { ok: false, code: 'MATCH_ALREADY_STARTED', message: '이미 시작되었거나 종료된 매치입니다.' };
      }
      if (match.memberUids.length < 2) {
        return { ok: false, code: 'NOT_ENOUGH_PLAYERS', message: '매치를 시작하려면 최소 2명의 참가자가 필요합니다.' };
      }

      const definition = toMatchDefinition(match);
      const startEvent: MultiplayerEvent = {
        schemaVersion: 1,
        matchId,
        eventId: startEventId,
        sequence: 1,
        payload: {
          type: 'match-started',
          playerIds: [...match.memberUids],
          course: match.course,
          ruleset: match.ruleset,
        },
      };
      const applied = applyMatchEvent(definition, null, startEvent);
      if (!applied.ok) {
        return { ok: false, code: applied.code, message: `매치 시작 실패: ${applied.code}` };
      }

      const updated: MatchRecord = Object.freeze({
        ...match,
        status: 'in-progress',
        lastEventSequence: 1,
        state: applied.state,
      });
      matches.set(matchId, updated);
      eventsByMatch.get(matchId)!.push(startEvent);
      eventReceiptsByMatch.get(matchId)!.set(startEvent.eventId, startEvent);
      return { ok: true, value: { match: updated, event: startEvent } };
    },

    async submitShotAtomically(actorUid, request) {
      const match = matches.get(request.matchId);
      if (!match) {
        return { ok: false, code: 'MATCH_NOT_FOUND', message: '매치를 찾을 수 없습니다.' };
      }
      if (!match.state) {
        return { ok: false, code: 'invalid-transition', message: '아직 시작되지 않은 매치입니다.' };
      }

      const eventReceipts = eventReceiptsByMatch.get(request.matchId)!;
      const shotReceipts = shotReceiptsByMatch.get(request.matchId)!;
      const receipts: MatchShotReceipts = {
        byEventId: eventReceipts.get(request.eventId) ?? null,
        byShotId: shotReceipts.get(request.shot.shotId) ?? null,
      };

      const definition = toMatchDefinition(match);
      const decision: MatchShotDecision = decideMatchShot(
        definition,
        match.state,
        actorUid,
        request,
        receipts,
      );
      if (!decision.ok) {
        return { ok: false, code: decision.code, message: `샷 수락 거부: ${decision.code}` };
      }
      if (decision.status === 'duplicate') {
        return { ok: true, status: 'duplicate', event: decision.event, state: match.state };
      }

      const applied = applyMatchEvent(definition, match.state, decision.event);
      if (!applied.ok) {
        return { ok: false, code: applied.code, message: `상태 전이 실패: ${applied.code}` };
      }

      const updated: MatchRecord = Object.freeze({
        ...match,
        lastEventSequence: applied.state.lastSequence,
        state: applied.state,
      });
      matches.set(request.matchId, updated);
      eventsByMatch.get(request.matchId)!.push(decision.event);
      eventReceipts.set(decision.event.eventId, decision.event);
      shotReceipts.set(decision.event.payload.shot.shotId, decision.event);
      return { ok: true, status: 'accepted', event: decision.event, state: applied.state };
    },

    async resolveShotAtomically(input) {
      const match = matches.get(input.matchId);
      if (!match || !match.state) {
        return { ok: false, code: 'MATCH_NOT_FOUND', message: '진행 중인 매치를 찾을 수 없습니다.' };
      }

      const eventReceipts = eventReceiptsByMatch.get(input.matchId)!;
      const receiptCheck = checkResolutionReceipts(
        input,
        eventReceipts.get(input.eventId) ?? null,
        eventReceipts.get(input.followUpEventId) ?? null,
      );
      if (receiptCheck.kind === 'conflict') {
        return {
          ok: false,
          code: 'id-conflict',
          message: '결과 또는 후속 이벤트 ID가 이미 다른 이벤트에 예약되어 있습니다.',
        };
      }
      if (receiptCheck.kind === 'duplicate') {
        return {
          ok: true,
          value: {
            events: receiptCheck.events,
            state: match.state,
            status: match.status,
          },
        };
      }

      const definition = toMatchDefinition(match);
      const resolvedEvent: MultiplayerEvent = {
        schemaVersion: 1,
        matchId: input.matchId,
        eventId: input.eventId,
        sequence: match.state.lastSequence + 1,
        payload: { type: 'shot-resolved', result: input.result },
      };
      const afterResolved = applyMatchEvent(definition, match.state, resolvedEvent);
      if (!afterResolved.ok) {
        return { ok: false, code: afterResolved.code, message: `샷 결과 반영 실패: ${afterResolved.code}` };
      }

      const followUpPayload = computeNextServerFollowUpPayload(definition, afterResolved.state);
      if (!followUpPayload) {
        return { ok: false, code: 'invalid-transition', message: '다음 타순 또는 홀 전환을 계산할 수 없습니다.' };
      }

      const followUpEvent: MultiplayerEvent = {
        schemaVersion: 1,
        matchId: input.matchId,
        eventId: input.followUpEventId,
        sequence: afterResolved.state.lastSequence + 1,
        payload: followUpPayload,
      };
      const afterFollowUp = applyMatchEvent(definition, afterResolved.state, followUpEvent);
      if (!afterFollowUp.ok) {
        return { ok: false, code: afterFollowUp.code, message: `후속 전환 실패: ${afterFollowUp.code}` };
      }

      const nextStatus: MatchLobbyStatus = afterFollowUp.state.turn === null ? 'completed' : 'in-progress';
      const updated: MatchRecord = Object.freeze({
        ...match,
        status: nextStatus,
        lastEventSequence: afterFollowUp.state.lastSequence,
        state: afterFollowUp.state,
      });
      matches.set(input.matchId, updated);
      eventsByMatch.get(input.matchId)!.push(resolvedEvent, followUpEvent);
      eventReceipts.set(resolvedEvent.eventId, resolvedEvent);
      eventReceipts.set(followUpEvent.eventId, followUpEvent);

      return {
        ok: true,
        value: {
          events: [resolvedEvent, followUpEvent],
          state: afterFollowUp.state,
          status: nextStatus,
        },
      };
    },

    async readMatchAndEventsAsClient(idToken, matchId, afterSequence) {
      const verified = await tokenVerifier.verifyIdToken(idToken);
      if (!verified.ok) {
        return { ok: false, code: 'AUTH_REQUIRED', message: verified.message };
      }
      const match = matches.get(matchId);
      if (!match) {
        return { ok: false, code: 'MATCH_NOT_FOUND', message: '매치를 찾을 수 없습니다.' };
      }
      if (!match.memberUids.includes(verified.value.uid)) {
        return { ok: false, code: 'NOT_A_MEMBER', message: '비참가자는 매치 정보를 조회할 수 없습니다.' };
      }
      const events = (eventsByMatch.get(matchId) ?? []).filter(
        (event) => event.sequence > afterSequence,
      );
      return { ok: true, value: { match, events } };
    },

    async updatePresenceAsClient(idToken, matchId, uid, presence) {
      const verified = await tokenVerifier.verifyIdToken(idToken);
      if (!verified.ok) {
        return { ok: false, code: 'AUTH_REQUIRED', message: verified.message };
      }
      if (verified.value.uid !== uid || !rtdbMembers.get(matchId)?.has(uid)) {
        return { ok: false, code: 'NOT_A_MEMBER', message: '매치 참가자만 본인 접속 상태를 갱신할 수 있습니다.' };
      }
      rtdbPresence.get(matchId)?.set(uid, presence);
      return { ok: true, value: presence };
    },

    async readPresenceAsClient(idToken, matchId) {
      const verified = await tokenVerifier.verifyIdToken(idToken);
      if (!verified.ok) {
        return { ok: false, code: 'AUTH_REQUIRED', message: verified.message };
      }
      if (!rtdbMembers.get(matchId)?.has(verified.value.uid)) {
        return { ok: false, code: 'NOT_A_MEMBER', message: '매치 참가자만 접속 상태를 조회할 수 있습니다.' };
      }
      const map = rtdbPresence.get(matchId);
      return { ok: true, value: map ? Object.fromEntries(map.entries()) : {} };
    },

    async attemptClientDirectMatchWrite(idToken) {
      if (!idToken) {
        return { ok: false, code: 'AUTH_REQUIRED', message: '인증이 필요합니다.' };
      }
      return {
        ok: false,
        code: 'FORBIDDEN_CLIENT_WRITE',
        message: '클라이언트는 매치 문서에 직접 쓸 수 없습니다 (firestore.rules: allow write: if false).',
      };
    },
  };
}
