export type PreferredLanguage = 'ko' | 'en';
export type AccessibilityPreset = 'default' | 'large-text' | 'high-contrast';
export type AuthProviderKind = 'anonymous' | 'email';

export interface UserProfile {
  readonly uid: string;
  readonly displayName: string;
  readonly preferredLanguage: PreferredLanguage;
  readonly accessibilityPreset: AccessibilityPreset;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface UserProfileInput {
  readonly displayName: string;
  readonly preferredLanguage?: PreferredLanguage;
  readonly accessibilityPreset?: AccessibilityPreset;
}

export interface GuestAuthSession {
  readonly mode: 'guest';
  readonly uid: null;
  readonly idToken: null;
  readonly isAuthenticated: false;
  readonly canPlaySinglePlayer: true;
  readonly canSubmitLeaderboard: false;
}

export interface AuthenticatedSession {
  readonly mode: 'authenticated';
  readonly uid: string;
  readonly idToken: string;
  readonly provider: AuthProviderKind;
  readonly isAuthenticated: true;
  readonly canPlaySinglePlayer: true;
  readonly canSubmitLeaderboard: true;
  readonly profile: UserProfile;
}

export type AuthSession = GuestAuthSession | AuthenticatedSession;

export type AuthErrorCode =
  | 'AUTH_REQUIRED'
  | 'AUTH_PROVIDER_ERROR'
  | 'FORBIDDEN_PROFILE_ACCESS'
  | 'INVALID_PROFILE'
  | 'PROFILE_NOT_FOUND';

export type AuthResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly code: AuthErrorCode; readonly message: string };

export type AuthSignInRequest =
  | {
      readonly provider: 'anonymous';
      readonly displayName: string;
      readonly preferredLanguage?: PreferredLanguage;
      readonly accessibilityPreset?: AccessibilityPreset;
    }
  | {
      readonly provider: 'email';
      readonly email: string;
      readonly password: string;
      readonly createAccount?: boolean;
      readonly displayName: string;
      readonly preferredLanguage?: PreferredLanguage;
      readonly accessibilityPreset?: AccessibilityPreset;
    };

export interface VerifiedAuthToken {
  readonly uid: string;
  readonly provider: AuthProviderKind;
  readonly idToken: string;
}

export interface TokenVerifier {
  verifyIdToken(
    idToken: string,
  ): Promise<AuthResult<{ readonly uid: string; readonly provider: AuthProviderKind }>>;
}

export interface AuthAdapter extends TokenVerifier {
  authenticate(request: AuthSignInRequest): Promise<AuthResult<VerifiedAuthToken>>;
  readProfile(idToken: string, targetUid: string): Promise<AuthResult<UserProfile>>;
  writeProfile(
    idToken: string,
    targetUid: string,
    profile: Omit<UserProfile, 'uid'>,
  ): Promise<AuthResult<UserProfile>>;
}

export interface OptionalAuthServiceOptions {
  readonly adapter: AuthAdapter;
  readonly now?: () => string;
}

export interface OptionalAuthService {
  getSession(): AuthSession;
  signIn(request: AuthSignInRequest): Promise<AuthResult<AuthenticatedSession>>;
  signOut(): GuestAuthSession;
  getProfile(targetUid: string): Promise<AuthResult<UserProfile>>;
  updateProfile(
    targetUid: string,
    patch: Partial<UserProfileInput>,
  ): Promise<AuthResult<UserProfile>>;
}

const VALID_LANGUAGES = new Set<PreferredLanguage>(['ko', 'en']);
const VALID_PRESETS = new Set<AccessibilityPreset>(['default', 'large-text', 'high-contrast']);

export function createGuestSession(): GuestAuthSession {
  return Object.freeze({
    mode: 'guest',
    uid: null,
    idToken: null,
    isAuthenticated: false,
    canPlaySinglePlayer: true,
    canSubmitLeaderboard: false,
  });
}

