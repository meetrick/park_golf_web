# 초기 코스 데이터 출처 및 재현 수준 기록 (`#17`, `#83`)

본 디렉터리의 코스 JSON은 `@park-golf/contracts` v1 계약과 `@park-golf/course-engine` 런타임 검증을 통과하는 수도권(서울·인천·경기) 초기 코스 데이터입니다.

## 코스 목록

| 파일 | 권역 | 코스 ID / 버전 | 재현 수준 (`reconstruction`) | 확인된 공식 제원 | 게임 디자인 추정 항목 | 출처 및 라이선스 |
|---|---|---|---|---|---|---|
| `practice-1hole.json` | 가상 | `practice-1hole` / `0.1.0` | `fictional` (가상) | 해당 없음 (100% 자체 제작 가상 홀) | 전체 지형·표면·거리(48m, Par 3) | Park Golf Web 원작 (저장소 LICENSE) |
| `songdo-inspired-3hole.json` | 인천 | `songdo-moonlight-inspired-3hole` / `0.1.0` | `inspired` (Level 1 — 영감형) | 인천시설공단 송도 달빛공원 파크골프장 A코스 공식 홀 거리·파 (1홀 54m/Par3, 2홀 80m/Par4, 8홀 130m/Par5) | 2D 평면 좌표, 높이 격자(언듈레이션), 페어웨이·벙커·그린 다각형 배치 | 인천시설공단 공식 안내(`https://www.insiseol.or.kr/park/songdo/rental/golf.jsp`, 확인일 2026-12-12). 사실 제원(거리·파)만 참조했으며 안내도 이미지나 지도 타일을 복제하지 않았습니다. |
| `noeul-inspired-3hole.json` | 서울 | `seoul-noeul-inspired-3hole` / `0.1.0` | `inspired` (Level 1 — 영감형) | 서울시 서부공원여가센터 월드컵공원·노을공원 파크골프장 제2구장 18홀 1,110m / Par 66 (A 535m, B 575m), 구릉형 공원 특성 | 개별 3홀 거리·파(50m/Par3, 72m/Par4, 115m/Par5), 2D 좌표, 높이 격자, 벙커·그린 배치 | 서울시 공식 안내(`https://mediahub.seoul.go.kr/archives/2019160`, `https://yeyak.seoul.go.kr/web/reservation/selectReservView.do?rsv_svc_id=S261015133638049762`, 확인일 2026-12-12). 사실 제원 요약만 참조했으며 도면·사진을 복제하지 않았습니다. |
| `gapyeong-inspired-3hole.json` | 경기 | `gyeonggi-gapyeong-inspired-3hole` / `0.1.0` | `inspired` (Level 1 — 영감형) | 가평군시설관리공단 가평 대성리 파크골프장 공인 36홀 (공단 안내 기준 A 645m / B 644m / C 661m / D 626m), 북한강변 평탄·완경사 특성 | 개별 3홀 거리·파(56m/Par3, 84m/Par4, 120m/Par5), 2D 좌표, 높이 격자, 워터·벙커·그린 배치 | 가평군시설관리공단 공식 시설 안내(`https://www.gpfmc.or.kr/page/selectPage.do?muNo=474`, 확인일 2026-12-12). 사실 제원 요약만 참조했으며 도면·사진을 복제하지 않았습니다. |

## 비제휴 고지

본 프로젝트는 독립 오픈소스 웹 게임이며 서울시 서부공원여가센터, 인천시설공단, 가평군시설관리공단 또는 대한파크골프협회와 공식 제휴 관계가 없습니다. `songdo-inspired-3hole.json`, `noeul-inspired-3hole.json`, `gapyeong-inspired-3hole.json`은 공식 배치도나 정밀 측량 데이터가 아닌 영감형(`inspired`) 코스임을 메타데이터와 문서에 명확히 표기합니다.
