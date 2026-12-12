# 브라우저 통합 테스트 (`tests/browser/`, `#24`)

Playwright를 사용하여 GitHub Pages 배포 경로(`/park_golf_web/`)로 빌드된 정적 웹 앱을 데스크톱(`1280×800`)과 모바일(`390×844`, 터치) 뷰포트에서 검증합니다.

## 검증 범위

1. **정적 경로 및 로딩 무결성**: `/park_golf_web/` 하위에서 로그인 없이 로드되며 `pageerror`·4xx/5xx 에셋 오류가 없는지 검증합니다.
2. **첫 홀 완료 및 스코어·결과 화면**: `0°/72%` 일반 샷 + `294°/47%` 퍼트로 2타 홀인, 결과 화면 표시 및 `다시 플레이` 초기화 흐름을 검증합니다.
3. **연습 경계 복귀 및 재시작**: 경계 이탈 시 1타 기록·이전 위치 복귀와 `다시 시작` 초기화를 검증합니다.
4. **뷰포트·접근성**: 수평 오버플로 없음 및 주 액션 버튼(`샷`) 높이 `>= 44px`을 검증합니다.
5. **실패 재현 아티팩트**: 실패 시 `trace`, `screenshot`, `video`를 `tests/browser/test-results/`에 자동 보존합니다.

## 실행 방법

```bash
# 1. 배포 경로 기준으로 정적 웹 앱 빌드
PAGES_BASE_PATH=/park_golf_web/ pnpm build

# 2. 브라우저 테스트 패키지 의존성 설치 (루트 워크스페이스와 독립)
pnpm --dir tests/browser install --ignore-workspace

# 3. CI/일반 환경: Playwright Chromium 설치 후 실행
pnpm --dir tests/browser exec playwright install chromium
pnpm --dir tests/browser test:e2e

# (선택) 로컬에 설치된 Chrome으로 빠르게 실행할 때
PLAYWRIGHT_CHANNEL=chrome pnpm --dir tests/browser test:e2e
```

## CI 연동 권장 잡 (`.github/workflows/` Codex 협의용)

루트 워크플로(`.github/workflows/ci-pages.yml`)는 Codex 소유이므로 본 PR에서 직접 수정하지 않습니다. 후속 CI 연동 시 `PAGES_BASE_PATH=/park_golf_web/ pnpm build` 이후 독립 잡에서 `pnpm --dir tests/browser install --ignore-workspace && pnpm --dir tests/browser exec playwright install --with-deps chromium && pnpm --dir tests/browser test:e2e`를 실행하고 실패 시 `tests/browser/test-results/` 및 `tests/browser/playwright-report/`를 아티팩트로 업로드하는 구성을 권장합니다.
