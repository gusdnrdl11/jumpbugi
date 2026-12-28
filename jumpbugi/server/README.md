# FastAPI·PostgreSQL 서버

**2026-12-29 패링 API 개발 후보:** 웹0.4.1/신규 게임 기록0.2.0에 필요한 버전별 점수 상한과 지원 capability는 로컬 `server/main.py` 후보에 있습니다. 기존 게임0.1.0의 10점 상한을 유지하며 신규 게임만 20점을 사용합니다. 공개 API의 실제 health에는 패링 지원이 없어 공식 main Push·웹 배포·운영 API 변경은 보류했습니다. 개발 브랜치의 서버 diff·새 임시 PostgreSQL/실제 HTTP 검증·승인 후 적용 순서는 [API 호환 보고서](../docs/PARRY_API_COMPATIBILITY_2026-12-29.md)를 따릅니다. 기존 개발 DB·운영 DB·보호·백업은 변경하지 않습니다. 아래 내용은 이전 운영 배포 이력입니다.

**2026-12-04 운영 반영 완료:** API/Web `0.2.0`·게임 기록 계약 `0.1.0`·웹 태그 `20261203-offline-analysis-1`입니다. 새 분석 테이블·registry·조회 뷰와 승인된 뷰 SELECT를 적용했고 기능 커밋 `282b08d`의 공식 배포·공개 수집 45판·실제 SQL/CSV·새 데이터 포함 백업/독립 복원이 PASS입니다. 기존 행·역할/ACL·보호 정책을 보존했습니다. [최종 보고서](../docs/OFFLINE_ANALYTICS_RELEASE_2026-12-04.md)의 기술 GO·미확인과 최신 Git/manifest를 따릅니다. 아래 과거 배포 이력과 구분합니다.

