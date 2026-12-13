import {
  applyMatchEvent,
  decideMatchShot,
  type MatchShotAccepted,
  type MatchShotReceipts,
  type MultiplayerEvent,
} from '@park-golf/contracts';
import {
  assertLocalEmulatorConfig,
  type LocalEmulatorConfig,
} from './emulatorConfig';
import { createFirebaseEmulatorAuthAdapter } from './firebaseEmulatorAdapter';
import {
  checkResolutionReceipts,
  computeNextServerFollowUpPayload,
  toMatchDefinition,
  type MatchBackend,
  type MatchLobbyStatus,
  type MatchPresenceRecord,
  type MatchRecord,
  type MatchResolutionResult,
  type MatchResult,
  type MatchShotSubmitResult,
} from './matchService';

type FetchLike = typeof fetch;

type FirestoreValue =
  | { readonly nullValue: null }
  | { readonly stringValue: string }
  | { readonly integerValue: string }
  | { readonly doubleValue: number }
  | { readonly booleanValue: boolean }
  | { readonly arrayValue: { readonly values?: readonly FirestoreValue[] } }
  | { readonly mapValue: { readonly fields?: Record<string, FirestoreValue> } };

interface FirestoreDocument {
  readonly name?: string;
  readonly fields?: Record<string, FirestoreValue>;
}

function toFirestoreValue(value: unknown): FirestoreValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof value === 'object') {
    return { mapValue: { fields: toFirestoreFields(value as Record<string, unknown>) } };
  }
  return { nullValue: null };
}

function toFirestoreFields(data: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      fields[key] = toFirestoreValue(value);
    }
  }
  return fields;
}

function fromFirestoreValue(value: FirestoreValue | undefined): unknown {
  if (!value || 'nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('arrayValue' in value) {
    return (value.arrayValue.values ?? []).map((item) => fromFirestoreValue(item));
  }
  if ('mapValue' in value) {
    return fromFirestoreFields(value.mapValue.fields ?? {});
  }
  return null;
}

function fromFirestoreFields(fields: Record<string, FirestoreValue>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    result[key] = fromFirestoreValue(value);
  }
  return result;
}

function padSequenceId(sequence: number): string {
  return String(sequence).padStart(8, '0');
}

/**
 * 로컬 Firebase Emulator Suite(Auth + Firestore + RTDB) 전용 온라인 매치 백엔드 (#30).
 * - 생성 시 assertLocalEmulatorConfig를 강제하여 프로덕션 접속을 원천 차단한다.
 * - 참가·시작·샷 수락·서버 결과 반영은 모두 Firestore Read-Write 트랜잭션(:beginTransaction → :batchGet → :commit)으로
 *   원자 처리하며, 예외 경로에서도 미커밋 트랜잭션을 반드시 :rollback 한다.
 * - 재접속 조회와 RTDB presence 접근은 사용자 idToken 클라이언트 경계로 실행되어 실제 firestore.rules / database.rules.json이
 *   비참가자 차단과 클라이언트 직접 쓰기 금지를 독립적으로 강제한다.
 */
