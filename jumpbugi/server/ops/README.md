# 클라우드 운영 설정과 검증

## 2026-12-04 승인된 오프라인 분석 수집

사용자는 별도 분석 테이블 구현·검증 후 신규 객체·뷰 SELECT·필요한 백엔드 재시작과 공식 웹 배포를 승인했습니다. 웹/API `0.2.0`·게임 기록 계약 `0.1.0`·웹 태그 `20261203-offline-analysis-1`을 운영 반영했고 기능 커밋 `282b08d`의 공식 배포·실제 수집 45판·SQL/CSV·새 데이터 포함 managed backup/독립 복원이 PASS입니다. 기존 행·역할/ACL·보호 설정 26경로를 보존했고 허용된 `jumpbugi`만 재시작했습니다. 기술 GO·미확인·문서 후속 커밋/manifest 기준은 [최종 보고서](../../docs/OFFLINE_ANALYTICS_RELEASE_2026-12-04.md)를 따릅니다.

`offline_analytics_migration.sql`은 기존 DB `jumpbugi/public`과 네 기존 테이블의 소유자·새 객체 부재·역할을 확인하고 짧은 잠금/문장 제한 안에서 `run_ingest_registry`·`offline_analysis_runs`·`play_analysis`만 추가합니다. 기존 행·UUID·컬럼·계정 설정·PUBLIC ACL을 변경하지 않고 `jumpbugi_analytics_ro`에는 새 뷰 SELECT만 추가합니다. 계정 생성 `analytics_readonly.sql`은 이미 적용됐으므로 다시 실행하지 않습니다. 새 객체가 이미 있으면 무조건 재실행하지 않고 실제 정의·이력을 대조합니다.

배포 전에는 현재 DB의 새 백업·SHA256/전체 해독·독립 임시 DB 복원·디스크 여유·기존 행 지문·서비스/보호 설정을 확인합니다. 백엔드가 기존 온라인 요청과 새 capability를 지원하는 것을 확인한 뒤 새 웹을 배포합니다. `tools/apply_offline_backend.py`는 검증된 백업과 원본 해시를 요구하며 정해진 앱 소스·추가 SQL·`jumpbugi` 재시작만 다루는 도구입니다. 도구가 있다는 사실을 적용 완료로 간주하지 않습니다.

새 API는 기존 `POST /api/runs` 안에서 분석 형식을 구분하므로 Nginx 허용 목록·방화벽·외부 DB 포트를 넓히지 않습니다. 기존 4KiB·공유 요청/연결 제한·7일 제출 창·과금 차단·백업 정책을 유지합니다. 분석 admission은 잔여 1,000,000,000 bytes 미만에서 새 분석 저장을 보류하고 이미 저장한 동일 원본의 ACK를 허용합니다. 이는 누적 저장 공간의 hard cap이 아니므로 새 테이블·인덱스·registry·백업 증가도 계속 관찰합니다.

**복구 시 경로 보호를 유지합니다.** 미검증 행이나 offline 경로 예약이 생기면 registry를 모르는 이전 백엔드가 같은 UUID를 공식 기록으로 받아들일 수 있습니다. `JUMPBUGI_OFFLINE_ANALYSIS=0`으로 새 분석 capability/제출만 중지하고 registry 온라인 검사는 유지하는 복구 경로를 우선합니다. 구형 소스 복귀는 offline 행·경로 표식이 모두 없고 다른 안전 조건도 확인한 경우에만 검토합니다. 기존 행·새 수집 데이터의 삭제나 운영 DB 전체 복원은 자동 실행하지 않습니다.

최종 배포 상태와 PASS·FAIL·미검증 항목은 [학습용 베타 배포 관리본](../../docs/BETA_RELEASE.md)에서 확인한다. 운영 절차·과거 점검 근거는 [클라우드 배포 문서](../../docs/CLOUD_DEPLOYMENT.md)에 둔다.