**2026-12-02 현재 배포:** 웹 `20261202-identity-1`·커밋 `d0902ce`의 [공식 Actions](https://github.com/gusdnrdl11/jumpbugi/actions/runs/46903478524)가 성공했고 공개 13파일과 commit manifest를 대조했습니다. 이전 오디오판도 `97fd862`에서 공개 반영을 확인했습니다. 웹 식별 변경에 서버 구현·스키마 변경은 필요하지 않았습니다. 실제 적용·검증 범위는 [식별 개선 보고서](../docs/IDENTITY_CHANGE_2026-12-02.md)를 따릅니다.

`main.py`는 로컬 모드와 공개 API를 제공합니다. 로컬 모드는 정적 웹과 API를 같은 `127.0.0.1:8000` 출처로 제공하고 PostgreSQL에 브라우저 사용자·완료한 플레이 결과를 저장합니다. `/?server=1`로 접속하면 사용자별 최고 기록을 모은 공동 기록판을 표시합니다. 2026-11-29 사용자 승인으로 Oracle 공개 모드와 Nginx의 필요한 API 경로를 적용했습니다. 기존 checkout은 보존하고 별도 `/opt/jumpbugi-beta/` 릴리스에서 실행합니다. 최종 Pages 반영·미검증 항목은 [BETA_RELEASE](../docs/BETA_RELEASE.md), 배포·백업·복구 절차는 [CLOUD_DEPLOYMENT](../docs/CLOUD_DEPLOYMENT.md)를 따릅니다.

현재 판정은 **소규모 학습용 베타 GO**입니다. 기술 9개와 사용자 OCI 콘솔 확인 2개 PASS이며, 사용자가 비용·무료 적용·Budget·Quota의 정상 여부를 확인했습니다. 구체적인 청구 금액은 전달받지 않아 0원이나 미래 비용 상한을 보장하지 않습니다.

공개 모드는 `JUMPBUGI_PUBLIC=1`과 `JUMPBUGI_ALLOWED_ORIGINS=https://gusdnrdl11.github.io`를 사용합니다. 브라우저가 UUID별로 생성·보관한 32바이트 Bearer의 SHA-256 해시로 사용자 소유권을 검사하고 `/api/run-start`의 서버 시각, 결과 범위, 입력 크기와 요청 빈도를 제한합니다. 기존 무자격 UUID를 임의 선점하거나 기존 기록의 UUID를 자동 교체하지 않습니다. 계정 시스템·게임 재연산·서버 이중화·새 유료 분석 플랫폼 구축은 기존 베타 범위에서 제외합니다. 후속 승인한 같은 DB의 미검증 수집과 DBeaver 조회는 아래 절차로 구분합니다. [ops/](ops/README.md)는 운영 템플릿과 검사 절차이며 실행 상태는 배포 기록에서 구분합니다.

웹의 닉네임 설정은 다른 이름을 저장하면 새 랭킹 UUID를 만들고 개인 최고 기록을 0부터 집계합니다. 브라우저 ID는 별도 로컬 값으로 유지하며 서버에 보내지 않습니다. 이전 UUID·이름·최고 기록·결과·자격과 대기 원본은 보존합니다. `BrowserServerSync`는 UUID별 기존 `LocalServerSync`를 재사용하고 새 사용자의 등록 후 해당 결과를 전송합니다. 같은 이름의 다른 UUID를 병합하지 않으며 **현재 사용자 최고**는 서버 전체 집계와 구분합니다.

## 운영 DB 읽기 전용 조회와 DBeaver

기존 DBeaver `PostgreSQL@127.0.0.1`은 SSH 없이 `127.0.0.1:55432`의 `jumpbugi_local`·PostgreSQL 18.7을 가리킵니다. 이를 삭제·변경하지 않고 신규 `Jumpbugi-Oracle-ReadOnly`를 별도로 구성합니다. 운영 PostgreSQL은 Oracle 서버 내부 `127.0.0.1:5432`의 `jumpbugi`·16.15이며 SSH 22번 터널로만 접근합니다. 분석 연결을 위해 PostgreSQL을 새로 설치하거나 아래 로컬 개발 `setup`을 실행할 필요가 없습니다.

승인 후 `jumpbugi_analytics_ro`를 생성하고 `players`·`runs` SELECT만 부여했습니다. 비밀번호는 사용자가 직접 설정했고 LOGIN=true를 확인했습니다. DML·인증 정보 조회의 EXPLAIN은 42501로 거부됐으며 소유권·멤버십은 없습니다. 기존 PUBLIC TEMP는 승인받은 예외로 유지합니다. 운영 데이터·방화벽·서비스·기존 역할은 변경하지 않았습니다.

SSH 터널·PostgreSQL SSL 협상과 종료를 확인했고 사용자도 DBeaver 운영 연결 이름 변경·조회 성공을 확인했습니다. 실제 읽기 전용 CSV 36/177행과 Pandas 분석이 통과했고 GUI CSV Export도 사용자가 완료를 확인했습니다. [입력값·승인 SQL·권한·CSV/Pandas/Power BI 절차](../docs/DBEAVER_ANALYTICS_2026-12-02.md)를 따릅니다. 원시 CSV·비밀번호·키는 Git에 넣지 않습니다.

승인된 새 권한은 기존 `players`·`runs` SELECT를 유지하면서 `play_analysis` 뷰 SELECT만 추가해 운영 적용했습니다. raw `offline_analysis_runs`·`run_ingest_registry`·자격 테이블과 쓰기 권한을 주지 않습니다. 신규 계정을 다시 생성하거나 기존 PUBLIC TEMP 예외·역할 제한을 바꾸지 않았습니다. 실제 역할의 뷰 SELECT·금지 9개 SQLSTATE 42501 거부와 실제 운영 세 CSV/Pandas가 PASS이며 사용자 GUI Export는 미확인입니다.

기존 `players.csv`·`runs.csv` 계약은 그대로이며 검증 종류를 포함한 결과를 별도 `play_analysis.csv`로 내보냅니다. 같은 스냅샷의 세 CSV를 준비했다면 프로젝트 루트에서 다음처럼 분석합니다. CSV는 자동 동기화되지 않습니다.

```powershell
python -B tools/analyze_play_csv.py --players output/analytics-input/players.csv --runs output/analytics-input/runs.csv --play-analysis output/analytics-input/play_analysis.csv --output-dir output/analytics
```

`--play-analysis`를 생략하면 기존 공식 분석 7종을 유지합니다. 지정하면 검증별·날짜별·사용자별·원본 목록의 분석용 4종을 별도로 추가하며 미검증 점수를 기존 최고점/주간 순위 계산에 섞지 않습니다.

## Windows에서 준비하고 실행

아래 명령은 프로젝트 `jumpbugi/`에서 실행합니다. `.venv`가 이미 있으면 생성 단계를 생략합니다.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r server/requirements.txt
.\.venv\Scripts\python.exe -B server/local.py setup
.\.venv\Scripts\python.exe -B server/local.py run
```

Chrome과 Edge에서 각각 **http://127.0.0.1:8000/?server=1** 을 엽니다. 같은 주소를 사용해야 동일한 서버를 바라봅니다. API 포트를 바꾸려면 `run --port 8001`로 실행하고 접속 주소도 바꿉니다. 브라우저·포트별 localStorage는 독립적입니다.

`setup`은 `local.py`에 고정한 PostgreSQL Windows 실행 파일을 다운로드하고 SHA256을 확인한 뒤 로컬 클러스터·역할·DB·테이블을 준비합니다. 기존 데이터는 초기화하지 않습니다. DB는 `127.0.0.1:55432`, DB 이름은 `jumpbugi_local`, 앱 역할은 `jumpbugi`입니다. 설치 파일·DB 데이터·로그·비공개 설정은 `%LOCALAPPDATA%\JumpBugi`에 보관합니다. 비밀번호는 로컬에서 생성하며 저장소·명령 예제·보고서에 넣지 않습니다. 설정 파일의 내용을 출력하거나 Git에 복사할 필요가 없습니다.

`run`은 관리 중인 DB를 시작하고 연결 정보를 앱 프로세스에 전달한 뒤 Uvicorn을 loopback 주소로 실행합니다. 서버 터미널의 `Ctrl+C`는 API를 종료하며 DB 데이터는 유지됩니다. DB까지 종료하려면 다음 명령을 별도로 실행합니다.

```powershell
.\.venv\Scripts\python.exe -B server/local.py status
.\.venv\Scripts\python.exe -B server/local.py inspect
.\.venv\Scripts\python.exe -B server/local.py stop-db
```

`inspect`는 사용자별 저장 건수를 출력하며 접속 비밀번호를 출력하지 않습니다. `start-db`는 관리 DB만 다시 시작합니다. 이 관리 도구는 Windows용입니다. 다른 PostgreSQL 환경에서 직접 실행할 때의 연결 방식과 작업 중단·재개 절차는 [BACKEND](../docs/BACKEND.md)를 따릅니다.

## API와 저장 규칙

| 요청 | 현재 동작 |
| --- | --- |
| `GET /api/health` | 실제 DB 연결 검사. 사용 가능하면 200, 연결 불가하면 503. `api_version`·`capabilities`로 새 분석 지원 확인 |
| `POST /api/players` | UUID·현재 닉네임(2~12자) 등록. 신규 201, 같은 ID는 이름만 갱신 후 200 |
| `POST /api/run-start` | 공개 모드 전용. 소유권을 확인하고 같은 run_id의 서버 시작 시각 발급·재조회 |
| `POST /api/runs` | 기존 온라인 요청은 `runs`, 명시적 `collection_mode: offline_unverified` 요청은 공개 모드 분석 테이블에 저장. 신규 201, 같은 UUID·원본·경로 재시도는 200 |
| `GET /api/runs?player_id=<UUID>&limit=50` | 해당 사용자의 최근 결과. limit은 1~50 |
| `GET /api/leaderboard?limit=5` | 사용자별 최고 결과를 전체 점수순으로 조회. limit은 1~100 |

`RunInput`은 UUID, 문자열 길이, 숫자 타입·유한값·범위, 시간대가 있는 시각과 기기 구분을 검증합니다. 잘못된 입력은 422, 로컬 모드의 미등록 사용자 제출은 404, 기존 run_id에 다른 내용을 넣으면 409입니다. 공개 모드의 등록·시작·결과 제출과 개인 결과 조회는 해당 랭킹 UUID의 Bearer가 필요하며, 잘못된 자격은 401, 기존 소유권 증명이 없는 UUID는 403입니다. 집계값·시간 검사는 실제 플레이의 진위를 증명하지 않습니다. 랭킹 UUID는 가명 식별자이며 인증된 계정이나 실제 사람을 뜻하지 않습니다.

현재 닉네임은 원문의 `Cc/Cf/Cs/Zl/Zp` 문자를 거부하고 앞뒤 공백 정리 후 Unicode 코드 포인트 2~12자로 제한합니다. 표시 가능한 공백·기호·이모지도 허용하며 이름이 같아도 다른 UUID는 다른 사용자입니다. 과거 결과의 `RunInput.nickname`은 기존 1~40자를 유지합니다. 결과 제출·동일 payload 재시도는 현재 이름을 갱신하지 않습니다. 랭킹은 `players.nickname`을 조인하고 `/api/runs`는 과거 결과의 이름을 반환합니다. 기존 DB 스키마와 행을 변환할 필요가 없습니다.

`schema.sql`은 기존 `players`·`runs`·`player_credentials`·`run_starts`에 새 `run_ingest_registry`·`offline_analysis_runs`·`play_analysis` 정의를 추가합니다. 기존 사용자·결과·UUID·컬럼을 변환하거나 삭제하지 않습니다. `played_at`은 클라이언트가 제공한 시각이고 `received_at`은 DB가 추가한 최초 수신 시각이며 재전송 때 덮어쓰지 않습니다. 일반 결과 저장은 오류 시 rollback하지만 인증된 온라인 UUID의 경로 예약은 검증 전에 별도 commit하여, 검증 실패 뒤 분석 경로로 우회하지 못하게 합니다.

`play_analysis`의 `verified_online`은 새 서버에서 검증 근거와 함께 신규 저장된 판, `ranked_legacy`는 기존 랭킹 데이터 중 새 검증 근거를 소급 부여하지 않은 판, `unverified_offline`은 분석용 미검증 판입니다. 랭킹은 계속 `runs`만 읽습니다. 분석 판의 `ranking_eligible`·`prize_eligible`은 FALSE이며 현재 없는 경품 지급 기능의 구현을 뜻하지 않습니다.

웹은 먼저 `PlayerStore.recordRun()`으로 로컬 결과를 보관합니다. `BrowserServerSync`가 현재 UUID와 보존된 사용자 목록의 대기 기록을 연결하고, UUID별 기존 `LocalServerSync`가 같은 run_id·원본으로 등록 → 결과 제출 → 공동 기록 조회를 수행합니다. 사용자별 로컬 결과는 최고 기록 포함 최대 50개, 활성 대기는 사용자·모드별 최대 50개이며 다른 UUID와 거부 원본을 임의로 지우지 않습니다. 새 판의 시작 시 수집 종류를 canonical `.capture.run.<run_id>`·`.capture.origin.<run_id>` 키에 따로 보존하며 명확히 오프라인으로 시작한 판만 지원 확인 후 분석 수집합니다. 구형 missing_start·출처 불명·온라인 검증 실패 원본은 임의 재분류하지 않고 보존합니다. 서버 시작 시각을 뒤늦게 만들거나 과거 로컬 결과 전체를 일괄 업로드하지 않습니다.

## 분석 수집 용량과 안전한 중단

새 미검증 판도 기존 게임 범위·7일 제출 창·5분 미래 허용·4KiB 본문·공유 쓰기 요청 제한을 따릅니다. 서버 여유 공간이 1,000,000,000 bytes 미만이면 새 분석 저장만 503으로 보류하며 원본 큐는 남습니다. 저장 완료한 동일 판의 ACK와 기존 온라인 저장은 유지합니다. 이 admission 검사는 누적 테이블/인덱스·백업 크기의 hard cap이나 디스크 공간 예약이 아닙니다.

`JUMPBUGI_OFFLINE_ANALYSIS=0`은 분석 capability와 새 분석 제출만 중지하고 registry의 온라인 경로 보호를 유지하는 복구용 스위치입니다. 미검증 행이나 경로 예약이 생긴 뒤에는 registry를 모르는 구형 백엔드로 무조건 복귀하지 않습니다. 기존 데이터·새로 수집한 데이터를 지우거나 운영 DB 전체를 되돌리는 복구는 실행하지 않으며 [운영 절차](ops/README.md)와 최종 보고서의 검증된 복구 범위를 따릅니다.

## 검사와 범위

```powershell
# 실제 PostgreSQL을 사용하는 API 통합 검사: 별도 임시 스키마 사용
.\.venv\Scripts\python.exe -B server/local.py test

# 별도 서버 터미널에서 run을 실행한 뒤, 실제 Chrome·Edge 검사
node tools/verify_local_backend.mjs "http://127.0.0.1:8000/?server=1"

# 출력된 성공 보고서 경로를 사용해 실제 DB 행과 대조
.\.venv\Scripts\python.exe -B server/local.py verify-report --report "web/.qa/local-backend/<실행-ID>/report.json"
```

브라우저 검사는 별도 `.qa` 프로필에서 자연 충돌 결과의 서버 저장·ID 분리·재로딩 보존·중복/잘못된 제출 처리를 확인하는 도구입니다. 설치된 실제 Chrome·Edge와 Node가 필요합니다. `verify-report`는 성공한 두 브라우저 보고서의 ID·제출 내용을 DB에서 직접 조회해 확인하고 같은 폴더에 `database-report.json`을 저장합니다. 접속 비밀번호는 보고하지 않습니다. 실행 결과는 [WEB_REVIEW](../docs/WEB_REVIEW.md)와 [CHANGELOG](../docs/CHANGELOG.md)의 해당 날짜·조건으로 판단하며, 도구가 있다는 사실을 검사 통과로 해석하지 않습니다.

2026-11-26 닉네임 변경 검증은 API 14개·Node 45개와 실제 Chrome/Edge·직접 SQL 대조를 통과했습니다. 현재 이름 변경·같은 UUID와 기존 결과 보존·재접속·과거 대기 결과 재시도를 포함하며, 응답 유실 조건은 QA 대기열에 과거 payload를 넣어 모사했습니다. 상세 증거는 [BACKEND](../docs/BACKEND.md#2026-11-26-닉네임-변경-검증)에 있습니다.

공개 보안 검사는 [test_public_api.py](tests/test_public_api.py), 실제 실행 결과는 [CHANGELOG](../docs/CHANGELOG.md)와 [BETA_RELEASE](../docs/BETA_RELEASE.md)를 확인합니다. 2026-11-29 실제 PostgreSQL API 27개·외부 공개 보안 18개가 통과했습니다. Chrome·Edge·모바일 모사의 실제 Oracle API 저장 결과는 각각 SQL 1행과 대조했고, 공개 이후 실물 휴대폰 6결과도 각 1행·이름 변경·재접속·원래 데이터 보존을 확인했습니다. 이후 랭킹 UI `6215829`의 Node 57개·공개 브라우저 48개 및 사용자 실물폰 로딩 확인은 조회·표시 검사이며 새 결과의 저장 시험과 구분합니다.

Nginx에는 IP별 5r/s·burst 15, 전체 30r/s·burst 60, IP별 연결 10·본문 4KiB를 적용했습니다. 실제 연결 10개 유지 뒤 11번째 429도 확인했습니다. 같은 교내 NAT의 학생들이 IP 제한을 공유하므로 소규모 순차 참여로 시작합니다. 기존 월 5GB 경고·10GB 웹 차단은 VM·볼륨·다른 서비스의 비용 상한이 아닙니다.

[ops 자동 백업](ops/README.md#postgresql-백업과-복구-검사)은 매일 04:00 KST·7일 초과분 정리와 최근 유효 2개 보존·gzip 압축·SHA256·전체 해독·1GB 여유 검사와 비밀 없는 journal 로그를 운영에 적용했습니다. 20:03 KST 첫 실행·독립 복원과 20:05 재부팅 뒤 timer·데이터·기존 보호 보존을 확인했습니다. Linux 삭제·실패 경계 17개도 PASS이며 첫 정시 실행인 11월 30일 04:00 KST는 아직 관측하지 않았습니다. 서버 밖 사본과 정기 독립 복원은 계속 관리해야 합니다. [전체 구조](../docs/ARCHITECTURE.md#로컬-api와-postgresql), [학습 로드맵](../docs/LEARNING_ROADMAP.md), [BACKEND](../docs/BACKEND.md)에서 호출 관계·학습 순서·로컬 절차를 확인합니다.
