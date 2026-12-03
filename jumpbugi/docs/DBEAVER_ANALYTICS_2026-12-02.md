# Oracle PostgreSQL · DBeaver 읽기 전용 분석 환경

**2026-12-04 후속 승인·적용:** [미검증 오프라인 수집 설계](OFFLINE_ANALYTICS_DESIGN_2026-12-03.md)를 승인받아 기존 연결·역할 설정·`players`/`runs` SELECT를 유지하면서 신규 `play_analysis` 뷰 SELECT만 운영에 추가했다. 적용 직후 역할 검증은 뷰 178행·eligibility 모순 0건, raw 분석/registry·자격/쓰기 9개 42501 거부였고, 공개 수집 후 통합 223행의 실제 역할 조회/CSV도 통과했다. 아래 12/02~03의 구성·사용자 GUI 확인은 당시 범위로 보존한다. 새 뷰의 사용자 GUI Export는 [최종 보고서](OFFLINE_ANALYTICS_RELEASE_2026-12-04.md)의 미확인 항목이다.

- 작업 시작: 2026-12-02 KST / 최신 확인: **2026-12-04 KST**
- 대상: 기존 Windows DBeaver, Oracle Ubuntu의 기존 PostgreSQL `jumpbugi`
- 상태: **조회·CSV 분석 환경 구성 완료.** 역할·LOGIN·권한·SSH·실제 CSV/Pandas를 검증했고 사용자가 DBeaver 이름 변경·조회·CSV 내보내기 성공을 확인했다. Power BI 실제 화면 확인은 선택 후속 범위다.
- 보존: 기존 로컬 연결·FastAPI 계정·기존 테이블/행·방화벽·SSH·백업·과금 보호 유지. 후속 승인한 신규 두 테이블·통합 뷰와 해당 뷰 SELECT만 추가
- 근거: 비공개 `output/analytics-preflight.json`, `analytics-role-verification.json`, `dbeaver-existing-connections.json`
- 후속 범위: Power BI Desktop 가져오기/Refresh의 실제 화면 확인은 수행하지 않았다. 이번 요청의 DBeaver 조회·CSV 추출·Pandas 분석은 완료했다.

## 2026-12-04 통합 분석 뷰·별도 CSV

새 `play_analysis`는 `verified_online`·`ranked_legacy`·`unverified_offline`을 구분한다. 분석 판은 공식 랭킹/경품 플래그가 FALSE이며 과거 랭킹 행을 새 검증 완료로 소급 표시하지 않는다. 기존 역할의 제한·소유권/멤버십 부재·PUBLIC TEMP 예외와 SSH 연결을 유지한다. raw 신규 테이블 SELECT나 쓰기 권한은 추가하지 않았다.

`server/ops/analytics_queries.sql`의 기존 두 CSV 추출 쿼리는 그대로 사용하고, 새 통합 추출 결과만 `play_analysis.csv`로 별도 Export한다. 헤더·UTF-8·UTC ISO 시각·검증/제외 플래그를 보존하고 같은 스냅샷의 기존 `players.csv`·`runs.csv`와 함께 사용한다. Pandas 선택 인자 `--play-analysis`는 기존 공식 출력과 분리한 분석용 4종을 더한다. 로컬 최종 CSV 검사와 공개 수집 후 **04:39:38 KST** 운영 조회 역할의 실제 세 CSV→12개 산출물이 PASS다. 운영 snapshot은 사용자 42·공식 결과 202·통합 223행(legacy178/새검증24/미검증21)이다. 원시 자료는 Git 제외 `output/offline-operating-export-20261203T193938Z/`에만 보관한다. 새 뷰 GUI Export를 사용자가 수행했다고 아직 보고하지 않는다.

```sql
SELECT verification_status, COUNT(*) AS play_count
FROM public.play_analysis
GROUP BY verification_status
ORDER BY verification_status;
```

새 뷰의 사용자 확인은 기존 `Jumpbugi-Oracle-ReadOnly`에서 이 SELECT를 실행한 뒤 쿼리 파일의 통합 결과를 CSV로 내보내면 된다. 비밀번호를 채팅에 보내거나 기존 로컬 연결을 삭제·교체할 필요가 없다. 공개 45판의 분리 저장과 새 분석 데이터 포함 운영 백업/독립 복원도 PASS이며 [최종 보고서](OFFLINE_ANALYTICS_RELEASE_2026-12-04.md)의 실제 결과와 GUI/실물 기기 미확인을 구분한다.

