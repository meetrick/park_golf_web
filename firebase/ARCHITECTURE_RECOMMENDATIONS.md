# Firebase 아키텍처 및 보안·비용 권고안 (Bootstrap Draft)

> **작성 역할**: Antigravity (Content & Online Services Engineer)  
> **문서 상태**: Bootstrap 초기 설계 권고안 (Codex 멀티플레이어 계약 및 프로젝트 오너 승인 전 초안)  
> **검증 일자**: 2026-12-12  
> **보안 정책**: 서비스 계정 키와 관리자 토큰은 저장소에 커밋할 수 없습니다. 프로덕션 Firebase 배포와 결제 활성화는 프로젝트 오너의 명시적 승인(`human-review`)을 받습니다. 개발 단계에서는 Firebase Emulator Suite와 로컬 테스트 데이터를 사용합니다.

---

## 1. 단계별 도입 전략 (Incremental Rollout)

`AGENTS.md` 및 `README.md`의 로드맵에 따라 오프라인 싱글플레이 완성도를 최우선으로 두고 온라인 기능을 점진적으로 도입합니다.

| 단계 | 마일스톤 | 도입 범위 | 인증 요구 |
|---|---|---|---|
| **Phase 0** | v0.1 Playable MVP | **완전 오프라인 싱글플레이** (Firebase 의존성 없이 정적 GitHub Pages 동작, `localStorage` 로컬 기록) | 불필요 |
| **Phase 1** | v0.2 Online Foundation | Firebase Auth(익명 + 선택적 Google/이메일 업그레이드), 사용자 프로필, 개인 스코어 히스토리, 코스별 리더보드 | 선택 사항 |
| **Phase 2** | v0.3 Online Competition | 친구 초대, 초대 코드 기반 비공개 매치룸, 턴제 멀티플레이어, 접속 상태(Presence)·재접속, 리플레이 저장 및 고스트 플레이 | 온라인 모드 시 필요 |
| **Phase 3** | v1.0 Platform | 클럽 대항전, 온라인 토너먼트, 시즌제 랭킹 | 필요 |

---

## 2. Firebase 서비스 역할 분리

| 서비스 | 담당 데이터 / 기능 | 선정 사유 |
|---|---|---|
| **Firebase Authentication** | 익명 로그인(Anonymous Auth) → 원클릭 Google/이메일 계정 연동(Account Linking) | 시니어 사용자(50~80세)가 복잡한 회원가입 없이 즉시 온라인 기록을 시작하고 추후 계정을 보존할 수 있도록 지원 |
| **Cloud Firestore** | 사용자 프로필, 검증된 라운드 스코어카드, 코스별 리더보드, 리플레이/고스트 데이터, 매치룸 영속 기록 | 구조화 쿼리, 인덱싱, 오프라인 캐싱, 세밀한 Security Rules 적용에 최적 |
| **Firebase Realtime Database (RTDB)** | 매치룸 실시간 접속 상태(`presence`, `onDisconnect`), 일시적 턴 타이머·방 상태 | `onDisconnect()` 기반의 안정적인 재접속/이탈 감지와 저지연·저비용 일시 상태 동기화에 유리 |
| **Cloud Functions (또는 승인된 신뢰 백엔드)** | **권위 있는(Authoritative) 스코어 검증**, 리더보드 갱신, 턴 유효성 검증, 중복 이벤트 차단, 레이트 리미팅 | GitHub Pages 정적 프론트엔드는 신뢰할 수 없으므로 점수 위변조·턴 조작 방지를 위해 서버 측 검증 필수 |

> [!WARNING]
> **Cloud Functions(Blaze 플랜) 비용 주의**: Cloud Functions 배포에는 Firebase Blaze(종량제) 플랜이 필요할 수 있습니다. 프로젝트 오너의 결제 활성화 승인(`human-review`) 전까지는 **Firebase Emulator Suite** 환경에서 개발·테스트하며, 대안(무료 티어 범위 내 서버리스 백엔드 또는 클라이언트+제한적 규칙 단계)을 함께 검토할 수 있습니다.

---

## 3. Firestore 데이터 모델 초안 (Codex 계약 정렬 예정)

```text
/users/{uid}
  - displayName: string
  - preferredLanguage: "ko" | "en"
  - accessibilityPreset: "default" | "large-text" | "high-contrast"
  - createdAt: timestamp

/rounds/{roundId}
  - uid: string
  - courseId: string
  - courseVersion: string
  - rulesetId: string
  - rulesetVersion: string
  - mode: "single" | "multiplayer" | "tournament"
  - holeScores: number[]
  - penalties: number[]
  - totalStrokes: number
  - parTotal: number
  - verificationStatus: "pending" | "verified" | "rejected"
  - replayRef: string | null
  - completedAt: timestamp

/leaderboards/{courseId}/courseVersions/{courseVersion}/rulesets/{rulesetId}/versions/{rulesetVersion}/entries/{uid}
  - uid: string
  - displayName: string
  - bestStrokes: number
  - backCountKey: string          // 동점자 백카운트 정렬용 결정적 키
  - courseVersion: string
  - rulesetId: string
  - rulesetVersion: string
  - updatedAt: timestamp

/matches/{matchId}
  - inviteCode: string            // 6자리 대문자/숫자 (혼동 문자 0/O, 1/I 제외 — 시니어 가독성)
  - hostUid: string
  - courseId: string
  - courseVersion: string
  - rulesetId: string
  - rulesetVersion: string
  - status: "lobby" | "in_progress" | "completed" | "abandoned"
  - memberUids: string[]          // 최대 4명 (표준 파크골프 1조)
  - currentHole: number
  - currentTurnUid: string
  - lastEventSequence: number     // 마지막으로 저장한 순번, 초기값 0
  - createdAt: timestamp

/matches/{matchId}/events/{eventId}
  - sequence: number              // 서버가 부여하는 매치별 순번, 첫 이벤트는 1
  - actorUid: string | null       // 서버가 생성한 이벤트는 null
  - type: string                  // 공유 MultiplayerPayload 계약의 type
  - payload: map                  // Codex packages/contracts 멀티플레이어 이벤트 계약 준수
  - createdAt: timestamp
```

