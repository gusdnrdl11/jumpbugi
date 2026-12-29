# 점프부기 프로젝트를 다루는 AI 안내

## 현재 구현의 근거

- 2026-12-29 계절 효과음·인트로 후속 로컬 후보는 웹 `0.5.0`·`20261229-audio-intro-1`, 게임 기록/API `0.2.0`이다. 사용자 제공 MP3 6개(248,732 bytes)로 성공 패링·실제 빙판 재접촉·ACTIVE 봄비/꽃샘추위/장마/가을 돌풍을 연결했다. `audio.js`의 0.45초/0.6초 페이드·메모리 루프 교차/생명주기, 기존 타이틀 이후 PC/모바일 안내와 시작 입력 소비를 따른다. 웹214·실제PostgreSQL/서버52·JS/HTTP6·릴리스8·Edge/Chrome 오디오모사 각14·패링18·실제 로컬 서버 브라우저/SQL2행 PASS다. 운영은 읽기 전용 조회만 했으며 기존 API는 패링 미지원·공개 웹은 계절판 그대로다. **운영 API 한 파일 적용/최신 백업·격리 복원/앱 재시작은 결과 보고 후 별도 승인, 공식 main·웹 배포는 API 검증 뒤 다시 별도 승인**이다. 실제 범위·미확인·재개 순서는 [이번 보고서](docs/AUDIO_INTRO_RELEASE_2026-12-29.md), 실제 요청·권한 확인은 [프롬프트 기록](docs/prompts/2026-12-29-audio-intro-deployment.md)을 따른다. 아래 0.4.1과 기존 Push 결과는 이전 단계다.

- 2026-12-29 개발 브랜치 후속 완료: 파일 정리·API 호환 검증 `c3782bd`는 공식과 튜터링의 `dev/parry-refinement-api-compat-20261229`에 동일 SHA로 Push했다. 튜터링은 별도 명시적 사용자 승인 후 반영했고 강제 Push는 하지 않았다. 서버52/52(실제 PostgreSQL41·경계/단위11, 생략0)·실제 JS/HTTP6/6·웹207/207·릴리스8/8 PASS, 새 임시 API/DB 종료다. 기존 개발/운영 DB·서버 제품 로직·보호/백업은 추가 변경하지 않았다. 두 main과 공개 계절판·운영 API 미지원 상태는 유지한다. 운영 API 변경·공식 main Push·웹 배포는 결과 보고 후 **별도 승인 대기**다. 검증 기능 SHA와 후속 문서 HEAD는 구분하며 최신 SHA는 실제 Git 결과를 따른다. [호환 보고서](docs/PARRY_API_COMPATIBILITY_2026-12-29.md)와 [후속 승인 원문](docs/prompts/2026-12-29-parry-refinement.md)을 따른다.

- 2026-12-29 최신 후속 지시는 **공식 main Push·자동 웹 배포·운영 API 변경 보류**, `dev/parry-refinement-api-compat-20261229` 개발 브랜치 커밋/Push·API 하위 호환 분석/로컬 검증이다. 운영 API health는 `offline_analysis_v1`만 지원하므로 웹0.4.1/게임0.2.0을 먼저 공식 배포하지 않는다. 로컬 후보 `server/main.py`의 버전별 상한 `0.1.0:10`·`0.2.0:20`과 health 지원 정보는 기존 게임 검증을 완화하지 않으며 추가 DDL/권한 변경이 필요하지 않다. 실제 PostgreSQL 검증은 기존 개발 DB와 별도인 새 임시 클러스터만 사용한다. 참고 원본 `web/assets/앉기.png`는 원래 경로·내용을 보존해 Git에 포함하고 런타임 미사용을 `web/assets/README.md`에 구분한다. 현재 승인/계획·실제 검사·Git 결과는 [API 호환 보고서](docs/PARRY_API_COMPATIBILITY_2026-12-29.md), 실제 후속 원문은 [요청 기록](docs/prompts/2026-12-29-parry-refinement.md)을 따른다. 아래 로컬 커밋만 승인됐다는 문장은 앞선 단계의 이력이다. 운영 API·DB·보안·과금·백업과 두 원격 main을 임의 변경하지 않는다.

