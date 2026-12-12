# 기여 안내

작업을 시작하기 전에 [공통 지침](AGENTS.md)과 [협업 절차](agents/WORKFLOW.md)를 읽습니다. GitHub에서 담당 이슈와 선행 작업을 확인하고 독립 클론 또는 worktree에서 역할별 브랜치를 만듭니다.

## 개발 환경

Node.js 22.13 이상인 22.x와 루트 `package.json`의 `packageManager`에 지정된 pnpm 버전을 사용합니다.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

## 검증

```sh
pnpm lint
pnpm typecheck
pnpm test
PAGES_BASE_PATH=/park_golf_web/ pnpm build
pnpm preview --host 127.0.0.1
```

빌드에 사용한 base path에서 HTML과 번들이 함께 로드되는지 확인합니다. 프로젝트 Pages 빌드의 경로는 `/park_golf_web/`입니다. GitHub Actions의 `Validate workspace` 작업에서 설치부터 빌드까지 실행합니다.

PR에 연결 이슈, 변경 범위, 검증 결과, 데이터 출처를 기록합니다. 공통 계약 변경은 [검토 절차](agents/REVIEW.md)에 따라 두 역할의 검토를 요청합니다.
