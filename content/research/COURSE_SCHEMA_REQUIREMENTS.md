# 코스 데이터 스키마 요구사항 초안 (Course Schema Requirements — Draft)

> **작성 역할**: Antigravity (Content & Online Services Engineer)  
> **문서 상태**: Bootstrap 초안 (Codex `packages/contracts` 설계 협의를 위한 요구사항 제안 — 확정 계약 아님)  
> **검증 일자**: 2026-12-12  
> **연계 모듈**: `packages/contracts/` (Codex), `packages/course-engine/` (Antigravity), `apps/course-editor/` (Antigravity), `packages/renderer/` (Cursor)

---

## 1. 설계 목표

1. **코어 엔진 무수정 확장**: 신규 코스 JSON을 `content/courses/`에 추가하는 것만으로 게임 엔진·물리 엔진 코드 변경 없이 로드 및 플레이 가능해야 함.
2. **사실과 추정의 엄격한 분리**: 실존 구장의 검증된 공식 제원(`verified`)과 게임 디자인 추정치(`estimated`) 또는 창작 코스(`fictional`)를 메타데이터 레벨에서 명확히 구분.
3. **버전 관리 및 하위 호환성**: `schemaVersion`, `courseVersion`, `rulesetVersion`을 분리하여 코스 업데이트 및 리플레이 재현성 보장.
4. **에디터 친화성**: 향후 `apps/course-editor/`에서 직렬화(Import/Export) 및 실시간 스키마 검증이 용이한 순수 JSON 구조 채택.

---

## 2. 좌표계 및 단위 제안 (Codex 확정 필요)

- **단위**: 미터(`m`), 각도(`rad` 또는 `deg` — 계약에서 단일 표준 명시 필요, 미터 기반 직교 좌표계 권장)
- **좌표계**: Three.js 렌더링(`packages/renderer`)과의 일관성을 위해 **우측 좌표계(Right-handed Y-up)**:
  - `x`: 동서 방향 (m)
  - `y`: 고도/높이 (m, 기준면 `0.0`)
  - `z`: 남북 방향 (m)
- **2D 평면 폴리곤**: 표면 구역(페어웨이, 러프, 그린, 벙커, 워터해저드, 수리지, OB)은 `(x, z)` 점 배열로 정의하며 반시계(CCW) 와인딩 규칙을 권장.

---

## 3. 필수 최상위 구조 요구사항

### 3.1 코스 메타데이터 (`CourseMetadata`)
- `id`: 고유 슬러그 (예: `incheon-songdo-moonlight-a`)
- `schemaVersion`: 스키마 버전 (예: `"1.0.0"`)
- `courseVersion`: 코스 데이터 버전 (예: `"0.1.0"`)
- `defaultRulesetVersion`: 기본 적용 규칙셋 버전 (예: `"kpga-2026-official-v1"`)
- `name`: 다국어 지원 객체 (`{ ko: string, en?: string }`) — 기본 언어 한국어
- `region`: `"seoul" | "incheon" | "gyeonggi" | "fictional"`
- `facilityInfo` (선택, 실존 구장 영감/재현 시):
  - `officialNameKo`, `operator`, `address`, `coordinates: { lat: number, lng: number } | null`
- `reconstructionLevel`: `1 | 2 | 3` (1: Inspired, 2: Layout Reconstruction, 3: Detailed Reconstruction)
- `difficulty`: `"beginner" | "standard" | "challenging"`
- `supportedSeasons`: `("spring" | "summer" | "autumn" | "winter")[]`
- `dataProvenance`: 출처 배열 (`name`, `url`, `retrievedAt`, `license`, `verifiedFields`)
- `disclaimerKo`: 사용자에게 표시할 비제휴 및 재현 등급 안내 문구

