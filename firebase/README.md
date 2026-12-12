# Firebase 로컬 에뮬레이터 환경 (`#18`, `#45`)

이 디렉터리는 `park_golf_web`의 **로컬 개발 및 테스트 전용** Firebase Emulator Suite 설정과 최소 권한 보안 규칙을 관리합니다.

## 안전 원칙

- 기본 프로젝트 ID는 오프라인 전용 접두사가 붙은 `demo-park-golf-web`으로 고정됩니다(`.firebaserc`).
- 모든 에뮬레이터(Auth `9099`, Firestore `8080`, Realtime Database `9000`, Emulator UI `4000`)는 루프백 주소 `127.0.0.1`에만 바인딩됩니다.
- 비공개 매치 접속 상태(`presence/$matchId/$uid`)는 신뢰 백엔드가 기록한 `matchMembers/$matchId/$uid === true` 멤버십이 없으면 읽기와 쓰기 모두 기본 거부됩니다.
- 순위표는 `leaderboards/{courseId}/courseVersions/{courseVersion}/rulesets/{rulesetId}/rulesetVersions/{rulesetVersion}/entries/{uid}` 세그먼트 분리 경로를 사용하여 식별자 충돌을 원천 차단합니다.
- 서비스 계정 키, 관리자 토큰, 프로덕션 자격증명은 저장소에 절대 커밋하지 않습니다.
- **프로덕션 Firebase 배포 및 결제(Billing) 활성화·변경은 프로젝트 소유자의 명시적 승인(`human-review`) 없이 절대 수행하지 않습니다.**

## 로컬 에뮬레이터 실행, 시드 적재 및 규칙 검증

Java Runtime(21+는 최신 `firebase-tools`, Java 11 환경은 `firebase-tools@13.35.1`)이 설치된 로컬 환경에서 다음 명령으로 에뮬레이터 기동 → 시드 적재 → 실제 규칙 허용/거부 검증을 한 번에 재현할 수 있습니다.

```bash
npx -y firebase-tools@13.35.1 emulators:exec \
  --config firebase/firebase.json \
  --project demo-park-golf-web \
  "node firebase/seed/load-seed.mjs && node firebase/seed/verify-emulator-rules.mjs"
```

개발 중 상시 에뮬레이터를 띄워둘 때는 아래와 같이 실행합니다.

```bash
npx -y firebase-tools emulators:start --config firebase/firebase.json --project demo-park-golf-web
# 별도 터미널에서 초기 시드 적재
node firebase/seed/load-seed.mjs
```

## 포함된 구성 파일

- `firebase.json`: 루프백 전용 에뮬레이터 포트 및 규칙 경로 설정
- `.firebaserc`: `demo-park-golf-web` 데모 프로젝트 고정
- `firestore.rules`: 기본 전면 거부(default-deny), 본인 프로필 제한, 세그먼트 분리 순위표·라운드·매치 클라이언트 직접 쓰기 차단
- `firestore.indexes.json`: 코스·규칙 버전 조합 리더보드 및 매치 이벤트 순번 인덱스
- `database.rules.json`: 기본 전면 거부, `matchMembers` 클라이언트 접근 금지, 검증된 멤버만 `presence/$matchId` 조회 및 본인 상태 갱신 허용
- `seed/initial-seed.json`, `seed/load-seed.mjs`, `seed/verify-emulator-rules.mjs`: 로컬 테스트용 가상 초기 데이터, 루프백 전용 적재 스크립트, 라이브 에뮬레이터 규칙 검증 스크립트