---

같은 코스·코스 버전·규칙 ID·규칙 버전 조합 안에서만 순위를 계산합니다. 조회는 해당 조합의 `entries` 컬렉션 한 곳으로 제한합니다. 신뢰 백엔드는 검증 결과에 기록된 조합으로만 문서 경로를 구성합니다.

검증 사례에는 동일 사용자가 코스 A v1·v2와 규칙 R v1·v2에서 각각 기록을 제출하는 경우를 포함합니다. 네 조합의 기록이 각기 보존되고, 한 조합의 순위 조회에는 해당 조합의 기록만 반환되어야 합니다. 버전 문자열이 같아도 규칙 ID가 다르면 기록이 분리되어야 합니다.

## 4. 보안 규칙(Security Rules) 및 부정행위 방지 원칙

1. **최소 권한(Least Privilege)**:
   - 모든 컬렉션은 기본 거부(`allow read, write: if false;`)로 시작.
   - `/users/{uid}`: 본인(`request.auth.uid == uid`)만 쓰기 가능.
   - `/leaderboards/**`: **클라이언트 직접 쓰기 전면 금지** (신뢰 백엔드/Cloud Functions의 스코어 검증 통과 후에만 기록).
   - `/matches/{matchId}`: `request.auth.uid in resource.data.memberUids` 멤버십 검증 필수.
2. **신뢰 스코어 검증 (Trusted Score Validation)**:
   - 클라이언트가 제출한 총타수를 그대로 신뢰하지 않고, 샷 이벤트 로그/리플레이 요약 및 규칙셋(`rulesetVersion`) 기반 일관성 검사 수행(예: 홀당 최소 1타, 물리적 불가능 기록·음수 타수·누락 홀 차단).
3. **턴 검증 및 중복 이벤트 방지**:
   - 서버가 매치 참가 여부와 플레이어 샷의 현재 타순을 검증합니다. 트랜잭션에서 요청의 이벤트 ID와 샷 ID로 이미 수락한 결과가 있는지 확인합니다. 같은 요청의 재시도에는 이전 결과를 반환하고, 같은 ID로 변경된 입력은 거부합니다.
   - 새 이벤트에는 `lastEventSequence + 1`을 부여한 뒤 이벤트와 `lastEventSequence`를 함께 저장합니다. 초기값은 0이고, 매치 시작 이벤트에 순번 1을 부여합니다. 서버가 생성한 타순 변경도 같은 순번을 사용합니다.
   - 재접속한 클라이언트는 마지막으로 처리한 `sequence`보다 큰 이벤트를 오름차순으로 받아 복원합니다. 재시도가 새 순번을 소비하지 않는지와 동시에 도착한 이벤트에 서로 다른 순번이 부여되는지 테스트합니다.
4. **입력 유효성 및 크기 제한**:
   - 문자열 길이(닉네임, 초대코드), 배열 길이(최대 4인, 최대 18홀), 허용 필드 화이트리스트(`keys().hasOnly(...)`) 강제.
5. **환경 분리 및 비밀 보호**:
   - 개발과 프로덕션 환경을 분리합니다. 로컬 `.env`는 Git에서 제외하고, 공개용 Web SDK 설정만 저장소에 포함할 수 있습니다. 서비스 계정 키와 관리자 토큰은 모든 파일에서 커밋을 금지합니다.

---

## 5. 비용 통제(Cost Control) 가이드라인

- **읽기(Read) 최소화**: 리더보드는 코스·규칙 버전 조합별 상위 N명 집계 문서 또는 페이지네이션(`limit(20)`)으로 조회합니다.
- **실시간 리스너 범위 제한**: 매치 진행 중에만 해당 `/matches/{matchId}` 문서 1개에 리스너를 연결하고, 라운드 종료/화면 이탈 시 즉시 구독 해제(`unsubscribe`).
- **리플레이 데이터 압축**: 샷 입력 파라미터(방향, 파워, 초기 위치, 시드)만 저장하는 결정적 리플레이(Deterministic Replay) 방식을 Codex와 협의하여 프레임 단위 좌표 저장 대비 스토리지/대역폭 95% 이상 절감.
- **오래된 임시 데이터 정리**: 미완료 로비 및 만료된 초대 코드는 TTL 정책(Firestore TTL)으로 자동 삭제.

---

## 6. 다음 단계 (Bootstrap 머지 이후)

1. Codex와 `packages/contracts` 멀티플레이어 이벤트·리플레이 스키마 최종 정렬.
2. `firebase/` 디렉터리에 `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `database.rules.json` 및 Emulator Suite 테스트 하네스 구축.
3. Vitest + `@firebase/rules-unit-testing` 기반 Security Rules 자동화 테스트 작성.
