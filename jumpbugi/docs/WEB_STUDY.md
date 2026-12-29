# 점프부기 웹 버전 스터디 — 코드에서 전체 구조까지

**최신 로컬 웹0.5.0 읽기:** `audio.js`의 이벤트→디코딩 캐시→루프/페이드와 `seasonal-events.js`의 표시 전용 접촉 카운터, `app.js`의 ready 안내/transition 입력 소비를 [실제 구현 보고서](AUDIO_INTRO_RELEASE_2026-12-29.md)에서 함께 확인한다. 오디오 처리는 물리/서버 수집과 분리되어 있으며 새 프레임워크를 쓰지 않는다. 아래0.4.1 설명은 이전 단계다. 실제 청취/실물 기기·운영 배포 완료를 자동 검사 통과와 혼동하지 않는다.

**2026-12-29 패링 연출 개선 로컬 후보:** 웹 `0.4.1`·`20261229-parry-refine-1`/게임 기록 `0.2.0`에는 기존 250ms 패링·유지 숙이기와 성공 순간의 랜덤 튕김, 사망 순간의 캐릭터 프레임 보존이 있습니다. 모바일은 짧은 터치를 떼었을 때 점프하며 아래 스와이프와 중복하지 않습니다. [7-3의 입력 흐름](#7-3-같은-아래-입력에서-숙이기와-패링을-나누기), 바로 다음 7-4의 난수·사망 상태 읽기와 [패링 관리본](PARRY.md)을 참고하세요. 최신 후속 작업은 개발 브랜치의 API 하위 호환 검증·보존이며, 운영 API·DB·공식 main·공개 웹 배포는 별도 승인 전까지 보류합니다. [API 호환 보고서](PARRY_API_COMPATIBILITY_2026-12-29.md)에서 실제 SQL/HTTP 검사와 브라우저 모사의 차이를 확인하세요.

**2026-12-04 운영 반영 완료:** 웹/API `0.2.0`·게임 기록 계약 `0.1.0`·릴리스 `20261203-offline-analysis-1`입니다. 기존 검증 기록과 새 미검증 오프라인 분석 기록을 분리했습니다. 기능 커밋 `282b08d`의 공식 배포·공개 검증 24판/분석 21판·SQL/CSV·새 데이터 백업/독립 복원이 PASS이며 [최종 보고서](OFFLINE_ANALYTICS_RELEASE_2026-12-04.md)의 기술 GO·실물 기기/GUI 미확인을 구분합니다. 읽기 전에 [15-5의 작은 데이터 예제](#15-5-오프라인-분석-기록과-공식-랭킹을-구분하기)만 보아도 새 흐름을 비교할 수 있습니다.

**2026-12-02 식별 개선 공개 이력:** 당시 기록/API 버전은 `0.1.0`, 공개 웹 릴리스는 **`20261202-identity-1`**입니다. 커밋 `d0902ce`의 [공식 Actions](https://github.com/gusdnrdl11/jumpbugi/actions/runs/46903478524)가 성공했고 공개 13파일과 commit manifest 일치를 확인했습니다. 브라우저 ID와 랭킹 UUID를 분리하며 닉네임 변경은 새 사용자로 시작합니다. Node **114개**·로컬 PostgreSQL/API **28개**·격리 오프라인 브라우저 **24묶음** 등은 [식별 개선 검사](IDENTITY_CHANGE_2026-12-02.md)의 범위를 따릅니다. 이전 오디오판 `20261201-audio-1`도 `97fd862`에서 공개 반영을 확인했으며, 당시 음원 검사와 실물 청취의 경계는 [WEB_REVIEW](WEB_REVIEW.md)에 보존합니다.

이 문서는 JavaScript와 웹 게임이 처음인 사람을 위한 한 권의 학습 자료입니다. 먼저 게임을 실행하고, 파일 세 개의 역할을 이해한 다음, Space 한 번이 점프로 바뀌는 과정을 따라갑니다. 처음부터 모든 수식을 외울 필요는 없습니다.

학습 순서·완료 기준은 [LEARNING_ROADMAP](LEARNING_ROADMAP.md), 시스템 관계는 [ARCHITECTURE](ARCHITECTURE.md), 날짜별 검증은 [WEB_REVIEW](WEB_REVIEW.md)를 봅니다. FastAPI·PostgreSQL은 로컬 모드와 공식 Pages의 Oracle 공개 모드에 적용됐습니다. 사용자 계정 인증·게임 재연산에 의한 완전한 점수 검증은 미구현입니다. 실행은 [BACKEND](BACKEND.md), 운영·자동 백업은 [CLOUD_DEPLOYMENT](CLOUD_DEPLOYMENT.md)를 따릅니다.

운영 분석은 [DBeaver → CSV → Pandas → Power BI 안내](DBEAVER_ANALYTICS_2026-12-02.md)를 선택해서 봅니다. Python 기초 → 작은 Pygame → 규칙 NPC의 순서는 유지합니다. 조회 계정 LOGIN·사용자 GUI 조회 성공, 실제 CSV/Pandas와 합성 테스트 7개를 확인했습니다. CSV는 자동 동기화되지 않으며 GUI CSV Export는 사용자 완료 확인을 받았고 Power BI 실제 화면 확인은 선택 후속 범위입니다. 기본 Python의 pandas 3.1.0을 사용합니다.

## 기초 학습자가 이번 겨울방학에 읽을 범위

AI소프트웨어학과라는 이유로 Python·JavaScript·객체·서버를 이미 안다고 가정하지 않습니다. **Python의 변수·조건·반복·함수와 작은 Pygame 게임을 먼저 익히고, 웹은 같은 동작을 비교할 때 읽으세요.** 이 문서를 처음부터 끝까지 읽어야 게임 AI를 배울 수 있는 것은 아닙니다. 주 15시간의 구체적 계획은 로드맵 한 곳에서 관리합니다.

| 시점 | 읽을 부분 | 해볼 일 |
| --- | --- | --- |
| 처음 | 1~3장 | 로컬 정적 게임 실행, HTML·그림·JavaScript의 역할 구분 |
| Pygame 점프를 이해한 뒤 | 4장 사전의 필요한 표현, 7~10장 | Python jump와 웹 jump가 바꾸는 두 값 비교 |
| 작은 게임을 만든 뒤 | 11~15장·17장 | 충돌·시간·난이도·기록을 한 가지씩 비교 |
| 웹 화면을 직접 고칠 때 | 16장·18~20장 | 여백 또는 문구 한 가지 수정·확인 |
| 서버 문제가 생겼을 때 | 15-4장과 운영 문서 | 요청·응답과 저장 위치만 추적. 서버 전체 재구축은 과제 아님 |

모방학습·강화학습·NPC·적응형 난이도는 [GAME_AI_STUDY](GAME_AI_STUDY.md)의 **향후 실습**입니다. 현재 웹 엔진의 자동 패턴과 시간 기반 난이도가 이미 학습 모델인 것은 아닙니다.

코드를 열어 함께 읽을 핵심 파일은 [index.html](../web/index.html), [style.css](../web/style.css), [app.js](../web/src/app.js), [engine.js](../web/src/engine.js), [storage.js](../web/src/storage.js)이며 서버 연동은 [api.js](../web/src/api.js), 소리는 [audio.js](../web/src/audio.js)로 이어집니다. 소리는 입력과 사건 연결을 더 보고 싶을 때의 선택 자료이며 Web Audio API 학습을 방학 필수 과제로 추가하지 않습니다. 이 링크와 학습 문서는 저장소 소스 트리를 기준으로 하며, `web/`만 게시하는 GitHub Pages에는 `docs/`가 포함되지 않습니다.

문서에 나오는 파일 경로는 **상위 `pygame/` 폴더 기준**입니다. 예를 들어 `jumpbugi/web/src/engine.js`는 `pygame` 안의 `jumpbugi` → `web` → `src` 폴더에 있습니다. 코드를 찾을 때는 편집기의 `Ctrl+F`로 함수 이름을 검색하세요. 줄 번호는 코드가 바뀌면 달라지므로 함수 이름을 기준으로 안내합니다.

처음 읽을 때는 실행 → 파일 지도 → Space 입력 순서로 가볍게 훑어도 됩니다. 세부 내용은 다음 바로가기로 찾아갈 수 있습니다.

- [실행과 기본 개념](#1-먼저-실행해-보기)
- [전체 파일 지도](#3-전체-파일-지도)
- [Space 입력부터 점프까지](#7-가장-먼저-따라갈-코드-space-한-번이-점프가-되기까지)
- [한 화면이 갱신되는 순서](#10-한-화면이-갱신되는-순서)
- [게임오버와 기록 저장](#15-게임오버와-기록-저장)
- [닉네임 편집과 입력 격리](#15-3-닉네임-편집과-게임-입력을-분리하기)
- [직접 해 보는 실습](#18-직접-해-보는-안전한-작은-실습)
- [검사와 문제 해결](#19-자동-테스트와-브라우저-점검)

## 1. 먼저 실행해 보기

상위 `pygame/` 폴더에서 PowerShell을 열었다면 다음을 실행합니다.

```powershell
cd jumpbugi/web
python -B serve.py
```

브라우저에서 `http://127.0.0.1:8000/`을 엽니다. Windows에서는 `jumpbugi/web/start_web.bat`을 더블클릭해도 됩니다. 종료할 때는 서버 터미널에서 `Ctrl+C`를 누릅니다.

여기서 Python은 **파일을 브라우저에 전달하는 작은 서버**만 실행합니다. 플레이어 점프와 충돌 계산은 브라우저의 JavaScript가 합니다. 웹 게임 실행에는 Pygame이나 npm 패키지 설치가 필요하지 않습니다. 현재 로컬 서버 코드는 Python 3.10 이상을 기준으로 합니다.

`index.html`을 더블클릭해서 `file://` 주소로 열면 실행되지 않을 수 있습니다. JavaScript 모듈과 자산 목록을 HTTP로 불러오므로 위 서버 주소를 사용하세요. 8000번 포트가 사용 중이면 다음처럼 다른 포트를 씁니다.

```powershell
python -B serve.py --port 8001
```

이 경우 주소도 `http://127.0.0.1:8001/`로 바꿉니다.

### 실행 후 관찰할 다섯 가지

1. 인트로 그림이 2초 동안 보이고, 이후에도 시작하기 전까지 그대로 남습니다.
2. 시작 버튼이나 키 입력 뒤 배경이 1.25초 동안 나타나고 플레이가 시작됩니다.
3. Space로 한 번 점프합니다. 공중에서 다시 눌러도 이중 점프는 하지 않습니다.
4. Esc로 일시정지하면 시간과 점수, 캐릭터 동작도 멈춥니다.
5. 충돌하면 GAME OVER가 나오고 기록판이 바뀝니다. Enter로 바로 다시 달립니다.

게임 화면을 터치해도 시작·점프할 수 있습니다. 다른 탭이나 창으로 이동하면 플레이가 자동 정지합니다. 돌아온 뒤에는 재생 아이콘이나 Esc로 직접 재개합니다.

## 2. 웹을 이해하는 데 필요한 네 가지

| 이름 | 쉬운 설명 | 이 게임에서 하는 일 |
| --- | --- | --- |
| HTML | 화면에 놓을 물건의 목록 | 게임 화면, 시작 버튼, 점수 줄, 기록판 만들기 |
| CSS | 물건의 크기·색·배치 규칙 | PC에서는 좌우 배치, 좁은 화면에서는 위아래 배치 |
| JavaScript | 입력을 받고 값을 바꾸는 코드 | 점프·충돌·득점·그리기·저장 |
| Canvas | JavaScript가 그림을 그리는 도화지 | 배경, 부기, 장애물을 매번 다시 그리기 |

HTML 버튼과 기록판처럼 브라우저가 관리하는 화면 요소들을 **DOM**이라고 부릅니다. Canvas 안에 그린 부기는 DOM 버튼처럼 따로 존재하지 않습니다. 그림을 지우고 새 위치에 다시 그려서 움직이는 것처럼 보입니다.

이 차이를 기억하면 편집 위치를 찾기 쉽습니다.

- 부기와 장애물의 움직임을 바꾸려면 `engine.js`를 봅니다.
- 부기와 장애물을 그리는 방법을 바꾸려면 `app.js`의 `draw()`를 봅니다.
- 기록판의 여백·색·좌우 배치를 바꾸려면 `style.css`를 봅니다.
- 버튼이나 안내 문구의 기본 모양새를 바꾸려면 `index.html`도 함께 봅니다.

## 3. 전체 파일 지도

```text
pygame/
└─ jumpbugi/
   ├─ desktop_prototype/          Pygame 데스크톱 프로토타입
   │  └─ main.py / backend.py / ... 기존 기능별 Python 모듈
   ├─ image/ / txt/               Pygame 실행 이미지·실제 최고점수
   ├─ docs/                       이 학습 문서·구조·작업 기록·점검 문서
   ├─ server/                     선택적 로컬 FastAPI·PostgreSQL API와 실행 도구
   ├─ tools/verify_local_backend.mjs  Chrome·Edge·로컬 DB 연동 검사
   └─ web/
      ├─ index.html               웹페이지의 뼈대와 버튼
      ├─ style.css                색·크기·PC/모바일 배치
      ├─ favicon.svg              브라우저 탭 아이콘
      ├─ README.md                웹 실행·조작·검사 안내
      ├─ package.json             JavaScript 모듈·명령 정보
      ├─ serve.py                 web 폴더를 제공하는 로컬 서버
      ├─ start_web.bat            Windows 실행 도우미
      ├─ src/
      │  ├─ app.js                화면·입력·시작 연출·기록 연결
      │  ├─ engine.js             물리·장애물·충돌·득점·계절
      │  ├─ storage.js            브라우저 식별자와 플레이 결과 저장
      │  ├─ audio.js              인트로 음악·효과음·음소거 설정
      │  └─ api.js                로컬/공식 Pages API 전송·재시도·이름 동기화
      ├─ assets/
      │  ├─ manifest.json         그림 경로·크기·프레임·충돌 마스크
      │  ├─ intro.png             인트로 그림
      │  ├─ backgrounds/          사계절 낮·밤 배경
      │  ├─ player/               부기 애니메이션 그림
      │  ├─ audio/bgm/ · audio/sfx/ 사용자 제공 MP3 4개
      │  └─ obstacles/            장애물별 애니메이션 그림
      ├─ tests/
      │  ├─ engine.test.js        게임 규칙 검사
      │  ├─ storage.test.js       기록 저장 검사
      │  ├─ audio.test.js          가짜 미디어·AudioContext로 소리 조건 검사
      │  ├─ offline.test.js        대기열 보존·재전송·실패 안내 검사
      │  └─ api.test.js           서버 모드·대기열·닉네임 동기화 검사
      └─ tools/
         ├─ export_assets.py      Pygame 자원을 웹용으로 내보내기
         └─ browser-smoke.mjs     실제 브라우저에서 주요 흐름 검사
```

처음에는 `app.js`, `engine.js`, `storage.js`의 역할만 기억해도 됩니다.

```text
키보드·터치 ──→ app.js ──→ engine.js
                 │             │
                 │             └─ 새 좌표·점수·충돌 결과 계산
                 ├─ 계산 결과를 Canvas와 HTML에 표시
                 └─ 게임오버 결과를 storage.js에 전달
                                         │
                                         └─ localStorage에 저장
```

`engine.js`는 버튼이나 브라우저 화면을 직접 조작하지 않습니다. 그래서 화면을 켜지 않고 Node 테스트로 물리와 충돌을 검사할 수 있습니다. `storage.js`도 게임 그림을 그리지 않습니다.

위 그림은 기본 정적 모드입니다. loopback `?server=1`에서는 로컬 API, 허용한 공식 Pages에서는 Oracle API로 `app.js → api.js → FastAPI → PostgreSQL` 전송이 추가됩니다. 다른 정적 주소·LAN에서는 브라우저 기록만 사용합니다. `web/serve.py`는 API를 실행하지 않습니다.

현재 소리는 `app.js → audio.js → MP3`로 연결됩니다. `engine.js`는 소리를 재생하지 않고 점프 성공·점수·충돌 결과만 계산합니다. 같은 규칙 계산을 소리 없이 검사할 수 있는 이유도 이 역할 구분에 있습니다.

## 4. 소스 코드를 읽기 위한 작은 JavaScript 사전

실제 코드에서 다음 표현을 만나게 됩니다.

| 코드 | 뜻 |
| --- | --- |
| `const canvas = ...` | 나중에 다른 값으로 바꿔 연결하지 않을 변수 선언 |
| `let phase = 'loading'` | 나중에 값이 바뀔 변수 선언 |
| `import { GameEngine } from './engine.js'` | 다른 파일에서 공개한 이름 가져오기 |
| `export class GameEngine` | 다른 파일에서도 쓸 수 있는 클래스 만들기 |
| `new GameEngine(manifest)` | 클래스 설계도로 실제 게임 상태 한 개 만들기 |
| `this.playerY` | 지금 이 게임 객체가 가진 세로 위치 |
| `if (...) return` | 조건이 맞으면 이 함수의 남은 실행을 끝내기 |
| `get slot() { ... }` | `engine.slot`을 읽을 때 계산해서 돌려주기 |
| `value => ...` | 짧게 쓰는 함수 표현 |
| `engine?.score` | engine이 있을 때만 score 읽기 |
| `value ?? 0` | 값이 `null` 또는 `undefined`이면 0 사용 |
| `...array` | 배열의 항목을 펼치기 |
| `Math.floor(2.8)` | 내림해서 2 만들기 |
| `Math.trunc(-2.8)` | 소수 부분을 버려 -2 만들기 |
| `total % 8` | 8로 나눈 나머지 구하기 |
| `===` | 값과 자료형이 같은지 비교하기 |

`const`로 만든 객체도 내부 속성을 바꿀 수 있습니다. `const engine = ...`이라고 썼다는 이유만으로 `engine.score`까지 고정되는 것은 아닙니다. 설정 객체인 `RULES`는 별도로 `Object.freeze(...)`를 사용해 속성 변경을 막습니다.

`async`와 `await`는 파일·그림처럼 도착을 기다려야 하는 일을 표현합니다. 기다리는 동안 브라우저 전체를 멈추는 `while` 반복문을 쓰는 것과는 다릅니다.

## 5. 브라우저가 처음 페이지를 열면

`jumpbugi/web/index.html`의 `<head>`에 두 연결이 있습니다.

```html
<link rel="stylesheet" href="./style.css?v=20261201-audio-1">
<script type="module" src="./src/app.js?v=20261201-audio-1"></script>
```

첫 줄은 CSS, 둘째 줄은 JavaScript 시작 파일을 불러옵니다. `type="module"`이므로 app.js에서 import를 쓸 수 있습니다. `?v=...`는 이 소스 파일의 캐시 구분값이지 게임 물리 버전이나 API 주소 선택값이 아닙니다. 변경된 api.js·audio.js import에도 같은 값이 붙어 있습니다. 소스의 오디오 태그가 공개 환경에 반영됐는지는 별도의 배포 확인 결과로 판단합니다.

모듈에서 PlayerStore·BrowserServerSync·GameAudio를 준비합니다. `BrowserServerSync`는 사용자 UUID별 기존 `LocalServerSync`를 재사용합니다. 효과음 준비는 비동기로 진행하고 게임 시작을 기다리게 하지 않습니다. 서버 모드이면 파일 끝에서 `serverSync.retry()`를 시작하고 `load()`를 실행합니다. **랭킹 요청과 이미지 로딩은 따로 진행**됩니다. load 경로는 다음과 같습니다.

1. 앞서 준비한 브라우저 ID·기록과 서버 모드를 읽습니다.
2. `renderLeaderboard()`로 정적 목록 또는 서버의 로딩/응답 상태를 표시합니다.
3. `fetch('./assets/manifest.json')`으로 자산 목록을 읽습니다.
4. 목록에 들어 있는 이미지들을 `new Image()`와 `Promise.all(...)`로 불러옵니다.
5. `prepareIntroArtwork()`로 화면 표시용 인트로를 준비합니다.
6. `new GameEngine(manifest)`로 게임 상태를 만듭니다.
7. `changePhase('splash')`로 인트로 단계로 바꿉니다.
8. `requestAnimationFrame(frame)`으로 반복 화면 갱신을 시작합니다.

`manifest`는 “어떤 이미지가 어디에 있고, 크기와 충돌 모양이 무엇인지 적은 목록”입니다. JSON은 이 목록을 파일로 저장하는 형식입니다. JavaScript가 JSON을 읽으면 일반 객체와 배열처럼 사용할 수 있습니다.

이미지를 못 읽으면 `load()`의 `catch`가 로딩 안내를 오류 설명과 다시 불러오기 버튼으로 바꿉니다. 이때 브라우저 개발자 도구의 Console과 Network를 보면 어떤 경로에서 문제가 났는지 찾기 쉽습니다.

## 6. 게임의 단계: 지금 어떤 화면인가

`app.js`의 `phase`는 현재 화면 단계를 나타냅니다.

```text
loading → splash → ready → transition → playing → gameover
           2초     입력 대기    1.25초       │           │
                                          │           └─ Enter/다시 시작 → playing
                                          └─ Esc → 일시정지 ↔ 재개
```

| phase | 화면 | 점수·계절·장애물 진행 |
| --- | --- | --- |
| `loading` | 자산을 준비하는 표시 | 진행 안 함 |
| `splash` | 인트로 그림, 첫 2초는 입력 대기 전 단계 | 진행 안 함 |
| `ready` | 인트로 그림과 시작 아이콘 유지 | 진행 안 함 |
| `transition` | 흰 배경의 부기 뒤로 배경이 나타남 | 배경·달리기 연출만 진행 |
| `playing` | 정상 플레이 | 정지 상태가 아니면 진행 |
| `gameover` | 마지막 게임 화면과 GAME OVER | 모두 멈춤 |

**일시정지는 `phase = 'pause'`가 아닙니다.** `phase`는 `playing`인 채로 `engine.paused`가 `true`가 됩니다. `pause-overlay`라는 HTML 요소 이름과 게임의 단계 이름을 혼동하지 마세요.

`changePhase(next)`는 `phase` 값과 `document.body.dataset.phase`를 바꿉니다. 후자는 HTML의 `data-phase` 속성이 되어 CSS도 사용할 수 있습니다. 예를 들어 CSS의 `body[data-phase="ready"]`는 시작 대기 때의 카드 테두리·그림자를 조절합니다.

`restart()`는 `engine.reset()` 후 바로 `playing`으로 바꿉니다. 따라서 재시작 때는 인트로 2초와 시작 전환을 다시 기다리지 않습니다.

### 6-1. 선택해서 읽기: 화면 단계와 소리 연결

`changePhase()`는 `splash`·`ready`일 때만 `gameAudio.setIntro(true)`로 인트로 음악을 반복합니다. 새 접속에도 재생을 시도하고 시작 연출로 나가면 멈춥니다. 브라우저가 자동 재생을 막으면 소리 버튼이나 첫 실제 입력에서 `unlock()`을 요청합니다. 음소거 선택은 별도 키 `jumpbugi.web.v1.sound-muted`에 보관하며 기존 기록 키를 바꾸지 않습니다.

`engine.jump()`가 성공했을 때만 점프음을 내고 충돌 종료는 한 번만 알립니다. 판 시작 전 본인 기록 유무·최고점을 고정해 그 점수를 **처음 엄격히 초과한 순간** 갱신음을 한 번 냅니다. 첫 기록·동점에는 울리지 않으며 기존 0점 기록도 인정합니다. 공동 랭킹 1등을 기준으로 삼지 않습니다.

탭을 숨기거나 게임을 일시정지하면 효과음을 멈추고, 준비 전 지나간 이벤트를 나중에 재생하지 않습니다. 소리 버튼의 Enter·Space는 게임 시작·점프로 전달하지 않습니다. 처음에는 ‘게임에서 일어난 일을 화면과 소리에 연결한다’는 흐름만 이해하면 충분합니다. MP3·AudioContext의 세부는 작은 게임을 직접 만든 뒤 필요할 때 읽으세요. [구조·실제 검증 범위](WEB_REVIEW.md)를 따릅니다.

## 7. 가장 먼저 따라갈 코드: Space 한 번이 점프가 되기까지

### 7-1. 입력은 app.js가 받는다

`document.addEventListener('keydown', ...)`를 찾으세요. 이 안에 실제 분기가 있습니다.

```javascript
else if (phase === 'playing' && event.code === 'Space') {
  event.preventDefault();
  jump();
}
```

실제 파일에서는 한 줄로 쓰여 있지만 위처럼 나눠 읽어도 같은 코드입니다. `preventDefault()`는 Space의 기본 동작인 페이지 스크롤 등을 막습니다.

`app.js`의 `jump()`는 시작 대기라면 `start()`를 부르고, 정상 플레이 중이며 정지·게임오버가 아니라면 `engine.jump()`를 부릅니다. 따라서 시작에 쓴 Space가 바로 점프에도 중복 사용되지 않습니다.

마우스 클릭과 시작 대기 화면은 기존 `pointerdown` 흐름을 유지합니다. 정상 플레이의 모바일 터치는 `pointerdown`에서 시작 좌표·시간만 기록하고 짧은 입력을 `pointerup`으로 끝냈을 때 같은 `jump()`를 부릅니다. 아래 스와이프는 손을 떼기 전에 숙이기를 시도하며 종료 시 점프하지 않습니다. PC와 모바일은 같은 엔진을 사용하고 입력을 판별하는 단계만 다릅니다.

키보드 처리 앞부분은 길게 눌러 발생한 반복 입력, Ctrl 같은 조합키, 글자 입력 중인 요소 등을 걸러 냅니다. 버튼에 키보드 초점이 있을 때는 해당 버튼의 기본 키보드 조작이 작동하도록 처리합니다.

닉네임 폼이 열려 있으면 전역 게임 키 처리도 즉시 끝냅니다. 폼 자체의 `keydown`은 `stopPropagation()`으로 상위에 전파되지 않게 합니다. 이 두 확인은 입력란 밖으로 초점이 이동한 경우도 보호합니다. Enter 저장·Esc 취소와 한글 조합 중 Enter의 차이는 [15-3](#15-3-닉네임-편집과-게임-입력을-분리하기)에서 이어 봅니다.

### 7-2. 점프 가능 여부는 engine.js가 결정한다

`GameEngine`의 실제 `jump()`입니다. 계절 계수를 점프 시작 때 확정하고 숙이는 동안에는 새 점프를 시작하지 않습니다.

```javascript
jump() {
  if (this.paused || this.gameOver || this.isJumping || this.parry.held) return false;
  this.seasonal.synchronize(this.seasonWindow);
  const modifiers = this.seasonal.jumpModifiers;
  this.velocityY = RULES.jumpSpeed * modifiers.jump;
  this.jumpInitialSpeed = this.velocityY;
  this.jumpGravity = RULES.gravity * modifiers.gravity;
  this.isJumping = true;
  return true;
}
```

한 줄씩 읽으면 다음 뜻입니다.

1. 정지·게임오버·이미 점프 중·숙이기 유지 중이면 새 점프를 시작하지 않습니다.
2. 기본 세로 속도 `-15`에 현재 계절의 점프 계수를 적용하고 중력도 시작 값으로 확정합니다.
3. 점프 중이라는 표시를 켭니다.
4. 실제 위치 변화는 이후 `updateStep()`에서 일어납니다.

즉, 키 입력을 받는 순간 캐릭터를 위로 순간이동시키는 방식이 아닙니다. **점프를 시작할 속도를 주고, 시간에 따라 위치를 계산합니다.**

### 7-3. 같은 아래 입력에서 숙이기와 패링을 나누기

`web/src/parry.js`의 `SwipeInput`은 입력을 구분하고 `ShellParry`는 회전 시간과 성공 사용 여부를 관리합니다. `app.js`가 입력의 뜻을 엔진에 전달하고, 실제 성공·점수는 엔진이 결정한 뒤 렌더러와 오디오가 그 결과를 읽습니다.

```text
PC ArrowDown / 모바일 아래 25 CSS px
  → holdCrouch → GameEngine.setCrouching(true) → ShellParry.press()
  → PARRY 250ms: 실제 마스크 접촉이면 resolveParry()
  → 대상 isParried + 20점 + deflections 객체
  → drawDeflections()와 GameAudio.parry()
  → 입력을 계속 유지하면 CROUCH, 해제하면 RUNNING
```

기존 일반 통과 10점과 같은 대상의 패링 20점을 동시에 주지 않습니다. 한 입력은 한 대상만 성공하고 계속 누른다고 회전이 반복되지 않습니다. 시작 후 650ms의 재사용 제한이 지나도 기존 누름은 새 패링이 되지 않으므로 해제 후 새 입력이 필요합니다. 일반 숙이기는 무적이 아닙니다. 특히 낮은 비행은 기존 높이 그대로라 점프 또는 정확한 타이밍의 패링으로 피합니다.

그림을 읽을 때 `parryFrame`의 0~4가 플레이어의 180도 좌우 회전 원화를 고른다는 점을 보세요. 플레이어 Canvas를 바퀴처럼 돌리는 코드가 아닙니다. 실제 Canvas의 `translate/rotate`는 튕겨 나가는 장애물을 그릴 때 사용합니다. 회전 프레임의 폭이 달라도 충돌 영역은 고정 mask 하나를 쓰고 바닥은 기존 달리기의 119 offset에 맞춥니다.

직접 따라갈 때는 `playerBody`가 어떤 mask와 좌표를 고르는지, `resolveParry`가 언제 대상에 표시를 남기는지, `awardPassBonuses`가 그 표시를 왜 확인하는지만 먼저 읽어 보세요. 서버는 화면 입력을 재생하지 않고 결과 요약을 검사하므로 버전별 10/20 상한과 브라우저의 capability 보류가 필요합니다. 실제 명세·검사 범위는 [패링 관리본](PARRY.md)에 있습니다. 예제만 읽고 운영 서버에서 시험 요청을 보내지는 않습니다.

### 7-4. 연출용 난수와 게임오버 프레임 읽기

같은 패링에 매번 다른 느낌을 주려면 `ShellParry.deflect()`에서 초기 X/Y 속도와 회전을 한 번 뽑아 객체에 저장합니다. `advance(dt)`에서는 새 값을 뽑지 않고 `x += vx × dt`, `y += vy × dt + gravity × dt² / 2`, `vy += gravity × dt`로 이동합니다. Y 속도는 처음에 음수라 위로 올라가고 중력 때문에 나중에 내려옵니다. 최고 상승량은 `vy² / (2 × gravity)`이므로 Y 속도를 바꾸면 높이도 달라집니다. 설정 범위는 `PARRY_CONFIG`에서 읽습니다.

연출 때문에 장애물 등장 순서가 달라지면 안 됩니다. `ShellParry`의 기본 난수는 시간으로 시작하는 별도 PRNG이고, `GameEngine`의 `visualRandom` 옵션으로 검사 값을 넣을 수 있습니다. 장애물의 `random`이나 계절의 `seasonalRandom`을 이 연출에 넘기지 않습니다. `web/tests/parry.test.js`는 연출 값을 다르게 줘도 다음 장애물과 점수가 같은지 확인합니다.

게임오버 이미지는 마지막 플레이어 상태를 그대로 그립니다. `updateStep()`에서 `gameOver=true`로 바꾼 뒤 패링을 해제하지 않으며 다음 `update()`도 즉시 끝납니다. `setCrouching(false)`에도 사망 가드가 필요합니다. 그렇지 않으면 `finishRun()`의 입력 정리나 손을 떼는 동작이 등딱지를 달리기로 바꿉니다. `playerFrame`, `parryFrame`, `shellPosition`을 따라 읽고 새 게임의 `reset()`이 어떤 값을 초기화하는지 확인하세요. 플레이어의 좌우 회전은 원화 프레임이므로 별도 Canvas 각도가 없습니다. 장애물의 회전 각도는 연출 객체에 저장됩니다.

이 설명은 현재 웹 소스의 구조입니다. 10분 분량의 객체 반복 모의 검사와 자동 Canvas 비교는 실제 사람이 10분 동안 조작한 결과를 뜻하지 않습니다.

## 8. 좌표와 시간: 웹 화면이 커져도 같은 게임인 이유

### 8-1. 왼쪽 위가 (0, 0)이다

```text
(0, 0) ─────────────────────→ x 증가
  │
  │          부기
  │          (playerX, playerY)
  │
  ↓ y 증가
(0, 360)                     화면 너비는 640
```

- 오른쪽으로 가면 x가 커집니다.
- 아래로 가면 y가 커집니다.
- 그래서 위로 뛰려면 세로 속도가 음수여야 합니다.
- 이미지 좌표는 그림의 왼쪽 위 기준입니다. 발바닥 좌표가 아닙니다.

`engine.js` 맨 위의 실제 주요 설정입니다.

```javascript
export const RULES = Object.freeze({
  width: 640, height: 360, playerX: 25, groundY: 242,
  physicsHz: 60, gravity: 0.68, jumpSpeed: -15,
  obstacleSpeed: 7, backgroundSpeed: 6, frameTicks: 6,
  slotSeconds: 25, fadeSeconds: 4, passBonus: 10,
});
```

`groundY: 242`는 바닥에 선 부기 이미지의 **위쪽 y좌표**입니다. 캐릭터 발 높이와 구별하세요. 장애물은 각 이미지의 높이에 맞춰 따로 y를 정합니다.

웹의 논리 화면은 640×360입니다. CSS가 휴대폰에서 작게 보여 줘도 게임은 계속 이 좌표계로 계산합니다. Pygame의 480×360 화면보다 가로 공간을 늘렸으며, 세로 물리 기준은 이어받았습니다.

### 8-2. dt는 “직전 화면부터 지난 초”다

`app.js`의 `frame(now)`에서 다음 식을 찾으세요.

```javascript
const dt = previousTime === null ? 0 : Math.max(0, (now - previousTime) / 1000);
```

`now`는 밀리초 단위이므로 1000으로 나눠 초로 바꿉니다. 화면이 약 60번/초 갱신되면 보통 `dt`는 약 `1/60`입니다. 약 30번/초라면 `1/30`입니다.

`requestAnimationFrame(frame)`은 브라우저에 “다음 화면을 그릴 때 이 함수를 다시 불러 달라”고 요청합니다. 정확히 60FPS를 보장하는 명령은 아닙니다.

### 8-3. 물리는 60Hz 기준 단위로 계산한다

`engine.update(dt)`는 초를 물리 계산 단위로 바꿉니다.

```javascript
let remaining = Math.min(seconds, 0.1) * RULES.physicsHz;
```

기준값으로 보면 다음과 같습니다.

| 지난 실제 시간 | 60Hz 기준 이동량 |
| --- | --- |
| 1/120초 | 0.5틱 |
| 1/60초 | 1틱 |
| 1/30초 | 2틱 |

따라서 화면을 더 자주 그리는 기기라고 게임이 두 배 빨라지지 않습니다. 다만 긴 지연이 생기면 이동은 한 번에 최대 0.1초만 따라갑니다. 시간·생존 점수는 전달받은 전체 `dt`를 적용합니다. “시계와 이동이 항상 같은 만큼만 따라잡는다”고 이해하면 코드와 달라집니다.

고속에서는 한 번의 이동을 더 작은 `step`으로 나눠 그 사이마다 충돌을 확인합니다. 장애물이 한 번에 몸을 건너뛰어 충돌 검사를 놓치는 일을 줄이는 장치입니다.

## 9. 점프 계산을 숫자로 이해하기

`updateStep(step)`의 점프 계산 핵심은 다음 두 줄입니다.

```javascript
this.playerY += this.velocityY * step + this.jumpGravity * step * (step + 1) / 2;
this.velocityY += this.jumpGravity * step;
```

처음에는 식 전체를 외우지 말고 역할을 구분하세요.

- `velocityY`는 현재 위아래 속도입니다.
- `jumpGravity`는 점프 시작 때 확정한 중력이며 아래쪽으로 속도를 계속 바꿉니다. 아래 숫자 예시는 계절 효과가 없는 기본 `0.68`입니다.
- 첫째 줄은 위치를 바꾸고, 둘째 줄은 다음 계산에서 쓸 속도를 바꿉니다.
- `step * (step + 1) / 2` 부분은 기준 물리 틱과 쪼갠 시간 계산을 맞추는 항입니다.

점프 직후 `step = 1`이면 다음과 같습니다.

```text
기존 y = 242, 기존 속도 = -15
새 y = 242 - 15 + 0.68 = 227.68
새 속도 = -15 + 0.68 = -14.32
```

y가 작아졌으므로 위로 올라갔습니다. 반복하면 음수 속도의 절댓값이 줄고, 정점 근처에서 속도가 0을 지나 양수가 되어 아래로 내려옵니다.

바닥에 도착하면 다음 코드가 값을 정리합니다.

```javascript
if (this.playerY >= this.groundY) {
  this.playerY = this.groundY;
  this.velocityY = 0;
  this.isJumping = false;
}
```

이때 `isJumping`이 `false`가 되어 다음 점프를 받을 수 있습니다. 달리기 그림은 반복되지만 공중에서는 플레이어 첫 프레임을 사용합니다.

## 10. 한 화면이 갱신되는 순서

정상 플레이에서 `app.js`의 `frame()`은 다음 흐름으로 읽습니다.

```text
frame(now)
  ├─ 지난 시간 dt 계산
  ├─ engine.update(dt)
  │    ├─ 정지·게임오버면 즉시 종료
  │    ├─ elapsed와 생존 점수 갱신
  │    └─ 작은 step으로 updateStep() 반복
  │         ├─ 배경 스크롤
  │         ├─ 부기 달리기/점프 갱신
  │         ├─ 장애물 이동·동작 갱신
  │         ├─ 일반 통과 보너스 반영(패링 대상 제외)
  │         ├─ 유효 패링 접촉 → 대상 제외/20점/튕김, 패링 시간 갱신
  │         ├─ 남은 실제 충돌 확인 → gameOver 설정
  │         └─ 화면 밖 장애물 교체
  ├─ gameOver이면 finishRun()
  ├─ draw()로 Canvas 다시 그리기
  └─ refreshUI()로 점수·시간·오버레이 갱신
```

**계산하는 함수와 그리는 함수를 구분하는 것**이 구조 이해의 핵심입니다. `draw()`는 “이 위치가 맞는지”를 계산하기보다 엔진이 가진 값을 읽어 그림을 그립니다.

`draw()`는 흰 도화지를 채운 뒤 이전 배경과 다음 배경, 지면 이벤트, 장애물과 튕김, 부기/등딱지, 전경 입자와 이벤트 HUD를 순서대로 그립니다. 시작 단계에서는 같은 함수가 인트로나 전환 화면을 그립니다.

`refreshUI()`는 점수·표시 시간·단계가 같으면 DOM을 매번 다시 고치지 않습니다. 반면 Canvas는 새 화면을 계속 그립니다. 화면 갱신 방식이 서로 다릅니다.

## 11. 충돌: 네모가 겹쳤다고 모두 부딪히지는 않는다

이미지는 네모 파일이지만 주변에 투명한 공간이 많습니다. 네모끼리 겹치는지만 보면 눈에 안 보이는 여백에서도 충돌할 수 있습니다.

이 게임은 `manifest.json`에 저장된 **마스크**를 사용합니다. 마스크는 각 칸에 충돌 몸체가 있는지 적은 작은 지도입니다.

```text
00000
00100
01110
00100
00000
```

`1`은 충돌 검사에 사용하는 부분, `0`은 제외하는 부분입니다. 두 그림을 같은 화면 좌표에 놓았을 때 양쪽의 `1`이 겹치면 충돌입니다.

`collides()` → `drawParts` → `masksOverlap(...)` 순서로 코드를 읽으세요.

1. `playerBody`가 달리기/점프라면 기존 프레임 mask를, 지상 숙이기/패링이라면 고정 등딱지 mask와 바닥에 맞춘 좌표를 고릅니다.
2. 현재 장애물의 실제 표시 프레임과 좌표를 가져옵니다.
3. 겹칠 수 있는 사각형 범위부터 계산합니다.
4. 그 범위에서 양쪽이 모두 `'1'`인 픽셀을 찾습니다.

그릴 때와 검사할 때 모두 `Math.trunc()` 기준의 정수 좌표를 사용합니다. 장애물 그림과 충돌 좌표가 서로 다른 반올림을 쓰지 않도록 한 것입니다.

마스크는 브라우저에서 PNG를 보고 매번 새로 만드는 것이 아닙니다. 새 등딱지는 `prepare_parry_assets.py`가 5프레임의 alpha 128 이상 영역을 합쳐 고정 mask로 저장합니다. `export_assets.py`가 Pygame에서 준비한 마스크를 JSON으로 저장합니다. 원본 기준의 알파 임계값과 장애물 윤곽을 안쪽으로 줄이는 여유도 포함됩니다. 구덩이형은 전용 충돌 프레임을 준비하는 경우도 있어 모든 눈에 보이는 장식 픽셀이 충돌 몸체라고 생각하면 안 됩니다.

그림만 다른 크기로 교체하고 마스크를 그대로 두면 표시와 판정이 달라질 수 있습니다. 이미지·프레임·마스크를 한 묶음으로 관리하는 이유입니다.

## 12. 장애물은 어떻게 고르고 움직일까

### 12-1. 패턴은 등장 순서의 목록이다

`GROUND_PATTERNS`, `SUMMER_PATTERNS`, `CAT_PATTERNS`, `SJ_PATTERNS`를 먼저 보세요. 예를 들어 실제 패턴 하나는 다음과 같습니다.

```javascript
['hsucat.png', 'sj.png']
```

이것은 “한성캣을 보낸 뒤 상찌를 보낸다”는 순서입니다. 배열에 두 이름이 있다고 두 장애물을 즉시 동시에 만드는 것이 아닙니다.

현재 엔진은 `this.obstacle`에 **현재 장애물 단위 한 개**를 둡니다. 상찌 두·세 마리는 이 단위의 `members`에 담아 각 마리를 따로 움직이고 검사합니다.

### 12-2. 등장 선택의 흐름

```text
allows(name)             지금 해금된 장애물인가?
availablePatterns       구성원 모두 해금된 패턴만 모으기
choosePattern()         난이도와 확률을 반영해 패턴 선택
patternQueue            아직 보내지 않은 패턴 구성원 보관
spawnObstacle()         다음 구성원과 동작·좌표 확정
```

첫 장애물은 기본 한성캣·치킨·상찌 중 하나를 고릅니다. 이후에는 대기열을 사용합니다. 다음 장애물은 화면 너비만 고려하지 않고 속도와 `recoverySeconds`를 반영해 이전 점프 후 회복할 시간을 확보합니다.

### 12-3. 계절별 해금

게임 중 실제 경과 시간을 기준으로 합니다. 인트로·일시정지 시간은 포함하지 않습니다.

| 누적 슬롯 | 시각 | 새로 허용되는 주요 내용 |
| --- | --- | --- |
| 0 | 0초, 첫 봄 낮 | 기본 인사 한성캣·치킨·상찌 |
| 2 | 50초, 첫 여름 낮 | 추가 지상·비행 치킨 |
| 4 | 100초, 첫 가을 낮 | 달리기·하품·책 한성캣 |
| 6 | 150초, 첫 겨울 낮 | 달리기 상찌·굴 파기 |
| 8 | 200초, 둘째 봄 낮 | 상찌 무리·탈출, 인사 캐릭터와 상찌의 점프 확대 |

이미 해금된 종류는 계절이 바뀌어도 계속 후보로 남습니다. 생성된 장애물의 동작은 그때 확정하므로, 접근 중 계절 경계를 지났다고 갑자기 새 점프를 선택하지 않습니다.

### 12-4. 모양은 비슷해도 피하는 방법은 다르다

| 장애물 동작 | 기본 대응 |
| --- | --- |
| 지상 인사, 일반 달리기, 낮은 점프 | 부기가 점프로 넘기 |
| 높은 점프·머리 위 점프 | 부기는 지상에서 아래로 통과 |
| 비행형 상·중 높이 | 아래로 통과 |
| 비행형 하 높이 | 점프로 넘기 |
| 굴 파기 상찌 | 지상으로 통과 |
| 탈출 상찌 | 올라오는 몸체를 점프로 피하기 |
| 높은·낮은 상찌가 섞인 무리 | 낮은 마리를 넘으면서 높은 마리 아래로 통과 |

실제 입력 시점은 속도와 몸체 폭에 따라 달라집니다. `obstacleRequiresJump`는 이런 동작 분류를 알려 주며 자동 점프 기능은 아닙니다. 플레이 중 언제 점프할지는 사용자가 결정합니다.

### 12-5. 장애물 점프는 부기 점프와 계산 방식이 다르다

부기는 입력으로 속도를 얻고 중력을 받습니다. 장애물의 정해진 점프는 `makeJump()`와 `jumpPlan()`으로 접근 x좌표에 따른 높이를 계산합니다.

`jumpPlan()`의 실제 식은 다음과 같습니다.

```javascript
-4 * this.height * p * (1 - p)
```

`p`는 점프 구간에서 얼마나 진행했는지를 뜻합니다. `p=0`과 `p=1`일 때 높이 변화는 0이고, `p=0.5`일 때 `-height`가 되어 가장 높이 올라갑니다. 그래서 “가까워지는 동안 올라갔다 내려오는 포물선”이 됩니다.

`makeJump()`는 몸체 폭과 속도, 머리 위 여유 등을 반영해 점프 시작·끝 구간을 정합니다. 상찌 무리는 구성원별로 계획과 출발 흔들림을 가집니다.

## 13. 점수와 시간은 어디에서 바뀌나

### 생존 점수

`update()`에서 이전 정수 초와 새 정수 초의 차이를 점수에 더합니다.

```javascript
const previousSeconds = Math.floor(this.elapsed + 1e-9);
this.elapsed += seconds;
this.score += Math.floor(this.elapsed + 1e-9) - previousSeconds;
```

0.9초에서 1.1초가 되면 `1 - 0`이므로 1점을 더합니다. 프레임을 한 번 그릴 때마다 1점을 주는 방식이 아닙니다. `1e-9`는 아주 작은 수로, 소수 계산 오차 때문에 정수 초 경계를 놓치는 일을 줄입니다.

### 통과 점수

`awardPassBonuses()`는 장애물의 오른쪽 끝이 부기의 x좌표를 지나면 10점을 줍니다. `passed`를 켜서 같은 장애물에 다시 점수를 주지 않습니다.

상찌 무리는 `member.passed`를 따로 확인하므로 두 마리는 총 20점, 세 마리는 총 30점입니다. 앞 마리를 통과한 뒤 뒷마리에 부딪히면 이미 얻은 앞 마리 점수는 남습니다. 이를 위해 통과 보너스를 먼저 처리하고 그다음 충돌을 확인합니다.

살아 있는 동안 약 12초를 달리고 일반 장애물 3개를 넘었다면 점수는 `12 + 3×10 = 42`점입니다. 아래로 통과한 장애물도 같은 보너스를 받습니다.

`formatTime()`은 시간을 `00:12` 같은 문자열로 **보여 주기만** 합니다. 실제 계산용 시간은 `engine.elapsed`의 초 단위 숫자입니다.

## 14. 계절·배경·속도는 같은 시계를 본다

25초가 한 슬롯이며 배경 순서는 다음과 같습니다.

```text
0 봄 낮 → 1 봄 밤 → 2 여름 낮 → 3 여름 밤
    → 4 가을 낮 → 5 가을 밤 → 6 겨울 낮 → 7 겨울 밤 → 0 봄 낮
```

`GameEngine`의 getter 세 개를 읽으면 전체 구조가 보입니다.

```javascript
get totalSlots() { return Math.floor((Math.max(0, this.elapsed) + 1e-9) / RULES.slotSeconds); }
get slot() { return this.totalSlots % 8; }
get cycle() { return Math.floor(this.totalSlots / 8); }
```

| 경과 시간 | totalSlots | slot | cycle |
| --- | --- | --- | --- |
| 0초 | 0 | 0 | 0 |
| 25초 | 1 | 1 | 0 |
| 200초 | 8 | 0 | 1 |
| 225초 | 9 | 1 | 1 |

`totalSlots`는 계속 커지고, `slot`은 화면용으로 0~7을 반복하고, `cycle`은 사계절을 몇 바퀴 완료했는지 나타냅니다. 봄으로 돌아왔다고 속도와 해금까지 초기화되지 않습니다.

`backgroundFrom`, `backgroundTo`, `backgroundAlpha`는 이전 배경과 다음 배경을 4초 동안 섞는 데 쓰입니다. `alpha`가 0이면 다음 배경이 안 보이고, 1이면 완전히 보입니다. `p*p*(3-2*p)`는 시작과 끝의 변화가 부드러운 곡선입니다.

배경은 `backgroundX`를 왼쪽으로 움직이고 같은 이미지를 옆에 한 장 더 그립니다. 한 장이 화면을 벗어나도 뒤에 이어진 그림이 보입니다.

속도는 `speedForSlot()`이 정합니다. 첫 7회 증가는 7%씩이고, 다음 8회 증가는 0.2%씩입니다. 이후 계산에 쓰는 증가 횟수는 더 커지지 않아 현재 설정의 실제 유지 배율은 약 **1.632배**입니다. 코드의 바깥 상한 `1.75`와 실제 도달 배율을 구분하세요.

`difficultyForSlot()`은 속도 외에도 회복 시간, 어려운 패턴 확률, 연속 패턴 확률을 돌려줍니다. 난이도를 바꿀 때는 속도 한 줄만 보는 것보다 이 묶음을 함께 봐야 합니다.

## 15. 게임오버와 기록 저장

### 15-1. 충돌과 결과 저장은 담당자가 다르다

```text
engine.collides()가 true
   → engine.gameOver = true
   → app.js의 frame()이 감지
   → finishRun()
      ├─ 이번 판을 저장했는지 확인
      ├─ store.recordRun(...)
      ├─ renderLeaderboard()
      └─ changePhase('gameover')
```

`recorded`라는 표시가 중복 저장을 막습니다. 엔진은 “충돌했다”는 게임 상태를 만들고, 앱은 “그 결과를 저장하고 종료 화면을 보여 준다”는 연결을 담당합니다.

### 15-2. localStorage는 이 브라우저의 작은 보관함이다

`storage.js`의 `PlayerStore`는 기존 identity·results 키를 유지하고 브라우저 ID와 사용자 목록을 따로 저장합니다.

```text
jumpbugi.web.v1.identity
jumpbugi.web.v1.results
jumpbugi.web.v1.browser-id
jumpbugi.web.v1.profiles
```

`identity`에는 현재 랭킹 사용자의 `player_id`와 `nickname`이 있습니다. `browser-id`는 같은 브라우저에서 유지하는 별도 로컬 ID이며 서버에 보내지 않습니다. `profiles`는 이전 UUID·이름을 보존합니다. 다른 닉네임으로 바꾸면 새 랭킹 UUID를 만들고 최고 기록을 0부터 집계하며, 기존 UUID·이름·결과·자격은 유지합니다. 같은 닉네임의 서로 다른 UUID를 합치지 않습니다. 이 ID들은 로그인 계정이나 인증된 사람을 뜻하지 않습니다. `results`에는 생성 당시 UUID·이름을 가진 완료 결과가 남습니다.

| 결과 필드 | 뜻 |
| --- | --- |
| `player_id`, `nickname` | 이 결과의 사용자 식별자와 플레이 당시 표시 이름 |
| `run_id` | 이번 판을 구분하는 ID |
| `score` | 최종 점수 |
| `survival_time` | 달린 시간, 초 단위 |
| `game_version` | 게임 버전 |
| `played_at` | 저장 시각, ISO 형식 |
| `death_obstacle` | 부딪힌 장애물 이름 |
| `max_speed` | 도달한 속도 배율 |
| `device_type` | 입력 환경을 기준으로 추정한 desktop 또는 mobile |

사용자 UUID별로 최근 기록과 최고 기록 최대 50개를 보관합니다. 새 사용자의 플레이 때문에 이전 UUID의 기록을 지우지 않습니다. `currentResults`는 현재 UUID의 결과만 고르며 `leaderboard()`는 그 결과를 점수 내림차순, 동점이면 생존 시간 내림차순으로 정렬해 상위 5개를 만듭니다.

**서버 모드가 꺼진 일반 정적 실행**의 상위 5개는 현재 랭킹 UUID의 플레이 결과 5개입니다. 같은 UUID의 여러 판이 함께 표시될 수 있지만 이전 사용자의 결과를 새 사용자의 목록·개인 최고값에 섞지 않습니다. 닉네임 전환은 과거 결과의 이름을 일괄 변경하지 않습니다. **공식 Pages의 공동 기록은 전체 사용자의 최고 한 행씩을 조회하므로 이 로컬 목록과 구분**합니다.

일반 정적 모드의 첫 플레이 전 기록판은 DEMO 예시이며 결과가 생기면 실제 로컬 목록으로 바뀝니다. 브라우저·주소·포트가 다르면 저장소도 다를 수 있습니다. 서버 모드에서는 브라우저 결과를 먼저 보관하더라도 공동 랭킹의 임시 대체 목록으로 표시하지 않습니다.

공동 기록판은 서버가 사용자별 최고 결과를 한 행씩 고른 목록입니다. `api.js`의 `serverConfiguration()`이 loopback `?server=1` 또는 허용한 공식 Pages를 선택합니다. loopback의 쿼리 없는 `/`는 FastAPI가 제공해도 정적 모드입니다.

| 서버 목록 상태 | 현재 화면 |
| --- | --- |
| 아직 정상 응답 없음(`null`)·조회 중 | 스켈레톤 5행. 로컬/예시 순위와 별도 갱신 문구 미노출 |
| 정상 응답 있음 | 최신 서버 목록·별도 상태 문구 없음. `[]`이면 정상 빈 목록 안내 |
| 첫 요청 실패·시간 초과 | 오류·재시도. 로컬 목록으로 전환하지 않음 |
| 다음 갱신 또는 갱신 실패 | 마지막 정상 서버 목록 유지. 정상 갱신 문구는 없고 실제 실패만 간결하게 안내 |

`renderLeaderboard()`의 shared/entries 분기와 표시 key를 읽으면 됩니다. 같은 내용이면 행을 다시 만들지 않고 버튼·포커스·스크롤을 유지합니다. `api.js`도 실패 시 마지막 정상 목록을 null로 지우지 않습니다. 게임 단계 phase와 서버 요청 상태 idle/syncing/saved/error는 서로 다른 상태입니다.

v2 소스에서는 **기록이 남아 있다는 사실과 새 저장 실패 안내를 분리**합니다. 이번 전송에서 새로 거부된 경우에는 짧게 알리지만, 정상 조회·재접속·새 유효 판 저장 뒤에는 `saveIssue=null`로 상태 문구를 지웁니다. 그렇다고 과거 거부 원본이나 `.status`를 삭제하지는 않습니다. 남아 있는 기록의 자세한 사유는 개발자 로그·전송 상태로 확인하고, 화면은 실제 오프라인이나 새 실패를 알리는 데 사용합니다.

저장소 접근이 차단돼도 `PlayerStore`는 메모리에 기록을 유지하고 안내를 표시합니다. 이 경우 새로고침 뒤까지 보관되지는 않습니다. Pygame의 `txt/high_score.txt`와 웹 기록은 별개입니다.

### 15-3. 닉네임 편집과 게임 입력을 분리하기

`app.js`의 `canEditNickname()` → `editNickname()` → `saveNickname()`을 차례로 찾습니다. 변경 버튼을 누르면 새 입력창을 만드는 대신 기존 폼의 `hidden`을 해제하고 현재 이름을 넣은 뒤 `focus()`·`select()`로 바로 수정하게 합니다. 열린 폼에서 변경 버튼을 다시 눌러도 작성 중인 내용을 덮어쓰지 않습니다.

| 게임 상태 | 닉네임 편집 |
| --- | --- |
| `ready`·`gameover` | 변경·입력·저장·취소 가능 |
| `loading`·`splash`·`transition` | 변경 불가 |
| `playing`·`playing`에서 일시정지 | 변경 불가 |

`refreshUI()`는 변경 버튼·입력란·저장·취소의 `disabled`를 상태에 맞춥니다. `hidden`은 폼 표시 여부, `disabled`는 조작 가능 여부입니다. 입력란에 `readonly`는 사용하지 않습니다. 편집 함수도 상태를 다시 확인하고, 다른 단계로 넘어가면 폼을 닫으므로 화면에서 버튼만 막는 것으로 끝나지 않습니다.

폼의 Enter는 기본 제출을 통해 저장하고 Esc는 취소합니다. `stopPropagation()`은 게임의 키 리스너까지 이벤트가 올라가지 않게 하며, 입력 자체의 기본 동작을 모두 막지는 않습니다. `isComposing` 또는 키 코드 229로 한글 조합 중임을 확인한 Enter만 `preventDefault()`로 즉시 제출을 막습니다. 따라서 글자를 확정하는 Enter와 닉네임을 저장하는 Enter를 구분합니다.

저장은 `PlayerStore.setNickname()`의 검증을 거칩니다. 원문의 보이지 않는 문자를 거부하고 앞뒤 공백을 정리한 2~12자를 받습니다. 현재 이름과 다르면 새 identity 객체·랭킹 UUID를 만들고 개인 최고값을 0부터 집계합니다. 이전 객체·UUID·이름·기록은 보존합니다. 현재 이름의 공백만 정리해 그대로 저장하면 전환하지 않고, 과거 이름을 다시 사용하면 또 다른 UUID를 만듭니다. 취소는 저장소와 서버를 변경하지 않습니다.

`currentResults`로 현재 UUID를 고르는 동작과 과거 결과 객체를 수정하는 동작은 다릅니다. `PlayerStore.setNickname()`이 새 객체를 만드는 부분과 `BrowserServerSync.syncIdentity()`가 전송기를 선택하는 부분을 나눠 읽으세요. 2026-11-28에 정적 목록을 사용자별 한 행으로 묶던 임시안은 원복했으며, 현재의 UUID 전환과 다른 변경입니다. 당시 경위는 [WEB_REVIEW](WEB_REVIEW.md#2026-11-28-로컬-기록-표시-재판단과-임시안-원복)에 보존합니다.

### 15-4. 로컬 서버에서 현재 이름과 과거 기록 보존하기

서버 모드의 사용자 전환은 `setNickname()` → `BrowserServerSync.syncIdentity(newIdentity)` → 해당 UUID의 기존 `LocalServerSync.registerIdentity()` → `POST /api/players` 순서입니다. 새 UUID 등록을 마친 뒤 그 사용자의 결과를 전송합니다. A의 대기 결과는 A의 자격·UUID·당시 이름으로, B의 결과는 B의 것으로 처리합니다. `players.nickname`은 각 UUID의 등록 이름, `runs.nickname`은 플레이 당시 이름이며 기존 사용자의 랭킹 이름을 B로 덮어쓰지 않습니다.

판이 끝나면 로컬 결과를 먼저 보관하고 API 대기열에 넣습니다. 로컬 서버는 `jumpbugi.web.v1.pending`, 공개 모드는 `jumpbugi.web.v1.cloud-pending`을 사용하며 각 전송기는 자기 UUID만 처리합니다. 사용자·모드별 활성 대기 상한은 50개이고, 거부 원본은 유지한 채 각 키의 `.status`에 별도 표시합니다. 기존 5~60초 재시도·응답 비교·중복 방지·영구 거부 처리를 재사용합니다. 새 명시적 오프라인 판은 아래 별도 분석 수집을 사용하지만 구형 보류·출처 불명·온라인 검증 실패 원본은 임의 재분류하지 않고 해당 UUID의 브라우저에 보존합니다. 서버 시작 시각을 뒤늦게 만들지 않습니다. 초반에는 이 통신 세부를 건너뛰어도 됩니다. [처리 기준](OFFLINE_SYNC.md)·[BACKEND](BACKEND.md)를 참고하세요.

이 결과는 **판 종료 요약**입니다. 점프 직전 상태·행동 시각·입력 순서가 없으므로 이 DB만으로 사람의 시연을 복원해 모방학습할 수 없습니다. 새 실험 데이터는 [게임 AI 학습 설계](GAME_AI_STUDY.md)의 후속 과제입니다.

### 15-5. 오프라인 분석 기록과 공식 랭킹을 구분하기

먼저 저장 위치와 의미만 나누어 봅니다. 시작할 때 서버 확인을 받고 검증을 통과한 새 판은 `runs`, 명확히 오프라인으로 시작한 새 판은 연결 복구 후 `offline_analysis_runs`에 저장합니다. 두 경우 모두 처음에는 해당 UUID의 브라우저 원본을 먼저 보관합니다. 후자의 서버 저장은 “실제로 플레이한 점수를 서버가 인증했다”는 뜻이 아닙니다.

| `play_analysis`의 구분 | 뜻 | 공식 랭킹 |
| --- | --- | --- |
| `verified_online` | 새 서버에서 온라인 검증 근거와 함께 저장 | 포함 |
| `ranked_legacy` | 기존 랭킹 결과, 새 검증 근거를 소급 부여하지 않음 | 기존 정책 유지 |
| `unverified_offline` | 형식·소유권 등을 검사한 분석용 미검증 결과 | 제외 |

`run_ingest_registry`는 같은 판의 UUID가 처음 선택한 저장 경로를 보존합니다. 온라인 검증 실패 후 분석 경로로 바꾸는 동작은 하지 않습니다. 브라우저는 `.capture.run.<run_id>`·`.capture.origin.<run_id>` 키에 새 판의 종류/소유자를 따로 저장하고 지원 capability를 확인한 뒤 제출합니다. 새 종류가 유실되면 임의로 추측해 보내지 않고 원본을 보존합니다. 재접속 때 현재 닉네임으로 과거 원본을 바꾸지 않는다는 원칙과 같습니다.

아래는 **실제 운영 데이터가 아닌 학습용 예제**입니다. Python의 목록·딕셔너리를 익힌 뒤 실행하고 두 출력이 다른 이유를 설명해 보세요.

```python
plays = [
    {"player": "A", "score": 10, "kind": "verified_online"},
    {"player": "A", "score": 4, "kind": "verified_online"},
    {"player": "B", "score": 99, "kind": "unverified_offline"},
]
official = [play for play in plays if play["kind"] == "verified_online"]
print("수집한 판 수:", len(plays))
print("공식 예제 최고 점수:", max(play["score"] for play in official))
```

완료 기준은 A의 낮은 4점 판도 수집에 포함되고, B의 99점이 공식 최고점에 들어가지 않는 이유를 말하는 것입니다. 다음에는 UUID를 A/B 두 값으로 두고 이름이 같아도 합치지 않는 예제를 만들어 보세요. 운영 DB·브라우저 저장소를 직접 수정하는 실습은 아닙니다.

실제 분석은 기존 `players.csv`·`runs.csv`를 유지하고 `play_analysis.csv`를 별도 추출합니다. Pandas의 선택 인자 `--play-analysis`는 분석용 집계를 더하며 기존 공식 최고점·주간 순위 출력은 바꾸지 않습니다. 두 시각 `played_at`(클라이언트 결과 생성)·`received_at`(서버 최초 저장)도 구분합니다. [최종 보고서](OFFLINE_ANALYTICS_RELEASE_2026-12-04.md)와 [DBeaver 안내](DBEAVER_ANALYTICS_2026-12-02.md)에서 실제 권한·CSV 검사 결과를 확인하세요.

## 16. 화면 배치: style.css를 읽는 순서

### 16-1. 게임과 기록판의 바깥 배치

먼저 다음 실제 규칙을 찾으세요.

```css
.play-layout {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(250px, 1fr);
  gap: 24px;
  align-items: stretch;
}
```

넓은 화면에서 게임과 기록판을 약 3:1로 놓는 규칙입니다. 기록판은 최소 250px이므로 모든 화면에서 정확히 75:25인 것은 아닙니다. 전체 영역은 `.app-shell`이 최대 1320px로 제한합니다.

`@media (max-width: 1000px)`에서는 한 열로 바꿉니다. 좁은 화면에서는 게임 → 점수 줄 → 기록판 순서가 됩니다. `@media (max-width: 520px)`에서는 여백·글자·아이콘을 더 작게 조정합니다.

터치 환경의 가로 화면이며 높이가 560px 이하이면 별도의 미디어 쿼리가 게임 너비를 화면 높이에도 맞춥니다. 화면을 회전했을 때는 너비 조건뿐 아니라 이 규칙도 확인하세요. `prefers-reduced-motion` 규칙은 움직임 감소를 요청한 환경에서 로딩 스피너의 회전을 끕니다.

넓은 화면의 `.ranking-card`는 게임 카드가 만든 높이를 따르고, 긴 `.ranking-list`만 안에서 스크롤합니다. 게임오버마다 바깥 기록판을 새로 만들거나 다른 곳으로 옮기는 구조가 아닙니다. 결과가 바뀌면 목록 항목의 내용만 갱신합니다.

### 16-2. 게임 화면의 모양

`.game-stage`의 `aspect-ratio: 16 / 9`는 게임 영역 비율을 유지합니다. `canvas`의 `width: 100%; height: 100%`는 그 안을 채우는 표시 크기입니다.

`app.js`의 `syncCanvasResolution()`은 고해상도 화면에서 그림이 흐려지지 않도록 도화지 픽셀 수를 조절합니다. 배율은 1~2로 제한하고 `context.setTransform(...)`으로 그리기 좌표를 맞춥니다. 도화지가 1280×720으로 준비되더라도 게임 규칙 좌표는 여전히 640×360입니다.

### 16-3. 게임 위에 겹치는 버튼과 안내

`.stage-overlay`는 `position: absolute; inset: 0`으로 게임 영역 위를 덮습니다. 시작·정지·결과 화면은 이 오버레이를 켜고 끄는 방식입니다.

`[hidden] { display: none !important; }`와 `showOverlay()`가 연결됩니다. 모든 오버레이를 지워 버렸다가 다시 만드는 것이 아닙니다.

게임 아래 `.game-hud`의 점수·시간 줄은 계속 같은 위치에 남습니다. 기록판도 플레이 전·중·후에 같은 HTML 영역에 남습니다. 상단 일시정지 버튼은 현재 표시하지 않으며, 키보드 Esc와 화면 이탈 자동 정지를 사용합니다.

아이콘에 글자가 없어도 HTML의 `aria-label`이 “게임 시작”, “계속 달리기” 같은 접근성 이름을 제공합니다. `:focus-visible`은 키보드로 이동할 때 초점을 보여 줍니다.

## 17. Pygame 원본과 웹 코드의 대응

웹 실행은 Python 게임 코드를 직접 호출하지 않습니다. 규칙을 JavaScript로 옮기고 그림·마스크를 준비해 별도 실행할 수 있도록 한 구조입니다. 아래 Pygame 파일명은 모두 `jumpbugi/desktop_prototype/` 기준입니다. 2026-11-22에 소스 위치를 정리했으며 기존 기능별 분리는 유지합니다.

| Pygame에서 찾던 곳 | 웹에서 읽을 곳 | 내용 |
| --- | --- | --- |
| `main.py`의 `JumpBugi` | `app.js`의 이벤트·`frame()`·상태 함수 | 입력, 시작 단계, 반복 실행 |
| `frontend.py`의 `GameView` | `app.js`의 `draw()`·HTML·CSS | 그림과 UI 표시 |
| `backend.py`의 `GameState` | `engine.js`의 `GameEngine` | 플레이어 상태, 물리, 충돌, 득점 |
| `patterns.py` | `engine.js`의 패턴 배열·선택 함수 | 해금된 등장 순서 고르기 |
| `obstacles.py` | `engine.js`의 `makeJump()`·`obstacleFrame`·`drawParts` | 장애물 동작과 포즈 |
| `season.py` | `engine.js`의 슬롯·배경 getter | 계절 순환, 배경 혼합 |
| `difficulty.py` | `speedForSlot()`·`difficultyForSlot()` | 속도, 회복 간격, 패턴 확률 |
| `config.py` | `engine.js`의 `RULES`와 주변 상수 | 웹 규칙 설정 |
| `assets.py` | `tools/export_assets.py` → `assets/manifest.json` | 이미지 프레임과 마스크 준비 |
| `storage.py`와 최고점수 파일 | `storage.js`의 `PlayerStore` | 저장 방식은 브라우저 기록으로 변경 |

주의할 차이는 세 가지입니다.

1. Pygame은 논리 화면이 480×360이고 웹은 640×360입니다.
2. Pygame 시작 대기는 흰 배경의 달리는 부기이고, 웹은 인트로 전체 그림을 시작 입력까지 유지합니다.
3. `config.py` 값을 바꿔도 웹 `RULES`가 자동으로 바뀌지는 않습니다. Python과 JavaScript의 설정은 별도 코드입니다.

자산을 다시 만들 때만 Pygame과 원본 코드가 필요합니다. `jumpbugi/web/`에서 실행하는 명령은 다음과 같습니다.

```powershell
python -B tools/export_assets.py
```

이 도구는 `desktop_prototype/assets.py`가 만든 프레임과 마스크를 읽어 `web/assets/`에 저장합니다. 실제 사용하는 원본 소스·이미지의 해시를 전후로 비교해 원본이 바뀌지 않았는지도 확인합니다. 단순 실행·코드 읽기에는 자산 재생성이 필요하지 않습니다. `manifest.json`의 긴 `0/1` 문자열을 손으로 편집하며 공부할 필요도 없습니다.

## 18. 직접 해 보는 안전한 작은 실습

한 번에 한 가지를 바꾸고, 결과를 본 뒤 원래 값으로 돌려놓으세요. 테스트가 기존 게임 규칙을 확인하므로 규칙을 바꾼 실습에서는 관련 테스트가 실패할 수 있습니다.

### 실습 A. 게임을 바꾸지 않고 상태 관찰하기

게임을 실행한 브라우저에서 `F12` → Console을 엽니다.

```javascript
window.__JUMPBUGI__.phase
window.__JUMPBUGI__.engine.playerY
window.__JUMPBUGI__.engine.isJumping
window.__JUMPBUGI__.engine.score
window.__JUMPBUGI__.engine.totalSlots
```

이들은 현재 값만 읽는 표현입니다. 점프 전후의 `playerY`와 `isJumping`을 비교하세요. Console을 열거나 다른 창을 눌러 자동 정지가 걸리면 게임 화면으로 돌아가 직접 재개합니다.

`__JUMPBUGI__`는 점검을 위해 실행 중 인스턴스를 노출한 통로입니다. 바깥 객체가 고정되어 있어도 안의 엔진 상태까지 모두 읽기 전용인 것은 아니므로, 공부할 때는 위처럼 조회만 하세요.

### 실습 B. 기록판의 간격만 바꾸기

`style.css`의 `.play-layout`에서 `gap: 24px`을 `gap: 32px`로 바꿔 봅니다. 새로고침 후 카드 사이 간격을 관찰합니다. 점프와 점수는 같은 규칙으로 움직입니다. 다시 24px로 돌립니다.

### 실습 C. 점프 높이를 예상하고 확인하기

`engine.js`에서 `jumpSpeed: -15`를 잠깐 `-13`으로 바꿉니다. 위쪽 초기 속도의 크기가 줄었으므로 더 낮게 뛸 것으로 예상할 수 있습니다. 실행해 확인한 뒤 `-15`로 되돌립니다.

기존 장애물 회피 여유가 달라지므로 이 값을 최종 밸런스 변경으로 바로 확정하지는 마세요. 점프 값과 장애물 높이·회복 시간은 연결되어 있습니다.

### 실습 D. 충돌 마스크 예제를 직접 이해하기

`tests/engine.test.js`에서 이름에 `alpha masks`가 들어간 테스트를 찾습니다. 작은 마스크 두 개와 좌표를 그림으로 그려 보고 어떤 위치에서 두 `'1'`이 겹치는지 예상하세요. 이 테스트는 게임 전체를 켜지 않아도 충돌 함수만 검사합니다.

### 실습 E. 저장을 지우지 않고 구조 확인하기

개발자 도구의 Application → Local Storage에서 `jumpbugi.web.v1.identity`와 `jumpbugi.web.v1.results`를 조회합니다. 게임오버 전후의 결과 개수를 비교하세요. 메뉴 이름은 브라우저에 따라 다릅니다. 기존 기록과 Pygame 점수 파일을 삭제할 필요는 없습니다.

## 19. 자동 테스트와 브라우저 점검

### 19-1. 게임 규칙·저장 검사

`jumpbugi/web/`에서 다음 명령을 실행합니다. 개발 검사에는 Node 22 이상을 권장합니다.

```powershell
node --test tests/*.test.js
```

또는 `package.json`의 명령을 통해 `npm test`로 실행할 수 있습니다. 별도 npm 의존성 설치는 필요하지 않습니다.

`engine.test.js`는 다음 질문에 답합니다.

- 30·60·120Hz에서 같은 점프 궤적을 계산하는가?
- 투명한 픽셀을 충돌로 처리하지 않는가?
- 정지·게임오버에서 시간·이동·점수가 멈추는가?
- 계절 해금과 속도 계산이 정해진 기준을 따르는가?
- 마리별 통과 점수가 한 번씩만 붙는가?
- 내보낸 실제 마스크를 쓰는 장애물 동작들을 회피할 수 있는가?

`storage.test.js`는 ID 유지, 결과 필드, 정렬, 잘못된 값 거부, 저장소 차단, 50개 제한, 오래된 최고 기록 보존을 검사합니다.

`api.test.js`는 정적 모드의 미접속, 공개 출처·소유권·시작, 재시도·이름·과거 결과 보존, 초기 지연·빈 응답·갱신 유지·실패/시간 초과를 검사합니다. `offline.test.js`는 연결 복구·재접속·중복 방지·거부 원본 보존·재시도 제한과 안내 상태를 검사합니다. `audio.test.js`의 22개는 가짜 미디어와 AudioContext로 재생 조건·자동 재생 거부·음소거·일회성 알림을 검사합니다. **현재 오디오 소스의 전체 Node 106개 PASS**입니다. 앞선 오프라인 v2의 Node 84개·격리 브라우저 21묶음·공개 7파일 일치와 v1/11월 29일의 공개 검사는 당시 범위로 남깁니다. 기초 단계에는 engine.test.js의 점프 검사 하나와 예상 결과부터 읽으세요.

일부 Windows 샌드박스에서는 기본 테스트의 하위 프로세스 실행이 EPERM으로 막혔습니다. 기존 검사에서는 해당 옵션을 지원하는 Node에서 `node --test --test-isolation=none tests/*.test.js`로 전체를 확인했습니다. 실행 환경 문제와 게임 검사 실패를 구분합니다. 통합 DB·공개 브라우저 도구는 별도의 조건/권한이 필요하므로 초반 학습 명령으로 무작정 실행하지 않습니다.

테스트에서 `random: () => 0.9`처럼 난수를 고정하는 이유는 매번 같은 조건으로 재현하기 위해서입니다. `MemoryStorage`는 브라우저 저장소를 흉내 내는 테스트 전용 객체이므로 실제 사용자 기록을 건드리지 않습니다.

### 19-2. 실제 브라우저 흐름 검사

서버가 켜진 상태에서 다른 터미널을 열어 `jumpbugi/web/`에서 실행합니다.

```powershell
node tools/browser-smoke.mjs http://127.0.0.1:8000/
```

이 도구는 설치된 Chrome 또는 Edge를 사용하고 Node의 내장 WebSocket 기능이 필요합니다. PC·모바일 크기를 모사해 화면과 주요 입력 흐름을 검사합니다. 화면과 보고서는 로컬 `web/.qa/`에 저장됩니다.

오디오 전용 검사는 프로젝트 `jumpbugi/`의 `node tools/verify_audio_ui.mjs`입니다. 12월 1일 Chrome·Edge PC와 모바일 터치 모사 27묶음에서 실제 MP3·효과음 디코딩·인트로 반복·입력 후 재생·재접속/음소거/기록 보존을 확인했습니다. 로컬 후보 파일과 모의 API를 사용해 운영 요청·DB 쓰기는 없었습니다. 실물 휴대폰·Safari·사람의 귀로 청취와 공개 오디오 배포는 별도 미확인입니다. 이 검사 도구 자체를 초보자의 필수 학습 과제로 삼지 않습니다.

로컬 FastAPI·PostgreSQL 모드의 닉네임·키보드·터치와 저장 검사는 [BACKEND](BACKEND.md)의 실행 준비 후 `jumpbugi/`에서 `node tools/verify_local_backend.mjs "http://127.0.0.1:8000/?server=1"`로 수행합니다. 이어 `server/local.py verify-report`로 보고서의 UUID를 실제 DB와 대조합니다. 2026-11-27에는 Chrome·Edge 각각 10개 검사 묶음과 직접 SQL 대조가 통과했으며 자세한 범위는 [WEB_REVIEW](WEB_REVIEW.md)에 있습니다. 아래 휴대폰 접속 방법은 정적 게임의 확인이며 loopback 전용 API·DB의 모바일 운영 검증이 아닙니다.

모바일 크기를 흉내 낸 검사와 실제 휴대폰의 성능·터치감 확인은 다릅니다. 실제 휴대폰 확인은 같은 Wi-Fi에서 다음처럼 서버를 연 뒤 PC의 IPv4 주소로 접속합니다.

```powershell
python -B serve.py --host 0.0.0.0
```

PC에서 `ipconfig`로 주소를 찾아 휴대폰에서 `http://PC의IPv4주소:8000/`을 엽니다. 휴대폰의 `127.0.0.1`은 휴대폰 자신을 가리키므로 PC 주소로 바꿔야 합니다. 필요한 경우 Windows의 해당 개인 네트워크 Python 연결 허용 설정을 확인합니다.

### 19-3. Python 원본 검사

Pygame 쪽도 함께 수정했다면 `jumpbugi/`에서 원본 테스트를 실행합니다.

```powershell
python -B -m unittest discover -s tests -v
```

웹 테스트 통과가 Python 테스트 통과를 대신하거나, 반대의 경우를 보장하는 것은 아닙니다. 실행 언어와 상태 객체가 각각 있기 때문입니다.

## 20. 막혔을 때 어디부터 볼까

| 증상 | 먼저 확인할 곳 |
| --- | --- |
| 게임이 열리지 않음 | 서버 터미널이 켜져 있는지, HTTP 주소·포트가 맞는지 |
| 로딩에서 멈춤 | Console 오류와 Network의 manifest·PNG 응답 |
| Space를 눌러도 시작 안 함 | 첫 2초 `splash`가 끝났는지, 버튼 초점·입력 대상 확인 |
| 점프가 안 됨 | `phase`, `engine.paused`, `engine.gameOver`, `engine.isJumping` |
| 게임이 갑자기 멈춤 | 탭·창 이동으로 자동 정지됐는지 확인하고 직접 재개 |
| 점수 계산이 이상함 | `update()`의 생존 점수와 `awardPassBonuses()`를 분리해 확인 |
| 그림과 충돌이 다름 | 표시 프레임·`drawParts`·manifest 마스크를 함께 확인 |
| 게임 화면 크기가 이상함 | CSS 비율과 논리 화면 크기, `syncCanvasResolution()` 구분 |
| 휴대폰에서 접속 안 됨 | 같은 Wi-Fi, 서버의 `--host`, PC IPv4·포트·방화벽 확인 |
| 기록이 다른 주소에서 안 보임 | localStorage의 주소·포트·브라우저가 같은지 확인 |
| 기록이 새로고침하면 사라짐 | 저장소 안내와 `store.persistent` 경로 확인 |
| 닉네임을 수정할 수 없음 | `ready`·`gameover`인지, `canEditNickname`·폼 `hidden`·입력 `disabled`·초점 확인 |
| 닉네임이 DB에 반영되지 않음 | loopback `?server=1`과 로컬 API 실행·서버 상태·재시도 안내 확인 |
| config.py를 바꿨는데 웹이 같음 | 웹의 `RULES`는 별도 JavaScript 설정임을 확인 |

문제를 찾을 때는 “입력 → 상태 계산 → 그림 → 저장” 중 어느 단계가 기대와 다른지 먼저 나누세요. 예를 들어 `playerY`는 바뀌는데 그림이 안 움직이면 입력보다 그리기 경로를 먼저 확인합니다.

## 21. Pygame 기초 뒤 웹을 네 번에 나누어 읽기

이 네 번은 겨울방학 전체 일정이 아닙니다. Python 기초·작은 게임 뒤의 웹 비교 경로이며, [주 15시간 로드맵](LEARNING_ROADMAP.md)의 완료 기준이 우선입니다. 처음에는 한 번의 내용을 여러 날에 나눠도 됩니다.

### 첫 번째: 실행과 파일 구분

1~6장을 읽고 게임을 실행합니다. `index.html`에서 Canvas와 점수 줄, 기록판을 찾습니다. `app.js`, `engine.js`, `storage.js`의 역할을 말로 설명할 수 있으면 충분합니다.

### 두 번째: Space부터 착지까지

7~10장을 읽습니다. `keydown` → 앱 `jump()` → 엔진 `jump()` → `update()` → `updateStep()` → `draw()`를 편집기에서 차례로 찾아갑니다. 함수 이름과 바뀌는 변수만 메모합니다.

### 세 번째: 장애물과 게임 규칙

11~14장을 읽습니다. 충돌 마스크, 장애물 한 단위, 상찌 구성원, 통과 점수, 누적 슬롯과 화면 슬롯의 차이를 설명해 봅니다. 작은 테스트 하나를 읽고 결과를 먼저 예상합니다.

### 네 번째: 저장·화면·작은 수정

15~20장을 읽고 실습 A와 B를 합니다. 그다음 C처럼 규칙 한 값을 잠깐 바꿉니다. 원복한 뒤 테스트를 실행하고 수정 범위가 기대와 맞는지 확인합니다.

## 22. 이해했는지 확인하는 질문

1. `serve.py`가 멈췄을 때 새로고침하면 왜 게임을 다시 못 불러올까요?
2. CSS로 화면을 두 배 크게 보여 주면 점프 높이 계산 값도 두 배가 될까요?
3. 시작에 쓴 Space가 왜 점프까지 일으키지 않을까요?
4. `engine.paused`가 `true`이면 `phase`는 무엇일까요?
5. `velocityY = -15`가 아래쪽이 아니라 위쪽 이동인 이유는 무엇일까요?
6. `engine.update()`와 `draw()`를 나눈 이유는 무엇일까요?
7. 사각형이 겹쳤는데 `masksOverlap()`이 `false`일 수 있을까요?
8. 상찌 두 마리 중 한 마리를 넘고 다음 마리에 부딪히면 보너스는 어떻게 될까요?
9. 200초 때 `totalSlots`, `slot`, `cycle`은 각각 무엇일까요?
10. 닉네임이 같은 것과 같은 `player_id`인 것은 왜 다를까요?
11. 일반 정적 모드의 첫 예시 점수와 공식 Pages의 최초 로딩 화면은 무엇이 다를까요?
12. Pygame의 `config.py`를 수정하면 웹 설정도 자동으로 바뀔까요?
13. 닉네임 편집 중 Space가 게임 시작으로 전달되지 않는 이유는 무엇일까요?
14. 닉네임 변경 후 현재 이름과 과거 결과의 이름이 달라도 되는 이유는 무엇일까요?

### 답을 짧게 확인하기

1. 서버가 HTML·JS·이미지를 전달하므로 새 요청에 답할 서버가 없어집니다.
2. 논리 좌표는 그대로입니다. 표시 크기만 달라집니다.
3. `ready`에서는 시작 단계로만 전환하고, `playing`에서만 엔진 점프를 호출합니다.
4. 보통 `playing`입니다. 일시정지는 별도 `pause` 단계가 아닙니다.
5. 화면은 아래로 갈수록 y가 커져 음수 속도는 위쪽입니다.
6. 계산과 표시를 따로 이해하고, 화면 없이 게임 규칙을 검사할 수 있습니다.
7. 겹친 곳에 두 마스크의 `'1'`이 함께 없으면 충돌하지 않습니다.
8. 첫 마리의 10점은 남고, 아직 통과하지 못한 마리 점수는 없습니다.
9. `8`, `0`, `1`입니다.
10. 닉네임은 표시 이름이고 `player_id`는 식별 키입니다.
11. 일반 정적 모드는 첫 플레이 전에 DEMO를 보여 주지만, 공식 Pages는 서버 응답 전 스켈레톤을 보여 줍니다. 성공 후 서버 순위만 표시하고 초기 실패에는 오류·재시도를 제공합니다.
12. 아닙니다. 웹의 `RULES`와 관련 상수는 별도로 관리합니다.
13. 폼의 키 전파를 차단하고 전역 키 처리도 편집 중이면 끝내기 때문입니다.
14. 현재 이름은 identity/players, 플레이 당시 이름은 results/runs에 각각 보존하기 때문입니다.

이 질문에 답할 수 있다면 다음 수정 때 “어느 파일의 어떤 함수부터 볼지”를 스스로 정할 수 있습니다. 그다음에는 한 기능을 골라 실제 호출을 끝까지 따라가며 범위를 넓히면 됩니다.
