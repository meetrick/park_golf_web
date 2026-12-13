# MVP 접근성 검증 (#26)

검증 대상: GitHub Pages 정적 경로(`/park_golf_web/`)의 웹 앱 — 연습 1홀·결과 화면, 대표 데스크톱(1280×800)·모바일(390×844)·협소(320×568).

기준: [UI_GUIDELINES.md](UI_GUIDELINES.md) §3, 선행 [#6](https://github.com/meetrick/park_golf_web/issues/6)·[#25](https://github.com/meetrick/park_golf_web/issues/25)·[#63](https://github.com/meetrick/park_golf_web/issues/63).

자동화: `tests/browser/specs/mvp-a11y.e2e.ts` (desktop-chromium · mobile-chromium).

## 결과 요약

| 항목 | 결과 | 근거 |
| --- | --- | --- |
| 키보드 | 통과 | 플레이 영역 포커스 후 ←→ 조준, ↑↓ 세기, Enter/Space 샷. 버튼·슬라이더 포커스에서는 샷 단축키 무시 (`keyboardPlay.ts`). Playwright 데스크톱·모바일. |
| 터치 | 통과 | 주 CTA `샷` 높이·너비 ≥ 56 CSS px (`--pg-touch-min: 3.5rem`). 방향/세기 버튼·슬라이더 대체 경로 존재. |
| 확대 | 통과 | 글자 130% · 320×568 가로 넘침 ≤2px + `click({ trial: true })`. 문서 루트 `style.zoom = 2`(CSS zoom 근사)에서도 샷·결과 CTA 스크롤 접근 가능. |
| 모션 감소 | 통과 | `prefers-reduced-motion: reduce` 시 샷 재생 즉시 확정. 상태 문구·스코어가 애니메이션에만 의존하지 않음. |
| 스크린리더(DOM 시맨틱) | 통과 | Playwright 역할·이름·속성 검사. 아래 «DOM 시맨틱» 표. |
| 스크린리더(실제 보조기기) | **미검증** | VoiceOver·TalkBack·NVDA 등 실제 낭독·탐색 순서는 이 환경에서 실행하지 않음. |

## DOM 시맨틱 검사 (자동화 · 실제 SR 아님)

Playwright가 확인한 접근성 트리 계약입니다. 실제 스크린리더 낭독을 대체하지 않습니다.

| 화면 | 데스크톱 1280×800 | 모바일 390×844 | 확인 내용 |
| --- | --- | --- | --- |
| 첫 홀(플레이) | 통과 | 통과 | `lang=ko`, navigation「화면 전환」, region「플레이 영역」, complementary「플레이 조작」, `role=status`(+`aria-live=polite`), combobox「코스 선택」·「글자 크기」, slider「샷 방향」·「샷 세기」, img「파크골프 코스 3D 화면」, CTA ≥56px |
| 결과 | 통과 | 통과 | region「결과 화면」, heading「라운드 결과」, button「다시 플레이」, 홀인 상태 문구 DOM 존재 |

샷 직후·홀인 시 상태 문구는 DOM/`role=status`로 노출되나, **보조기기가 이를 읽는지는 미검증**입니다.

## 실제 스크린리더 실행 (미검증)

| 환경 | 대상 화면 | 결과 |
| --- | --- | --- |
| macOS VoiceOver + Safari/Chrome | 첫 홀 · 결과 | 미검증 |
| iOS VoiceOver | 첫 홀 · 결과 | 미검증 |
| Android TalkBack | 첫 홀 · 결과 | 미검증 |
| Windows NVDA/JAWS | 첫 홀 · 결과 | 미검증 |

후속: 대표 데스크톱 1종·모바일 1종에서 Tab/스와이프 탐색 순서와 샷·홀인 `aria-live` 낭독을 수동 기록한다.

## 화면별 점검 (조작·레이아웃)

### 첫 홀(플레이)

- 헤더: 브랜드 제목, 코스·글자 크기 선택, 상태 라이브 영역, 화면 전환.
- HUD: 타수·방향·세기, 조준 버튼, 슬라이더, 샷/다시 시작, 카메라.
- 3D: `role="img"` + `aria-label` — 위치 변화는 시각·상태 문구로 보완.

### 결과

- `라운드 결과` 제목, 총타, 스코어카드, `다시 플레이`.
- 중간 결과(3홀)는 `#25` 경로에서 `다음 홀` CTA와 incomplete 안내(`role=status`)를 사용.

## 기록된 이슈 / 후속

1. **실제 스크린리더 수동 검증** — 위 표의 미검증 환경 보완 (#26 인수 기준 잔여).
2. **Esc 일시정지·모달 포커스 트랩** — UI 가이드 §3.2에 있으나 MVP 플레이에 일시정지 모달이 없음.
3. **3D 캔버스 SR 상세** — 공·홀 위치를 실시간으로 읽히게 하지 않음. 상태 문구·스코어로 대체.
4. **메시지 카탈로그** — 문자열 하드코딩. 로컬화 아키텍처 후속에서 분리.
5. **코스 편집기** — 본 검증 범위 밖.

## 재실행

```bash
PAGES_BASE_PATH=/park_golf_web/ pnpm build
pnpm --dir tests/browser install --ignore-workspace
pnpm --dir tests/browser exec playwright install chromium
pnpm --dir tests/browser test:e2e -- specs/mvp-a11y.e2e.ts
```
