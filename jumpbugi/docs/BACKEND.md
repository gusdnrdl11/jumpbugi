# FastAPI·PostgreSQL 개발·운영 기록

## 2026-12-29 공식 웹 배포 후 PG16 격리 검증 완료

API 결과 보고 후 main/Pages를 승인받아 bffca04·Actions52432350795로 웹0.5.0을 배포했다. 새 최신 백업/독립 복원·실제PG16.16 서버52/JS6와 실제 공개 PC/모바일→격리API2개 결과의 전필드/온라인 자격 SQL 대조가 PASS다. clone API/DB는 확인 후 정리했고 운영7객체/권한/26정책·서비스 PID는 그대로다. 오디오는 로컬 제공 파일만 사용하며 운영QA 쓰기0이다. [최종 source/backup/공개 검증·미확인](AUDIO_INTRO_RELEASE_2026-12-29.md)을 따르며 아래85%의 웹 승인 대기는 이전 단계다.

## 2026-12-29 운영 패링 호환 API 적용 완료

최신 백업·격리 복원·운영 한 파일 적용/앱 재시작을 후속 승인받아 **10:40 KST** 기존 `server/main.py`만 검증 후보로 갱신했다. 실제PG16.16/서버52·JS/SSH/HTTP6·PC/모바일 clone2·안전8 검사를 통과했고 source는 Git1f8b1f8/도구88f756e에 대응한다. 7개 객체의 모든 기존 행 지문·역할/ACL·26보호 경로 동일, jumpbugi만 재시작·운영QA 쓰기0이다. 공개 health 두 게임 버전/패링과 랭킹 GET·조회 역할이 정상이다. 새 migration/GRANT 없이 기존 기동 초기화를 유지했다. 새 복원 DB/API는 종료/제거했다. [정확한 백업·소스·검사·복구 기록](AUDIO_INTRO_RELEASE_2026-12-29.md)을 따르며 **공식 main/웹 배포는 별도 승인 대기**다. 아래 로컬/읽기 전용 설명은 앞 단계다.

## 2026-12-29 오디오·인트로 후보의 로컬/운영 분리

웹0.5.0은 게임 계약/API0.2.0을 유지하며 서버/DDL 변경을 새로 추가하지 않았다. 기존 패링 후보의 구/신 버전 검증을 새 임시 PostgreSQL에서 서버52·JS/HTTP6개로 재검증하고, 실제 로컬 서버 모드 PC 자연 충돌/모바일 패링 결과2행을 직접 SQL과 대조했다. 임시 공개/로컬 API와 클러스터를 종료했다. 운영은 지정 키로 읽기 전용 조회만 했고 여전히 패링 미지원이다. 기존 개발DB/설정은 보존한다. 일반 실행은 서버 의존성이 설치된 Python의 `python -B server/local.py run --port 8000`, 새 PC 준비는 아래 기존 setup 절차를 따른다. 이번 재현 명령·범위·운영 한 파일 적용/백업/복원 별도 승인 계획은 [보고서](AUDIO_INTRO_RELEASE_2026-12-29.md)를 따른다.

## 2026-12-29 패링 API 호환 후보·개발 브랜치 검증

최신 사용자 지시는 공식 main Push·웹 자동 배포·운영 API 변경 보류와 `dev/parry-refinement-api-compat-20261229` 보존, 구/신 게임 버전의 로컬 검증이다. 공개 API는 아직 패링 capability/지원 게임 목록을 제공하지 않는다. 기존 로컬 서버 후보의 버전별 10/20점 상한·health·기존 검증/저장 경계와 추가 DDL 불필요를 [API 호환 보고서](PARRY_API_COMPATIBILITY_2026-12-29.md)에 분석했다. 새 격리 PostgreSQL18.7에서 서버52/52(실제DB41·경계/단위11, 생략0), 실제JS/HTTP6/6·웹207/207·릴리스8/8이 통과했고 임시 API/DB를 종료했다. 기존 개발 클러스터/설정·운영 DB는 접속하거나 변경하지 않았다. 실제 결과·재현 도구·승인 후 적용 계획은 해당 보고서를 따른다. 아래 과거 운영 반영 승인과 이번 보류를 구분한다.

## 2026-12-04 미검증 수집 구현·운영 백엔드 반영

별도 분석 테이블 방식의 구현·검증·운영 반영을 후속 승인받았다. 웹/API `0.2.0`·게임 계약 `0.1.0`·태그 `20261203-offline-analysis-1` 소스를 구현하고 웹 128·실제 PostgreSQL/API 42·CSV 14·릴리스 6·운영 적용 도구 안전 검사 15개와 동시성 반복 60회를 통과했다. 고정 소스의 로컬 브라우저 3환경에서 검증 24행·미검증 21행, A/B·원본·재접속·중복·구형 보류 보존, 독립 dump 복원과 실제 세 CSV/Pandas를 확인했다.

04:14 KST 새 운영 백업·독립 복원과 복원 clone의 추가 DDL 시험 후 **04:20 KST** 운영 신규 테이블/뷰·뷰 SELECT·백엔드 `0.2.0`을 반영했다. 기존 행·역할/ACL·보호 설정 26경로·Nginx/PG/SSH PID를 보존했고 `jumpbugi`만 재시작했다. 적용 직후 기존 정상 서비스 1판 증가를 포함해 36 UUID·178판이며 새 registry/분석 테이블은 각 0행, 뷰는 178 legacy행이었다. 운영 조회 역할의 뷰 SELECT·금지 9개 42501 검사도 PASS다.

