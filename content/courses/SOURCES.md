# 초기 코스 데이터 출처 및 재현 수준 기록 (`#17`)

본 디렉터리의 코스 JSON은 `@park-golf/contracts` v1 계약과 `@park-golf/course-engine` 런타임 검증을 통과하는 초기 MVP 코스 데이터입니다.

## 코스 목록

| 파일 | 코스 ID / 버전 | 재현 수준 (`reconstruction`) | 확인된 공식 제원 | 게임 디자인 추정 항목 | 출처 및 라이선스 |
|---|---|---|---|---|---|
| `practice-1hole.json` | `practice-1hole` / `0.1.0` | `fictional` (가상) | 해당 없음 (100% 자체 제작 가상 홀) | 전체 지형·표면·거리(48m, Par 3) | Park Golf Web 원작 (저장소 LICENSE) |
| `songdo-inspired-3hole.json` | `songdo-moonlight-inspired-3hole` / `0.1.0` | `inspired` (Level 1 — 영감형) | 인천시설공단 송도 달빛공원 파크골프장 A코스 공식 홀 거리·파 (1홀 54m/Par3, 2홀 80m/Par4, 8홀 130m/Par5) | 2D 평면 좌표, 높이 격자(언듈레이션), 페어웨이·벙커·그린 다각형 배치 | 인천시설공단 공식 안내(`https://www.insiseol.or.kr/park/songdo/rental/golf.jsp`, 확인일 2026-12-12). 사실 제원(거리·파)만 참조했으며 안내도 이미지나 지도 타일을 복제하지 않았습니다. |

## 비제휴 고지

본 프로젝트는 독립 오픈소스 웹 게임이며 인천시설공단 또는 대한파크골프협회와 공식 제휴 관계가 없습니다. `songdo-inspired-3hole.json`은 공식 배치도나 정밀 측량 데이터가 아닌 영감형(`inspired`) 코스임을 메타데이터와 UI에 명확히 표기합니다.
