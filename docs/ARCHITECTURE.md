# 아키텍처 및 공유 계약

## 워크스페이스

pnpm 워크스페이스에서 초기 앱과 공통 계약만 실제 패키지로 만들었다. 아래의 후속 모듈은 각 소유자가 첫 구현에서 추가한다. TypeScript와 React/Vite는 정적 빌드를 만들고, 이후 Three.js는 게임 상태를 화면에 표현한다. 신뢰가 필요한 온라인 처리는 Firebase 등 검토된 서버 환경에서 실행한다.

| 경로 | 주 소유자 | 책임 |
| --- | --- | --- |
| 루트 설정, `.github/workflows/`, 기술 명세 | Codex | 워크스페이스, CI 및 배포 |
| `packages/contracts/` | Codex | 브라우저 및 서버에서 공유하는 타입 |
| `packages/game-engine/`, `packages/physics-engine/`, `packages/rule-engine/`, `content/rules/` | Codex | 게임 상태, 물리 시뮬레이션, 규칙 및 점수 |
| `apps/web/`, `packages/renderer/`, `packages/ui/`, `content/assets/` | Cursor | 웹 클라이언트, 표현, 접근성, 에셋 |
| `apps/course-editor/`, `packages/course-engine/`, `content/courses/`, `content/research/` | Antigravity | 코스 편집, 외부 자료 검증, 코스 데이터 |
| `packages/online-service/`, `firebase/`, `tests/browser/` | Antigravity | 온라인 서비스 및 브라우저 검증 |

Codex가 작성한 `apps/web/`의 초기 진입점은 쿠키나 계정 없이 정적 빌드를 확인하는 용도다. 앱 기능과 디자인은 Cursor가 담당한다. 게임 엔진이 샷을 처리하고 물리 결과를 규칙 엔진에 전달한다. 렌더러는 그 결과를 읽어 화면을 갱신한다. Firebase와 브라우저 API는 앱과 온라인 어댑터에 둔다.

## 좌표와 시간

- 코스는 홀별 로컬 오른손 좌표계를 사용한다. `+X`는 오른쪽, `+Y`는 위, `-Z`는 전방이다. 위치는 m, 속도는 m/s다.
- `headingRad`는 0이 전방이고, 양수 방향은 위에서 보았을 때 전방에서 오른쪽으로 회전한다. 수평 방향은 `(sin(headingRad), 0, -cos(headingRad))`이다. 세기는 0~1의 정규화 값이다.
- 물리 이벤트의 tick은 샷 시작 기준 0 이상의 정수다. 초당 tick 수와 게임 엔진 버전은 리플레이에 기록한다.

## 저장 및 전송

- 계약에는 JSON으로 왕복 가능한 값만 사용한다. 숫자는 유한해야 하며, ID와 버전 값은 비어 있지 않은 문자열이어야 한다. 선택적 의미를 가진 필드는 타입에서 명시한 경우 `null`을 사용한다.
- 스키마 버전은 구조 개정에, 코스·규칙 버전은 세션과 리플레이의 경기 조건을 고정하는 데 사용한다. 이벤트는 `type`으로 구분한다.
- 현재 타입 검증과 예제 데이터 검증을 제공한다. 파일과 네트워크의 외부 값은 코스 로더 및 온라인 경계에서 런타임 검증을 거쳐야 한다.
- 코스 격자, 규칙 적용, 네트워크 순서의 상세 정의는 관련 명세에서 추적한다.