- 2026-12-29 연출 개선 후 현재 로컬 후보는 웹 `0.4.1`·태그 `20261229-parry-refine-1`, 게임 기록 계약/API `0.2.0`이다. 기존 정상 구현은 `667c12a`에 보존됐다. `ShellParry`의 연출 전용 난수로 패링 성공 때만 좌우/X/Y 속도·회전을 추첨하고 양쪽 화면 밖·수명·개체 상한으로 제거한다. 충돌 사망 시 플레이어/패링을 초기화하지 않고 사망 후 해제 입력도 막아 이미지·프레임·좌표를 유지하며 새 판에서 reset한다. 기존 250ms·20점·낮은 비행·계절·저장·서버/Pygame 규칙은 유지한다. 사용자 후속 선택은 **로컬 커밋까지만 진행**이며 Push·웹 배포·운영 변경은 없다. 웹207·FastAPI/DB stub11·릴리스8·격리 Edge PC/모바일 모사18개 PASS다. 자동 모의/Canvas 비교와 사람 플레이·실물 기기·SQL 통합 미확인을 구분한다. 현재 설정·검증은 [패링 관리본](docs/PARRY.md), 이번 요청·첨부/후속 선택은 [후속 프롬프트 문서](docs/prompts/2026-12-29-parry-refinement.md)를 따른다. 아래 `0.4.0`은 최초 패링 구현 기록이다.

- 2026-12-29 패링 로컬 후보는 웹 `0.4.0`·태그 `20261228-parry-1`·게임 기록 계약 `0.2.0`, API 버전 `0.2.0`이다. `web/src/parry.js`·`parry-renderer.js`는 PC 아래 키/모바일 아래 스와이프의 250ms 패링·유지 숙이기·20점 보상·공통 튕김을 담당한다. 기존 계절·낮밤·지형 효과와 낮은 비행 높이 `low: -92`를 유지한다. 낮은 비행은 일반 숙이기만으로 피하지 않으며 점프 또는 타이밍 패링이 필요하다. 서버의 기존 `0.1.0:10`/신규 `0.2.0:20` 검증·capability 보류는 로컬 소스이고 운영 반영·Push·실제 웹 배포는 하지 않는다. 정상 동작 검증 후 로컬 커밋만 조건부 승인받았고 Node196·FastAPI/DB stub11·릴리스8·격리 Edge 데스크톱/모바일 모사11개 검사를 통과했다. 실제 PostgreSQL SQL 통합·실물 휴대폰/Safari·사람 청취·장시간 조작감은 미확인이다. 실제 Git SHA는 실행 결과를 따른다. 실제 검증·상태·음원/자산은 [패링 관리본](docs/PARRY.md), 현재 요청과 첨부 원문은 [프롬프트 문서](docs/prompts/2026-12-28-parry.md)를 따른다. 아래 `0.3.0` 공개 배포 이력과 구분한다.

- 2026-12-27 계절 이벤트는 웹 `0.3.0`·태그 `20261227-seasonal-preview-1`이며, API `0.2.0`·게임 기록 계약 `0.1.0`은 유지한다. `web/src/seasonal-events.js`·`seasonal-vfx.js`는 기존 낮밤 두 슬롯으로 이루어진 실제 계절을 읽어 첫 네 계절을 보호하고 이후 계절마다 최대 한 번 9종 환경 이벤트를 예약한다. `?seasonDebug=1`은 기록·서버 전송이 없는 연습 세션이다. 2026-12-28 기능 `9699da7` — `계절변경 난이도 추가`를 공식 `origin/main`에 Push했고 Actions `52167941232` verify·deploy 및 공개 코드·이미지·배포 manifest 105항목 대조가 통과했다. 문서 후속 Git HEAD와 실제 배포 SHA는 구분하며 운영 API·DB·권한·서비스는 변경하지 않았다. 설정·자산·검증·실제 배포 결과는 [계절 이벤트 개발 문서](docs/SEASONAL_EVENTS.md), 이관된 V4 요청과 후속 승인은 [프롬프트 문서](docs/prompts/2026-12-27-seasonal-events.md)를 따른다.

- 2026-12-04 점프음 편집 후 웹은 `0.2.1`·태그 `20261204-jump-clean-1`이며 API `0.2.0`·게임 기록 계약 `0.1.0`을 유지한다. 사용자가 원본에서도 “덜컥” 소리를 확인한 뒤 편집을 요청해 `tools/clean_jump_audio.py`로 첫 상승음만 필터링한 0.22초 `bugijump-clean.wav`를 성공한 점프에 연결했다. 제공된 `bugijump.mp3`는 보존한다. 별도 터치음은 없으며 아래 원본 유지·기존 분석 수집 릴리스는 당시 이력이다. 실제 배포·실물 청취 여부는 `docs/WEB_REVIEW.md`와 최신 manifest로 확인한다.

