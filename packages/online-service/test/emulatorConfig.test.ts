import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertLocalEmulatorConfig,
  buildLeaderboardScopeKey,
  createLocalEmulatorConfig,
  DEFAULT_LOCAL_EMULATOR_CONFIG,
} from '../src';

const FIREBASE_DIR = resolve(import.meta.dirname, '../../../firebase');

function readFirebaseFile(relativePath: string): string {
  return readFileSync(resolve(FIREBASE_DIR, relativePath), 'utf8');
}

describe('Firebase 로컬 에뮬레이터 설정 및 프로덕션 접속 차단', () => {
  it('기본 로컬 에뮬레이터 설정은 demo- 프로젝트와 루프백 호스트만 사용한다', () => {
    const config = createLocalEmulatorConfig();
    expect(config).toStrictEqual(DEFAULT_LOCAL_EMULATOR_CONFIG);
    expect(config.projectId).toBe('demo-park-golf-web');
    expect(config.auth.host).toBe('127.0.0.1');
    expect(config.firestore.host).toBe('127.0.0.1');
    expect(config.database.host).toBe('127.0.0.1');
  });

  it('프로덕션 프로젝트 ID, 외부 호스트, 에뮬레이터 비활성화를 모두 차단한다', () => {
    expect(() =>
      createLocalEmulatorConfig({ projectId: 'park-golf-web-prod' }),
    ).toThrow(/프로덕션 프로젝트 접속이 차단/);

    expect(() =>
      createLocalEmulatorConfig({ useEmulators: false }),
    ).toThrow(/프로덕션 Firebase 접속은 차단/);

    expect(() =>
      createLocalEmulatorConfig({ firestore: { host: 'firestore.googleapis.com' } }),
    ).toThrow(/프로덕션 접속이 차단/);

    expect(() =>
      createLocalEmulatorConfig({ database: { host: 'park-golf-web.firebaseio.com' } }),
    ).toThrow(/프로덕션 접속이 차단/);

    expect(() =>
      assertLocalEmulatorConfig({
        ...DEFAULT_LOCAL_EMULATOR_CONFIG,
        auth: { host: '0.0.0.0', port: 9099 },
      }),
    ).toThrow(/루프백/);
  });

  it('firebase/firebase.json 및 .firebaserc가 로컬 루프백과 demo 프로젝트로 고정되어 있다', () => {
    const firebaseRc = JSON.parse(readFirebaseFile('.firebaserc')) as {
      projects: { default: string };
    };
    expect(firebaseRc.projects.default).toBe('demo-park-golf-web');

    const firebaseJson = JSON.parse(readFirebaseFile('firebase.json')) as {
      emulators: {
        singleProjectMode: boolean;
        auth: { host: string; port: number };
        firestore: { host: string; port: number };
        database: { host: string; port: number };
        ui: { host: string; port: number };
      };
    };
    expect(firebaseJson.emulators.singleProjectMode).toBe(true);
    expect(firebaseJson.emulators.auth.host).toBe('127.0.0.1');
    expect(firebaseJson.emulators.firestore.host).toBe('127.0.0.1');
    expect(firebaseJson.emulators.database.host).toBe('127.0.0.1');
    expect(firebaseJson.emulators.ui.host).toBe('127.0.0.1');
  });

  it('Firestore 및 RTDB 보안 규칙이 기본 전면 거부 및 최소 권한 원칙을 준수한다', () => {
    const firestoreRules = readFirebaseFile('firestore.rules');
    expect(firestoreRules).toContain("rules_version = '2';");
    expect(firestoreRules).toContain('allow read, write: if false;');
    expect(firestoreRules).toMatch(/match \/leaderboards\/\{scopeKey\}\/entries\/\{uid\}[\s\S]*allow write: if false;/);
    expect(firestoreRules).toMatch(/match \/rounds\/\{roundId\}[\s\S]*allow write: if false;/);
    expect(firestoreRules).toMatch(/match \/matches\/\{matchId\}[\s\S]*allow write: if false;/);

    const dbRules = JSON.parse(readFirebaseFile('database.rules.json')) as {
      rules: {
        '.read': boolean;
        '.write': boolean;
        presence: { $matchId: { $uid: { '.write': string } } };
      };
    };
    expect(dbRules.rules['.read']).toBe(false);
    expect(dbRules.rules['.write']).toBe(false);
    expect(dbRules.rules.presence.$matchId.$uid['.write']).toContain('auth.uid === $uid');
  });

  it('초기 시드 데이터가 유효한 JSON이며 코스·규칙 버전 조합 리더보드 키와 일치한다', () => {
    const seed = JSON.parse(readFirebaseFile('seed/initial-seed.json')) as {
      projectId: string;
      users: Array<{ uid: string }>;
      leaderboards: Array<{ scopeKey: string }>;
      matches: Array<{ course: { id: string; version: string }; ruleset: { id: string; version: string } }>;
    };
    expect(seed.projectId).toBe('demo-park-golf-web');
    expect(seed.users.length).toBeGreaterThanOrEqual(2);
    const match = seed.matches[0]!;
    const expectedKey = buildLeaderboardScopeKey(match.course, match.ruleset);
    expect(seed.leaderboards[0]?.scopeKey).toBe(expectedKey);
    expect(
      buildLeaderboardScopeKey(
        { id: 'course-a', version: '1.0.0' },
        { id: 'kpga-official', version: '1.0.0' },
      ),
    ).not.toBe(
      buildLeaderboardScopeKey(
        { id: 'course-a', version: '1.0.0' },
        { id: 'casual-mode', version: '1.0.0' },
      ),
    );
  });
});
