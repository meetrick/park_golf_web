# 프로젝트 상태

**단계 · MVP_DEVELOPMENT**

첫 마일스톤은 로그인 없이 한 홀을 시작해 방향과 세기를 조작하고, 공을 컵에 넣어 타수를 확인하는 것입니다. 통합 이슈는 [첫 플레이 가능 홀 #22](https://github.com/meetrick/park_golf_web/issues/22)에서 추적합니다. 3홀 라운드 [#25](https://github.com/meetrick/park_golf_web/issues/25) 이후 MVP 접근성 검증은 [ACCESSIBILITY_MVP.md](ACCESSIBILITY_MVP.md)·[#26](https://github.com/meetrick/park_golf_web/issues/26)에서 기록합니다.

## 부트스트랩 완료 근거

| 전환 조건 | 확인 결과 |
| --- | --- |
| 아키텍처, 모듈 경계, 소유권 및 공유 계약 | [아키텍처 명세](ARCHITECTURE.md)와 `packages/contracts`를 [PR #31](https://github.com/meetrick/park_golf_web/pull/31)에서 검토하고 병합 |
| 워크스페이스와 개발 명령 | [기여 안내](../CONTRIBUTING.md)의 고정 설치, 린트, 타입 검사, 테스트 및 정적 빌드가 [main CI](https://github.com/meetrick/park_golf_web/actions/runs/48973522603)에서 통과 |
| GitHub 백로그와 선행 관계 | [초기 이슈 30건](https://github.com/meetrick/park_golf_web/issues)에 단일 담당 역할을 부여하고 선행 관계 42건을 연결. 부트스트랩·계약·CI 이슈 #1–#3 완료 |
| 부트스트랩 검토 및 병합 | Cursor와 Antigravity의 검토를 거쳐 [PR #31](https://github.com/meetrick/park_golf_web/pull/31)과 [연구 PR #32](https://github.com/meetrick/park_golf_web/pull/32)를 병합 |
| 브랜치 보호 | `main`은 PR, GitHub Actions의 `Validate workspace`와 최신 기준 브랜치를 요구하며 관리자에게도 적용. 소유자가 승인한 단일 계정 정책에 따라 [역할별 기술 검토를 기록](https://github.com/meetrick/park_golf_web/pull/31#issuecomment-7644836470) |
| GitHub Pages | [main 배포](https://github.com/meetrick/park_golf_web/actions/runs/48973522603) 성공. 최초 배포에서 데스크톱·모바일의 HTML과 번들 로딩 확인 [#3](https://github.com/meetrick/park_golf_web/issues/3) |

## 첫 홀 선행 작업

- 공 물리 [#4](https://github.com/meetrick/park_golf_web/issues/4)는 공유 계약 [#2](https://github.com/meetrick/park_golf_web/issues/2)를 사용합니다.
- 규칙 엔진 [#19](https://github.com/meetrick/park_golf_web/issues/19)과 스코어카드 [#20](https://github.com/meetrick/park_golf_web/issues/20)는 [공식 규칙 조사 #12](https://github.com/meetrick/park_golf_web/issues/12)의 검증 결과를 따릅니다.
- 렌더링 [#9](https://github.com/meetrick/park_golf_web/issues/9)과 모바일 조작 [#10](https://github.com/meetrick/park_golf_web/issues/10)을 통합합니다.
- 초기 코스 [#17](https://github.com/meetrick/park_golf_web/issues/17)는 [코스 스키마 검증 #16](https://github.com/meetrick/park_golf_web/issues/16)을 통과해야 합니다.
