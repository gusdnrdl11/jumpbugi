# 2026-12-04 오프라인 분석 수집 구현·검증·배포

- 대상: 공식 `gusdnrdl11/jumpbugi/main`의 웹, 기존 Oracle FastAPI·PostgreSQL
- 승인: 별도 분석 테이블·registry·통합 뷰, 기존 계정의 뷰 SELECT 추가, 필요한 백엔드 재시작, 검증 후 Commit·Push·공식 배포
- 버전: 웹/API **`0.2.0`**, 게임 기록 계약 **`0.1.0`**, 웹 릴리스 **`20261203-offline-analysis-1`**
- 현재 단계: **구현·로컬 필수 검사·운영 반영·공식 Push/Pages·실제 운영 수집·조회 CSV·새 데이터 포함 백업/독립 복원 PASS. 기술 운영 가능 판정 GO.** 실물 모바일·Safari·NIC 차단·새 뷰의 사용자 GUI Export는 미확인으로 구분한다.
- 기존 주소·QR: `https://gusdnrdl11.github.io/jumpbugi/` 유지. 튜터링 자동 배포는 비활성 상태를 유지한다.
- 근거: [설계와 후속 승인](OFFLINE_ANALYTICS_DESIGN_2026-12-03.md), [최초 검증의 실패/범위](OFFLINE_SYNC_FINAL_2026-12-03.md), [구현·배포 승인 요청](prompts/2026-12-04-offline-analytics-implementation-and-release.md)

## 구현과 기존 데이터 경계

기존 `players`·`runs`·`player_credentials`·`run_starts`의 행·UUID·컬럼·공식 랭킹 SQL을 유지했다. 새 객체는 다음 세 개다.

| 객체 | 역할 |
| --- | --- |
| `run_ingest_registry` | 인증된 UUID별 최초 온라인/분석 경로를 고정. 검증 실패 이후에도 경로 예약을 보존하고 다른 사용자·다른 경로 재사용을 거절 |
| `offline_analysis_runs` | 명확히 오프라인에서 시작한 새 판의 UUID·당시 닉네임·점수·생존시간·버전·플레이/서버 수신 시각 등을 원본대로 수집 |
| `play_analysis` | `runs`와 분석 테이블의 명시적 컬럼을 합친 일반 조회 뷰. 원본 테이블 데이터를 별도로 복제하지 않음 |

뷰는 새 검증 근거를 가진 `verified_online`, 소급 검증하지 않은 기존 결과 `ranked_legacy`, 분석용 `unverified_offline`을 구분한다. 미검증의 `ranking_eligible`·`prize_eligible`은 FALSE다. 기존 랭킹은 `runs`만 읽으므로 분석 테이블의 높은 점수가 섞이지 않는다. 실제 경품 지급 기능은 현재 없으며, 이 플래그가 지급 기능 구현이나 기존 기록의 수상 자격 확인을 뜻하지 않는다.

같은 브라우저에서 닉네임을 바꾸면 새 랭킹 UUID·기록 없음으로 시작한다. 브라우저 ID는 계속 로컬 값이며 서버에 보내지 않는다. 이전 UUID·이름·최고값·자격·대기 원본은 유지한다. 같은 이름으로 UUID를 병합하지 않으며, A의 과거 원본은 A로, B의 새 기록은 B로 전송한다.

## 브라우저 수집·재전송과 서버 검사

판 시작 시 새 판의 종류·소유자를 UUID별 canonical `.capture.run.<run_id>`·`.capture.origin.<run_id>` 키에 보존한다. 기존 원본 대기열·backoff·Retry-After·ACK·중복 방지 구현을 재사용한다. 공유 메타데이터 맵은 보조 자료이며 다른 탭/UUID의 항목을 덮어쓰지 않는다.

명확히 오프라인으로 시작한 새 판만 사용자 등록과 `api_version=0.2.0`·`offline_analysis_v1` 지원 확인 후 분석 형식으로 자동 제출한다. 구형 보류·출처 불명·온라인 검증 실패 결과를 분석 경로로 바꾸지 않는다. 새 메타데이터가 유실되면 원본을 보존하고 경로를 임의 추측하지 않는다. 저장 ACK는 원본 필드와 수집 종류·랭킹/경품 제외 플래그가 맞아야 해당 원본만 제거한다.