export function validateUserProfileInput(
  input: UserProfileInput,
): AuthResult<{
  readonly displayName: string;
  readonly preferredLanguage: PreferredLanguage;
  readonly accessibilityPreset: AccessibilityPreset;
}> {
  const displayName = input.displayName.trim();
  if (displayName.length < 1 || displayName.length > 32) {
    return {
      ok: false,
      code: 'INVALID_PROFILE',
      message: '표시 이름은 공백 제외 1~32자여야 합니다.',
    };
  }

  const preferredLanguage = input.preferredLanguage ?? 'ko';
  if (!VALID_LANGUAGES.has(preferredLanguage)) {
    return {
      ok: false,
      code: 'INVALID_PROFILE',
      message: `지원하지 않는 언어 설정입니다: ${String(preferredLanguage)}`,
    };
  }

  const accessibilityPreset = input.accessibilityPreset ?? 'default';
  if (!VALID_PRESETS.has(accessibilityPreset)) {
    return {
      ok: false,
      code: 'INVALID_PROFILE',
      message: `지원하지 않는 접근성 프리셋입니다: ${String(accessibilityPreset)}`,
    };
  }

  return {
    ok: true,
    value: {
      displayName,
      preferredLanguage,
      accessibilityPreset,
    },
  };
}

/**
 * 싱글 플레이는 게스트 상태로 즉시 가능하며, 로그인은 선택 기능으로 제공하는 인증 서비스.
 * 호출자로부터 임의의 uid를 받지 않고, AuthAdapter(예: Firebase Auth Emulator)가 발급·검증한
 * 토큰과 Firestore Rules 소유권 경계를 통해 세션과 프로필을 관리한다.
 */
export function createOptionalAuthService(
  options: OptionalAuthServiceOptions,
): OptionalAuthService {
  const { adapter } = options;
  const now = options.now ?? (() => new Date().toISOString());
  let session: AuthSession = createGuestSession();

  return {
    getSession() {
      return session;
    },

    async signIn(request) {
      // 신규 계정 생성 또는 익명 로그인 시에는 인증 전에 프로필 입력을 사전 검증한다.
      if (request.provider === 'anonymous' || request.createAccount) {
        const precheck = validateUserProfileInput(request);
        if (!precheck.ok) {
          return precheck;
        }
      }

      const authResult = await adapter.authenticate(request);
      if (!authResult.ok) {
        return authResult;
      }

      const { uid, idToken, provider } = authResult.value;
      const verified = await adapter.verifyIdToken(idToken);
      if (!verified.ok || verified.value.uid !== uid) {
        return {
          ok: false,
          code: 'AUTH_PROVIDER_ERROR',
          message: '인증 제공자 토큰 검증에 실패했습니다.',
        };
      }

      // 기존 프로필이 존재하면 저장된 설정(이름·언어·접근성)을 그대로 유지한다.
      // PROFILE_NOT_FOUND일 때만 초기 프로필을 생성하며, 그 외 읽기 오류는 그대로 반환한다.
      const existing = await adapter.readProfile(idToken, uid);
      let profile: UserProfile;
      if (existing.ok) {
        profile = existing.value;
      } else if (existing.code === 'PROFILE_NOT_FOUND') {
        const validated = validateUserProfileInput(request);
        if (!validated.ok) {
          return validated;
        }
        const timestamp = now();
        const written = await adapter.writeProfile(idToken, uid, {
          displayName: validated.value.displayName,
          preferredLanguage: validated.value.preferredLanguage,
          accessibilityPreset: validated.value.accessibilityPreset,
          createdAt: timestamp,
          updatedAt: timestamp,
        });
        if (!written.ok) {
          return written;
        }
        profile = written.value;
      } else {
        return existing;
      }

      session = Object.freeze({
        mode: 'authenticated',
        uid,
        idToken,
        provider,
        isAuthenticated: true,
        canPlaySinglePlayer: true,
        canSubmitLeaderboard: true,
        profile,
      });

      return { ok: true, value: session };
    },

    signOut() {
      session = createGuestSession();
      return session;
    },

    async getProfile(targetUid) {
      if (!session.isAuthenticated) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: '프로필 조회는 로그인 후 이용할 수 있습니다.',
        };
      }
      return adapter.readProfile(session.idToken, targetUid);
    },

    async updateProfile(targetUid, patch) {
      if (!session.isAuthenticated) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: '프로필 수정은 로그인 후 이용할 수 있습니다.',
        };
      }

      const existing = await adapter.readProfile(session.idToken, targetUid);
      if (!existing.ok) {
        return existing;
      }

      const validated = validateUserProfileInput({
        displayName: patch.displayName ?? existing.value.displayName,
        preferredLanguage: patch.preferredLanguage ?? existing.value.preferredLanguage,
        accessibilityPreset: patch.accessibilityPreset ?? existing.value.accessibilityPreset,
      });
      if (!validated.ok) {
        return validated;
      }

      const written = await adapter.writeProfile(session.idToken, targetUid, {
        displayName: validated.value.displayName,
        preferredLanguage: validated.value.preferredLanguage,
        accessibilityPreset: validated.value.accessibilityPreset,
        createdAt: existing.value.createdAt,
        updatedAt: now(),
      });
      if (!written.ok) {
        return written;
      }

      if (session.uid === targetUid) {
        session = Object.freeze({
          ...session,
          profile: written.value,
        });
      }

      return written;
    },
  };
}

