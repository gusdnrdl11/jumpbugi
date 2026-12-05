# 주간 운영 마감과 데이터 분석 설계 검토

작성일: 2026-12-05 KST. 상태: **설계 검토 완료안, 구현·운영 미반영**.

이번 추가 요구사항을 주간 마감 정책의 우선 기준으로 삼는다. 매주 일요일 기본 20:00 KST에 신규 접수와 이벤트 집계를 닫고, 운영자가 SQL·DBeaver·CSV·Pandas·Power BI로 검토한 뒤 당첨자를 확정하고 SSH 명령으로 운영을 재개한다. VM·PostgreSQL·SSH·읽기 전용 조회·기존 자동 백업은 유지한다. 이번 작업은 설계와 SQL 초안 작성에 한정하며 서비스 코드, DB, 권한, 타이머, 배포 상태를 바꾸지 않는다.

## 1. 현재 구현과 이번 설계의 경계

검토한 로컬 HEAD는 `70813bc`다. 이는 공개 서비스의 최신 manifest를 확인한 결과가 아니다. 현재 웹 소스는 `0.2.1`, API는 `0.2.0`, 게임 결과 계약은 `0.1.0`이다.

| 현재 근거 | 확인 내용과 설계 영향 |
| --- | --- |
| [현재 구조](ARCHITECTURE.md), [README](../README.md) | 웹 게임과 API가 분리되어 있으며 Pages 정적 게임은 Oracle API 중단과 독립적으로 열릴 수 있음 |
| [main.py](../server/main.py) `database`, `reserve_route`, `invalid_request`, `record_run`, `record_offline_run` | 온라인·오프라인 결과, 별도 커밋되는 registry 예약, 잘못된 요청의 예약 경로가 있음. 모든 신규 쓰기 경로에 점검 게이트 필요 |
| [schema.sql](../server/schema.sql) | `runs`와 `offline_analysis_runs` 분리, UUID 최초 경로 고정, `play_analysis`의 3가지 검증 상태 유지 |
| [api.js](../web/src/api.js) `beginRun`, `request`, `flush`, `BrowserServerSync` | 시작은 비동기, 503은 재시도 대상. 현재 Retry-After 해석은 429에 한정. 여러 UUID의 큐를 각 자격으로 전송 |
| [현재 분석 SQL](../server/ops/analytics_queries.sql), [CSV 도구](../tools/analyze_play_csv.py) | 서버 수신 시각·KST 주간 통계는 있지만 운영 마감·이벤트 자격·고정 스냅샷·당첨 기능은 없음 |
| [조회 권한·분석 절차](DBEAVER_ANALYTICS_2026-12-02.md), [미검증 수집 보고](OFFLINE_ANALYTICS_RELEASE_2026-12-04.md) | 기존 조회 계정과 승인 범위를 보존. 새 객체 SELECT는 기존 승인에 자동 포함되지 않음 |
| [백업·보호 절차](../server/ops/README.md) | 일 04:00 KST 백업과 비용 차단은 점검 모드와 별개로 유지 |

현재 작업 트리의 일반 문서·서버·웹 소스에서 별도 주간 경품 이벤트 설계서는 확인되지 않았다. 확인된 기존 주간 SQL은 분석용이며 경품 정책으로 간주하지 않는다. 따라서 아래 시작 시각·동점·당첨 검토 방식은 **구현 전 검토할 권장값**이다. 과거의 미확인 정책을 구현 사실로 만들지 않는다.

## 2. 운영 상태와 주차 시간

운영 상태는 `ACTIVE`와 `MAINTENANCE` 두 개만 둔다. 이벤트 자체의 `SCHEDULED / OPEN / CLOSED / FINALIZED / ENDED`는 별도 생명주기이며 운영 상태를 늘리지 않는다.

- 상태·상태 버전·변경 이력·예상 재개 시각은 PostgreSQL에 영속 저장한다. 프로세스 메모리, 환경변수, `/run` 파일을 상태 원본으로 사용하지 않는다.
- 주차마다 `starts_at=S`, `scheduled_closes_at`, 실제 `cutoff_at=C`, `previous_week_id`, 정책 버전을 저장한다. 모든 시각은 TIMESTAMPTZ, 표시·날짜/시간대 분석은 `Asia/Seoul`을 사용한다.
- 기본 제안은 **월요일 00:00부터 일요일 20:00 KST까지 `[S,C)`**다. 일요일 20:00~월요일 00:00은 이벤트 집계 공백이다. 운영자는 다음 주차의 시작·마감 시각을 명시적으로 지정할 수 있다. 주차가 열리면 시작을 바꾸지 않으며, 마감 변경은 실제 마감 전 별도 일정 변경 명령과 이력으로만 허용한다. 이미 닫힌 주차는 연장·재개하지 않는다.
- 일반 운영 재개 시각과 다음 경품 주차 시작은 독립적이다. 일요일 밤에 재개하면 일반 플레이는 가능하지만 다음 주차 시작 전 결과는 경품에 포함하지 않는다. 월요일 이후 재개해도 지난 공백을 소급 채우지 않는다.
- 신규 시작·결과·등록·registry 쓰기마다 DB 시계로 `now >= C`를 검사한다. 타이머가 늦거나 VM이 꺼져 있어도 마감 이후 신규 접수는 허용하지 않는다. 기한을 지난 미마감 주차가 있으면 관리 명령으로 마감을 완료하기 전까지 점검을 유지한다.
- SSH 마감은 예약 시각에 실행하거나 조기 마감할 수 있다. 조기 마감의 C는 잠금 획득 뒤 DB 현재 시각이며 사유를 남긴다. 지연 실행은 예약된 C를 유지한다. 과거 마감 시각을 임의 입력해 이미 접수한 결과를 제외하지 않는다.
- 예상 재개 시각은 확정한 경우에만 nullable 필드에 저장한다. 시각이 지났다고 자동으로 ACTIVE로 바꾸지 않는다.

예약 마감은 설치를 승인받은 뒤 작은 systemd timer가 최대 60초 간격으로 DB의 기한 지난 주차를 찾아 `close --if-due`를 호출하는 방식으로 제안한다. 일요일 20:00을 timer에 별도로 고정하지 않아 DB 일정 변경과 이중 관리하지 않는다. `--if-due`는 상태 잠금 뒤 최신 예정 마감을 다시 읽으며 C 이전이면 쓰기 없이 종료한다. 운영자의 조기 마감은 `--early --reason <code>`를 명시한 경우에만 허용한다. 일정 변경과 마감 명령도 같은 상태 잠금으로 직렬화하므로, 마감을 21:00으로 옮긴 뒤 남아 있던 20:00 호출이 조기 마감하지 못한다.