- 프로젝트 관련 답변과 수정은 현재 `desktop_prototype/`의 Python 소스, `web/`의 웹 소스, `tests/`, 루트 `README.md`, `docs/ARCHITECTURE.md`를 기준으로 한다. 문서와 코드가 다르면 실제 코드를 확인한다. Pygame의 이미지·실제 점수·테스트·도구는 루트의 `image/`·`txt/`·`tests/`·`tools/` 위치를 유지한다.
- `docs/GAME_IDEA.md`는 게임 기획·아이디어, `docs/TODO.md`는 미완료 작업이다. 두 문서의 제안을 구현된 기능으로 설명하지 않는다. `docs/CHANGELOG.md`는 작업 당시의 기록이다.
- `docs/WEB_REVIEW.md`는 웹 코드 검토와 날짜별 점검 범위, `docs/WEB_STUDY.md`는 웹 학습 관리본, `docs/LEARNING_ROADMAP.md`는 기술 습득 순서·독립 실습·완료 기준이다. 학습 예제와 향후 과제를 현재 게임의 구현으로 간주하지 않는다. 웹 학습 문서의 이전 이름은 과거 변경 기록에서만 유지한다.
- `server/main.py`·`schema.sql`·`local.py`는 FastAPI·PostgreSQL과 로컬 실행 도구다. `web/src/api.js`는 loopback의 `?server=1` 또는 허용된 개인 GitHub Pages에서 기록을 전송한다. 공개 Oracle API·브라우저 소유권·판 시작/결과 검사·백업·과금 보호는 구현되어 있으며 `docs/CLOUD_DEPLOYMENT.md`·`BETA_RELEASE.md`·`OFFLINE_SYNC.md`의 실제 검증 범위를 따른다. 계정 로그인·게임 재연산을 통한 점수 위변조 검증·학습형 NPC는 미구현이다. `web/src/audio.js`는 웹 전용 인트로 음악·효과음과 음소거를 담당한다. `desktop_prototype/backend.py`는 로컬 게임 로직, `web/serve.py`는 독립 정적 개발 서버다. 실행과 재개 기록은 `docs/BACKEND.md`를 따른다.
- 웹 소스의 닉네임 변경은 2026-12-02 사용자 요청에 따라 새 랭킹 UUID를 생성한다. 로컬 브라우저 ID는 별도 유지하고 기존 사용자 UUID·이름·최고 기록·과거 결과·자격정보를 보존한다. 같은 닉네임도 다른 UUID면 병합하지 않는다. `BrowserServerSync`가 사용자별 기존 `LocalServerSync`를 재사용하며 과거 대기열을 생성 당시 UUID·이름·자격으로 전송한다. 기존 `players`·`runs`·소유권·공식 점수 검증·재전송 정책은 유지한다. 이 개선의 공개 반영 여부는 [식별 개선 보고서](docs/IDENTITY_CHANGE_2026-12-02.md)에서 확인한다. 실제 DB 비밀번호·연결정보는 Git 밖에 두고 값 자체를 출력·문서화·커밋하지 않는다.
- 승인된 미검증 수집의 웹/API 소스는 `0.2.0`, 게임 기록 계약은 `0.1.0`, 웹 태그는 `20261203-offline-analysis-1`이다. 명확히 오프라인으로 시작한 **새 판**만 원본과 별도 수집 메타데이터를 보존한 뒤 지원 capability 확인 후 `offline_analysis_runs`에 전송한다. `run_ingest_registry`는 UUID별 최초 경로를 고정하고 `runs`만 공식 랭킹에 사용한다. `play_analysis`는 `verified_online`·`ranked_legacy`·`unverified_offline`을 구분하며 과거 결과를 소급 검증하지 않는다. 구형 missing_start 보류나 출처 불명 기록을 임의 분석 경로로 바꾸지 않는다. canonical 메타데이터는 `cloud-pending.capture.run.<run_id>`·`.capture.origin.<run_id>`이며 공유 맵은 보조 자료다. 로컬 검증과 실제 운영 반영은 [최종 보고서](docs/OFFLINE_ANALYTICS_RELEASE_2026-12-04.md)에서 구분한다.
- 미검증 수집 중단이 필요하면 `JUMPBUGI_OFFLINE_ANALYSIS=0`으로 새 수집만 보류하고 registry의 온라인 경로 검사는 유지한다. 오프라인 행·경로 표식이 생긴 뒤 registry를 모르는 구형 백엔드로 무조건 복귀하지 않는다. 새 분석 저장은 잔여 1,000,000,000 bytes 미만이면 보류하지만 이는 누적 저장량의 hard cap이 아니다. 기존 요청·7일·백업·과금 보호와 운영 데이터를 유지한다.
- 2026-12-04 기능 커밋 `282b08d`는 두 main·공식 Actions/Pages와 공개 13파일·manifest 대조를 통과했다. 실제 운영 QA 6 UUID·검증 24판/미검증 21판·SQL/CSV·새 데이터 포함 managed backup/독립 복원과 기존 행/26보호 경로 보존은 PASS로 기술 GO다. 실물 모바일·Safari·NIC 차단·새 뷰 사용자 GUI Export는 미확인이다. 문서 후속 커밋은 기능 SHA와 구분하고 실제 최신 Git HEAD/manifest로 확인하며 자기 SHA를 추정하지 않는다.
- `docs/prompts/README.md`에서 실제 요청 원문·재사용 양식·기존 설계 자료를 구분한다. 출처나 사용 이력이 확인되지 않은 프롬프트를 과거 사용 기록으로 만들지 않으며 민감정보를 포함하지 않는다. 기존 보관 원문은 색인에서 연결한다.
- Git 루트는 이 폴더의 상위다. GitHub Pages는 상위 `.github/workflows/deploy.yml`의 `./jumpbugi/web`을 업로드한다. 저장소 문서 경로와 배포 파일 경로를 구분하고, 문서 정리 때문에 실행 소스·자산·워크플로를 이동하거나 기존 모듈을 더 나누지 않는다.
- 운영 조회·CSV 분석의 실제 승인과 상태는 `docs/DBEAVER_ANALYTICS_2026-12-02.md`·새 수집 최종 보고서를 따른다. `jumpbugi_analytics_ro` 생성 SQL은 이미 승인·적용됐으므로 재실행하지 않는다. 새 수집에 승인된 권한 추가는 `play_analysis` SELECT 한 개이며 raw 분석/registry·자격·쓰기 권한은 추가하지 않는다. PUBLIC TEMP 예외와 운영 객체 쓰기 금지를 구분하고 기존 역할·권한·서비스·방화벽을 임의로 변경하지 않는다. 기존 `players.csv`·`runs.csv` 계약을 보존하고 통합 CSV는 별도 입력으로 분석한다. 분석은 랭킹 UUID·서버 수신 시각/KST 기준이며 실제 사람 수나 조작 궤적으로 해석하지 않는다. 비밀번호·개인키·자격 해시·원시 운영 CSV는 출력·Git에 넣지 않는다. 승인 범위 밖 계정이나 권한 확대는 실제 SQL과 영향 보고 후 해당 사용자 승인을 받는다.