기능 커밋 `282b08d`를 두 main에 Push했고 공식 [Actions 47186090947](https://github.com/gusdnrdl11/jumpbugi/actions/runs/47186090947)가 성공했다. 04:34~04:37 KST 공개 3환경에서 QA 6 UUID·검증 24판/분석 21판을 원본·시각·중복·A/B·재접속·랭킹 제외까지 SQL 대조했다. 운영 조회 역할의 실제 세 CSV/Pandas, 새 분석 21행/registry 48행을 포함한 managed backup/독립 복원도 PASS다. 기존 행·26보호 경로와 상위 5개는 유지됐으며 기술 GO다. [최종 보고서](OFFLINE_ANALYTICS_RELEASE_2026-12-04.md)의 기기/GUI 미확인과 최신 Git/manifest를 따르고 아래 12/03 설계 전용/미지원 표현은 당시 상태로 보존한다.

## 2026-12-03 오프라인 실제 DB 검증·분석 수집 설계

기존 API 28개와 웹 114개를 통과했고 공개 모드 FastAPI/실제 로컬 PostgreSQL에서 PC·모바일 모사 3환경의 유효 24행을 원본과 대조했다. 시작 미확인 15판은 현재 정책대로 로컬 보존됐으므로 완전 오프라인 서버 수집은 미지원이다. [검증 결과](OFFLINE_SYNC_FINAL_2026-12-03.md)와 [별도 분석 저장 비교·승인 경계](OFFLINE_ANALYTICS_DESIGN_2026-12-03.md)를 따른다. 새 수집·스키마·권한·운영 변경·Git/배포를 실행한 기록이 아니다.

## 2026-12-02 사용자 식별 개선 공개 반영

웹은 닉네임 변경 시 새 UUID를 등록하고 기존 UUID·이름·기록·자격을 유지한다. 브라우저 ID는 로컬에만 두고 서버로 전송하지 않는다. `BrowserServerSync`가 UUID별 기존 `LocalServerSync`를 재사용한다. 서버 구현·스키마·랭킹 SQL·검증 기준 변경은 없다. 로컬 PostgreSQL 격리 테스트 **28개 PASS**와 웹 **114개 PASS** 등은 [식별 개선 보고서](IDENTITY_CHANGE_2026-12-02.md)를 따른다. 공개 릴리스는 `20261202-identity-1`, 커밋은 `d0902ce`다. [공식 Actions](https://github.com/gusdnrdl11/jumpbugi/actions/runs/46903478524) 성공과 23:32 KST 공개 13파일·commit manifest 일치를 확인했다. 이전 오디오판은 `97fd862`에서 공개 반영을 확인했다. 아래 같은 UUID 이름 변경 검증은 서버 API의 기존 기능·과거 웹 정책 기록이며 새 웹 전환과 구분한다.

## 2026-12-02 DBeaver 읽기 전용 분석 환경

기존 DBeaver 연결은 SSH 없이 `127.0.0.1:55432`의 `jumpbugi_local`·PostgreSQL 18.7이다. 운영 DB는 Oracle 내부 `127.0.0.1:5432`의 `jumpbugi`·16.15이며 기존 FastAPI 계정 `jumpbugi`를 유지한다. 기존 연결은 덮어쓰지 않고 별도 `Jumpbugi-Oracle-ReadOnly`를 구성한다.

실제 SQL과 PUBLIC TEMP 예외를 승인받은 뒤 `jumpbugi_analytics_ro`를 생성했다. 사용자가 직접 비밀번호를 설정했고 실제 LOGIN=true를 확인했다. 12/03 운영 조회 역할의 SELECT는 36 UUID·177플레이·최고 3,398점을 반환했으며 INSERT·UPDATE·DELETE와 인증 조회 EXPLAIN은 42501로 거부됐다. DB·스키마·테이블 소유권과 역할 멤버십은 0이다. SSH 터널과 종료를 확인했고 사용자가 DBeaver 이름 변경·조회 성공을 확인했다. CSV GUI Export도 사용자 완료 확인을 받았고 실제 SSH 읽기 전용 CSV/Pandas 분석 역시 완료했다.

운영 행 쓰기·서비스 재시작·방화벽/SSH/백업/과금 정책 변경은 하지 않았다. 계정 권한·사용자 직접 설정·조회 SQL과 CSV → Pandas → Power BI 절차는 [분석 환경 관리본](DBEAVER_ANALYTICS_2026-12-02.md)을 따른다. CSV는 추출 시점 사본이며 자동 동기화되지 않는다. DB에 브라우저 ID가 없으므로 유입·재방문은 실제 사람이 아닌 랭킹 UUID 기준이다.

최종 배포 상태와 PASS·FAIL·미검증 항목은 [학습용 베타 배포 관리본](BETA_RELEASE.md)에서 확인한다. 운영 절차는 [CLOUD_DEPLOYMENT](CLOUD_DEPLOYMENT.md), 비용 확인 범위는 [COST_SECURITY](COST_SECURITY.md)에 둔다.

상태: **2026-11-29 소규모 학습용 베타 GO.** 기술 9개 PASS와 사용자 OCI 콘솔 확인 2개 PASS를 완료했다. 로컬 연결·닉네임 보존과 아래 과거 날짜별 검증 기록은 당시 결과로 유지한다. 구체적인 실제 청구액·예상액·비용 데이터 기준 시각은 전달받지 않았으므로 수치를 확정하지 않는다.

## 2026-12-01 운영 복구와 후속 웹 변경

UTC 월 경계의 vnStat 발행 지연을 확인한 뒤 승인받아 저장 주기만 5분→1분으로 바꾸고 정상 계측 후 명시 복구했다. 공개 PC 2환경·390px 모바일 모사의 실제 저장 3건을 SQL 각 1행과 대조했고 기존 27사용자·132결과 등 네 테이블 원본을 보존했다. 11/30·12/01 04시 자동 백업 성공과 12/01 실제 백업 재실행 뒤 서비스·DB·보호 설정 보존도 확인했다. 이는 아래 11/29의 첫 정시 실행 미관측 기록 이후 결과다. [장애·저장·백업 상세](INCIDENT_2026-12-01_API.md)를 따른다.

웹의 오프라인 v2 `20261201-offline-2`는 두 main·공식 Pages 반영과 공개 런타임 7파일 일치·랭킹 GET 200 확인을 완료했다. 닉네임 등록 후 원본 재전송, 영구 거부 보존·반복 전송 중단과 정상 접속의 과거 경고 해제는 [OFFLINE_SYNC](OFFLINE_SYNC.md)를 따른다. 서버 검증 기준·DB 구조는 그대로다.

후속 오디오 후보 `20261201-audio-1`는 브라우저 안에서만 인트로·점프·충돌·개인 최고점 효과음을 처리한다. Node 106개·PC/모바일 모사 27묶음 PASS이며 사전 검증의 외부 요청·운영 DB 쓰기는 0건이다. 이 오디오 검사로 실제 서버 저장을 새로 검증한 것은 아니며, 공개 반영과 실물 청취는 [BETA_RELEASE](BETA_RELEASE.md)·[WEB_REVIEW](WEB_REVIEW.md)의 별도 범위를 따른다. API·DB·보호·백업 정책 변경은 없다.

## 2026-11-29 당시 공개판·저장·백업 상태

공개 랭킹 UI `6215829`는 Pages 배포·공개 파일과 버전 URL 10개 일치·공개 브라우저 48개 검사·사용자 실물 휴대폰의 로딩 후 최신 기록 표시를 확인했다. 관련 Node 회귀 검사는 57개 PASS다. 서버 모드의 최초 로딩·오류 때 로컬 순위를 임시 공동 기록으로 표시하지 않고, 갱신·실패 중에는 같은 접속의 마지막 정상 서버 목록과 DOM을 유지한다.

게임 저장은 기존 실측 근거를 유지한다. 05:25:35 KST SQL에서 Chrome·Edge·모바일 모사의 각 결과 1행, 06:04:57 KST SQL에서 사용자 실물 휴대폰 결과 6건 각각 1행과 원래 데이터 보존을 확인했다. 이름 변경·재접속 뒤 현재 이름과 과거 결과 이름도 보존했다. SCORE·TIME·저장 생존시간과 검사 조건은 [BETA_RELEASE](BETA_RELEASE.md)에 있으며, 이후 UI 조회 검사를 새 DB 쓰기 시험으로 간주하지 않는다.

Nginx 요청률·본문 제한에 더해 연결 10개 유지 후 11번째 429를 확인했다. 비용·무료 적용·Budget·Quota는 사용자의 직접 콘솔 확인을 근거로 완료했다. 기존 5GB 경고·10GB 차단과 SSH·PostgreSQL 보존, 재부팅 후 보호 유지도 기존 근거를 따른다.

`server/ops/database_backup.py`와 unit은 매일 04:00 KST, gzip:6 압축, SHA256·전체 해독 검사, 생성 전후 1GB 여유 검사와 성공 후 7일 초과분 정리·최근 유효 2개 보존을 운영에 적용했다. 실패하면 기존 백업을 정리하지 않고 비밀 없는 단계·오류 유형을 journal에 남긴다. Windows의 앞선 15 PASS·2 SKIP 이후 실제 Linux에서 심볼릭 링크를 포함한 경계 검사 **17개 PASS·SKIP 0**을 확인했다.

**20:03:01 KST 설치·첫 실행·독립 복원 PASS**, **20:05:23 KST 재부팅 후 유지 PASS**다. 새 dump 10,773B와 manifest 0600·SHA256·전체 해독을 확인하고 별도 임시 DB에 복원해 사용자 7명·결과 22건·자격 5건·시작 19건을 대조했다. OID 확인 후 자체 임시 DB만 삭제했으며 운영 데이터와 기존 보호 설정은 유지됐다. 재부팅 후 SSH·Nginx·API·PostgreSQL·guard/monitor·backup timer는 정상이며 timer enabled·다음 실행 11월 30일 04:00 KST를 확인했다. 증거는 Git 제외 `output/daily-backup-installation.json`·`output/daily-backup-post-reboot.json`이다. **첫 정시 실행은 아직 관측하지 않았으며**, 서버 밖 사본과 정기 독립 복원은 [ops 절차](../server/ops/README.md#postgresql-백업과-복구-검사)에 따라 계속 관리한다.

## 2026-11-29 학습용 베타 범위와 운영 보호 검증

개발 범위를 늘리지 않고 학습용 베타테스트 배포를 마무리한다. 기본 API 악용 방지·데이터 보호·수집 목적과 항목 안내를 포함하며 계정 시스템·완벽한 위변조 방지·서버 이중화·분석 서비스 추가는 이번 범위에서 제외한다. 추가 유료 자원은 생성하지 않고 기존 비용 보호 정책을 완화하지 않는다. 사용자가 2026-11-29 최종 승인과 진행을 요청했다. 최종 Git Push·공개 배포의 실제 반영 여부와 남은 미검증은 BETA_RELEASE에 기록한다.

| 실제 확인한 범위 | 2026-11-29 결과 |
| --- | --- |
| 트래픽 보호 적용 | 기존 5,000,000,000B 경고·10,000,000,000B 차단 유지. 수집 실패·600초 초과 stale·카운터 후퇴를 0으로 바꾸지 않고 연속 3회 오류에서 차단하도록 보완 |
| 실제 수집 실패 차단 | 임시 실행 설정에서 존재하지 않는 인터페이스를 지정해 오류 누적 `[1, 2, 3]` 확인. 세 번째에 Nginx·jumpbugi 중단, SSH·PostgreSQL active 유지. 사용량·vnStat DB를 조작하거나 10GB를 실제 전송하지 않음 |
| 재부팅과 재시작 제한 | 실제 boot ID 변경과 같은 차단 파일 SHA-256 확인. 재부팅 후 두 공개 서비스 시작 거부 및 차단 중 갱신 hook exit 0 확인 |
| 명시적 복구 | 정상 인터페이스 복원 후 송신량 59,908,837B와 정상 계측·한도 미만을 확인하고 해당 시험 차단을 명시적으로 해제. 서비스·감시 타이머 정상 실행 확인 |
| 방화벽·인증서 | IPv4 기존 규칙 유지, IPv6 기본 DROP과 영구 규칙 파일 적용. Certbot 갱신 dry-run은 모든 모의 갱신 성공, exit 0 |
| DB 보호 | 당일 새 백업의 임시 DB 복원 검증 PASS. 기존 운영 DB·UUID·과거 결과를 유지 |
| 자동 검사 | 트래픽 보호 16개·Node 52개 PASS. 자동 검사와 실제 휴대폰 플레이는 구분 |

이 표는 당일 05시대 운영 보호 검증까지의 기록이다. 당시의 Node 52개 등 수치를 이후 결과로 바꾸지 않는다. API 외부 검사·Pages 반영·실제 PC와 휴대폰 저장·사용자 OCI 콘솔 확인의 이후 완료 결과는 위 최신 상태와 [BETA_RELEASE](BETA_RELEASE.md)를 따른다.

## 2026-11-28 공개 API 후보와 운영 경계

아래는 **2026-11-28 당시 상태**다. 당시의 미적용·승인 대기·미실행 표현은 위 2026-11-29 적용 결과와 구분한다.

소스의 공개 모드는 `JUMPBUGI_PUBLIC=1`과 정확한 Origin `https://gusdnrdl11.github.io`를 사용한다. 후보 웹 소스는 이 출처의 `/jumpbugi/`에서 `https://140.83.82.104`를 선택하고, 기타 정적 출처와 기존 loopback `?server=1`을 구분한다. 공개 후보 설치·서비스 설정·운영 앱 DB·기존 Pages 배포는 변경하지 않았다. 별도 승인한 서버 백업 생성과 자체 임시 DB 복구 검증은 아래 기록과 구분한다.

공개 등록·시작·결과 제출·개인 기록 조회는 브라우저가 생성한 32바이트 Bearer로 소유권을 확인한다. DB에는 SHA-256 해시만 저장한다. `POST /api/run-start`는 같은 run_id의 서버 시작 시각을 발급하고 결과는 해당 시작과 경과 시간·점수·속도·버전·장애물 범위를 검사한다. `players`·`runs`를 유지하면서 `player_credentials`·`run_starts`를 추가 생성하는 후보이며, 기존 UUID·닉네임·과거 결과를 삭제·일괄 변경하지 않는다. 자격이 없는 기존 UUID를 최초 요청자가 임의로 소유할 수 없으며 자동 ID 교체도 하지 않는다. 계정 인증·실명 확인·게임 재연산은 제공하지 않는다.

| 확인한 범위 | 2026-11-28 결과 |
| --- | --- |
| 후보 API와 로컬 실제 PostgreSQL | 임시 스키마 검사 27개 통과(6.664초). 운영 DB에 검사 데이터를 넣지 않음 |
| 웹·브라우저 후보 | Node 52개와 Chrome·Edge 격리 검사 통과. Pages Origin의 API를 로컬로 가로채 저장·인가·중복·이름 보존 검증, 직접 SQL로 각 1행 대조. 실제 공개 배포와 구분 |
| Oracle Cloud 읽기 전용 점검 | ARM64, FastAPI·PostgreSQL·Nginx와 감시 타이머 실행. API `127.0.0.1:8000`, PostgreSQL 16.15 `127.0.0.1:5432` |
| 운영 DB 보존 기준 | 점검 당시 `players` 2행·`runs` 3행. 접속 비밀값을 출력하지 않음 |
| 별도 승인한 실제 백업·복구 | 설정 백업 17,521B·DB dump 5,309B, root 전용 0700 디렉터리·0600 파일·SHA-256 확인. 자체 임시 DB 복구·행 수 대조·OID 확인 후 삭제 및 삭제 확인 통과 |
| 외부 공개 경계 | 개인 Pages 200, 튜터링 Pages 404, HTTPS health 200·leaderboard/docs 404. 공개 게임 API는 미개방 |

실제 백업·임시 DB 복구 전후 운영 `players` 2행·`runs` 3행과 핵심 서비스 PID는 같았다. 기존 앱 DB를 복원·초기화하거나 서비스를 재시작하지 않았고 유료 자원을 추가하지 않았다. 일일 백업 timer·보관 정책·운영자 PC 등 서버 밖 사본은 아직 적용하지 않았다.

감시 수집 실패·오래된 측정값 처리, IPv6 방화벽의 기본 허용, 차단 상태와 인증서 갱신 hook의 관계를 추가 확인·보완해야 한다. 인증서 만료는 **2026-12-05 12:34:33 KST**이며 자동 갱신 타이머는 활성화되어 있다. 갱신 dry-run·재부팅·실제 차단은 미실행이다. 구체적 후보와 남은 검증은 [CLOUD_DEPLOYMENT](CLOUD_DEPLOYMENT.md)를 따른다. 추가 서버 설정 변경·재시작·DB 변경·공개 전환은 별도 승인 후 수행한다.

2026-11-28 비용 검토는 [COST_SECURITY](COST_SECURITY.md)에 따로 기록했다. 서버 구성·계측의 읽기 전용 확인과 공식 정책 검토는 완료했으나 실제 청구액·계정 전체 무료 사용량·예산/할당량은 미확인이다. 5GB 경고·10GB 차단은 기존 소스와 모의 검사 기준이며 계측 오류·stale에서 계속 실행되는 문제와 실제 차단·재부팅 검증은 남아 있다. 이번 비용 검토는 공개 배포·보호 설정 변경을 승인한 요청이 아니다.

## 로컬 개발 당시 작업 범위

Oracle Cloud 등 클라우드 서버를 만들지 않고 한 PC의 FastAPI와 PostgreSQL을 연결한다. Chrome과 Edge를 같은 로컬 웹 주소로 열어 브라우저별 ID와 플레이 결과가 실제 DB에 들어가는지 검증한다. 사용자가 설계 문서뿐 아니라 로컬 연결 구현까지 승인했다. 기존 Pygame·GitHub Pages·게임 물리/충돌 규칙은 유지한다.

## 확정한 로컬 구조

```mermaid
flowchart LR
    Chrome["Chrome: 브라우저 ID A"] --> API["127.0.0.1:8000 FastAPI /api"]
    Edge["Edge: 브라우저 ID B"] --> API
    API --> DB["127.0.0.1:55432 PostgreSQL / jumpbugi_local"]
    API --> Static["기존 web/ 정적 파일"]
```

로컬 통합 모드는 `http://127.0.0.1:8000/?server=1`로 명시적으로 선택한다. FastAPI가 기존 `web/`를 같은 출처에서 제공하므로 브라우저는 DB에 직접 접속하지 않는다. 일반 정적 실행은 API 요청을 보내지 않으며 Pages 공개 연동은 위 최신 운영 상태와 구분해 설명한다. 로컬 PostgreSQL의 실제 데이터·계정 정보는 Git과 OneDrive 동기화 폴더 밖의 앱 데이터 영역에 둔다.

기존 `PlayerStore`가 만든 브라우저·프로필·출처별 UUID를 사용한다. Chrome과 Edge는 별도 저장소이므로 다른 ID를 갖는다. 이것은 익명 브라우저 구분이며 로그인·실명 사용자·기기 인증을 뜻하지 않는다. 브라우저 저장소 삭제/시크릿 프로필/주소 변경 시 다른 사용자로 취급될 수 있다.

결과는 기존 브라우저 기록을 먼저 저장하고 비동기로 API에 전송한다. 실패한 신규 결과는 별도 제한 대기열에서 같은 `run_id`로 재시도한다. 이전 로컬 기록 전체를 묵시적으로 업로드하지 않는다. 서버는 UUID·타입·숫자 범위·DB 제약을 검사하고 중복 `run_id`를 처리하지만 게임 재연산에 의한 위변조 검증은 이번 범위가 아니다.

## 로컬 개발 재개 지점과 당시 작업 체크

- [x] 사용자 범위 확인: 로컬 FastAPI·PostgreSQL 연결 구현까지 승인
- [x] 기존 app.js·PlayerStore·Pages 경계 확인
- [x] 환경 확인: Python·Node·Chrome·Edge 있음. FastAPI·psycopg·PostgreSQL·Docker는 초기 확인에서 없음
- [x] `server/main.py`·`schema.sql`·의존성·실제 PostgreSQL API 테스트 구현 — 2026-11-26 닉네임 검증 포함 14개 통과
- [x] `web/src/api.js`·app.js 비동기 연결·대기열과 Node 테스트 구현 — 2026-11-27 닉네임·재등록 검증 포함 45개 통과
- [x] 로컬 PostgreSQL 실행 도구·실제 DB 초기화 — 127.0.0.1:55432, 전용 DB·앱 계정
- [x] 실제 Chrome·Edge 분리 프로필의 저장·재접속·중복 방지 검사
- [x] SQL로 두 브라우저 결과 행을 확인 — 브라우저마다 서로 다른 player_id·run_id, 정확히 1행
- [x] 닉네임 변경 뒤 같은 UUID·기존 로컬 기록/최고점수·과거 DB 결과 보존, 공동 기록판의 현재 이름과 재접속 확인

중단됐다면 먼저 `git status`와 이 문서의 체크를 읽고 현재 파일/실행 프로세스를 확인한다. 기존 변경을 되돌리거나 실제 DB·사용자 기록을 초기화하지 않는다. 원격 반영 등 추가 작업은 해당 요청의 승인 범위를 따르고, 완료 여부는 실제 결과로 기록한다. 비밀번호·연결 문자열은 문서에 기록하지 않는다.

2026-11-26 재개: 직전 Chrome 검사는 자연 충돌과 브라우저 저장까지 진행했으나 서버 행 조회에서 timeout으로 중단됐다. 동기화 객체의 메서드로 호출하던 native fetch를 전역 객체에 바인딩하고 재발 방지 검사를 추가했다. API 재실행 후 실제 Chrome·Edge 저장과 SQL 대조를 완료했다. 2026-11-25의 실패 보고서는 보존했다.

이 절은 로컬 연결을 마친 당시의 재개 기록이다. 현재 남은 배포 작업은 [BETA_RELEASE](BETA_RELEASE.md)와 [TODO](TODO.md)를 따른다. 계정 인증·게임 재연산 등은 이번 베타 범위에서 제외한다. 이어갈 때는 `/api/health`·`status`와 최신 검증 보고서를 먼저 확인한다.

## 설치와 실행 — Windows

아래 명령은 게임 프로젝트 `jumpbugi/`에서 실행한다. 이미 준비된 환경에서는 `run`부터 사용한다. Pygame 실행 환경과 서버 가상환경은 독립적이다.

```powershell
# 최초 준비: 프로젝트 전용 Python 환경과 고정된 의존성
python -B -m venv .venv
./.venv/Scripts/python.exe -m pip install -r server/requirements.txt

# 최초 DB 준비: 공식 바이너리 다운로드·SHA256 대조·전용 클러스터/계정/DB 생성
./.venv/Scripts/python.exe -B server/local.py setup

# DB 시작 여부를 확인하고 API 실행: Ctrl+C로 API 종료
./.venv/Scripts/python.exe -B server/local.py run
```

Chrome과 Edge에서 **동일한** `http://127.0.0.1:8000/?server=1`을 연다. API 문서는 `http://127.0.0.1:8000/docs`다. 주소의 `localhost`/`127.0.0.1` 또는 포트를 바꾸면 브라우저 저장 출처가 달라지므로 사용자 ID도 달라질 수 있다. API 포트 충돌 시 `run --port 8001`로 바꾸고 두 브라우저 모두 그 주소를 사용한다. `web/serve.py` 기본 포트도 8000이므로 같은 포트로 함께 실행하지 않는다.

```powershell
# 상태와 저장 요약: 비밀번호를 출력하지 않는다
./.venv/Scripts/python.exe -B server/local.py status
./.venv/Scripts/python.exe -B server/local.py inspect

# API를 먼저 Ctrl+C로 종료한 뒤 DB 종료
./.venv/Scripts/python.exe -B server/local.py stop-db
```

`status`는 PostgreSQL 프로세스 상태다. API 상태는 `/api/health`에서 따로 확인한다. Windows 서비스/자동 시작 등록은 하지 않으며 재부팅 후 `run`이 기존 DB를 다시 시작한다. `setup`은 기존 데이터나 계정 비밀번호를 초기화하지 않는다. 데이터가 있는데 설정이 유실됐거나 주 버전이 다르면 임의 재초기화 대신 중단한다.

공식 PostgreSQL Windows 바이너리는 `server/local.py`에 버전·URL·SHA256을 고정했다. 실제 데이터와 비밀번호는 `%LOCALAPPDATA%/JumpBugi/`에 있으며 저장소나 OneDrive 안에 두지 않는다. API는 `jumpbugi` 앱 계정으로 연결하고 초기 클러스터 관리자와 구분한다. 연결 정보는 실행 프로세스의 `DATABASE_URL`로 전달하며 브라우저·문서·로그에 비밀번호를 넣지 않는다. 기존 PostgreSQL을 별도로 사용할 때는 전용 DB의 `DATABASE_URL`을 주입해 `python -m uvicorn server.main:app --host 127.0.0.1 --port 8000`으로 실행할 수 있다. 자동 마이그레이션/기존 테이블 변경 도구는 없다.

## 코드와 요청 흐름

| 파일 | 현재 책임 |
| --- | --- |
| [main.py](../server/main.py) | `create_app`, 입력 검증·API·요청별 DB 트랜잭션, 로컬 정적 제공, 공개 모드의 CORS·소유권·요청 제한·시간 검사 |
| [schema.sql](../server/schema.sql) | players·runs와 공개 모드의 player_credentials·run_starts, 제약·인덱스의 비파괴적 생성 |
| [local.py](../server/local.py) | 로컬 바이너리 준비, DB 생명주기, 비밀 연결정보 주입, 실행·검사·저장 요약 |
| [api.js](../web/src/api.js) | 출처 판별·`BrowserServerSync` 사용자 선택과 UUID별 기존 `LocalServerSync`의 대기열·자격·시작·재시도·공동 랭킹 |
| [app.js](../web/src/app.js) | 기존 `finishRun()` 로컬 저장 후 비동기 전송, 상태·기록판 표시 |
| [storage.js](../web/src/storage.js) | 브라우저 ID·사용자 목록 보존, `setNickname()`의 새 랭킹 UUID 생성, 현재 UUID별 결과·최고 기록 |
| [API 테스트](../server/tests/test_api.py) | 별도 임시 스키마에서 실제 PostgreSQL 통합 검사 |
| [브라우저 결합 검증](../tools/verify_cloud_backend.mjs) | 기본 후보 모드의 실제 Chrome·Edge·모바일 모사와 격리 로컬 API/DB, A/B 자연 플레이·저장·재접속 |

`finishRun()` → 기존 `PlayerStore.recordRun()` → 신규 결과 대기열 영속화 → 사용자 등록 → 결과 제출 → 커밋 응답 확인 → 대기열 제거 → 공동 랭킹 조회 순서다. 게임 루프는 네트워크 응답을 기다리지 않는다. 응답 유실 시 같은 `run_id`와 원래 payload를 다시 보내며, 서버가 이미 저장했다면 200을 반환한다. 서버 목록이 아직 없으면 로컬 순위를 대신 표시하지 않고 스켈레톤/실패 안내를 제공한다. 저장소가 차단된 경우 전송 대기열은 해당 접속 메모리까지만 유지된다.

연결 복구·재접속·backoff 자동 재시도, 사용자·모드별 활성 50개 상한과 거부 원본 보존, `.status`·ACK 비교는 기존 구현을 재사용한다. 로컬 결과도 UUID별 최고 기록 포함 최대 50개를 보관하며 새 사용자 때문에 다른 UUID의 결과를 지우지 않는다. 서버 시작 행이 없는 완료 판에 시작 증거를 새로 만들지 않으며 해당 UUID의 브라우저에 보존한다. [OFFLINE_SYNC](OFFLINE_SYNC.md)의 날짜별 격리 검사와 실제 공개 API 검사를 구분한다.

### 닉네임과 기록의 이름

| 접속 모드 | 기록판의 행 | 닉네임 표시 |
| --- | --- | --- |
| 일반 정적 웹·loopback의 `/` | 현재 랭킹 UUID의 플레이 결과 상위 5개. 같은 UUID의 여러 판이 포함될 수 있음 | 현재 사용자의 이름. 이전 UUID의 결과는 보존하지만 현재 목록에 섞지 않음 |
| loopback `?server=1`의 서버 조회 성공 | PostgreSQL의 사용자별 최고 결과 한 행씩 | `players.nickname`의 현재 이름 |
| 개인 Pages의 공개 모드에서 조회 성공 | Oracle API의 사용자별 최고 결과 한 행씩. 실제 공개 연동 검증 상태는 [BETA_RELEASE](BETA_RELEASE.md) 참조 | `players.nickname`의 현재 이름 |

다른 닉네임 저장은 새 랭킹 UUID로의 전환이다. 이전 사용자의 `results.nickname`·`runs.nickname`·UUID·점수·생존시간을 바꾸거나 새 최고값으로 승계하지 않는다. 쿼리 없는 `http://127.0.0.1:8000/`는 FastAPI가 파일을 제공하더라도 API 연동을 켜지 않는다. 포트·브라우저·호스트가 다르면 localStorage도 별도이므로 다른 주소의 검사로 현재 탭 데이터를 확인했다고 판단하지 않는다.

2026-11-28에 정적 랭킹도 사용자별 한 행으로 묶는 대안을 임시 구현·검증했으나, 기존 웹 배포판과 동일하면 유지한다는 후속 요청에 따라 관련 소스·테스트 4개를 `f2fa6d4`로 모두 원복했다. 현재 코드에는 그 집계 변경이 없다. 재작업·검증 결과의 적용 범위는 [CHANGELOG](CHANGELOG.md#2026-11-28)와 [WEB_REVIEW](WEB_REVIEW.md)에 구분한다.

닉네임 설정은 다른 이름이면 새 identity 객체·랭킹 UUID를 만들고 개인 최고값을 0부터 집계한다. 로컬 브라우저 ID와 기존 UUID·이름·기록·자격은 유지한다. 현재 이름을 공백 정리 후 그대로 저장하면 전환하지 않으며 과거 이름을 다시 사용하면 새 UUID다. 이름은 기존처럼 Unicode 코드 포인트 **2~12자**이며 제어·서식·서로게이트·줄 구분 문자(`Cc/Cf/Cs/Zl/Zp`)를 거부한다. 같은 닉네임의 다른 UUID를 합치지 않는다.

시작 대기·게임오버에서 변경 버튼을 누르면 기존 입력란에 포커스와 전체 선택을 제공한다. 일반 Enter·저장 버튼은 저장하고 Esc·취소 버튼은 변경을 버린다. 로딩·인트로·시작 전환·플레이·일시정지 중에는 변경 버튼과 입력·저장·취소를 비활성화하고 폼을 닫는다. 편집 중 키 입력은 게임 시작·점프로 전달하지 않으며 한글 조합 중 Enter도 저장으로 처리하지 않는다. PC 키보드와 모바일 터치 이벤트를 지원한다.

2~12자는 새 설정·`PlayerInput` 등록 규칙이다. 기존 데이터 호환을 위해 DB의 `players.nickname`은 `char_length(btrim(nickname))`의 1~40 범위, 브라우저 `validIdentity` 읽기는 기존 `nickname.length <= 40` 조건을 유지한다. 과거 이름이 새 편집 제한보다 길다는 이유로 UUID나 기록을 새로 만들지 않는다.

`BrowserServerSync.syncIdentity(newIdentity)`가 새 UUID의 전송기를 선택하고 등록을 마친 뒤 그 사용자의 결과를 전송한다. 이전 사용자의 전송기는 원래 UUID·이름·자격으로 대기 원본을 처리한다. 늦은 이전 사용자의 랭킹 응답이 새 저장 후의 목록을 덮지 않도록 요청 순서도 구분한다. **현재 사용자 최고**는 현재 UUID의 브라우저 기록이며 서버 전체 최고값이 아니다. 저장소를 사용할 수 없을 때만 접속 동안의 보관 한계를 안내한다.

`players.nickname`은 현재 이름이고 `runs.nickname`은 제출 당시의 이름이다. `RunInput`의 과거 이름은 기존 **1~40자** 범위를 유지해 이전 대기 결과를 받을 수 있다. 클라이언트는 같은 run_id와 원래 payload를 재전송하고, 서버는 원시 JSON 바이트가 아니라 `RunInput.model_dump()`로 검증·정규화한 필드값을 기존 DB 행과 비교한다. `POST /api/runs`는 현재 사용자 이름을 갱신하지 않는다. 공동 랭킹은 최고 결과를 선택한 뒤 `players`를 조인해 현재 이름을 표시하고, 사용자 결과 조회는 과거 이름을 반환한다. 닉네임 변경 때문에 기존 기록을 일괄 변환하지 않는다.

## API 계약

로컬 모드의 경로는 같은 출처의 `/api` 아래다. 공개 모드는 별도 HTTPS API의 같은 경로를 사용하고 소유권·Origin·요청 제한을 추가한다. `players`와 `runs`의 ID는 UUID다.

| 요청 | 입력/조회 | 성공·실패 |
| --- | --- | --- |
| `GET /api/health` | 실제 DB `SELECT 1` | 연결 성공 200, DB 미설정/실패 503 |
| `POST /api/players` | `player_id`, 현재 `nickname` 2~12자 | 신규 201, 같은 ID 재등록/닉네임 갱신 200 |
| `POST /api/run-start` | 공개 전용 `player_id`, `run_id`와 Bearer | 신규 시작 201, 같은 소유자의 동일 시작 200, 다른 소유자 409 |
| `POST /api/runs` | 아래 한 판 결과 | 신규 201, 같은 ID·같은 내용 200, 같은 ID·다른 내용/소유자 409, 미등록 사용자 404 |
| `GET /api/runs?player_id=...&limit=50` | 해당 ID의 기록, limit 1~50 | `{items: [...]}`, 최신 played_at 순 |
| `GET /api/leaderboard?limit=5` | limit 1~100 | `{items: [...]}`, 사용자마다 최고 한 판씩 |

한 판 입력은 기존 로컬 기록과 같은 `player_id`, `nickname`, `run_id`, `score`, `survival_time`, `game_version`, `played_at`, `death_obstacle`, `max_speed`, `device_type`이다. 이때 `nickname`은 현재 이름 변경 입력과 다른 과거 결과의 1~40자 필드다. `played_at`은 시간대를 포함한 클라이언트 시각, `received_at`은 DB가 기록하는 수신 시각이다. 점수는 0~JavaScript 안전 정수 상한, 시간/속도는 유한한 비음수와 코드의 상한 범위다. 문자열 길이, 필수값·추가 필드·기기 구분을 검사한다. 잘못된 입력은 422이며 DB 오류 응답에 연결정보를 노출하지 않는다.

공동 랭킹은 점수 내림차순 → 생존시간 내림차순 → 플레이시각 오름차순 → run_id 오름차순으로 결정한다. 한 사용자의 여러 판 중 같은 기준의 최고 한 판만 선택한다. 로컬 모드는 가명 ID를 아는 로컬 호출자가 그 ID로 요청할 수 있다. 공개 모드의 개인 조회·변경은 해당 Bearer를 검사하며 잘못된 자격은 401, 기존 소유권 증명이 없는 UUID는 403이다. 공개 경로·CORS·입력 제한의 전체 계약은 [CLOUD_DEPLOYMENT](CLOUD_DEPLOYMENT.md)를 따른다.

## PostgreSQL 데이터 모델

```mermaid
erDiagram
    players ||--o{ runs : plays
    players {
        uuid player_id PK
        text nickname
        timestamptz created_at
    }
    runs {
        uuid run_id PK
        uuid player_id FK
        text nickname
        bigint score
        float survival_time
        text game_version
        timestamptz played_at
        timestamptz received_at
        text death_obstacle
        float max_speed
        text device_type
    }
```

위 그림은 기존 플레이 데이터다. 공개 모드의 `player_credentials`는 players의 UUID에 해시 자격을 연결하고 `run_starts`는 같은 사용자·run_id의 서버 시작 시각을 보관한다. `players.nickname`은 현재 이름, `runs.nickname`은 당시 이름이며 닉네임 변경에서도 UUID·등록 시각·결과를 보존한다. SQL은 매개변수를 사용하고 요청마다 커밋·롤백·연결 종료를 수행한다. `CREATE ... IF NOT EXISTS`는 기존 데이터를 삭제하지 않는다. [실제 백업·별도 DB 복원](CLOUD_DEPLOYMENT.md)은 별도 승인을 받아 검증했다. 일일 자동 백업의 소스·운영 적용 상태는 위 최신 상태와 ops 절차를 따르며 일반 스키마 이행 체계는 후속 범위다.

## 반복 검증 절차

```powershell
# 실제 PostgreSQL: 테스트가 만든 UUID 스키마만 생성·정리
./.venv/Scripts/python.exe -B server/local.py test

# 웹 테스트: web/에서 실행
node --test tests/*.test.js

# API 실행 후 jumpbugi/에서 실제 두 브라우저 확인
node tools/verify_local_backend.mjs "http://127.0.0.1:8000/?server=1"

# 위 명령이 출력한 실제 report.json 경로를 사용해 직접 SQL 교차 확인
./.venv/Scripts/python.exe -B server/local.py verify-report --report web/.qa/local-backend/<실행ID>/report.json
```

마지막 검사는 사용자 기본 프로필 대신 `web/.qa/local-backend/<실행ID>/`의 새 격리 프로필을 사용한다. 실제 시작 클릭과 자연 충돌로 판을 끝내고, 각 브라우저의 서로 다른 ID·한 판 결과·서버 저장 응답·동일 프로필 재접속·동일 결과 재전송의 중복 방지를 확인한다. 실패 보고서에는 서버 상태와 대기열·API 응답·스크린샷을 기록한다. 이어서 보고서의 `player_id`·`run_id`로 DB를 직접 조회해야 API 응답과 실제 PostgreSQL 저장을 교차 확인할 수 있다. 이전 사용자 데이터나 기본 브라우저 저장소는 초기화하지 않는다.

## 2026-11-27 닉네임 입력·상태 제한 검증

- 수정 전 Chrome의 시작 대기 화면에서는 기존 입력란의 포커스·직접 입력이 동작해 입력 불가 증상 자체는 재현되지 않았다. 확인된 상태 제한 누락과 입력 이벤트 경계를 보완했다. 디자인·게임 엔진·API·DB 구조는 변경하지 않았다.
- Node **45개 통과**. 실제 **Chrome 158.0.8127.88·Edge 158.0.4370.45**의 격리 프로필에서 브라우저별 **10개 검사 묶음 통과**, 브라우저 오류 없음. 시작 전 Enter 저장·Esc 취소, 편집 중 Space와 폼 밖 키 입력 차단, IME Enter 제출 방지, 시작 전환·플레이·일시정지 중 편집 차단을 확인했다.
- 모바일 기기 모사에서 실제 CDP 터치 이벤트로 변경·입력란 포커스·저장·취소를 검사했다. 자연 게임오버 뒤 이름 변경과 재접속에서도 같은 UUID·로컬 결과 배열·최고값이 유지됐으며 과거 payload 재전송은 당시 이름을 보존했다. 실물 휴대폰의 키보드·조작감 검증은 포함하지 않는다.
- **직접 SQL 대조 통과**. 두 브라우저의 현재 `players.nickname`은 변경한 이름이고 과거 `runs.nickname`·run_id·점수·생존시간은 그대로이며 결과 행은 각 1개다. 증거는 `web/.qa/local-backend/1795786922341-54540/report.json`과 같은 폴더의 `database-report.json`에 있다. 로컬 생성물로 Git에서 제외하며, 2026-11-28 문서 정리에서는 해당 보고서를 다시 확인했다.

## 2026-11-26 닉네임 변경 검증

- 실제 PostgreSQL API 검사 **14개 통과**, 3.997초. 현재 이름 검증·UUID/등록 시각/결과 행 보존·같은 이름의 두 ID·과거 40자 대기 결과·현재 이름을 되돌리지 않는 중복 제출을 포함한다.
- Node 검사 **45개 통과**, 133.3963ms. 현재 이름 저장·Unicode 경계·저장소 차단·등록 응답과 이름 변경의 순서·기존 대기 payload 보존을 확인했다.
- 실제 **Chrome 157·Edge 158**의 격리 프로필에서 자연 게임오버 후 이름을 `검증부기`로 변경했다. UUID·run_id·로컬 결과 배열과 브라우저 최고값이 그대로였고 현재 이름이 재접속 후에도 유지됐다. PC·모바일 모사의 입력 영역과 기록판 배치도 확인했다.
- 실제 UI에 입력한 `<b>부기</b>`는 HTML 요소가 아닌 문자 그대로 표시됐고, 취소는 POST 요청이나 identity 변경을 만들지 않았다. 서버 선택 없는 기본 모드의 기존 Chrome PC/모바일 모사 **8개 검사 묶음도 통과**했다.
- **직접 SQL 대조 통과**. 두 사용자의 현재 `players.nickname`은 `검증부기`, 기존 `runs.nickname`은 각각 `JumpBugi_523`·`JumpBugi_839`으로 남았고 같은 UUID/run_id의 결과가 정확히 1행씩 있었다. 공동 기록판은 현재 이름을 표시했다.
- 이미 저장된 과거 payload를 QA 대기열에 다시 넣어 응답 유실 후 재시도를 모사했다. 이름·점수·행 수가 변하지 않았다. 이는 의도적으로 만든 QA 조건이며 실제 PostgreSQL 중단이나 실제 응답 유실을 재현한 검사는 아니다.

산출물은 `web/.qa/local-backend/1795698732513-45024/report.json`과 같은 폴더의 `database-report.json`이다. 생성물은 Git 제외 대상이다. headless 실제 브라우저·모바일 화면 모사 결과이며 실물 휴대폰 체감이나 공개 서버 운영을 검증한 결과는 아니다.

## 2026-11-26 로컬 연결 최초 검증 결과

- API 통합 검사 **9개 통과**, 3.138초. 테스트 전용 스키마를 사용하고 실제 앱 테이블을 지우지 않았다. 설치된 Starlette의 httpx TestClient 폐기 예정 경고는 있으나 검사 실패는 없었다.
- 웹 검사 **34개 통과**, 231.535ms. 기존 엔진/저장소 21개와 새 전송·재시도·원래 fetch 수신 객체 검사 13개를 포함한다.
- 실제 Chrome **157.0.8103.79**, Edge **158.0.4370.33**의 새 격리 프로필로 자연 게임오버·등록·서버 저장·공동 랭킹·재접속을 확인했다. 각각 player_id와 run_id가 달랐고 `saved`, 미전송 0개, 브라우저 오류 없음이었다.
- 같은 결과 재전송은 200이며 행 수가 늘지 않았고, 같은 run_id로 내용 변경은 409, 음수 점수는 422였다.
- `verify-report`의 **직접 SQL 대조 통과**. 두 결과 모두 players와 연결된 runs 행이 정확히 1개였고 점수·생존시간 등 제출 값과 일치했다.
- 서버 선택 없는 기본 `/` 모드의 기존 Chrome PC/모바일 모사 8개 검사 묶음도 통과했다. 이번 범위 문서 17개의 상대 링크 199개·앵커 14개, 보호 대상 추적 파일 212개와 Git diff 형식 검사를 확인했다. 변경하지 않은 Python·웹 학습 본문과 보관 문서는 이번 링크 검사 대상에서 제외했다.

검증 산출물은 `web/.qa/local-backend/1795693405286-27332/report.json`과 같은 디렉터리의 `database-report.json`에 있다. 이 파일들은 생성물로 Git에서 제외된다. 아래 ID는 격리 검사에서 생성한 가명 데이터다.

| 브라우저 | player_id | run_id | 직접 SQL 행 수 |
| --- | --- | --- | --- |
| Chrome | `2fa519d1-8bd9-4d30-89dd-2e10ea8c3e41` | `105d26df-612a-4caa-b8a3-67b777431709` | 1 |
| Edge | `6c939879-bd03-4bc4-92d2-ae84529e3d2b` | `23bc4428-8572-4ef4-b298-51e1bdebcdb8` | 1 |

로컬 데이터는 이후 직접 플레이에도 사용할 수 있게 보존했다. 두 브라우저를 headless로 구동한 검사이며 사람의 실기 조작감·외부 인터넷 접속·클라우드 배포를 확인한 결과는 아니다.

## 기술 근거

현재 설계 확인에 사용한 공식 자료: [FastAPI 정적 파일](https://fastapi.tiangolo.com/tutorial/static-files/), [psycopg SQL 매개변수](https://www.psycopg.org/psycopg3/docs/basic/params.html), [트랜잭션](https://www.psycopg.org/psycopg3/docs/basic/transactions.html), [PostgreSQL Windows 배포](https://www.postgresql.org/download/windows/).
