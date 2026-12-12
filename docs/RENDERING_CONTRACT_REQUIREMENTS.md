# 렌더링 계약 요구사항 (Cursor 초안)

> 상태: BOOTSTRAP 초안. Codex `packages/contracts`와의 정합을 위한 클라이언트 측 요구사항이다.  
> 작성: Cursor · Game Client & Rendering

## 1. 좌표계

Codex 계약의 오른손 Y-up, `-Z` 전방을 Three.js와 동일하게 유지한다.

- 렌더러는 계약 좌표를 변환 없이 월드에 올린다.
- 카메라 look-at도 동일 좌표계를 사용한다.
- Antigravity 조사 문서의 “Z = 남북” 표기는 홀 로컬 전방(`-Z`)과 혼동되지 않도록 코스 데이터 적재 시 명시적 변환 규칙을 문서화해야 한다.

## 2. HeightGrid 렌더 매핑 (구현됨)

`packages/renderer`의 `createTerrainMeshFromHeightGrid`는 계약 `HeightGrid`를 다음 규칙으로 메시화한다.

- 열(column) → `+X`, 행(row) → `+Z`
- 고도 배열은 `row * columns + column` 순서
- 원점 `originM`은 격자 (0,0) 꼭짓점

연습용 완만 지형은 `createPracticeHeightGrid()`로 프로토타입에서 검증한다. 공식 코스 데이터 연동은 #9에서 `HoleDefinition` 전체를 연결한다.

## 3. 렌더러가 추가로 필요한 코스 필드

현재 `HoleDefinition`으로 지형·표면·컵까지 기본 렌더는 가능하다. 다음 필드를 후속 계약에 요청한다.

| 필드 | 이유 |
| --- | --- |
| `obstacles[]` (`tree`/`rock`/`bench`/`sign`/`bridge`) | 데이터 주도 배치, 홀별 커스텀 메시 코드 방지 |
| `flagstickHeightM` | 가독성·시즌 테마에 맞춘 깃대 높이 |
| `supportedSeasons` 또는 코스 메타의 시즌 | 잔디/하늘 팔레트 전환 |
| `teeFacingRad` 또는 티 방향 | 티샷 카메라 초기 프레이밍 |
| `greenSlopeHints` (선택) | 시니어용 경사 안내 오버레이(토글) |

장애물 충돌체는 물리 엔진 소유이고, 렌더러는 시각 프리셋만 매핑한다.

## 4. 샷·카메라 계약

렌더러는 권위 있는 물리를 다시 구현하지 않는다. 표시용으로 다음을 구독한다.

- `BallState.positionM` / `velocityMps` / `phase`
- `ShotInput.headingRad` / `power`
- `PhysicsEvent` / `RuleEvent` (상태 문구·이펙트 트리거)

궤적 미리보기가 필요하면 물리 엔진의 예측 API를 호출하거나, 승인된 미리보기 샘플을 받는다. 클라이언트 추정 궤적을 점수 판정에 쓰지 않는다.

## 5. 품질·성능 힌트

계약 밖이지만 클라이언트 기본값:

- 모바일 기본: 그림자 끄기 또는 단순 평면 그림자, 픽셀 비율 ≤ 2
- 인스턴싱: 나무·관목
- 동시 드로우 콜 목표: 대표 홀 기준 낮은 수백 이하

## 6. 접근성 관련 표시 플래그 (앱 설정)

계약이 아닌 클라이언트 설정이지만 세션 저장을 고려한다.

- `textScale`
- `reducedMotion`
- `highContrastHud`
- `showAimAssist`
- `showSlopeHints`