## 기존 연결과 운영 DB 구분

| 항목 | 기존 연결 | 새 운영 조회 연결 |
| --- | --- | --- |
| DBeaver 이름 | `PostgreSQL@127.0.0.1` | `Jumpbugi-Oracle-ReadOnly` |
| DB Host | 노트북 `127.0.0.1` | SSH 경유 서버 내부 `127.0.0.1` |
| DB Port | `55432` | `5432` |
| Database | `jumpbugi_local` | `jumpbugi` |
| PostgreSQL | Windows 18.7 | Ubuntu ARM64 16.15 |
| DB User | 기존 저장된 인증은 열거나 바꾸지 않음 | `jumpbugi_analytics_ro` |
| SSH | 설정 없음 | `ubuntu@140.83.82.104:22` |

기존 DBeaver 설정 파일의 대상 URL은 `jdbc:postgresql://127.0.0.1:55432/jumpbugi_local`이며 SSH handler가 없다. 같은 로컬 대상의 읽기 전용 SQL에서 DB 이름·서버 주소·포트·버전을 확인했다. 기존 연결을 삭제·덮어쓰기하거나 인증 저장소를 열지 않았다. 새 PostgreSQL 설치·운영 DB 로컬 복제는 하지 않았다.

## 승인받은 조회 계정

[실제 승인 SQL](../server/ops/analytics_readonly.sql)을 사용자에게 먼저 제시했고 다음 범위로 승인받았다.

> 이 범위로 승인: 기존 TEMP 유지, 운영 객체 쓰기 금지

- 새 역할 `jumpbugi_analytics_ro`만 생성했다. `NOLOGIN`으로 시작하고 비밀번호는 넣지 않았다.
- DB `jumpbugi` CONNECT, 스키마 `public` USAGE, `public.players`·`public.runs` SELECT만 명시적으로 허용했다.
- INSERT·UPDATE·DELETE·TRUNCATE·TRIGGER·영구 스키마/테이블 CREATE를 허용하지 않았다. 객체 소유권·상위 역할 멤버십·SUPERUSER·CREATEDB·CREATEROLE·REPLICATION·BYPASSRLS가 없다.
- `player_credentials`·`token_hash`·`run_starts`는 분석 권한에서 제외한다. 미래 테이블 전체에 SELECT를 자동 부여하지 않는다.
- 새 역할에만 연결 수 3·기본 read-only·statement timeout 15초·lock timeout 2초·idle-in-transaction timeout 60초를 설정했다.
- 기존 DB의 `PUBLIC TEMPORARY`는 그대로다. 승인받은 예외로 세션 임시 객체 생성은 가능하다. **영구 운영 객체의 쓰기 금지와 임시 객체 생성 가능을 구분한다.**

