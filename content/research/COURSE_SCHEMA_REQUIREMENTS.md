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

## 2. 공유 계약의 좌표계 및 단위

- **단위**: 위치는 미터(`m`), 각도는 라디안(`rad`)을 사용합니다.
- **좌표계**: [공유 계약](../../docs/ARCHITECTURE.md)의 홀 로컬 오른손 좌표계를 사용합니다. `+X`는 오른쪽, `+Y`는 위, `-Z`는 홀의 전방입니다.
- **외부 지리 좌표**: 위경도나 지도상 북쪽을 보존하는 경우 원본 좌표계, 홀 원점, 회전 기준을 가져오기 메타데이터에 기록하고 로더에서 홀 로컬 좌표로 변환합니다.
- **2D 평면 폴리곤**: 표면 구역(페어웨이, 러프, 그린, 벙커, 워터해저드, 수리지, OB)은 `(x, z)` 점 배열로 정의하며 반시계(CCW) 와인딩 규칙을 권장.

---

## 3. 공유 계약과 확장 제안

현재 공유 코스 타입은 `CourseDefinition`입니다. `schemaVersion: 1`, `ref: { id, version }`, `name: string`, `reconstruction`과 `holes`를 사용합니다. 아래의 출처, 계절, 장애물 등 추가 필드는 #16에서 합의할 확장 후보입니다.

### 3.1 코스 메타데이터 (`CourseMetadata`)
- `schemaVersion`: 직렬화 스키마 버전인 정수 `1`.
- `ref`: 코스의 고유 ID와 데이터 버전. 예를 들어 `{ id: "incheon-songdo-moonlight-a", version: "0.1.0" }`을 사용합니다.
- 규칙 버전은 경기 세션에서 `{ id, version }`으로 고정합니다. 코스가 권장하는 규칙은 확장 후보입니다.
- `name`: 한국어 표시 이름. 다국어 이름은 확장 후보입니다.
- `region`: `"seoul" | "incheon" | "gyeonggi" | "fictional"`
- `facilityInfo` (선택, 실존 구장 영감/재현 시):
  - `officialNameKo`, `operator`, `address`, `coordinates: { lat: number, lng: number } | null`
- `reconstruction`: `fictional`, `inspired`(Level 1), `layout`(Level 2), `detailed`(Level 3).
- `difficulty`: `"beginner" | "standard" | "challenging"`
- `supportedSeasons`: `("spring" | "summer" | "autumn" | "winter")[]`
- `dataProvenance`: 출처 배열 (`name`, `url`, `retrievedAt`, `license`, `verifiedFields`)
- `disclaimerKo`: 사용자에게 표시할 비제휴 및 재현 등급 안내 문구

### 3.2 홀 정의 (`HoleDefinition`)
- `holeNumber`: 1부터 시작하는 정수
- `courseDivision`: 코스 구분 (예: `"A"`, `"B"`)
- `par`: 홀의 기준 타수. 규격 호환성 검사는 출처가 확인된 프로필에서 수행합니다.
- `officialDistanceMeters`: `number | null` (검증된 공식 거리; 없으면 `null`)
- `playDistanceMeters`: 실제 3D 지오메트리상 티~컵 거리(m)
- `distanceProvenance`: `"verified" | "estimated" | "fictional"`
- `teeBox`: 티잉그라운드 중심점, 방향각, 사각형/폴리곤 경계
- `cup`:
  - `positionM`, `radiusM`: 현재 공유 계약에서 홀별로 정하는 컵의 위치와 반경.
  - 컵 깊이와 깃대 높이는 확장 후보입니다. 공식 모드 기본값은 [시설 규격 원문 확인](rules/OFFICIAL_RULE_INVENTORY.md) 후 별도로 정의합니다.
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
1. **스키마/버전 무결성**: 공유 계약의 필수 필드, `reconstruction` 값과 버전 형식을 확인합니다. 출처 검사는 #16에서 정한 스키마와 재현 등급 요건에 적용합니다.
2. **좌표 및 지오메트리 유효성**:
   - NaN/Infinity 좌표 금지, 합리적 좌표 범위 확인.
   - 모든 폴리곤은 최소 3개 정점, 자기교차(self-intersection) 금지.
3. **플레이 가능성(Playability)**:
   - 티박스와 홀컵이 `playableBounds` 내부에 존재하고 `water` 또는 `obPolygons` 내부에 있지 않을 것.
   - 홀컵이 `green` 표면 내부에 위치할 것.
   - 유효한 연습 홀과 가상 코스에 공통 최소 거리를 적용하지 않습니다. 예를 들어 티와 컵이 유효한 12m 연습 홀은 길이 때문에 거부되지 않아야 합니다.
4. **재현 등급 정직성**:
   - `layout`과 `detailed` 재현은 출처와 공식 거리 등 재현에 필요한 확인 자료를 요구합니다.

### 표준 권장 경고(Warning) 검증 항목
공식 시설 규격으로 설계하는 모드에 한해, 출처 문서와 조문이 확인된 홀 구성·최소 거리·파 범위를 경고로 검사합니다. 조사 중인 수치는 기본 검증기에 넣지 않습니다. 근거와 적용 범위는 [규칙 인벤토리](rules/OFFICIAL_RULE_INVENTORY.md) 및 #12에서 확인합니다.

---

## 5. Codex 및 Cursor 협의 요청 사항

- **Codex**: 현재 `CourseDefinition`, `HoleDefinition`, `SurfaceKind`를 기준으로 출처 메타데이터와 지형·장애물 확장을 #16에서 검토합니다.
- **Cursor**: `packages/renderer`에서 계절 테마(`supportedSeasons`), 3D 저폴리곤 장애물 프리셋 매핑(`obstacle.type`), 경사도 시각화(그린 그리드/슬로프 화살표)에 필요한 추가 필드가 있는지 피드백 요청.