상태 확인과 접수 차단의 정확성은 timer의 정시 실행에 의존하지 않는다. DB에 ACTIVE가 저장되어 있어도 기한 지난 미마감 주차가 있으면 health/status의 **실효 운영 상태**와 접수 허용값은 즉시 MAINTENANCE/false다. DB 상태 버전은 실제 상태 변경 때만 증가하며 조회만으로 쓰기를 만들지 않는다. 클라이언트는 같은 state_version이어도 최신 서버 시각의 접수 허용값 변화를 반영한다. 부팅 시에도 같은 규칙으로 차단하고 관리 명령이 마감을 완료한다. 자동 운영 재개는 하지 않는다.

```mermaid
stateDiagram-v2
    ACTIVE --> MAINTENANCE: 예약 마감 또는 SSH close
    MAINTENANCE --> MAINTENANCE: 분석 · 순위 검토 · 당첨 확정
    MAINTENANCE --> ACTIVE: SSH resume · 선행 조건 통과
```

## 3. 마감 경계와 동시성

### 접수 시각의 의미

경품의 기준은 클라이언트 `played_at`, HTTP 요청 도착, 응답 수신 시각이 아니라 **DB 잠금 아래 신규 저장을 승인한 `admitted_at`**이다. 기존 `received_at`과 원본은 보존하며 신규 메타데이터로 기준을 명시한다. 정확히 C에 승인되는 요청은 제외한다.

예약 마감 직전에 승인받은 트랜잭션의 커밋·응답은 C를 조금 넘길 수 있다. 이를 숨기고 물리적 커밋을 초 단위로 보장한다고 설명하지 않는다. 권장 의미는 **C부터 신규 승인을 막고, 이미 승인된 짧은 트랜잭션을 마친 다음 MAINTENANCE 전환을 커밋**하는 것이다. 전환이 완료된 뒤 신규 결과 행은 0건이다. `cutoff_at`, `maintenance_entered_at`, `snapshot_created_at`을 각각 기록한다. 이 경계 의미는 구현 전에 승인받을 정책이다.

### 잠금과 저장 순서

1. 모든 신규 쓰기 트랜잭션은 동일한 운영 상태 1행에 `FOR SHARE`를 획득한 뒤 DB `clock_timestamp()`와 상태를 읽는다. 상태 잠금 → 주차 → registry → 판/사용자 순서를 고정한다. 승인 시각은 잠금 대기 전의 `CURRENT_TIMESTAMP`로 정하지 않는다.
2. ACTIVE이고 C 이전일 때만 승인한다. 승인한 신규 결과와 판별 메타데이터를 같은 트랜잭션에 저장하고 잠금을 커밋까지 유지한다. 신규 결과의 수신 시각, 서버 시작 시각, 신규 UUID 등록 시각도 잠금 아래 읽은 DB 시각을 명시적으로 기록해 트랜잭션 시작 시각의 역전을 피한다. 기존 행의 시각은 수정하지 않는다.
3. 마감 명령은 같은 상태 행에 `FOR UPDATE`를 획득한다. 선행 승인 트랜잭션이 끝난 뒤 CLOSED 주차·MAINTENANCE·경계 이력을 한 트랜잭션에 커밋한다. C 이후 공유 잠금을 잡은 신규 요청은 승인되지 않는다. 잠금 timeout은 신규 접수 성공으로 처리하지 않는다.
4. 그 뒤 고정 대상에서 분석·순위 스냅샷을 한 트랜잭션으로 만들고 완전성·건수·정렬·해시를 검증한 뒤 `snapshot_ready=true`로 발행한다. 도중 실패하면 이미 커밋된 MAINTENANCE를 유지한다. 같은 명령 재실행으로 미완료 단계만 복구한다. 부분 스냅샷은 조회·당첨 확정에 공개하지 않는다.
5. 현재 `reserve_route()`는 결과 검증과 **다른 트랜잭션**이다. 예약 전·결과 저장 전 양쪽에서 상태 잠금/시각을 다시 검사한다. 예약 성공이 마감 이후 결과 저장 허가가 되지 않는다. 마감 전 예약만 있고 결과가 없는 UUID는 그대로 보존한다.
6. `reserve_invalid_online()`과 Pydantic 오류 handler에도 동일 게이트를 적용한다. 점검 중 잘못된 온라인 요청 때문에 registry 행이 새로 생겨서는 안 된다. 다른 경로로 바꾸어 재제출할 수 있다는 뜻도 아니다.
7. 동일 원본 ACK는 인증·저장 행·원본 필드·경로를 검사하는 **읽기 경로**로 먼저 처리한다. 새 예약·verification 업데이트·접수 시각 변경을 하지 않는다. UUID가 같아도 다른 내용·사용자·경로면 기존 409/인증 거부 정책을 유지한다.

현재 `database()`는 프로세스의 첫 연결에서 스키마 SQL도 실행한다. 후속 구현에서는 배포/기동 초기화를 요청 처리와 구분하고, 점검 중 health·ACK·수상 조회가 스키마 생성/뷰 갱신을 유발하지 않게 한다. 이 작업을 이유로 기존 모듈을 더 나누거나 자동 운영 마이그레이션을 실행하지 않는다.