`default_transaction_read_only`는 실수 방지 설정이며 권한을 대신하지 않는다. 실제 쓰기 차단 근거는 테이블 ACL·소유권·역할 멤버십 부재다. 사용자 정의 public 함수는 없고 PUBLIC의 운영 테이블 권한도 없는 것을 확인했다. 기존 FastAPI 역할 `jumpbugi`의 권한·PUBLIC ACL을 바꾸지 않았다. [PostgreSQL 권한 문서](https://www.postgresql.org/docs/16/sql-grant.html)

## 비밀번호를 직접 설정하는 방법

일반 PowerShell에서 기존 SSH 인증으로 접속한다. 개인키를 새로 만들거나 내용을 출력하지 않는다.

```powershell
& "$env:WINDIR\System32\OpenSSH\ssh.exe" -t -o StrictHostKeyChecking=yes ubuntu@140.83.82.104 "sudo -n -u postgres psql -X -d jumpbugi"
```

psql에서 아래를 실행하고 비밀번호를 두 번 직접 입력한다. 비밀번호는 화면·채팅·SQL 파일·명령 인수에 남기지 않는다.

```text
\password jumpbugi_analytics_ro
```

승인 범위의 동일 신규 역할을 활성화하고 종료한다.

```sql
ALTER ROLE jumpbugi_analytics_ro LOGIN;
```

```text
\q
```

사용자는 직접 설정·활성화 완료라고 답변했고 실제 `rolcanlogin=true`를 재확인했다. 비밀번호 값은 받지 않았다. 위 절차는 이미 완료했으므로 다시 실행할 필요가 없다. `\password`를 사용하면 평문 비밀번호를 SQL 이력에 적는 방식을 피할 수 있다. [psql 문서](https://www.postgresql.org/docs/16/app-psql.html)

## DBeaver에서 새 연결 만들기

1. 기존 `PostgreSQL@127.0.0.1`은 그대로 둔다. 사용자는 새 운영 연결을 `PostgreSQL@127.0.0.1 (1)`에서 `Jumpbugi-Oracle-ReadOnly`로 이름 변경하고 조회에 성공했다고 확인했다. 아래는 설정을 재확인할 때의 입력값이며 연결을 중복 생성할 필요가 없다.
2. 연결 방식은 Host를 사용한다. Main/General(일반) 탭에 아래 값을 입력한다.

| 입력란 | 값 |
| --- | --- |
| Host | `127.0.0.1` |
| Port | `5432` |
| Database | `jumpbugi` |
| Username | `jumpbugi_analytics_ro` |
| Password | 사용자가 직접 설정한 값. 채팅으로 보내지 않음 |
| Show all databases | 끔 |

3. SSH 탭에서 **Use SSH Tunnel**을 켠다.

| 입력란 | 값 |
| --- | --- |
| SSH Host | `140.83.82.104` |
| SSH Port | `22` |
| SSH User | `ubuntu` |
| Authentication | 기존 개인키 방식(Public Key) 또는 이미 사용 중인 SSH Agent |
| Private key | 사용자가 기존 키 파일을 직접 선택. 경로·키 내용 공유 불필요 |
| Passphrase | 키에 설정되어 있다면 사용자 직접 입력 |
| Local port | 자동 할당 기본값 유지 |

4. 호스트키 검증을 유지한다. 기존에 신뢰한 서버 키와 다르면 확인 없이 우회하지 않는다. SSH 탭의 터널 테스트 후 **Test Connection**을 실행한다.
5. 연결 이름을 **Jumpbugi-Oracle-ReadOnly**로 저장한다. 선택적으로 DBeaver의 read-only 옵션을 켤 수 있으나 서버 권한 검증을 대신하지 않는다.

이 방식에서 Main의 `127.0.0.1:5432`는 SSH 반대편의 DB다. 기존 로컬 DB의 `55432`를 새 연결에 넣지 않는다. 별도 수동 터널을 동시에 열 필요도 없다. 외부 `140.83.82.104:5432`로 직접 연결하지 않는다. [DBeaver SSH 설정](https://dbeaver.com/docs/dbeaver/SSH-Configuration/)

## 실제 접속 대상 확인

새 연결의 SQL Editor에서 먼저 실행한다.

```sql
SELECT current_database() AS database_name,
       current_user AS connected_user,
       inet_server_addr() AS server_address,
       inet_server_port() AS server_port,
       version() AS postgresql_version;
SHOW transaction_read_only;
SELECT COUNT(*) AS total_runs FROM public.runs;
```

기대값은 `jumpbugi`, `jumpbugi_analytics_ro`, 서버 포트 `5432`, PostgreSQL 16.15, read-only `on`이다. 12/02에는 34 UUID·173플레이였고 **12/03 확인은 36 UUID·177플레이**, 최고 점수 **3,398점**이다. 이후 정상 플레이로 건수는 증가할 수 있다.

서버 관리자의 `SET ROLE`로 새 역할의 실제 SELECT 권한과 집계를 확인했다. 이 검사는 비밀번호 로그인·DBeaver GUI 성공을 대신하지 않는다.

## 조회 SQL과 CSV Export

[분석 조회 SQL](../server/ops/analytics_queries.sql)은 실제 `players`·`runs` 컬럼을 사용한다. 전체 횟수·사용자별 횟수/최고점·최근 플레이·KST 날짜별 신규 랭킹 사용자·재방문·주간 순위·기기/충돌 장애물 요약을 포함한다. 인증 테이블은 읽지 않는다.

1. SQL 파일의 CSV용 **players** 조회와 **runs** 조회를 각각 실행한다.
2. 결과 그리드에서 **Export data → CSV**를 선택한다. 서버에 파일을 쓰는 COPY·SQL INSERT 내보내기를 사용하지 않는다.
3. UTF-8, 첫 행 컬럼명, 숫자 로캘 포맷 끔, 날짜는 타임존/오프셋을 포함한 값을 사용한다. 파일명을 `players.csv`, `runs.csv`로 저장한다.
4. 기본 200행 등 화면에 가져온 일부 행만 내보내지 않도록 전체 행 수와 내보낸 행 수를 확인한다. `Use fetched rows`를 쓰면 실제로 가져온 행만 내보낸다.
5. 두 CSV의 추출 시각과 범위를 함께 기록한다. 같은 시점의 분석이 필요하면 동일 읽기 전용 REPEATABLE READ 세션에서 두 결과를 모두 가져온 후, 메모리에 가져온 전체 결과를 CSV로 내보낸다. 두 추출 사이 새 기록이 생겨 불일치하면 함께 다시 추출한다.

권장 저장 위치는 Git 제외 `jumpbugi/output/analytics-input/` 같은 비공개 로컬 폴더다. CSV·Power BI 파일을 저장소나 Pages에 올리지 않는다. **CSV는 추출 시점의 사본이며 운영 DB와 자동 동기화되지 않는다.** [DBeaver Export 문서](https://dbeaver.com/docs/dbeaver/Data-export/)

## Pandas → Power BI

현재 기본 `python`에는 Pandas **3.1.0**이 있어 추가 설치하지 않았다. 서버용 `.venv`와 별개의 기본 Python을 사용한다.

```powershell
python -B jumpbugi/tools/analyze_play_csv.py --players jumpbugi/output/analytics-input/players.csv --runs jumpbugi/output/analytics-input/runs.csv --output-dir jumpbugi/output/analytics-report
```

도구는 로컬 CSV만 읽고 DB·네트워크에 접속하지 않는다. `summary/daily/per_user/best/retention/weekly/patterns.csv`와 `summary.json` 총 8파일을 만든다. 합성 테스트 **7개 PASS**이며 빈 CSV·중복 UUID·잘못된 입력·오프라인 지연 수신·KST/주 경계·재방문 관측 종료일을 검증했다. 정확한 추출 시각을 알면 `--snapshot-at`에 오프셋이 있는 시각을 지정한다.

**실제 데이터 결합 검증:** 2026-12-03 **19:39:11 KST**에 SSH를 통해 `SET ROLE jumpbugi_analytics_ro` 권한으로 하나의 REPEATABLE READ / READ ONLY 스냅샷에서 `players.csv` 36행·`runs.csv` 177행을 추출했다. 이 두 CSV의 Pandas 분석과 8파일 생성이 통과했다. 비공개 위치는 Git 제외 `output/analytics-export-20261203T103911Z/`이며 `snapshot.json`에 추출 시각을 기록했다. 이는 **DBeaver GUI Export 검증과는 별도**다. 운영 DB 비밀번호·원시 행은 도구 출력에 남기지 않았다.

Power BI Desktop에서는 **Get Data → Text/CSV**로 집계 CSV를 연다. UUID는 Text, 날짜는 Date/DateTime, 점수·횟수는 숫자로 지정한다. CSV를 다시 추출하고 Pandas 집계를 다시 실행한 뒤 Power BI에서 Refresh해야 새 데이터가 반영된다. 운영 DB에 자동 연결되는 구성은 만들지 않았다.

### 집계의 의미

- 사람 수·브라우저 방문자 수가 아니라 **랭킹 UUID 수**다. 새 닉네임은 새 UUID이므로 신규 등록·재방문 지표에 영향을 준다. 로컬 `browser-id`는 서버에 없어 이 DB로 사용자 계정을 다시 병합할 수 없다.
- `players.created_at`은 신규 랭킹 UUID 생성 시각이다. 실제 방문/유입 로그는 없다.
- `played_at`은 클라이언트 기록 시각, `received_at`은 서버 수신 시각이다. 오프라인 재전송은 차이가 생기므로 날짜 기준을 명시한다. 기본 분석은 서버 수신 시각과 Asia/Seoul을 사용한다.
- 재방문은 저장된 플레이가 서로 다른 날짜에 있는 동일 UUID다. CSV 범위가 일부면 전체 생애 재방문으로 해석하지 않는다.
- D1/D7은 동일 UUID의 정확한 다음날/7일째 재방문이며 관측 종료일의 미완료 날짜는 분모에서 제외한다. 추출 시각을 모르면 최신 서버 수신 시각을 보수적 관측 범위로 사용한다.
- 주간 순위는 그 주에 저장된 플레이의 사용자별 최고 기록이다. 게임의 전체 기간 누적 랭킹과 구분한다.
- 이 DB에는 점수·생존시간·충돌 장애물·최고 속도·기기 등 판 요약만 있다. 프레임별 조작·입력 궤적·실제 사람 식별은 분석할 수 없다.

## 현재 검증과 남은 범위

| 항목 | 상태 |
| --- | --- |
| 기존 DBeaver 대상 | 로컬 DB 확인, 기존 연결 객체 SHA256이 최초 값과 같음. 원본 보존 PASS |
| 신규 역할·권한 | 승인 후 생성. 운영 두 테이블 SELECT 허용, 위험 권한·소유권·멤버십 없음 |
| 쓰기 거부 | 실행하지 않는 EXPLAIN으로 INSERT·UPDATE·DELETE 모두 `42501` 확인. 인증 정보 조회도 `42501` |
| SSH 터널 | 로컬 `127.0.0.1:15543` → SSH22 → 서버 `127.0.0.1:5432` SSL 협상 성공. 비밀번호 전송 없음. 테스트 터널 종료·로컬 리스너 소멸 확인 |
| LOGIN·비밀번호 | 사용자 직접 설정·활성화 완료 답변과 실제 LOGIN=true 확인. 비밀번호 값은 조회하지 않음 |
| DBeaver 새 계정 인증·CSV Export | 이름 변경·GUI 조회 성공과 CSV 2개 내보내기 완료를 사용자 확인. GUI 파일을 직접 검사한 결과와는 구분 |
| SELECT 예제 | 실제 운영 조회 역할로 12개 예제 모두 PASS. 원시 행 대신 행 수만 검사 보고서에 기록 |
| 기존 FastAPI·운영 행·보호/백업 | 생성 전후 기존 네 테이블 행 보존·보호 26경로(25파일)·백엔드 소스 보존 확인. 최신 백업 무결성·timer 정상. API health/랭킹 200 확인 |
| Python 분석 예제 | 합성 테스트 7 PASS, 실제 CSV 36/177행의 분석 및 8파일 생성 PASS |

실제 운영 행을 수정·삭제하는 INSERT/UPDATE/DELETE/TRUNCATE/ALTER/DROP 시험은 하지 않는다. 권한 거부 검사는 `EXPLAIN`만 사용하고 `ANALYZE`를 붙이지 않는다. 기존 백업 정책을 변경하지 않았으며 새 역할의 재구성에는 승인 SQL과 사용자의 비밀번호 재설정이 필요하다.

## 재개 후 확인 근거

미완료 diff에서 빈 CSV에 대한 Pandas 문자열 dtype 오류 수정과 날짜/재방문 보완이 미검증 상태였으므로 12/03에 실행 검증을 마쳤다. 운영 계정의 DB·스키마·테이블 소유권과 멤버십도 각각 0임을 추가 확인했다. 정상 서비스 기록이 4건 증가했지만 계정 생성 전 기존 행들의 지문은 보존됐다. 새 운영 데이터 쓰기 시험을 반복해 만든 결과가 아니다.

Git 제외 근거는 `output/analytics-role-verification-20261203.json`, `analytics-queries-verification.json`, `analytics-export-verification.json`, `analytics-preservation-current-20261203.json`이다. GUI 완료를 계정/SQL 검증 성공으로 대신하지 않는다. 사용자 GUI 확인 이후에는 역할을 다시 만들거나 권한을 더 주지 않고 남은 항목의 상태만 갱신한다.

## CSV 완료 확인과 최종 소스 반영

2026-12-03 사용자가 “응 파일 잘 추출됐어 확인했으니까”라고 답해 GUI CSV 내보내기 대기를 완료 처리했다. GUI 결과는 사용자 확인, Pandas 결과는 별도 실제 스냅샷 검증이라는 근거를 유지한다. 원시 CSV·키·비밀번호는 Git에 넣지 않는다.

최종 문서·분석 도구는 공식 main과 튜터링 main에 동일 소스로 반영한다. 정적 서비스는 기존 공식 `.github/workflows/deploy.yml`만 사용하며 문서/분석 도구 변경이므로 워크플로의 수동 실행으로 최신 main을 다시 배포한다. 튜터링 배포 비활성·기존 게임 URL·QR코드·API 주소는 유지한다. 게임 기능 소스의 기준은 `d0902ce`·`20261202-identity-1`이며 실행 로직 변경은 없다. 실제 재배포 commit은 공식 Pages의 `deployment.json`, 실행 성공 여부는 GitHub Actions를 근거로 확인한다.
