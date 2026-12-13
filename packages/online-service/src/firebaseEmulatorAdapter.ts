import type {
  AuthAdapter,
  AuthProviderKind,
  AuthResult,
  UserProfile,
} from './authService';
import {
  assertLocalEmulatorConfig,
  type LocalEmulatorConfig,
} from './emulatorConfig';
import type {
  AtomicRoundCommitResult,
  LeaderboardBackend,
  ServerVerifiedRoundRecord,
  StoredLeaderboardRecord,
} from './leaderboardService';

type FetchLike = typeof fetch;

type FirestoreValue =
  | { readonly stringValue: string }
  | { readonly integerValue: string }
  | { readonly booleanValue: boolean }
  | { readonly arrayValue: { readonly values?: readonly FirestoreValue[] } }
  | { readonly mapValue: { readonly fields?: Record<string, FirestoreValue> } };

interface FirestoreDocument {
  readonly name?: string;
  readonly fields?: Record<string, FirestoreValue>;
}

function toFirestoreValue(value: unknown): FirestoreValue {
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return { integerValue: String(Math.trunc(value)) };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map((item) => toFirestoreValue(item)) } };
  }
  if (value && typeof value === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) {
        fields[key] = toFirestoreValue(item);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: '' };
}

function fromFirestoreValue(value: FirestoreValue | undefined): unknown {
  if (!value) return undefined;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('arrayValue' in value) {
    return (value.arrayValue.values ?? []).map((item) => fromFirestoreValue(item));
  }
  if ('mapValue' in value) {
    return fromFirestoreFields(value.mapValue.fields ?? {});
  }
  return undefined;
}

function fromFirestoreFields(fields: Record<string, FirestoreValue>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    result[key] = fromFirestoreValue(value);
  }
  return result;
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

function buildAuthBaseUrl(config: LocalEmulatorConfig): string {
  return `http://${config.auth.host}:${config.auth.port}/identitytoolkit.googleapis.com/v1`;
}

function buildFirestoreBaseUrl(config: LocalEmulatorConfig): string {
  return `http://${config.firestore.host}:${config.firestore.port}/v1/projects/${config.projectId}/databases/(default)/documents`;
}

/**
 * 로컬 Firebase Auth Emulator(127.0.0.1:9099) 및 Firestore Emulator(127.0.0.1:8080)용 실제 어댑터.
 * 생성 시 assertLocalEmulatorConfig를 강제하여 프로덕션 Firebase 접속을 원천 차단한다.
 */
