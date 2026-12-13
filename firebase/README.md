# Firebase 로컬 에뮬레이터 환경 (`#18`, `#29`, `#45`)

이 디렉터리는 `park_golf_web`의 **로컬 개발 및 테스트 전용** Firebase Emulator Suite 설정과 최소 권한 보안 규칙을 관리합니다.

## 안전 원칙

- 기본 프로젝트 ID는 오프라인 전용 접두사가 붙은 `demo-park-golf-web`으로 고정됩니다(`.firebaserc`).
- 모든 에뮬레이터(Auth `9099`, Firestore `8080`, Realtime Database `9000`, Emulator UI `4000`)는 루프백 주소 `127.0.0.1`에만 바인딩됩니다.
- 비공개 매치 접속 상태(`presence/$matchId/$uid`)는 신뢰 백엔드가 기록한 `matchMembers/$matchId/$uid === true` 멤버십이 없으면 읽기와 쓰기 모두 기본 거부됩니다.
- 순위표는 `leaderboards/{courseId}/courseVersions/{courseVersion}/rulesets/{rulesetId}/rulesetVersions/{rulesetVersion}/entries/{uid}` 세그먼트 분리 경로를 사용하여 식별자 충돌을 원천 차단합니다.
- 서비스 계정 키, 관리자 토큰, 프로덕션 자격증명은 저장소에 절대 커밋하지 않습니다.

## 로컬 에뮬레이터 실행 및 시드 적재 방법

1. Firebase CLI(`firebase-tools`)와 Java Runtime이 설치된 로컬 환경에서 에뮬레이터를 시작합니다.

```bash
npx -y firebase-tools@13.35.1 emulators:start --config firebase/firebase.json --project demo-park-golf-web
```

2. 별도 터미널에서 `demo-park-golf-web` 로컬 에뮬레이터에 초기 시드를 적재합니다(`127.0.0.1` 루프백 및 `demo-` 프로젝트 외에는 자동 차단).
   - 데모 이메일 계정(`demo1@parkgolf.local`, `demo2@parkgolf.local`)을 Auth Emulator에 멱등 등록합니다.
   - `firestore.rules` 호환 5개 필드로 `users/{uid}` 프로필을 적재합니다.
   - `practice-1hole@0.1.0` 및 `songdo-moonlight-inspired-3hole@0.1.0` (`kpga-standard@2026.1`)의 검증 라운드(`/rounds/{roundId}`), 순위표 항목(`StoredLeaderboardRecord`), `processedRounds` 원장 및 RTDB `matchMembers`를 적재합니다.

```bash
node firebase/seed/load-seed.mjs
```

3. `@park-golf/online-service`의 Auth + Firestore Rules + 트랜잭션 + 시드 정합성 실연동 통합 테스트를 실행합니다.

```bash
npx -y firebase-tools@13.35.1 emulators:exec --config firebase/firebase.json --project demo-park-golf-web --only auth,firestore,database \
  "node firebase/seed/load-seed.mjs && RUN_FIREBASE_EMULATOR_TESTS=1 RUN_FIREBASE_SEED_TESTS=1 pnpm exec vitest run packages/online-service/test/firebaseEmulator.integration.test.ts"
```

## 포함된 구성 파일

- `firebase.json`: 루프백 전용 에뮬레이터 포트 및 규칙 경로 설정
- `.firebaserc`: `demo-park-golf-web` 데모 프로젝트 고정
- `firestore.rules`: 기본 전면 거부(default-deny), 본인 프로필 제한, 세그먼트 분리 순위표·라운드·매치 클라이언트 직접 쓰기 차단
- `firestore.indexes.json`: 코스·규칙 버전 조합 리더보드 및 매치 이벤트 순번 인덱스
- `database.rules.json`: 기본 전면 거부, `matchMembers` 클라이언트 접근 금지, 검증된 멤버만 `presence/$matchId` 조회 및 본인 상태 갱신 허용
- `seed/initial-seed.json` & `seed/load-seed.mjs`: 로컬 테스트용 데모 계정·검증 라운드·순위표·매치 초기 데이터 및 루프백 전용 멱등 적재 스크립트
