import type { CourseVersion, RulesetVersion } from './course';
import type { ShotInput } from './game';
import type { MultiplayerEvent, MultiplayerPayload } from './protocol';

/** Server-selected versions and the ordered hole IDs from the pinned course. */
export interface MatchDefinition {
  readonly matchId: string;
  readonly course: CourseVersion;
  readonly ruleset: RulesetVersion;
  readonly holeIds: readonly string[];
}

type MatchTurn = { readonly playerId: string } & (
  | { readonly stage: 'ready' | 'resolved' }
  | { readonly stage: 'awaiting-result'; readonly shotId: string }
);

export interface MatchState {
  readonly matchId: string;
  readonly course: CourseVersion;
  readonly ruleset: RulesetVersion;
  readonly playerIds: readonly string[];
  readonly holeIndex: number;
  readonly completedPlayerIds: readonly string[];
  readonly lastSequence: number;
  /** Null once the match has completed. */
  readonly turn: MatchTurn | null;
}

export interface MatchShotRequest {
  readonly schemaVersion: 1;
  readonly matchId: string;
  readonly eventId: string;
  readonly afterSequence: number;
  readonly shot: ShotInput;
}

export type MatchShotAccepted = MultiplayerEvent<Extract<MultiplayerPayload, { type: 'shot-accepted' }>>;

export interface MatchShotReceipts {
  readonly byEventId: MultiplayerEvent | null;
  readonly byShotId: MatchShotAccepted | null;
}

type MatchEventError =
  | 'unsupported-version'
  | 'wrong-match'
  | 'invalid-event'
  | 'invalid-sequence'
  | 'incompatible-match'
  | 'invalid-transition';

type MatchShotError =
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
  | 'wrong-hole';

type Rejected<Code> = { readonly ok: false; readonly code: Code };

type MatchEventResult = { readonly ok: true; readonly state: MatchState } | Rejected<MatchEventError>;

export type MatchShotDecision =
  | { readonly ok: true; readonly status: 'accepted' | 'duplicate'; readonly event: MatchShotAccepted }
  | Rejected<MatchShotError>;

function hasId(value: string): boolean {
  return value.length > 0 && value === value.trim();
}

function matchesVersion(expected: CourseVersion | RulesetVersion, actual: CourseVersion | RulesetVersion): boolean {
  return expected.id === actual.id && expected.version === actual.version;
}

function isValidShot(shot: ShotInput): boolean {
  return (
    hasId(shot.shotId) &&
    (shot.mode === 'stroke' || shot.mode === 'putt') &&
    Number.isFinite(shot.headingRad) &&
    Number.isFinite(shot.power) &&
    shot.power >= 0 &&
    shot.power <= 1
  );
}

function sameShot(first: ShotInput, second: ShotInput): boolean {
  return (
    first.shotId === second.shotId &&
    first.playerId === second.playerId &&
    first.holeId === second.holeId &&
    first.mode === second.mode &&
    first.headingRad === second.headingRad &&
    first.power === second.power
  );
}

/** The server has already authenticated actorId and loaded both receipts in its transaction. */
export function decideMatchShot(
  definition: MatchDefinition,
  state: MatchState,
  actorId: string,
  request: MatchShotRequest,
  receipts: MatchShotReceipts,
): MatchShotDecision {
  if (request.schemaVersion !== 1) return { ok: false, code: 'unsupported-version' };
  if (state.matchId !== definition.matchId || request.matchId !== state.matchId) {
    return { ok: false, code: 'wrong-match' };
  }
  if (!matchesCheckpoint(definition, state)) return { ok: false, code: 'incompatible-match' };
  if (!state.playerIds.includes(actorId)) return { ok: false, code: 'not-a-member' };
  if (request.shot.playerId !== actorId) return { ok: false, code: 'player-mismatch' };
  if (!hasId(request.eventId) || !isValidShot(request.shot)) {
    return { ok: false, code: 'invalid-shot' };
  }

  const { byEventId, byShotId } = receipts;
  if (byEventId || byShotId) {
    if (
      byEventId?.payload.type === 'shot-accepted' &&
      byShotId &&
      byEventId.matchId === request.matchId &&
      byShotId.matchId === request.matchId &&
      byEventId.eventId === request.eventId &&
      byShotId.eventId === request.eventId &&
      byEventId.sequence === byShotId.sequence &&
      sameShot(byEventId.payload.shot, request.shot) &&
      sameShot(byShotId.payload.shot, request.shot)
    ) {
      return { ok: true, status: 'duplicate', event: byShotId };
    }
    return { ok: false, code: 'id-conflict' };
  }

  if (!state.turn) return { ok: false, code: 'match-completed' };
  const sequence = state.lastSequence + 1;
  if (request.afterSequence !== state.lastSequence || !Number.isSafeInteger(sequence)) {
    return { ok: false, code: 'stale-sequence' };
  }
  if (state.turn.stage !== 'ready' || state.turn.playerId !== actorId) {
    return { ok: false, code: 'wrong-turn' };
  }
  if (request.shot.holeId !== definition.holeIds[state.holeIndex]) {
    return { ok: false, code: 'wrong-hole' };
  }
  return {
    ok: true,
    status: 'accepted',
    event: {
      schemaVersion: 1,
      matchId: request.matchId,
      eventId: request.eventId,
      sequence,
      payload: { type: 'shot-accepted', shot: { ...request.shot } },
    },
  };
}

function nextPlayer(state: MatchState, current: string): string | undefined {
  const start = state.playerIds.indexOf(current);
  for (let offset = 1; offset <= state.playerIds.length; offset += 1) {
    const player = state.playerIds[(start + offset) % state.playerIds.length];
    if (player !== undefined && !state.completedPlayerIds.includes(player)) return player;
  }
  return undefined;
}