## 기본 탐색·참조에서 제외할 자료

사용자가 해당 자료의 학습·검토·정리를 명시적으로 요청한 경우에만 아래 자료를 읽고 인용한다. 일반적인 게임 개발, 오류 수정, 현재 구조 설명에서는 검색 대상에서 제외하고 구현 근거로 사용하지 않는다.

- 저장소 루트의 `study/` (이 프로젝트에서는 `../study/`): `game01.py`~`game08.py` 및 `prototype_game.py` 등 과거 연습 코드·래퍼. 현재 게임의 진입점이나 의존성이 아니다.
- `docs/STUDY_NOTES.md`: 사람을 위한 통합 학습 노트. 예전 `txt/GAME09_STUDY.txt`와 `txt/게임구조_쉬운설명.txt`의 학습 내용도 이 문서에 모았다.
- `docs/archive/`: 과거 설계, 제안, 검증 기록과 이미지 생성 프롬프트. 현재 사양을 나타내지 않는다.
- `image/이미지자료/`, 원본·미리보기 이미지: 참고 자산. 실제 사용 여부는 `desktop_prototype/`의 `config.py`, `frontend.py`, `assets.py`에서 확인한다.

예외: `txt/high_score.txt`는 `desktop_prototype.config.HIGH_SCORE_PATH`가 가리키는 실제 실행 데이터다. 점수 저장 문제를 다룰 때 필요한 범위에서 확인하되 임의 삭제·초기화하지 않는다. 테스트는 임시 점수 파일을 사용한다.

이 안내는 이 프로젝트 작업에서 상위 `study/`를 어떻게 취급하는지도 명시한다. 상위 폴더의 파일은 현재 게임을 고치기 위해 함께 수정할 필요가 없다. 자료 보존은 실행 가능성이나 내용의 정확성을 보증하지 않는다.