export function createFirebaseEmulatorAuthAdapter(
  config: LocalEmulatorConfig,
  fetchImpl: FetchLike = fetch,
): AuthAdapter {
  assertLocalEmulatorConfig(config);
  const authBase = buildAuthBaseUrl(config);
  const firestoreBase = buildFirestoreBaseUrl(config);

  return {
    async authenticate(request) {
      const endpoint =
        request.provider === 'anonymous'
          ? `${authBase}/accounts:signUp?key=fake-api-key`
          : request.createAccount
            ? `${authBase}/accounts:signUp?key=fake-api-key`
            : `${authBase}/accounts:signInWithPassword?key=fake-api-key`;

      const body =
        request.provider === 'anonymous'
          ? { returnSecureToken: true }
          : {
              email: request.email,
              password: request.password,
              returnSecureToken: true,
            };

      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        return {
          ok: false,
          code: 'AUTH_PROVIDER_ERROR',
          message: `Firebase Auth Emulator 인증 실패 (${res.status}): ${await res.text()}`,
        };
      }

      const payload = (await res.json()) as { localId?: string; idToken?: string };
      if (!payload.localId || !payload.idToken) {
        return {
          ok: false,
          code: 'AUTH_PROVIDER_ERROR',
          message: 'Firebase Auth Emulator 응답에 localId 또는 idToken이 없습니다.',
        };
      }

      return {
        ok: true,
        value: {
          uid: payload.localId,
          provider: request.provider,
          idToken: payload.idToken,
        },
      };
    },

    async verifyIdToken(idToken) {
      const res = await fetchImpl(`${authBase}/accounts:lookup?key=fake-api-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      if (!res.ok) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: `Firebase Auth Emulator 토큰 검증 실패 (${res.status})`,
        };
      }

      const payload = (await res.json()) as {
        users?: Array<{ localId?: string; email?: string }>;
      };
      const user = payload.users?.[0];
      if (!user?.localId) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: '토큰에 대응하는 인증 사용자를 찾을 수 없습니다.',
        };
      }

      const provider: AuthProviderKind = user.email ? 'email' : 'anonymous';
      return { ok: true, value: { uid: user.localId, provider } };
    },

    async readProfile(idToken, targetUid): Promise<AuthResult<UserProfile>> {
      const res = await fetchImpl(`${firestoreBase}/users/${encodeURIComponent(targetUid)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
      });

      if (res.status === 401) {
        return { ok: false, code: 'AUTH_REQUIRED', message: '인증 토큰이 필요합니다.' };
      }
      if (res.status === 403) {
        return {
          ok: false,
          code: 'FORBIDDEN_PROFILE_ACCESS',
          message: 'Firestore Rules에 의해 타 사용자 프로필 조회가 차단되었습니다.',
        };
      }
      if (res.status === 404) {
        return { ok: false, code: 'PROFILE_NOT_FOUND', message: '프로필 문서가 없습니다.' };
      }
      if (!res.ok) {
        return {
          ok: false,
          code: 'AUTH_PROVIDER_ERROR',
          message: `프로필 조회 실패 (${res.status}): ${await res.text()}`,
        };
      }

      const doc = (await res.json()) as FirestoreDocument;
      const raw = fromFirestoreFields(doc.fields ?? {});
      return {
        ok: true,
        value: Object.freeze({
          uid: targetUid,
          displayName: String(raw.displayName ?? ''),
          preferredLanguage: (raw.preferredLanguage === 'en' ? 'en' : 'ko'),
          accessibilityPreset:
            raw.accessibilityPreset === 'large-text' || raw.accessibilityPreset === 'high-contrast'
              ? raw.accessibilityPreset
              : 'default',
          createdAt: String(raw.createdAt ?? ''),
          updatedAt: String(raw.updatedAt ?? ''),
        }),
      };
    },

    async writeProfile(idToken, targetUid, profileData): Promise<AuthResult<UserProfile>> {
      const res = await fetchImpl(`${firestoreBase}/users/${encodeURIComponent(targetUid)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ fields: toFirestoreFields(profileData as Record<string, unknown>) }),
      });

      if (res.status === 401) {
        return { ok: false, code: 'AUTH_REQUIRED', message: '인증 토큰이 필요합니다.' };
      }
      if (res.status === 403) {
        return {
          ok: false,
          code: 'FORBIDDEN_PROFILE_ACCESS',
          message: 'Firestore Rules에 의해 프로필 쓰기가 차단되었습니다.',
        };
      }
      if (!res.ok) {
        return {
          ok: false,
          code: 'AUTH_PROVIDER_ERROR',
          message: `프로필 저장 실패 (${res.status}): ${await res.text()}`,
        };
      }

      return {
        ok: true,
        value: Object.freeze({ uid: targetUid, ...profileData }),
      };
    },
  };
}

export interface FirebaseEmulatorLeaderboardBackend extends LeaderboardBackend {
  seedTrustedRound(round: ServerVerifiedRoundRecord): Promise<void>;
}

function parseStoredEntry(doc: FirestoreDocument): StoredLeaderboardRecord {
  const raw = fromFirestoreFields(doc.fields ?? {});
  return Object.freeze({
    uid: String(raw.uid ?? ''),
    displayName: String(raw.displayName ?? ''),
    bestStrokes: Number(raw.bestStrokes ?? 0),
    strokeTotal: Number(raw.strokeTotal ?? 0),
    penaltyTotal: Number(raw.penaltyTotal ?? 0),
    roundId: String(raw.roundId ?? ''),
    achievedAt: String(raw.achievedAt ?? ''),
    scopePath: String(raw.scopePath ?? ''),
    entryPath: String(raw.entryPath ?? ''),
  });
}

/**
 * 로컬 Firebase Emulator(Auth + Firestore) 전용 순위표 백엔드.
 * - 서버 검증 경로(/rounds, 순위표 쓰기)는 에뮬레이터 신뢰 권한(Bearer owner)으로만 실행
 * - 클라이언트 조회·직접 쓰기 시도는 사용자 idToken으로 실행되어 firestore.rules가 독립적으로 강제
 */
export function createFirebaseEmulatorLeaderboardBackend(
  config: LocalEmulatorConfig,
  fetchImpl: FetchLike = fetch,
): FirebaseEmulatorLeaderboardBackend {
  assertLocalEmulatorConfig(config);
  const authAdapter = createFirebaseEmulatorAuthAdapter(config, fetchImpl);
  const firestoreBase = buildFirestoreBaseUrl(config);
  const documentNamePrefix = `projects/${config.projectId}/databases/(default)/documents`;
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
      // 롤백 실패는 무시하고 원래 오류를 우선 반환한다.
    }
  }

  return {
    async seedTrustedRound(round) {
      const res = await fetchImpl(
        `${firestoreBase}/rounds/${encodeURIComponent(round.roundId)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer owner',
          },
          body: JSON.stringify({
            fields: toFirestoreFields(round as unknown as Record<string, unknown>),
          }),
        },
      );
      if (!res.ok) {
        throw new Error(`신뢰 라운드 시드 저장 실패 (${res.status}): ${await res.text()}`);
      }
    },

    async verifyIdToken(idToken) {
      const verified = await authAdapter.verifyIdToken(idToken);
      if (!verified.ok) {
        return { ok: false, message: verified.message };
      }
      return { ok: true, uid: verified.value.uid };
    },

    async getTrustedRound(roundId) {
      const res = await fetchImpl(
        `${firestoreBase}/rounds/${encodeURIComponent(roundId)}`,
        {
          method: 'GET',
          headers: { Authorization: 'Bearer owner' },
        },
      );
      if (res.status === 404) return null;
      if (!res.ok) {
        throw new Error(`신뢰 라운드 조회 실패 (${res.status}): ${await res.text()}`);
      }
      const doc = (await res.json()) as FirestoreDocument;
      return fromFirestoreFields(doc.fields ?? {}) as unknown as ServerVerifiedRoundRecord;
    },

    async commitVerifiedRoundAtomically(candidate): Promise<AtomicRoundCommitResult> {
      const processedPath = `${candidate.scopePath}/processedRounds/${encodeURIComponent(candidate.roundId)}`;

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
            return {
              ok: false,
              code: 'BACKEND_UNAVAILABLE',
              message: `Firestore 트랜잭션 시작 실패 (${beginRes.status}): ${await beginRes.text()}`,
            };
          }

          const beginPayload = (await beginRes.json()) as { transaction?: string };
          if (!beginPayload.transaction) {
            return {
              ok: false,
              code: 'BACKEND_UNAVAILABLE',
              message: 'Firestore 트랜잭션 토큰을 받지 못했습니다.',
            };
          }
          transaction = beginPayload.transaction;

          const processedDocName = `${documentNamePrefix}/${processedPath}`;
          const entryDocName = `${documentNamePrefix}/${candidate.entryPath}`;

          const batchGetRes = await fetchImpl(`${firestoreBase}:batchGet`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: 'Bearer owner',
            },
            body: JSON.stringify({
              documents: [processedDocName, entryDocName],
              transaction,
            }),
          });

          if (batchGetRes.status === 409) {
            continue;
          }
          if (!batchGetRes.ok) {
            return {
              ok: false,
              code: 'BACKEND_UNAVAILABLE',
              message: `트랜잭션 batchGet 조회 실패 (${batchGetRes.status}): ${await batchGetRes.text()}`,
            };
          }

          const batchResults = (await batchGetRes.json()) as Array<{
            readonly found?: FirestoreDocument;
            readonly missing?: string;
          }>;
          const processedDoc =
            batchResults.find((item) => item.found?.name === processedDocName)?.found ?? null;
          const entryDoc =
            batchResults.find((item) => item.found?.name === entryDocName)?.found ?? null;
          const existingEntry = entryDoc ? parseStoredEntry(entryDoc) : null;

          if (processedDoc) {
            const processedRaw = fromFirestoreFields(processedDoc.fields ?? {});
            const processedOwner = typeof processedRaw.uid === 'string' ? processedRaw.uid : null;

            if (processedOwner !== candidate.uid) {
              return {
                ok: false,
                code: 'FORBIDDEN_UID_MISMATCH',
                message: '다른 사용자가 이미 처리한 라운드 ID입니다.',
              };
            }
            if (!existingEntry) {
              return {
                ok: false,
                code: 'BACKEND_UNAVAILABLE',
                message: '기존 순위표 항목이 누락되었습니다.',
              };
            }
            return { ok: true, status: 'duplicate', record: existingEntry };
          }

          const shouldUpdateEntry =
            !existingEntry || candidate.bestStrokes < existingEntry.bestStrokes;

          const writes: Array<{
            readonly update: {
              readonly name: string;
              readonly fields: Record<string, FirestoreValue>;
            };
          }> = [
            {
              update: {
                name: `${documentNamePrefix}/${processedPath}`,
                fields: toFirestoreFields({ uid: candidate.uid, roundId: candidate.roundId }),
              },
            },
          ];

          if (shouldUpdateEntry) {
            writes.push({
              update: {
                name: `${documentNamePrefix}/${candidate.entryPath}`,
                fields: toFirestoreFields(candidate as unknown as Record<string, unknown>),
              },
            });
          }

          const commitRes = await fetchImpl(`${firestoreBase}:commit`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: 'Bearer owner',
            },
            body: JSON.stringify({ transaction, writes }),
          });

          if (commitRes.status === 409) {
            continue;
          }
          if (!commitRes.ok) {
            return {
              ok: false,
              code: 'BACKEND_UNAVAILABLE',
              message: `Firestore 트랜잭션 커밋 실패 (${commitRes.status}): ${await commitRes.text()}`,
            };
          }

          committed = true;
          return {
            ok: true,
            status: shouldUpdateEntry ? 'recorded' : 'not-improved',
            record: shouldUpdateEntry ? candidate : existingEntry!,
          };
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          return {
            ok: false,
            code: 'BACKEND_UNAVAILABLE',
            message: `Firestore 트랜잭션 통신 오류: ${reason}`,
          };
        } finally {
          if (transaction && !committed) {
            await rollbackTransaction(transaction);
          }
        }
      }

      return {
        ok: false,
        code: 'BACKEND_UNAVAILABLE',
        message: '동시 요청 경합으로 순위표 트랜잭션이 재시도 한도를 초과했습니다.',
      };
    },

    async readTrustedEntries(scopePath) {
      const res = await fetchImpl(`${firestoreBase}/${scopePath}/entries`, {
        method: 'GET',
        headers: { Authorization: 'Bearer owner' },
      });
      if (res.status === 404) return [];
      if (!res.ok) {
        throw new Error(`신뢰 순위표 조회 실패 (${res.status}): ${await res.text()}`);
      }
      const payload = (await res.json()) as { documents?: readonly FirestoreDocument[] };
      return (payload.documents ?? []).map(parseStoredEntry);
    },

    async listEntriesAsClient(idToken, scopePath) {
      const headers: Record<string, string> = {};
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
      const res = await fetchImpl(`${firestoreBase}/${scopePath}/entries`, {
        method: 'GET',
        headers,
      });
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: 'Firestore Rules에 의해 비로그인 순위표 조회가 차단되었습니다.',
        };
      }
      if (res.status === 404) {
        return { ok: true, entries: [] };
      }
      if (!res.ok) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: `순위표 조회 실패 (${res.status}): ${await res.text()}`,
        };
      }
      const payload = (await res.json()) as { documents?: readonly FirestoreDocument[] };
      return { ok: true, entries: (payload.documents ?? []).map(parseStoredEntry) };
    },

    async attemptClientDirectWrite(idToken, entryPath, record) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
      const res = await fetchImpl(`${firestoreBase}/${entryPath}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          fields: toFirestoreFields(record as unknown as Record<string, unknown>),
        }),
      });
      if (res.status === 401) {
        return { ok: false, code: 'AUTH_REQUIRED', message: '인증이 필요합니다.' };
      }
      if (res.status === 403) {
        return {
          ok: false,
          code: 'FORBIDDEN_CLIENT_WRITE',
          message: 'Firestore Rules에 의해 클라이언트 직접 순위표 쓰기가 차단되었습니다.',
        };
      }
      throw new Error(`예상치 못한 클라이언트 쓰기 응답: ${res.status}`);
    },
  };
}
