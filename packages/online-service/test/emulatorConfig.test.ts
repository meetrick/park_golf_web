import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assertLocalEmulatorConfig,
  buildLeaderboardEntryPath,
  buildLeaderboardScopeKey,
  buildLeaderboardScopePath,
  createLocalEmulatorConfig,
  DEFAULT_LOCAL_EMULATOR_CONFIG,
} from '../src';

const FIREBASE_DIR = resolve(import.meta.dirname, '../../../firebase');

function readFirebaseFile(relativePath: string): string {
  return readFileSync(resolve(FIREBASE_DIR, relativePath), 'utf8');
}

interface RtdbRulesDoc {
  rules: {
    '.read': boolean;
    '.write': boolean;
    matchMembers: { '.read': boolean; '.write': boolean };
    presence: {
      $matchId: {
        '.read': string;
        $uid: { '.write': string; '.validate': string };
      };
    };
  };
}

/**
 * firebase/database.rules.json의 presence 규칙 표현식을 실제 데이터 트리에 대해 평가한다.
 */
function evaluatePresenceRules(
  rulesDoc: RtdbRulesDoc,
  rootData: { matchMembers?: Record<string, Record<string, unknown>> },
  params: {
    authUid: string | null;
    matchId: string;
    targetUid: string;
    payload?: Record<string, unknown>;
  },
): { canRead: boolean; canWrite: boolean; canWriteMatchMembers: boolean } {
  const isMember =
    params.authUid !== null &&
    rootData.matchMembers?.[params.matchId]?.[params.authUid] === true;

  const readExpr = rulesDoc.rules.presence.$matchId['.read'];
  const writeExpr = rulesDoc.rules.presence.$matchId.$uid['.write'];
  const validateExpr = rulesDoc.rules.presence.$matchId.$uid['.validate'];

  const enforcesMemberRead =
    readExpr.includes('auth != null') &&
    readExpr.includes("root.child('matchMembers').child($matchId).child(auth.uid).val() === true");
  const enforcesOwnerMemberWrite =
    writeExpr.includes('auth != null') &&
    writeExpr.includes('auth.uid === $uid') &&
    writeExpr.includes("root.child('matchMembers').child($matchId).child(auth.uid).val() === true");
  const enforcesSchema =
    validateExpr.includes("newData.hasChildren(['online', 'lastSeen'])") &&
    validateExpr.includes("newData.child('online').isBoolean()") &&
    validateExpr.includes("newData.child('lastSeen').isNumber()");

  const canRead = enforcesMemberRead && isMember;
  const payloadValid =
    enforcesSchema &&
    params.payload !== undefined &&
    typeof params.payload['online'] === 'boolean' &&
    typeof params.payload['lastSeen'] === 'number';
  const canWrite =
    enforcesOwnerMemberWrite &&
    isMember &&
    params.authUid === params.targetUid &&
    payloadValid;

  return {
    canRead,
    canWrite,
    canWriteMatchMembers: rulesDoc.rules.matchMembers['.write'] === true,
  };
}

