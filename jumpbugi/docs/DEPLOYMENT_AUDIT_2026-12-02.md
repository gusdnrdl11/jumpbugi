# 2026-12-02 공식 웹 배포·DB 연동 점검

기준: KST. 공식 서비스는 `gusdnrdl11/jumpbugi/main`의 `jumpbugi/web`이다. 기존 게임 주소 <https://gusdnrdl11.github.io/jumpbugi/>와 해당 주소의 QR코드를 유지한다. 튜터링 저장소는 학습 자료이며 배포하지 않는다. 오프라인 데스크톱은 별도 유지한다.

## 변경 전 조사 결과

- 양쪽 원격 main은 `a2bc4e4aed187f242819a559d9d8229f13b87e7c`였다. 공식 [Pages 실행 #15](https://github.com/gusdnrdl11/jumpbugi/actions/runs/46631580662)은 성공했다. **22:17 KST** 공개 런타임·음원 12파일이 현재 소스와 일치해 최신 오디오 웹 `20261201-audio-1`이 이미 배포됨을 확인했다.
- 로컬 `main`의 upstream은 `tutoring/main`이었고 `remote.pushDefault`와 `branch.main.pushRemote`는 없었다. 일반적인 pull/push 대상을 공식 저장소로 오인할 수 있는 설정이었다. upstream을 `origin/main`, 두 push 설정을 `origin`으로 바로잡았다. 이는 이 PC의 Git 설정이며 서버·DB 설정이 아니다.
- 기존 워크플로에는 저장소 조건·경로 필터가 없어 양쪽 main push 때 배포가 실행됐다. 튜터링의 최근 3개 배포는 실패했다. 현재 직접 조회한 튜터링 Pages 설정은 404(꺼짐), `deploy.yml`은 `disabled_manually`다. 두 서비스가 정상 배포되어 동일 DB를 덮어쓰는 상태는 아니다.
- 실제 웹 소스는 공식 `https://gusdnrdl11.github.io/jumpbugi/`에서만 `https://140.83.82.104`를 선택한다. 튜터링 출처는 API를 선택하지 않는다. 서버도 공식 HTTPS Origin 하나만 허용한다. 튜터링 배포를 끄는 작업과 Oracle↔PostgreSQL 연결 사이에는 코드상 의존성이 없다.
- 루트 README는 Pages가 브라우저 저장만 하고 클라우드는 향후 계획이라고 설명했고, 프로젝트 문서도 이미 배포된 오디오판을 미배포로 표시했다. 실제 상태와 문서가 달랐다.
- **22:18 KST** TLS 검증·health DB ok·정확한 CORS·소유권·본문/요청 제한·외부 DB 포트 차단을 포함한 기존 검사 **18개 PASS**. 변경 전 DB는 **사용자 31·플레이 170건**이었다. 보호 latch는 없고 Nginx/API/PG는 정상이었다.
- 기록 미반영 장애는 이번 공식 주소의 실제 플레이에서 재현되지 않았다. 기록판은 사용자별 최고 결과 상위 5명을 보여주므로 낮은 점수도 DB에는 저장되지만 표시 순위는 바뀌지 않을 수 있다. 개인 최고는 브라우저 저장이고 공동 기록은 서버 조회다. 과거 브라우저 기록을 일괄 업로드하거나 기존 식별/대기열을 초기화하지 않았다.

## 변경 내용

- Pages 검사·배포 job을 공식 저장소의 `refs/heads/main`에 한정한다. 웹·워크플로·API 호환 검사 관련 경로만 push 배포를 실행한다. 데스크톱·일반 문서·학습 수정만으로 배포하지 않는다. 튜터링의 기존 비활성 상태는 유지한다.
- 이 PC의 `main` 추적·기본 push 대상을 공식 `origin/main`으로 수정했다. 배포 작업은 `git push origin main`처럼 대상을 명시한다. 튜터링에 소스 동기화가 필요해도 별도 작업으로 취급한다.
- 웹 회귀, 공개 API 경계, 웹/API 릴리스 호환 검사를 통과한 뒤 동일 경로 `./jumpbugi/web`을 업로드한다. 배포 권한은 해당 job에만 부여하고 동시 배포를 직렬화한다.
- `web/release.json`에 웹 릴리스·공식 저장소·URL·API 버전을 명시한다. CI는 공개 `deployment.json`에 실제 소스 commit을 남긴다. 데스크톱은 별도 `__version__=1.0.0`이다. 기존 웹 `game_version=0.1.0`과 브라우저 저장 키는 유지한다.
- API 계약 변경 시 서버가 기존 미전송 버전도 수용하도록 먼저 배포하고 웹을 갱신한다. 현재 웹/API 버전 불일치는 배포 검사에서 차단한다. **이번 실제 Oracle 실행 경로의 `server/main.py`·`schema.sql`은 현재 소스와 LF 정규화 SHA256이 같아 서버 재설치·재시작을 하지 않는다.** GitHub push만으로 Oracle 서버가 자동 갱신되지는 않는다.
- README와 운영 문서의 현재 배포 설명을 정정하고, 읽기 전용 `audit_service_release.py` 및 Pages commit 대조를 추가한다.

## 실제 테스트와 운영 보존

| 범위 | 결과 |
| --- | --- |
| 변경 전 공식 공개 파일 | 웹·음원 12파일 일치 PASS |
| 공개 API 보안·연결 | 기존 검사 18개 PASS, TLSv1.3, DB health ok |
| 웹 회귀 | Node **106개 PASS** |
| API 경계 | 기존 가상환경의 `PublicBoundaryTests` **6개 PASS**, DB 쓰기 없음 |
| 릴리스 호환 검사 | **4개 PASS**. 현재 계약·서버 미지원 웹 버전 거부·튜터링 대상 거부·오래된 API 캐시 태그 거부 |
| 실제 공식 웹 플레이 | Chrome·Edge·390px 모바일 모사에서 각 1판, 실제 API 저장·소유권·동일 제출 재시도·이름 변경·재접속·랭킹 반영 PASS |
| 직접 PostgreSQL 조회 | 세 결과의 전체 전송 필드가 각 1행과 일치. 자격·판 시작 각 1행, 현재 이름과 당시 이름 구분, 최고 결과 일치 PASS |
| 운영 백엔드 버전 | `/opt/jumpbugi-beta/20261128T202406Z_954c603602eb483c8c2890e0e842c9b0`의 main/schema가 현재 소스와 일치 |
| 최근 정시 백업 | **12/02 04:00 KST** 마지막 실행 success/exit 0. 관리 dump/manifest SHA256 일치, 0600·디렉터리 0700. 백업 timer enabled/active, 다음 **12/03 04:00 KST** |
| 공식 새 배포 | 커밋 `97fd862812387ac582fed0bae654aff348e8dbe1`, [Actions #16](https://github.com/gusdnrdl11/jumpbugi/actions/runs/46892684029)의 verify/deploy 모두 success |
| 배포 후 공개 파일 | **22:37 KST** 웹·음원·release 13파일 일치 + `deployment.json`의 공식 저장소·commit·릴리스·기록/API 버전 일치 PASS |
| 운영 보존 비교 | 네 테이블 **34/173/32/174행**의 기존 행 지문 전부 보존. 정책 **26경로(실제 25파일·미설치 1경로)** 상태·해시 동일, Nginx/API/PG/SSH/vnStat PID 동일, latch 없음, 최신 백업 쌍·SHA256·timer 유지. 비교 **19항목 PASS** |
| 튜터링 최종 상태 | Pages 404·워크플로 `disabled_manually` 유지. 새 배포 실행 없음, main은 기존 `a2bc4e4` 유지. 공식 변경을 튜터링에 push하지 않음 |

라이브 검사로 시험 사용자·결과가 각각 **3건** 추가되어 **사용자 34·플레이 173건**이 됐다. 기존 행 삭제·초기화·덮어쓰기·스키마 변경은 하지 않았다. 세 시험 기록은 검증 근거로 유지한다. 전체 행 해시 보존 비교의 기준점은 라이브 3판 **후**, 공식 배포 **전 22:23 KST**이며 그 이전 행 전체의 해시를 새로 검증했다고 확대하지 않는다.

기존 5GB 경고·10GB 차단·계측 오류 3회·600초·수동 해제, 매일 04시 백업·7일 보관·유효 최소 2사본을 변경하지 않는다. 운영 설정·env·guard·Nginx·방화벽·백업 파일은 읽기 전용으로 해시만 대조한다. OCI 자원·예산·Quota·청구 설정을 변경하거나 새로 조회하지 않았으며, 실제 청구 금액을 보장하는 검사는 아니다. 백업을 새로 실행하거나 복원·보관 정리를 재수행하지 않았다.

## 재현 명령·비공개 근거

Git 루트에서:

```powershell
node --test jumpbugi/web/tests/*.test.js
python -B jumpbugi/tools/verify_release_contract.py
# 아래 두 명령은 jumpbugi/에서 기존 .venv 사용
.\.venv\Scripts\python.exe -B -m unittest server.tests.test_public_api.PublicBoundaryTests -v
python -B tools/verify_pages_release.py --expected-commit <공식-배포-commit>
```

SSH 검사는 기존 에이전트·known_hosts 검증을 사용하고 `audit_service_release.py`를 기존 서버 venv로 stdin 실행한다. DB 환경 값·비밀번호·토큰·원시 행·UUID·개인 닉네임은 공개 보고서와 Git에 넣지 않는다.

비공개 증거는 Git 제외 `output/deployment-audit-api-20261202.json`, `output/github-deployment-audit.json`, `output/service-release-before.json`, `output/service-release-after.json`, `output/service-release-comparison.json`, `output/deployment-qa-sql-20261202.json`, `output/pages-release-verification.json`, `web/.qa/cloud-backend/1796217560753-62960/report.json`에 보관한다. 모바일은 브라우저 모사이며 실물 휴대폰·Safari·사람의 청취를 새로 확인한 결과는 아니다.

배포 후 보고서만 갱신하는 후속 커밋은 문서 경로만 바꾸므로 웹을 다시 배포하지 않는다. 실제 서비스 commit은 공개 `deployment.json`으로 확인한다.

## 후속 요청: 두 main의 소스 동기화

사용자는 기존 배포 점검 완료본을 공식·튜터링 main에 먼저 정리·반영한 뒤 사용자 식별 개선을 시작하도록 요청했다. 이 시점의 완료본은 `deb38f4`까지이며, 이 문서 정리는 그 기준점을 두 저장소에 동기화하기 위한 기록이다. 튜터링의 Pages/배포 워크플로 비활성 상태와 공식 저장소 전용 배포 조건은 유지한다. 소스 동기화는 튜터링 서비스 배포를 의미하지 않는다.

이후의 사용자 식별 개선은 별도 미커밋 작업으로 진행하고, 결과 검토 전 Commit·Push하지 않는다. 운영 DB·스키마·서비스는 해당 개선의 별도 사전 승인 없이 변경하지 않는다.
