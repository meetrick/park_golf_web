export interface EmulatorEndpoint {
  readonly host: string;
  readonly port: number;
}

export interface LocalEmulatorConfig {
  readonly projectId: string;
  readonly useEmulators: true;
  readonly auth: EmulatorEndpoint;
  readonly firestore: EmulatorEndpoint;
  readonly database: EmulatorEndpoint;
}

export interface LocalEmulatorConfigInput {
  readonly projectId?: string;
  readonly useEmulators?: boolean;
  readonly auth?: Partial<EmulatorEndpoint>;
  readonly firestore?: Partial<EmulatorEndpoint>;
  readonly database?: Partial<EmulatorEndpoint>;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost']);
const DEMO_PROJECT_PREFIX = 'demo-';

export const DEFAULT_LOCAL_EMULATOR_CONFIG: LocalEmulatorConfig = Object.freeze({
  projectId: 'demo-park-golf-web',
  useEmulators: true,
  auth: Object.freeze({ host: '127.0.0.1', port: 9099 }),
  firestore: Object.freeze({ host: '127.0.0.1', port: 8080 }),
  database: Object.freeze({ host: '127.0.0.1', port: 9000 }),
});

function assertLoopbackEndpoint(name: string, endpoint: EmulatorEndpoint): void {
  const normalizedHost = endpoint.host.trim().toLowerCase();
  if (!LOOPBACK_HOSTS.has(normalizedHost)) {
    throw new Error(
      `${name} 에뮬레이터 호스트(${endpoint.host})가 루프백(127.0.0.1/localhost)이 아닙니다. 프로덕션 접속이 차단되었습니다.`,
    );
  }
  if (!Number.isInteger(endpoint.port) || endpoint.port < 1 || endpoint.port > 65535) {
    throw new Error(`${name} 에뮬레이터 포트(${endpoint.port})가 유효한 범위(1~65535)가 아닙니다.`);
  }
}

/**
 * 로컬 개발·테스트 환경에서 프로덕션 Firebase 접속을 원천 차단한다.
 * - useEmulators === true 필수
 * - projectId는 Firebase 공식 오프라인 전용 접두사(`demo-`) 필수
 * - 모든 엔드포인트는 루프백(127.0.0.1 또는 localhost)만 허용
 */
export function assertLocalEmulatorConfig(
  config: {
    readonly projectId: string;
    readonly useEmulators: boolean;
    readonly auth: EmulatorEndpoint;
    readonly firestore: EmulatorEndpoint;
    readonly database: EmulatorEndpoint;
  },
): asserts config is LocalEmulatorConfig {
  if (config.useEmulators !== true) {
    throw new Error(
      '로컬 에뮬레이터 모드(useEmulators: true)가 비활성화되어 있습니다. 프로덕션 Firebase 접속은 차단됩니다.',
    );
  }

  const projectId = config.projectId.trim();
  if (!projectId.startsWith(DEMO_PROJECT_PREFIX) || projectId.length <= DEMO_PROJECT_PREFIX.length) {
    throw new Error(
      `로컬 에뮬레이터는 "${DEMO_PROJECT_PREFIX}" 접두사 프로젝트 ID만 허용합니다(입력값: "${config.projectId}"). 프로덕션 프로젝트 접속이 차단되었습니다.`,
    );
  }

  assertLoopbackEndpoint('auth', config.auth);
  assertLoopbackEndpoint('firestore', config.firestore);
  assertLoopbackEndpoint('database', config.database);
}

export function createLocalEmulatorConfig(
  overrides: LocalEmulatorConfigInput = {},
): LocalEmulatorConfig {
  const candidate = {
    projectId: overrides.projectId ?? DEFAULT_LOCAL_EMULATOR_CONFIG.projectId,
    useEmulators: overrides.useEmulators ?? DEFAULT_LOCAL_EMULATOR_CONFIG.useEmulators,
    auth: {
      host: overrides.auth?.host ?? DEFAULT_LOCAL_EMULATOR_CONFIG.auth.host,
      port: overrides.auth?.port ?? DEFAULT_LOCAL_EMULATOR_CONFIG.auth.port,
    },
    firestore: {
      host: overrides.firestore?.host ?? DEFAULT_LOCAL_EMULATOR_CONFIG.firestore.host,
      port: overrides.firestore?.port ?? DEFAULT_LOCAL_EMULATOR_CONFIG.firestore.port,
    },
    database: {
      host: overrides.database?.host ?? DEFAULT_LOCAL_EMULATOR_CONFIG.database.host,
      port: overrides.database?.port ?? DEFAULT_LOCAL_EMULATOR_CONFIG.database.port,
    },
  };

  assertLocalEmulatorConfig(candidate);
  return Object.freeze({
    projectId: candidate.projectId,
    useEmulators: true,
    auth: Object.freeze(candidate.auth),
    firestore: Object.freeze(candidate.firestore),
    database: Object.freeze(candidate.database),
  });
}

/**
 * 코스·코스 버전·규칙 ID·규칙 버전 조합별 리더보드 스코프 키를 생성한다.
 */
export function buildLeaderboardScopeKey(
  course: { readonly id: string; readonly version: string },
  ruleset: { readonly id: string; readonly version: string },
): string {
  const parts = [course.id, course.version, ruleset.id, ruleset.version].map((v) => v.trim());
  if (parts.some((v) => v.length === 0 || v.includes('/'))) {
    throw new Error('리더보드 스코프 키 구성 요소는 비어 있거나 "/"를 포함할 수 없습니다.');
  }
  return `${parts[0]}@${parts[1]}__${parts[2]}@${parts[3]}`;
}
