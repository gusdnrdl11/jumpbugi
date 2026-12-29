# 점프부기

**운영 후속 완료 — 진행률85%:** 2026-12-29 승인 후 최신 백업/독립 복원·실제PG16.16 격리 검증을 통과하고 운영 API 한 파일을 갱신했습니다. 공개 API는 게임0.1.0/0.2.0과 패링을 지원하며 기존 데이터·권한·보호는 보존했습니다. 공식 웹은 기존 계절판이며 **공식 main/Pages는 운영 결과 보고 후 별도 승인 대기**입니다. [운영 결과·검증 범위·복구 근거](docs/AUDIO_INTRO_RELEASE_2026-12-29.md)를 따릅니다. 아래 API 승인 대기 설명은 앞선65% 단계입니다.

**2026-12-29 최신 로컬 후보: 웹 0.5.0 / `20261229-audio-intro-1`.** 제공 MP3 6개로 패링·빙판·네 계절 이벤트의 소리와 페이드를 연결하고 흰 인트로에 PC/모바일 조작 안내를 추가했습니다. 게임 기록/API `0.2.0`과 기존 물리·패링·저장은 유지합니다. 웹214·서버/실제DB52·JS/HTTP6·릴리스8·Edge/Chrome 각14·패링18·로컬 서버 브라우저/SQL2행 검사를 통과했습니다. 공식 웹은 기존 계절판이며 운영 API 갱신과 main/배포는 단계별 별도 승인 대기입니다. [변경·테스트·현재 PC 실행·운영 복구 계획](docs/AUDIO_INTRO_RELEASE_2026-12-29.md)을 따릅니다. 아래 0.4.1은 이전 단계의 기록입니다.

**2026-12-29 패링 연출 개선 로컬 후보:** 웹 `0.4.1`·`20261229-parry-refine-1`은 장애물의 튕김 방향·상승 속도·회전을 성공 순간에 정하고 게임오버 순간의 캐릭터 이미지·프레임·좌표를 유지합니다. PC 아래 키/모바일 아래 스와이프의 5프레임 250ms 패링·유지 숙이기·20점과 기존 낮은 비행 높이는 유지합니다. 게임 기록 계약과 API 버전은 `0.2.0` 그대로입니다. 웹 자동 검사 207개·서버 경계/DB stub 11개·릴리스 8개·Edge PC/모바일 모사 18개를 통과했습니다. 연출 개선은 로컬 커밋 `4cda48f`로 완료했고, 최신 지시에 따라 개발 브랜치에서 API 호환성을 검증·보존합니다. 공식 main Push·웹 배포·운영 API 변경은 별도 승인 전까지 보류합니다. [API 변경 계획·로컬 검증·개발 브랜치](docs/PARRY_API_COMPATIBILITY_2026-12-29.md)를 따릅니다. [설정·구조·검증·미확인 사항](docs/PARRY.md)과 [이번 요청·첨부 원문](docs/prompts/2026-12-29-parry-refinement.md)을 참고하세요. 아래 공개 배포 이력과 구분합니다.

**2026-12-28 계절 이벤트 공식 배포 완료:** 웹 `0.3.0`·태그 `20261227-seasonal-preview-1`은 v2 PNG 9종으로 환경 물리와 움직이는 비·바람·꽃잎·낙엽·눈을 추가합니다. 첫 4계절은 보호하고 다음 계절부터 구간마다 한 번 무작위로 예약합니다. `?seasonDebug=1` 연습 모드에서는 9종을 즉시 확인할 수 있으며 기록을 저장·전송하지 않습니다. API `0.2.0`·기록 계약 `0.1.0`은 유지합니다. 사용자 승인 후 `9699da7` — `계절변경 난이도 추가`를 공식 `origin/main`에 Push했고 Actions 검사·배포 성공 및 공개 코드·이미지·배포 manifest 105항목 일치를 확인했습니다. [구현·설정·실행·검증과 실제 배포 결과](docs/SEASONAL_EVENTS.md)를 참고하세요.