분석 입력에도 기존 소유권·정확한 Origin·유한한 숫자/범위·게임 버전/장애물·**7일 제출 창과 5분 미래 허용·4KiB 본문·공유 요청률/연결 제한**을 유지했다. 충족할 수 없는 서버 시작·서버 경과 시간 확인만 분석 경로에서 생략한다. 미검증 데이터는 실제 오프라인 플레이/점수의 진위를 서버가 인증한 자료가 아니다. 식별자·소유권조차 확인할 수 없는 비정상 요청을 인증된 수집 경로 증거로 기록할 수는 없다.

신규 분석 저장은 서버 여유 **1,000,000,000 bytes 미만이면 503으로 보류**하며 큐 원본은 남는다. 이미 저장된 동일 원본은 저용량 상황에서도 ACK하고 기존 온라인 경로는 유지한다. 이 admission 검사는 누적 테이블·registry·인덱스·WAL·백업 크기의 hard cap이나 공간 예약이 아니다. 기존 디스크/트래픽 감시와 실제 증가량 관찰을 계속해야 한다.

## 로컬 최종 검사

최종 브라우저/DB 실행은 **2026-12-04 04:11:43~04:13:51 KST**다. 실행 전후 소스 해시가 일치했고 운영 서버에는 접속하지 않았다. 실제 로컬 PostgreSQL의 자체 임시 스키마와 loopback 공개 모드 API를 사용했다.

| 항목 | 판정 | 실제 근거 |
| --- | --- | --- |
| 웹 단위/회귀 | **PASS 128개** | 원본 큐·A/B UUID·기존 보류·capability·ACK·메타데이터 유실·탭 경합 포함 |
| 실제 PostgreSQL/API | **PASS 42개** | 기존 28개와 새 경로·형식·소유권·동시성·랭킹 제외·구형 호환·저용량/수집 중단 회귀 |
| 동시 요청 반복 | **PASS 60회** | 동일 분석 제출·온라인/분석 경로 충돌. 중복 unique 제약의 간헐 오류를 고친 뒤 반복 통과 |
| CSV 분석 | **PASS 14개** | 기존 공식 출력 유지, 검증별 별도 출력·중복/고아 UUID·상태/플래그·시각/범위·일관된 스냅샷 검사 |
| 릴리스 계약 | **PASS 6개** | 웹/API 버전·게임 계약·capability·캐시 태그·공식 저장소/주소 |
| 운영 적용 도구 안전 검사 | **PASS 15개** | 고정 경로·백업·guard·기존 데이터/권한·실패/복구 경계 |
| 격리 모의 API 브라우저 회귀 | **PASS 27묶음** | 3환경×9묶음. 새 분석 ACK·기존 보류 비재분류·원본/재시도·UI 포함 |
| PC·모바일 모사 실제 수집 | **PASS: 3환경×5시나리오** | Chrome PC·Edge PC·Chrome 390×844 터치 모사. 환경별 검증 8행·분석 7행·구형 보류 1건 |
| 로컬 실제 DB 대조 | **PASS** | 6 UUID·검증 24행·분석 21행·통합 45행·registry 48행. 유효 판 누락·중복 없음 |
| 독립 dump 복원·조회 권한 | **PASS** | 새 테이블/뷰의 모든 행·조회 지문 일치. 뷰 SELECT, raw/쓰기 거부, 자체 임시 DB·역할 정리 |
| 실제 세 CSV→Pandas | **PASS** | 동일 read-only snapshot의 입력 3개, 공식/미검증 24/21행, 출력 12개(11 CSV+summary.json) |

다섯 시나리오는 온라인 시작 후 단절, 완전 오프라인 복수 판, 오프라인 닉네임 A→B, 대기를 둔 정상 브라우저 종료·재접속, 반복 단절/commit 전후 응답 유실이다. 낮은 점수의 후속 판도 저장했고 정확한 저장 ACK를 받은 원본만 큐에서 제거했다. 구형 보류 3건은 임의 분석 경로로 바꾸지 않았다.

PC는 Chrome 158.0.8127.107·Edge 158.0.4370.45, 모바일은 Chrome의 터치/화면 모사다. **실물 휴대폰·Safari·실제 NIC 회선 차단은 미확인**이다. 모의 online/offline 이벤트와 전송 실패를 제어한 검사이며 실제 서버를 임의 중단한 것이 아니다.

증거는 Git 제외 `output/offline-analysis-local-20261203T191143Z/`의 `report.json`·`database-report.json`·화면·합성 dump/CSV에 있다. 테스트 도구·파일이 존재한다는 사실을 통과 근거로 삼지 않고 실제 실행 결과를 구분한다.