2026-11-29 현재 소규모 학습용 베타 판정은 **GO**다. 기술 9개와 사용자 OCI 콘솔 확인 2개 PASS이며, 연결 10개 유지 뒤 11번째 요청의 429까지 확인했다. 비용·무료 적용·Budget·Quota는 사용자 콘솔 확인을 근거로 완료했고 청구 금액 자체는 전달받지 않았다. 랭킹 UI `6215829`의 공개 브라우저 48개·Node 57개 및 사용자 실물폰 로딩 확인은 게임 저장 검증과 구분한다.

이 폴더는 운영 설정 템플릿과 검사 도구를 보관한다. 2026-11-29 사용자 승인으로 아래 트래픽 보호·실패 handler·guarded Certbot hook과 IPv6 보호를 기존 서버에 적용하고 실제 동작을 검증했다. 파일의 존재만으로 나머지 템플릿까지 설치됐다고 해석하지 않는다. 기존 보호 장치를 삭제·약화하거나 확인되지 않은 설정으로 덮어쓰지 않는다.

11/29 베타 당시 목표는 개발 범위를 확대하지 않는 학습용 배포였다. 기본 API 악용 방지·데이터 보호를 적용하고 계정 시스템·완전한 위변조 방지·서버 이중화·추가 분석 서비스는 제외했다. 후속 승인한 분석 수집은 새 유료 자원 없이 기존 API·PostgreSQL에 추가한다. 추가 유료 자원 생성과 기존 비용 보호 완화는 금지한다. 실제 Git Push·공개 반영 결과와 미검증 항목은 최종 보고서와 BETA_RELEASE에 기록한다.

[PAYG 비용·보호 점검](../../docs/COST_SECURITY.md)은 공식 정책과 서버 계측 검토를 실제 계정 청구·무료 사용량·예산/할당량 확인과 구분한다. 직접 확인하지 못한 계정 항목은 사용자 OCI 콘솔 확인으로 남긴다. 웹 서비스만 멈추는 guard는 VM·볼륨·다른 자원의 과금을 제한하지 않는다.

## 2026-11-29 실제 운영 보호 검증

아래는 당일 05시대 적용·검증 기록이다. 이후 UI 검사·콘솔 확인·백업 자동화의 상태는 위 최신 안내와 아래 백업 절차를 따른다.

- 기존 5,000,000,000B 경고·10,000,000,000B 차단과 기존 latch 경로를 유지했다. 실제 설치 경로는 `/usr/local/sbin/dev-lab-guard.py`이며 unit 템플릿의 실행 경로는 설치 시 기존 경로에 맞췄다.
- 임시 `/run` 실행 설정에서만 존재하지 않는 인터페이스를 지정해 오류 `[1, 2, 3]`을 누적했다. 세 번째에 Nginx·jumpbugi가 중단되고 SSH·PostgreSQL은 active였다. 해당 설정을 제거했고 vnStat DB·월 사용량은 바꾸지 않았다.
- 실제 재부팅의 boot ID 변경과 같은 latch SHA-256, 두 공개 서비스의 start 거부, 차단 중 guarded hook exit 0을 확인했다. 정상 계측 59,908,837B·한도 미만을 확인한 뒤 해당 시험 차단만 명시적으로 해제해 서비스·타이머를 복구했다.
- 기존 IPv4 규칙을 유지하고 IPv6 기본 DROP·영구 규칙 파일을 적용했다. Certbot dry-run은 모든 모의 갱신 성공과 exit 0을 확인했다. 당일 새 DB 백업·임시 DB 복원 검증도 PASS다.
- 트래픽 보호 16개·Node 52개 검사는 PASS다. 실제 10GB 전송, API·Pages 연동, 실물 휴대폰 플레이와 계정 콘솔 검증의 완료 근거로 확대하지 않는다.

## 검토 순서

