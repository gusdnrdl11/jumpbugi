# 점프부기 현재 구조

**최신 공식 웹0.5.0(bffca04):** `GameAudio`가 제공 MP3를 캐시/디코딩하고 실제 ACTIVE 이벤트를 페이드 루프로, `SeasonalEvents.iceContactCount`의 접촉 경계를 단발음으로 관찰한다. 오디오는 물리/추첨/서버 payload를 제어하지 않는다. 기존 splash 다음 ready의 PC/coarse-pointer 안내와 달리는 부기, transition의 안내 fade를 유지한다. 운영 API/공식 웹 배포와 실제 공개파일·격리SQL 검증을 마쳤으며 [최종 구조·실행·검증 범위](AUDIO_INTRO_RELEASE_2026-12-29.md)를 따른다. 아래0.4.1은 이전 기록이다.

**2026-12-29 패링 연출 개선 로컬 후보:** 웹 `0.4.1`·`20261229-parry-refine-1`, 게임 기록 계약/API `0.2.0`이다. `ShellParry.deflect()`가 게임/계절 난수를 소비하지 않는 별도 난수로 좌우 방향·X/Y 속도·회전 방향/속도를 한 번 정하고 `advance()`가 중력·회전을 적분한다. 상승 각도와 최고 높이는 초기 속도로부터 정해진다. 양쪽 화면 경계·수명·최대 개체수로 연출을 정리한다. 기존 `parry-renderer.js`의 원래 장애물 이미지 렌더를 재사용한다. `GameEngine.updateStep()`의 사망 처리에서 패링 상태를 초기화하지 않고 `gameOver`로 갱신을 멈춘다. `setCrouching()`은 사망 후 해제 입력도 거절하므로 `finishRun()`·키 해제·터치 취소·blur가 마지막 이미지를 바꾸지 않는다. 새 판의 `reset()`에서 상태를 초기화한다. 5프레임 250ms·20점·고정 mask·낮은 비행 `low: -92`와 계절·저장·서버 규칙을 유지한다. 최신 후속 지시에 따라 개발 브랜치에서 API 하위 호환을 검증·보존하며 공식 main Push·웹 배포·운영 API/DB 변경은 보류한다. 버전별 서버 diff·격리 SQL/HTTP 검증·승인 후 적용 순서는 [API 호환 보고서](PARRY_API_COMPATIBILITY_2026-12-29.md)를 따른다. 설정·검증·남은 한계는 [패링 관리본](PARRY.md)을 따른다. 아래 계절 버전 `0.3.0`은 기존 공개 배포 이력이다.

**2026-12-28 계절 이벤트 공개 반영:** 웹 `0.3.0`·태그 `20261227-seasonal-preview-1`은 v2의 계절 환경 이벤트 9종을 기존 엔진·루프에 추가한다. 첫 4계절 보호·계절별 무작위 예약·환경 물리·실시간 VFX와 기록 없는 연습 모드를 [별도 관리본](SEASONAL_EVENTS.md)에 정리했다. API `0.2.0`·게임 계약 `0.1.0`은 유지하며 기능 `9699da7`의 공식 Actions `52167941232` 검사·배포와 공개 105항목 대조가 통과했다. 아래 날짜별 운영 기록과 구분한다.

