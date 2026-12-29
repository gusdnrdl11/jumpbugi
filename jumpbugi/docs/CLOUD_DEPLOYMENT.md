# Oracle Cloud 배포·보안 점검 및 운영 기록

## 2026-12-29 공식 웹까지 배포 완료

API85% 결과 뒤 사용자가 bffca04의 main/Pages 반영을 승인했다. 11:22 KST Actions52432350795 verify/deploy success, 공개114파일/HEAD11·PC/모바일모사 오디오27/계절14 및 실제 공개웹→Oracle PG16 clone SQL2행 PASS다. 이 단계는 운영 앱/서비스를 바꾸지 않았고 7객체/권한·26정책·모든 주요 PID 보존을 확인했다. 새 config/custom backup·독립 복원·QA clone 정리도 PASS다. [새 백업 경로·동일 API source·정확한 격리 범위·비용/외부 사본 미확인](AUDIO_INTRO_RELEASE_2026-12-29.md)을 따른다. 아래85%/65% 보류는 이전 단계다.

## 2026-12-29 패링 호환 운영 한 파일 적용 — 승인 후 완료

사용자의 후속 승인에 따라 최신 config/custom dump·독립 복원과 실제PG16.16 clone의 서버52·JS/HTTP6·브라우저2 검증을 통과하고, **10:40 KST** 기존 운영 경로의 `server/main.py`만 원자 교체한 뒤 `jumpbugi.service`만 재시작했다. Git1f8b1f8의 동일 소스/도구88f756e 대응을 root 전용 백업에 기록했다. 운영7객체 행/역할/ACL·26보호 경로·Nginx/PG/SSH PID 보존, 운영QA 쓰기/새권한·마이그레이션/인프라 변경0이다. 공개HTTPS 두 게임/패링·랭킹 읽기·조회 계정 재검사는 PASS다. clone API/DB는 확인 후 정리했다. [백업 경로·시간·실제 증거·복구·미확인](AUDIO_INTRO_RELEASE_2026-12-29.md)을 따른다. **현재85%, 공식 main/Pages는 결과 보고 후 별도 승인 대상**이다. 아래 API 적용 대기는 이전 단계다.

## 2026-12-29 오디오·인트로 후보: 읽기 전용 점검/적용 대기

운영 서비스의 실제 WorkingDirectory·소스/정책 hash·현재321 runs와342 분석행·조회 역할/금지9개 계획·백업7쌍·Nginx/트래픽/디스크를 읽기 전용으로 확인했다. 공개 API는 패링 미지원이며 새 웹을 먼저 배포하지 않는다. 후보 적용은 기존 `server/main.py` 한 파일과 `jumpbugi.service` 재시작만 필요하고 schema/역할/권한/인프라는 바꾸지 않는다. 최신 백업/새 복원DB 검사는 이번 읽기 전용 단계에서 하지 않았으며 **보고 후 운영 적용 승인 → API 결과 보고 → 공식 main/Pages 별도 승인** 순서다. [정확한 기준점·검사·백업/복구 계획·비용 미확인](AUDIO_INTRO_RELEASE_2026-12-29.md)을 따른다. 아래 과거 배포 승인을 이번 승인으로 간주하지 않는다.

## 2026-12-05 주간 마감·분석 모드 — 설계 전용

일요일 기본 20:00 KST 마감, ACTIVE/MAINTENANCE, SSH 운영 명령, 오프라인 경계, 고정 주간 순위·당첨 확정과 SQL/CSV 분석 절차를 [주간 운영 설계 검토서](WEEKLY_OPERATIONS_DESIGN_2026-12-05.md)에 정리했다. 마감 후 처음 전송된 기록은 재개 후 일반 보존만 허용하고 이전/다음 주 경품에서 제외하는 권장안이다. 서버 시각·DB 영속 상태를 기준으로 하며 VM·PostgreSQL·SSH·기존 조회·백업·보호 기능을 유지한다.

현재 **설계 검토 단계이며 게임/API 구현·운영 DB·권한·서비스·timer·배포는 변경하지 않았다**. 동반 SQL은 제안된 신규 스냅샷 뷰용 초안이므로 현재 운영 DB에서 실행하지 않는다. 구현 이후 필수 검증 T01~T20과 실제 적용은 별도 승인 범위다.

## 2026-12-03 조회 전용 분석 환경

공식 웹 `d0902ce` 배포 후 기존 서버·FastAPI 계정·5432 loopback 바인딩을 유지한 채 승인된 `jumpbugi_analytics_ro`를 추가했다. `players`·`runs` SELECT만 부여하고 기존 PUBLIC TEMP 예외를 명시적으로 승인받았다. 비밀번호는 사용자가 직접 설정했고 LOGIN 상태를 확인했다. 운영 행·방화벽·SSH·백업·과금 설정은 변경하지 않았다. [실제 권한·SSH·CSV 검증과 GUI 미확인](DBEAVER_ANALYTICS_2026-12-02.md)을 따른다.

## 2026-12-02 공식 배포 경계

서비스 배포 대상은 `gusdnrdl11/jumpbugi/main`의 웹이다. 튜터링 저장소·오프라인 데스크톱은 서비스 배포 대상에서 제외한다. 실제 Oracle 실행 경로의 `server/main.py`·`schema.sql`이 현재 소스와 일치하고 공식 Pages의 실제 신규 3판 저장·랭킹·SQL 대조가 통과해 백엔드를 재설치하지 않았다. 웹 정적 배포 번호와 기록/API 호환 버전은 분리한다. API 계약 변경 시 기존 대기 기록과 호환되는 서버를 먼저 적용한 뒤 웹을 배포한다. [현재 원인·검증·배포 정책](DEPLOYMENT_AUDIT_2026-12-02.md)을 따른다. 아래 날짜별 결과는 과거 기록이다.