1. 서버의 실제 인터페이스·시스템 시간대·vnStat 버전/갱신 주기·기존 차단 파일 위치·unit/drop-in·Nginx 설정·ACME 방식·방화벽 영구 저장 상태를 읽기 전용으로 확인한다. 설정 전체나 환경 파일은 공개 로그에 출력하지 않는다.
2. 변경 전 설정을 서버의 root 전용 디렉터리에 날짜별로 백업한다. DB는 별도의 일관된 백업과 복구 검사를 먼저 수행한다. 이 폴더의 템플릿이 기존 설정 백업을 대신하지 않는다.
3. 기존 차단 파일이 있으면 그 차단 상태를 보존한다. 새 경로를 도입한다면 **두 경로 모두 차단하는 과도기 설정**을 먼저 준비한다. 이전 차단 파일이 존재하는데 새 경로가 비어 있다는 이유로 서비스를 시작하면 안 된다.
4. 테스트 결과와 정확한 설정 차이를 보고하고 승인을 받은 뒤 적용한다. SSH·PostgreSQL을 유지하고 5432·8000은 loopback에만 바인딩한다. 필요 API를 열기 전 입력·토큰·CORS·제한·DB 검증을 마친다.

## Nginx와 공개 API

`nginx.conf.example`은 `http` 컨텍스트의 zone/log_format과 80/443 서버 블록을 함께 담는다. 기존 사이트와 충돌하므로 그대로 추가하지 않는다. 인증서 경로는 현재 인증서의 실제 경로로 치환한다. 기존 ACME challenge 설정은 발급 방식과 맞춰 유지한다.

공개 프록시는 `/api/health`, `/api/players`, `/api/run-start`, `/api/runs`, `/api/leaderboard`에만 있다. 메서드·4KiB 본문·IP별/전체 요청률·연결수·시간 제한을 적용하며 UUID가 든 쿼리 문자열과 Authorization/본문은 접근 로그에서 제외한다. CORS 헤더는 FastAPI 한 곳에서 설정한다. 허용 Origin은 현재 확인된 `https://gusdnrdl11.github.io`이며 저장소 경로 `/jumpbugi/`는 Origin에 넣지 않는다. Origin만으로 사용자나 사람의 신원을 증명하지 않는다.

Nginx는 IP별 5r/s·burst 15, 전체 30r/s·burst 60과 IP별 동시 처리 연결 10을 제한한다. 기존 24회 health 검사에서 요청률 거부를 확인했고 이후 10개 연결 유지·11번째 429와 연결 zone 로그로 동시 연결 제한도 별도 확인했다. 같은 교내 NAT의 학생들은 IP 한도를 공유하므로 소규모로 시작한다.

기존과 같은 5r/s, burst 15는 같은 교내 NAT를 사용하는 여러 브라우저가 공유한다. 전체 30r/s, burst 60과 함께 실제 소규모 베타 부하를 관찰하고 조정할 수 있지만 기존 보호보다 느슨한 변경은 승인 없이 적용하지 않는다. CORS 사전 요청과 재전송도 제한량에 포함된다.

## 트래픽 차단 구현

`traffic_guard.py`는 vnStat JSON v2의 **bytes** 단위를 사용한다. 월 송신량 5,000,000,000 bytes에서 경고하고 10,000,000,000 bytes에서 Nginx·FastAPI만 중단한다. SSH·PostgreSQL·인스턴스·방화벽·인터페이스는 중단하지 않는다. `DEV_LAB_INTERFACE`는 실제 공인 연결 인터페이스로 지정해야 한다. 전체 인터페이스 송신량에는 SSH·백업 전송 등도 포함된다. 이 값이 Oracle 청구량과 완전히 일치한다고 보장하지 않으며 60초 검사 사이의 초과 전송도 가능하다.

vnStat daemon이 사용하는 호스트 시간대와 월 집계 경계가 UTC인지 먼저 확인해야 한다. Python 프로세스의 `TZ`만 바꿔서는 vnStat 집계 기준을 바꿀 수 없다. 이 템플릿을 도입한다는 이유로 서버 시간대를 임의로 변경하지 않는다. 실제 집계 주기와 측정 기준이 다르면 코드를 조정하고 먼저 검사한다.