/**
 * 단위 테스트 전용 인메모리 AuthAdapter(테스트 더블).
 * 실제 인증·규칙 검증은 createFirebaseEmulatorAuthAdapter와 로컬 Firebase Emulator를 사용한다.
 */
export function createInMemoryAuthAdapter(): AuthAdapter {
  let seq = 1;
  const emailAccounts = new Map<string, { uid: string; password: string }>();
  const tokens = new Map<string, { uid: string; provider: AuthProviderKind }>();
  const profiles = new Map<string, UserProfile>();

  return {
    async authenticate(request) {
      if (request.provider === 'anonymous') {
        const uid = `anon_${seq++}`;
        const idToken = `test-token:${uid}:${seq}`;
        tokens.set(idToken, { uid, provider: 'anonymous' });
        return { ok: true, value: { uid, provider: 'anonymous', idToken } };
      }

      const email = request.email.trim().toLowerCase();
      if (!email.includes('@') || request.password.length < 6) {
        return {
          ok: false,
          code: 'AUTH_PROVIDER_ERROR',
          message: '이메일 또는 비밀번호 형식이 올바르지 않습니다.',
        };
      }

      let account = emailAccounts.get(email);
      if (request.createAccount) {
        if (account) {
          return {
            ok: false,
            code: 'AUTH_PROVIDER_ERROR',
            message: '이미 등록된 이메일 계정입니다.',
          };
        }
        account = { uid: `email_${seq++}`, password: request.password };
        emailAccounts.set(email, account);
      } else if (!account || account.password !== request.password) {
        return {
          ok: false,
          code: 'AUTH_PROVIDER_ERROR',
          message: '이메일 또는 비밀번호가 일치하지 않습니다.',
        };
      }

      const idToken = `test-token:${account.uid}:${seq++}`;
      tokens.set(idToken, { uid: account.uid, provider: 'email' });
      return { ok: true, value: { uid: account.uid, provider: 'email', idToken } };
    },

    async verifyIdToken(idToken) {
      const record = tokens.get(idToken);
      if (!record) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: '유효하지 않은 인증 토큰입니다.',
        };
      }
      return { ok: true, value: record };
    },

    async readProfile(idToken, targetUid) {
      const verified = tokens.get(idToken);
      if (!verified) {
        return { ok: false, code: 'AUTH_REQUIRED', message: '인증이 필요합니다.' };
      }
      if (verified.uid !== targetUid) {
        return {
          ok: false,
          code: 'FORBIDDEN_PROFILE_ACCESS',
          message: '다른 사용자의 프로필은 조회할 수 없습니다.',
        };
      }
      const profile = profiles.get(targetUid);
      if (!profile) {
        return {
          ok: false,
          code: 'PROFILE_NOT_FOUND',
          message: '사용자 프로필을 찾을 수 없습니다.',
        };
      }
      return { ok: true, value: profile };
    },

    async writeProfile(idToken, targetUid, profileData) {
      const verified = tokens.get(idToken);
      if (!verified) {
        return { ok: false, code: 'AUTH_REQUIRED', message: '인증이 필요합니다.' };
      }
      if (verified.uid !== targetUid) {
        return {
          ok: false,
          code: 'FORBIDDEN_PROFILE_ACCESS',
          message: '다른 사용자의 프로필은 수정할 수 없습니다.',
        };
      }
      const validated = validateUserProfileInput(profileData);
      if (!validated.ok) {
        return validated;
      }
      const saved: UserProfile = Object.freeze({
        uid: targetUid,
        ...profileData,
        displayName: validated.value.displayName,
        preferredLanguage: validated.value.preferredLanguage,
        accessibilityPreset: validated.value.accessibilityPreset,
      });
      profiles.set(targetUid, saved);
      return { ok: true, value: saved };
    },
  };
}