/** Projects a single authoritative event. Persisted IDs are enforced by the event store. */
export function applyMatchEvent(
  definition: MatchDefinition,
  state: MatchState | null,
  event: MultiplayerEvent,
): MatchEventResult {
  if (event.schemaVersion !== 1) return { ok: false, code: 'unsupported-version' };
  if (event.matchId !== definition.matchId || (state && state.matchId !== definition.matchId)) {
    return { ok: false, code: 'wrong-match' };
  }
  if (!matchesCheckpoint(definition, state)) return { ok: false, code: 'incompatible-match' };
  if (!Number.isSafeInteger(event.sequence) || event.sequence !== (state?.lastSequence ?? 0) + 1) {
    return { ok: false, code: 'invalid-sequence' };
  }
  if (!hasId(event.eventId)) return { ok: false, code: 'invalid-event' };

  const { payload } = event;
  if (payload.type === 'match-started') {
    if (state) return { ok: false, code: 'invalid-transition' };
    if (!matchesVersion(definition.course, payload.course) || !matchesVersion(definition.ruleset, payload.ruleset)) {
      return { ok: false, code: 'incompatible-match' };
    }
    const [firstPlayer] = payload.playerIds;
    if (
      !firstPlayer ||
      !hasId(event.matchId) ||
      payload.playerIds.length < 2 ||
      payload.playerIds.length > 4 ||
      !payload.playerIds.every(hasId) ||
      new Set(payload.playerIds).size !== payload.playerIds.length ||
      definition.holeIds.length === 0 ||
      !definition.holeIds.every(hasId) ||
      new Set(definition.holeIds).size !== definition.holeIds.length
    ) {
      return { ok: false, code: 'invalid-event' };
    }
    return {
      ok: true,
      state: {
        matchId: event.matchId,
        course: { ...payload.course },
        ruleset: { ...payload.ruleset },
        playerIds: [...payload.playerIds],
        holeIndex: 0,
        completedPlayerIds: [],
        lastSequence: event.sequence,
        turn: { stage: 'ready', playerId: firstPlayer },
      },
    };
  }

  const turn = state?.turn;
  if (!state || !turn) return { ok: false, code: 'invalid-transition' };
  const next = { ...state, lastSequence: event.sequence };

  switch (payload.type) {
    case 'shot-accepted': {
      const { shot } = payload;
      if (
        turn.stage !== 'ready' || turn.playerId !== shot.playerId ||
        definition.holeIds[state.holeIndex] !== shot.holeId || !isValidShot(shot)
      ) {
        return { ok: false, code: 'invalid-transition' };
      }
      return { ok: true, state: { ...next, turn: { ...turn, stage: 'awaiting-result', shotId: shot.shotId } } };
    }
    case 'shot-resolved': {
      if (
        turn.stage !== 'awaiting-result' ||
        turn.shotId !== payload.result.shotId ||
        (payload.result.ball.phase !== 'at-rest' && payload.result.ball.phase !== 'holed')
      ) {
        return { ok: false, code: 'invalid-transition' };
      }
      const completedPlayerIds = payload.result.ball.phase === 'holed'
        ? [...state.completedPlayerIds, turn.playerId]
        : state.completedPlayerIds;
      return {
        ok: true,
        state: { ...next, completedPlayerIds, turn: { stage: 'resolved', playerId: turn.playerId } },
      };
    }
    case 'turn-changed': {
      if (turn.stage !== 'resolved' || nextPlayer(state, turn.playerId) !== payload.playerId) {
        return { ok: false, code: 'invalid-transition' };
      }
      return { ok: true, state: { ...next, turn: { stage: 'ready', playerId: payload.playerId } } };
    }
    case 'hole-changed': {
      const holeIndex = state.holeIndex + 1;
      const [firstPlayer] = state.playerIds;
      if (
        turn.stage !== 'resolved' || state.completedPlayerIds.length !== state.playerIds.length ||
        definition.holeIds[holeIndex] !== payload.holeId || !firstPlayer
      ) {
        return { ok: false, code: 'invalid-transition' };
      }
      return {
        ok: true,
        state: { ...next, holeIndex, completedPlayerIds: [], turn: { stage: 'ready', playerId: firstPlayer } },
      };
    }
    case 'match-completed': {
      if (
        turn.stage !== 'resolved' || state.completedPlayerIds.length !== state.playerIds.length ||
        state.holeIndex !== definition.holeIds.length - 1
      ) {
        return { ok: false, code: 'invalid-transition' };
      }
      return { ok: true, state: { ...next, turn: null } };
    }
    default:
      return { ok: false, code: 'invalid-event' };
  }
}

function matchesCheckpoint(definition: MatchDefinition, checkpoint: MatchState | null): boolean {
  return !checkpoint || (
    checkpoint.matchId === definition.matchId &&
    matchesVersion(definition.course, checkpoint.course) &&
    matchesVersion(definition.ruleset, checkpoint.ruleset)
  );
}

/** Apply a sorted suffix after the checkpoint, or a complete log from sequence 1. */
export function replayMatchEvents(
  definition: MatchDefinition,
  checkpoint: MatchState | null,
  events: readonly MultiplayerEvent[],
): { readonly ok: true; readonly state: MatchState | null } | Rejected<MatchEventError> {
  if (!matchesCheckpoint(definition, checkpoint)) return { ok: false, code: 'incompatible-match' };
  let state = checkpoint;
  for (const event of events) {
    const result = applyMatchEvent(definition, state, event);
    if (!result.ok) return result;
    state = result.state;
  }
  return { ok: true, state };
}
