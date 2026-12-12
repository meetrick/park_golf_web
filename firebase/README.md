# Firebase 로컬 에뮬레이터 환경 (`#18`)

이 디렉터리는 `park_golf_web`의 **로컬 개발 및 테스트 전용** Firebase Emulator Suite 설정과 최소 권한 보안 규칙을 관리합니다.

## 안전 원칙

- 기본 프로젝트 ID는 오프라인 전용 접두사가 붙은 `demo-park-golf-web`으로 고정됩니다(`.firebaserc`).
- 모든 에뮬레이터(Auth `9099`, Firestore `8080`, Realtime Database `9000`, Emulator UI `4000`)는 루프백 주소 `127.0.0.1`에만 바인딩됩니다.
- 서비스 계정 키, 관리자 토큰, 프로덕션 자격증명은 저장소에 절대 커밋하지 않습니다.
- 프로덕션 Firebase 배포 및 결제 활성화는 프로젝트 소유자의 명시적 승인(`human-review`) 없이 수행하지 않습니다.

## 로컬 에뮬레이터 실행 방법

Firebase CLI(`firebase-tools`)와 Java Runtime이 설치된 로컬 환경에서 다음 명령으로 실행합니다.

```bash
firebase emulators:start --config firebase/firebase.json --project demo-park-golf-web
```

## 포함된 구성 파일

- `firebase.json`: 루프백 전용 에뮬레이터 포트 및 규칙 경로 설정
- `.firebaserc`: `demo-park-golf-web` 데모 프로젝트 고정
- `firestore.rules`: 기본 전면 거부(default-deny), 본인 프로필 제한, 리더보드·라운드·매치 클라이언트 직접 쓰기 차단
- `firestore.indexes.json`: 코스·규칙 버전 조합 리더보드 및 매치 이벤트 순번 인덱스
- `database.rules.json`: 기본 전면 거부 및 본인 접속 상태(`presence/$matchId/$uid`) 쓰기 제한
- `seed/initial-seed.json`: 로컬 테스트용 가상 초기 데이터(개인정보·실제 자격증명 없음)
