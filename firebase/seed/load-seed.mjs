#!/usr/bin/env node
/**
 * 로컬 Firebase Emulator(demo-park-golf-web, 127.0.0.1) 전용 초기 시드 적재 스크립트.
 * - Auth Emulator에 데모 이메일 계정을 멱등 등록하여 실제 로그인 테스트가 가능하게 합니다.
 * - 기존 users/{uid} 프로필이 이미 존재하면 덮어쓰지 않고 보존합니다.
 * - processedRounds 원장과 순위표 entries/{uid}는 단일 Firestore 트랜잭션으로 커밋하며,
 *   사용자의 기존 최고 기록(더 낮은 타수)이 있으면 그대로 보존합니다.
 * - 프로덕션 호스트나 demo- 접두사 없는 프로젝트로의 접속을 원천 차단합니다.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost']);
const SEED_PATH = resolve(import.meta.dirname, 'initial-seed.json');

const projectId = process.env.FIREBASE_EMULATOR_PROJECT_ID ?? 'demo-park-golf-web';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const databaseHost = process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? '127.0.0.1:9000';

function assertLoopbackHostPort(label, hostPort) {
  const [host, portStr] = hostPort.split(':');
  const port = Number(portStr);
  if (
    !host ||
    !LOOPBACK_HOSTS.has(host.toLowerCase()) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error(`${label} 주소(${hostPort})는 루프백(127.0.0.1/localhost)만 허용합니다.`);
  }
}

if (!projectId.startsWith('demo-') || projectId.length <= 5) {
  throw new Error(`로컬 시드 적재는 demo- 프로젝트만 허용합니다: ${projectId}`);
}
assertLoopbackHostPort('Auth Emulator', authHost);
assertLoopbackHostPort('Firestore Emulator', firestoreHost);
assertLoopbackHostPort('Database Emulator', databaseHost);

const firestoreBase = `http://${firestoreHost}/v1/projects/${projectId}/databases/(default)/documents`;
const documentNamePrefix = `projects/${projectId}/databases/(default)/documents`;

function encodeSegment(value) {
  const trimmed = String(value).trim();
  if (!trimmed) {
    throw new Error('경로 세그먼트는 비어 있을 수 없습니다.');
  }
  return encodeURIComponent(trimmed);
}

function toFirestoreValue(value) {
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') return { integerValue: String(Math.trunc(value)) };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map((item) => toFirestoreValue(item)) } };
  }
  if (value && typeof value === 'object') {
    return { mapValue: { fields: toFirestoreFields(value) } };
  }
  return { stringValue: '' };
}

function toFirestoreFields(obj) {
  const fields = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      fields[key] = toFirestoreValue(value);
    }
  }
  return fields;
}

function fromFirestoreNumber(field) {
  if (!field) return null;
  if ('integerValue' in field) return Number(field.integerValue);
  if ('doubleValue' in field) return Number(field.doubleValue);
  return null;
}

async function ensureAuthEmulatorUser(email, password) {
  const baseUrl = `http://${authHost}/identitytoolkit.googleapis.com/v1`;
  const signUpRes = await fetch(`${baseUrl}/accounts:signUp?key=fake-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });

  if (signUpRes.ok) {
    const payload = await signUpRes.json();
    return payload.localId;
  }

  // 이미 등록된 데모 계정은 로그인으로 기존 localId를 멱등 조회한다.
  const signInRes = await fetch(`${baseUrl}/accounts:signInWithPassword?key=fake-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  if (!signInRes.ok) {
    throw new Error(
      `Auth Emulator 계정 준비 실패 (${email}): ${signInRes.status} ${await signInRes.text()}`,
    );
  }
  const payload = await signInRes.json();
  return payload.localId;
}

async function putFirestoreDoc(docPath, data) {
  const url = `${firestoreBase}/${docPath}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer owner',
    },
    body: JSON.stringify({ fields: toFirestoreFields(data) }),
  });
  if (!res.ok) {
    throw new Error(`Firestore 시드 적재 실패 (${docPath}): ${res.status} ${await res.text()}`);
  }
}

/**
 * 문서가 없을 때만 초기 프로필을 생성하여, 사용자가 변경한 프로필 설정을 재적재 시 보존한다.
 */
