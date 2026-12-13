# MVP 접근성 검증 (#26)

검증 대상: GitHub Pages 정적 경로(`/park_golf_web/`)의 웹 앱 — 연습 1홀·결과 화면, 대표 데스크톱(1280×800)·모바일(390×844)·협소(320×568).

기준: [UI_GUIDELINES.md](UI_GUIDELINES.md) §3, 선행 [#6](https://github.com/meetrick/park_golf_web/issues/6)·[#25](https://github.com/meetrick/park_golf_web/issues/25)·[#63](https://github.com/meetrick/park_golf_web/issues/63).

자동화: `tests/browser/specs/mvp-a11y.e2e.ts` (desktop-chromium · mobile-chromium).

## 결과 요약

| 항목 | 결과 | 근거 |
| --- | --- | --- |
| 키보드 | 통과 | 플레이 영역 포커스 후 ←→ 조준, ↑↓ 세기, Enter/Space 샷. 버튼·슬라이더 포커스에서는 샷 단축키 무시 (`keyboardPlay.ts`). |
| 터치 | 통과 | 주 CTA `샷` 높이·너비 ≥ 56 CSS px (`--pg-touch-min: 3.5rem`). 방향/세기 버튼·슬라이더 대체 경로 존재. |
| 확대 | 통과 | 글자 130% · 320×568 가로 넘침 ≤2px. 문서 `zoom: 2`(200%)에서도 샷·결과 CTA 스크롤 접근 가능. |
| 모션 감소 | 통과 | `prefers-reduced-motion: reduce` 시 샷 재생 즉시 확정. 상태 문구·스코어가 애니메이션에만 의존하지 않음. |
| 스크린리더 | 부분 통과 | `lang=ko`, 랜드마크(navigation/region/complementary), `role=status`+`aria-live=polite`, 슬라이더·코스/글자 크기 combobox 이름, 캔버스 `aria-label`. 3D 장면 상세·Esc 일시정지는 미흡(아래 이슈). |

## 화면별 점검

### 첫 홀(플레이)

- 헤더: 브랜드 제목, 코스·글자 크기 선택, 상태 라이브 영역, 화면 전환.
- HUD: 타수·방향·세기, 조준 버튼, 슬라이더, 샷/다시 시작, 카메라.
- 3D: `aria-label="파크골프 코스 3D 화면"` — 위치 변화는 시각·상태 문구로 보완.

### 결과

- `라운드 결과` 제목, 총타, 스코어카드, `다시 플레이`.
- 중간 결과(3홀)는 `#25` 경로에서 `다음 홀` CTA와 incomplete 안내(`role=status`)를 사용.

## 기록된 이슈 / 후속

1. **Esc 일시정지·모달 포커스 트랩** — UI 가이드 §3.2에 있으나 MVP 플레이에 일시정지 모달이 없음. 후속 설정/일시정지 화면에서 구현.
2. **3D 캔버스 SR 상세** — 공·홀 위치를 실시간으로 읽히게 하지 않음. 상태 문구·스코어로 대체. 선택적 음성 안내(§3.5)는 미구현.
3. **메시지 카탈로그** — 문자열 하드코딩. 로컬화 아키텍처 후속에서 분리.
4. **코스 편집기(`apps/course-editor`)** — 본 검증 범위 밖. 터치 토큰·배율 정렬은 별도 과제.

## 재실행

```bash
PAGES_BASE_PATH=/park_golf_web/ pnpm build
pnpm --dir tests/browser install --ignore-workspace
pnpm --dir tests/browser exec playwright install chromium
pnpm --dir tests/browser test:e2e -- specs/mvp-a11y.e2e.ts
```
