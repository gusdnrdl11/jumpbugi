# 계절 효과음·인트로 안내 — 운영 API·공식 웹 배포 완료

기준: 2026-12-29 KST. **기술 배포/자동 검증 단계100% 완료**다. 웹 **0.5.0 / 20261229-audio-intro-1**, 게임 기록 계약/API **0.2.0**이며 [공식 웹](https://gusdnrdl11.github.io/jumpbugi/)과 운영 API가 같은 검증 규칙을 지원한다. 실제 배포 SHA는 **bffca0488de87156bddba9da04e553c35d480ae6**이며 결과 기록용 후속 문서 HEAD와 구분한다. 사람 청취·실물 모바일/Safari·OCI 콘솔/최신 외부 사본은 아래 미확인으로 남긴다. [요청·첨부 원문·운영/웹 후속 승인](prompts/2026-12-29-audio-intro-deployment.md)을 구분한다.

## 승인 범위와 기준점

착수 HEAD는 `b1c4e47e7911a80b453774963d7753409dc1efe1`, 작업 트리는 깨끗했다. 기존 개발 브랜치 `dev/parry-refinement-api-compat-20261229`에서 작업한다. 공식·튜터링 개발 브랜치는 착수 시 모두 같은 HEAD였다. 공식 main은 `aaa79e56a85c0296e707836a39ffdcd580bcee8b`, 튜터링 main은 `71a25ce9441198ea9a663b3d5e55bd69134998f7`이었다. 강제 Push는 사용하지 않는다.

사용자가 첨부 문서를 보고 작업하도록 요청했다. 최초65%는 읽기 전용이었다. 결과를 보고하고 최신 백업·격리 복원·운영 한 파일/앱 재시작을 질문한 뒤 사용자가 `응 작업 시작해줘`로 승인해85%까지 완료했다. 다시 API 결과와 `bffca04`의 공식 main/Pages 반영을 질문했고 사용자가 **`응 작업 진행해`**로 승인했다. 그 승인으로 공식 main을 fast-forward/Push하고 배포/검증했다. 새 음원의 편집·공개 재배포 권한도 확인받았다. 지정된 키는 SSH 인증에만 사용하고 내용/암호는 열거나 복사하지 않았다. 튜터링에는 추가 전송하지 않았다.

## 실제 변경과 자산

주요 코드는 `web/src/audio.js`, `app.js`, `seasonal-events.js`, `index.html`, `style.css`다. `engine.js`는 import 캐시 태그만 바뀌며 물리/점수 규칙은 그대로다. 로컬 `server/main.py`는 기존 검증 후보를 그대로 사용하고 운영의 그 한 파일만 갱신했다. `schema.sql`·Pygame 원본·기존 점수 파일은 수정하지 않았다. 운영 반영/격리 검증 도구와 그 안전 검사도 Git에 포함한다.

| 실제 신호 | 새 MP3 | 크기(bytes) | 기본 볼륨/방식 |
| --- | --- | ---: | --- |
| 패링 성공 횟수 증가 | `jumpbugi_parry_flight.mp3` | 15,089 | 70%, 성공당 1회 / 0.88초 |
| ACTIVE `SPRING_RAIN` | `jumpbugi_spring_rain.mp3` | 56,467 | 15%, 이벤트 동안 반복 |
| ACTIVE `SPRING_COLD_SNAP` | `jumpbugi_spring_cold.mp3` | 56,467 | 15%, 이벤트 동안 반복 |
| ACTIVE `SUMMER_MONSOON` | `jumpbugi_summer_rain.mp3` | 56,467 | 25%, 이벤트 동안 반복 |
| ACTIVE `AUTUMN_GUST` 양방향 | `jumpbugi_autumn_wind.mp3` | 56,467 | 20%, 이벤트 동안 반복 |
| 실제 빙판 접촉의 false→true | `jumpbugi_ice_slip.mp3` | 7,775 | 50%, 새 접촉당 1회 / 0.9초 |

6개 합계는 **248,732 bytes**다. 원본과 bytes/SHA256 일치를 확인했다. 초기에 채팅에서 합산한 249,732는 계산 착오이며 이 재계산 값을 따른다. 네 반복음은 `web/assets/audio/ambience/`, 단발음은 `sfx/`에 두었다. WAV/생성 모델 상태 파일/새 중복 음원은 배포에 추가하지 않았다. 교체된 기존 96,044-byte `parry.wav`는 내용 그대로 `tools/fixtures/audio/parry-legacy.wav`로 보존해 웹 업로드 대상에서 제외했다. 기존 제공 점프 MP3와 편집 WAV는 유지한다.

실제 배포 `bffca04`의 Git 웹 업로드 대상은 **158파일·26,400,441 bytes**이며 압축 전 크기다(65% 기능 후보26,399,888 + web/README 운영 결과553 bytes). 한글 quoting을 해제한 NUL 구분 목록으로 보존 원본 PNG3개도 포함했다. 새 음원248,732에서 구 WAV96,044를 제외한 오디오 순증은152,688 bytes다. Git 제외 QA/캐시/다운로드는 포함하지 않는다. CI는 별도 deployment.json을 생성하며, GitHub artifact 메타데이터의 ZIP 크기는 **24,392,270 bytes**다. 오디오를 포함한 원격 artifact 본문은 다운로드하지 않았다. 후속 README/문서 변경은 이 배포 크기와 구분한다.

`AUDIO_SETTINGS`에서 페이드인 0.45초·페이드아웃 0.6초·루프 연결 0.06초와 볼륨을 설정한다. 네 MP3를 각 1회 다운로드/네이티브 디코딩하고 tail/head를 메모리에서 짧게 교차해 6.94초 `AudioBuffer`를 만든다. 파일 자체를 재인코딩하지 않는다. `BufferSource.loop`를 사용해 반복 경계의 재다운로드/미디어 재시작을 없앴다. 실제 이벤트 길이나 무작위 추첨은 음원 길이에 맞춰 바꾸지 않는다. 파형상 환경음의 믹싱 RMS는 약 0.0043~0.0078, 패링은 약 0.106으로 행동음의 여유를 확보했다. 청취로 확정한 밸런스는 아니다.

예고·비발생·매핑되지 않은 이벤트는 조용하다. 가을 바람을 겨울 한파에 임의 연결하지 않는다. 활성 루프 1개+종료 페이드 1개까지 허용하고 빠른 전환에서도 2개로 제한한다. 빙판 신호는 접촉 유지 중 증가하지 않으며 점프로 접촉을 끊은 후 다시 착지하면 증가한다. 표시 전용 카운터는 빙판 속도/디버프/좌측 HUD를 바꾸지 않는다.

일시정지·탭 비활성·음소거는 루프를 즉시 멈추고 위치를 기억한다. 명시적으로 재개할 때 아직 활성인 이벤트만 이어 간다. 게임오버·새 판·인트로·dispose는 활성/페이드 음성과 예약 정지를 모두 정리한다. 지연 다운로드는 지난 단발음이나 종료된 날씨를 재생하지 않는다. 네트워크/포맷/AudioContext 실패는 플레이와 기록 저장을 차단하지 않는다. 음원은 정적 에셋이며 API/DB 요청을 만들지 않는다.

## 인트로와 입력/시간 계약

기존 2초 타이틀(splash)을 보존하고 기존 ready 구간을 흰 화면·왼쪽 아래 달리는 부기·중앙 조작 안내로 구성했다. PC는 `아무 키나 누르면 시작 / SPACE 점프 · ↓ 숙이기/패링 · ESC 일시정지`, 모바일은 `화면을 터치하면 시작 / 터치 점프 · 아래로 스와이프 숙이기/패링`을 표시한다. `타이밍 맞춰 숙이면 패링!`을 함께 보여 준다. 실제 coarse pointer만 모바일 안내를 표시하며 화면 너비로 PC 키 안내를 잘못 숨기지 않는다.

기존 키/터치/시작 버튼 한 번으로 기존 1.25초 배경 전환이 진행된다. 안내는 0.3초에 사라지고 배경 스크롤·한성대 fade-in과 캐릭터 애니메이션이 이어진다. 닉네임 폼 입력은 시작에 사용하지 않는다. 시작용 아래 키/터치는 점프나 패링으로 이어지지 않는다. `run-start`는 기존 start 입력 시점, 엔진 생존시간/점수·장애물 이동은 기존 playing 진입 시점이다. ready 대기와 transition을 생존 점수에 넣지 않는다. 재시작은 기존처럼 인트로를 반복하지 않는다.

## 실제 로컬 검사

| 검사 | 결과 / 범위 |
| --- | --- |
| Node 웹 전체 | **214/214 PASS**, 실패/생략 0. 오디오 32개 포함, 기존 패링/계절/저장/닉네임/오프라인 회귀 |
| 릴리스 계약 | **8/8 PASS**, 정적 호환 검사 PASS. Windows sandbox 임시폴더 거부는 권한 있는 검사 프로세스로 재실행해 해결 |
| 실제 PostgreSQL18.7 + FastAPI | **52/52 PASS**(실제 DB41+경계/단위11), 구/신 버전·소유권·시간/점수/속도 거부·경로 고정·오프라인 제외·재시도/동시성 |
| 실제 JS/HTTP | **6/6 PASS**, 두 버전·ACK 유실·재접속·미지원 원본 보존 |
| Edge/Chrome 네이티브 오디오·PC/모바일 모사 | **각14/14 PASS**. 6 MP3 실제 디코딩/MIME, 4 루프 시작/페이드종료, 실제 7초 이상 반복 경계, 일시정지/음소거/탭/빙판/죽음/재시작·320/390/700px 안내·실패 시 자연 충돌/기록 저장 |
| 기존 Edge 패링 회귀 | **18/18 PASS**, 실제 마스크·20점·랜덤 비행/회전·중복/사망 Canvas 보존·모바일 아래 스와이프 |
| 기존 인트로/행동음 네이티브 회귀 | **27/27 PASS**(Chrome PC·Edge PC·Chrome 모바일 모사 각9). 실제 타이틀 playhead/루프·autoplay·점프/기록/충돌음·음소거/재시작·저장 보존. API는 모의이며 운영 요청0 |
| 실제 로컬 서버 모드 브라우저 | **2/2 PASS**, PC 자연 충돌과 모바일 터치/스와이프 패링·새 닉네임 UUID. 실제 HTTP 응답 및 직접 SQL **2행 일치**, 과거 UUID 기록/이름 보존 |
| 공개 파일 비교 계획 | dry-run non-audio113개·로컬 오디오11개 PASS. 공개 음원 다운로드 비교 없음 |
| Pygame 원본 회귀 | **146/146 PASS**, 임시 점수 파일 사용. desktop_prototype/·image/·txt/·기존 tests/의 제품/자산 diff 0 |
| CSV 분석 계약 회귀 | **14/14 PASS**, 합성/임시 CSV만 사용. 운영 원시 CSV 추출/수정 없음 |

최종 SQL/브라우저 근거는 Git 제외 `output/parry-api-compat-c022ce501a374ca88e10294f78de050f/`, 네이티브 브라우저는 `output/audio-intro/{edge-native,chrome-native,parry-regression}/`다. 새 임시 클러스터·공개 모드 API·별도 로컬 API만 시작하고 종료했다. 기존 `%LOCALAPPDATA%/JumpBugi` 개발 DB/자격 설정은 읽거나 변경하지 않았다. 실행 파일만 재사용한다.

기존 패링 브라우저 검사의 실패 시나리오는 650ms 재사용 제한이 끝나기 전에 다시 눌러 기본 숙임으로 들어갈 수 있었다. 실제 게임 시간의 cooldown 종료를 기다리도록 검사만 고쳤다. 제품의 250ms·650ms/프레임 정책을 바꾸지 않았다. 네이티브 실패 저장 검사는 같은 격리 프로필의 이전 결과 수를 기준으로 증가량을 비교하도록 고쳤다.

기존 `verify_audio_ui.mjs`도 이번 네이티브 디코딩9개와 패링 capability 확인 요청을 아는 모의 health 응답으로 갱신했다. 실제 운영 capability를 추가하거나 미지원 차단을 우회한 변경이 아니다. 최종 근거는 Git 제외 `web/.qa/audio-ui/1798507256122-25112/report.json`이다.

Pygame/CSV 검사는 Windows sandbox의 임시폴더 접근 오류로 최초 검사에 실패해 해당 검사 프로세스만 종료한 뒤 권한이 있는 검사 프로세스에서 재실행했다. 최종 Pygame146개(341.369초)와 CSV14개(2.217초)가 모두 PASS이며 원본 코드/실제 점수/운영 데이터는 수정하지 않았다. 근거는 `output/audio-intro/desktop-tests-final.txt`·`csv-tests-final.txt`다.

자동 검사는 실제 입력·오디오 그래프/파형과 합성 visibility 이벤트를 관찰한다. **사람 청취·실물 모바일/Safari·물리 NIC 차단·장시간 조작감·운영 DB 자체에 QA를 쓰는 검사는 미실행**이다. 실제 공식 웹 배포는 아래 검증을 완료했고, PostgreSQL18/16 차이도 실제16.16 복원본에서 확인했다.

## 적용 전 운영 읽기 전용 확인과 변경 근거

2026-12-29 10:09 KST 운영 상태를 조회하고 10:25 KST 7개 객체의 읽기 전용 보존 기준을 추가 확인했다. API health는 정상·DB ok·API0.2.0이지만 `offline_analysis_v1`만 광고한다. `parry_scoring_v1`/지원 게임 목록이 없으며 공개 Pages manifest는 기존 `9699da73c124f410d2d09540c5480946f28896c0 / 20261227-seasonal-preview-1 / 게임0.1.0`이다. 따라서 새 웹을 먼저 배포할 수 없다.

실제 systemd WorkingDirectory는 `/opt/jumpbugi-beta/20261128T202406Z_954c603602eb483c8c2890e0e842c9b0`이다. 운영 `server/main.py`는 공식 origin/main과 LF SHA256 `9b1dfeb17466c9a34aad5686bc0e24e4abafa075a9688b527091d15f03d42488`로 일치한다. 후보는 `a6da980ca7d25ffdc9be82c34264413918fddc8ffce7471fd0231a853aa196de`다. schema는 세 곳 모두 `f5a10a8946a3745a3e331482ba5414251d715fd42e2273e5950c025c477c3b59`로 동일하다.

필요한 서버 차이는 이미 개발 브랜치에 있는 `server/main.py`의 23줄 diff다. `GAME_BONUS_LIMITS`는 구게임0.1.0:10·신게임0.2.0:20을 분리하고 health는 실제 지원 버전/패링 capability를 광고한다. 미등록 버전/기존 시간·속도·소유권·시작/중복/최초경로 검사는 유지한다. 음원/안내를 위한 API 필드·DDL·마이그레이션·권한 변경은 없다. [기존 호환 분석](PARRY_API_COMPATIBILITY_2026-12-29.md)의 보호 경계와 일치한다. 서버의 집계 검사만으로 실제 플레이 진위를 완전히 증명하지 못하는 한계도 유지한다.

운영 조회는 players56·runs321·자격54·시작323행이다. `play_analysis`는 총342행=공식321(검증143/legacy178)+미검증21, eligibility 불일치0이다. 조회 계정의 SELECT/권한 확인과 금지9개 EXPLAIN이 모두 PASS였으며 DML을 실행하지 않았다. 원시 행·UUID·자격/해시·DSN은 문서/Git에 포함하지 않았다.

`audit_service_release.py`의 읽기 전용 보존 지문에 존재하는 분석 객체3개를 추가했다. 10:25 KST `offline_analysis_runs`21·`run_ingest_registry`168·`play_analysis`342행, 7개 객체의 동일 READ ONLY snapshot과 비공개 행 지문을 확보했다. 원시 행·지문은 Git 제외 보고서에만 보관한다. 선택 객체가 없는 과거 서버에서도 기존4개 조회는 유지한다.

Nginx·FastAPI·PostgreSQL16·SSH·vnStat은 active이고 guard/monitor/백업/갱신 timer가 active다. Nginx 설정 검사 정상, 기존 본문4KiB·연결10·요청 한도를 유지한다. 월TX 약2.917GB, 계측 약36초 전, 경고5GB/차단10GB이며 latch는 없다. 여유 공간 약45.6GB다. 현재 guard의 import가 예전 모의 실행 도구의 허용 목록과 달라 해당 **운영 소스 오프라인 실행 검사는 미실행**이다. 읽기 전용 AST/상태 확인을 guard 동작 전체 검증으로 확대하지 않는다.

최근 관리 백업은 `jumpbugi-20261228T190001Z-449068b1bee24b8992a0a985ff1453f2.dump`, 관리본7쌍이다. SHA256/manifest의 무결성 표식은 일치한다. **이번 읽기 전용 단계에서 새 백업 생성·실제 복원 검사는 하지 않았다.** 최신 외부 사본과 OCI 콘솔 Budget/Quota·실제 청구/무료 적용은 도구상 확인하지 못했다. 운영자는 기존 OCI 콘솔의 비용/사용량·Budget·Quota 및 최신 비공개 외부 백업 사본을 확인해야 한다. 트래픽 guard가 OCI 전체 비용의 절대 상한을 보장하지 않는다.

## 승인 후 운영 API 적용 결과 — 2026-12-29 10:40 KST

**10:40:33 KST 운영 한 파일 적용/앱 재시작 성공, 10:42:57 KST 읽기 전용 재점검 PASS**다. 실제 PostgreSQL은 **16.16 / server_version_num160016**이다. 적용 전 source/schema/보호 기준은 그대로였고 최신 백업/격리 검사 이후 적용했다. 운영 랭킹/분석에 QA 결과를 쓰지 않았다.

| 실행 단계 | 실제 결과 |
| --- | --- |
| 최신 비공개 백업 | `verified-20261229T013047Z-1a54533e96f34a329a77e22b2dd8085c`에 config28,339 bytes·custom dump59,106 bytes, root0700/파일0600. SHA256/동일 snapshot 6개 테이블 행 수 일치 |
| 첫 독립 복원 | `jumpbugi_restore_check_681cf727f11846198e709fa6cf5a05d9`에 복원/검증 후 OID 확인·삭제. 운영 데이터/서비스 PID 그대로 |
| PG16 호환 clone | 별도 `jumpbugi_parry_clone_<UUID>`에 기존 소유권/ACL을 포함해 복원. 운영과 같은 앱 venv에서 서버 **52/52 PASS**, 생략0. 구/신 버전·권한/소유권·경로 고정·중복·오프라인 제외·범위/시간 거부 포함 |
| 실제 JS→SSH→격리 API | **6/6 PASS**, 최신 전송 모듈·실제 HTTP·PG16 사용. ACK 유실·구/신 오프라인·지원 상실/복구·원본 보존 |
| 실제 브라우저→격리 API | **PC 자연 충돌/모바일 터치·스와이프 패링 2/2 PASS**, 실제 요청/새 닉네임 UUID·과거 소유권 확인. 웹 에셋은 PC 파일, API만 SSH loopback으로 clone에 전달. 적용 직전 해당2행의 UUID/이름/점수/버전/기기를 직접 SQL 대조 |
| 도구 안전 경계 | **8/8 PASS**. 후보 source/schema hash와 파일 목록 제한·clone 이름/OID·PID 재사용 거부·stdin 코드 검증 |
| 운영 적용 | 실제 기존 WorkingDirectory의 `server/main.py`만 원자 교체. 후보 소스는 Git `1f8b1f814359429f7f55ebbec4a26d3864c8ae9b`의 파일과 동일 LF SHA256 `a6da980c…`. 실행 도구는 `88f756e17fa4a98ce3c4d17fe6c453f942d92729` |
| 재시작 | `jumpbugi.service` PID721658→821206만 변경. Nginx·PostgreSQL·SSH PID 유지, 서비스 User/Group/WorkingDirectory 유지 |
| 데이터/권한 | 7개 객체의 기존 행 지문 **모두 동일**, 역할/멤버십·DB/schema/객체 ACL 동일. players56·runs321·자격54·시작323·미검증21·registry168·view342 그대로 |
| 보호 정책 | 기존26경로 내용·소유자/권한 동일. Nginx/방화벽/env·guard/monitor·백업/갱신 timer·유료 자원 변경0 |
| 공개 HTTPS | TLS 검증을 유지한 health200·DB ok·API0.2.0·지원게임0.1.0/0.2.0·offline/parry capability 확인. 허용 Origin 랭킹 GET 정상, 타 Origin 거부 확인 |
| 조회 역할 | 기존 `jumpbugi_analytics_ro` SELECT/금지9개 EXPLAIN 재검사 PASS. 운영 DML 실행0 |
| 정리 | clone API의 PID/start/cwd와 DB OID를 확인해 종료/삭제. SSH forward·전용 Edge 종료. 승인된 백업·소스 대응·검증 로그는 유지 |

운영 `schema.sql`과 권한을 바꾸는 새 마이그레이션/GRANT는 적용하지 않았다. 앱의 **기존 기동 시 idempotent schema 초기화**는 원래 코드대로 실행되므로 '운영에서 DDL 문장이 전혀 실행되지 않았다'는 뜻은 아니다. 객체의 기존 행·스키마 소스·ACL 보존을 실제 대조했다. 앱 의존성·서비스 설정도 변경하지 않았다.

직전 운영 source는 위 백업의 `parry-source-preimage/main.py`, Git/WorkingDirectory/hash 대응은 `release.json`, 비공개 행/ACL 대조는 `parry-preservation.json`, 실행 결과는 `parry-apply-<UUID>.json`에 보관한다. root 전용 자료의 내용은 공개/Git로 복사하지 않았다. 로컬 근거는 Git 제외 `output/audio-intro/production-20261229/{before,backup,stage,javascript-http,apply,cleanup,after,reader-after}.json`과 `browser/report.json`이다.

최초 clone 브라우저 검사에서 화면/타이틀 미디어 취소 후 늦은 CDP fulfillment가 `Invalid InterceptionId`를 내는 도구 오류가 있었다. 정상 취소를 별도 집계(최종1회)하고 실제 API/스크립트 오류는 계속 실패로 취급하도록 수정했다. 재검사2개는 오류/외부 요청0이며, 재실행용 새 닉네임도 매번 구분한다. 제품 코드/보호를 완화하지 않았다.

기존 공개 웹의 실제 사용자 결과를 새로 생성하는 운영 QA는 하지 않았다. **기존0.1.0 저장 계약의 실제PG16 clone 통과 + 운영 지원 정보/랭킹 읽기 정상**을 근거로 하며, 이를 운영 실플레이·SQL 쓰기 검증으로 확대하지 않는다. 최신 서버 밖 백업 사본과 OCI 콘솔 Budget/Quota·청구/무료 적용은 여전히 미확인이다. 사람 청취·실물 기기 확인도 별개다.

## 공식 웹 배포 및 실제 공개 파일 검증 — 2026-12-29 11:22 KST

85% 결과를 보고한 뒤 사용자가 공식 main/Pages 단계를 승인했다. 기존 원격 main `aaa79e56a85c0296e707836a39ffdcd580bcee8b`가 승인된 `bffca0488de87156bddba9da04e553c35d480ae6`의 ancestor이고 운영 API의 패링 지원이 정상임을 확인했다. 로컬 main도 `--ff-only`로 반영해 공식 main에 Push했으며 강제 Push는 없었다.

[Actions 52432350795](https://github.com/gusdnrdl11/jumpbugi/actions/runs/52432350795)의 **verify·deploy 모두 success**다. CI의 웹214/214·공개 경계9/9·릴리스8/8 및 release/API 계약 검사가 통과했다. CI가 생성한 실제 `deployment.json`은 bffca04·`20261229-audio-intro-1`·게임/API0.2.0과 일치한다. 공식 URL은 **https://gusdnrdl11.github.io/jumpbugi/**다.

| 배포 후 실제 검사 | 결과 / 정확한 범위 |
| --- | --- |
| 공개 정적 파일 | **114/114 PASS**. JS·CSS·이미지·release·deployment manifest를 로컬 Git 후보와 비교, 텍스트 LF 정규화. MP3/WAV 등 오디오 본문 비교/다운로드0 |
| 공개 음원 메타데이터 | **HEAD11/11 PASS**. 6개 새 MP3를 포함한 기존 음원의 MIME·Content-Length·캐시/ETag 확인. 새 MP3 합계248,732 bytes. 구 `parry.wav`는 HEAD404로 웹 제외 확인. 응답 본문0 bytes |
| 공개 화면/인트로·행동음 | **27/27 PASS**: Chrome PC·Edge PC·Chrome 모바일 모사 각9. 실제 공개 non-audio 정적 요청1009개, API는 모의, MP3/WAV는 허용된 PC 원본으로 fulfillment. 네이티브 타이틀/점프/기록/충돌음·음소거/재시작·결과 보존 확인 |
| 공개 계절/인트로 | **14/14 PASS**: 실제 공개 코드의 기록 없는 연습 모드. 4 ACTIVE 날씨 루프/페이드·빙판 재접촉·일시정지/탭/음소거/사망/재시작·320/390/700px 안내·음원 실패 시 연습 플레이 지속. 음원은 로컬 원본, 실제 API 호출0, 스크립트 오류/차단0 |
| 공개 코드→Oracle PG16 clone | 새 복원본의 서버52/52·실제JS/SSH/HTTP6/6 재검사 후 **실제 공개 PC/모바일 브라우저2/2 PASS**. 공개 정적 요청116개, API만 SSH로 격리 clone에 전달. 음원 원격 요청0 |
| 직접 SQL 교차 검증 | 위2개 결과의 **모든 제출 필드(시각 포함)와 verified_online/ranking_eligible=true 일치**. read-only SQL 확인 후 자기 clone API/PID·DB/OID를 확인해 종료/삭제 |
| 운영 보존 | 11:28 KST 전후7객체의 모든 행 지문·26보호 경로 동일. players56/runs321/자격54/시작323/미검증21/registry168/view342. 앱·Nginx·PG·SSH PID 모두 그대로. 조회 역할과 금지9개 계획 PASS |

브라우저 검사는 실제 공개 JS/이미지와 실제 PostgreSQL16.16을 사용하지만, **QA 결과는 운영 랭킹/분석에 쓰지 않았다**. 공개 API HTTPS health·허용 Origin 랭킹 GET은 별도로 정상 확인했고, 유효 저장/SQL 검사는 명시한 격리 경로다. 실제 사용자처럼 운영 DB에 새 적격 기록을 만든 검사로 확대하지 않는다.

이 단계의 최신 backup은 `/var/backups/jumpbugi/verified-20261229T022245Z-3680fb8f9de74116a48f6ed6f80bb103`이다. config/custom dump 무결성·독립 복원/제거가 PASS이고 dump59,106 bytes·6개 테이블 행 수가 일치했다. clone은 기존 소유권/ACL까지 복원해 검사했다. 운영 서비스·배포 source·DB schema/역할·Nginx·방화벽·백업/비용 정책 변경은 없었다. 서버 밖 최신 사본/OCI 콘솔 상태는 계속 미확인이다.

GitHub artifact `18107402204`의 `size_in_bytes=24,392,270`, digest `sha256:15d78678c99d93056c390a021988bc908bb5166e2d668310e7b4cee4d0900ab9`는 **메타데이터 조회** 근거다. ZIP/오디오 본문은 받지 않았다. 모든 실제 음악/효과음 청취 대신 네이티브 재생/파형/이벤트를 검사했으며 사람 청취는 미확인이다.

배포 후 비교·Actions·HEAD·clone/SQL 근거는 Git 제외 `output/audio-intro/pages-20261229/`와 `web/.qa/audio-ui/1798511026048-32776/report.json`에 있다. `verify_audio_ui.mjs`·`verify_audio_intro_ui.mjs`·`verify_audio_server_ui.mjs`는 공개 모드에서도 오디오를 로컬로만 처리하도록 명시했고, clone 정리 전에 모든 결과 필드/분석 자격을 읽기 전용 SQL로 대조하는 검증도 도구에 보존했다. 후속 도구/문서 커밋은 실행 게임 코드·워크플로를 바꾸지 않으며 배포 SHA와 별도다.

## 완료한 승인 순서와 복구 기준

아래1~5는 각각 보고/승인을 거쳐 완료했다.6은 문제가 생길 때의 복구 기준으로 유지한다. 기존 registry-aware API를 보존하고 DB를 통째로 되감지 않는다.

1. **운영 API 적용 승인**을 받은 뒤 기존 관리 백업 방식으로 최신 custom dump/검증 근거를 갱신한다. 별도 UUID 복원 DB에서 무결성·행/뷰·기존 ACL·구/신 계약을 확인하고 그 테스트 대상만 정리한다. 운영 DB를 restore/drop/reset하지 않는다. 원시 QA 기록을 운영 랭킹/분석에 쓰지 않고 새 복원 DB+loopback 격리 API에서 검사한다.
2. 서비스 WorkingDirectory·운영 소스 hash·보호파일/서비스 PID·현재 데이터 보존 기준을 다시 확인한다. 직전 운영 코드와 비밀이 아닌 후보 소스/정확한 Git SHA의 대응을 root 전용 백업/릴리스 기록에 남긴다. 실제 기준점이 달라지면 적용 전에 차이를 보고한다.
3. 검증된 **`server/main.py` 한 파일만** 기존 배포 위치에 원자적으로 적용하고 기존 systemd `jumpbugi.service`만 재시작한다. DB/schema/역할·권한·Nginx·방화벽·env·백업·과금 정책/타이머를 변경하지 않는다. 새 유료 자원은 없다. 앱 재시작 동안 짧은 API 중단 가능성이 있다. 유효 결과 원본은 브라우저 대기열에 보존된다.
4. 공개 HTTPS health의 두 게임 버전/패링 capability, DB 연결·기존 서비스/보호·행/뷰·조회 권한 보존을 확인하고 결과를 보고한다. 저장을 수반하는 실운영 QA는 새로 승인된 격리 방식 외에는 하지 않는다.
5. API 결과를 보고한 뒤 **공식 main Push/웹 자동 배포는 별도 승인**을 받는다. main은 개발 브랜치와의 ancestor 관계를 다시 확인해 안전하게 반영한다. 튜터링은 추가 Push하지 않고 기존 자동 배포 비활성 정책을 유지한다. Actions·배포 manifest SHA·공개 JS/이미지 일치와 새 음원은 HTTP HEAD의 MIME/길이/캐시로 확인한다. 보호 음원 자체는 외부에서 다운로드해 비교하지 않는다.
6. API 적용 실패 시 새 웹을 보류한다. 직전 registry-aware 서버 코드를 복구하고 `jumpbugi`만 재시작하며, DB 전체 되감기나 registry를 모르는 구형 서버로의 복귀는 하지 않는다. 웹 배포 후 실패도 기존 데이터/미전송 원본을 보존한 호환 릴리스 복구로 처리한다.

## 현재 PC 재현

일반 정적 모드는 프로젝트 루트에서 `python -B web/serve.py --port 8032` 후 `http://127.0.0.1:8032/`로 연다. 오디오/계절 연습은 `?seasonDebug=1`이며 기록을 남기지 않는다. 기존 PC의 DB 설정이 있는 환경은 서버 의존성이 설치된 Python으로 `python -B server/local.py run --port 8000` 후 `http://127.0.0.1:8000/?server=1`을 사용한다. 포트가 겹치면 정적 서버 포트를 바꾸고 기존 프로세스/DB를 강제 종료하지 않는다. 다른 PC의 최초 설치는 [BACKEND](BACKEND.md)의 가상환경/`server/local.py setup` 절차를 따른다. 운영 연결정보를 복사하지 않는다.

격리 전체 SQL/HTTP 검사는 기존 서버 venv로 `python -B tools/verify_parry_api_compat.py`를 실행한다. 전용 격리 브라우저 CDP가 있으면 `--browser-cdp http://127.0.0.1:<포트>`를 추가해 실제 로컬 서버 브라우저/SQL 대조도 실행한다. 네이티브 오디오는 `node tools/verify_audio_intro_ui.mjs --base http://127.0.0.1:8032 --cdp http://127.0.0.1:<포트> --out output/audio-intro/<새 검사>`다. autoplay 정책 우회·개인 브라우저 프로필 사용은 하지 않는다.

## Git 및 재개 지점

기능/검증/문서42개는 **`a5a120dc245e78423376bf0c469cd04db09ca815` — 계절 이벤트 효과음 및 인트로 조작 안내 개선**으로 커밋하고 [공식 개발 브랜치](https://github.com/gusdnrdl11/jumpbugi/tree/dev/parry-refinement-api-compat-20261229)에 Push했다. 원격 ref와 같은 SHA를 확인했다. 이 결과와 한글 보존 원본을 포함한 빌드 크기를 정정하는 후속 문서 커밋은 기능 SHA와 구분하며, 최신 HEAD는 실제 `git log`/원격 ref를 따른다.

운영 후속은 도구 준비 `1f8b1f814359429f7f55ebbec4a26d3864c8ae9b`·도구 보완 `88f756e17fa4a98ce3c4d17fe6c453f942d92729`·운영 결과 `bffca04`로 개발 브랜치에 보존했다. 운영 main.py는1f8b1f8과 배포 bffca04에 있는 파일과 동일하다. 이후 웹 승인으로 bffca04를 공식 main/Pages에 반영했다. 결과 기록용 후속 문서/검사 도구 HEAD는 별도로 구분하며 튜터링은 갱신하지 않는다.

| 최종 확인 | 결과 |
| --- | --- |
| 공식 개발 브랜치 | bffca04(API 결과 단계) 보존. 기능 a5a120d 포함 |
| 공식 main | 승인된 bffca04 fast-forward/Push 성공. 결과 후속 문서 HEAD는 실제 Git 값으로 구분 |
| 튜터링 개발/main | 개발 `b1c4e47e7911a80b453774963d7753409dc1efe1`, main `71a25ce9441198ea9a663b3d5e55bd69134998f7` 그대로. 추가 Push 없음 |
| 공식 Actions | bffca04 push의52432350795 verify/deploy success. 후속 문서/검사 도구는 트리거 경로 밖이며 추가 실행 여부를 최종 조회 |
| 공개 Pages/API | 웹0.5.0·bffca04 manifest 확인. API 두 게임/offline·parry 지원, 원격 음원 본문 다운로드0 |
| 튜터링 Actions 조회 | 이번 비인증 GitHub workflow GET은404여서 현재 비활성 상태를 새로 확정하지 못함. 이전 비활성 확인 이력/공식 저장소만 배포하는 workflow 조건을 유지하며 설정 변경0 |
| 코드/자산 보존 | 구 WAV는 Git에서100% rename으로 확인. Pygame/기존 이미지·실제 점수·schema diff0. 비밀 키 블록/비밀번호 URL·민감 확장자 검사0건 |
| 정리 | 이번 임시 PostgreSQL/공개·로컬 API·전용 정적 서버·Edge/Chrome 종료. QA·지문·로그·임시DB/CSV는 Git 제외. 권한 있는 최종 전체 git status에서 변경/미추적0 확인 |

운영 API와 공식 웹의 기술 배포·자동 검증을 완료했고 동일 게임 규칙/소스 대응을 확인했다. 현재 PC 제품 소스와 운영에만 존재하는 임의 수정은 없으며 결과/검사 도구는 Git에 보존한다. 남은 확인은 사람 청취·실물 모바일/Safari·장시간 감각·물리 NIC·OCI 콘솔/최신 외부 백업이다. 새 데스크톱 파생판/Raspberry Pi 이식은 시작하지 않았다.