## 웹 변경과 서버 운영 기록의 구분

2026-12-01 오프라인 v2 **`20261201-offline-2`**는 두 main·공식 Pages 반영과 공개 7파일 일치·랭킹 GET 200까지 확인했다. 이후 오디오 후보 **`20261201-audio-1`**는 Node 106개와 PC·모바일 모사 27묶음을 통과했으며, 사전 검증에서는 정적 후보·모의 API만 사용해 외부 요청·운영 DB 쓰기가 0건이었다. 이 결과는 새 오디오판의 공개 배포나 실물 청취 결과가 아니다. 최종 웹 배포 상태는 [BETA_RELEASE](BETA_RELEASE.md), 버전별 검증은 [OFFLINE_SYNC](OFFLINE_SYNC.md)·[WEB_REVIEW](WEB_REVIEW.md)를 따른다.

오디오 변경으로 서버·DB·점수 검증·방화벽·과금 차단·자동 백업을 바꾸거나 재시험하지 않았다. 아래는 별도로 승인·수행한 운영 작업의 기록이며, 당시 수치와 미관측 표현을 이후 웹 검사 결과로 바꾸지 않는다.

## 2026-12-01 월초 계측 차단 복구·백업 재실행

09:02 KST Nginx·API 중단은 UTC 월 경계에서 vnStat 조회용 DB의 새 월 행 발행이 늦어 guard가 계측 오류 3회를 기록한 결과였다. PostgreSQL·SSH는 정상이었고 11/30·12/01 04시 정시 백업도 성공했다. 사용자가 승인한 뒤 **SaveInterval 5분→1분만 변경·SIGHUP 설정 재적용**, 정상 계측을 확인하고 이번 차단을 보존·해제했다. 13:43 서비스 복구와 기존 27명·132결과 등 네 테이블 해시 보존, 보호 파일 13개·PG/SSH/vnStat PID 유지가 확인됐다.

공개 Chrome·Edge PC와 390px 모바일 모사에서 실제 저장 3건·닉네임·재접속·브라우저 TLS/CORS가 통과했고 SQL 각 1행을 대조했다. 후속 요청에 따라 13:51 기존 백업을 실제 재실행해 23,359B·압축·SHA256·0600, 서비스 PID·DB 해시 보존과 백업 뒤 외부 health/랭킹 200을 확인했다. **5GB/10GB·오류 3회·600초·명시적 차단 복구는 유지**한다. 상세 시간·결과·다음 월/실물 기기의 한계는 [사건 보고서](INCIDENT_2026-12-01_API.md)를 따른다. 아래 11월 29일의 정시 미관측 표현은 당시 기록이다.

**2026-11-29 당시 상태:** 사용자 최종 진행 승인 후 감시 실패 안전 대응·5GB/10GB 정책·IPv6 방어·guarded 갱신 hook을 적용했다. 실제 수집 실패 자동 차단·차단 상태 재부팅·시작 거부·명시적 복구와 새 DB 백업/복원 검증을 통과했다. 공개 API도 기존 VM의 별도 버전 디렉터리에 설치하고 외부 보안·실제 Oracle 저장을 확인했다. 기존 서버 Git checkout·원래 사용자/결과는 보존했다. 최종 Pages 반영과 실물 휴대폰·OCI 콘솔 확인의 판정은 [BETA_RELEASE](BETA_RELEASE.md)를 따른다.

## 2026-11-29 자동 백업·재부팅 최종 적용

사용자가 배포 전 마지막 작업으로 **자동 백업 구성·7일 보관 정리·서버 재부팅·문서/프롬프트 최신화·두 main 반영**을 명시적으로 요청했다. 원문은 [프롬프트 관리](prompts/2026-11-29-daily-backup-final-release.md)에 보존했다. 기존 PASS 8개의 부하·차단 시험을 반복하지 않았다.

| 적용·검증 | 실제 결과 |
| --- | --- |
| 적용 시각 | **20:03 KST**, 기존 `database_backup.py`와 systemd unit 재사용. 새 유료 자원·패키지·DB 스키마 변경 없음 |
| 예약 | `jumpbugi-backup.timer` enabled/active, **매일 04:00 Asia/Seoul**, `AccuracySec=1s`, 임의 지연 0, `Persistent=true`. 다음 예정 **2026-11-30 04:00 KST** |
| 보관 위치·권한 | `/var/lib/jumpbugi-backups` 0700, dump·manifest 0600. 실행 코드 경로는 root 소유 0755 디렉터리/0644 파일로 서비스 사용자가 읽을 수 있게 분리 |
| 압축·일관성 | PostgreSQL 16 custom format **gzip:6**, 동일 MVCC snapshot의 dump와 public 테이블 행 수 manifest |
| 무결성·공간 | SHA256 재대조·목록 검사·전체 압축 해제 검사, 생성 전후 **최소 1,000,000,000B** 여유 확인. 첫 dump **10,773B** |
| 보관 정리 | 새 백업의 검증이 성공한 뒤 **7×24시간보다 오래된 관리 대상 dump/json 쌍만** 삭제. 정상 사본 최소 2개는 보존. 미관리·손상·불완전 파일·심볼릭 링크와 기존 `/var/backups/jumpbugi/verified-*`는 삭제 대상에서 제외 |
| 첫 실제 복원 | 새 dump를 자체 임시 DB에 복원해 `players=7`, `runs=22`, `player_credentials=5`, `run_starts=19` 일치. OID 대조 후 자체 임시 DB 삭제 확인. 운영 전후 행 수·주요 서비스 PID 유지 |
| 안전성 검사 | Windows 15 PASS·실제 symlink 2 SKIP 후, 서버의 독립 임시 파일에서 **Linux 17 PASS·SKIP 0**. 7일 경계·최소 2개·삭제 범위·공간/덤프/해제/manifest 실패·비밀 없는 로그 확인 |
| 성공·실패 로그 | stdout/stderr를 `jumpbugi-backup` journal에 기록. 첫 실제 성공 JSON 확인, 실패 단계·예외 유형의 비밀 억제는 정책 검사로 확인 |
| 재부팅 | **20:04 KST 요청**, boot ID 변경. **20:05:23 KST** SSH·Nginx·API·PostgreSQL·감시·백업 timer 정상 복귀, 다음 04시 예약 유지 |
| 보존 | 재부팅 후 DB 7사용자·22결과/자격 5·시작 19 유지, 새 backup SHA 일치. 과금 guard·환경·기존 방화벽 저장본·앱 서비스 설정 해시 유지, 디스크 여유 약 **46.54GB** |
| 공개 복귀 | **20:09:01 KST**, TLS 검증을 유지한 외부 API health 200·app/DB ok와 공식 Pages 200·기존 release marker 일치를 각각 1회 GET으로 확인 |