인터페이스 누락·오래된 데이터(기본 600초)·현재 월 누락·해석 실패·동일 월 카운터 감소·월 시계 역행은 0으로 취급하지 않는다. 오류 횟수는 `/var/lib/dev-lab-guard/state.json`에 보관하므로 60초마다 별도 프로세스로 실행돼도 누적된다. 3회 연속 오류면 차단한다. 유효한 측정이 회복되면 오류 횟수를 지우지만 latch는 해제하지 않는다. 손상된 저장 상태와 기존 상한을 느슨하게 하는 설정은 프로세스 실패로 처리한다. 프로세스 자체가 실패/시간초과되면 systemd `OnFailure` unit이 Python과 독립된 `touch`·`systemctl stop`으로 차단을 시도한다. 실제 vnStat 저장 간격이 600초보다 길다면 먼저 설정/갱신 상태를 검토한다.

2026-11-28 읽기 전용 조사에서 확인한 기존 `/var/lib/dev-lab-guard/blocked` 경로와 두 서비스의 `ConditionPathExists`, root 전용 디렉터리 0700을 2026-11-29 적용에서도 유지했다. 상태·차단 파일은 0600이며 원자적 교체 뒤 파일과 상위 디렉터리를 fsync한다. systemd의 root 관리자가 조건을 검사하므로 앱 사용자에게 디렉터리 접근을 허용할 필요가 없다. 자동 월초 해제는 없다. 원인을 조사하고 한도·사용량·측정 정상 상태를 확인한 뒤 운영자의 명시적인 승인으로만 해제한다. 디스크가 꽉 차 차단 파일을 못 쓰더라도 서비스 중단을 시도하고 실패 상태로 남는다. 파일 생성조차 불가능한 경우 재부팅 후 차단 유지가 보장되지 않으므로 원인 해결 전 서비스를 수동으로 시작하지 않는다.

다음 검사는 순수 정책 함수만 실행하며 실제 서비스와 측정값을 변경하지 않는다.

```powershell
python -B -m unittest discover -s server/ops -p 'test_*.py' -v
```

`--fixture <JSON> --dry-run`은 실제 systemctl이나 상태 파일을 건드리지 않는다. fixture를 실제 차단 실행에 사용할 수 없다. `--emergency-stop`은 기존 latch를 보존하며 두 공개 서비스만 실제 중단하는 유지보수 명령이다. 2026-11-29 실제 검증은 사용자 승인과 설정 백업·SSH/DB 생존 확인·복구 계획 아래 수행했다.

`--check-recovery`는 실제 계측과 저장 상태를 읽고 `recovery_ready` 및 현재 latch 존재 여부를 출력한다. 정상 계측·카운터 유지·한도 미만일 때만 exit 0이다. latch나 저장 상태를 쓰거나 서비스를 시작하지 않는다. 현재 서버의 확인된 인터페이스로 읽기 전용 확인하려면 다음과 같이 실행한다.

```bash
sudo /usr/bin/env DEV_LAB_INTERFACE=enp0s6 /usr/bin/python3 /usr/local/sbin/dev-lab-guard.py --check-recovery
```

인터페이스는 다시 확인하고 사용한다. exit 0만으로 차단을 자동 해제하지 않는다. 실제 복구는 해당 차단 원인·파일·사용량·상태를 확인한 운영 단계에서 명시적으로 수행하며 state 파일을 지워 카운터 후퇴를 우회하지 않는다. 부팅 순서를 추가로 얽는 `Requires`·`Before`·`ExecStartPre`는 도입하지 않았고 기존 latch 조건과 timer를 유지한다.