export function createFirebaseEmulatorMatchBackend(
  config: LocalEmulatorConfig,
  fetchImpl: FetchLike = fetch,
): MatchBackend {
  assertLocalEmulatorConfig(config);
  const authAdapter = createFirebaseEmulatorAuthAdapter(config, fetchImpl);
  const firestoreBase = `http://${config.firestore.host}:${config.firestore.port}/v1/projects/${config.projectId}/databases/(default)/documents`;
  const documentNamePrefix = `projects/${config.projectId}/databases/(default)/documents`;
  const rtdbBase = `http://${config.database.host}:${config.database.port}`;
  const rtdbNs = `${config.projectId}-default-rtdb`;
  const MAX_TX_ATTEMPTS = 10;

  async function rollbackTransaction(transaction: string): Promise<void> {
    try {
      await fetchImpl(`${firestoreBase}:rollback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer owner',
        },
        body: JSON.stringify({ transaction }),
      });
    } catch {
      // 롤백 실패는 무시한다.
    }
  }

  async function runTransaction<T>(
    docPaths: readonly string[],
    body: (docs: Map<string, Record<string, unknown> | null>) =>
      | { readonly kind: 'done'; readonly result: T }
      | {
          readonly kind: 'commit';
          readonly writes: ReadonlyArray<{ readonly path: string; readonly data: Record<string, unknown> }>;
          readonly result: T;
        },
    onUnavailable: (message: string) => T,
  ): Promise<T> {
    const fullNames = docPaths.map((path) => `${documentNamePrefix}/${path}`);

    for (let attempt = 0; attempt < MAX_TX_ATTEMPTS; attempt += 1) {
      let transaction: string | null = null;
      let committed = false;

      try {
        const beginRes = await fetchImpl(`${firestoreBase}:beginTransaction`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer owner',
          },
          body: JSON.stringify({ options: { readWrite: {} } }),
        });
        if (!beginRes.ok) {
          return onUnavailable(`트랜잭션 시작 실패 (${beginRes.status}): ${await beginRes.text()}`);
        }
        const beginPayload = (await beginRes.json()) as { transaction?: string };
        if (!beginPayload.transaction) {
          return onUnavailable('Firestore 트랜잭션 토큰을 받지 못했습니다.');
        }
        transaction = beginPayload.transaction;

        const batchGetRes = await fetchImpl(`${firestoreBase}:batchGet`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer owner',
          },
          body: JSON.stringify({ documents: fullNames, transaction }),
        });
        if (batchGetRes.status === 409) continue;
        if (!batchGetRes.ok) {
          return onUnavailable(`트랜잭션 batchGet 실패 (${batchGetRes.status}): ${await batchGetRes.text()}`);
        }

        const batchItems = (await batchGetRes.json()) as Array<{
          readonly found?: FirestoreDocument;
          readonly missing?: string;
        }>;
        const docs = new Map<string, Record<string, unknown> | null>();
        for (let i = 0; i < docPaths.length; i += 1) {
          const path = docPaths[i]!;
          const fullName = fullNames[i]!;
          const found = batchItems.find((item) => item.found?.name === fullName)?.found;
          docs.set(path, found ? fromFirestoreFields(found.fields ?? {}) : null);
        }

        const action = body(docs);
        if (action.kind === 'done') {
          return action.result;
        }

        const commitRes = await fetchImpl(`${firestoreBase}:commit`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer owner',
          },
          body: JSON.stringify({
            transaction,
            writes: action.writes.map((w) => ({
              update: {
                name: `${documentNamePrefix}/${w.path}`,
                fields: toFirestoreFields(w.data),
              },
            })),
          }),
        });
        if (commitRes.status === 409) continue;
        if (!commitRes.ok) {
          return onUnavailable(`트랜잭션 커밋 실패 (${commitRes.status}): ${await commitRes.text()}`);
        }

        committed = true;
        return action.result;
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        return onUnavailable(`Firestore 트랜잭션 통신 오류: ${reason}`);
      } finally {
        if (transaction && !committed) {
          await rollbackTransaction(transaction);
        }
      }
    }

    return onUnavailable('동시 요청 경합으로 매치 트랜잭션 재시도 한도를 초과했습니다.');
  }

  async function syncRtdbMember(matchId: string, uid: string): Promise<void> {
    const url = `${rtdbBase}/matchMembers/${encodeURIComponent(matchId)}/${encodeURIComponent(uid)}.json?ns=${rtdbNs}`;
    const res = await fetchImpl(url, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer owner',
      },
      body: JSON.stringify(true),
    });
    if (!res.ok) {
      throw new Error(`RTDB matchMembers 동기화 실패 (${res.status}): ${await res.text()}`);
    }
  }

  return {
    async verifyIdToken(idToken) {
      const verified = await authAdapter.verifyIdToken(idToken);
      if (!verified.ok) return { ok: false, message: verified.message };
      return { ok: true, uid: verified.value.uid };
    },

    async createMatch(record) {
      const matchPath = `matches/${encodeURIComponent(record.matchId)}`;
      try {
        const res = await fetchImpl(`${firestoreBase}/${matchPath}?currentDocument.exists=false`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer owner',
          },
          body: JSON.stringify({
            fields: toFirestoreFields(record as unknown as Record<string, unknown>),
          }),
        });
        if (!res.ok) {
          return {
            ok: false,
            code: 'BACKEND_UNAVAILABLE',
            message: `매치 생성 실패 (${res.status}): ${await res.text()}`,
          };
        }
        await syncRtdbMember(record.matchId, record.hostUid);
        return { ok: true, value: record };
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        return { ok: false, code: 'BACKEND_UNAVAILABLE', message: `매치 생성 통신 오류: ${reason}` };
      }
    },

    async joinMatchAtomically(matchId, uid, inviteCode) {
      const matchPath = `matches/${encodeURIComponent(matchId)}`;
      const txResult = await runTransaction<MatchResult<MatchRecord>>(
        [matchPath],
        (docs) => {
          const raw = docs.get(matchPath) as MatchRecord | null;
          if (!raw) {
            return {
              kind: 'done',
              result: { ok: false, code: 'MATCH_NOT_FOUND', message: '매치를 찾을 수 없습니다.' },
            };
          }
          if (raw.inviteCode !== inviteCode) {
            return {
              kind: 'done',
              result: { ok: false, code: 'INVALID_INVITE_CODE', message: '초대 코드가 일치하지 않습니다.' },
            };
          }
          if (raw.memberUids.includes(uid)) {
            return { kind: 'done', result: { ok: true, value: raw } };
          }
          if (raw.status !== 'lobby') {
            return {
              kind: 'done',
              result: { ok: false, code: 'MATCH_ALREADY_STARTED', message: '이미 시작된 매치에는 참가할 수 없습니다.' },
            };
          }
          if (raw.memberUids.length >= 4) {
            return {
              kind: 'done',
              result: { ok: false, code: 'MATCH_FULL', message: '매치 정원(최대 4명)이 가득 찼습니다.' },
            };
          }

          const updated: MatchRecord = Object.freeze({
            ...raw,
            memberUids: [...raw.memberUids, uid],
          });
          return {
            kind: 'commit',
            writes: [{ path: matchPath, data: updated as unknown as Record<string, unknown> }],
            result: { ok: true, value: updated },
          };
        },
        (message) => ({ ok: false, code: 'BACKEND_UNAVAILABLE', message }),
      );

      if (txResult.ok) {
        try {
          await syncRtdbMember(matchId, uid);
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          return { ok: false, code: 'BACKEND_UNAVAILABLE', message: reason };
        }
      }
      return txResult;
    },

    async startMatchAtomically(matchId, actorUid, startEventId) {
      const encodedMatchId = encodeURIComponent(matchId);
      const matchPath = `matches/${encodedMatchId}`;
      const eventPath = `matches/${encodedMatchId}/events/${padSequenceId(1)}`;
      const receiptPath = `matches/${encodedMatchId}/eventReceipts/${encodeURIComponent(startEventId)}`;

      return runTransaction<MatchResult<{ readonly match: MatchRecord; readonly event: MultiplayerEvent }>>(
        [matchPath],
        (docs) => {
          const raw = docs.get(matchPath) as MatchRecord | null;
          if (!raw) {
            return {
              kind: 'done',
              result: { ok: false, code: 'MATCH_NOT_FOUND', message: '매치를 찾을 수 없습니다.' },
            };
          }
          if (raw.hostUid !== actorUid) {
            return {
              kind: 'done',
              result: { ok: false, code: 'NOT_HOST', message: '매치 방장만 경기를 시작할 수 있습니다.' },
            };
          }
          if (raw.status !== 'lobby') {
            return {
              kind: 'done',
              result: { ok: false, code: 'MATCH_ALREADY_STARTED', message: '이미 시작되었거나 종료된 매치입니다.' },
            };
          }
          if (raw.memberUids.length < 2) {
            return {
              kind: 'done',
              result: { ok: false, code: 'NOT_ENOUGH_PLAYERS', message: '매치를 시작하려면 최소 2명이 필요합니다.' },
            };
          }

          const definition = toMatchDefinition(raw);
          const startEvent: MultiplayerEvent = {
            schemaVersion: 1,
            matchId,
            eventId: startEventId,
            sequence: 1,
            payload: {
              type: 'match-started',
              playerIds: [...raw.memberUids],
              course: raw.course,
              ruleset: raw.ruleset,
            },
          };
          const applied = applyMatchEvent(definition, null, startEvent);
          if (!applied.ok) {
            return {
              kind: 'done',
              result: { ok: false, code: applied.code, message: `매치 시작 실패: ${applied.code}` },
            };
          }

          const updated: MatchRecord = Object.freeze({
            ...raw,
            status: 'in-progress',
            lastEventSequence: 1,
            state: applied.state,
          });
          return {
            kind: 'commit',
            writes: [
              { path: matchPath, data: updated as unknown as Record<string, unknown> },
              { path: eventPath, data: startEvent as unknown as Record<string, unknown> },
              { path: receiptPath, data: startEvent as unknown as Record<string, unknown> },
            ],
            result: { ok: true, value: { match: updated, event: startEvent } },
          };
        },
        (message) => ({ ok: false, code: 'BACKEND_UNAVAILABLE', message }),
      );
    },

    async submitShotAtomically(actorUid, request) {
      const encodedMatchId = encodeURIComponent(request.matchId);
      const matchPath = `matches/${encodedMatchId}`;
      const eventReceiptPath = `matches/${encodedMatchId}/eventReceipts/${encodeURIComponent(request.eventId)}`;
      const shotReceiptPath = `matches/${encodedMatchId}/shotReceipts/${encodeURIComponent(request.shot.shotId)}`;

      return runTransaction<MatchShotSubmitResult>(
        [matchPath, eventReceiptPath, shotReceiptPath],
        (docs) => {
          const raw = docs.get(matchPath) as MatchRecord | null;
          if (!raw) {
            return {
              kind: 'done',
              result: { ok: false, code: 'MATCH_NOT_FOUND', message: '매치를 찾을 수 없습니다.' },
            };
          }
          if (!raw.state) {
            return {
              kind: 'done',
              result: { ok: false, code: 'invalid-transition', message: '아직 시작되지 않은 매치입니다.' },
            };
          }

          const receipts: MatchShotReceipts = {
            byEventId: (docs.get(eventReceiptPath) as MultiplayerEvent | null) ?? null,
            byShotId: (docs.get(shotReceiptPath) as MatchShotAccepted | null) ?? null,
          };

          const definition = toMatchDefinition(raw);
          const decision = decideMatchShot(definition, raw.state, actorUid, request, receipts);
          if (!decision.ok) {
            return {
              kind: 'done',
              result: { ok: false, code: decision.code, message: `샷 수락 거부: ${decision.code}` },
            };
          }
          if (decision.status === 'duplicate') {
            return {
              kind: 'done',
              result: { ok: true, status: 'duplicate', event: decision.event, state: raw.state },
            };
          }

          const applied = applyMatchEvent(definition, raw.state, decision.event);
          if (!applied.ok) {
            return {
              kind: 'done',
              result: { ok: false, code: applied.code, message: `상태 전이 실패: ${applied.code}` },
            };
          }

          const updated: MatchRecord = Object.freeze({
            ...raw,
            lastEventSequence: applied.state.lastSequence,
            state: applied.state,
          });
          const eventPath = `matches/${encodedMatchId}/events/${padSequenceId(decision.event.sequence)}`;

          return {
            kind: 'commit',
            writes: [
              { path: matchPath, data: updated as unknown as Record<string, unknown> },
              { path: eventPath, data: decision.event as unknown as Record<string, unknown> },
              { path: eventReceiptPath, data: decision.event as unknown as Record<string, unknown> },
              { path: shotReceiptPath, data: decision.event as unknown as Record<string, unknown> },
            ],
            result: { ok: true, status: 'accepted', event: decision.event, state: applied.state },
          };
        },
        (message) => ({ ok: false, code: 'BACKEND_UNAVAILABLE', message }),
      );
    },

    async resolveShotAtomically(input) {
      const encodedMatchId = encodeURIComponent(input.matchId);
      const matchPath = `matches/${encodedMatchId}`;
      const resolvedReceiptPath = `matches/${encodedMatchId}/eventReceipts/${encodeURIComponent(input.eventId)}`;
      const followUpReceiptPath = `matches/${encodedMatchId}/eventReceipts/${encodeURIComponent(input.followUpEventId)}`;

      return runTransaction<MatchResult<MatchResolutionResult>>(
        [matchPath, resolvedReceiptPath, followUpReceiptPath],
        (docs) => {
          const raw = docs.get(matchPath) as MatchRecord | null;
          if (!raw || !raw.state) {
            return {
              kind: 'done',
              result: { ok: false, code: 'MATCH_NOT_FOUND', message: '진행 중인 매치를 찾을 수 없습니다.' },
            };
          }

          const receiptCheck = checkResolutionReceipts(
            input,
            (docs.get(resolvedReceiptPath) as MultiplayerEvent | null) ?? null,
            (docs.get(followUpReceiptPath) as MultiplayerEvent | null) ?? null,
          );
          if (receiptCheck.kind === 'conflict') {
            return {
              kind: 'done',
              result: {
                ok: false,
                code: 'id-conflict',
                message: '결과 또는 후속 이벤트 ID가 이미 다른 이벤트에 예약되어 있습니다.',
              },
            };
          }
          if (receiptCheck.kind === 'duplicate') {
            return {
              kind: 'done',
              result: {
                ok: true,
                value: {
                  events: receiptCheck.events,
                  state: raw.state,
                  status: raw.status,
                },
              },
            };
          }

          const definition = toMatchDefinition(raw);
          const resolvedEvent: MultiplayerEvent = {
            schemaVersion: 1,
            matchId: input.matchId,
            eventId: input.eventId,
            sequence: raw.state.lastSequence + 1,
            payload: { type: 'shot-resolved', result: input.result },
          };
          const afterResolved = applyMatchEvent(definition, raw.state, resolvedEvent);
          if (!afterResolved.ok) {
            return {
              kind: 'done',
              result: { ok: false, code: afterResolved.code, message: `샷 결과 반영 실패: ${afterResolved.code}` },
            };
          }

          const followUpPayload = computeNextServerFollowUpPayload(definition, afterResolved.state);
          if (!followUpPayload) {
            return {
              kind: 'done',
              result: { ok: false, code: 'invalid-transition', message: '후속 전환 이벤트를 생성할 수 없습니다.' },
            };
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
            return {
              kind: 'done',
              result: { ok: false, code: afterFollowUp.code, message: `후속 전환 실패: ${afterFollowUp.code}` },
            };
          }

          const nextStatus: MatchLobbyStatus =
            afterFollowUp.state.turn === null ? 'completed' : 'in-progress';
          const updated: MatchRecord = Object.freeze({
            ...raw,
            status: nextStatus,
            lastEventSequence: afterFollowUp.state.lastSequence,
            state: afterFollowUp.state,
          });

          const resolvedEventPath = `matches/${encodedMatchId}/events/${padSequenceId(resolvedEvent.sequence)}`;
          const followUpEventPath = `matches/${encodedMatchId}/events/${padSequenceId(followUpEvent.sequence)}`;

          return {
            kind: 'commit',
            writes: [
              { path: matchPath, data: updated as unknown as Record<string, unknown> },
              { path: resolvedEventPath, data: resolvedEvent as unknown as Record<string, unknown> },
              { path: resolvedReceiptPath, data: resolvedEvent as unknown as Record<string, unknown> },
              { path: followUpEventPath, data: followUpEvent as unknown as Record<string, unknown> },
              { path: followUpReceiptPath, data: followUpEvent as unknown as Record<string, unknown> },
            ],
            result: {
              ok: true,
              value: {
                events: [resolvedEvent, followUpEvent],
                state: afterFollowUp.state,
                status: nextStatus,
              },
            },
          };
        },
        (message) => ({ ok: false, code: 'BACKEND_UNAVAILABLE', message }),
      );
    },

    async readMatchAndEventsAsClient(idToken, matchId, afterSequence) {
      const encodedMatchId = encodeURIComponent(matchId);
      const matchRes = await fetchImpl(`${firestoreBase}/matches/${encodedMatchId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (matchRes.status === 401) {
        return { ok: false, code: 'AUTH_REQUIRED', message: '인증이 필요합니다.' };
      }
      if (matchRes.status === 403) {
        return {
          ok: false,
          code: 'NOT_A_MEMBER',
          message: 'Firestore Rules에 의해 비참가자의 매치 조회가 차단되었습니다.',
        };
      }
      if (matchRes.status === 404) {
        return { ok: false, code: 'MATCH_NOT_FOUND', message: '매치를 찾을 수 없습니다.' };
      }
      if (!matchRes.ok) {
        return {
          ok: false,
          code: 'BACKEND_UNAVAILABLE',
          message: `매치 조회 실패 (${matchRes.status}): ${await matchRes.text()}`,
        };
      }

      const matchDoc = (await matchRes.json()) as FirestoreDocument;
      const match = fromFirestoreFields(matchDoc.fields ?? {}) as unknown as MatchRecord;

      const allEvents: MultiplayerEvent[] = [];
      let pageToken: string | undefined;

      do {
        const query = pageToken
          ? `pageSize=500&pageToken=${encodeURIComponent(pageToken)}`
          : 'pageSize=500';
        const eventsRes = await fetchImpl(
          `${firestoreBase}/matches/${encodedMatchId}/events?${query}`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${idToken}` },
          },
        );
        if (eventsRes.status === 403) {
          return {
            ok: false,
            code: 'NOT_A_MEMBER',
            message: 'Firestore Rules에 의해 비참가자의 이벤트 조회가 차단되었습니다.',
          };
        }
        if (eventsRes.status === 404) {
          break;
        }
        if (!eventsRes.ok) {
          return {
            ok: false,
            code: 'BACKEND_UNAVAILABLE',
            message: `이벤트 조회 실패 (${eventsRes.status}): ${await eventsRes.text()}`,
          };
        }

        const payload = (await eventsRes.json()) as {
          documents?: readonly FirestoreDocument[];
          nextPageToken?: string;
        };
        for (const doc of payload.documents ?? []) {
          allEvents.push(fromFirestoreFields(doc.fields ?? {}) as unknown as MultiplayerEvent);
        }
        pageToken = payload.nextPageToken;
      } while (pageToken);

      const missed = allEvents
        .filter((event) => event.sequence > afterSequence)
        .sort((a, b) => a.sequence - b.sequence);

      return { ok: true, value: { match, events: missed } };
    },

    async updatePresenceAsClient(idToken, matchId, uid, presence) {
      const url = `${rtdbBase}/presence/${encodeURIComponent(matchId)}/${encodeURIComponent(uid)}.json?ns=${rtdbNs}&auth=${encodeURIComponent(idToken)}`;
      const res = await fetchImpl(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(presence),
      });
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          code: 'NOT_A_MEMBER',
          message: 'RTDB Rules에 의해 비참가자의 접속 상태 갱신이 차단되었습니다.',
        };
      }
      if (!res.ok) {
        return {
          ok: false,
          code: 'BACKEND_UNAVAILABLE',
          message: `접속 상태 갱신 실패 (${res.status}): ${await res.text()}`,
        };
      }
      return { ok: true, value: presence };
    },

    async readPresenceAsClient(idToken, matchId) {
      const url = `${rtdbBase}/presence/${encodeURIComponent(matchId)}.json?ns=${rtdbNs}&auth=${encodeURIComponent(idToken)}`;
      const res = await fetchImpl(url, { method: 'GET' });
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          code: 'NOT_A_MEMBER',
          message: 'RTDB Rules에 의해 비참가자의 접속 상태 조회가 차단되었습니다.',
        };
      }
      if (!res.ok) {
        return {
          ok: false,
          code: 'BACKEND_UNAVAILABLE',
          message: `접속 상태 조회 실패 (${res.status}): ${await res.text()}`,
        };
      }
      const data = (await res.json()) as Record<string, MatchPresenceRecord> | null;
      return { ok: true, value: data ?? {} };
    },

    async attemptClientDirectMatchWrite(idToken, matchId, payload) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      const res = await fetchImpl(`${firestoreBase}/matches/${encodeURIComponent(matchId)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ fields: toFirestoreFields(payload) }),
      });
      if (res.status === 401) {
        return { ok: false, code: 'AUTH_REQUIRED', message: '인증이 필요합니다.' };
      }
      if (res.status === 403) {
        return {
          ok: false,
          code: 'FORBIDDEN_CLIENT_WRITE',
          message: 'Firestore Rules에 의해 클라이언트 직접 매치 쓰기가 차단되었습니다.',
        };
      }
      throw new Error(`예상치 못한 클라이언트 매치 쓰기 응답: ${res.status}`);
    },
  };
}
