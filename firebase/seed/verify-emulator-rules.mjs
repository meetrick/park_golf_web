#!/usr/bin/env node
/**
 * 실제 Firebase Emulator Suite(Auth + Firestore + RTDB, demo-park-golf-web, 127.0.0.1)를
 * 대상으로 보안 규칙의 허용·거부 집행과 시드 적재를 라이브 검증합니다.
 */
import assert from 'node:assert/strict';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost']);
const projectId = process.env.FIREBASE_EMULATOR_PROJECT_ID ?? 'demo-park-golf-web';
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const databaseHost = process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? '127.0.0.1:9000';

function assertLoopbackHostPort(label, hostPort) {
  const [host, portStr] = hostPort.split(':');
  const port = Number(portStr);
  if (!host || !LOOPBACK_HOSTS.has(host.toLowerCase()) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${label} 주소(${hostPort})는 루프백만 허용합니다.`);
  }
}

if (!projectId.startsWith('demo-') || projectId.length <= 5) {
  throw new Error(`라이브 규칙 검증은 demo- 프로젝트만 허용합니다: ${projectId}`);
}
assertLoopbackHostPort('Auth Emulator', authHost);
assertLoopbackHostPort('Firestore Emulator', firestoreHost);
assertLoopbackHostPort('Database Emulator', databaseHost);

const rtdbNs = `${projectId}-default-rtdb`;

async function createDemoUser(email) {
  const res = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'demo-password-123', returnSecureToken: true }),
    },
  );
  const bodyText = await res.text();
  assert.equal(res.status, 200, `Auth 에뮬레이터 계정 생성 실패: ${bodyText}`);
  const data = JSON.parse(bodyText);
  return { uid: data.localId, idToken: data.idToken };
}

async function rtdbRequest(method, path, { token, admin = false, body } = {}) {
  const query = new URLSearchParams({ ns: rtdbNs });
  if (token) query.set('auth', token);
  const headers = { 'Content-Type': 'application/json' };
  if (admin) headers.Authorization = 'Bearer owner';
  const res = await fetch(`http://${databaseHost}/${path}.json?${query.toString()}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return res.status;
}

async function firestoreRequest(method, docPath, { token, admin = false, fields } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (admin) headers.Authorization = 'Bearer owner';
  else if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(
    `http://${firestoreHost}/v1/projects/${projectId}/databases/(default)/documents/${docPath}`,
    {
      method,
      headers,
      body: fields === undefined ? undefined : JSON.stringify({ fields }),
    },
  );
  return res.status;
}

function isDenied(status) {
  return status === 401 || status === 403;
}

const player1 = await createDemoUser('player1@demo.local');
const player2 = await createDemoUser('player2@demo.local');
const outsider = await createDemoUser('outsider@demo.local');

const results = [];
function record(name, passed) {
  assert.equal(passed, true, `실패: ${name}`);
  results.push(`PASS: ${name}`);
}

// 1. RTDB 멤버십 미연동 시 기본 거부 확인
record(
  'RTDB: 멤버십 미연동 매치 presence 읽기 거부',
  isDenied(await rtdbRequest('GET', 'presence/unwired-match', { token: player1.idToken })),
);
record(
  'RTDB: 멤버십 미연동 매치 presence 쓰기 거부',
  isDenied(
    await rtdbRequest('PUT', `presence/unwired-match/${player1.uid}`, {
      token: player1.idToken,
      body: { online: true, lastSeen: Date.now() },
    }),
  ),
);
record(
  'RTDB: 클라이언트 matchMembers 직접 쓰기 거부',
  isDenied(
    await rtdbRequest('PUT', `matchMembers/unwired-match/${player1.uid}`, {
      token: player1.idToken,
      body: true,
    }),
  ),
);

// 2. 신뢰 백엔드(관리자)가 라이브 매치 멤버십 시드 적재
assert.equal(
  await rtdbRequest('PUT', 'matchMembers/live-match-1', {
    admin: true,
    body: { [player1.uid]: true, [player2.uid]: true },
  }),
  200,
);
assert.equal(
  await firestoreRequest('PATCH', 'matches/live-match-1', {
    admin: true,
    fields: {
      matchId: { stringValue: 'live-match-1' },
      memberUids: {
        arrayValue: {
          values: [{ stringValue: player1.uid }, { stringValue: player2.uid }],
        },
      },
    },
  }),
  200,
);

// 3. RTDB 멤버십 기반 presence 허용·거부 검증
record(
  'RTDB: 비로그인 사용자 presence 읽기 거부',
  isDenied(await rtdbRequest('GET', 'presence/live-match-1')),
);
record(
  'RTDB: 비참가자 presence 읽기 거부',
  isDenied(await rtdbRequest('GET', 'presence/live-match-1', { token: outsider.idToken })),
);
record(
  'RTDB: 비참가자 presence 쓰기 거부',
  isDenied(
    await rtdbRequest('PUT', `presence/live-match-1/${outsider.uid}`, {
      token: outsider.idToken,
      body: { online: true, lastSeen: Date.now() },
    }),
  ),
);
record(
  'RTDB: 참가자가 타인 presence 노드 쓰기 거부',
  isDenied(
    await rtdbRequest('PUT', `presence/live-match-1/${player2.uid}`, {
      token: player1.idToken,
      body: { online: true, lastSeen: Date.now() },
    }),
  ),
);
record(
  'RTDB: 참가자 본인 잘못된 스키마 presence 쓰기 거부',
  isDenied(
    await rtdbRequest('PUT', `presence/live-match-1/${player1.uid}`, {
      token: player1.idToken,
      body: { online: 'yes' },
    }),
  ),
);
record(
  'RTDB: 참가자 본인 유효 presence 쓰기 허용',
  (await rtdbRequest('PUT', `presence/live-match-1/${player1.uid}`, {
    token: player1.idToken,
    body: { online: true, lastSeen: Date.now() },
  })) === 200,
);
record(
  'RTDB: 검증된 참가자 presence 읽기 허용',
  (await rtdbRequest('GET', 'presence/live-match-1', { token: player2.idToken })) === 200,
);

// 4. Firestore 세그먼트 순위표·프로필·매치 규칙 검증
const leaderboardEntryPath =
  'leaderboards/practice-1hole/courseVersions/0.1.0/rulesets/fixture-only/rulesetVersions/0.0.1/entries/demo-player-1';

record(
  'Firestore: 비로그인 세그먼트 순위표 읽기 거부',
  isDenied(await firestoreRequest('GET', leaderboardEntryPath)),
);
record(
  'Firestore: 로그인 사용자 시드 적재된 세그먼트 순위표 읽기 허용',
  (await firestoreRequest('GET', leaderboardEntryPath, { token: player1.idToken })) === 200,
);
record(
  'Firestore: 클라이언트 세그먼트 순위표 직접 쓰기 거부',
  isDenied(
    await firestoreRequest('PATCH', leaderboardEntryPath, {
      token: player1.idToken,
      fields: { bestStrokes: { integerValue: '1' } },
    }),
  ),
);
record(
  'Firestore: 본인 유효 프로필 작성 허용',
  (await firestoreRequest('PATCH', `users/${player1.uid}`, {
    token: player1.idToken,
    fields: {
      displayName: { stringValue: '검증선수1' },
      preferredLanguage: { stringValue: 'ko' },
      accessibilityPreset: { stringValue: 'large-text' },
    },
  })) === 200,
);
record(
  'Firestore: 타인 프로필 읽기 거부',
  isDenied(await firestoreRequest('GET', `users/${player1.uid}`, { token: outsider.idToken })),
);
record(
  'Firestore: 매치 참가자 매치 문서 읽기 허용',
  (await firestoreRequest('GET', 'matches/live-match-1', { token: player1.idToken })) === 200,
);
record(
  'Firestore: 매치 비참가자 매치 문서 읽기 거부',
  isDenied(await firestoreRequest('GET', 'matches/live-match-1', { token: outsider.idToken })),
);
record(
  'Firestore: 클라이언트 매치 문서 직접 쓰기 거부',
  isDenied(
    await firestoreRequest('PATCH', 'matches/live-match-1', {
      token: player1.idToken,
      fields: { status: { stringValue: 'completed' } },
    }),
  ),
);

console.log(results.join('\n'));
console.log(`총 ${results.length}건 라이브 Firebase 에뮬레이터 보안 규칙 검증 통과`);