**2026-12-04 점프음 후속 갱신:** 웹 `0.2.1`·태그 `20261204-jump-clean-1`에서 원본의 타격성 반복을 줄인 0.22초 점프음을 사용합니다. 원본 MP3는 보존하며 API `0.2.0`·게임 계약 `0.1.0`은 유지합니다. [현재 음원과 검사](docs/WEB_REVIEW.md#2026-12-04-점프-음원-정리본)를 따르며 아래는 분석 수집 운영 이력입니다.

**2026-12-04 운영 반영 완료 — 웹/API `0.2.0`:** 릴리스 `20261203-offline-analysis-1`은 기존 검증·공식 랭킹을 유지하면서 새 완전 오프라인 판을 별도 분석 테이블에 수집합니다. 게임 기록 계약은 `0.1.0`입니다. 기능 커밋 `282b08d`의 공식 배포와 공개 3환경의 검증 24행·미검증 21행, 실제 SQL·CSV·새 데이터 포함 백업/독립 복원이 PASS입니다. [최종 구현·배포 보고서](docs/OFFLINE_ANALYTICS_RELEASE_2026-12-04.md)의 기술 GO·미확인과 실제 배포 SHA를 따릅니다.

**2026-12-02 식별 개선 공개 이력 `20261202-identity-1`:** 닉네임 변경 시 브라우저 ID를 유지하고 새 랭킹 UUID로 시작합니다. 기존 사용자·기록·대기열을 보존합니다. `d0902ce`를 두 main에 Push했고 공식 Pages의 검사·배포 성공과 공개 13파일·commit manifest 일치를 확인했습니다. [식별 개선 보고서](docs/IDENTITY_CHANGE_2026-12-02.md)를 따릅니다.

점프부기는 장애물을 뛰어넘거나 아래로 달려 통과하는 러너입니다. Python/Pygame **HansungRun Pygame Prototype 1.0**과 HTML/CSS/JavaScript **점프부기 Web 0.4.1 로컬 소스**를 함께 보관합니다. 두 버전의 실행과 점수 저장은 독립적입니다. 실제 공개 버전은 최종 배포 보고서를 따릅니다. Pygame 기준본은 Python·게임 규칙 학습과 향후 게임 AI 실험의 참고 대상으로 유지하며 라즈베리파이 이식에도 참고합니다. 모방학습·강화학습·학습형 NPC는 아직 구현하지 않았습니다.

**공식 서비스는 [gusdnrdl11/jumpbugi](https://github.com/gusdnrdl11/jumpbugi)의 `main` → `web/` → [기존 게임 주소](https://gusdnrdl11.github.io/jumpbugi/)입니다.** 튜터링 저장소는 배포하지 않습니다. 2026-12-02 공개 오디오판 `20261201-audio-1`의 12파일 일치와 Chrome·Edge·모바일 모사의 실제 Oracle 저장·랭킹·재접속을 확인했습니다. [배포 구조 점검](docs/DEPLOYMENT_AUDIT_2026-12-02.md)에 원인·변경·검증 범위를 기록합니다. 기존 소규모 학습용 베타 GO와 운영 한계는 [BETA_RELEASE](docs/BETA_RELEASE.md)를 따릅니다.

**2026-12-01 운영 복구:** 월초 트래픽 계측의 DB 발행 지연을 수정해 공개 API를 복구했습니다. 기존 보호·기록을 보존하고 PC·모바일 모사의 실제 저장과 실제 백업 재실행 후 정상 동작을 확인했습니다. [사건 보고서](docs/INCIDENT_2026-12-01_API.md)를 참고하세요.

**2026-12-01 웹 오디오:** 인트로·점프·종료·개인 최고점 효과음은 현재 공개 웹에 포함됩니다. 당시 Node 106개·PC/모바일 모사 27묶음과 후속 공개 파일 일치를 확인했으며 실물 기기 청취는 별도 미확인입니다. [날짜별 범위](docs/WEB_REVIEW.md)를 따릅니다.

Git 저장소 루트는 이 폴더의 상위입니다. 상위에는 `.github/`, `study/`, 저장소 README가 있고, 현재 `jumpbugi/`에는 게임과 문서를 둡니다. 저장소는 [개인 jumpbugi](https://github.com/gusdnrdl11/jumpbugi)와 [튜터링 jumpbugi](https://github.com/hansung-tutoring/jumpbugi)이며 기존 문서 기준 기본 브랜치는 `main`입니다.

## 운영 데이터 조회·분석

기존 로컬 DBeaver 연결을 유지하고 별도 조회 계정과 SSH 터널을 준비했습니다. [DBeaver·CSV·Pandas·Power BI 안내](docs/DBEAVER_ANALYTICS_2026-12-02.md)에서 실제 승인·조회·추출/분석과 GUI 확인 상태를 구분합니다. CSV·분석 산출물은 Git 제외 `output/`에 보관합니다.

공식 검증 결과는 기존 `runs`, 새 미검증 오프라인 결과는 `offline_analysis_runs`로 나누고 `run_ingest_registry`가 UUID별 경로를 고정합니다. 통합 `play_analysis`는 `verified_online`·`ranked_legacy`·`unverified_offline`을 표시하며 미검증은 공식 랭킹·경품 대상에서 제외합니다. 기존 조회 계정에는 새 뷰 SELECT만 추가하는 범위가 승인됐고 운영 반영 결과는 최종 보고서를 따릅니다. 기존 CSV는 유지하며 통합 `play_analysis.csv`를 별도 추출합니다.

## 실행


아래 명령은 현재 `jumpbugi/` 폴더에서 실행합니다. 기존 확인 환경은 Python 3.13.15·Pygame 2.6.1입니다. 데스크톱 실행에는 Pygame이 필요하고, 웹 로컬 서버는 Python 표준 라이브러리만 사용합니다. 웹 게임 실행에는 Pygame이나 npm 패키지가 필요 없습니다.

```powershell
# Pygame
python -B -m desktop_prototype.main

# 웹: 실행 후 http://127.0.0.1:8000/ 접속
python -B web/serve.py
```

로컬 PostgreSQL 저장을 사용하려면 [백엔드 실행 안내](docs/BACKEND.md)를 따라 가상환경·DB를 준비한 뒤 아래 명령을 실행하고 Chrome과 Edge에서 같은 주소 `http://127.0.0.1:8000/?server=1`을 엽니다. 정적 서버와 API는 기본 포트가 같으므로 동시에 실행할 때는 한쪽 포트를 바꿉니다.

```powershell
./.venv/Scripts/python.exe -B server/local.py run
```

Pygame은 `python -B desktop_prototype/main.py`, `desktop_prototype/` 안에서 `python -B main.py`, 상위 Git 루트에서 `python -B -m jumpbugi.desktop_prototype.main`으로도 실행할 수 있습니다. Windows 웹 실행 래퍼는 `web/start_web.bat`입니다. 휴대폰 접속은 [웹 실행 안내](web/README.md)를 따릅니다.

| 조작 | Pygame | 웹 |
| --- | --- | --- |
| 시작 | 첫 이미지 이후 아무 키 | 인트로 대기에서 시작 버튼·키·터치 |
| 점프 | Space | Space·게임 화면 터치/클릭 |
| 정지·재개 | Esc | 정지: Esc·탭/창 이탈. 재개: Esc·재생 버튼 |
| 재시작 | 게임오버 후 Enter | 게임오버 후 Enter·재시작 버튼 |
| 종료 | 창 닫기·Ctrl+F4 | 브라우저 탭 닫기 |

두 버전 모두 첫 연출 후 플레이하고 재시작은 연출을 생략합니다. Pygame은 480×360, 웹은 640×360 논리 화면입니다. 웹 입력 대기는 인트로 그림을 유지하며 Pygame의 흰 배경 달리기 대기와 다릅니다. 상세한 시작 흐름·계절·장애물·점수·충돌 규칙은 [ARCHITECTURE](docs/ARCHITECTURE.md)에 모았습니다.

웹 닉네임은 시작 대기·게임오버에서 기록판의 **변경** 버튼으로 입력하고 저장·취소합니다. 시작 연출·플레이·일시정지 중에는 변경할 수 없습니다. 편집 중 키 입력은 게임 조작으로 전달하지 않습니다. 다른 이름을 저장하면 브라우저 ID를 유지하고 새 랭킹 UUID·기록 없음으로 시작하며, 이전 UUID·이름·기록·최고값·자격은 보존합니다. 과거 대기는 생성 당시 사용자로 전송하고 같은 이름으로 UUID를 합치지 않습니다. [식별 정책](docs/IDENTITY_CHANGE_2026-12-02.md)과 [새 수집 구조](docs/OFFLINE_ANALYTICS_RELEASE_2026-12-04.md)를 따릅니다.

웹 인트로 음악은 재접속 후에도 재생을 시도하며, 자동 재생이 차단되면 소리 버튼이나 첫 입력으로 켭니다. 점프 성공·충돌 종료에 해당 소리가 나고, 기존 본인 최고점을 처음 초과할 때 판마다 한 번 알립니다. 첫 기록·동점은 무음입니다. 음소거 선택을 보관하며 숨김·일시정지에는 효과음을 멈춥니다. [음원과 동작 안내](web/README.md#음악과-효과음)를 참고하세요. 오디오는 게임 AI 학습 전에 반드시 익혀야 하는 기술이 아닙니다.

## 프로젝트 지도

```text
jumpbugi/
├── desktop_prototype/     Pygame 소스 11개, 기존 모듈 경계 유지
├── web/                   독립 웹 게임·실행 자산·Node 검사·개발 서버
├── server/                 FastAPI·PostgreSQL·로컬 도구·운영 설정과 검사
├── docs/
│   ├── ARCHITECTURE.md     현재 구조·실행·데이터 흐름
│   ├── BACKEND.md          로컬 API·DB 실행·스키마·검증·재개 기록
│   ├── CLOUD_DEPLOYMENT.md Oracle Cloud 적용·점검·백업·운영 절차
│   ├── BETA_RELEASE.md     학습용 베타의 최신 판정·실제 저장 증거
│   ├── COST_SECURITY.md    비용·트래픽 보호·콘솔 확인과 남는 위험
│   ├── CHANGELOG.md        완료 작업·당시 검증 이력
│   ├── TODO.md             미완료 작업
│   ├── GAME_IDEA.md        게임 기획·신규 아이디어
│   ├── STUDY_NOTES.md      Python/Pygame 학습
│   ├── WEB_REVIEW.md       웹 코드 검토·점검 결과·개선 후보
│   ├── WEB_STUDY.md        웹 기술·코드 분석·실습
│   ├── LEARNING_ROADMAP.md 기초 학습자·주 15시간 겨울방학 계획
│   ├── GAME_AI_STUDY.md    기초 이후 NPC·모방/RL·난이도 조절 설계
│   ├── DIFFICULTY_REPORT.json 기존 자동 회피·연속 플레이 보고
│   ├── prompts/           실제 요청 색인·프롬프트 작성 양식
│   └── archive/           과거 설계·검증·배경 생성 프롬프트
├── image/                 Pygame 실행 자산과 보존 이미지
├── txt/                   실제 최고점수와 폴더 안내
├── tests/                 역할별 Python 자동 검사
├── tools/verify_difficulty.py  난이도 검사
├── AGENTS.md               AI 작업·참조 기준
└── README.md               소개·실행·문서 길잡이
```

## 문서와 학습 순서

**2026-12-01 학습 방향:** AI소프트웨어학과라도 Python 문법·클래스·수학을 이미 안다고 가정하지 않습니다. 주 15시간 이상을 기준으로 **Python 기초 → 사각형으로 작은 게임 완성 → 규칙 NPC·자신의 행동 기록 → 모방학습·강화학습** 순서로 공부합니다. 겨울방학 10주는 시작 계획이며, 모델 완성보다 직접 설명·수정할 수 있는 작은 작품을 우선합니다. 서버 기술 전체를 먼저 공부할 필요는 없습니다.

먼저 [학습 로드맵의 첫 주](docs/LEARNING_ROADMAP.md#4-첫-주에-바로-할-일)를 보고, [Pygame 학습 노트](docs/STUDY_NOTES.md)의 필요한 장만 읽으세요. [웹 학습 문서](docs/WEB_STUDY.md)는 같은 동작의 비교 자료로, [게임 AI 학습 설계](docs/GAME_AI_STUDY.md)는 규칙 봇과 기록을 직접 다룬 뒤의 참고서로 사용합니다.

| 문서 | 관리 목적 |
| --- | --- |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | 디렉터리·주요 함수·호출 관계·데이터 흐름·현재/향후 경계 |
| [BACKEND](docs/BACKEND.md) | 로컬 FastAPI·PostgreSQL 설치·실행·API 계약·저장 검증·재개 지점 |
| [CLOUD_DEPLOYMENT](docs/CLOUD_DEPLOYMENT.md) | 실제 서버 점검 결과, 공개 전환의 승인 경계, 보안·백업·복구 절차 |
| [COST_SECURITY](docs/COST_SECURITY.md) | PAYG 정책·조건부 비용 계산·트래픽 보호의 한계·계정에서 남은 확인 |
| [CHANGELOG](docs/CHANGELOG.md) | 실제 완료 작업과 날짜별 검증 기록 |
| [TODO](docs/TODO.md) | 남은 확인·개선·향후 개발 계획 |
| [GAME_IDEA](docs/GAME_IDEA.md) | 추가 장소·날씨 후속안·게임 요소 등의 기획과 현재 구현의 경계 |
| [STUDY_NOTES](docs/STUDY_NOTES.md) | Python/Pygame 개념·현재 코드 분석·연습과 해설 |
| [WEB_REVIEW](docs/WEB_REVIEW.md) | 웹 구현 검토·검사 범위와 한계·개선 사항 |
| [계절 이벤트](docs/SEASONAL_EVENTS.md) | v2 PNG 9종·첫 사계절 보호·계절 예약·환경 물리·VFX의 구현과 검증 |
| [WEB_STUDY](docs/WEB_STUDY.md) | HTML/CSS/JavaScript 학습과 코드 읽기·작은 실습 |
| [LEARNING_ROADMAP](docs/LEARNING_ROADMAP.md) | 기초부터 주 15시간·10주 계획, 코드 리뷰 순서·독립 제작 완료 기준 |
| [GAME_AI_STUDY](docs/GAME_AI_STUDY.md) | 향후 규칙 NPC→행동 기록→BC/RL→난이도 조절의 계약·평가·공식 자료 |
| [프롬프트 관리](docs/prompts/README.md) | 실제 원문·재사용 양식·기존 설계 자료의 출처와 상태 |
| [웹 README](web/README.md) | 웹 실행·모바일 접속·입력·로컬 기록 안내 |

처음에는 로드맵에서 순서를 정하고 학습 문서를 읽습니다. 구조와 실제 함수를 확인할 때는 ARCHITECTURE와 소스를 대조합니다. 코드 위치는 [Pygame 역할과 연결](docs/ARCHITECTURE.md#pygame-역할과-연결), [웹 이식본 구조](docs/ARCHITECTURE.md#웹-이식본-구조)에서 찾습니다. 웹 학습 관리본은 `docs/WEB_STUDY.md`입니다.

## 검사

```powershell
# jumpbugi/에서 Python 회귀 검사
python -B -m unittest discover -s tests -v

# jumpbugi/web/에서 Node 내장 검사
node --test tests/*.test.js

# jumpbugi/web/에서 설치된 Chrome/Edge의 브라우저 검사
node tools/browser-smoke.mjs http://127.0.0.1:8000/
```

브라우저 검사 전에는 웹 서버를 별도 실행합니다. 검사 환경과 실제 결과는 [CHANGELOG](docs/CHANGELOG.md), 웹 검사의 기존 범위는 [WEB_REVIEW](docs/WEB_REVIEW.md)에 기록합니다. 화면·터치 모사는 실제 휴대폰의 조작감 검증과 구분합니다.

난이도 설정을 바꾼 경우 `jumpbugi/`에서 `python -B tools/verify_difficulty.py --output docs/DIFFICULTY_REPORT.json`으로 재검사합니다. 기존 보고서는 2026-11-22의 25초 슬롯 설정 결과이며 이번 문서 정리 때문에 재생성하지 않습니다. 자동 회피 가능성이 사람의 반응·재미를 입증하지는 않습니다.

## 저장·배포·향후 확장

Pygame 기록은 `desktop_prototype.config.HIGH_SCORE_PATH`가 가리키는 `txt/high_score.txt`입니다. 테스트는 별도 임시 점수 파일을 사용합니다. 웹은 브라우저·접속 주소별 `localStorage`에서 사용자 UUID별 결과 최대 50개와 최고 기록을 보관하고 현재 사용자의 상위 5개를 표시합니다. 서버 모드는 신규 결과를 PostgreSQL에 저장하고 사용자별 최고 기록을 함께 표시합니다. 전송 실패 시 각 UUID의 원본·모드별 활성 대기 최대 50개와 거부 원본을 유지합니다.

기록판의 닉네임 옆 **변경** 버튼에서 2~12자의 이름을 설정할 수 있습니다. 바꾸지 않으면 자동 생성 이름으로 바로 플레이합니다. 웹은 다른 닉네임을 저장하면 새 랭킹 UUID를 만들고 최고 기록을 0부터 집계합니다. 기존 UUID·닉네임·기록·최고점수는 보존합니다. **현재 사용자 최고**는 이 브라우저의 현재 UUID 기록이며 서버 공동 랭킹과 저장 범위가 다릅니다. 과거 로컬 기록을 일괄 업로드하지 않습니다.

웹은 [공식 GitHub Pages](https://gusdnrdl11.github.io/jumpbugi/)에 배포합니다. 2026-12-02 실제 조회에서 오디오판 `a2bc4e4`·`20261201-audio-1`의 배포 성공과 공개 파일 일치를 확인했습니다. [배포 워크플로](../.github/workflows/deploy.yml)는 공식 저장소·main 조건과 검사를 통과한 `./jumpbugi/web`만 업로드합니다. 튜터링 Pages는 꺼져 있고 해당 배포 워크플로도 비활성입니다. 기존 URL·QR코드·API 출처는 유지합니다.

웹의 정적 배포 번호·API 호환 버전은 [release.json](web/release.json), 데스크톱 `1.0.0`은 [desktop_prototype](desktop_prototype/__init__.py)의 `__version__`으로 따로 관리합니다. 웹 기록 형식 `game_version=0.1.0`은 기존 전송 대기열과 서버 검증의 계약이므로 정적 웹 변경마다 올리지 않습니다. API 계약 변경 시 이전 기록을 수용하는 서버를 먼저 배포하고 웹을 갱신합니다. 실제 서버 소스·스키마가 로컬과 일치하면 서버 재배포는 필요하지 않습니다.

[server/](server/README.md)는 로컬 FastAPI·PostgreSQL과 공개 API를 구현합니다. 웹 소스는 위 Pages의 `/jumpbugi/` 경로에서만 `https://140.83.82.104` API를 선택합니다. 공개 모드는 정확한 Origin, 브라우저 Bearer 소유권, 서버 시작 시각과 결과 범위 검사, 요청 제한을 적용합니다. UUID와 Bearer는 브라우저 구분·소유권 확인용이며 실명 계정 인증이나 게임 재연산 검증을 제공하지 않습니다.

2026-11-29 사용자 승인으로 Oracle 공개 API를 별도 릴리스 경로에 적용하고 Nginx의 필요한 5개 API 경로를 개방했습니다. 외부 보안 검사 18개·실제 PostgreSQL API 27개와 실제 Oracle API를 이용한 Chrome·Edge·모바일 모사 저장 검사가 통과했습니다. 공식 주소의 실물 휴대폰 결과 6건도 각각 DB 1행과 대조했고 이름 변경·재접속·원래 데이터 보존을 확인했습니다. 이후 랭킹 UI의 Node 57개·공개 브라우저 48개 검사는 조회·표시 검사이며 새 저장 시험과 구분합니다. 상세 근거는 [학습용 베타 배포 기록](docs/BETA_RELEASE.md), 서버 운영 절차는 [클라우드 배포 안내](docs/CLOUD_DEPLOYMENT.md)를 따릅니다.

[비용·보호 점검](docs/COST_SECURITY.md)은 공식 정책·서버 기술 검사와 사용자의 OCI 콘솔 확인을 구분합니다. 기존 5GB 경고·10GB 차단과 실제 차단·복구·재부팅 유지, 요청률·연결수·본문 제한을 검증했습니다. 비용·무료 적용·Budget·Quota의 정상 여부는 사용자의 콘솔 확인으로 완료했으며 구체적 청구액·예상액은 전달받지 않아 수치를 보장하지 않습니다. 웹 차단 뒤에도 VM·볼륨·SSH와 다른 자원의 비용은 발생할 수 있습니다. 추가 유료 자원 생성과 보호 정책 완화는 하지 않습니다.

자동 백업은 매일 04:00 KST·gzip 압축·SHA256·전체 해독 검사·7일 초과분 정리와 최근 유효 2개 보존을 운영에 적용했습니다. 11월 29일 첫 실행·별도 임시 DB 복원과 재부팅 유지가 PASS였고, 11월 30일·12월 1일 04시 정시 성공도 확인했습니다. 12월 1일 13:51 실제 백업 재실행 후 DB·서비스·보호 보존과 외부 API 정상도 확인했습니다. [백업 운영 절차](server/ops/README.md#postgresql-백업과-복구-검사)와 [후속 사건 보고서](docs/INCIDENT_2026-12-01_API.md)를 따릅니다. 같은 디스크의 백업만으로 서버 전체 손실을 복구할 수 없으므로 서버 밖 비공개 사본은 별도로 관리해야 합니다.

## 보존·작업 원칙

[AGENTS.md](AGENTS.md)를 따릅니다. 실행 소스·자산·실제 점수·테스트·도구의 기존 위치와 모듈 경계를 유지합니다. `image/`의 이전 이미지도 배율·위치 기준에 쓰일 수 있어 이름이나 외관만으로 삭제하지 않습니다.

`../study/`, Python 학습 노트, 과거 보관 자료는 현재 구현의 근거와 구분합니다. `study/`의 이전 연습·래퍼는 보존하며 새 독립 실습 공간으로 활용하는 원칙은 로드맵에 정리합니다. 문서 정리만을 이유로 게임 소스·실제 점수·학습 코드를 수정하지 않습니다. 커밋·Push·배포는 사용자가 승인한 범위와 실제 반영 결과를 구분해 기록합니다.
