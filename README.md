# 점프부기 저장소

**2026-12-04 점프음 후속 갱신:** 웹 `0.2.1`·태그 `20261204-jump-clean-1`은 원본의 타격성 반복을 줄인 0.22초 점프음을 사용합니다. API `0.2.0`·게임 기록 계약 `0.1.0`은 유지합니다. [최신 음원·검사 범위](jumpbugi/docs/WEB_REVIEW.md#2026-12-04-점프-음원-정리본)를 따르며 아래는 분석 수집 운영 이력입니다.

**2026-12-04 운영 반영 완료:** 웹/API `0.2.0`·릴리스 `20261203-offline-analysis-1`에서 검증 기록과 미검증 오프라인 분석 기록을 분리했습니다. 게임 기록 계약 `0.1.0`·데스크톱·기존 주소/QR은 유지합니다. 기능 커밋 `282b08d`의 공식 Pages 배포, 실제 운영 검증 24판·미검증 21판 저장, CSV·새 데이터 백업/독립 복원이 PASS입니다. [최종 구현·운영 결과](jumpbugi/docs/OFFLINE_ANALYTICS_RELEASE_2026-12-04.md)의 기술 GO와 실물 기기/GUI 미확인을 구분합니다.

점프부기는 Python/Pygame 데스크톱 프로토타입과 HTML/CSS/JavaScript 웹 게임으로 구성된 러너 프로젝트입니다. 게임 실행·개발 문서는 [jumpbugi/README.md](jumpbugi/README.md)에서 확인합니다.

## 저장소 지도

```text
저장소 루트/
├── .github/workflows/deploy.yml  GitHub Pages 정적 배포
├── .gitignore                   Python 캐시·개인 편집기 설정 제외
├── README.md                    저장소 안내
├── jumpbugi/                    현재 게임과 프로젝트 문서
│   ├── desktop_prototype/       Python/Pygame 기준본
│   ├── web/                     독립 웹 게임과 실행 자산
│   ├── server/                  Oracle/로컬 FastAPI·PostgreSQL·운영 도구
│   ├── docs/                    구조·기록·학습·프롬프트
│   ├── image/                   Pygame 자산과 보존 이미지
│   ├── tests/                   Python 자동 검사
│   ├── tools/                   난이도 검사 도구
│   └── txt/                     실제 Pygame 최고점수
└── study/                       개인 학습·독립 실습 공간
```

로컬 저장소 폴더 이름은 환경에 따라 다를 수 있습니다. 이 환경에서는 `pygame/`가 Git 루트이고 그 안의 `jumpbugi/`가 게임 프로젝트입니다. 아래 명령은 Git 루트에서 실행합니다.

```powershell
# Pygame 프로토타입: Pygame이 설치된 Python 필요
python -B -m jumpbugi.desktop_prototype.main

# 웹: Python 표준 라이브러리 정적 서버
python -B jumpbugi/web/serve.py
```

웹은 `http://127.0.0.1:8000/`에 접속합니다. 두 버전의 실행과 점수 저장은 독립적입니다.

## 개발·학습 안내

- [전체 구조와 데이터 흐름](jumpbugi/docs/ARCHITECTURE.md)
- [기술 학습 로드맵](jumpbugi/docs/LEARNING_ROADMAP.md)
- [Python/Pygame 학습](jumpbugi/docs/STUDY_NOTES.md), [웹 학습](jumpbugi/docs/WEB_STUDY.md)
- [미완료 작업](jumpbugi/docs/TODO.md), [변경 이력](jumpbugi/docs/CHANGELOG.md)
- [프롬프트 관리](jumpbugi/docs/prompts/README.md), [AI 작업 지침](jumpbugi/AGENTS.md)
- [로컬 서버 실행](jumpbugi/server/README.md)

`study/`의 기존 단계별 연습 코드와 예전 래퍼는 학습 자료로 보존합니다. 현재 게임의 진입점이나 실행 의존성이 아니며, 보존이 실행 가능성을 뜻하지는 않습니다. 새 연습은 게임 코드·실제 점수와 분리해서 진행합니다.

## 배포와 확장 상태

공식 서비스 저장소는 [gusdnrdl11/jumpbugi](https://github.com/gusdnrdl11/jumpbugi)이며, [기존 게임 주소](https://gusdnrdl11.github.io/jumpbugi/)와 해당 주소의 QR코드를 유지합니다. [배포 워크플로](.github/workflows/deploy.yml)는 공식 저장소의 `main`에서 웹·배포·API 호환 검사 관련 변경이 있을 때 `./jumpbugi/web`을 GitHub Pages에 배포합니다. 데스크톱·학습·문서만 바꾸면 웹 자동 배포는 실행하지 않습니다.

`hansung-tutoring/jumpbugi`는 튜터링 보관용입니다. Pages 배포 워크플로는 비활성화되어 있으며 서비스 배포 대상으로 사용하지 않습니다. 공식 워크플로에도 저장소 조건을 두어 튜터링 사본에서 배포 작업이 실행되지 않게 합니다.

이 PC의 `main` upstream·기본 push 대상은 공식 `origin/main`으로 설정했습니다. 서비스 반영은 `git push origin main`으로 대상을 명시합니다. 튜터링 동기화는 별도 작업입니다.

공식 웹은 Oracle FastAPI `https://140.83.82.104`에 연결하고 PostgreSQL에 매 판 결과를 저장합니다. 공동 랭킹은 DB의 사용자별 최고 기록을 조회합니다. 일반 로컬 정적 웹은 브라우저에만 저장하고, 로컬 DB 개발은 [BACKEND](jumpbugi/docs/BACKEND.md)의 `http://127.0.0.1:8000/?server=1`을 사용합니다. 계정 로그인·게임 재연산 검증은 미구현입니다.

`0.2.0` 공개 API의 기존 검증 통과 판은 `runs`, 명확히 오프라인에서 시작한 새 판은 `offline_analysis_runs`에 수집합니다. `run_ingest_registry`가 UUID별 수집 경로를 고정하며 공식 랭킹은 계속 `runs`만 읽습니다. 미검증 기록은 랭킹·경품 산정에서 제외하고, 과거 검증 근거가 없는 기존 결과는 소급 인증하지 않습니다. 기존 보류 기록의 임의 재분류도 하지 않습니다.

웹 릴리스는 [release.json](jumpbugi/web/release.json), 오프라인 데스크톱 버전은 [desktop_prototype](jumpbugi/desktop_prototype/__init__.py)의 `__version__`으로 별도 관리합니다. 기록의 `game_version`과 FastAPI 버전은 API 호환 계약이며 정적 웹 배포 번호와 다릅니다. 변경 시 이전 미전송 기록을 보존하고 서버 호환성을 먼저 확인합니다. 실제 서버는 별도 설치 경로를 사용하므로 GitHub push만으로 백엔드가 갱신되지 않습니다. [배포 점검 보고서](jumpbugi/docs/DEPLOYMENT_AUDIT_2026-12-02.md)에 현재 검증 범위를 기록합니다.

## 운영 DB 조회·분석

기존 로컬 DBeaver 연결은 `127.0.0.1:55432/jumpbugi_local`로 유지합니다. 별도 운영 연결은 SSH 22를 경유해 서버 내부 `127.0.0.1:5432/jumpbugi`에 조회 전용 계정으로 접속합니다. [DBeaver·CSV·Pandas·Power BI 안내](jumpbugi/docs/DBEAVER_ANALYTICS_2026-12-02.md)에 실제 승인·검증·사용자 GUI 확인 상태를 정리했습니다. CSV는 추출 시점 사본이고 자동 동기화되지 않으며 원시 자료·분석 산출물은 Git 제외 폴더에 보관합니다.

새 통합 `play_analysis` 뷰는 `verified_online`·`ranked_legacy`·`unverified_offline`을 구분합니다. 기존 조회 계정 권한을 유지하고 새 뷰 SELECT만 추가하는 범위가 승인됐습니다. 운영 적용·권한 검증 여부는 최종 보고서를 따릅니다. 기존 `players.csv`·`runs.csv`는 유지하고 통합 자료는 별도 `play_analysis.csv`와 Pandas의 선택 인자 `--play-analysis`를 사용합니다.