첫 설치 시 실행 코드의 상위 디렉터리가 설치기의 비공개 umask로 0700이 되어 Python 파일을 읽지 못해 서비스 exit 2가 발생했다. 실행 코드 디렉터리를 0755로 고친 뒤 서비스 백업·복원을 다시 확인했고 최종 결과는 PASS다. 백업 데이터 디렉터리 0700과 파일 0600은 유지했다. 재부팅 직후 SSH가 먼저 열렸을 때의 PG/API 기동 중 상태는 서비스 실패로 판정하지 않았고 정상 기동을 기다려 확인했다.

새벽 04시의 **첫 정시 실행은 아직 도래하지 않았다**. 설치한 실제 oneshot을 실행해 성공했고 예약·재부팅 유지·누락 실행 보충 설정을 확인한 결과다. 실제 7일 경과를 기다리는 대신 독립 임시 fixture의 경계·삭제 검사로 보관 정리를 검증했다. 최초 운영 백업에서는 오래된 관리 대상이 없어 삭제 0·보관 1이었다.

운영 명령:

```bash
systemctl list-timers jumpbugi-backup.timer
systemctl status jumpbugi-backup.timer jumpbugi-backup.service
journalctl -u jumpbugi-backup.service --since today --no-pager
```

백업 service는 oneshot이므로 다음 실행 전 `inactive/dead`, 마지막 `Result=success`가 정상이다. 운영자가 수동 백업을 승인한 경우 `sudo systemctl start jumpbugi-backup.service`를 사용한다. 원래 복구 검증은 아래 방식으로 **자체 임시 DB만 생성·삭제**한다. 운영 DB 덮어쓰기는 이 명령의 동작이 아니다.

```bash
sudo /usr/bin/python3 /usr/local/libexec/jumpbugi/database_backup.py verify /var/lib/jumpbugi-backups/<선택한-백업>.dump
```

설치·검사 도구는 [configure_daily_backup.py](../tools/configure_daily_backup.py), 정책 검사는 [test_database_backup.py](../server/ops/test_database_backup.py), 세부 보관 규칙은 [ops README](../server/ops/README.md)를 따른다. 비밀 없는 실제 증거는 Git 제외 `output/backup-preflight.json`, `output/daily-backup-installation.json`, `output/daily-backup-post-reboot.json`, `output/final-beta-public-check.json`과 서버 root 전용 설치 검증 기록에 보관한다. DB dump·환경 파일·개인키·원시 운영 데이터는 Git과 공개 Pages에 넣지 않는다.

이 백업은 기존 VM 디스크에 저장한 일반 파일이며 OCI snapshot/backup 자원을 생성한 것이 아니다. 7일 보관과 최소 2개 보호는 운영 DB의 자동 삭제 정책이 아니다. 서버 밖 비공개 사본·디스크 전체 소실 복구·정기 실제 복원은 후속 운영 과제로 남긴다.

## 2026-11-28까지의 후보와 당시 점검 기록

아래의 미적용·승인 대기·미실행 표현은 당시 상태다. 이후 실제 적용·검증은 위 최신 관리본과 구분한다.

기준일: **2026-11-28, 한국 시간**. 대학 학습용 소규모 베타와 분석 데이터 수집을 위한 문서다. 이번 서버 작업은 사용자가 각각 승인한 **관리자 읽기 전용 점검과 설정/DB 백업·독립 복구 검사**까지다. 아래 API·보호 설정은 로컬 작업 트리의 후보이며, 운영 배포·서비스 재시작·공개 API 활성화·기존 운영 DB 데이터 변경은 하지 않았다. 커밋·push도 하지 않았다.

PAYG 과금 정책·조건부 월 비용·서버 보호 기능의 최신 재점검과 콘솔 확인 항목은 [COST_SECURITY](COST_SECURITY.md)에 기록했다. 비용 검증 요청은 앞선 공개 배포 승인 질문의 수락이 아니다. 실제 청구액·계정 무료 사용량·Budget/Quota 상태는 미확인이고 무료 운영을 보장하지 않는다.

## 2026-11-28 서버에서 직접 확인한 사실