격리 모의 API의 별도 증거는 `web/.qa/offline-sync/1796325825253-27536/report.json`이다. 실제 PostgreSQL 검사나 공개 운영 저장과 구분한다.

### 구현 검토에서 발견한 문제와 보완

- registry의 PK와 복합 UNIQUE가 겹친 동시 제출에서 간헐 503을 재현했다. 특정 unique만 지정하던 예약을 `ON CONFLICT DO NOTHING`과 잠금 후 소유자/경로 재확인으로 바꾸고 60회 반복 검사를 통과했다.
- 공유 메타데이터 맵의 탭 경합과 신규 종류 유실이 legacy 온라인으로 오인될 수 있었다. UUID별 canonical 키·출처 표식과 유실 시 보류, 실제 교차 쓰기 검사를 추가했다. 기존 legacy 원본은 자동 분석 전환하지 않는다.
- 구형 백엔드 복귀 시 registry 보호가 사라질 수 있어 수집만 중지하는 스위치를 추가하고 동일 offline UUID의 온라인 재사용 거부를 검사했다.
- 운영 도구의 stdin 소스 주입 형식과 실제 백업 manifest의 archive 이름 비교를 사전 검사에서 보완했다. 최초 구문 거절은 원격 변경 실행 전 발생했고, 수정 후 안전 검사·백업 확인·실제 적용이 통과했다. 이를 운영 데이터/서비스 변경 실패와 혼동하지 않는다.

## 운영 백업·마이그레이션 준비

**2026-12-04 04:14:42 KST** 기존 정책의 도구로 새 private DB/config 백업을 생성했다. dump SHA256·전체 해독·독립 임시 DB 복원·기존 서비스 PID/행 수 보존이 PASS다. 백업 전후 `players=36`, `runs=177`이며 복원에서 자격 34·시작 178을 포함한 네 테이블 건수가 일치했다. 백업 전후 디스크 여유는 약 **46.34GB**다. 운영 DB 자체를 restore하지 않았다.

추가 DDL은 이 백업을 복원한 자체 clone에서 먼저 실행해 기존 177개 결과를 모두 `ranked_legacy`로 조회하고 기존 행 보존·뷰 SELECT·DML 42501 거부를 확인했다. 운영 DB 이름 검사만 clone에 맞춘 시험 사본을 사용했으며 원래 운영 마이그레이션의 `jumpbugi` guard는 유지했다. clone은 이름·OID 확인 후 정리했다. 증거는 `output/offline-production-backup.json`·`offline-migration-preflight.json`이다.

## 운영 백엔드·권한 반영

**2026-12-04 04:20:16 KST** 운영 적용이 PASS다. 고정된 기존 설치 경로의 `main.py`·`schema.sql`이 최종 검증 소스 해시와 일치하며 `jumpbugi`만 재시작했다. 신규 DDL·통합 뷰·추가 SELECT를 반영하고 API `0.2.0`·capability·실제 DB·정확한 CORS·랭킹 GET·외부 Origin 거절을 확인했다.

| 항목 | 판정 | 적용 직후 관측 |
| --- | --- | --- |
| 기존 데이터/UUID | **PASS** | 이전 네 테이블 행 지문 보존. 기준 177판 이후 정상 서비스에서 1판이 증가해 적용 직후 `runs=178`, `run_starts=179`, 사용자 36 |
| 신규 객체·소유권 | **PASS** | registry·분석 테이블·뷰 생성, 기존 앱 소유자 유지. 직후 registry 0행·분석 0행·뷰 178 legacy행 |
| 기존 역할/ACL | **PASS** | 계정 설정·기존 권한 유지, 새 뷰 SELECT만 추가 |
| 운영 조회 역할 | **PASS** | `jumpbugi_analytics_ro`로 뷰 178행, 당시 최고 3,398점, eligibility 모순 0건 |
| 금지 권한 | **PASS** | raw 분석/registry·자격 조회 및 INSERT/UPDATE/DELETE 등 9개 EXPLAIN/조회가 SQLSTATE 42501 |
| 서비스·보호 정책 | **PASS** | Nginx·PostgreSQL·SSH PID 유지, 보호 설정 26경로 비교 유지. 허용한 `jumpbugi`만 재시작 |
| 유료 자원·DB 복구/삭제 | **없음** | 새 유료 자원·운영 DB restore·기존 행 삭제/초기화 없음 |