async function createFirestoreDocIfMissing(docPath, data) {
  const url = `${firestoreBase}/${docPath}?currentDocument.exists=false`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer owner',
    },
    body: JSON.stringify({ fields: toFirestoreFields(data) }),
  });
  if (res.ok) return 'created';
  if (res.status === 409 || res.status === 400) {
    const text = await res.text();
    if (text.includes('ALREADY_EXISTS') || text.includes('already exists')) {
      return 'preserved';
    }
    throw new Error(`Firestore 시드 생성 실패 (${docPath}): ${res.status} ${text}`);
  }
  throw new Error(`Firestore 시드 생성 실패 (${docPath}): ${res.status} ${await res.text()}`);
}

async function rollbackTransaction(transaction) {
  try {
    await fetch(`${firestoreBase}:rollback`, {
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

/**
 * processedRounds 원장과 순위표 entries/{uid}를 단일 Firestore Read-Write 트랜잭션으로 적재한다.
 * 이미 처리된 라운드이거나 사용자의 기존 최고 기록이 더 우수하면 기존 순위표 기록을 보존한다.
 */
async function commitSeedLeaderboardAtomically(scopePath, entryPath, entryRecord) {
  const processedPath = `${scopePath}/processedRounds/${encodeSegment(entryRecord.roundId)}`;
  const processedDocName = `${documentNamePrefix}/${processedPath}`;
  const entryDocName = `${documentNamePrefix}/${entryPath}`;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    let transaction = null;
    let committed = false;

    try {
      const beginRes = await fetch(`${firestoreBase}:beginTransaction`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer owner',
        },
        body: JSON.stringify({ options: { readWrite: {} } }),
      });
      if (!beginRes.ok) {
        throw new Error(`시드 트랜잭션 시작 실패: ${beginRes.status} ${await beginRes.text()}`);
      }
      const beginPayload = await beginRes.json();
      transaction = beginPayload.transaction;

      const batchGetRes = await fetch(`${firestoreBase}:batchGet`, {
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
      if (batchGetRes.status === 409) continue;
      if (!batchGetRes.ok) {
        throw new Error(`시드 트랜잭션 조회 실패: ${batchGetRes.status} ${await batchGetRes.text()}`);
      }

      const batchResults = await batchGetRes.json();
      const processedDoc = batchResults.find((item) => item.found?.name === processedDocName)?.found ?? null;
      const entryDoc = batchResults.find((item) => item.found?.name === entryDocName)?.found ?? null;

      if (processedDoc) {
        return 'duplicate';
      }

      const existingBest = fromFirestoreNumber(entryDoc?.fields?.bestStrokes);
      const shouldUpdateEntry = existingBest === null || entryRecord.bestStrokes < existingBest;

      const writes = [
        {
          update: {
            name: processedDocName,
            fields: toFirestoreFields({ uid: entryRecord.uid, roundId: entryRecord.roundId }),
          },
        },
      ];
      if (shouldUpdateEntry) {
        writes.push({
          update: {
            name: entryDocName,
            fields: toFirestoreFields(entryRecord),
          },
        });
      }

      const commitRes = await fetch(`${firestoreBase}:commit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer owner',
        },
        body: JSON.stringify({ transaction, writes }),
      });
      if (commitRes.status === 409) continue;
      if (!commitRes.ok) {
        throw new Error(`시드 트랜잭션 커밋 실패: ${commitRes.status} ${await commitRes.text()}`);
      }

      committed = true;
      return shouldUpdateEntry ? 'recorded' : 'preserved-better';
    } finally {
      if (transaction && !committed) {
        await rollbackTransaction(transaction);
      }
    }
  }

  throw new Error(`시드 순위표 트랜잭션 재시도 한도 초과 (${entryRecord.roundId})`);
}

async function putRtdbPath(path, data) {
  const url = `http://${databaseHost}/${path}.json?ns=${projectId}-default-rtdb`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer owner',
    },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    throw new Error(`RTDB 시드 적재 실패 (${path}): ${res.status} ${await res.text()}`);
  }
}

function buildScopePath(course, ruleset) {
  return [
    'leaderboards',
    encodeSegment(course.id),
    'courseVersions',
    encodeSegment(course.version),
    'rulesets',
    encodeSegment(ruleset.id),
    'rulesetVersions',
    encodeSegment(ruleset.version),
  ].join('/');
}

const seed = JSON.parse(readFileSync(SEED_PATH, 'utf8'));
if (seed.projectId !== projectId) {
  throw new Error(`시드 파일 프로젝트(${seed.projectId})와 대상(${projectId})이 일치하지 않습니다.`);
}

// 1. Auth Emulator 계정 등록 및 기존 프로필 보존하며 users/{uid} 초기 적재
const userBySeedKey = new Map();
for (const user of seed.users) {
  const uid = await ensureAuthEmulatorUser(user.email, user.password);
  userBySeedKey.set(user.seedKey, { ...user, uid });

  // firestore.rules isValidUserProfile 허용 5개 필드만 정확히 기록하며 기존 프로필은 덮어쓰지 않는다.
  await createFirestoreDocIfMissing(`users/${encodeSegment(uid)}`, {
    displayName: user.displayName,
    preferredLanguage: user.preferredLanguage,
    accessibilityPreset: user.accessibilityPreset,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  });
}

// 2. 신뢰 /rounds/{roundId} + 단일 트랜잭션 순위표·processedRounds 적재(기존 최고 기록 보존)
let leaderboardEntriesProcessed = 0;
for (const round of seed.rounds) {
  const owner = userBySeedKey.get(round.userSeedKey);
  if (!owner) {
    throw new Error(`라운드(${round.roundId})의 사용자 시드 키를 찾을 수 없습니다: ${round.userSeedKey}`);
  }

  const strokeTotal = round.holes.reduce((sum, hole) => sum + hole.strokes, 0);
  const penaltyTotal = round.holes.reduce(
    (sum, hole) => sum + hole.penalties.reduce((pSum, penalty) => pSum + penalty.strokes, 0),
    0,
  );
  const bestStrokes = strokeTotal + penaltyTotal;

  const roundRecord = {
    roundId: round.roundId,
    uid: owner.uid,
    displayName: owner.displayName,
    course: round.course,
    ruleset: round.ruleset,
    scorecard: {
      playerId: owner.uid,
      holes: round.holes,
    },
    submittedAt: round.submittedAt,
    verification: {
      status: 'verified',
      verifiedBy: round.verifiedBy,
      verifiedAt: round.verifiedAt,
    },
  };
  await putFirestoreDoc(`rounds/${encodeSegment(round.roundId)}`, roundRecord);

  const scopePath = buildScopePath(round.course, round.ruleset);
  const entryPath = `${scopePath}/entries/${encodeSegment(owner.uid)}`;
  await commitSeedLeaderboardAtomically(scopePath, entryPath, {
    uid: owner.uid,
    displayName: owner.displayName,
    bestStrokes,
    strokeTotal,
    penaltyTotal,
    roundId: round.roundId,
    achievedAt: round.submittedAt,
    scopePath,
    entryPath,
  });
  leaderboardEntriesProcessed += 1;
}

// 3. 매치 및 RTDB matchMembers 적재 (실제 Auth Emulator UID 사용)
const rtdbMatchMembers = {};
for (const match of seed.matches) {
  const host = userBySeedKey.get(match.hostSeedKey);
  if (!host) {
    throw new Error(`매치(${match.matchId})의 호스트 시드 키를 찾을 수 없습니다: ${match.hostSeedKey}`);
  }
  const memberUids = match.memberSeedKeys.map((key) => {
    const member = userBySeedKey.get(key);
    if (!member) {
      throw new Error(`매치(${match.matchId})의 멤버 시드 키를 찾을 수 없습니다: ${key}`);
    }
    return member.uid;
  });

  await putFirestoreDoc(`matches/${encodeSegment(match.matchId)}`, {
    matchId: match.matchId,
    inviteCode: match.inviteCode,
    hostUid: host.uid,
    course: match.course,
    ruleset: match.ruleset,
    status: match.status,
    memberUids,
    lastEventSequence: match.lastEventSequence,
  });

  rtdbMatchMembers[match.matchId] = Object.fromEntries(memberUids.map((uid) => [uid, true]));
}
await putRtdbPath('matchMembers', rtdbMatchMembers);

console.log(
  `로컬 에뮬레이터(${projectId}) 시드 적재 완료: authUsers=${seed.users.length}, rounds=${seed.rounds.length}, leaderboards=${leaderboardEntriesProcessed}, matches=${seed.matches.length}`,
);
