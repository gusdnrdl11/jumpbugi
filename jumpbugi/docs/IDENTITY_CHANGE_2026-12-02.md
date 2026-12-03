# 2026-12-02 사용자 식별·닉네임 전환 개선

후속 12/03 검사에서 실제 로컬 DB 24행의 UUID·당시 이름·원본·시각 보존과 미확인 15판의 사용자별 로컬 보존을 확인했다. 완전 오프라인 판도 분석 서버에 모으는 요청은 별도 [설계 검토](OFFLINE_ANALYTICS_DESIGN_2026-12-03.md)이며 아직 구현하지 않았다. 기존 식별/랭킹 정책을 바꾸거나 과거 데이터를 재분류한 결과가 아니다. [최종 회귀 결과](OFFLINE_SYNC_FINAL_2026-12-03.md).

상태: **구현·검증·공식 웹 배포 완료.** 웹 릴리스 `20261202-identity-1`, 소스 commit `d0902ced2e05d869552f844eb58491163f64c5b3`를 두 main에 반영했다. 공식 [Actions 46903478524](https://github.com/gusdnrdl11/jumpbugi/actions/runs/46903478524)의 검사·배포 성공과 2026-12-02 23:32 KST 공개 13파일·commit manifest 일치를 확인했다. 기존 게임 주소·QR코드·API 주소·데스크톱은 유지한다.

**후속 승인·반영:** 사용자의 “현재 내용 정리해서 commit 및 push 배포 하고” 요청으로 검토 대기 제한을 해제하고 위 commit을 배포했다. 아래 사전 검사·로컬 DB 결과를 새 운영 DB 쓰기 검사로 확대하지 않는다. 후속 [DBeaver 조회·분석 환경](DBEAVER_ANALYTICS_2026-12-02.md)은 별도 승인 범위다.

## 먼저 수행한 Git 작업

먼저 이전 배포 점검 완료본을 `ff7c219`로 공식·튜터링 main에 동기화했다. 이후 사용자 식별 개선을 `d0902ce`로 두 main에 Push하고 공식 웹만 배포했다. 튜터링 Pages·배포 워크플로 비활성과 공식 저장소 전용 조건은 유지한다.

## 기존 구조 분석과 원인

기존 `PlayerStore.setNickname()`은 같은 identity 객체의 `nickname`만 바꿨다. `LocalServerSync`도 그 객체와 UUID·자격을 공유했고 서버의 기존 UUID 등록 경로는 `players.nickname`을 갱신했다. 따라서 다른 사람이 같은 브라우저에서 이름만 바꿔도 같은 랭킹 UUID·최고점수로 이어졌다. `runs.nickname`은 당시 이름을 보존했지만 공동 랭킹은 같은 UUID의 현재 이름을 사용했다.

서버는 이미 `player_id`와 `run_id`를 키로 사용하고 이름으로 사용자를 병합하지 않는다. 사용자별 최고 결과 SQL·외래키·자격/시작 테이블도 기존 UUID 체계를 지원하므로 **서버 구현·DB 스키마·운영 데이터 마이그레이션은 필요하지 않다.**

## 변경한 식별 구조

```mermaid
flowchart LR
    Browser["로컬 브라우저 ID: 유지"] --> A["기존 UUID A · 기존 이름 · 기존 최고 기록"]
    Browser --> B["새 UUID B · 새 이름 · 기록 없음부터 시작"]
    A --> SyncA["기존 LocalServerSync A · A 자격 · A 대기열"]
    B --> SyncB["기존 LocalServerSync B · B 자격 · B 대기열"]
    SyncA --> API["기존 FastAPI · PostgreSQL"]
    SyncB --> API
```

| 저장 항목 | 처리 |
| --- | --- |
| `jumpbugi.web.v1.browser-id` | 새로 추가한 안정적인 로컬 브라우저 ID. 서버로 보내지 않음 |
| `jumpbugi.web.v1.identity` | 현재 랭킹 UUID·이름. 기존 브라우저의 최초 전환 전 UUID·이름을 그대로 수용 |
| `jumpbugi.web.v1.profiles` | 이 브라우저에서 사용한 UUID·이름을 보존하는 로컬 목록 |
| 기존 `results` | 원본 UUID·닉네임 유지. 현재 UUID의 기록·최고값만 표시하며 사용자별 최대 50개와 최고 기록 보존. 새 사용자 때문에 다른 UUID의 결과를 제거하지 않음 |
| 기존 `pending` / `cloud-pending`·`.status` | 키·원본·거부 메타데이터 유지. 각 클라이언트가 자신의 UUID 결과만 처리 |
| 기존 API 자격 키 | API 주소+UUID별 기존 키를 그대로 사용. A 자격을 B에게 넘기거나 덮어쓰지 않음 |

다른 닉네임을 저장하면 새 identity 객체·UUID를 만들고 개인 최고값을 0부터 집계한다. 기존 객체는 수정하지 않으므로 진행 중인 등록·저장 요청도 A의 UUID·이름·자격을 유지한다. 현재 이름을 공백 정리 후 그대로 재저장하면 전환하지 않는다. 과거 이름을 다시 사용해도 새 UUID이며 이름이 같다는 이유로 병합하지 않는다.

`BrowserServerSync`는 현재 사용자와 보존된 사용자 목록 중 대기 기록이 있는 사용자의 **기존 `LocalServerSync`를 재사용**한다. 큐 저장·정확한 ACK 확인·중복 방지·재시도 간격·Retry-After·영구 거부·서버 랭킹 갱신 구현은 재작성하지 않았다. 새 UUID의 클라이언트가 신규 등록을 먼저 완료한 뒤 해당 UUID 결과를 전송한다. 출처 불명 UUID의 큐를 임의 선점하거나 현재 사용자로 바꾸지 않는다.

여러 사용자의 랭킹 응답은 요청 순서로 적용한다. 최종 검토에서 A의 지연 응답이 B의 저장 후 목록을 덮는 경합을 재현하는 테스트가 1개 실패했고, 이전 요청의 응답을 무시하도록 보완한 뒤 전체 114개가 통과했다. 이전 클라이언트가 단순 상태 알림을 보낼 때도 과거 캐시로 목록을 되돌리지 않는다.

화면에는 새 사용자 시작 안내와 **현재 사용자 최고**를 표시한다. 기존 편집 가능 시점·문자/길이 검증·PC 키보드·터치 입력·게임 중 편집 금지는 유지한다. 저장 모듈도 새 캐시 태그로 불러와 이전 UUID 정책과 새 화면 코드가 섞이지 않게 했다.

## 완전 오프라인 판의 합의된 처리

현재 서버는 `run_starts`의 동일 UUID·판 시작 확인 없이 결과를 저장하지 않는다. 완전 오프라인에서 B를 생성하고 시작한 판도 이 기준을 만족하지 않는다. 사용자에게 이 충돌을 알렸고 **“기존 검증 유지, 미확인 판은 B의 브라우저 기록으로 보존”**으로 범위를 확인받았다.

- 변경 전 대기 결과는 A의 UUID·당시 이름·자격으로 유지한다.
- 변경 후 결과는 B의 UUID·당시 이름으로 저장하고 재접속 후에도 바꾸지 않는다.
- 온라인에서 시작 확인을 받은 판의 대기 결과는 기존 방식으로 자동 전송한다.
- 완전 오프라인 판도 B 등록 후 기존 전송 경로에서 판정받는다. 시작 미확인 422면 결과·큐·영구 거부 상태를 B에 보존하며 무한 재시도하지 않는다. A에게 귀속시키거나 시작 시각을 꾸미지 않는다.
- 새 정상 판은 이전 거부 기록과 독립적으로 서버에 저장·랭킹 갱신된다.

## 실제 검증 결과

| 검사 | 결과·범위 |
| --- | --- |
| Node 웹 검사 | **114개 PASS, FAIL/SKIP 0**. 기존 엔진·오디오·저장·API·오프라인 회귀 포함 |
| 기존 사용자 수용 | 기존 UUID·이름·1,993점·원본 결과 보존, 별도 브라우저 ID 생성·재접속 유지 PASS |
| 사용자 전환 | 새 UUID·최고값 초기화·B 결과 분리·과거 이름 재사용 시 신규 UUID·동명 미병합 PASS |
| 대기 기록 분리 | A/B 유효 결과 각각 원래 자격으로 재전송, 등록 ACK 선행·정확한 원본·큐 제거·랭킹 분리 PASS |
| 완전 오프라인 전환 | A 대기 기록 유지→B 생성·플레이→종료/재접속→A 유효 기록 전송·B 시작 미확인 결과 보존 PASS |
| 동시성·보관 | A 저장 중 B 전환의 원본/이름 보존, 과거 캐시·지연 응답이 B의 최신 랭킹을 덮지 않음, B 50판 초과 후에도 A 기록 보존 PASS |
| 로컬 FastAPI·PostgreSQL | **28개 PASS, FAIL/SKIP 0**. 실제 PostgreSQL의 자체 임시 스키마. 신규 A/B 분리·기존 A 행 불변·B 최고값 별도·동명 다른 UUID·시작 미확인 거부 포함 |
| 릴리스 검사 | **4개 PASS**. 기존 API/기록 버전 `0.1.0`, 저장/API/오디오 캐시 태그 일치 |
| PC·모바일 오프라인 브라우저 | Chrome·Edge PC·390px Chrome 모바일 모사 **24묶음 PASS**. 실제 프로세스 종료/재시작, UUID·대기열 보존, 자동 복구·응답 유실 중복 방지·영구 거부 보존·새 판 저장·화면 넘침 없음 |
| 실제 브라우저+로컬 API/DB | Chrome·Edge·모바일 모사 3환경에서 A/B 자연 플레이 총 **6건** 저장·재접속·두 UUID 랭킹/비밀값 분리 PASS. 직접 SQL 자료의 UUID·판 ID·이름·점수·시간 **6행 정확히 일치** |
| 테스트 정리 | 자체 임시 API 정상 종료·생성한 임시 스키마 삭제 완료. 기존 로컬 데이터와 운영 DB는 정리 대상이 아님 |

첫 로컬 DB preflight는 연결 시간 초과였다. 기존 `server/local.py test`의 실행 상태 확인/기동 경로로 재실행한 최종 결과는 위 28개 전체 PASS다. 릴리스 테스트의 임시 파일 권한과 Node/브라우저 프로세스 제한은 허용된 로컬 실행 환경에서 검사했다. 의존성의 기존 TestClient deprecation 경고는 패키지나 운영 설정을 바꾸지 않고 기록한다.

브라우저 API 장애는 가로채기로 모사했고 별도의 결합 검사는 실제 **로컬** PostgreSQL을 사용했다. 이 둘을 실제 Oracle 신규 저장 검사로 표현하지 않는다. 운영 Oracle DB 쓰기·스키마 변경·마이그레이션·서비스 재시작은 **0건**이다. 운영 보안·백업·과금 보호 설정을 변경하지 않았다.

## 수정 파일

- 실행: `web/src/storage.js`, `web/src/api.js`, `web/src/app.js`, `web/index.html`, `web/release.json`.
- 검사: `web/tests/storage.test.js`, `web/tests/identity.test.js`(신규), `server/tests/test_public_api.py`.
- 도구: `tools/verify_offline_sync.mjs`, `tools/verify_cloud_backend.mjs`, `tools/verify_release_contract.py`.
- 안내: `AGENTS.md`, `README.md`, `web/README.md`, `docs/ARCHITECTURE.md`, `docs/BACKEND.md`, `docs/OFFLINE_SYNC.md`, `docs/WEB_REVIEW.md`, `docs/CHANGELOG.md`, 이 보고서.

`server/main.py`·`server/schema.sql`·의존성·배포 워크플로·데스크톱 소스는 변경하지 않았다. 테스트는 서버의 기존 동일 UUID 이름 갱신 기능도 회귀 검사하며, 그 기능을 새 웹의 사용자 전환 정책으로 사용하지 않는다.

## 남은 범위·재현 근거

구현상 확인된 미해결 실패는 없다. Git 반영·공식 Pages 배포·공개 파일 대조는 완료했다. 실제 Oracle 신규 플레이 쓰기 검사는 이번 배포에서 반복하지 않았으며 실물 휴대폰·Safari·개인 대기열 직접 검사는 별도 미확인이다. 서버 시작 미확인 판은 합의대로 로컬에 보존한다. 과거 이름 입력으로 기존 UUID에 복귀하는 계정 기능은 추가하지 않았다.

Git 제외 근거:

- `output/identity-verification-summary.json`.
- `web/.qa/offline-sync/1796221255155-14192/report.json` 및 PC/모바일 화면.
- `web/.qa/cloud-backend/1796221330922-50712/report.json`.
- `output/jumpbugi_cloud_stage_6bf69af6fac746309a0ac1a27d1aa5e1-database.json`(로컬 시험 데이터만).

Git 루트의 Node 검사는 `node --test jumpbugi/web/tests/*.test.js`, 릴리스 검사는 `python -B jumpbugi/tools/verify_release_contract.py`다. `jumpbugi/`에서 기존 `.venv\Scripts\python.exe -B server/local.py test`로 격리 DB 회귀를 실행한다. 오프라인 브라우저 도구는 `node jumpbugi/tools/verify_offline_sync.mjs`이며 운영 모드가 없다. 결합 도구는 별도 로컬 임시 API 준비 후 `node jumpbugi/tools/verify_cloud_backend.mjs`의 기본 후보 모드만 사용했다. 비밀값·DB 연결정보는 보고서·Git에 넣지 않는다.