적용 직후 건수는 영구 고정값이 아니며 실제 플레이로 증가할 수 있다. 위의 정상 신규 1판을 데이터 변경·손실로 오인하지 않는다. 운영 사용자의 닉네임·UUID·자격·원시 행을 공개 문서/Git에 넣지 않았다. 증거는 `output/offline-production-apply.json`·`offline-production-backend.json`·`offline-production-role.json`이다.

## DBeaver와 CSV

기존 로컬 연결과 운영 `Jumpbugi-Oracle-ReadOnly`의 SSH 22·내부 PostgreSQL 5432·기존 개인키/비밀번호는 바꾸지 않는다. 역할은 계속 `players`·`runs`·`play_analysis` SELECT만 허용하며 raw 분석 테이블·registry·자격과 쓰기는 금지다. 기존 PUBLIC TEMP 예외·연결 수 3·기본 read-only·statement/lock/idle 제한·소유권/멤버십 부재도 유지했다.

현재 승인된 뷰에서 다음 SELECT로 구분할 수 있다. 아래 쿼리는 데이터를 변경하지 않는다.

```sql
SELECT verification_status, COUNT(*) AS play_count
FROM public.play_analysis
GROUP BY verification_status
ORDER BY verification_status;
```

`server/ops/analytics_queries.sql`의 기존 CSV 두 쿼리는 유지하고 통합 CSV 쿼리를 추가했다. DBeaver에서는 해당 결과를 헤더 포함·UTF-8로 `play_analysis.csv`에 별도 Export한다. 플레이/수신 시각의 UTC ISO `Z`와 검증 종류·랭킹/경품 플래그를 보존한다. 같은 시점의 `players.csv`·`runs.csv`와 함께 사용하며 서로 다른 스냅샷을 조용히 합치지 않는다.

```powershell
python -B tools/analyze_play_csv.py --players output/analytics-input/players.csv --runs output/analytics-input/runs.csv --play-analysis output/analytics-input/play_analysis.csv --output-dir output/analytics
```

프로젝트 `jumpbugi/` 기준이다. 선택 인자를 생략하면 기존 공식 7종 CSV·summary를 유지하고 지정하면 분석용 4종 CSV를 추가한다. 미검증 점수를 공식 최고점/주간 랭킹 출력에 섞지 않는다. CSV는 수동 스냅샷이며 자동 동기화되지 않는다.

공개 수집 후 **04:39:38 KST** 실제 운영 조회 역할로 같은 snapshot의 사용자 42행·공식 결과 202행·통합 223행을 세 CSV로 추출하고 Pandas 12산출물을 확인했다. 통합은 `ranked_legacy=178`·`verified_online=24`·`unverified_offline=21`이며 미검증은 공식 분석에 섞이지 않았다. 원시 운영 자료는 Git 제외 `output/offline-operating-export-20261203T193938Z/`에만 보관한다. **새 뷰의 사용자 DBeaver GUI Export는 미확인**이며 서버 역할/실제 CSV 검사와 구분한다. 사용자는 기존 운영 조회 연결에서 위 SELECT를 실행하고 쿼리 파일의 통합 결과를 UTF-8/헤더 포함 CSV로 내보내면 된다. 비밀번호·키를 채팅에 보낼 필요가 없다.

## 최종 공개 반영