일반 SELECT는 이 상태 행의 잠금 읽기를 요구하지 않게 한다. DBeaver와 백업에 광범위한 테이블 배타 잠금을 걸지 않는다. PostgreSQL의 [행 잠금 규칙](https://www.postgresql.org/docs/16/explicit-locking.html)과 [현재 시각 함수](https://www.postgresql.org/docs/16/functions-datetime.html)에 근거한 제안이며 운영 DB에서 실행 검증한 결과는 아니다.

## 4. 오프라인·지연·재전송 처리 권장안

공식 누적 랭킹과 **경품용 주간 랭킹**을 분리한다. 전자는 기존 `runs`만 사용하고, 후자는 해당 주차 서버 시작·온라인 검증·마감 전 접수·이벤트 메타데이터가 모두 있는 판만 사용한다. `ranked_legacy`와 `unverified_offline`은 새 경품 이벤트에서 제외한다. 기존 행에 자격을 소급 부여하지 않는다.

| 상황 | MAINTENANCE 중 | ACTIVE 재개 후 일반 보존 | 경품 처리 |
| --- | --- | --- | --- |
| S 이후 시작, C 전에 검증·접수 완료 | 저장 원본 그대로 유지 | 추가 저장 없이 ACK | 같은 주차 후보 대상 |
| C 전에 시작했지만 C 이후 종료 | 신규 결과 저장하지 않고 일시 보류 | 기존 시작·7일 창·공식 검사 통과 시 `runs` 저장 가능 | 시작 주차 마감으로 제외. 다음 주차로 이월하지 않음 |
| C 전에 종료했지만 첫 서버 접수는 C 이후 | 신규 저장 보류 | 기존 경로·검사 통과 시 일반 보존 | 클라이언트 종료 시각으로 소급하지 않으며 이전/다음 경품 제외 |
| C 전에 승인·저장됐으나 응답만 유실 | 동일 원본 읽기 ACK 200, 쓰기 0건 | 같은 ACK | 최초 자격·시각·순위 유지 |
| 점검 중 새 온라인 시작 요청 | 시작·registry 생성 거부 | 거부된 시작을 나중에 만들어주지 않음 | 제외. 구형 missing_start는 기존 보류 유지 |
| 점검 중 명확한 오프라인 시작 | 신형 UI는 시작 차단. 구형/단절 클라이언트 결과는 로컬 보존만 | 기존 capture 근거·capability·범위·7일 창 통과 시 `offline_analysis_runs`만 가능 | 항상 제외. 온라인이나 공식 `runs`로 전환 금지 |
| 완전 오프라인 종료 후 다음 주 제출 | 점검 중 보류 | 기존 미검증 경로로만 저장 가능 | 제출 주차 경품도 제외 |
| 출처 불명·capture 유실·기존 영구 보류 | 기존 원본·보류 상태 유지 | 임의 재분류·재POST 없음 | 제외 |
| 시작이 S 이전, 결과는 S 이후 | 점검 여부에 따른 기존 처리 | 정상 검증 시 일반 저장 가능 | 다음 주차 시작을 소급 부여하지 않고 제외 |
| 서버에는 이미 다른 내용/경로의 같은 UUID | 인증·충돌 거부, 원본 유지 | 동일 정책 | 순위·당첨 변경 없음 |
| 지연으로 7일 제출 창 초과 | 동일 저장 원본 ACK 외 신규 저장 불가 | 기존 만료/검증 정책 유지, 로컬 원본 보존 | 제외 |

점검 중에는 `runs`, `offline_analysis_runs`, `run_starts`, `run_ingest_registry` 신규 행·자격/사용자 등록·이름 변경을 막는다. 운영자가 실행하는 마감/스냅샷/당첨 상태 쓰기, 기존 백업·트래픽 계측은 별도 관리 작업이다. 사용자 게임 접수 중단을 PostgreSQL 전체 read-only 전환으로 구현하지 않는다.

재개 후 들어온 지연 온라인 기록은 공식 검증을 통과하면 **누적 랭킹에는 기존 정책대로 반영될 수 있다**. 그러나 `origin_week_id`와 결과 `admitted_at`을 함께 검사하므로 닫힌 주차나 다음 주 경품 순위에는 들어오지 않는다. 일반 수집 분석은 실제 서버 접수 주차에 포함하고 `exclusion_reason=closed_origin_week` 등으로 구분한다. 닫힌 주차 분석은 재계산하지 않는다.

운영을 재개했지만 다음 주차의 S 이전인 공백에 접수한 기록도 기존 일반 데이터로 보존한다. 이때 `receipt_week_id=NULL`, `prize_eligible=false`, `exclusion_reason=outside_event_window`로 남기고 어느 주간 스냅샷에도 임의 이월하지 않는다. 기존 `play_analysis`에서는 조회할 수 있다. 따라서 주간 분석의 수집 건수는 모든 기간의 누적 데이터 건수와 다를 수 있으며, 실제 발생 주차의 전체 오프라인 플레이 횟수로 해석하지 않는다.

오프라인의 실제 시작 시각·점검 중 플레이 여부는 클라이언트 값만으로 증명할 수 없다. 경품을 전부 제외하는 정책으로 이 불확실성을 격리한다. 알려진 점검 중 생성 여부는 보조 진단값일 뿐 검증 근거로 승격하지 않는다.

## 5. 주간 랭킹·당첨 확정

경품 자격은 `verified_online`이면서 서버 시작 시각과 결과 승인 시각이 모두 `[S,C)` 안에 있고, 해당 판의 서버 시작 메타데이터가 같은 주차를 가리키는 경우에만 부여한다. 이벤트 도입 이전 시작·누락된 메타데이터는 자동 복원하지 않는다.

권장 동점 순서는 점수 내림차순 → 생존시간 내림차순 → 서버 결과 승인 시각 오름차순 → run UUID 오름차순이다. 각 UUID의 최고 1판도 같은 순서로 선택하고 최종 순위 번호는 유일하게 부여한다. 기존 누적 랭킹의 `played_at` 동점 순서는 바꾸지 않는다. 새 이벤트의 동점 정책은 공지·승인 후 주차 정책 버전에 고정한다.

운영자는 고정 스냅샷의 상위 후보와 의심 플래그를 검토한다. 자동 상위 3명 표시는 **후보**이며 확정이나 지급이 아니다. 후보를 제외한다면 reason_code·검토 근거·검토자 표식을 남기고, 다음 순위 후보를 검토한다. 최종 1~3위 수상 슬롯과 원래 순위 번호는 별도 보존한다. 유효 후보가 3 UUID 미만이면 있는 후보만 확정하고 빈 슬롯 사유를 기록한다. 같은 닉네임의 다른 UUID는 합치지 않는다. UUID는 사람 수가 아니며 1인 다중 UUID 수상을 기술적으로 막는 계정 인증은 이번 범위에 없다.

확정 트랜잭션은 주차 잠금, 스냅샷 ready·해시 일치·review 완료, UUID/슬롯 유일성, 후보 포함 여부를 확인하고 winners를 한 번만 저장한다. 같은 내용 재실행은 기존 결과를 반환하고, 다른 내용으로 재확정은 상태 충돌로 거부한다. 확정 후 자동 재집계·덮어쓰기·재추첨은 제공하지 않는다. 운영자가 임의로 원본/순위를 고쳐 수상을 바꾸는 절차도 기본 명령에서 제외한다.

수상 팝업은 현재 브라우저가 소유한 UUID의 Bearer 인증으로 조회한다. 같은 브라우저의 과거 UUID도 기존 `BrowserServerSync`의 각 소유 자격으로 조회하므로 닉네임 변경 전 수상을 놓치지 않게 한다. nickname이나 공개 UUID만으로 다른 사람의 상품을 조회·수령할 수 없다. 일반 팝업 조회는 DB 쓰기가 없고, 확인 상태 변경은 ACTIVE에서만 허용한다. 팝업 확인은 실제 상품 지급 완료와 구분한다.

현재 계정·본인 인증·상품 전달 수단은 없다. 구현 전에 상품 종류와 전달 경로를 결정해야 한다. 권장 팝업은 확정된 주차·수상 순위·운영자가 정한 수령 안내만 보여주고 연락처를 게임 DB에 새로 수집하지 않는다. 금전성 쿠폰 발급, 일회용 수령 코드, 외부 전송/개인정보 수집은 별도 설계·승인 대상이다. 다른 기기나 삭제된 브라우저의 수상 복구도 현재 자격만으로 보장하지 않는다.

## 6. 신규 저장 구조와 조회 권한 제안

기존 여섯 테이블과 `play_analysis`의 계약·행·UUID를 보존하고 추가 객체로 구성한다. 아래 이름과 컬럼은 **DDL 작성 전 계약 초안**이다. 이번에는 생성 SQL을 실행하지 않는다.

| 추가 저장 객체 | 핵심 내용 |
| --- | --- |
| `operation_state`, `operation_history` | singleton 상태, state_version, 예상 재개 시각, 변경 DB 시각, 명령 UUID·결과. 명령/버전 유일 제약 |
| `event_weeks` | week UUID, S/C/예약 마감, 직전 week UUID, 상태, 마감/스냅샷/확정 시각, 정책 버전, 해시·건수. 같은 이벤트 내 기간 겹침 금지 |
| `event_run_starts` | run UUID PK·기존 시작 참조, 서버 시작 주차 nullable, 상태 버전. `run_starts`와 같은 트랜잭션에 저장 |
| `event_run_receipts` | run UUID PK, receipt_week_id nullable, origin_week_id nullable, admitted_at, verification_status, prize_eligible, exclusion_reason. 원본 결과와 원자 저장 |
| `weekly_snapshot_runs` | `(week_id,run_id)` PK. 접수 주차별 판 요약의 고정 복사본. nickname·자격·IP·브라우저 ID 제외 |
| `weekly_snapshot_players` | `(week_id,player_id)` PK. 해당 `[S,C)`에 등록한 UUID와 created_at의 고정 목록. 0판 신규 UUID도 포함 |
| `weekly_rank_snapshots` | `(week_id,player_id)` PK 및 `(week_id,position)` UNIQUE. 최고 run·점수·생존시간·서버 접수 시각의 고정 복사본 |
| `weekly_reviews`, `weekly_winners` | 후보 검토와 사유 코드, `(week_id,prize_slot)` PK·`(week_id,player_id)` UNIQUE, 확정 스냅샷 해시. 인증 비밀과 개인 연락처 제외 |

스냅샷 행은 닫힌 접수 구간에서 만들고 발행 후 UPDATE/DELETE를 막는 DB 제약/트리거와 앱의 쓰기 경계를 함께 설계한다. 앱의 임의 upsert로 기존 스냅샷을 덮어쓰지 않는다. DB 소유자·superuser의 수동 변경까지 불가능한 보관소라고 설명하지 않는다. 앱 역할이 현재 스키마 초기화도 수행하므로 완성 DDL 단계에서 소유권·트리거 우회 가능성을 별도 검토하고 역할 확대/재구성은 승인 없이 실행하지 않는다.

스냅샷 해시는 정책 버전·S/C·등록 UUID 목록·판 목록·순위 목록을 고정 정렬하고, 시각 UTC 마이크로초·숫자·NULL의 직렬화 규칙을 고정해 계산한다. 당첨 확정 시각처럼 나중에 추가되는 값은 이 입력 해시에 넣지 않는다. 별도 `finalization_hash`는 입력 스냅샷 해시·정책 버전·최종 검토 결정·수상 슬롯/UUID/run·빈 슬롯 사유·확정 시각을 묶고, 무당첨 확정에도 생성한다. 확정 전에는 NULL이며 확정 후 두 해시 모두 불변이다. close 재시도 때 입력 해시가 다르면 덮어쓰지 않고 점검을 유지한다.

읽기 전용 분석 계정에는 raw 신규 테이블 대신 다음 **고정 스냅샷의 안전한 뷰**만 제안한다. 이번 권한 추가는 아직 승인·적용되지 않았다.

| 제안 조회 뷰 | SQL 초안이 요구하는 컬럼 |
| --- | --- |
| `weekly_analysis_weeks` | week_id, previous_week_id, starts_at, cutoff_at, maintenance_entered_at, snapshot_created_at, finalized_at, snapshot_ready, policy_version, snapshot_hash, finalization_hash |
| `weekly_analysis_rows` | week_id, run_id, player_id, score, survival_time, game_version, played_at, received_at, admitted_at, device_type, death_obstacle, max_speed, verification_status, prize_eligible, exclusion_reason |
| `weekly_analysis_players` | week_id, player_id, created_at |
| `weekly_analysis_ranking` | week_id, position, player_id, run_id, score, survival_time, admitted_at |
| `weekly_analysis_winners` | week_id, prize_slot, snapshot_position, player_id, run_id, finalized_at |

`snapshot_ready=false`인 주차는 이 뷰들에서 노출하지 않는다. 새 권한을 검토할 때 제출할 SQL 범위는 아래 뷰 다섯 개 SELECT이며, 실제 DDL·뷰 정의·권한 영향 보고와 사용자 승인 전 실행하지 않는다.

```sql
-- 미승인 권한 변경 제안. 실행 금지. 기존 역할 생성 SQL은 재실행하지 않는다.
GRANT SELECT ON public.weekly_analysis_weeks TO jumpbugi_analytics_ro;
GRANT SELECT ON public.weekly_analysis_rows TO jumpbugi_analytics_ro;
GRANT SELECT ON public.weekly_analysis_players TO jumpbugi_analytics_ro;
GRANT SELECT ON public.weekly_analysis_ranking TO jumpbugi_analytics_ro;
GRANT SELECT ON public.weekly_analysis_winners TO jumpbugi_analytics_ro;
```

위 SQL은 **뷰 다섯 개 SELECT**이며 행 잠금·쓰기·registry·소유권/자격 조회 권한을 포함하지 않는다. 기존 `players`, `runs`, `play_analysis`의 승인된 권한은 유지한다. 분석 UUID도 외부 공개용 익명 정보로 단정하지 않고 운영자 전용 가명 식별자로 취급한다.

## 7. 서버·프론트엔드 응답 제안

복잡한 관리자 웹사이트·외부 관리자 API는 만들지 않는다. 기존 health GET에 capability와 공개 운영 상태를 추가하여 Nginx 경로 확대를 줄인다. health의 DB 건강과 운영 모드는 별도 필드다. 점검 중 DB가 정상이면 health는 200이며 `operation_mode=MAINTENANCE`다.

```json
{
  "operation_mode": "MAINTENANCE",
  "state_version": 12,
  "server_time": "2026-12-06T11:00:00Z",
  "cutoff_at": "2026-12-06T11:00:00Z",
  "expected_resume_at": null,
  "can_start": false,
  "can_submit_new": false
}
```

모든 신규 쓰기 거부는 원본을 버리는 409/422 대신 503과 기계 판독 가능한 `maintenance` 코드를 반환한다. `Retry-After: 60`은 상태 재확인 간격이며 재개 약속이 아니다. 기존 문자열 detail 매핑과 충돌하지 않게 코드를 별도 필드로 추가하고 신형 클라이언트에서 해석한다. 503 Retry-After 처리를 보완하고 큐를 rejected로 바꾸지 않는다. 신형 웹은 점검 중 POST 반복을 멈추고 60초 간격에 작은 무작위 지연을 더해 health만 확인한다. 재개 후에는 UUID별 기존 큐·보류·원본 ACK 검사를 거쳐 순차 제출한다.

동일 원본 확인을 원하면 인증된 기존 결과 POST에 200 읽기 ACK를 허용하지만, UI가 점검 중 모든 큐를 반복 POST할 필요는 없다. 운영 모드 차단은 기존 OFFLINE_ANALYSIS 토글과 독립적이며 두 종류의 이미 저장된 원본 ACK는 신규 수집 비활성 상태에서도 인증 후 가능하도록 설계한다. 현재 `record_offline_run()`은 토글 검사를 ACK보다 먼저 하므로 이 순서도 후속 구현 대상이다.

점검 안내는 canvas 바깥 HTML 영역으로 제공한다. 화면 폭에 맞는 줄바꿈·세로 스크롤, 320px 모바일/PC·가로/세로 화면·확대·키보드 포커스·스크린리더를 확인한다. 표시 문구는 다음을 그대로 사용한다.

> 점프부기 주간 정기 점검
>
> 이번 주 랭킹 이벤트가 마감되었습니다.
>
> 플레이 기록 분석 및 당첨자 선정을 진행하고 있습니다.
>
> 점검이 완료되면 다시 게임을 이용하실 수 있습니다.
>
> 이번 주에도 플레이해 주셔서 감사합니다.

예상 재개 시각이 null이면 관련 문장 자체를 표시하지 않는다. ready/intro/running/paused/gameover의 시작·재시작·키·터치·닉네임 저장 경로를 모두 통제하고 음악/게임 루프를 정지한다. 진행 중 판은 현재 상태·결과 원본을 보존하며 임의 게임오버 결과를 생성하지 않는다. 이미 종료돼 큐에 든 결과만 기존 정책으로 재전송한다. 탭 복귀·online 이벤트와 주기 확인으로 상태를 갱신하며 다른 UUID의 클라이언트가 점검 안내를 덮어쓰지 않게 공통 상태를 둔다.

완전 단절 상태나 구형 캐시에서는 최신 점검 상태를 알 수 없어 로컬 플레이까지 원격으로 강제 차단할 수 없다. 마지막 확인 상태가 MAINTENANCE이면 신형 UI는 차단을 유지하고, 상태를 모르는 오프라인 플레이는 기존 로컬 보존만 허용한다. 어느 경우든 서버 경품 자격을 얻지 못한다. 상태 조회 실패를 ACTIVE로 추정하거나 경품 참가 가능으로 표시하지 않는다.

수상 조회는 기존 허용 경로인 인증된 `GET /api/players?view=weekly-awards` 확장을 권장한다. 최종 경로는 구현 전에 확정하되 UUID/Bearer는 URL에 넣지 않는다. 선택한 요청에 Authorization 헤더를 붙이는 클라이언트 보완과 공개 경계·정확한 Nginx 허용 경로를 검증한다. 응답에는 현재 소유 UUID의 확정 결과·수령 안내만 담는다. 분석용 UUID 목록·다른 사용자의 상품 정보는 공개하지 않는다.

## 8. 관리자 전용 명령 계약

아래 `jumpbugi-ops`는 **미구현 명령의 인터페이스 제안**이다. SSH의 제한된 sudo 권한으로 root 소유 고정 실행 파일만 실행하고, DB 연결은 기존 비공개 설정에서 읽는다. DB 비밀번호·자격·임의 SQL·파일 경로를 인자로 받지 않는다. 관리자용 HTTP endpoint나 새 외부 포트를 열지 않는다.

| 명령 예 | 동작·반복 실행 규칙 |
| --- | --- |
| `jumpbugi-ops status` | DB 실제 시각, 운영 상태/버전, 기한 경과 여부, 현재/다음 주차, 스냅샷/당첨 상태, 예상 재개를 읽음 |
| `jumpbugi-ops schedule --week <UUID> --start <offset-time> --close <offset-time> --previous <UUID>` | 아직 열리지 않은 주차 생성. 동일 설정은 no-op, 겹침/동일 UUID 다른 설정은 충돌. 첫 주는 previous 없음 |
| `jumpbugi-ops reschedule-close --week <UUID> --close <offset-time> --reason <code>` | 마감 전만 허용, 변경 시각·정책 이력 보존. past cutoff 지정·닫힌 주차 수정 거부 |
| `jumpbugi-ops close --week <UUID> --if-due --request-id <UUID>` | 최신 DB 일정의 기한이 지난 경우만 신규 승인 차단·마감·스냅샷. 같은 명령/주차 재실행 시 기존 해시 반환 또는 미완료 스냅샷 단계만 복구 |
| `jumpbugi-ops close --week <UUID> --early --reason <code> --request-id <UUID>` | 명시적인 조기 마감. 잠금 획득 후 DB 시각을 C로 고정. `--if-due`와 동시 지정 금지 |
| `jumpbugi-ops summary --week <UUID>` | 고정 분석 요약. snapshot_ready 전에는 미완료로 표시 |
| `jumpbugi-ops ranking --week <UUID> --limit 20` | 고정 주간 순위와 검토 상태 조회. 실시간 누적 순위와 혼용하지 않음 |
| `jumpbugi-ops review --week <UUID> --player <UUID> --decision <approve/exclude> --reason <code>` | MAINTENANCE·미확정 주차에서만 검토. 변경 이력 보존, 자유 입력 개인정보 저장 금지 |
| `jumpbugi-ops finalize --week <UUID> --snapshot-hash <hash> --request-id <UUID>` | 검토 승인된 최상위 최대 3 UUID를 단일 확정. 같은 결과는 no-op, 확정 후 다른 결과 거부 |
| `jumpbugi-ops resume --expected-version <n> --request-id <UUID>` | 기한 지난 미마감·미완료 스냅샷·필요한 미확정 주차가 없을 때 ACTIVE. 기존 보호 latch는 해제하지 않음 |
| `jumpbugi-ops end-event --event <UUID> --request-id <UUID>` | 현재 주차가 열렸으면 먼저 같은 마감/점검 절차, 이후 경품 이벤트만 ENDED. 결과·누적 기록 보존. 일반 게임 재개는 resume로 별도 실행 |

`--request-id`는 명령 종류·정규화 인자와 결합해 기록한다. 같은 ID를 다른 인자로 재사용하면 거부한다. state_version 비교와 DB 잠금으로 close/resume/finalize 동시 요청을 직렬화한다. 이미 ACTIVE인 동일 resume는 성공 no-op로 반환할 수 있지만, 그 사이 새로운 마감이 생겼으면 과거 resume를 재적용하지 않는다. 여러 주차가 기한을 넘겼으면 누락 주차를 명시적으로 닫고, 무플레이 주차도 빈 스냅샷/무당첨 사유로 확정한다.

`--if-due`의 기한 전 no-op는 명령 성공 완료 이력을 만들지 않는다. timer는 각 시도에 새 request UUID를 사용하고 DB의 week UUID/마감 상태로 중복을 막는다. 관리 명령의 실패는 비정상 종료 코드와 안전한 단계/reason_code로 남긴다. 특히 스냅샷 실패 때 마감 성공으로만 표시하거나 자동 resume하지 않는다.

ENDED 이벤트의 미래 주차는 열지 않으며 해당 이벤트에 대한 예약 timer 호출은 상태 확인 후 no-op로 끝낸다. 이벤트 종료가 매주 일반 게임을 계속 점검으로 바꾸는 동작을 남기지 않게 한다.

일반 주간 마감 후에는 분석·검토·확정 완료를 resume의 선행 조건으로 권장한다. 이벤트 종료 이후에도 과거 미확정 주차를 건너뛰지 않는다. 재개가 비용 보호·계측 실패·보안 차단을 덮어쓰거나 nginx/API를 강제로 시작하지 않는다.

## 9. 분석 기준과 SQL·CSV 절차

동반 [주간 분석 SQL 초안](WEEKLY_ANALYSIS_QUERIES_DRAFT_2026-12-05.sql)은 위 신규 안전 뷰를 전제로 한 읽기 전용 템플릿이다. 현재 DB에는 뷰가 없으므로 **현행 운영 SQL로 실행하지 않는다**. 기존 `analytics_queries.sql`과 CSV 계약을 대체하지 않는다.

주간 총 플레이 횟수는 실제 사람의 조작 횟수가 아니라 `[S,C)`에 서버가 새로 승인·수집한 결과 행 수다. 공식·미검증·legacy별 건수를 함께 표시한다. 날짜·시간대는 admitted_at을 KST로 변환한다. 새 기능 전 자료의 기존 분석은 received_at 기준을 유지하며 두 기준을 조용히 섞지 않는다. 주차마다 동일한 정책 버전·수집 기준을 적용하고, 정책 변경 주차는 비교에 표시한다.

| 지표 | 계산 기준 |
| --- | --- |
| 총 플레이·활성 ID | snapshot 행 수·서로 다른 player UUID 수. 공식/미검증 구분 |
| 신규 등록 ID | 플레이가 0건이어도 `[S,C)` 등록 스냅샷에 포함 |
| ID별 플레이 | snapshot의 UUID별 행 수·검증 상태별 건수 |
| 최고·평균 점수, 평균·중앙 생존시간 | 검증 상태별 산출. 미검증과 공식의 혼합값을 공식 지표로 표시하지 않음 |
| 날짜별·시간대별 플레이 | KST 날짜와 0~23시. 빈 구간은 0건, 비율의 분모가 0이면 NULL |
| 기기별 비율 | 저장된 desktop/mobile별 판 수 ÷ 동일 검증 상태의 전체 판 수. 클라이언트 신고값이며 사람·기기 대수 아님 |
| 전주 대비 재방문 | 직전 지정 주차의 활성 UUID 중 이번 주에도 수집된 UUID 비율. 전체 수집과 verified_online만의 값을 각각 계산. 전주가 없거나 0명이면 NULL |
| 검증/미검증 비율 | verified_online·ranked_legacy·unverified_offline 3종을 모두 노출. legacy를 검증 완료로 합치지 않음 |
| 주간 순위·당첨 후보 | 고정 경품 순위에서 조회. 검토 전 상위 3은 후보, 확정 winners와 구분 |
| 점수 조작 의심 | 동일 요약 반복·상위 이상치 등을 reason_code로 제시. 자동 부정행위 확정/삭제/당첨 제외를 하지 않음 |

의심 탐지는 저장된 판 요약만으로 제한한다. 원래 API에서 거부한 요청은 결과 테이블에 없고, 이번 설계는 거부 payload·IP·입력 궤적을 새로 수집하지 않는다. 합법적 상위 점수도 플래그될 수 있으므로 후보 검토 자료로만 사용한다.

CSV 추출 절차는 다음과 같다.

1. 기존 SSH 터널과 `Jumpbugi-Oracle-ReadOnly` DBeaver 연결을 사용한다. 기존 역할 생성 SQL과 비밀번호 설정을 다시 실행하지 않는다.
2. 운영 status와 snapshot_ready, week UUID, S/C, 정책 버전·스냅샷 해시를 확인한다. 직전 주차도 ready인지 확인하고 없으면 재방문을 비교 불가로 둔다.
3. 같은 연결에서 `BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;`로 일관된 조회를 시작한다. DBeaver 자동 커밋·별도 Export 연결 사용 여부를 확인한다. 다른 연결을 써야 하면 불변 스냅샷 ID·해시를 전부 명시해 동일 주차임을 대조한다. 장시간 트랜잭션을 열어둔 채 수동 검토하지 않는다.
4. SQL 파일의 `:week_id`에 실제 week UUID를 바인딩하고 쿼리별 결과를 UTF-8·헤더 포함·NULL은 빈 값으로 추출한다. 시각은 UTC ISO 8601로 내보내고 KST 날짜·시간 파생 컬럼은 이름에 `_kst`를 붙인다.
5. 기존 `players.csv`, `runs.csv`, `play_analysis.csv`를 덮어쓰지 않는다. Git 제외 프로젝트 `output/weekly/<week-id>/<snapshot-hash>/<export-uuid>/`에 weekly_metadata.csv, weekly_summary.csv, weekly_new_ids.csv, weekly_per_id.csv, weekly_metrics.csv, weekly_daily.csv, weekly_hourly.csv, weekly_devices.csv, weekly_retention.csv, weekly_trust.csv, weekly_ranking.csv, weekly_winners.csv, weekly_suspects.csv, weekly_rows.csv를 별도로 저장한다. 매 추출마다 새 export UUID를 사용해 이전 묶음을 덮어쓰지 않는다.
6. 건수·중복 run UUID 0·검증 상태별 합계·순위 UUID 유일·스냅샷 해시를 대조한 뒤 COMMIT한다. export UUID/시각·정책 버전·입력 CSV SHA256·스냅샷 해시·finalized_at/finalization_hash를 로컬 manifest에 남긴다. 확정 전 묶음은 후보 분석용이고 확정 후 새 묶음만 당첨 최종본이다. 분리된 Export 연결에서 확정 시점이 달라지면 해당 묶음을 완료 처리하지 않고 같은 트랜잭션으로 다시 추출한다. 무당첨도 finalized_at/해시로 미확정과 구분한다. 신규 문서나 Git에 원시 행을 붙이지 않는다.
7. Pandas는 별도 주간 입력 계약으로 읽고 문자열 UUID, UTC datetime, KST 변환, 빈 분모·빈 주차·상태별 median을 처리한다. 기존 `analyze_play_csv.py`는 기존 CSV 전용이므로 신규 CSV를 이름만 바꿔 넣지 않는다. 향후 전용 옵션 또는 별도 처리의 실제 코드는 구현 검토 대상이다.
8. Power BI는 같은 폴더의 고정 CSV를 수동 가져오기/새로고침한다. week_id·UUID는 텍스트, 비율은 0~1, UTC 시각과 KST 파생값을 구분한다. 파일 교체가 닫힌 주차의 입력을 바꾸지 않게 주차별 보존한다. 온라인 게시·예약 동기화·새 유료 서비스는 추가하지 않는다.

Repeatable Read는 동일 트랜잭션에서 일관된 조회 범위를 유지하기 위한 것이다. [PostgreSQL 16 격리 수준](https://www.postgresql.org/docs/16/transaction-iso.html)을 따르며, 최종 순위 불변성은 조회 격리 수준만으로 얻지 않고 영속 스냅샷으로 보장한다.

## 10. 보안·백업·비용·복구 영향

기존 소유권, CORS, 정확한 경로 허용, 4KiB, 요청/연결 제한, 7일 제출 창, 공식 범위·시간 검사와 offline 경로 고정은 유지한다. 새로운 코드에서도 점검은 이 검사를 우회하는 성공 응답이 아니다. 관리 명령과 로그에는 비밀번호·Bearer·해시 자격·닉네임·원시 결과를 출력하지 않고 상태·건수·reason_code·관리 명령 ID만 남긴다.

기존 백업 timer·보관·압축·무결성·1GB 여유 보호를 바꾸지 않는다. 새 주차/운영 상태/스냅샷/당첨 객체도 기존 public 스키마 백업·복원 검증에 포함한다. 현재 `database_backup.py`는 `pg_tables`에서 public 테이블 목록을 읽어 행 수 manifest를 구성한다. 새 객체 포함 여부와 복원 후 검증은 실제 후보 백업으로 다시 확인한다. 복원 clone에서 MAINTENANCE·CLOSED·FINALIZED·주차 해시·당첨 결과가 복구되는지 확인한다. 원본 DB를 복원 시험 대상으로 쓰지 않는다.

스냅샷은 추가 디스크·WAL·백업 공간을 쓴다. 기존 보호는 누적 hard cap이 아니며 주차별 크기·처리 시간·공간을 합성 데이터로 측정한다. 공간 부족으로 스냅샷이 실패하면 점검을 유지하고 자동 데이터 삭제·접수 재개를 하지 않는다. 보존 기간·정리 작업은 이번에 신설하지 않는다.

호환되지 않는 구형 서버로 되돌리면 점검을 무시하거나 새 경품 메타데이터 없이 저장할 수 있다. 따라서 새 기능이 활성화된 후 rollback은 점검 게이트·registry를 이해하는 버전으로만 한다. 불가피한 긴급 복구에서는 공개 쓰기를 먼저 차단하고 기존 보호 절차로 서비스 중단을 유지하며, SSH·PG·조회·백업은 유지한다. DB 전체 복원·새 테이블 삭제·기존 사용자 초기화는 자동 복구 절차에 넣지 않는다.

## 11. 구현 이후 필수 검증 계획

아래는 모두 **계획/미실행**이다. 이번 문서 검토를 기능 PASS로 표기하지 않는다. 합성 UUID·격리 DB와 가짜 시계를 사용하고, 운영 DB 파괴 시험·실제 경품 발행은 하지 않는다.

| ID | 검증 | 통과 기준 |
| --- | --- | --- |
| T01 | ACTIVE 수집 | 정상 온라인·미검증 각 경로 및 등록 성공, 기존 범위/소유권 검사 유지 |
| T02 | 점검 신규 저장 차단 | 시작·결과·등록·이름 변경·offline·invalid handler 요청 전후 대상 행/registry 지문 변화 0 |
| T03 | 서버 우회 | 구형 JS·직접 HTTP·동일 UUID 변조·경로 변경·동시 요청에도 신규 저장 0, 기존 인증/429/413 유지 |
| T04 | 조회 유지 | 점검 중 기존 DBeaver ro의 SELECT·새 승인 뷰 조회 성공, 쓰기·자격 조회 거부 유지 |
| T05 | 백업 유지 | 점검 상태에서 기존 managed backup 성공, clone 복원 후 새/기존 행·상태·ACL·해시 대조 |
| T06 | 기존 데이터 | 기존 players/runs/starts/credentials/offline/registry/뷰 계약·원본 지문 보존, 누적 랭킹 비초기화 |
| T07 | 시간 경계 | S-1µs/S/C-1µs/C/C+1µs, 서버/클라이언트 시각 차이·잠금 대기·C 전 승인 후 늦은 커밋 의미 일치 |
| T08 | 전송 경계 | 마감 전 시작/마감 후 종료, 전 종료/후 첫 접수, 응답 유실 ACK, 만료 7일, 시작 응답 유실 처리 |
| T09 | 오프라인 | 점검 중 offline·다음 주 제출·capture 유실·기존 missing_start를 재분류하지 않음. 경품 혼입 0 |
| T10 | 재개 | 새 판 수집 재개, 보류 큐 원본 보존, 동일 ACK 1건, 지연 기록의 과거/다음 경품 혼입 0 |
| T11 | 순위/당첨 불변 | 늦은 전송·재시도·누적 최고점 갱신·닉네임 변경 후 고정 순위·해시·winners 동일 |
| T12 | 다음 주차 | S 이전은 경품 제외, S 이후 새 서버 시작 판만 포함, 주차 겹침/임의 이월 거부 |
| T13 | 재부팅/장애 | MAINTENANCE·기한 경과·스냅샷 중단·확정 후 각 재시작, 상태 영속·미완료 재개·자동 ACTIVE 없음 |
| T14 | 멱등/경합 | close/close, close/submit, reserve/close/result, finalize/finalize, resume/close, end-event 경합과 command ID 충돌 |
| T15 | UI | PC·모바일 모사·실물·Safari 구분, 320px/가로/세로/확대/키보드, 문구·ETA null·게임입력/음악 차단 |
| T16 | 상품 조회 | 현재/과거 소유 UUID만 조회, 잘못된 Bearer 거부, 팝업 확인과 지급 분리, 개인정보 노출 0 |
| T17 | 분석 일치 | 고정 CSV·SQL·Pandas·Power BI 값, 빈 주차·0분모·전주 없음·legacy·지연 수신·시간대/median 대조 |
| T18 | 보호 회귀 | 기존 26보호 경로·계측·latch·서비스·타이머·방화벽 보존. resume가 비용/보안 차단을 해제하지 않음 |
| T19 | 마감 일정 변경 | 20→21시 연기 후 남은 20시 호출은 no-op, 기한 전 호출 뒤 정상 마감 성공, 앞당김·잠금 경합·timer 지연에도 C부터 접수 차단 |
| T20 | 추출/확정 경합 | 확정 전후 입력 해시는 동일·확정 해시는 NULL→고정, 무당첨 확정 구분, 분리 연결의 혼합 묶음 탐지·이전 CSV 덮어쓰기 없음 |

서버 재부팅·DBeaver GUI·정시 백업·실물 기기는 각 실제 검증 증거를 별도로 남긴다. 로컬 자동 검사로 운영 PASS를 대신하지 않는다.

### 이번 설계 산출물의 확인 결과

2026-12-05에 기존 DB와 분리한 임시 로컬 PostgreSQL 18.7을 생성하여, 제안 조회 뷰와 같은 컬럼 계약의 합성 테이블에서 SQL 초안 **14개 조회 모두 실행 PASS**를 확인했다. 빈 주차/NULL 분모, 검증 3종, 평균·중앙값, KST 날짜·24시간 빈 구간, 직전 주차 재방문 1/2, 고정 순위·당첨 조회, 두 의심 플래그 분기를 대조했다. 검증용 DB는 종료·정리했다. 운영 PostgreSQL 16과 신규 실제 뷰/권한의 호환성은 후속 격리 후보 검증 대상이다.

후속 보완한 SQL도 같은 날짜에 별도 임시 PostgreSQL 18.7에서 다시 확인했다. 합성 34판·3 활성 UUID·플레이 없는 신규 UUID 포함 4등록, 빈 주차, 확정 전후, 무당첨 확정, 없는 week UUID의 5가지 경우에 14개 조회가 모두 통과했다. 입력 스냅샷 해시 유지와 finalization_hash의 NULL/확정 구분도 대조했다. 운영 DB와 기존 로컬 DB 연결은 각각 0건이다. 초기 실행의 Windows 제한 토큰/출력 대기 문제를 검증 도구에서 해결한 뒤 성공했으며, 이 문제는 게임/API 기능 실패가 아니다. 임시 DB는 종료·정리하고 합성 검사 도구/요약만 Git 제외 `output/weekly-design-review/`에 남긴다.

이 확인은 SQL 문법·제안 컬럼 계약·합성 집계의 검증이다. 신규 기능, 실제 DDL·트리거·ACL, 동시성·재부팅, 모바일 화면, DBeaver/Power BI GUI와 운영 백업은 구현 후 T01~T20에서 검증한다. 운영 DB 접속·자료 추출·서비스 변경은 수행하지 않았다.

## 12. 승인 전 보고 항목과 후속 순서

이번 추가 요구 1~9의 반영 위치는 다음과 같다. 충돌하는 과거 제안보다 이 문서의 정책을 우선하되, 아래 권장값은 구현 전 검토할 대상으로 구분한다.

| 요구 번호 | 설계 반영 위치 | 구현 후 확인 |
| --- | --- | --- |
| 1. 학습·분석 목적 | §1·§9, SQL 01~14, DBeaver→CSV→Pandas/Power BI 절차 | T17·T20 |
| 2. ACTIVE/MAINTENANCE | §2·§8, DB 영속 상태와 SSH 전용 명령 | T01·T13·T14 |
| 3. 일요일 마감 | §2·§3·§6·§10, 가변 KST 시각·접수 차단·고정 스냅샷·서비스 유지 | T02·T04~T07·T19 |
| 4. 오프라인/경계 | §3·§4, 일반 보존/경품 제외·읽기 ACK·원본 불변 | T07~T12 |
| 5. 사용자 안내 | §7, 요청 문구·확정 ETA만 표시·PC/모바일·서버 차단 | T03·T15 |
| 6. 운영자 분석 | §6·§9, 13종 지표·안전 뷰·고정 기준·인증/개인정보 제외 | T04·T17·T20 |
| 7. 확정/재개 | §4·§5·§8, 최대 3명 검토 확정·수상 팝업·지정 다음 주차·누적 보존 | T06·T10~T12·T16 |
| 8. 운영 명령 | §8·§10, 멱등·경합 방지·장애 복구·이벤트 종료 | T13·T14·T18·T19 |
| 9. 추가 필수 테스트 | §11의 T01~T20, 실제 운영/기기 검증과 로컬 검증 구분 | 모두 구현 후 실행 |

구현 전에 검토할 정책은 다음과 같다.

1. 월요일 00:00~일요일 20:00 KST 기본 구간과 운영자 지정 일정, 신규 승인 시각을 기준으로 하는 마감 경계.
2. 마감 후 처음 제출한 기록은 일반 보존만 허용하며 이전/다음 주 경품에서 제외하는 정책.
3. verified_online만 경품 후보, 서버 접수 시각을 쓰는 동점 순서, 후보 부족·검토 제외·상위 3 확정 규칙.
4. 고정 분석/순위 스냅샷 추가 저장량과 새 안전 뷰 5개의 SELECT 권한 추가.
5. 상품 수령 안내의 실제 전달 경로와 현재 브라우저 소유권의 한계.

설계 검토 이후에는 승인된 정책으로 실제 DDL·권한 SQL·정확한 코드 diff·격리 테스트 결과·적용/복구 절차를 먼저 준비하고, 실제 운영 변경은 별도 승인 후 진행한다. 이번 산출물은 구현 착수·운영 DB 변경·권한 변경·타이머 설치·commit/push·Pages 배포 승인을 뜻하지 않는다.