| 항목 | 읽기 전용 확인 결과 |
| --- | --- |
| 접속 | Windows ssh-agent로 `ubuntu@140.83.82.104` 접속 성공. 개인키·암호 조회/저장 없음 |
| 서버 | `dev-lab`, ARM64, Ubuntu 24.04 환경. 서버 Git HEAD `e6ccd3b`, 변경 사항 없음 |
| 경로 | `/home/ubuntu/projects/jumpbugi/jumpbugi`, 기존 `.venv`, `jumpbugi.service`의 사용자/그룹 ubuntu |
| 서비스 | Nginx·FastAPI 활성, PostgreSQL 16.15 연결 정상, 두 감시 timer enabled/active |
| DB | `players` 2행, `runs` 3행. 읽기 전용 트랜잭션으로 건수만 확인, 값 변경 없음 |
| 바인딩 | API `127.0.0.1:8000`, PostgreSQL `127.0.0.1:5432`. 외부 리스너는 22/80/443 |
| 비밀 설정 | `/etc/jumpbugi/backend.env`, root:root 0600. 키 이름만 확인, 값 출력 없음 |
| SSH | root 직접 로그인 no, password no, keyboard-interactive no, public key yes |
| 방화벽 | IPv4 현재 규칙과 `/etc/iptables/rules.v4` 일치. 22/80/443 허용 후 나머지 REJECT, Oracle InstanceServices 규칙 보존. `netfilter-persistent` enabled |
| IPv6 | 현재 글로벌 IPv6 주소 없음. 현재/저장 v6 규칙은 일치하지만 INPUT ACCEPT이므로 IPv6 사용 전 별도 점검 필요 |
| 실제 웹 | [기존 Pages](https://gusdnrdl11.github.io/jumpbugi/) 200. 튜터링 저장소의 예상 Pages 주소는 404여서 자동 API 연결 허용 목록에서 제외 |
| 실제 API | TLS 인증서 검증을 생략하지 않은 `GET https://140.83.82.104/api/health` 200, DB ok. `/api/leaderboard`, `/docs` 404 |
| 현재 Nginx | `/etc/nginx/sites-available/jumpbugi`, `/etc/nginx/conf.d/jumpbugi-limits.conf`. HTTPS는 health만 프록시. IP당 5r/s·burst 15, 연결 20, 본문 64KiB |
| 인증서 | 기존 IP SAN `140.83.82.104`, Let's Encrypt YE1, shortlived. 만료 **2026-12-05 12:34:33 KST** |
| 갱신 | 기존 webroot `/var/www/letsencrypt`, snap Certbot timer enabled/active, UTC 05:12·21:17 예정. deploy hook은 `nginx -t && systemctl reload nginx` |
| 감시 | vnStat 2.12/JSON v2, 인터페이스 `enp0s6`, 호스트 UTC·NTP 동기화. 두 timer는 OnUnitActiveSec=60s |
| 한도 | 원본 guard의 경고 5,000,000,000 bytes, 차단 10,000,000,000 bytes. 점검 시 월 송신 약 26.5MB로 한도 미만 |
| 재시작 제한 | `/var/lib/dev-lab-guard/blocked`를 Nginx·FastAPI의 `ConditionPathExists=!…`가 공유. 점검 시 차단 파일 없음. 디렉터리 root:root 0700 |

1 OCPU/6GB/50GB, Osaka region, 비용 경보와 OCI 할당량은 **사용자 제공 현황**이다. 이번 SSH 점검만으로 OCI 콘솔의 NSG·보안 목록·예산·할당량 설정을 검증했다고 간주하지 않는다. 재부팅으로 영구 규칙을 다시 불러오는 검사도 하지 않았다.

전체 안전 요약은 Git 제외 `output/cloud-audit.json`에 있다. 재점검 도구 [audit_cloud.py](../tools/audit_cloud.py)는 비밀값을 출력하지 않는다. 승인된 읽기 전용 관리자 점검 명령은 다음과 같다.

```powershell
Get-Content -Raw tools/audit_cloud.py | & "$env:WINDIR\System32\OpenSSH\ssh.exe" `
  -o BatchMode=yes -o StrictHostKeyChecking=yes ubuntu@140.83.82.104 'sudo -n python3 -'
```

개인키 경로를 추측해 복사하거나 내용을 열지 않는다. 암호 입력은 사용자의 일반 PowerShell에서 `ssh-add`로 직접 처리하고 에이전트 인증을 사용한다. 환경 파일·`printenv`·프로세스 전체 환경·DB DSN은 보고서에 출력하지 않는다.

## 2026-11-28 발견한 문제와 변경 후보

| 우선순위 | 발견 사항 | 준비한 보완 / 남은 확인 |
| --- | --- | --- |
| 공개 전 필수 | 기존 API는 UUID만으로 이름 변경·기록 조회가 가능 | 공개 모드의 브라우저 Bearer 소유권 검사, DB에는 SHA-256 해시만 저장 |
| 공개 전 필수 | 입력 형식만으로 실제 플레이를 입증할 수 없음 | 서버 판 시작·시각·점수·속도 검사. 서버 게임 재연산은 미구현 |
| 공개 전 필수 | guard의 vnStat 조회/JSON/현재 월 오류가 예외 종료되어 웹이 계속 실행될 수 있음. 오래된 계측도 감지하지 않음 | 연속 오류 영속화·오래된 데이터/카운터 후퇴 감지·3회 오류 차단 및 프로세스 실패 처리 후보. 실제 설치/중단 검사는 승인 대기 |
| 운영 | 정기 백업·외부 사본 체계 미적용 | 이번에 운영 PG16의 snapshot custom dump·SHA256·독립 복구 검사는 성공. 일일 timer·보관량·외부 사본은 승인 후 구성 |
| 소유자 이행 | 기존 서버 UUID에 소유권 비밀이 없음 | 기존 행은 모두 보존하고 공개 모드에서 임의 최초 등록을 거부. 신뢰할 수 있는 운영자 확인 후 기존 UUID와 브라우저 토큰 해시를 비공개로 연결해야 함 |
| 운영 | Nginx 차단 시 webroot HTTP-01도 중단됨 | 현재 갱신 설정 유지. 차단 중 자동 갱신을 보장하지 않으며 만료를 감시. 승인 없이 Nginx를 시작하거나 갱신 방식을 변경하지 않음 |
| 운영 | 갱신 timer의 실제 자동 실행 성공 이력이 아직 없음 | 점검 당시 renew service journal에 실행 기록 없음. 이후 성공 로그와 제공 인증서 만료일 확인, 별도 승인 후 dry-run |
| 운영 | v6 방화벽 기본 허용 | 현재 글로벌 v6 없음. 활성화 전 검토, 이번 변경안에서 기존 방화벽은 수정하지 않음 |
| 운영 | 로그·백업이 50GB 디스크에 누적될 수 있음 | 기존 logrotate/journald/monitor CSV 보존 정책과 디스크 경보 점검. 백업 자동 삭제 정책·운영자 PC 사본 승인 필요 |

## 구현 후보의 데이터 흐름과 기술 역할

```mermaid
flowchart LR
    Browser["기존 GitHub Pages 게임\nlocalStorage UUID·결과·브라우저 비밀"] -->|"HTTPS·Origin·Bearer"| Nginx["기존 IP HTTPS\nAPI 경로·요청량 제한"]
    Nginx -->|"127.0.0.1:8000"| API["FastAPI 공개 모드\n검증·소유권·중복 처리"]
    API -->|"loopback:5432"| DB["PostgreSQL\n원본 결과·현재 이름·소유권 해시"]
    Guard["vnStat + systemd timer\n5GB 경고 / 10GB 차단"] -->|"차단 파일 + stop"| Nginx
    Guard -->|"stop"| API
    DB --> Backup["접근 제한 dump\n독립 DB 복구 검사"]
```

Pages는 게임 파일을 제공하고 Oracle은 작은 JSON API만 제공한다. Nginx가 TLS와 외부 요청 제한을 맡고 FastAPI가 요청 계약·브라우저 소유권·트랜잭션을 처리한다. PostgreSQL은 분석할 원본 결과와 제약을 유지한다. systemd는 상시 실행/타이머/재시작 제한을, vnStat은 호스트 송신량 계측을 담당한다. SSH는 관리자 접속용이며 브라우저 게임에는 노출하지 않는다. Pandas·SQL·Power BI 분석 파이프라인은 아직 구현하지 않았다.

### Origin·API·브라우저 식별

- 활성화 후보 Origin은 정확히 `https://gusdnrdl11.github.io`다. `/jumpbugi/`는 URL 경로이므로 CORS Origin에 넣지 않는다. 와일드카드·임의 query API 주소는 허용하지 않는다. 같은 Origin의 다른 저장소 페이지까지 CORS에서 구별할 수는 없다.
- 웹 후보는 기존 Pages의 `/jumpbugi/`에서 고정된 `https://140.83.82.104`로 연결한다. loopback `?server=1`과 독립 정적 모드는 유지한다. API가 실패해도 화면·게임 루프·브라우저 기록은 계속 동작한다.
- 브라우저는 32바이트 난수 토큰을 출처/API/UUID별로 보관하고 `Authorization: Bearer …`로 보낸다. 토큰은 JS 번들에 내장하지 않는다. 응답·로그·보고서에 토큰/해시를 넣지 않는다. 계정 로그인이나 실명/한 사람 인증은 아니다.
- 닉네임 변경은 같은 UUID의 현재 `players.nickname`만 바꾸고 과거 `runs.nickname`·점수·run_id는 그대로 둔다. 예전 로컬 대기열을 클라우드에 일괄 업로드하지 않는다. 신규 클라우드 대기열도 원래 payload를 유지한다.
- 토큰 유실·저장소 삭제·브라우저 변경은 소유권 복구를 자동 보장하지 않는다. 기존 무자격 UUID는 자동 교체·초기화·선점하지 않고 로컬 기록을 유지한다. 원래 소유자 확인 없는 토큰 연결은 금지한다.

| 공개 경로 | 메서드 | 보호 |
| --- | --- | --- |
| `/api/health` | GET | DB 연결 검사, 공개 모드는 `mode: public` 포함 |
| `/api/players` | POST | 새 UUID 등록 또는 토큰 소유자의 현재 닉네임 변경 |
| `/api/run-start` | POST | 토큰 소유자의 run_id에 DB 시작 시각 기록, 재시도 시 원래 시각 보존 |
| `/api/runs` | POST / GET | 본인 결과 저장 / 본인 최근 기록. 같은 결과 재전송 200, 다른 내용 409 |
| `/api/leaderboard` | GET | 사용자별 최고 결과, 현재 닉네임. UUID는 비밀로 간주하지 않음 |

OPTIONS는 CORS 사전 요청으로 전달한다. 그 밖의 경로·메서드는 Nginx 후보에서 거부한다. FastAPI 공개 모드도 정적 파일·docs·OpenAPI를 제공하지 않는다. CORS는 인증이 아니므로 헤더가 없는 비브라우저 호출도 토큰/입력/요청 제한으로 검사한다.

### 입력·위변조·부하 제한

공개 모드는 4KiB 본문과 쿼리 1KiB를 제한하고, 타입·유한값·문자열·현재 버전/장애물을 검사한다. 생존 6시간 이내, 현재 엔진의 속도 곡선, `floor(생존시간)+10×통과단위` 점수 형태와 보수적인 보너스 상한을 검사한다. DB 시작 이후 실제 경과 시간+5초를 넘는 생존시간을 거부하고 신규 제출은 7일 이내의 시작·클라이언트 시각을 요구한다. 이미 저장한 동일 결과의 재시도는 기간 경과 뒤에도 중복 저장하지 않는다.

이는 **집계값의 타당성 검사**다. 공격자가 기다린 뒤 그럴듯한 값을 만들거나 자동 플레이하는 행위를 막지 못한다. 플레이 입력·랜덤 시드·충돌을 서버에서 재연산하지 않으므로 수집 데이터를 완전히 검증된 성적으로 표현하지 않는다. 토큰을 훔치는 동일 출처 XSS도 남은 위험이다.

API 제한 후보는 IP당 전체 180회/분·등록 12회/분·기타 POST 60회/분, 전체 1,200회/분이다. Nginx는 기존 IP당 5r/s·burst 15를 유지하고 전체 제한과 연결 제한을 더한다. 같은 교내 NAT의 학생들이 IP 제한을 공유하므로 작은 동시 접속으로 관찰한다. Python 제한은 프로세스별이므로 **Uvicorn worker 1개**로 실행한다. 외부 proxy header를 신뢰하지 않고 Nginx가 X-Forwarded-For를 덮어쓰며 Uvicorn은 loopback 프록시만 신뢰하도록 검토한다.

## 검증 기록과 한계

| 검사 | 이번 결과 |
| --- | --- |
| 실제 로컬 PostgreSQL API | **27개 통과**, 6.664초. 기존 데이터 보존·소유권·CORS·본문/요청 제한·점수/시간/재시도 포함 |
| 차단 정책 | **10개 통과**. 합성 vnStat 2.12 형식, 경계값·오류 누적·복구·stale·카운터 후퇴·중단 대상·차단 파일 순서의 모의 검사 |
| Node 웹 회귀 | **52개 통과**, 140.5383ms. 기존 45개와 클라우드 7개. 엔진·로컬 저장·별도 큐·토큰·시작/재시도·상한 포함 |
| 실제 브라우저 후보 | **Chrome·Edge 모두 통과**. Pages Origin에서 후보 소스를 가로채 제공하고 API는 로컬 공개 모드+별도 PostgreSQL 스키마에만 전달 |
| 브라우저 결과의 직접 SQL 대조 | **각 1행 일치**. 서로 다른 UUID/run_id, 모든 제출 값, 현재 이름과 과거 이름 보존 확인. 자체 테스트 스키마 정리 완료 |
| 실제 Oracle PostgreSQL 백업/복구 | **성공**. 운영 DB 읽기 백업, 별도 UUID 임시 DB만 복원·삭제. 기존 운영 데이터 변경 없음 |
| 실제 공용 Pages → Oracle 결과 저장 | **미실행**. 아직 health만 공개, 후보 배포/공개 활성화 승인 필요 |
| 차단·재시작 제한·reboot·갱신 dry-run | **미실행**. 서비스 중단·설정/파일 쓰기가 필요한 검사는 별도 승인 후 수행 |

테스트는 로컬 기존 DB의 별도 UUID 스키마를 사용하고 자체 생성물만 정리한다. 초기 새 테스트의 정리 가드 길이 오류는 수정 후 전체 재검사했고, 그때 남은 자체 임시 스키마 하나만 정확한 이름으로 정리했다. 운영 DB는 초기화하지 않았다. Windows 테스트 DB 버전과 운영 PG16의 차이 때문에 운영 PG16 복구·후보 검사도 별도로 필요하다.

브라우저 증거는 Git 제외 `web/.qa/cloud-backend/1795871160466-26292/report.json`, 직접 SQL 증거는 `output/cloud-stage-database.json`이다. 정상 시작 클릭·자연 충돌·저장, 토큰 없는 조회 401, 동일 결과 200, 이름 변경·재접속·토큰 유지, 실제 CORS preflight를 포함한다. 토큰을 보고서로 반환하지 않았다. 이 검사는 요청을 로컬로 가로채는 **배포 전 검사**이며 실제 Pages 배포와 Oracle 운영 API 저장은 아니다. 별도의 실제 HTTPS health 확인은 TLS 검증을 생략하지 않았다.

처음 staging 프로세스는 도구의 Ctrl+C에서 강제 종료되어 자동 정리가 실행되지 않았다. 브라우저 보고서와 해당 스키마의 실제 행을 직접 대조한 후 생성된 정확한 스키마명·OID를 확인해 그 스키마만 정리했다. `stage_cloud_backend.py`에는 정상 종료용 stop 파일을 추가했고 별도 시작/종료 검사에서 exit 0·자체 스키마 자동 정리를 확인했다.

검사 명령:

```powershell
.\.venv\Scripts\python.exe -B server/local.py test
node --test web/tests/*.test.js
python -B -m unittest discover -s server/ops -p test_*.py -v

# 별도 터미널: 로컬 PostgreSQL의 임시 스키마만 사용하는 공개 API 후보
.\.venv\Scripts\python.exe -B tools/stage_cloud_backend.py
# 다른 터미널: 모든 외부 요청을 가로채 로컬 테스트 API로만 전달
node tools/verify_cloud_backend.mjs http://127.0.0.1:8001
# 첫 터미널에 출력된 PID의 stop 파일을 생성해 정상 종료·정리
Set-Content -Encoding ASCII output/cloud-stage-<출력된PID>.stop stop
```

## 2026-11-28 승인받아 수행한 백업·복구 검사

실행 시각 **22:01 KST**. 도구 [verify_cloud_backup.py](../tools/verify_cloud_backup.py)가 [database_backup.py](../server/ops/database_backup.py)를 메모리에서 로드해 실행했다. 운영 서비스나 공개 설정은 바꾸지 않았다. root 디렉터리 0700, config/dump/manifest/결과 파일 0600이며 실제 비밀 설정을 포함한 config archive는 서버 밖으로 반출하지 않았다.

백업 디렉터리:

```text
/var/backups/jumpbugi/verified-20261128T130122Z-95e6fb5f378942fbae4376dc0fcee6e5/
  config.tar.gz
  database/jumpbugi-20261128T130122Z-566669c6e69d4053b107301c13909ec0.dump
  database/jumpbugi-20261128T130122Z-566669c6e69d4053b107301c13909ec0.json
  verification.json
```

| 확인 | 결과 |
| --- | --- |
| 설정 archive | 17,521 bytes. tar 목록 검사 성공, SHA256 `35ec97323ad3dcf7aed193730df21c800dbb995219ce5067b7f06747e0606ab0` |
| PostgreSQL dump | 5,309 bytes. SHA256 `7f270725501f917d063d974bfd83fc6a5894e36a854b73773ff18bc0cfce1fdf`, 복원 전 무결성 재검사 성공 |
| 복구 대상 | 이번에 생성한 `jumpbugi_restore_check_fce207317eb142f4913ca3da407213ba`만 사용 |
| 복구 검증 | 동일 snapshot 기준 players 2·runs 3행 복구. 삭제 직전 생성 당시 pg_database OID 일치 검사, DROP 후 존재 0건 확인 |
| 운영 데이터 | 전후 players 2·runs 3행으로 동일. 운영 DB는 읽기 전용 연결/pg_dump만 사용 |
| 서비스 | Nginx·FastAPI·PostgreSQL·SSH의 활성 상태와 PID 전후 동일 |
| 디스크 여유 | 전 46,606,917,632 bytes → 후 46,590,099,456 bytes. dump 용량 외 임시 DB 생성·삭제와 WAL 등 기존 볼륨 사용도 포함 |
| 유료 자원 | 생성 없음. 기존 볼륨에만 보관하며 별도 스토리지·클라우드 백업 서비스 구매 없음 |

비밀값 없는 로컬 결과는 Git 제외 `output/cloud-backup-verification.json`, 서버 증거는 위 `verification.json`이다. 이번 백업은 한 번의 실제 검사이며 정기 백업·다른 디스크 사본·실제 재해 복구 완료를 뜻하지 않는다.

실행한 PowerShell 명령의 형태는 다음과 같다. 인코딩하는 것은 저장소의 도구 소스이며 비밀값이 아니다. 실제 DSN은 서버 root 환경 파일에서만 읽는다.

```powershell
$backupTool64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((Get-Content -Raw server/ops/database_backup.py)))
$backupRunner = "BACKUP_SOURCE_B64 = '" + $backupTool64 + "'" + [Environment]::NewLine + (Get-Content -Raw tools/verify_cloud_backup.py)
$backupRunner | & "$env:WINDIR\System32\OpenSSH\ssh.exe" -o BatchMode=yes -o StrictHostKeyChecking=yes `
  ubuntu@140.83.82.104 'sudo -n /home/ubuntu/projects/jumpbugi/jumpbugi/.venv/bin/python -B -'
```

## 다음 승인 후 실행할 배포 순서 — 운영 코드는 아직 미적용

1. 이 문서의 위험·검사 결과와 [운영 템플릿](../server/ops/README.md)의 정확한 변경안을 보고 **관리자 변경 승인**을 받는다. 기존 운영 설정을 root 전용 0700 디렉터리에 백업한다. 대상은 Nginx 설정, 관련 systemd unit/drop-in, guard/monitor, 방화벽 저장 규칙, 기존 비공개 env와 Let's Encrypt 설정이다. 비밀이 포함된 백업은 root만 읽을 수 있게 하고 Git·공개 웹·보고서로 복사하지 않는다.
2. 앱 DB를 custom-format으로 백업하고 SHA256/동일 snapshot 행 수를 기록한다. 이번 22:01 KST 검사는 위와 같이 성공했으며 실제 배포 전에 새 데이터가 생겼다면 백업을 갱신한다. 새 `jumpbugi_restore_check_<UUID>` DB에서만 실제 복구를 검사한다. 원래 DB에는 `restore --clean`, `DROP`, 초기화를 하지 않는다. 일일 timer는 별도 승인 후 설치한다.
3. 기존 UUID 두 개와 결과 세 개를 포함한 보존 기준을 비공개로 확인한다. 공개 토큰이 없는 기존 사용자에 대해 소유자 확인·해시 연결 방안을 합의한다. API로 UUID 최초 소유권을 선점하게 만들지 않는다.
4. 기존 차단 파일·경로·5GB/10GB·SSH·DB 생존을 유지하면서 오류 대응 후보를 대조한다. stale/오류 누적은 합성 입력으로 먼저 검사한다. 실제 차단/시작 거부 검사는 별도 유지보수 창 승인으로만 실행한다. 차단 파일은 자동 해제하지 않는다.
5. 서버의 기존 코드/설정을 보존한 뒤 검증된 후보 소스와 추가 스키마 `player_credentials`, `run_starts`를 적용한다. 기존 `players`/`runs`는 수정·삭제하지 않는다. 기존 `DATABASE_URL`을 보존한 env에 `JUMPBUGI_PUBLIC=1`, `JUMPBUGI_ALLOWED_ORIGINS=https://gusdnrdl11.github.io`만 추가한다.
6. 공개 경로를 열기 전에 loopback에서 public health 표시, 토큰 없는 등록 401, 타 Origin 거부, docs 404, DB 보존을 확인한다. 제한 설정/서비스 bind/worker/proxy 신뢰 설정을 검토한다. 이 단계의 API 재시작도 관리자 승인 범위에 포함되어야 한다.
7. 기존 ACME webroot·인증서 경로를 유지한 Nginx 변경안의 `nginx -t` 성공 후 reload한다. 필요한 다섯 API 경로만 허용하고 HTTP/80은 ACME 외 기존 404를 유지한다. 방화벽·OCI 규칙은 바꾸지 않는다.
8. 기존 Pages 주소에 후보 웹 소스만 배포한다. 상위 `.github/workflows/deploy.yml`과 `./jumpbugi/web` 경로를 유지한다. 서버 준비 전에 웹 자동 연동만 먼저 공개하지 않는다.
9. 실제 Chrome·Edge와 실물 휴대폰에서 같은 Pages 주소로 플레이하고 운영 DB의 해당 신규 run_id 행을 직접 대조한다. 닉네임·UUID·과거 결과·중복·오류 복귀를 확인한다. QA 행도 허가 없이 운영 DB에서 삭제하지 않는다.
10. 승인받은 Certbot dry-run, 필요 시 `--run-deploy-hooks`의 영향, 마지막 성공 로그·다음 timer·실제 제공 만료일을 점검한다. 차단 중 Nginx를 자동 재시작하지 않는다. 최종 실제 결과와 남은 미검증 항목을 이 문서와 CHANGELOG에 갱신한다.

구체적인 사전 백업 명령 예시는 승인 후 서버에서 실행한다. 백업에 비밀 설정이 포함되므로 root 전용 경로 밖으로 출력하지 않는다.

```bash
sudo install -d -m 0700 /var/backups/jumpbugi/pre-cloud-20261128
sudo tar -czf /var/backups/jumpbugi/pre-cloud-20261128/config.tar.gz \
  /etc/nginx /etc/systemd/system/jumpbugi.service \
  /etc/systemd/system/jumpbugi.service.d /etc/systemd/system/nginx.service.d \
  /etc/systemd/system/dev-lab-guard.service /etc/systemd/system/dev-lab-guard.timer \
  /etc/systemd/system/dev-lab-monitor.service /etc/systemd/system/dev-lab-monitor.timer \
  /usr/local/sbin/dev-lab-guard.py /etc/iptables /etc/jumpbugi /etc/letsencrypt
sudo chmod 0600 /var/backups/jumpbugi/pre-cloud-20261128/config.tar.gz
```

배포 후 문제가 있으면 신규 제출 공개부터 닫고 백업한 Nginx/코드/env로 승인된 rollback을 한다. 새 소유권 테이블은 남겨도 기존 로컬 코드가 읽지 않으므로 사용자·결과를 삭제하는 rollback은 하지 않는다. 방화벽·차단 파일을 지워 서비스를 강제로 복구하지 않는다.

## 유지보수·학습 점검

- 베타 운영 전: 수집 목적, 최소 필드, 보존 기간, 삭제 요청 처리, 합성/테스트/의심 결과 표시 방침을 정한다. 실명·학번·민감정보를 닉네임으로 요구하지 않는다.
- 매일: health·서비스·timer Result, vnStat 최신 시각/월 TX, 디스크/로그, 백업 마지막 성공, 인증서 만료일을 확인한다. 5GB 경고는 현재 로그 경고이며 외부 알림 전송이 구현됐다는 뜻은 아니다.
- 정기: 선택한 백업을 별도 UUID DB에 복구하고 SHA256/행 수를 대조한다. 같은 디스크만의 백업은 인스턴스 손실에 취약하므로 무료인 운영자 PC 보관 등 비공개 외부 사본을 준비한다.
- 변경 시: Python/Node 검사 → 임시 스키마 브라우저 검사 → 설정 백업 → 관리자 승인 → 서버 적용 → 실제 브라우저/DB 대조 → 문서 갱신 순서를 따른다. score/speed/버전 규칙 변경은 서버 검증 규칙도 함께 수정한다.
- 잔여 위험: 봇·그럴듯한 점수 조작, 토큰 유실/XSS, NAT 공유 제한, 월 송신량 계측과 청구량 차이, 60초 검사 사이의 초과 송신, SSH/DB 등 중단하지 않는 서비스의 송신, 로그/백업/미제출 run-start 누적, 단일 서버 장애를 고려한다. 비용 경보/guard가 비용 0원을 보증하지는 않는다.

공식 근거: [FastAPI CORS](https://fastapi.tiangolo.com/tutorial/cors/), [Nginx 요청 제한](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html), [PostgreSQL 16 백업](https://www.postgresql.org/docs/16/backup-dump.html), [IP 인증서와 짧은 유효 기간](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability), [Certbot IP 인증서 안내](https://letsencrypt.org/2026/03/11/shorter-certs-certbot). 각 기술의 독립 실습과 완료 기준은 [LEARNING_ROADMAP](LEARNING_ROADMAP.md), 로컬 명령과 과거 검증은 [BACKEND](BACKEND.md)를 따른다.
