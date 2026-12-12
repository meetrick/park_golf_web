#!/usr/bin/env node
/**
 * 로컬 Firebase Emulator(demo-park-golf-web, 127.0.0.1) 전용 초기 시드 적재 스크립트.
 * 프로덕션 호스트나 demo- 접두사 없는 프로젝트로의 접속을 원천 차단합니다.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost']);
const SEED_PATH = resolve(import.meta.dirname, 'initial-seed.json');

const projectId = process.env.FIREBASE_EMULATOR_PROJECT_ID ?? 'demo-park-golf-web';
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const databaseHost = process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? '127.0.0.1:9000';

function assertLoopbackHostPort(label, hostPort) {
  const [host, portStr] = hostPort.split(':');
  const port = Number(portStr);
  if (!host || !LOOPBACK_HOSTS.has(host.toLowerCase()) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${label} 주소(${hostPort})는 루프백(127.0.0.1/localhost)만 허용합니다.`);
  }
}

if (!projectId.startsWith('demo-') || projectId.length <= 5) {
  throw new Error(`로컬 시드 적재는 demo- 프로젝트만 허용합니다: ${projectId}`);
}
assertLoopbackHostPort('Firestore Emulator', firestoreHost);
assertLoopbackHostPort('Database Emulator', databaseHost);

function encodeSegment(value) {
  const trimmed = String(value).trim();
  if (!trimmed) {
    throw new Error('경로 세그먼트는 비어 있을 수 없습니다.');
  }
  return encodeURIComponent(trimmed);
}

function toFirestoreFields(obj) {
  const fields = {};
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'string') fields[key] = { stringValue: value };
    else if (typeof value === 'number') fields[key] = { integerValue: String(value) };
    else if (typeof value === 'boolean') fields[key] = { booleanValue: value };
    else if (Array.isArray(value)) {
      fields[key] = { arrayValue: { values: value.map((item) => ({ stringValue: String(item) })) } };
    } else if (value && typeof value === 'object') {
      fields[key] = { mapValue: { fields: toFirestoreFields(value) } };
    }
  }
  return fields;
}

async function putFirestoreDoc(docPath, data) {
  const url = `http://${firestoreHost}/v1/projects/${projectId}/databases/(default)/documents/${docPath}`;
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

const seed = JSON.parse(readFileSync(SEED_PATH, 'utf8'));
if (seed.projectId !== projectId) {
  throw new Error(`시드 파일 프로젝트(${seed.projectId})와 대상(${projectId})이 일치하지 않습니다.`);
}

for (const user of seed.users) {
  await putFirestoreDoc(`users/${encodeSegment(user.uid)}`, user);
}
for (const entry of seed.leaderboards) {
  const path = [
    'leaderboards',
    encodeSegment(entry.course.id),
    'courseVersions',
    encodeSegment(entry.course.version),
    'rulesets',
    encodeSegment(entry.ruleset.id),
    'rulesetVersions',
    encodeSegment(entry.ruleset.version),
    'entries',
    encodeSegment(entry.uid),
  ].join('/');
  await putFirestoreDoc(path, entry);
}
for (const match of seed.matches) {
  await putFirestoreDoc(`matches/${encodeSegment(match.matchId)}`, match);
}
await putRtdbPath('matchMembers', seed.rtdbMatchMembers);

console.log(`로컬 에뮬레이터(${projectId}) 시드 적재 완료: users=${seed.users.length}, leaderboards=${seed.leaderboards.length}, matches=${seed.matches.length}`);
