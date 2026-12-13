export type PreferredLanguage = 'ko' | 'en';
export type AccessibilityPreset = 'default' | 'large-text' | 'high-contrast';
export type AuthProviderKind = 'anonymous' | 'email' | 'google';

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
  readonly isAuthenticated: false;
  readonly canPlaySinglePlayer: true;
  readonly canSubmitLeaderboard: false;
}

export interface AuthenticatedSession {
  readonly mode: 'authenticated';
  readonly uid: string;
  readonly provider: AuthProviderKind;
  readonly isAuthenticated: true;
  readonly canPlaySinglePlayer: true;
  readonly canSubmitLeaderboard: true;
  readonly profile: UserProfile;
}

export type AuthSession = GuestAuthSession | AuthenticatedSession;

export type AuthErrorCode =
  | 'AUTH_REQUIRED'
  | 'FORBIDDEN_PROFILE_ACCESS'
  | 'INVALID_PROFILE'
  | 'INVALID_UID';

export type AuthResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly code: AuthErrorCode; readonly message: string };

export interface SignInInput {
  readonly uid: string;
  readonly provider: AuthProviderKind;
  readonly displayName: string;
  readonly preferredLanguage?: PreferredLanguage;
  readonly accessibilityPreset?: AccessibilityPreset;
}

export interface OptionalAuthServiceOptions {
  readonly now?: () => string;
}

export interface OptionalAuthService {
  getSession(): AuthSession;
  signIn(input: SignInInput): AuthResult<AuthenticatedSession>;
  signOut(): GuestAuthSession;
  getProfile(targetUid: string): AuthResult<UserProfile>;
  updateProfile(targetUid: string, patch: Partial<UserProfileInput>): AuthResult<UserProfile>;
}

const VALID_LANGUAGES = new Set<PreferredLanguage>(['ko', 'en']);
const VALID_PRESETS = new Set<AccessibilityPreset>(['default', 'large-text', 'high-contrast']);
const UID_PATTERN = /^[A-Za-z0-9_-]{3,64}$/;

export function createGuestSession(): GuestAuthSession {
  return Object.freeze({
    mode: 'guest',
    uid: null,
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
 * firestore.rules의 users/{uid} 본인 소유 권한 및 프로필 필드 제약을 동일하게 강제한다.
 */
export function createOptionalAuthService(
  options: OptionalAuthServiceOptions = {},
): OptionalAuthService {
  const now = options.now ?? (() => new Date().toISOString());
  const profiles = new Map<string, UserProfile>();
  let session: AuthSession = createGuestSession();

  return {
    getSession() {
      return session;
    },

    signIn(input) {
      const uid = input.uid.trim();
      if (!UID_PATTERN.test(uid)) {
        return {
          ok: false,
          code: 'INVALID_UID',
          message: '유효하지 않은 사용자 ID(uid) 형식입니다.',
        };
      }

      const validated = validateUserProfileInput(input);
      if (!validated.ok) {
        return validated;
      }

      const timestamp = now();
      const existing = profiles.get(uid);
      const profile: UserProfile = Object.freeze({
        uid,
        displayName: validated.value.displayName,
        preferredLanguage: validated.value.preferredLanguage,
        accessibilityPreset: validated.value.accessibilityPreset,
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
      });

      profiles.set(uid, profile);
      session = Object.freeze({
        mode: 'authenticated',
        uid,
        provider: input.provider,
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

    getProfile(targetUid) {
      if (!session.isAuthenticated) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: '프로필 조회는 로그인 후 이용할 수 있습니다.',
        };
      }
      if (session.uid !== targetUid) {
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
          code: 'FORBIDDEN_PROFILE_ACCESS',
          message: '사용자 프로필을 찾을 수 없습니다.',
        };
      }
      return { ok: true, value: profile };
    },

    updateProfile(targetUid, patch) {
      if (!session.isAuthenticated) {
        return {
          ok: false,
          code: 'AUTH_REQUIRED',
          message: '프로필 수정은 로그인 후 이용할 수 있습니다.',
        };
      }
      if (session.uid !== targetUid) {
        return {
          ok: false,
          code: 'FORBIDDEN_PROFILE_ACCESS',
          message: '다른 사용자의 프로필은 수정할 수 없습니다.',
        };
      }

      const existing = profiles.get(targetUid);
      if (!existing) {
        return {
          ok: false,
          code: 'FORBIDDEN_PROFILE_ACCESS',
          message: '수정할 사용자 프로필을 찾을 수 없습니다.',
        };
      }

      const validated = validateUserProfileInput({
        displayName: patch.displayName ?? existing.displayName,
        preferredLanguage: patch.preferredLanguage ?? existing.preferredLanguage,
        accessibilityPreset: patch.accessibilityPreset ?? existing.accessibilityPreset,
      });
      if (!validated.ok) {
        return validated;
      }

      const updated: UserProfile = Object.freeze({
        ...existing,
        displayName: validated.value.displayName,
        preferredLanguage: validated.value.preferredLanguage,
        accessibilityPreset: validated.value.accessibilityPreset,
        updatedAt: now(),
      });

      profiles.set(targetUid, updated);
      session = Object.freeze({
        ...session,
        profile: updated,
      });

      return { ok: true, value: updated };
    },
  };
}
