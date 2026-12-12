# 프로젝트 상태

**단계 · BOOTSTRAP**

워크스페이스, 초기 타입 계약, 정적 앱 진입점, CI 및 Pages 워크플로를 부트스트랩 리뷰 범위로 정한다. 첫 플레이 가능 홀은 기초 작업의 병합 이후 통합한다.

| 전환 조건 | 상태 |
| --- | --- |
| 아키텍처, 소유권, 계약 및 검증 명령 | 부트스트랩 브랜치에 작성 |
| 초기 GitHub 라벨과 이슈 | [초기 백로그](https://github.com/meetrick/park_golf_web/issues)에서 역할과 선행 작업을 추적 |
| GitHub Actions 실행 | 부트스트랩 PR에서 현재 커밋의 `Validate workspace` 결과 확인 |
| Cursor와 Antigravity 검토 및 독립 승인 | PR에서 두 역할 검토와 독립 GitHub 승인을 기록 |
| 기본 브랜치 보호 | `main` 보호 및 적용 규칙이 비활성이다. 소유자가 설정을 승인한다. |
| GitHub Pages 배포 | 배포 소스를 GitHub Actions로 설정했다. 승인된 코드가 병합된 뒤 첫 배포와 브라우저 로딩을 확인한다. |

부트스트랩 PR이 검토·병합되고 완료 조건이 확인된 뒤, 별도의 검토를 거쳐 단계 값을 `MVP_DEVELOPMENT`로 바꾼다.