`fixtures/vnstat-2.12-format.json`은 서버 조사에서 확인한 vnStat 2.12·JSON v2·`enp0s6`·갱신 timestamp·월별 bytes 필드 형식을 사용하는 **합성 수치**다. 실제 서버의 트래픽 기록이 아니다. 테스트는 고정 UTC 시각에서 이 형식을 검사하며 실제 현재 시각으로 실행하면 오래된 데이터로 판단하는 것이 정상이다.

### 2026-12-01 월 경계 장애와 수집 주기 운영 계약

운영 조사에서 vnStat **2.12**, `UpdateInterval=20초`, `PollInterval=5초`, `SaveInterval=5분`을 확인했다. UTC 월 경계에 인터페이스의 메모리 계측과 조회용 DB 발행 시점이 달라, 현재 월 행이 아직 없는 상태를 guard가 60초 간격으로 세 번 읽고 두 공개 서비스를 차단했다. 새 월 행은 이 오류 누적 이후 조회 가능해졌다. 600초보다 신선한 기존 timestamp만으로 현재 월 행의 존재까지 보장할 수는 없다. 이 장애는 PostgreSQL 백업이 운영 데이터를 지웠다는 근거가 아니다.

승인된 수정 범위는 `/etc/vnstat.conf`의 **`SaveInterval 5`를 `SaveInterval 1`로 바꾸는 것**이다. UpdateInterval·PollInterval과 누적 계측 DB는 유지한다. 실제 unit의 reload가 SIGHUP임을 확인하고 `systemctl reload vnstat.service`로 반영하며, 재시작 대신 기존 PID와 누적 사용량 보존을 확인한다. SIGHUP은 캐시 저장·설정 다시 읽기를 수행한다. 설정별 초/분 단위와 reload 동작은 설치 버전의 [vnStat 2.12 설정 문서](https://github.com/vergoh/vnstat/blob/v2.12/man/vnstat.conf.5), [vnStat 2.12 daemon 문서](https://github.com/vergoh/vnstat/blob/v2.12/man/vnstatd.8)를 따른다.

**보호 계약은 그대로 유지한다:** 5GB 경고·10GB 차단, 연속 오류 3회, stale 상한 600초, 기존 latch 경로와 운영자의 명시적인 복구 절차다. 월초 행 누락을 송신량 0으로 바꾸거나, 월이 바뀌었다는 이유로 latch를 자동 해제하거나, 오류 허용 횟수·계측 유효 시간을 늘려 대응하지 않는다. 설정 한 줄을 바꾼 사실만으로 웹 복구·브라우저 저장 성공을 판정하지 않는다.

다음 배포·운영 점검에도 아래를 함께 확인한다.

1. 실제 vnStat 버전·UTC 월 경계·월 행/`updated.timestamp`·bytes 단위와 세 수집/저장 간격을 확인한다. guard의 60초 판정 간격·3회 차단까지의 시간과 **조회 가능한 DB 발행 주기**가 맞는지 비교한다.
2. 승인 후 reload 전후 PID와 같은 월 누적 TX의 비감소를 대조한다. `vnstat --showconfig`만 보지 않고 시간 간격을 둔 실제 JSON의 timestamp 진행·현재 월 행 발행을 관찰한다. 계측 DB를 삭제·초기화하거나 카운터를 동기화해 차단을 우회하지 않는다.
3. 현재 latch의 원인·시각·해시를 보존하고 `--check-recovery`의 실제 건강 상태·사용량을 확인한 뒤 해당 사건만 명시적으로 복구한다. 새 latch가 생기면 덮어쓰지 않고 웹 중단 상태를 유지한다. SSH·PostgreSQL·기존 방화벽은 유지한다.
4. 월말→월초 행 발행 지연·연속 오류·후퇴/누락을 모의 자료로 검사하고, **수정 후 첫 수집과 다음 실제 월 경계**에서도 timestamp·월 행·guard 상태를 확인한다. 모의 검사와 실제 관측 결과를 구분하며, 대량 트래픽으로 검증하지 않는다.

**2026-12-01 최종 확인:** 13:43 KST 명시 복구 후 공개 PC 2환경·모바일 모사의 실제 저장 3건과 SQL 각 1행·원본 행 해시 보존을 확인했다. 13:51에는 기존 실제 백업을 다시 실행해 성공·압축/SHA256·서비스 PID/DB/보호 설정 보존을 확인했고, 이후 외부 health와 랭킹도 200이었다. 정책 모의 검사 19개 PASS다. 실물 휴대폰과 다음 실제 월 경계 관측은 이번 결과에 포함하지 않는다. [사건 보고서](../../docs/INCIDENT_2026-12-01_API.md), [베타 관리본](../../docs/BETA_RELEASE.md), [운영 기록](../../docs/CLOUD_DEPLOYMENT.md)에 구체적인 결과를 남겼다.

## 인증서 갱신과 차단의 관계

Nginx 전체를 중단하면 webroot HTTP-01 경로도 중단된다. 차단된 Nginx를 갱신 hook이 임의로 다시 시작해서는 안 된다. 현재 Certbot이 webroot/standalone 중 무엇을 쓰는지, timer와 갱신 hook이 어떤 서비스를 다루는지 반드시 대조한다. standalone 방식은 포트 80과 방화벽을 유지하면 Nginx 중단 중에도 가능하지만, 기존 갱신 방식을 바꾸기 전에 별도 승인과 dry-run이 필요하다. IP 인증서는 수명이 짧으므로 timer가 active라는 사실만으로 갱신 성공을 판정하지 않는다.

`certbot-guarded-reload.sh.example`은 차단 파일이 없고 Nginx가 active일 때 `nginx -t` 성공 후 reload한다. reload 직전에도 latch를 다시 확인하며 start/restart하지 않는다. 2026-11-29 기존 hook을 백업·대조한 뒤 적용했고 차단 중 exit 0과 서비스 미시작을 확인했다. 같은 날 Certbot 갱신 dry-run도 모든 모의 갱신에 성공했다. 이후에도 마지막 성공 로그·다음 timer·실제 제공 인증서 만료일을 함께 확인한다.

## PostgreSQL 백업과 복구 검사

`database_backup.py backup`은 앱 가상환경의 psycopg와 기존 `DATABASE_URL`을 사용한다. 비밀값을 명령 인자나 출력으로 전달하지 않고 libpq 자식 프로세스 환경으로 넘긴다. `/var/lib/jumpbugi-backups`는 0700, 파일은 0600으로 보관한다. DB의 닉네임·실행 결과·브라우저 자격 증명 해시도 백업에 포함되므로 백업을 Git이나 공개 웹으로 복사하면 안 된다.

현재 코드는 PostgreSQL 16의 custom format 내부에 **gzip:6 압축**을 사용한다. export한 동일 MVCC snapshot에서 `public` 테이블 행 수를 계산하고 `pg_dump --snapshot`으로 저장한다. SHA256을 계산하고 `pg_restore --list`에 이어 `pg_restore --file /dev/null`로 전체 데이터를 읽고 해독한다. 새 archive와 manifest를 발행한 뒤 SHA256·관리 표식·시간·행 수 형식을 다시 확인한 경우에만 성공으로 처리하고 보관 정리를 실행한다. 전체 해독은 실제 DB 복원과 별개이므로 아래 독립 복원 검사도 유지한다.

덤프는 테이블 이름으로 제한하지 않으므로 새 분석/registry 테이블과 뷰도 포함하는 구조다. 새 데이터가 들어간 실제 백업의 독립 복원·테이블별 건수/행·뷰 조회는 별도로 검증해야 한다. 현행 `--no-owner --no-privileges` 복원은 기존 소유권·GRANT를 자동 재설정하지 않으므로 승인된 객체 소유자와 `play_analysis` SELECT를 포함한 권한 복구 절차도 함께 보관한다. 원래 DB로 임의 복원해 이 차이를 해결하지 않는다.

`jumpbugi-backup.timer`는 **매일 04:00 Asia/Seoul**, 임의 지연 0, `Persistent=true`다. 서버가 꺼져 놓친 실행은 다음 timer 시작 때 처리할 수 있으며 04시 완료를 보장하는 설정은 아니다. service는 기존 `ubuntu` 계정과 앱 venv·비공개 환경 파일을 사용하며 새 DB 관리자 권한을 부여하지 않는다.

**2026-11-29 20:03:01 KST 운영 설치 확인:** timer enabled·active, 다음 실행은 **11월 30일 04:00 KST**다. 첫 service 실행은 gzip:6 dump 10,773B·dump와 manifest 0600·SHA256·전체 해독 검사·journal 성공을 확인했다. 별도 임시 DB 복원에서 `players=7`, `runs=22`, `player_credentials=5`, `run_starts=19`가 일치했고 OID 대조 후 자체 DB만 삭제했다. 운영 행·핵심 서비스 PID·기존 보호 설정 해시는 유지됐다. 여유 공간은 약 46.56GB, 정리 결과는 삭제 0·유효 보존 1쌍이다. 증거는 Git 제외 `output/daily-backup-installation.json`이다. **첫 04시 정시 실행은 아직 관측하지 않았다.**

**20:05:23 KST 재부팅 후 유지 PASS:** boot ID 변화, SSH·Nginx·API·PostgreSQL·guard/monitor·backup timer 정상, timer enabled·다음 11월 30일 04:00 KST를 확인했다. 백업 SHA256·운영 행 수·기존 보호 파일은 보존됐고 여유는 약 46.54GB다. 성공한 oneshot 백업 service가 다음 실행 전 inactive/dead인 것은 정상이다. 부팅 직후 SSH가 먼저 준비되고 DB/API가 뒤따라 준비되는 구간은 readiness 대기 후 확인했으며 서비스 실패로 기록하지 않는다. 증거는 Git 제외 `output/daily-backup-post-reboot.json`이다.

백업 전과 전체 해독 후 각각 **1,000,000,000 bytes 이상 여유**를 확인한다. 부족하면 기존 백업을 지우지 않고 실패한다. 잠금으로 같은 디렉터리의 동시 실행을 방지하며 dump·해독·manifest 발행 실패에도 기존 백업을 정리하지 않는다. 1GB 확인은 대형 dump·WAL·독립 복원 공간 전체의 예약이나 디스크 고갈 방지를 보장하지 않는다.

보관 정리는 **성공한 새 백업 이후에만**, 생성 시각이 7일보다 오래된 유효 쌍에 적용하며 **최근 유효 백업 2개는 날짜와 관계없이 보존**한다. `/var/lib/jumpbugi-backups` 바로 아래의 정규 이름 dump·JSON 쌍 중 관리 표식·해시·UTC 시각·행 수가 맞는 일반 파일만 대상이다. 심볼릭 링크·고아 파일·손상 파일·다른 도구의 파일은 보존한다. 이전 `/var/backups/jumpbugi/verified-*` 검증 백업과 운영 DB 행은 삭제 대상이 아니다. 알 수 없는 파일을 남기므로 디렉터리 전체 크기가 자동으로 제한되는 것은 아니다.

성공·실패 JSON 로그는 service의 stdout/stderr를 통해 systemd journal에 남긴다. 성공에는 파일명·테이블 수·여유 공간·정리 수, 실패에는 단계와 오류 유형을 기록하며 DSN·암호·행 내용·DB 진단 stderr를 출력하지 않는다. 마지막 결과는 아래 읽기 명령으로 확인한다.

```bash
systemctl status jumpbugi-backup.timer jumpbugi-backup.service --no-pager
journalctl -u jumpbugi-backup.service -n 20 --no-pager -o cat
```

삭제·실패 경계 검사는 실제 Linux에서 **17개 PASS·SKIP 0**이다. 실제 심볼릭 링크를 포함한 임시 파일만 사용했고 운영 DB에는 접속하지 않았다. Windows의 앞선 15 PASS·2 SKIP는 권한 차이로 보존하며 후속 Linux 결과와 구분한다. 단위 검사는 운영 실행과 실제 독립 복원 증거를 대체하지 않는다.

실제 복구 검사는 root가 아래와 같이 **선택한 dump의 절대 경로**로 실행한다. DB 비밀번호는 인자에 넣지 않는다.

```bash
sudo /usr/bin/python3 /usr/local/libexec/jumpbugi/database_backup.py verify /var/lib/jumpbugi-backups/<선택한-백업>.dump
```

검사는 local peer `postgres`로 접속해 매번 생성한 `jumpbugi_restore_check_<UUID>` DB에만 복원하고 snapshot 행 수를 비교한 뒤 해당 임시 DB를 제거한다. 기존 앱 DB에 restore/clean/drop을 하지 않는다. 검사 도중 강제 종료된 경우 남은 임시 DB를 먼저 확인하며 이름 패턴만으로 일괄 삭제하지 않는다. 복원 도구는 신뢰한 이 서버의 dump에만 사용한다. 운영 DB로 실제 복구할 때는 먼저 별도 승인, 쓰기 중지, 현재 DB 추가 백업, 새 DB 검증, 앱 연결 전환과 rollback을 계획한다.

같은 디스크의 백업만으로 인스턴스·디스크 전체 손실을 복구할 수 없으므로 별도 유료 자원을 만들지 않고 운영자 PC 등으로 암호화·접근 제한해 반출하는 절차가 추가로 필요하다. 정기적으로 선택한 파일의 독립 복원을 다시 확인한다. 역할·권한 등 클러스터 전역 구성은 앱 dump에 포함되지 않으므로 운영 복구 문서에 별도로 기록하며 실제 자격 증명은 문서에 넣지 않는다.

근거 문서: [Nginx 요청 제한](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html), [Nginx 본문 제한](https://nginx.org/en/docs/http/ngx_http_core_module.html#client_max_body_size), [Ubuntu 24.04 vnStat](https://manpages.ubuntu.com/manpages/noble/man1/vnstat.1.html), [systemd 조건](https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html#ConditionPathExists=), [PostgreSQL 16 pg_dump](https://www.postgresql.org/docs/16/app-pgdump.html), [PostgreSQL 16 pg_restore](https://www.postgresql.org/docs/16/app-pgrestore.html).

## 조회 전용 분석 계정·CSV 검증

2026-12-02 사용자 승인 후 `analytics_readonly.sql`의 신규 역할만 생성했습니다. 이미 적용했으므로 파일을 무조건 다시 실행하지 않습니다. 기존 PUBLIC TEMP 예외는 별도 승인 범위입니다. `analytics_queries.sql`은 두 허용 테이블의 SELECT와 UTC ISO 형식 CSV 내보내기 예제입니다. `tools/verify_analytics_role.py`는 권한·소유권과 EXPLAIN 거부를 검사하며 비밀번호·행을 출력하지 않습니다. [최신 입력값·완료/미확인·증거](../../docs/DBEAVER_ANALYTICS_2026-12-02.md)를 따릅니다. PostgreSQL·방화벽·서비스 설정은 변경하지 않습니다.

추가 승인 범위는 통합 `play_analysis` 뷰 SELECT 한 개다. 쿼리 파일의 기존 `players.csv`·`runs.csv` 추출은 유지하고 `play_analysis.csv`를 별도 제공한다. `verified_online`·`ranked_legacy`·`unverified_offline` 및 랭킹/경품 제외 플래그를 보존하며, 과거 결과를 새 검증 완료로 소급 표기하지 않는다. `verify_analytics_role.py --require-analysis`는 새 객체가 존재하는 환경에서 뷰 SELECT와 raw 분석/registry·자격 조회 및 DML 거부를 검사한다. 기존 계정 제한·권한은 유지하며 실제 운영 GRANT/검사 결과는 최종 보고서를 따른다.