| 항목 | 판정 | 실제 근거 |
| --- | --- | --- |
| 기능 소스 Commit ID | **PASS** | `282b08d54be4c893f1d7674766e67bb53ab744d3` |
| 공식·튜터링 main Push | **PASS** | 기능 소스 `282b08d`를 두 main에 반영, 튜터링은 소스 보관만 유지 |
| GitHub Actions·공식 Pages | **PASS** | [Actions 47186090947](https://github.com/gusdnrdl11/jumpbugi/actions/runs/47186090947) verify/deploy success. 04:34 KST 공개 13파일과 deployment manifest의 기능 SHA 일치 |
| 공개 온라인→`runs` | **PASS** | 실제 3환경의 24판, 당시 UUID·이름·모든 원본 필드·최초 수신 시각을 직접 SQL 대조 |
| 공개 완전 오프라인→분석 테이블 | **PASS** | 실제 3환경의 21판, 복구 자동 전송·A/B 분리·재기동·중복 방지·공식 랭킹/경품 제외 |
| 통합 뷰·실제 운영 CSV/Pandas | **PASS** | 42/202/223행의 같은 snapshot 입력 3개·출력 12개, 검증별 집계 분리 |
| 새 운영 데이터 포함 백업/독립 복원 | **PASS** | 6테이블·분석 21행·registry 48행 포함 실제 managed dump와 독립 복원·OID 정리 |
| 튜터링 배포 비활성 유지 | **PASS** | Pages 404, 워크플로 `disabled_manually` 재확인 |
| 실물 모바일·Safari·실제 NIC/새 뷰 GUI Export | **미확인** | 실제 PC Chrome/Edge 자동 실행·모바일 터치 모사·서버 역할/CSV 확인과 구분 |

**04:34:11~04:37:46 KST 공개 실행**에서 QA UUID 6개로 환경별 검증 8판·분석 7판·구형 보류 1건과 정상 브라우저 재시작 1회를 확인했다. 적용 전 178판에서 공식 202판으로, 사용자 36→42·자격 34→40·시작 179→203으로 증가했다. 통합 뷰는 223행이고 registry는 48행이다. QA 45판은 `QA수집A/B`와 비공개 시험 UUID 목록으로 구분해 보존하며 삭제하지 않았다. 구형 보류 3건은 계속 브라우저에만 남고 새 분석 경로로 바뀌지 않았다.

온라인·분석 양쪽의 ACK 응답 유실을 포함해 최초 `received_at`과 모든 원본 필드를 SQL로 대조했고 유효 판의 중복·누락이 없다. 공개 실행 전후 소스 해시도 동일했다. 기존 178판의 상위 5개는 QA 후에도 그대로이며 현재 API 순위는 202개 공식 결과 CSV의 계산과 일치하고 미검증 판의 run_id는 랭킹에 없다. 신규 수집의 기술 운영 판정은 **GO**다. 아직 수행하지 않은 실물 기기·새 GUI 확인을 PASS로 표시하지 않는다.

최종 문서 갱신은 기능 로직을 바꾸지 않는 별도 commit으로 반영한다. 이 문서 안에서 미래의 자기 commit SHA를 추정하지 않는다. 최신 두 main의 Git HEAD·실제 [공식 Actions](https://github.com/gusdnrdl11/jumpbugi/actions)·[배포 manifest](https://gusdnrdl11.github.io/jumpbugi/deployment.json)가 문서 후속 반영의 기준이며, 위 `282b08d`는 실제 공개 수집 검사를 통과한 기능 소스 기준점이다.

## 새 데이터 포함 백업·보호·용량 최종 확인

**04:41:03 KST** 기존 managed backup service를 같은 정책으로 수동 실행해 gzip:6 **41,809B** dump·SHA256·전체 무결성 검사를 통과했다. 실제 독립 복원에서 `players=42`, `runs=202`, `player_credentials=40`, `run_starts=203`, `offline_analysis_runs=21`, `run_ingest_registry=48`이 모두 일치했고 자체 임시 DB는 OID 대조 후 정리했다. timer와 다른 서비스 PID는 유지됐고 다음 정시 실행은 조회 시점 기준 **12월 5일 04:00 KST**였다. 최초 사전 검사에서 관리 디렉터리를 root 소유로 잘못 가정한 검사는 service 시작 전에 멈췄으며, 실제 기존 `ubuntu` 소유·0700/0600을 확인해 수정했다. chown이나 정책 변경을 하지 않았고 실제 백업 실패가 아니었다.

최종 비교 **19항목 PASS**와 별도 운영 적용 시 역할/ACL 비교로 이전 177판과 웹 배포 직전 178판을 포함한 기존 행·권한·보호 설정 26경로의 해시/메타데이터를 보존했다. API는 허용한 한 번의 재시작 이후 정상이고 Nginx·PG·SSH·vnStat PID도 유지됐다. **04:42:39 KST** guard는 3초 전 검사·오류 0·healthy, 월 송신 **298,113,525B**로 기존 5GB 경고/10GB 차단 아래였다. 디스크 여유는 **46,336,442,368B**다.

분석 21행의 테이블+인덱스는 **65,536B**, registry 48행은 **49,152B**, 분석 평균 행 크기는 **160B**로 측정했다. 이 작은 표본을 선형 용량/비용 예측이나 hard cap으로 해석하지 않는다. 데이터·인덱스·WAL·백업의 실제 증가를 기존 감시로 계속 확인해야 한다.

최종 개인 증거는 `output/offline-production-new-backup.json`, `offline-production-guard-storage.json`, `offline-production-final-comparison.json`, `offline-ranking-verification.json`, `offline-operating-csv.json` 및 해당 공개 실행 보고서다. 실제 사용자 CSV·백업·UUID 목록은 Git에 포함하지 않는다.

## 복구·한계와 문서

미검증 행이나 offline 경로 표식이 생긴 뒤에는 registry를 모르는 구형 백엔드로 무조건 되돌리지 않는다. `JUMPBUGI_OFFLINE_ANALYSIS=0`으로 분석 지원/신규 제출만 보류하면서 registry의 온라인 보호는 유지한다. 기존 데이터나 배포 후 새 데이터를 잃는 DB 복원·테이블 삭제를 자동 실행하지 않는다. 구형 소스 복귀는 offline 행/표식이 없는 조건과 별도 안전 확인이 성립할 때만 검토한다.

백업은 기존 04:00 KST·보관/공간·무결성 정책을 유지한다. DB dump는 새 객체도 포함하는 구조지만 `--no-owner --no-privileges` 복원은 소유권/GRANT를 자동 재현하지 않는다. 승인 DDL·소유자·뷰 SELECT도 복구 절차에 포함해야 한다. 같은 디스크의 백업만으로 서버 전체 손실을 복구할 수는 없다. 새 수집량만큼 디스크/백업 증가는 남으며 실제 비용 hard cap을 보장하지 않는다.

현재 변경 범위는 서버·추가 DDL/테스트, 웹 수집 메타데이터·검사, 릴리스/호환 검사, 분석 쿼리·CSV 도구, 배포/브라우저 검증 도구와 관련 README·구조·학습·프롬프트다. 기능 기준점 `6ab40e4` 이후의 수정 파일 49개는 아래 목록과 Git diff에서 확인한다. 최종 문서 후속 반영도 이 파일 범위 안이다. 비밀번호·SSH 키·환경 파일·실제 CSV·운영 백업·QA 프로필·개인 증거는 Git에서 제외한다.

## 수정 파일 목록

```text
README.md
jumpbugi/AGENTS.md
jumpbugi/README.md
jumpbugi/docs/ARCHITECTURE.md
jumpbugi/docs/BACKEND.md
jumpbugi/docs/BETA_RELEASE.md
jumpbugi/docs/CHANGELOG.md
jumpbugi/docs/DBEAVER_ANALYTICS_2026-12-02.md
jumpbugi/docs/IDENTITY_CHANGE_2026-12-02.md
jumpbugi/docs/LEARNING_ROADMAP.md
jumpbugi/docs/OFFLINE_ANALYTICS_DESIGN_2026-12-03.md
jumpbugi/docs/OFFLINE_ANALYTICS_RELEASE_2026-12-04.md
jumpbugi/docs/OFFLINE_SYNC.md
jumpbugi/docs/OFFLINE_SYNC_FINAL_2026-12-03.md
jumpbugi/docs/TODO.md
jumpbugi/docs/WEB_REVIEW.md
jumpbugi/docs/WEB_STUDY.md
jumpbugi/docs/prompts/2026-12-03-offline-verification-and-analytics-design.md
jumpbugi/docs/prompts/2026-12-04-offline-analytics-implementation-and-release.md
jumpbugi/docs/prompts/README.md
jumpbugi/server/README.md
jumpbugi/server/main.py
jumpbugi/server/ops/README.md
jumpbugi/server/ops/analytics_queries.sql
jumpbugi/server/ops/offline_analytics_migration.sql
jumpbugi/server/schema.sql
jumpbugi/server/tests/test_api.py
jumpbugi/server/tests/test_offline_analysis.py
jumpbugi/server/tests/test_public_api.py
jumpbugi/tools/activate_beta_server.py
jumpbugi/tools/analyze_play_csv.py
jumpbugi/tools/apply_offline_backend.py
jumpbugi/tools/test_analyze_play_csv.py
jumpbugi/tools/test_apply_offline_backend.py
jumpbugi/tools/test_release_contract.py
jumpbugi/tools/verify_analytics_role.py
jumpbugi/tools/verify_beta_api.py
jumpbugi/tools/verify_offline_analysis.mjs
jumpbugi/tools/verify_offline_analysis.py
jumpbugi/tools/verify_offline_sync.mjs
jumpbugi/tools/verify_release_contract.py
jumpbugi/web/README.md
jumpbugi/web/index.html
jumpbugi/web/package.json
jumpbugi/web/release.json
jumpbugi/web/src/api.js
jumpbugi/web/src/app.js
jumpbugi/web/tests/identity.test.js
jumpbugi/web/tests/offline_analysis.test.js
```