### 3.2 홀 정의 (`HoleDefinition`)
- `holeNumber`: 1부터 시작하는 정수
- `courseDivision`: 코스 구분 (예: `"A"`, `"B"`)
- `par`: `3 | 4 | 5` (공식 표준)
- `officialDistanceMeters`: `number | null` (검증된 공식 거리; 없으면 `null`)
- `playDistanceMeters`: 실제 3D 지오메트리상 티~컵 거리(m)
- `distanceProvenance`: `"verified" | "estimated" | "fictional"`
- `teeBox`: 티잉그라운드 중심점, 방향각, 사각형/폴리곤 경계
- `cup`:
  - `position`: `{ x: number, y: number, z: number }`
  - `radiusMeters`: 기본 `0.10` (지름 200mm, `PG-RULE-EQ-004`)
  - `depthMeters`: 기본 `0.17` (공식 PDF 대조 후 최종 확정)
  - `flagstickHeightMeters`: 기본 `2.2` (2.0~2.5m 범위)
- `playableBounds`: 홀 전체 플레이 가능 영역(OB 경계 폴리곤)
- `obPolygons`: 내부 OB 구역 배열 (선택)
- `surfaces`: 표면 구역 배열
  - `type`: `"fairway" | "rough" | "green" | "bunker" | "water" | "gur" | "path"`
  - `polygon`: `Array<[number, number]>` (`[x, z]`)
  - `priority`: 중첩 시 판정 우선순위 (예: `green > bunker > fairway > rough`)
- `terrain`:
  - `mode`: `"flat" | "heightfield" | "control-points"`
  - `grid` (heightfield 사용 시): 원점, 셀 크기, 행/열, 높이 배열
- `obstacles`: 장애물 배열 (`type: "tree" | "bush" | "rock" | "fence" | "sign" | "bench"`, 위치, 반경/충돌체 크기, 시니어 가시성 고려 높이)
- `localRules`: 홀별 예외 로컬룰 오버라이드 (선택)

---

## 4. `packages/course-engine` 유효성 검증 규칙 요구사항

코스 로더 및 CLI/에디터 검증기(`validateCourse`)는 **오류(Error, 로드 차단)**와 **경고(Warning, 비표준 안내)**를 구분하여 리포트해야 합니다.

### 필수 오류(Error) 검증 항목
1. **스키마/버전 무결성**: 필수 메타데이터, `reconstructionLevel`, `dataProvenance` 누락 여부.
2. **좌표 및 지오메트리 유효성**:
   - NaN/Infinity 좌표 금지, 합리적 좌표 범위 확인.
   - 모든 폴리곤은 최소 3개 정점, 자기교차(self-intersection) 금지.
3. **플레이 가능성(Playability)**:
   - 티박스와 홀컵이 `playableBounds` 내부에 존재하고 `water` 또는 `obPolygons` 내부에 있지 않을 것.
   - 홀컵이 `green` 표면 내부에 위치할 것.
   - 티~컵 거리가 최소 15m 이상일 것.
4. **재현 등급 정직성**:
   - `reconstructionLevel >= 2`인데 `dataProvenance`가 비어 있거나 `officialDistanceMeters`가 누락된 경우 오류 처리.

### 표준 권장 경고(Warning) 검증 항목
1. **KPGA 9홀 표준 구성 대조**: Par 3×4, Par 4×4, Par 5×1 (합계 Par 33), 총거리 500m~790m 범위 이탈 시 경고.
2. **홀별 Par-거리 정합성**: Par 3 (40~60m), Par 4 (60~100m), Par 5 (100~150m) 범위 이탈 시 경고.

---

## 5. Codex 및 Cursor 협의 요청 사항

- **Codex**: `packages/contracts`에 `CourseDefinition`, `HoleDefinition`, `SurfaceType`, `ReconstructionLevel` 타입 정의 시 본 요구사항의 필드 구조와 좌표계(Y-up 미터) 확정 요청.
- **Cursor**: `packages/renderer`에서 계절 테마(`supportedSeasons`), 3D 저폴리곤 장애물 프리셋 매핑(`obstacle.type`), 경사도 시각화(그린 그리드/슬로프 화살표)에 필요한 추가 필드가 있는지 피드백 요청.