**2026-12-04 점프음 후속 갱신:** 웹 `0.2.1`·태그 `20261204-jump-clean-1`은 원본의 타격성 반복을 줄인 `bugijump-clean.wav`를 성공한 점프에만 재생한다. API `0.2.0`·게임 기록 계약 `0.1.0`은 유지한다. 아래 미검증 수집 배포 기록과 구분하며 [최신 오디오 검사](WEB_REVIEW.md#2026-12-04-점프-음원-정리본)를 따른다.

**2026-12-04 운영 관리 기준:** 웹/API는 `0.2.0`, 게임 기록 계약은 `0.1.0`, 릴리스는 `20261203-offline-analysis-1`이다. 브라우저 ID는 유지하고 닉네임 변경 시 새 UUID를 만들며 이전 기록·자격·사용자별 전송기를 보존한다. 기능 커밋 `282b08d`의 공식 배포와 공개 검증 24판·미검증 21판 분리 저장·실제 SQL/CSV·새 데이터 백업/독립 복원이 PASS다. [최종 보고서](OFFLINE_ANALYTICS_RELEASE_2026-12-04.md)의 기술 GO·미확인과 최신 manifest를 따른다. [식별 공개 이력](IDENTITY_CHANGE_2026-12-02.md), [기존 조회 분석 경로](DBEAVER_ANALYTICS_2026-12-02.md)와 구분한다.

## 전체 시스템과 문서 범위

확인 기준은 `desktop_prototype/`·`web/`·`server/`의 실제 소스와 테스트입니다. 두 게임은 실행·저장이 독립적입니다. 현재 Git 루트는 이 프로젝트 폴더의 상위이며 `.github/`·`study/`·저장소 README가 그곳에 있습니다. 아래 폴더 지도는 게임 프로젝트 `jumpbugi/` 기준입니다.

```mermaid
flowchart LR
    subgraph Desktop[현재 Pygame 프로그램]
        Main["main.JumpBugi"] --> View["frontend.GameView"]
        View --> Assets["assets.load_game_assets"]
        Assets --> Images["image/ PNG"]
        Main --> State["backend.GameState"]
        State --> Rules["patterns / obstacles / season / difficulty"]
        State --> Storage["storage.py"]
        Storage --> Score["txt/high_score.txt"]
    end
    subgraph Browser[현재 웹 게임]
        HTML["web/index.html + style.css"] --> App["app.js"]
        App --> Engine["GameEngine"]
        App --> Store["PlayerStore"]
        Store --> Local["localStorage"]
        App --> Bundle["web/assets/ manifest + PNG"]
        App --> Audio["audio.js GameAudio"]
        Audio --> MP3["web/assets/audio/ MP3"]
        App -. 선택된 서버 모드 .-> Sync["BrowserServerSync → UUID별 LocalServerSync"]
    end
    subgraph CloudBackend[Oracle 공개 API: 2026-11-29 적용]
        Sync -. 개인 Pages에서 HTTPS .-> Proxy["Nginx: 140.83.82.104"]
        Proxy -->|필요한 API 5개 경로| CloudAPI["FastAPI: 127.0.0.1:8000"]
        CloudAPI --> CloudDB["PostgreSQL: 127.0.0.1:5432"]
    end
    subgraph LocalBackend[현재 로컬 서버 모드]
        Sync --> API["server.main FastAPI: 127.0.0.1:8000"]
        API --> DB["PostgreSQL: 127.0.0.1:55432"]
        API -. 같은 출처의 정적 게임 제공 .-> HTML
    end
    Export["개발 도구 export_assets.py"] -. 자산 재생성 때만 .-> Assets
    Export -. 내보내기 .-> Bundle
    Deploy["상위 .github/workflows/deploy.yml"] --> Pages["GitHub Pages 정적 호스팅"]
    Pages --> HTML
```

데스크톱 `backend.py`는 프로세스 안의 게임 규칙이고 `web/serve.py`는 개발용 정적 파일 서버입니다. `server/`는 로컬 결과 저장·사용자별 최고 기록 조회와 공개 API를 구현합니다. 정확한 CORS·브라우저 Bearer 소유권·서버 시작 시각·결과 범위·요청 제한이 있으며 계정 인증이나 게임 재연산은 없습니다. 2026-11-29 Oracle 공개 모드를 별도 `/opt/jumpbugi-beta/` 릴리스에 적용하고 필요한 API 5개 경로를 개방했습니다. 외부 보안·브라우저 저장·DB 보존, Pages 반영과 실물 휴대폰 저장을 확인했으며 기술 9개·사용자 콘솔 2개 PASS에 따라 소규모 학습용 베타 GO입니다. [BETA_RELEASE](BETA_RELEASE.md), [현재 API 구조](#로컬-api와-postgresql)와 [클라우드 운영 절차](CLOUD_DEPLOYMENT.md)를 함께 확인합니다.

[COST_SECURITY](COST_SECURITY.md)는 A1 구성·계측 상태와 공식 PAYG 정책의 대조, 조건부 비용 계산을 관리합니다. 비용·무료 적용·Budget·Quota의 정상 여부는 사용자가 OCI 콘솔에서 확인했으며 금액과 비용 데이터 기준 시각은 별도로 전달받지 않았습니다. 웹 서비스만 멈추는 guard는 계정 전체의 과금 상한이 아닙니다. 기존 5GB 경고·10GB 차단을 유지했고 수집 실패의 실제 차단·복구·재부팅 유지 검사는 통과했습니다. 추가 유료 자원과 과금 보호 완화는 이번 범위에서 제외합니다.

## 폴더 지도

```text
jumpbugi/
├─ README.md            실행 안내와 문서 목차
├─ AGENTS.md            AI 참조 범위와 자료 관리 기준
├─ desktop_prototype/   Pygame 데스크톱 프로토타입 소스
│  ├─ main.py           실행·입력·반복 순서
│  ├─ frontend.py       준비된 자원을 사용하는 화면과 UI
│  ├─ backend.py        GameState와 물리·충돌·득점 갱신 순서
│  ├─ patterns.py       해금된 패턴 풀·대기열·무작위 순서 선택
│  ├─ obstacles.py      장애물 점프 계획·포즈·상찌 무리 좌표
│  ├─ season.py         계절 슬롯·사이클·배경 전환값
│  ├─ difficulty.py     속도·접근 간격·패턴 난이도 확률
│  ├─ config.py         공통 설정과 내부 경로
│  ├─ assets.py         이미지·프레임·충돌 마스크와 GameAssets 조립
│  ├─ storage.py        최고점수 읽기·저장
│  └─ __init__.py       패키지 표시
├─ server/              FastAPI·PostgreSQL·운영 공개 API
│  ├─ main.py           요청 모델·API·DB·로컬 정적 제공·공개 소유권/제한
│  ├─ schema.sql        players/runs·공개 자격/시작 테이블·제약·인덱스
│  ├─ local.py          Windows 로컬 DB 준비·시작·API 실행·검사
│  ├─ requirements.txt  서버·검사 의존성
│  ├─ tests/            실제 PostgreSQL API 통합 검사
│  ├─ ops/              Nginx·감시·백업 템플릿과 정책 검사
│  └─ README.md         로컬 실행·저장 범위 안내
├─ docs/
│  ├─ TODO.md
│  ├─ CHANGELOG.md
│  ├─ ARCHITECTURE.md
│  ├─ BACKEND.md         로컬 서버 실행·중단·재개·검증 절차
│  ├─ CLOUD_DEPLOYMENT.md 실제 서버 점검·공개 전환·운영 절차
│  ├─ BETA_RELEASE.md    학습용 베타의 최신 필수 검증·배포 판정
│  ├─ WEB_REVIEW.md      웹 이식 상태와 점검 기록
│  ├─ SEASONAL_EVENTS.md 웹 계절 환경 이벤트의 설정·실행·검증 범위
│  ├─ PARRY.md           웹 숙이기·패링의 상태·입력·자산·검증 경계
│  ├─ WEB_STUDY.md       웹 입문·코드 구조·실습 학습 문서
│  ├─ LEARNING_ROADMAP.md 기초·주 15시간 계획·독립 제작 기준
│  ├─ GAME_AI_STUDY.md    향후 NPC·BC/RL·난이도 조절 실험 설계
│  ├─ prompts/          실제 요청 색인·재사용 양식
│  ├─ DIFFICULTY_REPORT.json 자동 회피·연속 플레이 결과
│  ├─ STUDY_NOTES.md
│  ├─ GAME_IDEA.md
│  └─ archive/          이전 문서·배경 작업 자료
├─ image/               실행 그림·계절 배경·원본·미리보기
├─ tools/
│  ├─ verify_difficulty.py 실제 이미지의 계획별 회피·연속 플레이 검증
│  └─ verify_local_backend.mjs 실제 Chrome·Edge와 로컬 API 저장 검사
├─ web/                 독립 브라우저 게임·자산·Node 검사
├─ txt/
│  ├─ README.md         점수 데이터와 문서 안내
│  └─ high_score.txt    실제 기록
└─ tests/
   ├─ __init__.py
   ├─ test_game.py
   ├─ test_collision.py
   ├─ test_obstacle_patterns.py
   ├─ test_hsucat_obstacles.py
   ├─ test_giant_hsucat.py
   ├─ test_book_hsucat.py
   ├─ test_running_hsucat.py
   ├─ test_flying_levels.py
   ├─ test_sj_obstacles.py
   ├─ test_sj_holes.py
   ├─ test_sj_jumping.py
   ├─ test_greeting_jumps.py
   ├─ test_scoring_speed.py
   ├─ test_underpass_scoring.py
   ├─ test_difficulty.py
   ├─ test_verifier.py
   ├─ test_seasons.py
   └─ test_startup.py
```

`__pycache__`는 파이썬이 만드는 캐시입니다. Pygame 소스는 `desktop_prototype/`, 실행 자산·실제 점수·테스트·도구는 `jumpbugi/` 루트 아래의 기존 폴더에 둡니다. 프로젝트를 옮길 때 이 구성을 함께 보관합니다.

이 문서는 **HansungRun Pygame Prototype 1.0**과 `web/` 이식본의 현재 구조를 설명합니다. 480×360 Pygame 기준본은 Python·게임 규칙 학습과 향후 AI 실험·라즈베리파이 이식의 참고 대상으로 유지하며, 웹은 640×360의 독립 JavaScript 게임으로 구현했습니다. 아래 Pygame 구조와 [웹 이식본 구조](#웹-이식본-구조)를 구분해 읽습니다. Python 학습 개념은 [STUDY_NOTES](STUDY_NOTES.md), 웹 학습은 [WEB_STUDY](WEB_STUDY.md), 전체 학습 순서는 [LEARNING_ROADMAP](LEARNING_ROADMAP.md), 기획은 [GAME_IDEA](GAME_IDEA.md), 다음 작업은 [TODO](TODO.md), 완료 기록은 [CHANGELOG](CHANGELOG.md)에 둡니다. 프롬프트 출처와 재사용 양식은 [prompts](prompts/README.md)에서 관리합니다.

## 게임 AI 목표와 현재 구현의 경계

2026-12-01 소스 대조 기준입니다. 기초 학습자는 [로드맵](LEARNING_ROADMAP.md)의 짧은 Python 연습·작은 게임을 먼저 진행하고 이 구조를 필요한 부분만 찾아봅니다. 아래의 미래 설계를 현재 기능으로 읽지 않습니다.

| 현재 구현 | 향후 학습 과제 |
| --- | --- |
| `GameState.jump/reset/update`와 실제 Pygame 마스크·최고점수 파일 | 별도 실험 환경에서 고정 시간·시드 재현·임시 점수 경로를 명시. 현재 Gymnasium 환경은 없음 |
| `profile_for_slot()`의 시간 슬롯 난이도·정해진 장애물 행동 | 규칙 NPC부터 만들고 이후 BC/RL 정책·플레이어 적응형 난이도를 별도로 실험 |
| `tools/verify_difficulty.py`의 입력 탐색·규칙에 따른 회피 검사 | 학습된 모델의 성능과 비교할 기준. 기존 검사를 강화학습 훈련으로 부르지 않음 |
| `runs`의 점수·생존시간 등 판 요약, 브라우저 결과 저장 | 행동 직전 관측·입력·다음 상태를 순서대로 남기는 자신의 실험용 기록. 요약만으로 BC 시연을 복원할 수 없음 |
| 별개의 Python·JavaScript 게임 엔진 | Python에서 검증한 뒤 관측·시간·좌표 차이를 확인하고 웹 추론 연결을 검토 |

계약·데이터·평가의 상세 계획은 [GAME_AI_STUDY](GAME_AI_STUDY.md)에 둡니다. 이번 정리는 문서 작업이며 운영 DB 구조·보호 정책·게임 모듈·의존성을 변경하지 않습니다.

## Pygame 역할과 연결

이 절의 짧은 Python 파일명과 모듈명은 모두 `desktop_prototype/` 안을 가리킵니다. 2026-11-22 정리는 파일 위치와 참조 경로만 변경했으며 함수·클래스·게임 규칙과 기능별 분리를 유지합니다.

```text
main → frontend → assets
main → backend → patterns / obstacles / season / difficulty / storage
difficulty → season (SeasonProgress의 기존 import 경로 유지)
patterns / obstacles / season / difficulty / assets → config
main / frontend / backend → config
tests → 게임 동작 확인
```

메인·프론트·백은 같은 프로그램입니다. 백은 인터넷 서버가 아니라 게임 규칙 담당입니다. `JumpBugi`가 화면 담당 `GameView`와 상태 담당 `GameState`를 보유합니다.

`GameView`는 화면을 만든 뒤 `assets.load_game_assets()`로 `GameAssets`를 한 번 전달받습니다. 메인은 이 자원의 이미지 크기·모션 수·배경 너비·프레임별 플레이어 마스크·종류별 장애물 마스크를 백에 전달합니다. 백은 위치와 마스크 겹침으로 충돌을 계산하며 화면을 만들거나 이미지를 읽지 않습니다. 프론트는 백의 상태와 공통 `player_frame_index`를 사용해 같은 프레임을 그립니다.

`patterns.py`는 `PatternUnlocks`로 허용 유형을 판단하고, `available_patterns()`·`unlocked_queue()`·`choose_pattern()`으로 패턴 풀과 잠긴 대기열 정리·확률 선택을 담당합니다. `obstacles.py`는 `GreetingJump`·`SjMember`, 인사·달리는 한성캣·상찌의 점프 계획 생성, `frame_index()`와 `cluster_parts()`를 담당합니다. `season.py`는 `SeasonProgress`와 `BackgroundTransition`·`background_transition()`으로 진행 상태와 배경 혼합값을 계산합니다. 세 모듈은 Pygame·화면·저장과 독립적이며 `GameState`를 import하지 않습니다.

`difficulty.py`는 `DifficultyProfile`과 속도·간격·패턴 확률을 담당하며, 기존 `difficulty.SeasonProgress` import도 유지합니다. `backend.GameState`는 기존 공개 속성·메서드를 유지한 채 위 계산 함수에 값을 전달합니다. `backend.GreetingJump`·`backend.SjMember` 경로도 같은 클래스에 연결합니다. config는 조절 가능한 수치와 공통 기준표이며 storage는 파일을 읽고 임시 파일 교체 방식으로 기록합니다.

`assets.py`는 그림 읽기·크기 조절·모션 시트 분리·합성·마스크 생성과 `GameAssets` 조립에 집중하고, `frontend.py`는 배경 사본·글꼴·UI·렌더링에 집중합니다. 캐릭터별 시트 처리 함수는 동일한 자원 준비 흐름을 공유하므로 파일 길이만을 이유로 더 나누지 않았습니다. 플레이어 적분·충돌·득점은 짧은 상태 갱신이며 순서가 동작에 영향을 주므로 `backend.GameState`에 함께 유지합니다. 별도 `player.py`·`scoring.py`·`game_state.py`로 옮기기 위한 전달용 계층은 추가하지 않았습니다.

의존성은 위에서 아래 방향이며 계산 모듈에서 backend·frontend를 다시 import하지 않습니다. 루트에서는 `python -B -m desktop_prototype.main` 또는 `python -B desktop_prototype/main.py`, 상위 `pygame/`에서는 `python -B -m jumpbugi.desktop_prototype.main`으로 실행합니다. 기존 모듈 간 의존성을 유지합니다.

| 수정하려는 기능 | 확인할 파일 |
| --- | --- |
| 점프 물리·충돌·득점 | `backend.py` + `config.py` |
| 계절·낮밤 슬롯·배경 전환 | `season.py` + `config.py` |
| 난이도 곡선·접근 간격·어려운 패턴 확률 | `difficulty.py` + `config.py` |
| 패턴 풀·해금 필터·대기열 선택 | `patterns.py` + `config.py` |
| 장애물 점프 궤적·애니메이션 포즈·상찌 무리 좌표 | `obstacles.py` + `config.py` |
| 장애물 추가·생성 상태 연결 | `backend.py` + `patterns.py` + `assets.py` + `config.py` |
| 이미지·애니메이션 프레임·마스크 준비 | `assets.py` |
| 인트로·UI·입력 흐름 | `frontend.py` + `main.py` |
| 최고점수 저장 | `storage.py` |

## 실행 순서

`main() → pygame 초기화 → JumpBugi 생성 → run() → 종료 시 pygame 정리`

`JumpBugi.phase`는 첫 실행의 `splash → ready → transition → playing` 순서를 관리합니다. `splash`에서는 사용자가 제공한 `image/intro.png`를 `SPLASH_SECONDS=2.0`초 동안 표시하고 일반 키 입력을 무시합니다. `config.START_IMAGE_FILE`이 이 파일을 가리키며 그림에 제목이 포함돼 있어 별도 제목·말풍선 오버레이를 만들거나 겹치지 않습니다. 이전 시작 그림 `start.png`·`start.jpg`는 `image/이미지자료/`에 보존합니다. `ready`에서는 흰 배경에서 별도의 `intro_elapsed`로 상상부기 달리기를 갱신하고 시작·조작 안내만 표시합니다. 아무 키나 누르면 `reset()`을 호출하지 않고 `transition`으로 넘어가므로 부기의 위치와 달리기 시계가 이어집니다.

시작 이미지는 `assets.intro_content_rect()`로 알파가 224 이상이면서 흰색과의 채널 차이가 32 이상인 픽셀의 경계를 찾아 희미한 외곽 여백을 제외합니다. `assets.prepare_intro_cover()`는 이 경계의 긴 변을 기준으로 4%의 안전 여백을 더하고 원본 범위 안으로 제한합니다. 이어 `scale = max(화면 너비 / 준비 영역 너비, 화면 높이 / 준비 영역 높이)`로 한 배율을 구해 종횡비를 유지한 크기로 조절합니다. 소수 출력 크기는 올림하고, 넘치는 부분을 중앙에서 잘라 최종 480×360의 불투명 표면을 만듭니다. 이전의 12픽셀 가장자리 투명 처리와 작은 이미지 배치는 사용하지 않습니다.

콘텐츠 경계와 중앙 crop은 현재 `intro.png`에서 계산하므로 이미지에 포함된 제목도 캐릭터·소품과 함께 준비 영역에 반영합니다. 원본 파일은 수정하지 않고 시작 시 표시용 표면만 한 번 준비해 재사용합니다. `GameView.draw_startup()`은 `splash`에서 이 표면만 `(0, 0)`에 그립니다. `GAME_TITLE`은 창 제목에 사용하며 시작 그림 위에 별도 글자로 렌더링하지 않습니다.

`transition`은 시작 키를 누른 뒤 배경을 드러내는 인트로 달리기 단계입니다. 이때 `GameState.scroll_background(dt)`로 `background_x`를 정상 게임과 같은 속도로 갱신합니다. 이 메서드는 배경 위치만 이동하며 일반 플레이의 `update_step()`에서도 함께 사용합니다. 시작 속도는 초당 `BACKGROUND_SPEED × PHYSICS_HZ`이며 실제 값은 현재 설정을 따릅니다. 전환에서도 긴 프레임의 이동량은 일반 플레이와 같이 최대 0.1초로 제한하고, 페이드 진행률은 실제 경과 시간으로 계산합니다.

`transition_elapsed`로 `START_FADE_SECONDS=1.25`초의 전환 진행률을 계산합니다. `GameView.draw_startup()`은 흰 배경을 채운 뒤 `background_x`와 `background_x + background_width`에 한성대 봄 낮 배경을 이어 그립니다. 배경 알파만 0에서 255로 부드럽게 높여 이미 스크롤 중인 풍경을 드러내고 시작·조작 안내를 사라지게 합니다. 부기는 항상 그 위에 원래 알파로 그려 계속 달립니다. 전환이 끝나도 `reset()`을 호출하지 않아 스크롤 위치가 그대로 이어지고, 인트로의 달리기 시간을 `GameState.animation_tick`으로 넘겨 첫 플레이 프레임에서도 자세가 끊기지 않게 합니다.

세 시작 단계에서는 `GameState`의 점수·계절·장애물·점프가 진행되지 않습니다. 배경의 가로 위치는 `transition`에서만 먼저 진행하며, 계절 시계인 `background_elapsed`는 플레이 시작까지 0으로 유지합니다. 전환 중 추가 키와 시작 키의 입력 묶음은 무시하며, QUIT와 Ctrl+F4는 모든 단계에서 종료합니다. 배경 전환이 완료되면 `playing`으로 넘어가고 다음 갱신부터 장애물이 화면으로 들어옵니다. 게임오버 후 Enter로 호출하는 `reset()`은 바로 `playing`으로 전환하므로 첫 실행 연출을 반복하지 않습니다. 시작 이미지는 `load_game_assets()`가 한 번 준비하고, `GameView`는 전달받은 이미지와 직접 만든 안내 글자를 재사용합니다.

run은 경과 시간 확인 → 입력 처리 → 백 갱신 → 화면 출력 순서로 반복합니다. `game_over`는 이번 판의 종료, `running=False`는 실행 반복 자체의 종료입니다. 정지·게임오버 동안 일반 갱신은 멈춥니다.

### 한 프레임에서 호출하는 함수

```mermaid
flowchart TD
    Tick["Clock.tick / dt 계산"] --> Events["JumpBugi.handle_events"]
    Events --> Running{"state.running?"}
    Running -- 아니오 --> Quit["run 종료 → finally pygame.quit"]
    Running -- 예 --> Intro{"phase가 playing?"}
    Intro -- 아니오 --> Startup["첫 화면 시간·배경 스크롤 갱신"]
    Intro -- 예 --> Update["GameState.update(dt)"]
    Update --> Pause{"paused / game_over?"}
    Pause -- 아니오 --> Clocks["생존 점수·계절 시계 갱신"]
    Clocks --> Step["최대 0.1초의 물리 이동을 작은 step으로 분할"]
    Step --> Move["update_step: 배경·점프·장애물 이동"]
    Move --> Bonus["award_pass_bonuses"]
    Bonus --> Hit{"사각형 후보 + 마스크 충돌?"}
    Hit -- 예 --> Record["game_over 설정 / 신기록 저장"]
    Hit -- 아니오 --> Spawn["화면 밖 장애물 교체 / 남은 step 진행"]
    Startup --> Draw["JumpBugi.draw → GameView"]
    Pause -- 예 --> Draw
    Record --> Draw
    Spawn --> Draw
    Draw --> Tick
```

그림의 `Step`은 60Hz 수치 기준 시간 비율입니다. 실제 코드는 `remaining=min(dt, 0.1)*PHYSICS_HZ`, `step=min(remaining, 1/speed_multiplier)`로 반복합니다. 생존·계절 시계는 제한 전의 양수 `dt`를 사용합니다. QUIT·Ctrl+F4는 `GameState.stop()`에서 신기록을 반영하고 반복을 끝냅니다. 게임오버의 Enter는 `reset()`으로 한 판 상태를 초기화하며 프로그램 초기화·자산 로딩은 반복하지 않습니다.

## 경로 기준

`desktop_prototype/config.py`의 `PROJECT_DIR = Path(__file__).resolve().parent.parent`입니다. 소스 폴더의 상위인 `jumpbugi/` 루트가 기준이며 터미널의 현재 위치와 무관합니다.

- 이미지: `PROJECT_DIR / 'image'`
- 최고점수: `PROJECT_DIR / 'txt' / 'high_score.txt'`
- 프로젝트를 다른 곳으로 옮길 때도 이 폴더들을 함께 옮깁니다.

`tests/`와 `tools/verify_difficulty.py`는 `desktop_prototype` 패키지를 import합니다. 웹 자산 내보내기는 `desktop_prototype/assets.py`·`config.py`를 사용하고, 원본 보존용 소스 해시도 `desktop_prototype/*.py`를 대상으로 확인합니다. 웹 실행 자체는 이 Python 소스를 호출하지 않습니다.

## 현재 사양과 저장

480×360, 출력 목표 120FPS, 물리 수치 기준 60Hz입니다. 점프 속도 -15, 중력은 `GRAVITY` 설정, 통과 보너스는 한 장애물 단위당 10점이며 상찌 무리는 마리당 10점입니다. 기존 장애물, 흰색·갈색 캐릭터의 지상·비행형, 추가 한성캣, 상찌의 달리기·굴 파기·두 마리·세 마리 묶음을 무작위 순차 패턴으로 사용합니다. 상상부기의 달리기는 네 프레임이며 계절별 낮·밤 8장이 `DAY_NIGHT_INTERVAL` 간격에 4초 혼합으로 순환합니다.

생존 점수는 `survival_elapsed`의 온전한 1초마다 1점씩 더합니다. 통과 보너스와 합산하며 정지·게임오버 때는 갱신하지 않습니다. 시간은 실제 전달된 양수 dt를 누적하고, 기존과 같이 물리 이동만 0.1초로 제한합니다. 충돌이 발견된 갱신까지의 생존 점수가 최고점수에 반영됩니다.

`award_pass_bonuses(player_left)`는 높이나 플레이어의 점프 입력 여부와 관계없이 수평 위치로 통과 보너스를 판정합니다. 상찌 무리는 각 멤버의 정수 화면 x좌표에 한 마리 너비를 더한 오른쪽 끝이 플레이어 왼쪽을 지났을 때 10점씩 주고 멤버의 `passed`를 기록합니다. 두 마리는 20점·세 마리는 30점이며, 먼저 지난 상찌의 점수는 남은 멤버와 충돌하기 전에 반영해 최고점수에 포함합니다. 모든 멤버가 통과해야 무리 전체의 `passed`가 참이 되고, 다음 무리 생성·재시작 때 멤버별 기록을 초기화합니다. 다른 단일 장애물과 비행형·인사 캐릭터의 아래 통과도 기존처럼 한 단위당 10점을 한 번 받습니다.

단일 장애물의 통과 조건은 `int(obstacle_x) + obstacle_width <= player_left`입니다. `is_jumping`, `obstacle_requires_jump`, `wave_jump`, 비행 높이나 애니메이션 포즈를 득점 조건에 사용하지 않습니다. 따라서 달리기·넘어짐·하품·책·굴 파기·높은 점프·세 비행 높이 모두 같은 경로로 10점을 받습니다. 생존 점수는 별도로 합산하며, 기본 꾸꾸·꼬꼬 그림은 기존처럼 한 논리 장애물입니다.

속도 배율은 `difficulty.speed_multiplier_for_slot()`에서 누적 슬롯을 기준으로 계산합니다. 슬롯 경계에서 즉시 적용하며 배경 혼합 완료까지 기다리지 않습니다. 배경·장애물에 같은 배율을 사용하고 점프 물리는 유지합니다. 기본 속도는 60Hz당 `BACKGROUND_SPEED`·`OBSTACLE_SPEED` 픽셀입니다. 가속 후에도 충돌 검사 사이의 장애물 이동량은 기본 `OBSTACLE_SPEED` 이하가 되도록 세부 단계를 나눕니다. 재시작하면 생존 시간·계절 시계·진행 단계가 0으로 돌아갑니다.

신기록은 게임오버 또는 종료 요청 시 저장합니다. 기록이 없으면 0으로 시작하지만 숫자가 아닌 내용이나 음수 기록을 자동 복구하지는 않습니다.

점수 조절 지점은 `config.PASS_BONUS`와 `config.SURVIVAL_POINTS_PER_SECOND`입니다. 예를 들어 생존 35초에 단일 장애물 4개를 통과하면 `35 + 4 × 10 = 75`점입니다. 상찌 무리는 장애물 단위 수 대신 통과한 마리 수로 보너스를 계산합니다.

### 데이터의 생성·전달·저장

| 데이터 | 생성·소유 | 전달·처리 | 저장 범위 |
| --- | --- | --- | --- |
| PNG·프레임·마스크 | `assets.load_game_assets()`의 `GameAssets` | `GameView`가 보유하고 `JumpBugi`가 크기·마스크를 `GameState`에 전달 | 실행 중 재사용. 원본 이미지 수정 없음 |
| 입력·프레임 시간 | Pygame 이벤트·`Clock.tick()` | `handle_events()`와 `update(dt)` → 상태 변경 | 입력 이력의 영속 저장 없음 |
| 플레이 위치·계절·난이도 | `GameState`, 계산 모듈의 반환값 | 상태를 `GameView.draw()`가 읽어 출력 | 실행 중 메모리 |
| 생존·통과 점수 | `GameState.update()`·`award_pass_bonuses()` | 충돌/종료 → `record_high_score()` | 최고값 하나만 `txt/high_score.txt` |
| 웹 자산·마스크 | 개발 시 exporter가 생성한 manifest·PNG | `load()` → `GameEngine`·렌더러가 같은 프레임/마스크 사용 | 웹 배포 파일. 실행 때 Python 호출 없음 |
| 웹 플레이 결과 | `finishRun()`의 엔진 상태 요약 | `PlayerStore.recordRun()` → JSON 직렬화 | 접속 origin의 `localStorage` 또는 이번 접속 메모리 |
| 서버 전송 대기 | 서버 모드의 `LocalServerSync.submit()` | 같은 run_id 대기열 → 등록/POST → 성공 후 제거 | 로컬 `jumpbugi.web.v1.pending` / 공개 모드 `jumpbugi.web.v1.cloud-pending` 또는 접속 메모리 |
| 서버 결과 | `RunInput`으로 검증한 종료 요약 | 요청별 SQL 트랜잭션 → 사용자별 최고 결과 조회 | PostgreSQL `players`·`runs`. 로컬 데이터는 APPDATA, 운영 데이터는 Oracle 내부 DB |

Pygame 저장은 `load_high_score()`가 기존 값을 읽고 `save_high_score()`가 같은 디렉터리의 `.tmp` 파일을 교체합니다. 웹 결과는 점수·생존시간·사망 장애물·최대 속도·기기 구분과 ID·게임 버전·시각을 포함합니다. 서버 모드도 이 요약을 저장하며 실제 입력 이력·재연산 근거를 수집하지 않습니다. 형식 검증을 통과했다는 사실만으로 점수의 진위를 보장하지 않습니다.

## 장애물 유형과 패턴

패턴의 후보·잠금 필터·대기열 선택은 `patterns.py`, 점프 계획과 애니메이션 포즈 계산은 `obstacles.py`에서 찾습니다. `GameState.spawn_obstacle()`는 선택한 결과를 현재 장애물 상태에 반영하며 기존 생성·무작위 선택 순서를 유지합니다.

`OBSTACLE_FILES`는 기본 한성냥이·꾸꾸꼬꼬·상찌의 논리 이름 3개입니다. `config.WAVE_IMAGE_FILES`는 `hsucat.png`를 `hsucat_wave.png`, `chicken.png`를 `chicken_wave.png`로 연결하고, `SJ_BASE_IMAGE_FILE='sj_wave.png'`는 기본 상찌의 실제 시트를 정합니다. 이전 정지 PNG는 보존하며 기본 세 종류의 실제 표시는 인사 시트로 준비합니다. `CHICKEN_TYPES`는 추가된 흰색·갈색 지상형과 비행형 4개입니다. `assets.load_chicken_frames`는 `chicken_flap.png`의 2행×4열을 캐릭터별로 분리하고 동일한 크기·발 위치로 정렬합니다. 시트는 시작 시 한 번 읽으며 지상형은 높이 96, 비행형은 80입니다.

`assets.load_greeting_frames(filename, height)`는 2×2 인사 시트의 네 포즈를 공통 배율로 준비하고 양발 중심과 발바닥 높이를 맞춥니다. 기본 꾸꾸·꼬꼬는 흰색·갈색 두 캐릭터를 합친 146×120, 한성냥이는 85×120이며, 지상 발끝은 `WAVE_GROUND_OFFSET=-2`로 y=358에 맞춥니다. 상찌 로더도 같은 정렬 처리를 사용해 기존 42×40을 유지합니다.

기본 두 인사 종류는 `WAVE_JUMP_UNLOCK_SLOT=8`, 즉 8단계 이후 생성될 때부터 점프를 선택합니다. 최초 사계절 동안은 지상 인사만 하며 플레이어가 뛰어넘습니다. 점프 여부는 생성 시 65% 확률로 한 번 결정하므로, 8단계 전에 나온 장애물이 접근 중에 갑자기 뛰지는 않습니다. 재시작하면 8단계 조건과 점프 계획을 초기화합니다.

8단계 이후의 계획은 높은 점프(`high`, 192픽셀), 머리 위 점프(`near`, 128픽셀), 낮은 점프(`low`, 12픽셀)의 세 종류입니다. `high`와 `near`는 점프하지 않고 아래로 통과하고, `low`와 점프하지 않는 지상 인사는 플레이어가 뛰어넘습니다. 공중에는 `obstacle_frame_index=0`을 고정하고 지상에서 네 인사 포즈를 재생합니다. `wave_jump`의 계획과 `wave_jump_active` 상태를 사용하며, 검증 봇의 `obstacle_requires_jump`도 같은 회피 구분을 따릅니다.

점프 선택 확률·높이는 `config.WAVE_JUMP_PROBABILITY`와 `config.WAVE_JUMP_HEIGHTS`, 해금 슬롯은 `config.WAVE_JUMP_UNLOCK_SLOT`에서 조절합니다.

궤적은 시간 대신 수평 이동 거리의 진행률로 계산합니다. 수평 접촉 구간 중심 `center=(player_width-obstacle_width)/2`와 반폭 `contact_half=(player_width+obstacle_width)/2`를 구한 뒤, 패턴별 여유 비율과 생성 시 속도·최소 비행 시간을 반영해 `flight_half`를 정합니다. `p=(center+flight_half-obstacle_x)/(2×flight_half)`의 0~1 구간에서 y 오프셋을 `-4×height×p×(1-p)`로 계산합니다. 높은 점프와 머리 위 점프는 전체 수평 접촉 구간에 머리 여유가 남도록 하므로, 가속이나 FPS 변화에도 아래 통과가 가능합니다. 그리기와 마스크 충돌은 이 y좌표와 고정 포즈를 함께 사용합니다.

계획 데이터는 `obstacles.GreetingJump(pattern, height, center_x, half_distance)`에 보관하고 `progress(x)`·`is_jumping(x)`·`y_offset(x)`로 현재 상태를 계산합니다. 기본 가로 여유 비율은 높은 점프·낮은 점프가 2.2, 머리 위 점프가 4.8이며, 생성 속도에서 최소 0.9초에 해당하는 가로 범위도 확보합니다. 아래 통과 패턴에는 `WAVE_UNDERPASS_CLEARANCE=4` 기준을 반영해 높이와 여유 비율의 최솟값을 보정합니다. 거리에 따라 궤적을 계산하므로 실제 비행 시간은 이동 속도에 따라 달라집니다.

`HSUCAT_TYPES`는 `hsucat_run.png`, `hsucat_crouch.png`, `hsucat_book.png`입니다. 달리기는 2×2 시트의 네 포즈를 공통 배율과 발 위치로 정렬합니다. 책 한성캣의 `hsucat_book.png`는 논리 이름으로 유지하며 실제로는 `HSUCAT_BOOK_IMAGE_FILE='hsucat_drop_book.png'`의 네 포즈를 180×120 크기로 준비합니다. 거대 한성캣의 `hsucat_crouch.png`도 기존 패턴의 논리 이름으로 유지하며, 실제 표시는 `HSUCAT_GIANT_IMAGE_FILE='hsucat_yawn.png'` 한 장으로 교체합니다. 원본 PNG는 수정하지 않습니다.

`assets.load_hsucat_run_obstacle_frames(height)`는 기존 90×120 달리기 네 포즈의 픽셀과 x좌표를 유지하고 오른쪽에 투명 여백을 더한 뒤, `hsucat_fall.png`의 네 넘어지기 포즈를 이어 준비합니다. 넘어지기는 한 배율로 비율을 유지하며 왼쪽과 발바닥을 정렬해 몸이 낮아지고 오른쪽으로 펼쳐집니다. 여덟 표면과 마스크는 같은 122×120 크기로 캐시합니다. `HSUCAT_RUN_GROUND_OFFSET=-2`로 하단을 y=358에 맞춰 달리기와 넘어진 자세의 발이 화면 아래로 잘리지 않게 합니다.

`hsucat_run_mode`는 생성할 때 `HSUCAT_RUN_MODES=('fall', 'high', 'low', 'run')` 중 허용된 동작을 같은 확률로 한 번 선택합니다. 첫 가을 4슬롯부터는 넘어지기·달리기만 허용하고, 두 점프는 다른 점프 장애물과 같이 8슬롯부터 허용합니다. 일반 달리기는 앞의 네 포즈만 순환합니다. 넘어지기는 x=420까지 달린 뒤 `HSUCAT_FALL_START_X=420`에서 `HSUCAT_FALL_END_X=180`까지 뒷 네 포즈를 위치에 따라 진행하고 마지막 포즈를 유지합니다. 두 점프는 기존 `GreetingJump`의 거리 기반 포물선을 사용하며 `HSUCAT_RUN_JUMP_HEIGHTS`의 높은 점프 384픽셀·낮은 점프 24픽셀을 사용합니다. 비행 범위는 접촉 반폭 2.2배와 생성 속도에서 최소 0.9초에 해당하는 거리 중 큰 값입니다. 높은 점프는 서 있는 플레이어 위의 여유를 보정하며 정점에서 발끝까지 화면 위로 사라집니다. 낮은 점프는 플레이어가 뛰어넘습니다. 공중 포즈는 0을 고정하고 착지하면 기존 달리기 네 포즈를 재개합니다.

높은 점프와 낮은 점프를 포함한 모든 점프 동작은 누적 8슬롯부터 허용합니다. 8슬롯 전에 선택한 지상 동작은 접근 중에 바뀌지 않습니다. `wave_jump`를 사용하는 높은 점프는 `obstacle_requires_jump=False`, 낮은 점프·달리기·넘어지기는 `True`입니다. 기존 수평 통과 판정이 점프 입력과 높이에 관계없이 10점을 한 번 주므로 아래 통과도 같은 보너스를 받습니다. 정지·게임오버에서는 위치·포즈·궤적이 멈추고 새 등장·재시작 때 동작과 진행을 새로 만듭니다.

`assets.load_hsucat_book_frames(height)`는 책 떨어뜨리기 시트의 네 칸에서 알파 20 경계를 합친 공통 원본 영역 `(96, 27, 591, 451)`을 사용합니다. 각 포즈를 따로 가운데 정렬하지 않아 책이 옆으로 퍼져도 캐릭터의 좌표를 유지합니다. 기존 180×120 이미지의 실제 콘텐츠 경계 `(12, 11, 154, 102)` 안에 공통 비율로 맞추고 발 기준점 `(89, 113)`에 배치합니다. 이전 PNG는 배치 기준으로만 읽고 화면에는 새 네 포즈를 표시하며, 이미지와 마스크를 한 번 준비해 재사용합니다.

책 떨어뜨리기의 진행은 애니메이션 시간 대신 접근 위치를 사용합니다. `HSUCAT_BOOK_DROP_DISTANCE=300`에 따라 x=480에서 180까지 `progress=clamp((480-x)/300, 0, 1)`을 계산하고 `int(progress × 3)`번째 포즈를 출력·충돌에 함께 사용합니다. 화면 밖에서 동작이 끝나지 않도록 화면 진입부터 진행하고, x=180 이후에는 마지막 포즈를 유지합니다. 정지·게임오버에서는 위치와 포즈가 함께 멈추며 새 등장·재시작 때 첫 포즈로 돌아갑니다. 해금·점프 회피·10점 보너스는 유지합니다.

`assets.load_hsucat_giant_frames(size)`는 새 하품 시트 한 장을 2행×2열로 나눠 알파 20 이상의 콘텐츠 경계로 투명 여백을 제외합니다. 기존 `HSUCAT_GIANT_SIZE=(202, 120)`와 이전 캐릭터의 콘텐츠 경계 `(16, 14, 167, 98)`를 기준으로 네 포즈에 한 배율을 적용하고 가로 중심·발바닥을 맞춥니다. `hsucat_sleepy.png`는 로딩하지 않으며, 화면과 충돌에 사용할 네 포즈와 마스크만 한 번 준비해 재사용합니다.

거대 한성캣의 진행은 위치 기반입니다. `HSUCAT_GIANT_YAWN_START_X=480`에서 `HSUCAT_GIANT_YAWN_END_X=140`까지 `progress=clamp((480-x)/(480-140), 0, 1)`을 계산하고 `int(progress × 3)`번째 포즈를 출력·충돌에 함께 사용합니다. 진행 구간은 기존 260픽셀에서 340픽셀로 약 31% 길어져 같은 이동 속도에서 천천히 하품합니다. 0→1→2→3으로 한 번 진행한 뒤 x≤140에서는 입을 크게 벌린 마지막 3번 자세를 유지합니다. 화면 밖에서 하품이 끝나지 않고, 시간이 길어져도 처음으로 돌아가지 않습니다. 두 이미지 선택·교대 상태는 제거했습니다. 정지·게임오버에서는 위치와 포즈가 멈추며 새 등장·재시작 때 첫 포즈로 돌아갑니다. 해금 단계·지상 위치·회피와 통과 10점은 유지합니다.

`SJ_TYPES`는 `sj_run.png`, `sj_burrow`, `sj_escape`, `sj_pair`, `sj_triple`입니다. 달리기는 43×40 두 포즈, 굴 진입은 기존 땅 파기·구멍 시트로 합성한 112×64의 12포즈, 탈출은 `sj_escape.png`의 2×2 시트를 공통 배율과 바닥 위치로 맞춘 112×64 네 포즈를 사용합니다. 진입 완료 후에는 빈 구덩이를 유지하고 탈출 완료 후에는 몸이 나온 마지막 자세를 유지합니다.

`sj_hole_timing`은 생성할 때 빠름·느림 중 하나를 같은 확률로 선택하고 진행 중에는 바뀌지 않습니다. `SJ_BURROW_PROFILES`는 빠름 (480, 330)·느림 (480, 170), `SJ_ESCAPE_PROFILES`는 빠름 (480, 300)·느림 (480, 180)의 시작·완료 x좌표입니다. 완료 위치는 최소 `player_width + SJ_HOLE_CLEARANCE(32)`로 보정합니다. `sj_hole_progress=clamp((start_x-x)/(start_x-end_x), 0, 1)`에 따라 포즈를 진행하므로 FPS와 가속 중에도 몸체가 플레이어와 만나기 전에 진입·탈출이 완료됩니다. 같은 속도에서 느림은 빠름보다 오래 걸리며 실제 초 단위 시간은 이동 속도를 따릅니다.

`load_sj_obstacles(..., collision_frames=...)`는 표시 프레임과 별도로 몸체 전용 충돌 표면을 전달합니다. 진입은 같은 클립과 가라앉는 위치로 몸체만 합성하며, 마지막 표면은 비어 있습니다. 탈출은 축소된 그림의 초록 몸체·연노란 배 영역과 연결 외곽을 채워 몸체를 잡고 주황 구덩이를 제외합니다. `load_game_assets()`가 이 표면으로 마스크를 한 번 준비하므로 빈 구덩이는 통과해도 충돌하지 않습니다. 배·머리 등 나온 몸체는 실제로 충돌합니다. 진입은 `obstacle_requires_jump=False`, 탈출은 `True`이며 둘 다 통과 10점은 공통 경로로 계산합니다.

`sj_escape_enabled`는 `SJ_ESCAPE_UNLOCK_SLOT=8`을 따릅니다. 첫 사계절 이전에는 탈출이 후보와 대기열 모두에서 제외되고 다음 봄부터 등장합니다. 기존 진입·달리기는 첫 겨울 6단계 해금을 유지합니다. 정지·게임오버에서는 위치와 진행이 멈추고 새 등장·재시작 때 속도 계획을 새로 만듭니다.

기본 상찌는 `assets.load_sj_wave_frames()`로 `sj_wave.png`의 2×2 시트를 네 포즈로 나눠 준비합니다. 팔의 너비가 달라도 몸통이 흔들리지 않도록 양발 영역의 중심과 발바닥 높이를 맞춘 42×40 프레임을 사용합니다. 첫 사계절이 끝난 8단계 이후 자동 생성에서 기본 상찌가 선택되면 두 마리 또는 세 마리 묶음으로 무작위 변환합니다. 마리 사이 3픽셀을 두어 두 마리의 크기는 87×40, 세 마리는 132×40입니다. `load_sj_obstacles(..., reference_frames=...)`는 지상 묶음의 손 흔들기 프레임도 준비합니다. 이전 `sj.png`를 포함한 원본 PNG는 수정하지 않습니다.

상찌의 달리기·굴 파기 해금은 `SJ_UNLOCK_SLOT=6`으로 유지하며, 무리 출현은 `SJ_GROUP_UNLOCK_SLOT=8`, 랜덤 점프는 `SJ_JUMP_UNLOCK_SLOT=8`으로 따로 관리합니다. 잠긴 무리는 패턴 후보와 대기열에서 제외하고 기본 상찌의 무리 변환도 8단계부터 허용합니다. 기본 한 마리 상찌와 `sj_run.png`는 8단계 이후 생성 시 낮은 점프·높은 점프·지상 유지 중 하나를 선택하고, 구덩이 진입·탈출은 별도의 빠름·느림 계획을 사용합니다.

무리의 `SjMember`마다 65% 확률로 점프를 선택하며, 점프할 때는 높은 점프와 낮은 점프를 같은 확률로 고릅니다. 낮은 점프의 최고 상승량은 18픽셀이고 높은 점프는 306픽셀입니다. 시간 대신 수평 위치에 따른 공통 `GreetingJump` 포물선을 사용하므로 가속·FPS 변화에도 같은 위치에서 같은 높이가 됩니다. 각 멤버의 접촉 중심은 개별 가로 오프셋을 반영하며 출발 지점을 나누어 동시에 뛰지 않게 합니다.

멤버 데이터는 `SjMember(offset_x, pattern, jump_plan, passed)`입니다. `pattern`은 `None`·`low`·`high` 중 하나이며, `hop_enabled`와 `trigger_x`로 계획 여부와 출발 위치를 확인합니다. `is_jumping(group_x)`·`y_offset(group_x)`는 현재 무리의 수평 위치에서 공중 상태와 높이를 계산합니다. 이전의 `hop_elapsed` 시간 적분은 사용하지 않습니다. 낮은 멤버의 출발 위치는 `370 - index × 80 - random(0, 25)`이고, 높은 멤버는 충분한 비행 범위에 멤버별 여유를 더해 낮은 멤버보다 먼저 뛰며 높은 멤버끼리의 시점도 나눕니다. 기본 한 마리·달리기 상찌는 같은 `GreetingJump`를 `wave_jump`에 보관합니다.

높은 상찌의 궤적은 서 있는 플레이어뿐 아니라 최대 높이로 점프한 상상부기의 머리 위에도 여유가 남도록 정합니다. 상상부기의 최대 상승량은 현재 `JUMP_SPEED`·`GRAVITY`로 계산하며, 가로 접촉 구간 전체에서 상찌의 발끝이 최대 점프 중인 플레이어의 머리보다 위에 있도록 높이와 비행 범위를 보정합니다. 따라서 높은 멤버 아래에서 같은 무리의 낮은 멤버를 넘을 수 있습니다.

높은 상찌는 수평 접촉 반폭의 4.8배와 생성 속도에서 최소 0.9초에 해당하는 비행 범위 중 큰 쪽을 기본으로 사용합니다. `SJ_HIGH_PLAYER_CLEARANCE=8`을 반영해 최대 점프 플레이어 위의 최소 여유도 보정합니다. 단일 낮은 상찌는 접촉 반폭의 2.2배와 `SJ_LOW_MIN_SECONDS`에 해당하는 범위 중 큰 쪽을 사용합니다. 이동 거리를 기준으로 하므로 실제 비행 시간은 속도에 따라 달라집니다.

`sj_cluster_parts`는 각 멤버의 `(frame_index, int(x), int(y))`를 반환합니다. 공중에서는 첫 프레임 0을 고정하고 지상에서는 인사 네 포즈를 순환하며, 달리기 상찌도 공중에는 첫 포즈를 고정하고 착지하면 달리기를 재개합니다. 정지·게임오버에서는 위치가 멈추므로 점프 높이도 유지되고 재시작·다음 등장 시 점프 계획과 멤버 통과 기록을 새로 만듭니다.

`assets.load_game_assets()`가 `obstacle_frames`와 포즈별 `obstacle_frame_masks`를 준비하며 메인이 백에 전달합니다. 일반 장애물은 백의 `obstacle_frame_index`를 출력·충돌에 함께 사용하고 실제 포즈 선택은 `obstacles.frame_index()`에 위임합니다. 상찌 묶음은 `obstacles.cluster_parts()` 결과를 노출하는 `sj_cluster_parts`의 개별 포즈·좌표로 그리며, 같은 위치의 기본 상찌 프레임 마스크로 각각 충돌을 검사합니다. 지상의 합성 묶음 마스크만으로 공중 상찌를 판정하지 않습니다. 정지·게임오버에서는 애니메이션도 멈추고 정지 이미지의 마스크는 기존 단일 마스크를 사용합니다.

시작 장애물은 손 흔드는 기본 한성냥이·꾸꾸꼬꼬·상찌 중 하나입니다. 첫 봄 낮·밤(0~2단계)에는 `CHICKEN_TYPES`, `HSUCAT_TYPES`, `SJ_TYPES`를 패턴 후보와 대기열에서 모두 제외합니다. 따라서 `GROUND_PATTERNS` 중 기본 세 종류로만 구성된 순서만 선택합니다. 날갯짓 지상·비행형은 첫 여름 낮인 2단계부터, 추가 한성캣은 첫 가을 낮인 4단계부터, 달리기·굴 파기 상찌는 첫 겨울 낮인 6단계부터 허용합니다. 상찌 무리·랜덤 점프·구덩이 탈출은 그다음 봄인 8단계부터 허용하며, 그 전에 생성된 기본·달리기 상찌는 지상 동작을 유지합니다. 재시작하면 누적 시간과 대기열을 초기화해 등장 조건을 복원합니다.

날갯짓 지상형의 y좌표는 `SCREEN_SIZE[1] - obstacle_height + CHICKEN_GROUND_OFFSET`입니다. `CHICKEN_GROUND_OFFSET=-2`를 적용해 이미지 하단을 y=358로 맞추므로 360픽셀 화면 안에서 네 프레임의 발 전체가 보입니다. 일반 지상 장애물의 `OBSTACLE_GROUND_OFFSET=7`보다 9픽셀 위에 배치하며 비행형의 위치는 변경하지 않습니다.

기본 상찌와 추가 상찌·묶음·굴 파기는 지상의 하단을 y=358에 맞춥니다. `SJ_GROUND_OFFSET=-2`를 사용하므로 기존 상찌 위치보다 9픽셀 올라가 발이 화면 아래로 잘리지 않습니다. 묶음의 점프 멤버는 이 지면에서 개별 y 오프셋만큼 올라갑니다. 굴 파기는 상태가 바뀌어도 112×64 크기와 하단 위치를 유지합니다.

흰색·갈색 비행형은 생성할 때 `FLYING_LEVELS=('low', 'middle', 'high')` 중 하나를 같은 확률로 골라 `chicken_flight_level`에 보관합니다. y좌표는 `ground_y - FLYING_HEAD_GAPS[level] - obstacle_height`이며, 상·중·하의 머리 기준 간격은 각각 72·2·-92픽셀입니다. 현재 높이 80에서 캔버스 상단은 y=90·160·254, 발끝은 y=170·240·334입니다. 상·중은 모든 지상 포즈에서 아래로 통과하고, 하는 몸과 겹치므로 점프로 넘어야 합니다. 중은 플레이어 이미지 상단 y=242 바로 위로 지나가 판단을 유도하되 날갯짓 자세 때문에 지상에서 갑자기 충돌하지 않게 합니다.

`obstacle_is_flying`은 세 높이에서 모두 참이며 `obstacle_requires_jump`는 비행형 중 `low`에만 참입니다. 표시와 충돌은 같은 y좌표·날갯짓 포즈를 사용합니다. 선택한 높이는 접근 중 바뀌지 않으며 정지·게임오버에서는 위치와 포즈가 멈춥니다. 새 생성 때 다시 높이를 선택하고 다른 종류나 재시작에는 선택 상태를 초기화합니다. 2단계 해금·기존 패턴의 논리 이름·원본 이미지·높이와 무관한 통과 10점은 유지합니다.

장애물은 항상 한 단위씩만 활성화하며 상찌 두·세 마리도 출현·다음 간격은 한 무리로 관리하고 득점만 마리별로 계산합니다. 전체 이미지가 화면 왼쪽으로 완전히 나간 뒤 다음 장애물을 생성합니다. 새 x좌표는 최소 화면 너비이며, 플레이어 너비와 접근 중 예상 속도·회복 시간을 반영해 더 멀리 배치할 수 있습니다. 자세한 간격 계산은 아래 난이도 규칙을 따릅니다. 이 접근 여유에는 화면 밖 이동도 포함되므로 화면에 보인 뒤의 반응 시간과 같지는 않습니다.

## 계절 슬롯과 난이도

낮 또는 밤 하나가 한 슬롯이며 기본 `DAY_NIGHT_INTERVAL=25`초입니다. `BACKGROUND_FILES`는 봄 낮·밤, 여름 낮·밤, 가을 낮·밤, 겨울 낮·밤의 8장입니다. 한 사계절은 8슬롯 × 25초 = 200초입니다.

`season.SeasonProgress`는 환경 시계와 슬롯 길이를 받아 진행 상태를 계산합니다. 기존 `difficulty.SeasonProgress` 경로에서도 같은 클래스를 사용할 수 있습니다. `GameState`가 노출하는 `total_slots_passed`는 누적 슬롯 번호, `current_slot`은 `total_slots_passed % 8`, `season_cycle_count`는 `total_slots_passed // 8`입니다. `DAY_NIGHT_INTERVAL`은 슬롯의 실제 길이를 결정하며, 장애물 해금·속도·난이도는 슬롯과 사이클을 기준으로 판단합니다. 따라서 슬롯 길이를 바꾸어도 해금 조건을 초 단위로 다시 수정할 필요가 없습니다. 슬롯 8에서 다시 봄 낮으로 돌아가도 누적 진행·속도·점수는 초기화하지 않습니다.

| 해금 슬롯 | 추가되는 유형·동작 |
| --- | --- |
| 0 | 기본 인사 한성냥이·꾸꾸꼬꼬·상찌 |
| 2 | 흰색·갈색 지상/비행 날갯짓 |
| 4 | 달리는 한성캣의 달리기·넘어짐, 거대 하품·책 낙하 한성캣 |
| 6 | 달리는 상찌·굴 진입 |
| 8 | 모든 장애물 점프 동작, 상찌 무리·굴 탈출 |

잠긴 유형은 후보와 대기열에서 제외합니다. 모든 점프는 생성 때 계획하므로 슬롯 경계를 지나도 이미 접근 중인 지상 장애물이 갑자기 점프하지 않습니다. 비행 날갯짓은 고정 높이로 이동하는 유형이므로 기존 여름 슬롯 2 해금을 유지합니다.

`profile_for_slot()`은 누적 슬롯에 맞는 `DifficultyProfile`을 반환합니다.

| 누적 슬롯 | 난이도 |
| --- | --- |
| 0~7 | 첫 사계절, 슬롯 경계마다 `EARLY_SPEED_INCREASE=0.07` 증가 |
| 8~15 | 두 번째 사계절, 슬롯 경계마다 `MID_SPEED_INCREASE=0.002` 증가, 간격 감소·연속 순서 증가 |
| 16+ | 세 번째 이후, 속도 증가 없이 기존의 어려운 패턴과 연속 순서 확률 증가 |

속도 공식은 `min(MAX_SPEED_MULTIPLIER, 1.07 ** min(slot, 7) × 1.002 ** min(max(slot-7, 0), 8))`입니다. 7슬롯에서 약 1.606배, 15슬롯부터 약 1.632배로 유지하며 `MAX_SPEED_MULTIPLIER=1.75`의 명시적 상한도 적용합니다. 후반 난이도는 무한 가속 대신 지상·공중 판단과 기존 유형의 순서·조합으로 높입니다.

사이클별 간격 목표 `CYCLE_RECOVERY_SECONDS=(1.2, 1.05, 0.9)`는 점차 짧아집니다. 실제 회복 시간은 이 목표와 `한 번의 전체 점프 시간 + MIN_RECOVERY_TIME(0.18초)` 중 큰 값입니다. 점프 시간은 현재 `JUMP_SPEED`·`GRAVITY`·`PHYSICS_HZ`로 계산합니다. 생성 위치는 회복 시간 동안 도달할 슬롯의 속도를 고려해 결정하므로 짧은 테스트용 슬롯에서 여러 번 가속해도 착지·재입력 여유가 줄어들지 않습니다. 동시에 하나의 장애물 단위만 이동하므로 서로 겹치는 불가능한 패턴을 만들지 않습니다.

`HARD_PATTERN_PROBABILITIES=(0.15, 0.45, 0.75)`는 해금된 기존 패턴 중 `HARD_PATTERNS` 풀을 우선 선택할 확률입니다. 우선 선택하지 않으면 어려운 순서를 포함한 전체 해금 풀에서 고릅니다. 따라서 이 수치는 어려운 패턴의 최종 등장 비율과 같지는 않습니다. `PATTERN_CHAIN_PROBABILITIES=(0.25, 0.65, 0.9)`는 선택한 순서 전체를 대기열에 넣을 확률이며, 나머지는 첫 장애물만 내보내고 다음에 다시 선택합니다. 사이클 2 이후에는 마지막 확률을 유지합니다. 각 유형의 점프·비행 높이 선택 확률과 안전 궤적은 별도 설정을 따릅니다.

`season.background_transition()`은 같은 계절 시계에서 이전·다음 배경 인덱스와 4초 전환 혼합도·밤 밝기를 계산해 `BackgroundTransition`으로 반환합니다. 백은 이를 기존 `background_from_index`, `background_to_index`, `background_alpha`, `night_alpha` 속성에 반영합니다. 프론트는 `GameAssets`로 받은 `background_stages` 8장을 같은 출력 크기·스크롤 위치에서 합성하며 `night_alpha`를 점수 글자색의 낮·밤 밝기 계산에 사용합니다.

`sync_background(state)`는 배경 인덱스 두 개와 혼합도를 함께 캐시합니다. 같은 알파값이더라도 다른 계절이면 다시 그리며, 공용 오버레이 표면에 대상 배경을 복사해 원본 이미지를 변경하지 않습니다. 정지·게임오버 중에는 그대로 유지하고 재시작 시 봄 낮을 즉시 복원합니다.

## 마스크 충돌

`assets.collision_mask`는 최종 출력 크기의 알파값이 `COLLISION_ALPHA_THRESHOLD`보다 큰 픽셀을 사용합니다. `assets.load_game_assets()`가 플레이어 4프레임과 기존 장애물·새 캐릭터의 포즈별 마스크를 시작 시 한 번 준비합니다. 기존 사이드 이미지는 프레임 크기·정렬 기준으로 유지하며 충돌 윤곽에는 실제 달리기 프레임을 사용합니다.

장애물은 높이의 설정 비율(최소 1픽셀)만큼 8방향으로 테두리를 깎습니다. 현재 설정 6%에서 높이 120의 장애물은 7픽셀, 높이 40의 상찌는 2픽셀, 높이 64의 굴 파기는 4픽셀입니다. 투명 여백을 채우거나 사각형으로 축소하지 않으므로 실제 윤곽 안쪽에 판정이 남습니다. 굴 진입·탈출은 표시용 구덩이와 별개인 몸체 전용 마스크를 사용하며, 진입 완료 후 빈 구덩이는 충돌하지 않습니다. 플레이어 마스크는 줄이지 않습니다.

알파 기준과 장애물 윤곽 축소 비율의 조절 지점은 `config.COLLISION_ALPHA_THRESHOLD`, `config.OBSTACLE_MASK_INSET_RATIO`입니다.

백은 사각형으로 후보를 거른 뒤 마스크 겹침으로 게임오버를 결정합니다. `int()`로 변환한 동일한 출력 좌표와 프레임 번호를 렌더링·충돌 양쪽에 사용합니다. 픽셀 검사는 물리 갱신 시점의 위치에서 수행하며 연속 궤적 전체를 검사하는 방식은 아닙니다.

## 자동 검사

Pygame의 기존 146개 검사는 기능별 통합 검사로 유지합니다. 새 모듈로 계산 위치를 옮겼지만 `GameState`의 공개 계약은 같으므로 테스트 파일을 이름만 바꾸거나 삭제·합치지 않았습니다. 리팩터링 전후에는 326개 계획·26,995프레임·828화면과 전체 자원·저장 파일 해시를 비교해 결과가 같은 것을 확인했습니다. 전체 회귀 검사와 실제 실행의 최종 결과는 [CHANGELOG](CHANGELOG.md)에 기록합니다. 웹 검사는 아래 별도 명령을 사용합니다.

```powershell
python -B -m unittest discover -s tests -v
python -B tools/verify_difficulty.py --output docs/DIFFICULTY_REPORT.json
```

모든 저장 검사는 임시 점수 파일을 사용하고 실제 `txt/high_score.txt`를 변경하지 않습니다. 첫 실행 검사는 `JumpBugi`의 시작 단계를 실제로 진행하며, 플레이 검사에서는 `reset()`으로 연출을 건너뜁니다. 회피 검사는 실제 이미지·프레임별 마스크와 Space 입력을 사용합니다.

| 검사 | 확인하는 동작 |
| --- | --- |
| `test_startup.py` | 첫 화면과 준비된 이미지의 전체 픽셀 일치·원본 보존·콘텐츠 cover와 중앙 crop, 대기 화면의 시작·조작 안내, 흰 배경 달리기, 스크롤 중 배경 페이드, 플레이 연속성·시작 입력 소비 |
| `test_game.py`, `test_collision.py` | 입력·점프·착지·달리기, 픽셀 마스크와 테두리 완화, 게임오버·재시작·출력 좌표 |
| `test_obstacle_patterns.py`, `test_hsucat_obstacles.py`, `test_sj_obstacles.py` | 계절별 해금, 후보·대기열의 잠긴 유형 제외, 패턴 순서·등장 간격·초기화 |
| `test_greeting_jumps.py`, `test_sj_jumping.py`, `test_running_hsucat.py` | 첫 사계절 점프 제한, 낮은·높은 점프와 혼합 상찌, 공중 포즈 고정, 달리는 캣의 달리기·넘어짐·화면 밖 높은 점프·뛰어넘는 낮은 점프 |
| `test_giant_hsucat.py`, `test_book_hsucat.py`, `test_sj_holes.py` | 한 번 진행 후 자세 유지, 하품 속도, 책 낙하, 굴 진입/탈출 속도와 몸체 전용 마스크·빈 구덩이 안전 |
| `test_flying_levels.py` | 상·중·하 선택, 상·중 아래 통과, 하 점프 회피, 중에서 불필요한 점프의 충돌 |
| `test_scoring_speed.py`, `test_underpass_scoring.py` | 생존 점수·모든 동작의 통과 10점, 상찌 마리별 득점·부분 통과 후 충돌·중복 방지·저장·정지·재시작 |
| `test_seasons.py` | 낮·밤 8장 순서, 전환 경계·혼합·스크롤, 겨울에서 봄 복귀, 정지·재시작 |
| `test_difficulty.py` | 9개 검사: 1·20·25·30초 슬롯의 경계·해금, 첫 사이클의 모든 점프 금지, 생성 시 계획 유지, 속도 상한·사이클 확률, 착지 후 재입력 여유, 정지·재시작 |
| `test_verifier.py` | 4개 검사: 분리된 안전 구간의 보고, 슬롯별 동작 후보, 고정된 생성 계획의 재현, 실제 이미지의 계획별 회피·마리별 점수 |

해금·난이도 경계 검사는 슬롯을 기준으로 하며, 슬롯 길이를 바꾼 경우에도 같은 단계에서 해금되는지 확인합니다. 실제 회피는 30·60·120FPS 등 여러 프레임 속도에서 검사합니다. `tools/verify_difficulty.py`의 결과는 자동 입력으로 확인한 이론적 회피 가능성과 탐색 범위의 표본이며, 사람의 반응 시간이나 실제 조작감을 보증하지 않습니다. 최종 명령·검사 수·연속 플레이 결과는 [CHANGELOG](CHANGELOG.md)에 기록합니다.

2026-11-22 [난이도 보고서](DIFFICULTY_REPORT.json)는 현재 `DAY_NIGHT_INTERVAL=25`, `MID_SPEED_INCREASE=0.002` 설정으로 재생성한 결과입니다. 0·2·4·6·7·8·15·16·64의 9개 슬롯에서 해금된 유형·동작·비행 높이·상찌 무리 조합을 고정했습니다. 각 입력은 새 상태에서 120Hz로 진행하고 x=80~400을 4픽셀 간격의 81개 지점으로 탐색합니다. 337개 슬롯·계획 조합의 27,297회 입력 시뮬레이션에서 각각 안전한 입력 구간이 있었으며 `passed=true`, `failures=[]`를 확인했습니다. 끊어진 안전 구간은 합쳐서 보고하지 않습니다. 상찌 출발 시점의 무작위 흔들림은 12.5픽셀의 중앙값으로 고정하며 그 밖의 동작은 계획마다 분리합니다. 보고서 날짜는 실행 호스트와 사용자 기준일이 일치하는 2026-11-22이며 수동 보정하지 않았습니다.

연속 검사는 고정 시드 20261120으로 실제 Space 이벤트를 넣고 프레임마다 상태를 갱신하며 1초마다 화면을 출력합니다. 현재 25초 슬롯에서 30·60·120FPS 각각 600초를 무충돌로 완료했고 마지막 속도 배율은 모두 약 1.631655배였습니다. 점수는 각각 6,240·6,240·6,250점이며 생존 600점과 통과 보너스 5,640·5,640·5,650점의 합과 일치했습니다. 통과한 장애물 단위는 각각 425·425·426개로 프레임 속도별 교체 횟수에는 작은 차이가 있었습니다. 상찌 무리는 마리별 보너스를 주므로 통과한 장애물 단위 수와 보너스의 10점 단위 수는 같지 않습니다. 이전 5초 슬롯 검증은 [CHANGELOG](CHANGELOG.md)의 2026-11-21 기록으로 보존합니다.

## 웹 이식본 구조

웹 실행은 Pygame을 호출하지 않습니다. `web/`에는 실행에 필요한 PNG와 충돌 마스크가 포함되어 있어 폴더만 복사해 정적 HTTP 서버로 제공할 수 있습니다. Node·Pygame은 각각 개발 검사·자산 재생산 때 사용합니다. `serve.py`는 정적 파일을 전달하는 개발 서버이며 점수 계산이나 저장을 수행하지 않습니다.

```text
브라우저 → index.html → style.css
                     → src/app.js → src/engine.js
                                  → src/storage.js
                                  → src/audio.js → assets/audio/ MP3
                                  → assets/manifest.json → PNG

자산 재생산만: web/tools/export_assets.py → desktop_prototype/assets.py / config.py
                                        → web/assets/ PNG·마스크
```

| 파일 | 현재 책임 |
| --- | --- |
| `web/index.html` | 640×360 Canvas, 시작·정지·결과 오버레이, 고정 HUD와 기록판의 DOM |
| `web/style.css` | 화면 배치·아이콘·색상, PC 두 열과 좁은 화면 한 열 전환 |
| `web/src/app.js` | 이미지 선로딩, 상태 전환, 프레임 루프, Canvas 렌더링, 키보드·터치 입력, UI·결과 저장 연결 |
| `web/src/engine.js` | `RULES`, `GameEngine`, 물리·해금·패턴·포즈·충돌·통과 점수·계절·난이도 |
| `web/src/seasonal-events.js` | 기존 계절 구간의 첫 사계절 보호·1회 무작위 예약, 9종 환경 물리·열기·지면 접촉·메모리 요약 |
| `web/src/seasonal-vfx.js` | v2 실행용 PNG 9종, 시간 기반 비·바람·꽃잎·낙엽·눈·접촉 입자, 이벤트 HUD와 개체 상한 |
| `web/src/storage.js` | `PlayerStore`, 브라우저 ID·랭킹 UUID·사용자 목록·닉네임 전환·사용자별 결과 |
| `web/src/api.js` | 출처 판별·`BrowserServerSync` 사용자 선택과 기존 `LocalServerSync`의 UUID별 자격·시작·대기열·재시도·공동 기록 조회 |
| `web/src/audio.js` | `GameAudio`, 인트로 음악 반복·입력 후 재생 허용·효과음·음소거 설정. 게임 규칙·점수·기록 전송과 분리 |
| `web/assets/manifest.json` | 자산 경로·크기·포즈별 이진 마스크. PNG와 함께 사용 |
| `web/serve.py`, `start_web.bat` | 웹 폴더만 제공하는 로컬 HTTP 서버와 Windows 실행 래퍼 |
| `web/tools/export_assets.py` | `desktop_prototype/`에서 준비한 프레임·마스크를 읽어 `web/assets/`에 내보내기 |
| `web/tests/`, `web/tools/browser-smoke.mjs` | Node 엔진·저장·API 클라이언트 검사와 실제 브라우저의 PC·모바일 모사 검사 |

### 웹 시작과 한 프레임

`load()`가 manifest와 PNG를 모두 불러온 뒤 `GameEngine`을 만들고 `splash → ready → transition → playing → gameover` 순서로 진행합니다. `splash`는 2초이며, `ready`는 입력할 때까지 전체 인트로 그림을 유지합니다. `transition`은 1.25초 배경 페이드와 부기 달리기·스크롤을 연결합니다. Pygame과 달리 웹의 `ready`는 흰 배경 달리기 화면이 아닙니다. 재시작은 `engine.reset()` 후 바로 `playing`으로 갑니다.

`requestAnimationFrame(frame)` → 실제 시간차 `dt` 계산 → 단계에 따라 `engine.update(dt)` → `draw()` → `refreshUI()` 순서입니다. 일시정지는 `phase`를 바꾸지 않고 `engine.paused`로 관리합니다. 창·탭 이탈은 자동 정지하며 복귀 후 사용자가 재개합니다. 시작 입력과 점프 입력, 게임오버 재시작 입력은 현재 단계에서 분리합니다.

엔진은 실제 경과 시간으로 생존 점수·계절을 계산하고, 이동 적분은 한 프레임 최대 0.1초로 제한합니다. 빠른 이동은 추가로 작은 단계로 나눠 충돌을 검사합니다. 따라서 장시간 멈춘 브라우저의 이동을 한 번에 보충하지 않습니다. 렌더러와 충돌은 `drawParts`의 같은 포즈·정수 좌표를 사용하며, `masksOverlap()`이 내보낸 마스크의 겹친 `1` 픽셀을 검사합니다. 굴 구덩이는 몸체 전용 마스크 덕분에 빈 상태에서 안전합니다.

### 웹 계절 환경 이벤트

2026-12-27 구현한 웹은 기존 사계절 낮밤 배경 위에 v2 PNG 9종과 환경 물리·실시간 VFX를 연결한다. 2026-12-28 기능 `9699da7`을 공식 웹에 반영했으며, 실제 설정·실행·검증 범위는 [계절 이벤트 관리본](SEASONAL_EVENTS.md)을 따른다. 첨부 V4 원문과 실제 대화의 Git·문서 정리 지시는 [프롬프트 기록](prompts/2026-12-27-seasonal-events.md)에 구분한다.

`GameEngine.seasonWindow`는 기존 `totalSlots`의 낮밤 쌍에서 실제 계절·순번·시작/종료·현재 시각을 읽는 뷰다. `RULES.slotSeconds`를 복제한 새 계절 시계는 만들지 않는다. `SeasonalEvents.synchronize()`는 실제 계절 순번이 달라질 때만 보호/발생 여부·후보·예고 시작·유지시간을 한 번 정한다. 시작 포함 첫 4계절은 효과가 없고 다섯 번째 계절부터 발생 가능하다. 낮밤 변경·배경 타일 반복·이벤트 종료에서 재추첨하지 않는다.

환경 속도는 실시간 난이도에 분리한 계수를 곱해 배경·장애물·환경 오브젝트에 같이 적용한다. `GameEngine.jump()`가 초기 속도·중력 계수를 고정해 진행 중 점프는 계절 경계에도 유지한다. 웅덩이·빙판은 지상 발 영역의 접촉만 검사하고, 위험 낙엽은 기존 장애물 충돌·점수에 얕은 시각 더미만 붙인다. 시각 파티클에는 물리 충돌·득점이 없다. 기존 일시정지·탭 숨김 정책과 메인 루프를 함께 사용한다.

`SeasonalVFX`는 지면 PNG → 기존 장애물·부기 → 공중 파티클·돌풍 → 이벤트 HUD 순서로 그린다. 제공 원본과 시안은 보존하고 알파 영역·표시 크기를 정리한 별도 `assets/v2/runtime/` PNG를 미리 불러온다. 이벤트 종료는 새 입자를 멈추고 계절 경계·게임오버·재시작은 잔여 상태를 비운다. API·DB·운영 분석 필드 확장은 이번 구현에 포함하지 않는다.

결과의 `max_speed`는 기존 API 계약의 슬롯 기준 `engine.speedMultiplier`를 유지한다. 이벤트가 포함된 순간 세계 속도는 별도 `effectiveSpeedMultiplier`이며, 기존 결과 필드를 실제 이벤트 포함 최고 물리 속도로 바꾸지 않는다. 이벤트 요약은 접속 메모리 최대 64개이고 서버에 전송하지 않는다. `?seasonDebug=1`은 접속 전체에서 판 시작·결과 저장·전송을 생략하는 연습 모드다.

### 웹 오디오 연결본

사용자가 안드로이드 크롬에서 보고한 “덜컥” 소리는 2026-12-04 동일 MP3 직접 재생에서도 들린다고 확인했다. 후속 편집 요청에 따라 원본을 보존하고 `tools/clean_jump_audio.py`로 첫 상승음 0.22초를 추출·필터링·페이드한 `bugijump-clean.wav`를 사용한다. 아래 원본 MP3 연결·유지 설명은 이 편집 전의 이력이다.

2026-12-04 공개판 점검에서도 별도 터치음은 없다. 입력의 `unlockAudio()`는 재생 허용을 처리하며, 성공한 점프만 `bugijump.mp3`를 재생한다. 최고점 알림과 충돌 종료음은 각 이벤트에서 독립적으로 재생한다. 공개 Chrome/Edge PC·모바일 터치 모사 27묶음과 오디오 22개 검사의 범위는 [최신 점검](WEB_REVIEW.md#2026-12-04-공개-웹-점프터치-소리-점검)을 따른다. 아래는 최초 연결 당시의 기록이다.

2026-12-01 소스 `20261201-audio-1`은 사용자 MP3 4개를 정적 자산으로 사용합니다. `GameAudio`는 인트로 `splash`·`ready`에서 `titlemugic.mp3`를 HTML Audio로 반복하며 단계 사이에 되감지 않습니다. 시작 연출로 나가면 멈추고, 새 접속의 인트로에서는 다시 재생을 시도합니다. 자동 재생이 차단되면 소리 버튼 또는 첫 실제 입력에서 허용을 요청하며 타이머로 강제 재시도하지 않습니다.

효과음 3개는 브라우저 Web Audio로 비동기 준비합니다. `app.js`는 성공한 `engine.jump()`에만 점프음, 충돌 종료에 종료음 한 번을 연결합니다. 판 시작 시 본인 `player_id`의 기존 결과 유무와 `store.best`를 고정하고, 프레임 갱신 뒤 종료 처리 전에 점수를 관찰합니다. 기존 본인 최고점을 처음 엄격히 초과할 때 갱신음 한 번을 내며 첫 기록·동점·예시/다른 사용자의 기록은 기준으로 삼지 않습니다. 기존 0점 기록은 인정하고, 같은 프레임의 초과와 충돌 종료는 각각 한 번 알릴 수 있습니다.

음소거 선택은 `jumpbugi.web.v1.sound-muted`에만 저장하며 기존 사용자·기록·대기열 키는 유지합니다. 숨김·음소거·일시정지는 재생 중인 효과음을 멈추고, 복귀한 인트로만 음악 재개를 시도합니다. 준비 전 발생한 효과음은 나중에 재생하지 않으며 음원 실패는 게임·저장을 막지 않습니다. 새 패키지·서버·DB·점수 검증·보호 정책 변경은 없습니다. Node **106개(오디오 22개 포함)**와 Chrome·Edge PC/Chrome 모바일 모사의 실제 음원 **27묶음 PASS**입니다. 운영 API는 모의했으며 실물 청취·이 버전의 공개 배포는 미확인입니다. [검사 기록](WEB_REVIEW.md)을 따릅니다.

### 웹 화면·규칙·저장 경계

웹의 논리 크기는 640×360이며 부기 위치는 `RULES.playerX=25`입니다. CSS 확대와 별개이고, 고해상도 화면의 실제 Canvas 해상도는 `syncCanvasResolution()`에서 최대 2배로 보정합니다. 가로로 넓힌 영역에 맞춰 장애물 동작 기준을 부기의 x좌표에 연결하며, 장애물 간격은 화면 폭의 비율로 일괄 확대하지 않습니다. 해금·속도·통과 점수 규칙은 Pygame에서 이식했고, 현재 슬롯 길이는 두 버전 모두 25초입니다. Python 설정을 수정해도 JavaScript `RULES`가 자동으로 바뀌지는 않습니다.

너비 1001px 이상에서는 게임·기록이 약 3:1의 두 열이며 카드 높이를 맞추고 기록 목록 내부에서 스크롤합니다. 1000px 이하와 터치 가로 화면은 한 열입니다. 게임 아래 SCORE·TIME 줄과 기록판 컨테이너는 상태 변경 중에도 같은 자리를 유지하며, 기록 항목만 갱신합니다. 모바일도 동일한 `GameEngine`을 사용합니다.

결과는 게임오버 때 `recorded` 가드로 한 번만 저장합니다. `PlayerStore`는 기존 `jumpbugi.web.v1.identity`·`results`를 유지하고 `browser-id`·`profiles`를 추가합니다. 기존 identity의 UUID·이름·기록을 사용자 목록에 보존합니다. 정적 모드는 현재 UUID의 결과·최고 기록 최대 50개와 상위 5개를 표시합니다. 다른 UUID의 결과를 새 사용자의 보관 상한 때문에 제거하지 않습니다. 저장소 차단 시 접속 메모리를 사용하며 Pygame 점수 파일과 독립적입니다. 서버 모드는 로컬 저장 후 API 전송을 추가합니다.

`PlayerStore.setNickname()`은 기존 문자·길이 검증을 유지합니다. 다른 이름이면 새 identity 객체와 UUID를 만들고 개인 최고값을 0부터 집계합니다. 이전 객체·UUID·이름·결과는 수정하지 않습니다. 현재 이름 재저장은 전환하지 않으며 과거 이름을 재사용해도 새 UUID입니다. 브라우저 ID는 별도로 유지하고 서버에 전송하지 않습니다. 기존 편집 UI·입력 제한을 유지하며 개인 최고 표시는 **현재 사용자 최고**로 구분합니다.

정적 기록판은 사용자별 한 행이 아니라 플레이 결과 상위 5행입니다. `renderLeaderboard()`는 서버 모드가 꺼진 정적 모드에서 현재 identity와 같은 `player_id`의 행에 현재 닉네임을 표시합니다. 여러 판의 시간·점수가 달라도 같은 이름으로 바뀌어 보이는 이유이며, 원본 결과의 당시 닉네임을 덮어쓰지는 않습니다. 서버 공동 기록은 사용자별 최고 한 행과 현재 `players.nickname`을 표시하므로 정적 모드와 행의 단위가 다릅니다. 2026-11-28의 정적 사용자별 집계 대안은 검토 후 원복했으며 현재 구조에 포함하지 않습니다.

2026-11-29 `6215829`로 공개한 UI는 서버 모드의 `leaderboard=null`을 최초 미응답, `[]`를 정상 빈 응답으로 구분합니다. 최초 응답 전에는 스켈레톤, 실패 시에는 오류·재시도 상태를 표시하며 로컬 순위를 대체 표시하지 않습니다. 마지막 정상 서버 목록은 갱신·오류 중에도 유지하고 보이는 행이 같으면 DOM을 다시 만들지 않습니다. 새로고침 버튼도 같은 노드를 유지해 키보드 포커스와 스크롤 변화를 줄입니다. 게임 결과의 로컬 저장·전송 대기열·서버 계약은 그대로이며 공개 검증 범위는 WEB_REVIEW를 따릅니다.

2026-12-01 후속 소스 `20261201-offline-2`도 이 목록 유지 방식을 따릅니다. 정상 연결·로딩·갱신 완료 문구는 비워 두며 실제 오프라인이나 새 저장 실패만 간결하게 안내합니다. 기존 거부 기록이 남아 있더라도 정상 조회·재접속·새 유효 판 저장이 끝나면 `saveIssue=null`로 안내를 지웁니다. 거부 원본·`.status`는 그대로 남으므로 화면 안내와 내부 보존 상태는 별개입니다. 이 v2 소스의 Node 84개 PASS와 아래 v1의 공개 확인을 구분합니다.

```powershell
python -B web/serve.py
# 아래 두 명령은 web 폴더에서 실행
node --test tests/*.test.js
node tools/browser-smoke.mjs http://127.0.0.1:8000/
```

브라우저 검사의 `.qa/` 화면·프로필·보고서는 Git 추적에서 제외합니다. 검사 범위와 최신 결과는 [WEB_REVIEW](WEB_REVIEW.md), 초보자용 읽기 순서와 실습은 [WEB_STUDY](WEB_STUDY.md), 실행·휴대폰 접속은 [웹 README](../web/README.md)에 정리합니다. 설계 지침은 이식 의도를 설명하는 문서이며 현재 구현 여부는 코드와 이 구조 문서를 기준으로 확인합니다.

### 웹의 시작·종료와 결과 처리

```mermaid
sequenceDiagram
    participant User as 사용자
    participant App as app.js
    participant Engine as GameEngine
    participant Store as PlayerStore
    participant Local as localStorage
    App->>Store: 생성 / 기존 identity·results 읽기
    Store->>Local: getItem / JSON.parse
    App->>App: manifest fetch / PNG 선로딩 / load()
    App->>Engine: new GameEngine(manifest)
    App->>App: splash → ready
    User->>App: 시작 키·버튼·터치
    App->>App: transition → playing
    loop requestAnimationFrame
        App->>Engine: update(dt)
        Engine-->>App: 위치·점수·drawParts·gameOver
        App->>App: draw() / refreshUI()
    end
    App->>App: finishRun() / recorded 가드
    App->>Store: recordRun(점수·시간·장애물·속도·기기)
    Store->>Local: JSON.stringify / setItem
    App->>App: gameover / 결과·기록판 표시
    User->>App: Enter·재시작 버튼
    App->>Engine: reset()
    App->>App: playing / recorded=false
```

위 그림은 두 모드가 공유하는 게임·로컬 저장 흐름입니다. `load()`의 `fetch('./assets/manifest.json')`는 정적 파일 로딩이고, 서버 통신은 별도 `api.js`가 담당합니다. `finishRun()`은 한 판을 한 번만 로컬에 기록한 뒤 서버 모드일 때 같은 결과를 `LocalServerSync.submit()`에 전달합니다. 브라우저 창 닫기·미완료 판을 별도로 기록하는 동작은 없습니다. 탭 이탈은 자동 정지하고, 재개는 사용자 입력을 기다립니다.

## 기술 적용 근거와 두 버전의 차이

아래 이유는 현재 코드에서 확인할 수 있는 구조의 특성입니다. 작성 당시의 모든 기술 선택 배경을 복원한 기록은 아닙니다.

| 선택·차이 | 현재 적용과 의미 |
| --- | --- |
| Python/Pygame | 창·이벤트·시간·Surface·픽셀 마스크를 Pygame으로 처리. 게임 규칙은 Python 함수·클래스로 추적할 수 있음 |
| HTML/CSS/JavaScript·Canvas | 브라우저 기본 API로 화면·입력·저장을 구성. 현재 런타임 프레임워크·번들 빌드 의존성 없음 |
| 정적 파일·GitHub Pages | 준비된 `web/` 자산을 호스팅. Python 게임을 웹 서버에서 실행하지 않음 |
| JSON manifest | 프레임 파일·치수·충돌 마스크를 브라우저로 전달. PNG와 함께 관리하고 필요 시 exporter로 재생성 |
| FastAPI·Pydantic | 로컬의 같은 출처 정적 웹/API, 공개 모드의 CORS·브라우저 소유권·시작/결과 검증·요청 제한 |
| PostgreSQL·psycopg | UUID 키·외래키·값 제약·트랜잭션·SQL 조회로 사용자와 한 판 결과를 영속 저장 |
| 검사 도구 | Python `unittest`·Node 내장 테스트, 설치된 Chrome/Edge를 쓰는 브라우저 검사. Node는 게임 실행 필수 조건이 아님 |
| 논리 화면·출력 | Pygame 480×360·플레이어 x=0, 웹 640×360·x=25. 웹 CSS 크기·Canvas DPR 보정은 논리 물리 좌표와 구분 |
| 시작·입력 | Pygame의 흰 대기 화면과 키보드/창 종료, 웹의 인트로 대기와 DOM 버튼·터치·탭 이탈 정지 |
| 규칙의 관리 | Python `config`와 JS `RULES`는 별개. 한쪽 수치 수정이 다른 쪽을 자동 변경하지 않음 |
| 저장 | 데스크톱 최고점수 TXT와 브라우저 결과 JSON은 독립적. 로컬 서버 모드·허용한 Pages만 PostgreSQL 제출을 추가하며 Pygame 기록은 동기화하지 않음 |

## GitHub Pages 배포 경계

2026-12-04 웹/API `0.2.0`·게임 기록 계약 `0.1.0`·웹 태그 `20261203-offline-analysis-1`을 운영 반영했다. 기능 커밋 `282b08d`의 공식 Actions verify/deploy가 성공했고 공개 13파일·manifest·실제 운영 저장이 통과했다. 최종 문서 반영은 기능 로직 변경 없이 별도 commit으로 관리하며 [최종 보고서](OFFLINE_ANALYTICS_RELEASE_2026-12-04.md)의 기능 SHA와 실제 최신 Git/배포 manifest를 구분한다.

[상위 배포 워크플로](../../.github/workflows/deploy.yml)는 공식 `gusdnrdl11/jumpbugi/main`의 웹·API 호환 검사 관련 변경 또는 수동 실행에서 기존 `./jumpbugi/web`을 업로드합니다. 튜터링 Pages와 배포 워크플로는 꺼져 있고 저장소 조건도 적용합니다. 공개 배포와 소스 동기화는 구분하며 [12월 2일 배포 점검](DEPLOYMENT_AUDIT_2026-12-02.md)을 따릅니다.

식별 개선의 공개 확인 이력은 **`20261202-identity-1`**, 기능 commit은 `d0902ce`다. 당시 공식 Pages의 13파일·commit manifest 일치를 확인했다. HTML과 storage/API/audio 모듈 캐시 태그를 함께 관리한다. 이전 오디오·오프라인 검증은 각 날짜의 기록으로 보존하고 최신 배포 결과와 구분한다.

`docs/`·`server/`·Pygame 소스는 업로드 경로 밖입니다. 소스 문서의 상대 링크가 저장소에서 유효해도 Pages에 대상이 함께 배포된다는 뜻은 아닙니다. `serverConfiguration()`은 loopback `?server=1` 또는 정확한 개인 Pages 출처·`/jumpbugi/` 경로를 판별합니다. 후자는 별도 Oracle HTTPS API를 호출하며 Pages가 Python·DB를 실행하는 구조가 아닙니다. CORS의 Origin은 경로를 포함하지 않는 `https://gusdnrdl11.github.io` 하나입니다. 배포 경로·워크플로·웹 자산은 유지합니다.

<a id="향후-백엔드-연동-계획"></a>

## 로컬 API와 PostgreSQL

Windows 로컬 모드는 기존 동작을 유지하고, 같은 소스에 공개 API 모드를 추가했습니다. [server README](../server/README.md)는 모드·실행 명령, [BACKEND](BACKEND.md)는 로컬 절차와 날짜별 검증, [CLOUD_DEPLOYMENT](CLOUD_DEPLOYMENT.md)는 실제 운영 점검·전환 절차, [BETA_RELEASE](BETA_RELEASE.md)는 최신 배포 판정을 관리합니다. 이전 `#향후-백엔드-연동-계획` 앵커는 유지합니다. 아래 순서도는 로컬 모드이며 공개 온라인 판은 같은 run_id로 서버 시작을 확인합니다. 새 명시적 오프라인 판의 별도 분석 경로는 아래 절에서 구분합니다.

```mermaid
sequenceDiagram
    participant App as app.js / PlayerStore
    participant Sync as LocalServerSync
    participant API as 같은 출처 FastAPI
    participant DB as PostgreSQL
    App->>Sync: 시작: 명시적 loopback 서버 모드
    Sync->>API: POST /api/players
    API->>DB: 사용자 등록 또는 닉네임 갱신
    Sync->>API: GET /api/leaderboard
    App->>App: 닉네임 변경: 기존 A 보존·새 UUID B 생성
    App->>Sync: B 등록·A 대기는 A 원본으로 유지
    Sync->>API: POST /api/players
    API->>DB: B 신규 등록·기존 A 유지
    Sync->>API: GET /api/leaderboard
    App->>App: 게임오버: recordRun → localStorage
    App->>Sync: submit(같은 run_id 결과)
    Sync->>Sync: 전송 대기열 먼저 저장
    Sync->>API: 등록 확인 → POST /api/runs
    API->>API: RunInput 형식·범위 검증
    API->>DB: 중복 run_id 확인 / INSERT / commit
    DB-->>API: 저장 결과 반환
    API-->>Sync: 저장 응답
    Sync->>Sync: 성공한 대기 항목 제거
    Sync->>API: GET /api/leaderboard?limit=5
    API->>DB: 사용자별 최고 결과 SQL 조회
    API-->>Sync: 공동 기록 응답
    Sync-->>App: onChange로 공동 기록 표시
```

### 파일·함수·실행 경계

`server/local.py`의 `setup()`은 고정한 PostgreSQL Windows 실행 파일의 체크섬을 확인하고 `%LOCALAPPDATA%\JumpBugi`에 클러스터·비공개 설정을 준비합니다. DB 기본 주소는 `127.0.0.1:55432`이며 데이터베이스는 `jumpbugi_local`입니다. `run`은 관리 DB를 시작하고 비공개 연결 정보를 앱 프로세스의 `DATABASE_URL`로 전달한 뒤 `server.main:app`을 `127.0.0.1:8000`에서 실행합니다. API 종료와 DB 종료는 별개이고 기존 데이터는 초기화하지 않습니다.

`server/main.py.create_app()`은 입력 모델·API와 모드별 경계를 구성합니다. 로컬은 마지막에 정적 `web/`를 마운트하며 DB가 없으면 정적 제공을 유지하고 API는 503을 반환합니다. 공개 모드는 정적 파일·OpenAPI 문서를 제공하지 않고 `PublicBoundary`·정확한 CORS·해시 자격·서버 시작 검사로 API를 제한합니다. 공개 health의 `mode: public`으로 모드 적용을 확인합니다. 요청마다 연결을 열어 커밋·롤백하며 DB 오류에 접속 비밀값을 넣지 않습니다.

| API 함수 | 경로와 역할 |
| --- | --- |
| `health()` | `GET /api/health`, 실제 DB 연결 검사 |
| `register_player()` | `POST /api/players`, 현재 이름 2~12자 검증, 신규 201 / 기존 UUID 이름만 갱신 200 |
| `start_run()` | 공개 전용 `POST /api/run-start`, Bearer 소유권 확인 후 서버 시작 시각 발급·동일 시작 재조회 |
| `record_run()` | `POST /api/runs`, 신규 201 / 같은 ID·내용 재시도 200 / 다른 내용 409 |
| `list_runs()` | `GET /api/runs?player_id=...`, 최근 결과 최대 50개 |
| `leaderboard()` | `GET /api/leaderboard`, 사용자별 최고 결과 최대 100개, 기본 5개 |

`schema.sql`의 `players`는 UUID·닉네임·등록 시각, `runs`는 기존 결과와 수신 시각을 보관합니다. 공개 모드의 `player_credentials`는 Bearer 해시, `run_starts`는 소유자와 서버 시작 시각을 추가 보관하며 기존 행을 변환·삭제하지 않습니다. run_id 기본키·player_id 외래키·값 제약과 사용자별 최고 기록 정렬은 유지합니다. 브라우저의 `played_at`과 DB의 `received_at`은 서로 다른 시각입니다.

`PlayerInput.nickname`은 등록 이름 2~12자, `RunInput.nickname`은 과거·대기 결과의 기존 1~40자 입력입니다. 서버의 기존 UUID 등록/이름 갱신 기능은 그대로지만 웹의 닉네임 변경은 새 UUID 등록을 사용합니다. `leaderboard()`는 각 UUID의 등록 이름, `list_runs()`는 당시 이름을 반환합니다. 같은 이름의 다른 UUID는 별도 사용자입니다. 기존 네 테이블·소유권·공식 점수/시작 검증과 API 경로는 유지하고 분석용 신규 객체만 추가합니다.

### 검증 기록과 미검증 분석 기록

`runs`는 계속 공식 랭킹의 유일한 결과 입력입니다. `offline_analysis_runs`는 새 명시적 오프라인 판의 원래 UUID·당시 이름·결과·플레이/서버 수신 시각을 별도 보관합니다. `run_ingest_registry`의 UUID 기본키와 경로 예약은 동일 판이 온라인/분석 두 경로에 저장되는 것을 막습니다. 인증된 온라인 예약은 결과 검증 전 별도 commit하므로 뒤의 검증 실패와 함께 사라지지 않습니다. 미검증 기록의 랭킹·경품 제외는 신뢰 경계이며 실제 오프라인 플레이의 진위를 증명하는 기능이 아닙니다.

```mermaid
flowchart LR
    Original["기존 UUID별 원본 큐"] --> Registry["등록 확인 · UUID별 최초 수집 경로"]
    Registry --> Verified["온라인 시작·점수 검사 통과 → runs"]
    Registry --> Offline["새 명시적 오프라인 → offline_analysis_runs"]
    Verified --> Rank["기존 공식 랭킹"]
    Verified --> View["play_analysis 조회 뷰"]
    Offline --> View
    View --> CSV["검증 종류별 DBeaver·별도 CSV"]
```

뷰의 `verified_online`은 새 온라인 검증 근거가 있는 신규 결과, `ranked_legacy`는 소급 인증하지 않은 기존 랭킹 결과, `unverified_offline`은 분석용 미검증 결과입니다. 기존 조회 계정의 `players`·`runs` SELECT는 유지하고 승인된 추가 범위는 이 뷰 SELECT뿐입니다. 원시 분석 테이블·registry·자격 정보·쓰기 권한은 주지 않습니다. 기존 CSV와 합친 `play_analysis.csv`도 구분합니다.

브라우저는 새 판 시작 때 `cloud-pending.capture.run.<run_id>`와 `.capture.origin.<run_id>`에 종류/소유권 메타데이터를 별도 보존합니다. 공유 `.capture`·`.status` 맵은 보조 자료이며 큐 결과 원본은 바꾸지 않습니다. 명확한 오프라인 판만 API `0.2.0`과 `offline_analysis_v1` 지원을 확인한 뒤 분석 형식으로 전송합니다. 구형 보류나 새 출처 정보 유실은 임의 재분류하지 않고 보존합니다. ACK는 원본 필드와 분석 종류·제외 플래그까지 맞아야 해당 대기만 제거합니다.

새 분석 수집에도 기존 7일·게임 범위·소유권·요청 제한을 적용합니다. 잔여 1,000,000,000 bytes 미만이면 신규 분석 저장을 보류하되 동일 저장 원본 ACK와 기존 온라인 흐름은 유지합니다. 이 검사는 누적 DB·인덱스·백업 크기의 절대 상한이 아닙니다. 복구 시 `JUMPBUGI_OFFLINE_ANALYSIS=0`으로 수집만 중단하고 registry 온라인 검사는 유지합니다. 분석 행/경로 예약이 생긴 뒤 registry를 모르는 구형 서버로 무조건 되돌리지 않습니다.

화면에서는 `canEditNickname()`이 시작 대기(`ready`)·게임오버(`gameover`)에서만 편집을 허용합니다. 기존 disabled·포커스·전체 선택·게임 키 차단은 유지합니다. `saveNickname()`은 새 identity를 만든 뒤 `BrowserServerSync.syncIdentity(newIdentity)`를 호출합니다. 이전 클라이언트는 원래 identity·자격으로 대기 기록을 처리하며 새 클라이언트는 새 UUID를 등록합니다. 취소는 저장·서버 요청을 만들지 않습니다.

편집 폼의 `keydown`은 게임 입력으로 전파하지 않고, 폼이 열려 있으면 폼 밖으로 포커스가 이동해도 전역 게임 키 처리를 건너뜁니다. 한글 조합 중 Enter는 제출하지 않으며 일반 Enter는 저장, Esc는 취소합니다. 시작·재시작 버튼을 직접 누르면 해당 상태로 전환하면서 편집기를 닫습니다. 닉네임 변경을 위해 진행 중인 게임을 자동 정지시키는 동작은 없습니다.

### 전송 실패·기록·신뢰 경계

`BrowserServerSync`는 현재 UUID와 저장된 사용자 목록 중 대기 기록이 있는 UUID의 기존 `LocalServerSync`를 구성합니다. 공유 대기 키·status·재시도·ACK 검사는 유지하며 각 클라이언트가 자기 UUID의 결과만 처리합니다. 사용자별 활성 대기 상한은 모드별 50개이고 거부 원본은 따로 보존합니다. 출처 불명 UUID를 현재 사용자로 바꾸거나 임의 선점하지 않습니다. 서버 시작 확인이 없는 판의 시작 시각을 재시도 때 꾸며 만들지 않습니다.

오프라인 전송은 각 대기 키의 `.status`에 거부 메타데이터를 분리합니다. 연결 복구·재접속·5~60초 재시도와 Retry-After를 사용하고, 명시적인 영구 거부는 원본을 보관하며 재POST하지 않습니다. 불명확한 검증 오류는 확인 보류로 구분합니다. 저장 응답은 원본 필드를 대조하며 잘못된 ACK는 대기 원본을 제거하지 않습니다. v2 소스는 과거 거부 기록의 존재만으로 저장 실패 안내를 계속 띄우지 않으며, 안내를 지우는 동작이 원본 삭제나 재전송 재개를 뜻하지 않습니다. [오프라인 검증 기록](OFFLINE_SYNC.md)의 소스 검사/공개 배포 범위를 따릅니다.

같은 run_id·동일 내용은 중복 저장하지 않고 다른 내용은 409입니다. 공개 모드의 Bearer는 브라우저가 안전한 난수로 만들어 API·UUID별로 보관합니다. 서버는 해시로 소유권을 확인하고 자격 없는 기존 UUID의 임의 등록을 거부합니다. UUID를 자동 교체하거나 실제 사람·계정으로 인증하지 않습니다.

닉네임 변경과 등록 응답이 겹치면 최신 identity의 이름이 등록될 때까지 다시 확인한 뒤 공동 기록을 갱신합니다. 늦은 응답으로 현재 로컬 이름을 덮어쓰지 않습니다. 대기 결과의 기존 nickname·run_id·점수는 수정하지 않으며 `record_run()`은 현재 사용자 이름을 갱신하지 않습니다. 따라서 과거 이름의 응답 유실 재시도도 현재 이름을 되돌리지 않습니다.

공개 모드의 `validate_public_run()`은 시간·점수·속도·버전·장애물의 일관성을 검사하고 기존 온라인 경로는 서버 시작·경과 시간도 별도로 검사합니다. 미검증 경로에서는 충족할 수 없는 서버 시작/경과 시간 확인만 생략하며 나머지 범위·7일 창은 유지합니다. 입력 이력·규칙 재연산·서버 권위의 게임 판정은 없으므로 조작된 요약의 진위를 완전히 판정할 수 없습니다. 실제 운영 API는 2026-11-29 개방했고 외부 보안 18개·실제 PostgreSQL API 27개 검사를 통과했습니다. Nginx IP별 5r/s·burst 15, 전체 30r/s·burst 60, IP별 동시 처리 연결 10·본문 4KiB를 적용했고 실제 연결 10개를 유지한 상태의 11번째 429도 확인했습니다. 같은 교내 NAT의 학생들이 IP 제한을 공유하므로 소규모로 시작합니다. 검사 결과·한계는 [BETA_RELEASE](BETA_RELEASE.md), [WEB_REVIEW](WEB_REVIEW.md), [CLOUD_DEPLOYMENT](CLOUD_DEPLOYMENT.md)의 날짜·조건을 따릅니다.

### 향후 개발

기존 소규모 학습용 베타의 기술 검증과 사용자 콘솔 확인은 완료했습니다. 자동 백업은 매일 04:00 KST·7일 초과분 정리·최근 유효 2개 보존·gzip:6 압축·SHA256·전체 해독·생성 전후 1GB 여유 검사를 운영에 적용했습니다. 2026-11-29 첫 실행·독립 복원·재부팅 유지에 이어 12월 1일 조사에서 11/30·12/01 정시 성공과 실제 재실행 후 서비스·DB 보존도 확인했습니다. 월초의 웹 차단은 vnStat DB 발행 주기 문제였고 저장 주기만 1분으로 수정했으며 보호 기준은 유지했습니다. [사건 보고서](INCIDENT_2026-12-01_API.md), [백업 절차](../server/ops/README.md#postgresql-백업과-복구-검사), [CLOUD_DEPLOYMENT](CLOUD_DEPLOYMENT.md)를 따르며 서버 밖 비공개 사본·정기 독립 복구 확인은 계속 관리해야 합니다. 후속 승인한 분석 수집은 같은 기존 PostgreSQL과 읽기 전용 도구를 사용하며 새 유료 분석 플랫폼을 만들지 않습니다. 계정 시스템·완전한 위변조 검증·이중화·학습형 NPC는 여전히 별도 범위입니다. [TODO](TODO.md)와 [학습 로드맵](LEARNING_ROADMAP.md)의 향후 실습을 베타 필수 작업으로 확대하지 않습니다.