describe('Firebase 로컬 에뮬레이터 설정 및 프로덕션 접속 차단 (#18, #45)', () => {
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

  it('순위표 경로는 세그먼트 분리와 가역 인코딩으로 구분자 충돌을 원천 차단한다', () => {
    const p1 = buildLeaderboardScopePath(
      { id: 'course@1', version: '2' },
      { id: 'rule', version: '1' },
    );
    const p2 = buildLeaderboardScopePath(
      { id: 'course', version: '1@2' },
      { id: 'rule', version: '1' },
    );
    expect(p1).not.toBe(p2);

    const p3 = buildLeaderboardScopePath(
      { id: 'a__b', version: '1' },
      { id: 'c', version: '2' },
    );
    const p4 = buildLeaderboardScopePath(
      { id: 'a', version: 'b__1' },
      { id: 'c', version: '2' },
    );
    expect(p3).not.toBe(p4);

    const p5 = buildLeaderboardScopePath(
      { id: 'seoul/noeul', version: '1.0' },
      { id: 'kpga', version: '2024' },
    );
    const p6 = buildLeaderboardScopePath(
      { id: 'seoul', version: 'noeul/1.0' },
      { id: 'kpga', version: '2024' },
    );
    expect(p5).not.toBe(p6);
    expect(p5).toBe(
      'leaderboards/seoul%2Fnoeul/courseVersions/1.0/rulesets/kpga/rulesetVersions/2024',
    );
    expect(buildLeaderboardScopeKey({ id: 'seoul/noeul', version: '1.0' }, { id: 'kpga', version: '2024' })).toBe(p5);
    expect(
      buildLeaderboardEntryPath(
        { id: 'practice-1hole', version: '0.1.0' },
        { id: 'fixture-only', version: '0.0.1' },
        'demo-player-1',
      ),
    ).toBe(
      'leaderboards/practice-1hole/courseVersions/0.1.0/rulesets/fixture-only/rulesetVersions/0.0.1/entries/demo-player-1',
    );
  });

  it('RTDB 비공개 매치 presence 규칙은 멤버십 미연동 시 기본 거부하고 검증된 본인 멤버만 허용한다', () => {
    const dbRules = JSON.parse(readFirebaseFile('database.rules.json')) as RtdbRulesDoc;
    expect(dbRules.rules['.read']).toBe(false);
    expect(dbRules.rules['.write']).toBe(false);
    expect(dbRules.rules.matchMembers['.read']).toBe(false);
    expect(dbRules.rules.matchMembers['.write']).toBe(false);

    const validPayload = { online: true, lastSeen: 1700000000000 };

    // 1. 멤버십 미연동(빈 matchMembers) 상태: 로그인 사용자도 기본 거부
    const beforeWiring = evaluatePresenceRules(dbRules, {}, {
      authUid: 'demo-player-1',
      matchId: 'demo-match-1',
      targetUid: 'demo-player-1',
      payload: validPayload,
    });
    expect(beforeWiring.canRead).toBe(false);
    expect(beforeWiring.canWrite).toBe(false);
    expect(beforeWiring.canWriteMatchMembers).toBe(false);

    const seed = JSON.parse(readFirebaseFile('seed/initial-seed.json')) as {
      matches: Array<{ matchId: string; memberSeedKeys: string[] }>;
    };
    const matchMembers: Record<string, Record<string, boolean>> = {};
    for (const match of seed.matches) {
      matchMembers[match.matchId] = Object.fromEntries(
        match.memberSeedKeys.map((key) => [key, true]),
      );
    }
    const seededRoot = { matchMembers };

    // 2. 비로그인 사용자: 읽기/쓰기 모두 거부
    const unauth = evaluatePresenceRules(dbRules, seededRoot, {
      authUid: null,
      matchId: 'demo-match-1',
      targetUid: 'demo-player-1',
      payload: validPayload,
    });
    expect(unauth.canRead).toBe(false);
    expect(unauth.canWrite).toBe(false);

    // 3. 로그인한 비참가자: 읽기/쓰기 모두 거부
    const nonMember = evaluatePresenceRules(dbRules, seededRoot, {
      authUid: 'demo-outsider',
      matchId: 'demo-match-1',
      targetUid: 'demo-outsider',
      payload: validPayload,
    });
    expect(nonMember.canRead).toBe(false);
    expect(nonMember.canWrite).toBe(false);

    // 4. 검증된 참가자 본인: 읽기 허용 + 유효 페이로드 본인 쓰기 허용
    const memberSelf = evaluatePresenceRules(dbRules, seededRoot, {
      authUid: 'demo-player-1',
      matchId: 'demo-match-1',
      targetUid: 'demo-player-1',
      payload: validPayload,
    });
    expect(memberSelf.canRead).toBe(true);
    expect(memberSelf.canWrite).toBe(true);

    // 5. 검증된 참가자라도 타인의 presence 노드는 쓰기 거부
    const memberOther = evaluatePresenceRules(dbRules, seededRoot, {
      authUid: 'demo-player-1',
      matchId: 'demo-match-1',
      targetUid: 'demo-player-2',
      payload: validPayload,
    });
    expect(memberOther.canRead).toBe(true);
    expect(memberOther.canWrite).toBe(false);

    // 6. 잘못된 스키마 페이로드는 거부
    const invalidPayload = evaluatePresenceRules(dbRules, seededRoot, {
      authUid: 'demo-player-1',
      matchId: 'demo-match-1',
      targetUid: 'demo-player-1',
      payload: { online: 'yes' },
    });
    expect(invalidPayload.canWrite).toBe(false);
  });

  it('Firestore 보안 규칙과 초기 시드·로더 스크립트가 세그먼트 분리 순위표 및 최소 권한을 준수한다', () => {
    const firestoreRules = readFirebaseFile('firestore.rules');
    expect(firestoreRules).toContain("rules_version = '2';");
    expect(firestoreRules).toContain('allow read, write: if false;');
    expect(firestoreRules).toContain(
      'match /leaderboards/{courseId}/courseVersions/{courseVersion}/rulesets/{rulesetId}/rulesetVersions/{rulesetVersion}/entries/{uid}',
    );
    expect(firestoreRules).toMatch(
      /match \/leaderboards\/\{courseId\}\/courseVersions\/\{courseVersion\}\/rulesets\/\{rulesetId\}\/rulesetVersions\/\{rulesetVersion\}\/entries\/\{uid\}[\s\S]*allow write: if false;/,
    );
    expect(firestoreRules).toMatch(/match \/rounds\/\{roundId\}[\s\S]*allow write: if false;/);
    expect(firestoreRules).toMatch(/match \/matches\/\{matchId\}[\s\S]*allow write: if false;/);

    const seed = JSON.parse(readFirebaseFile('seed/initial-seed.json')) as {
      projectId: string;
      users: Array<{
        seedKey: string;
        email: string;
        displayName: string;
        preferredLanguage: string;
        accessibilityPreset: string;
        createdAt: string;
        updatedAt: string;
      }>;
      rounds: Array<{
        roundId: string;
        userSeedKey: string;
        course: { id: string; version: string };
        ruleset: { id: string; version: string };
        holes: Array<{ holeId: string; strokes: number; complete: boolean }>;
      }>;
      matches: Array<{ matchId: string; hostSeedKey: string; memberSeedKeys: string[] }>;
    };
    expect(seed.projectId).toBe('demo-park-golf-web');
    expect(seed.users.length).toBeGreaterThanOrEqual(2);
    expect(seed.rounds.length).toBeGreaterThanOrEqual(3);
    const practiceRound = seed.rounds[0]!;
    expect(buildLeaderboardEntryPath(practiceRound.course, practiceRound.ruleset, practiceRound.userSeedKey)).toBe(
      'leaderboards/practice-1hole/courseVersions/0.1.0/rulesets/kpga-standard/rulesetVersions/2026.1/entries/demo-player-1',
    );
    const match = seed.matches[0]!;
    expect(match.memberSeedKeys).toContain(match.hostSeedKey);

    const loaderScript = readFirebaseFile('seed/load-seed.mjs');
    expect(loaderScript).toContain("projectId.startsWith('demo-')");
    expect(loaderScript).toContain('assertLoopbackHostPort');
    expect(loaderScript).toContain('ensureAuthEmulatorUser');
  });
});
