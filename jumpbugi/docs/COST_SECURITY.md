# PAYG 과금·비용 보호 최종 점검

**2026-12-01 웹 오디오 변경의 비용 검증 경계:** 오디오 후보 `20261201-audio-1`는 Pages의 정적 MP3를 재생하며 새 클라우드 자원이나 외부 오디오 서비스를 추가하지 않았다. Node 106개·브라우저 모사 27묶음 PASS는 정적 후보·모의 API 검사로, 외부 요청·운영 DB 쓰기는 0건이었다. 서버 보호·백업·요청 제한을 바꾸거나 재시험하지 않았으며 실제 청구액도 다시 조회하지 않았다. **기존 기술 PASS 9개와 사용자 콘솔 확인 PASS 2개·소규모 베타 GO를 유지**하되 무료 운영·미래 비용 상한을 새로 보장하지 않는다. 오디오판의 공개 반영·실물 청취 여부는 [BETA_RELEASE](BETA_RELEASE.md)·[WEB_REVIEW](WEB_REVIEW.md)와 구분해 확인한다.

**2026-12-01 보호 유지·장애 복구:** 월초 vnStat의 새 월 행 발행 지연으로 보호 장치가 웹을 차단한 원인을 확인했다. 승인 후 수집기 저장 주기만 5분→1분으로 바꾸고 정상 계측 뒤 명시 복구했다. **경고 5GB·차단 10GB·오류 3회·600초·방화벽·API 제한은 유지**했고 보호 관련 13개 파일 해시도 동일했다. 실제 백업 재실행 후에도 서비스·데이터·계측이 정상이다. [사건 보고서](INCIDENT_2026-12-01_API.md)를 참고하며, 이번에는 실제 청구액·무료 혜택·Budget/Quota를 콘솔에서 새로 확인한 것이 아니다.

**2026-11-29 20:05 운영 보완:** 기존 VM 디스크에 매일 **04:00 KST 자동 압축 백업·7일 관리 보관**을 적용했다. 첫 백업·독립 복원·Linux 정책 17개 검사와 재부팅 복귀를 확인했고 기존 guard·방화벽·앱 설정 해시는 유지됐다. 새 OCI 유료 자원은 만들지 않았다. 다음 정시 실행은 11월 30일 04시 예정이며 운영 상세는 [CLOUD_DEPLOYMENT](CLOUD_DEPLOYMENT.md)를 따른다. 아래 19:46 GO 판정은 유지하며 수동 백업의 한계는 이제 **같은 디스크의 자동 백업·외부 사본 없음**으로 갱신한다.

## 2026-11-29 19:46 남은 검증 완료와 최종 판정

**최종 판정: GO — 소규모 학습용 베타를 시작하기에 적합하다.** 기존 PASS 8개는 수정·재시험하지 않았다. 동시 연결 거부를 직접 확인했고, 콘솔 항목은 사용자의 직접 확인을 근거로 완료했다. 11개 항목의 완료 판정은 **기술 검증 PASS 9개 + 사용자 콘솔 확인 PASS 2개**, 확인된 FAIL은 없다.

사용자는 안내한 비용·무료 적용·Budget·Quota 확인 요청에 **“정상 모두 확인됐음”**이라고 답했다. 이는 **사용자 콘솔 확인 결과**이며 에이전트가 청구 계정에 직접 접속한 결과가 아니다. 구체적인 실제 청구액·forecast 숫자와 비용 데이터 기준 시각은 전달받지 않아 수치 자체는 미기록/미확인으로 남긴다. 청구 0원이나 미래 비용 상한을 확정하지 않는다. 아래 19:23의 비용·정책 미확인 판정은 이 후속 확인 전의 기록이다.

| 남았던 항목 | 최종 판정 | 근거 |
| --- | --- | --- |
| 1. 사양·예상 비용·무료 적용 | **PASS(사용자 콘솔 확인)** | 사양·조건부 공시 계산은 기존 근거를 유지하고, 실제 비용·무료 적용의 정상 여부는 사용자의 직접 콘솔 확인으로 완료했다. 구체적인 금액·기준 시각을 새로 만들어 기록하지 않는다. |
| 2. Budget·Quota 적용 | **PASS(사용자 콘솔 확인)** | 사용자가 아래 범위·경보·저장 정책·사용량을 모두 정상 확인했다고 답했다. 정책 변경·새 자원 생성 시험은 하지 않았다. |
| 8. 요청률·동시 연결·요청 크기 | **PASS** | 기존 요청률·본문 검사에 더해 19:46:23 KST 운영 Nginx 내부 루프백에서 연결 10개 유지 후 11번째 429 및 연결 제한 zone 로그 1건을 확인했다. 요청률 제한 로그는 0건이다. |

### 콘솔에서 확인할 항목과 정상 기준

사용자가 직접 조회할 기준이다. 예산·Quota·자원을 변경하거나 강제 경보/자원 생성 시험을 할 필요는 없다.

| 콘솔 항목 | 정상 판단 기준 |
| --- | --- |
| Cost Analysis / Invoices | 당월 전체 리전·컴파트먼트, 통화·데이터 기준 시각·집계 상태·현재 비용·월말 예상액·청구서 유무를 확인한다. 설명되지 않는 유료 SKU가 없고 실제 금액이 운영자가 허용한 범위여야 한다. 미집계·청구서 없음은 0원 확정 근거가 아니다. |
| 무료 혜택 / 전체 자원 | Home Region과 계정 전체 A1 누적 사용량·boot/block·백업 합계가 실제 구독의 무료 적용 범위와 일치해야 한다. 볼륨 VPU·자동 조정·복제, 다른 리전/서비스에도 의도하지 않은 유료 자원이 없어야 한다. |
| Budgets | 의도한 대상 범위·기간에서 기존 **SG$1·5·10 실제 지출·절대금액 경보**가 활성이고 수신자가 정확해야 한다. 최근 평가 시각도 확인한다. 경보는 지출 강제 차단이 아니다. |
| Quota Policies / Limits, Quotas and Usage | 기존 저장 정책의 A1 **1 OCPU·6GB**, 볼륨 **50GB**, 백업 **5개**와 현재 사용량·대상 범위가 일치해야 한다. CPU·메모리·용량은 AD별, 백업 수는 리전별이므로 전역 합산 상한으로 해석하지 않는다. |

정책의 의미와 범위는 [Budgets](https://docs.oracle.com/en-us/iaas/Content/Billing/Concepts/budgetsoverview.htm), [Compute quotas](https://docs.oracle.com/en-us/iaas/Content/Quotas/Concepts/resourcequotas_topic-Compute_Quotas.htm), [Block quotas](https://docs.oracle.com/en-us/iaas/Content/Quotas/Concepts/resourcequotas_topic-Block_Volume_Quotas.htm)를 따른다.

### 동시 연결 거부의 안전한 실제 검증

[verify_connection_limit.py](../tools/verify_connection_limit.py)를 SSH stdin으로 실행했다. 새 프로그램·서비스를 서버에 설치하지 않았다. 운영 중인 Nginx의 기존 `limit_conn ... 10`, 거부 429, `proxy_request_buffering on`, 본문 대기 10초를 해당 검사의 사전 조건으로 읽었다. 일반 사용자의 공인 IP 및 통상적인 localhost 요청과 분리하기 위해 서버 내부 **127.0.0.2 → 127.0.0.1:443**에서 실행했다.

- HTTP/1.1 헤더를 완성한 요청을 **0.32초 이상 간격**으로 보냈다. `Content-Length: 4` 중 본문은 각각 **1byte**만 전송해 Nginx에서 대기시켰으며, 전체 본문을 API로 보내지 않았다.
- 처음 **10개는 응답 없이 유지**, **11번째는 429**였다. 고유 시험 표식·루프백 IP에 대응하는 새 오류 로그에서 `jumpbugi_connections`의 **연결 제한 1건**, **요청률 제한 0건**을 확인해 요청률 429와 구분했다.
- 총 **11요청**, 동시 연결 최대 **11개**, 전체 **3.3819초**. 전송한 HTTP 응용 데이터 **1,892B**, 읽은 응답 **371B**이며 TLS/SSH 부가 데이터는 이 수치에 포함하지 않는다. 외부 시험 HTTP 요청은 0회다.
- 전체 본문·인증 정보·DB 연결은 0건이며, 본문 버퍼링 때문에 API 미전달로 판단했다. 기존 DB를 다시 조회해 시험한 결과는 아니다. 성공·실패 모두 모든 소켓을 닫고 7초 안전 종료를 두었다. 실제 결과에서도 모든 소켓 종료를 확인했다.
- 설정·서비스·방화벽·한도·데이터는 변경하지 않았다. 동시 연결만 검사했으며 기존 PASS 8개의 검증을 반복하지 않았다.

비밀값·사용자 행·원시 로그 없는 결과는 Git 제외 `output/beta-connection-limit-verification.json`이다. 이 검사는 **운영 Nginx의 연결 제한**을 검증하며 OCI 네트워크 한도나 부하 수용 인원을 검증한 결과는 아니다. 연결의 계수 조건과 본문 버퍼링은 [Nginx limit_conn](https://nginx.org/en/docs/http/ngx_http_limit_conn_module.html), [proxy_request_buffering](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_request_buffering)을 따른다.

### 기존 저장 증거와 운영 범위

PC Chrome·Edge와 모바일 모사의 각각 1건, 실물 모바일의 6건에 대한 점수·저장 생존시간·시각·중복 여부를 [BETA_RELEASE의 저장 검증 상세](BETA_RELEASE.md)에 보완했다. 기존 브라우저/SQL 자료를 재정리했으며 새 플레이·전송·DB 쓰기 검사를 하지 않았다. 19:39의 새 랭킹 UI GET·실물 휴대폰 로딩 확인은 저장 재시험과 구분한다.

GO는 **소규모·입장 시점을 나누는 학습용 베타**에 한한다. 공용 IP의 요청/연결 제한 공유, 계측 지연에 따른 10GB 초과 가능성, 웹 중단 뒤 남는 VM·볼륨·다른 송신 비용, 같은 디스크의 백업과 완전한 점수 위변조 검증 부재는 기존 한계로 유지한다. 백업은 20:03부터 자동화했지만 서버 밖 사본은 아직 없다. 정상 기준을 벗어나는 비용이나 오류가 나타나면 모집을 보류하고 원인을 확인한다. 과금 보호 완화·유료 자원·새 게임 기능을 추가하지 않았다.

## 2026-11-29 19:23 베타 전 최초 판정

**당시 판정: NO-GO — 학생 대상 베타 시작 보류. PASS 8개, FAIL 0개, 미확인 3개였다.** 기존 운영 보호·백업 복원·플레이 저장의 실패는 확인되지 않았지만, 당시에는 필수 비용 확인과 동시 접속 제한의 동작 검증이 남아 있었다. 이후 결과는 위 19:46 최종 판정을 따른다.

이번 직접 조회 시각은 **19:18:07~19:23:47 KST**다. 기존 증거와 현재 읽기 전용 조회를 대조했다. 추가 클라우드 자원 생성, Budget/Quota 변경, 관리자 설정 변경, 서비스 reload/restart·재부팅, 운영 DB 쓰기·삭제, 실제 대량 트래픽은 실행하지 않았다. 기존 실제 차단·재부팅·복원·기기 플레이 시험은 반복하지 않았다. HTTPS 확인은 공개 파일 7개와 health 1개의 GET으로 제한했다.

사용자는 이번에 **현재 집계된 비용이 없고 외부에 공개하지 않았다**고 설명했다. 따라서 실제 청구액·월말 예상액·무료 적용 여부를 새로 확인한 것으로 취급하지 않는다. 한편 이번 직접 GET에서 공식 Pages와 Oracle HTTPS health가 모두 200을 반환했다. 학생에게 주소를 공지했는지와 별개로 현재 인터넷에서 접근할 수 있는 상태다. 이번 점검이 새 공개 배포를 수행한 것은 아니다.

### 필수 11개 항목

`PASS`는 아래에 적은 범위에서 증거가 충분함, `FAIL`은 요구 동작의 실패 확인, `미확인`은 필수 하위 항목의 증거 부족을 뜻한다. 기존 검증은 당일 새 시험으로 표현하지 않는다.

| 번호 | 검증 항목 | 판정 | 근거와 검증 경계 |
| --- | --- | --- | --- |
| 1 | Oracle 서버 사양·예상 월 비용 | **미확인** | 현재 IMDS에서 Osaka, `VM.Standard.A1.Flex`, **1 OCPU·6GB**, OS 디스크 **50GiB** 확인. 기존 콘솔의 선택 볼륨은 50GB 표시다. 무료 미적용·50GB Balanced 가정의 기본 비용은 **US$15.81~16.26/월**이며 실제 청구·계정 예상액·무료 적용은 미확인이다. |
| 2 | 기존 Budget·Quota 유지 | **미확인** | 기존 사용자 콘솔 요약의 Budget 활성·SG$1/5/10 경보와 Quota 4줄은 확인 근거로 유지한다. 이번 직접 콘솔 조회는 없으며 예산 범위·평가 기간·최근 평가, Quota 저장·실효 사용량은 미확인이다. 정책은 변경하지 않았다. |
| 3 | vnStat 정상 수집 | **PASS** | 19:18 조회: vnStat 2.12, `enp0s6`, enabled/active. UTC 11월 TX **120,809,316B(약 120.8MB)**, RX **407,889,493B**, 측정 시차 **187.68초**로 600초 기준 이내다. 감시·차단 timer enabled/active, 최근 실행 exit 0. |
| 4 | 월 5GB 경고·10GB 자동 차단 | **PASS** | 운영 guard SHA256이 현재 검증 소스와 일치하고 5,000,000,000/10,000,000,000B를 유지한다. 경계값 모의 검사와 기존 실제 중단 경로 증거를 사용했다. 실제 10GB를 전송하지 않았다. 경고는 guard 출력·journal 수준이며 별도 이메일/휴대폰 알림 시험을 뜻하지 않는다. |
| 5 | 수집 실패·오래된 데이터 대응 | **PASS** | 기존 없는 인터페이스 시험에서 오류 1→2→3과 실제 웹 차단 확인. 600초 초과 stale·월/형식 오류·카운터 후퇴·손상 상태는 정책 모의 검사 근거다. 현재 설치 소스 해시가 같고 최근 guard 실행도 성공했다. 오류·stale을 사용량 0으로 처리하지 않는다. |
| 6 | 차단 후 SSH·PostgreSQL 유지 | **PASS** | 기존 실제 차단·재부팅 증거에서 SSH·PG active. 이번에도 SSH 접속·PG 읽기 전용 조회 성공, 두 서비스 active 확인. 웹 차단이 SSH/DB를 정지시키는 정책이 아니다. |
| 7 | 재부팅 후 차단·방화벽 유지 | **PASS** | 기존 boot ID 변경·같은 latch·웹 시작 거부 증거를 사용했다. 현재 Nginx/API의 영구 latch 조건과 IPv4/IPv6 live=saved, `netfilter-persistent` 정상 상태를 재확인했다. 이번에는 재부팅하지 않았다. |
| 8 | 요청 횟수·동시 접속·요청 크기 | **미확인** | 요청률·크기는 기존 소량 요청의 **429**, **4,097B→413** 증거가 있다. 현재 IP 5r/s·burst 15, 전체 30r/s·burst 60, IP 연결 제한 10, 본문 4KiB 설정을 재확인했다. **동시 처리 제한 10 초과 시의 거부 동작은 별도 검증 증거가 없다.** 요청률 429를 연결수 시험으로 대체하지 않는다. |
| 9 | HTTPS 인증서 자동 갱신 상태 | **PASS** | 현재 TLS 검증을 생략하지 않은 HTTPS health 200. 갱신 timer enabled/active, 최근 자동 실행 **11/29 16:49:30 KST, exit 0**, 다음 예정 **11/30 04:01 KST**. 기존 dry-run 성공 기록과 차단을 존중하는 hook 해시 일치를 사용한다. 현재 인증서 만료 **12/5 12:34:33 KST**. 실제 새 인증서 자동 발급·교체 성공까지 관측한 것은 아니다. |
| 10 | DB 백업·복구 가능성 | **PASS** | 기존 05:34 별도 임시 DB 복원·행 수 대조·운영 DB 보존 증거가 충분하다. 이번에 해당 설정 22,338B·dump 9,176B의 root 소유·0600·SHA256 일치를 재확인했다. 정기 backup timer는 미설치이며 서버 밖 사본·디스크 전체 소실 복구는 미확인이다. |
| 11 | Pages 모바일·PC 플레이·실제 저장 | **PASS** | 기존 Chrome/Edge의 실제 Oracle 저장·SQL 대조, 사용자 실물 휴대폰 공식 주소 플레이·재접속·모바일 6결과 SQL 증거를 사용한다. 이번 공개 7파일이 당시 검증한 `0eb48b2`와 모두 일치한다. 현재 미배포 UI 수정본의 공개 검증으로 확대하지 않는다. |

### 비용 해석과 남은 위험

월 비용 **US$15.81(30일)/US$16.26(31일)**는 1 OCPU·6GB A1과 50GB Balanced 10 VPU의 **무료 혜택을 적용하지 않은 공시 단가 계산**이다. 세금·환율·송신·클라우드 백업·다른 자원을 제외하며 실제 청구액이나 비용 상한이 아니다. 무료 조건을 모두 충족하면 기본 구성 $0이 가능하지만 계정 전체 SKU·누적 사용량·홈 리전·볼륨 성능의 실제 적용은 콘솔 근거가 필요하다. [Oracle 공식 가격표](https://www.oracle.com/pl/a/ocom/docs/corporate/pricing/oracle-paas-and-iaas-global-price-list.pdf#page=55), [볼륨 성능](https://docs.oracle.com/en-us/iaas/Content/Block/Concepts/blockvolumeperformance.htm)

현재 보호 정책으로 다음 위험까지 막을 수는 없다.

- **Budget은 지출 차단 장치가 아니다.** 공식 평가 주기는 24시간이며 청구 데이터 지연도 있다. SG$1/5/10 경보가 그 금액에서 과금을 멈추게 하지 않는다. [Budgets](https://docs.oracle.com/en-us/iaas/Content/Billing/Concepts/budgetsoverview.htm), [Cost Analysis](https://docs.oracle.com/en-us/iaas/Content/Billing/Concepts/costanalysisoverview.htm)
- **Quota는 계정 전체 금액 상한이 아니다.** 현재 화면의 A1 OCPU/메모리·볼륨 용량은 AD별, 백업 수는 리전별 범위이며 다른 서비스·shape·리전까지 전부 차단했다고 확인하지 않았다. [Compute quotas](https://docs.oracle.com/en-us/iaas/Content/Quotas/Concepts/resourcequotas_topic-Compute_Quotas.htm), [Block quotas](https://docs.oracle.com/en-us/iaas/Content/Quotas/Concepts/resourcequotas_topic-Block_Volume_Quotas.htm)
- **웹 자동 차단 후에도 Compute·볼륨 비용은 남을 수 있다.** Nginx/FastAPI 정지는 OCI 인스턴스 할당·볼륨 보관 중지가 아니다. 다른 자원이 무료 사용량을 소진한 경우도 guard가 통제하지 못한다. [인스턴스 과금](https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/resource-billing-stopped-instances.htm)
- **10GB는 정확한 송신 상한이 아니다.** vnStat 저장 지연·60초 timer·차단 처리 동안 초과 송신이 가능하다. SSH·백업 다운로드·다른 프로세스/NIC/리전의 송신과 이미 발생한 비용은 웹 차단으로 중단·취소되지 않는다.
- **디스크 고갈·데이터 손실은 별도 위험이다.** 이번 여유 공간은 약 **46.56GB**지만 DB/WAL·로그·백업의 절대 증가 한도를 검증한 것은 아니다. 영구 차단 파일을 기록할 수 없는 수준의 고갈은 재부팅 후 차단 보장에도 영향을 준다. 현재 DB는 6사용자·14결과이며 재확인한 05:34 복원 검증 dump의 결과는 6건이다. 이후 결과까지 포함하는 백업·정기 실행·서버 밖 사본은 이번에 확인하지 않았다. 같은 디스크 백업은 그 디스크 소실을 견디지 못한다.

교내 공용 IP에서는 학생들이 IP별 요청률·등록률·동시 처리 제한을 공유하므로 정상 참가자도 429를 받을 수 있다. Nginx 연결 제한은 접속자/학생 수가 아니라 헤더 수신을 마치고 처리 중인 요청을 기준으로 한다. 베타를 시작할 때는 소규모로 입장 시점을 나누며, 이를 이유로 보호 정책을 완화하지 않는다. [Nginx 연결 제한](https://nginx.org/en/docs/http/ngx_http_limit_conn_module.html)

**GO 재판정에 필요한 범위:** 콘솔의 데이터 기준 시각·집계 상태·당월 비용·forecast 표시 여부·청구서 유무와 계정 전체 무료 적용을 확인하고, 기존 Budget의 범위·유효 상태 및 Quota의 저장·실효 상태를 확인한다. 동시 처리 제한은 별도의 격리 모의 검증 또는 DB 쓰기·설정 변경이 없는 소량 검사 증거가 필요하다. 인프라 증설이나 한도 완화는 요구하지 않는다. 현재 미배포 UI까지 출시하려면 그 변경의 배포 검증은 별도다.

### 증거 위치

이번 비밀값 없는 직접 조회는 Git 제외 파일에 보관했다.

- `output/beta-final-cost-audit.json`: 19:18:07 KST, 읽기 전용 사양·vnStat·timer·요청 제한·DB 집계·디스크 상태.
- `output/beta-final-cloud-audit.json`: 19:19:29 KST, 방화벽·인증서·갱신 timer·기존 백업 무결성·설치 소스 해시. `installed_sources`의 `/etc/dev-lab-guard.env` 미존재는 잘못 지정한 후보 경로의 조회이며, 실제 `/etc/jumpbugi/guard.env`의 미존재나 설정 실패를 뜻하지 않는다. 이 필드는 판정 근거에서 제외했다.
- `output/beta-final-public-audit.json`: 19:23:47 KST, HTTPS GET 8회, 공개 7파일의 기존 검증판 일치·health 200. 브라우저·DB 쓰기 없음.
- 기존 실제 차단·재부팅·복구: `output/beta-telemetry-block.json`, `beta-blocked-reboot.json`, `beta-recovery.json`.
- 기존 복원·API·저장: `output/beta-postdeploy-backup.json`, `beta-api-verification.json`, `beta-candidate-sql.json`, `beta-mobile-user-verification.json` 및 [BETA_RELEASE](BETA_RELEASE.md).

병렬 검토의 로컬 정책 검사 재실행은 **14 PASS·2 ERROR**였다. 두 오류는 복구 검사 임시 파일 접근의 Windows 샌드박스 `PermissionError`이며 권한 확대 재실행은 완료하지 않았다. 이번에 16개가 모두 재통과했다고 기록하지 않는다. 3~7번 판정은 기존 16개 PASS 기록·실제 운영 검증·현재 설치 SHA 일치를 근거로 하며 반복 실행을 추가하지 않았다. Certbot dry-run 성공도 기존 문서 기록을 사용했고 원시 dry-run 로그를 이번에 직접 재검증하지 않았다.

아래는 같은 날 앞선 점검과 11월 28일 당시의 기록이다. 당시의 미적용·승인 대기 표현을 현재 운영 상태로 해석하지 않는다.

## 2026-11-29 앞선 재점검과 콘솔 자료

**2026-11-29 재점검:** 5,000,000,000B 경고·10,000,000,000B 차단을 유지하고 계측 실패/stale 안전 대응을 설치했다. 실제 3회 수집 실패 차단·차단 상태 재부팅·정상 확인 후 명시적 복구를 검증했다. 월 TX 60,734,319B·계측 시차 약 38.6초, 디스크 여유 약 46.57GB를 관측했다. 재부팅 후 IPv4/IPv6 규칙의 저장본 일치·timer 활성·공개 API 제한(5r/s·burst 15, 전체 30r/s·연결 10·본문 4KiB)을 재확인했다. 비밀값 없는 증거는 Git 제외 `output/beta-cost-protection.json`과 [BETA_RELEASE](BETA_RELEASE.md)에 둔다. 새 OCI 자원·예산/Quota/IAM 변경은 없다. 사용자 콘솔 스크린샷과 후속 설명으로 아래 설정을 추가 확인했으며, 현재 비용은 아직 집계 전이라는 설명에 따라 실제 청구액·예상액·무료 적용 및 미노출 설정은 **미검증**으로 구분한다.

Budget이 soft limit이며 경보 평가가 24시간 주기라는 [공식 안내](https://docs.oracle.com/en-us/iaas/Content/Billing/Concepts/budgetsoverview.htm), 계정 전체 무료 사용량을 확인해야 하는 [공식 가격표](https://www.oracle.com/cloud/price-list/), [Cost Analysis](https://docs.oracle.com/en-us/iaas/Content/Billing/Concepts/costanalysisoverview.htm)를 다시 확인했다. 이 서버의 낮은 송신량만으로 실제 무료 운영을 확정하지 않는다.

## 2026-11-29 사용자 콘솔 화면으로 추가 확인한 범위

사용자가 제공한 `055820`·`055827`·`055920`·`055928`·`060029`·`060111`·`060217` 시각의 스크린샷을 근거로 한다(파일명 기준 KST). 이미지를 편집하거나 계정 설정을 변경하지 않았다. 원본 이미지는 저장소에 복사하지 않으며 OCID·계정 식별정보·알림 주소는 문서에 전사하지 않는다.

| 확인 대상 | 화면에서 확인한 내용 | 아직 확인하지 못한 내용 |
| --- | --- | --- |
| Budget | 화면의 예산 **활성**, 실제 지출 기준 **SG$1·SG$5·SG$10** 경보 규칙 3개. 사용자가 절대금액 조건·수신자 설정 완료·휴대폰 Gmail 수신 환경을 추가 확인 | 예산 총액·평가 기간·대상 범위, 실제 경보 발송/수신 시험, 마지막 평가·현재/예상 지출 |
| Quota | 루트 컴파트먼트의 Quota 객체와 관리 화면에 표시된 정책 4줄: A1 OCPU 1, 메모리 6, boot/block 저장 50GB, 백업 수 5, 모두 `in tenancy` | 관리 화면 내용의 저장 여부·현재 실효 사용량. 금지된 새 자원 생성으로 강제 차단을 시험하지 않음 |
| 선택한 볼륨 | **50GB**, 성능 기반 자동 조정·분리 볼륨 자동 조정·리전 간 복제 **해제**, 볼륨 그룹 없음 | VPU·무료 적용 표시, 계정 전체 볼륨·백업 합계·다른 리전 자원 |
| 선택한 VM | **VM.Standard.A1.Flex, 1 OCPU·6GB** | 계정 전체 A1 월 누적 사용량·다른 자원의 무료 사용량 |
| Cost Analysis | 표의 **합계 표시 SGD 0.00**. 보이는 UTC 11월 21~28일 행과 서비스 열도 0.00. 사용자는 후속 답변에서 **현재 비용이 아직 계산·집계되지 않았다**고 설명 | 집계 완료 후의 현재 비용·월말 예상액, 잘린 전체 조회 기간·필터·집계 최신 시각, 발행 청구서·실제 납부액 |

화면의 `SGD 0.00`은 해당 조회의 표시 금액이며 **최종 청구 0원·월말 비용 0·계정 전체 무료 운영을 확정한 결과가 아니다**. Budget의 SG$1/5/10은 경보 임계값으로, 각각의 지출 강제 차단 한도가 아니다. [Oracle Budget 안내](https://docs.oracle.com/en-us/iaas/Content/Billing/Concepts/budgetsoverview.htm)

표시된 Quota의 자원 이름·단위는 공식 사양과 대조했다. A1 OCPU/메모리와 `total-storage-gb`는 **가용성 도메인(AD)별**, `backup-count`는 **리전별** 범위다. `in tenancy`만으로 이 4개 값을 모든 리전의 전역 합산 상한이나 다른 모든 유료 서비스의 생성 금지로 해석하지 않는다. [Compute Quotas](https://docs.oracle.com/en-us/iaas/Content/Quotas/Concepts/resourcequotas_topic-Compute_Quotas.htm), [Block Volume Quotas](https://docs.oracle.com/en-us/iaas/Content/Quotas/Concepts/resourcequotas_topic-Block_Volume_Quotas.htm), [Quota 범위](https://docs.oracle.com/en-us/iaas/Content/Quotas/Concepts/quota_policy_syntax.htm)

현재 판정은 **기존 설정·경보 수신자 일부 확인, 비용 필수 항목 전체는 미검증**이다. 수신자 설정·절대금액 조건은 사용자의 명시적 설명으로 확인했고 이메일 발송을 임의로 시험하지 않았다. 비용은 집계 완료 후 다시 조회해야 하며 예산 대상 범위·Quota 저장/실효 상태·계정 전체 무료 사용량처럼 아직 보이지 않은 값은 추정하지 않는다. 기존 설정을 완화하거나 추가 유료 자원을 만들지 않는다.

## 2026-11-28 당시 비용 검토 기록

아래는 당시의 미적용·승인 대기 상태를 포함한 검토 기록이다. 이후 적용 결과는 위 11월 29일 기록을 따른다.

검토일: **2026-11-28 KST**. 대상은 Oracle Osaka의 `dev-lab`과 점프부기 프로젝트다. 이 문서는 [배포·운영 기록](CLOUD_DEPLOYMENT.md)의 비용 검증 부분이다. 공개 배포와 운영 보호 설정 변경은 여전히 승인 대기다.

**현재 실제 청구액·계정 전체 무료 사용량·기존 예산/할당량 정책은 직접 조회하지 못했다. 따라서 무료 운영 및 월 청구 0원을 보장하지 않는다.** 공식 정책 검토, 서버 읽기 전용 확인, 조건부 비용 계산, 콘솔에서 남은 확인을 구분한다. 이번 비용 점검에서 새 클라우드 자원 생성·과금 설정 변경·서비스 중단/재시작·운영 데이터 변경은 하지 않는다.

## 1. 검증 상태와 결론

| 항목 | 상태와 판단 |
| --- | --- |
| Oracle 최신 공개 정책 | 공식 웹 문서, **2026-11-01 USD 가격표**, **2026-11-05 Service Descriptions**를 직접 열어 검토 |
| 현재 실제 청구액 / 이번 달 계정 예상액 | **미확인**. 연결된 Oracle 청구 도구/인증을 찾지 못함. 0으로 대체하지 않음 |
| PAYG 계정 | 사용자 제공 상태. 구독·청구 통화·할인/세금·계약의 실제 계정 적용은 콘솔 확인 필요 |
| 현재 VM 무료 여부 | IMDS에서 A1 Flex·1 OCPU·6GB·Osaka 확인. 무료 적용/남은 사용량은 계정 측 미확인 |
| 50GB boot volume 무료 여부 | 홈 리전·전체 boot/block 사용량·무료 적용 표시·성능 설정을 확인해야 확정 가능 |
| 기존 비용 경보·quota | 이번 작업에서 변경하지 않음. 실제 존재·범위·한도·알림 대상 유지 여부는 계정 접근 없이 검증 불가 |
| 추가 유료 자원 | 이번 에이전트 작업에서 생성하지 않음. 계정의 다른 리전/compartment 전체 자원은 미조회 |
| 정상 운영 예상 | 아래 무료 조건이 모두 확인되면 이 기본 구성은 **US$0/월일 수 있음**. 실제 청구액 확인과 구분 |
| 무료 미적용 기본 구성 예시 | 1 OCPU·6GB A1 + 50GB Balanced의 공시 단가 환산은 **약 US$15.81~16.26/월**, 세금·송신·클라우드 백업·기타 서비스 제외. 비용 상한이 아님 |

운영 서버에서는 기존 SSH 인증만 사용한다. 로컬/서버의 기존 OCI CLI 설정과 연결 도구 존재 여부를 확인했지만 청구 API 인증 연결은 찾지 못했다. 다른 사업자의 결제 도구를 Oracle 청구 조회에 사용하지 않았고, 개인키·암호·DB DSN을 출력하지 않았다. 새 OCI 인증/SDK·유료 관리 서비스를 설치하거나 자원을 만들어 접근을 우회하지 않는다.

## 2. 현재 공식 무료 정책과 유료 단가

### A1 CPU·RAM

[Oracle 가격표](https://www.oracle.com/cloud/price-list/)는 **유료 tenancy의 A1 무료 사용량을 월 3,000 OCPUh·18,000 GBh**로 적고 BM·VM·Container Instances가 공유한다고 명시한다. 반면 현재 [Always Free 안내](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)는 1,500 OCPUh·9,000 GBh와 2 OCPU·12GB를 안내하며 계정 범위의 표현도 다르다. 이 차이를 숨기거나 과거 4 OCPU·24GB를 모든 계정의 보장으로 사용하지 않는다. 실제 PAYG 구독의 A1 SKU 무료 적용은 Billing에서 최종 대조한다.

현재 계획인 1 OCPU·6GB를 30/31일 계속 할당하면 각각 **720/744 OCPUh**, **4,320/4,464 GBh**다. 이 VM 하나의 수량은 두 문서 중 작은 한도에도 들어간다. 하지만 다른 VM·컨테이너·기간 중 삭제한 자원의 누적 소비가 있으면 남은 무료 사용량이 달라진다. CPU 사용률이 낮아도 할당한 CPU·RAM의 실행시간으로 계산하며, 같은 고정 shape의 CPU 부하 증가 자체가 OCPU를 자동 증설하지는 않는다. 계정의 autoscaling 연결 여부는 별도로 확인한다.

A1 일반 단가는 **US$0.01/OCPUh + US$0.0015/GBh**다. [A1 공식 안내](https://www.oracle.com/cloud/compute/arm/), [2026-11-01 가격표 p55](https://www.oracle.com/pl/a/ocom/docs/corporate/pricing/oracle-paas-and-iaas-global-price-list.pdf#page=55)를 근거로 계산한다. ARM64라는 사실만으로 A1 shape나 무료 적용을 판정하지 않는다.

### Boot·Block volume과 백업

공식 Always Free 안내의 무료 볼륨은 **홈 리전의 boot+block 합계 200GB**, 볼륨 백업 **5개**다. PAYG도 해당 무료 자원을 사용할 수 있지만 홈 리전 밖 볼륨은 일반 요금 조건이다. [무료 볼륨 정책](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

최신 계약 문서는 무료 볼륨 백업에 **최대 5개이면서 총 500GB 이하** 조건도 적고 있다. 계정의 자동 백업 정책·복제/리전 간 복사·총량과 실제 SKU 적용을 확인해야 한다. [Service Descriptions p264](https://www.oracle.com/contracts/docs/paas_iaas_universal_credits_3940775.pdf#page=264)

볼륨 일반 단가는 **용량 US$0.0255/GB·월**, **성능 US$0.0017/VPU·GB·월**이다. Balanced는 10 VPU/GB이며 성능 autotuning 등 다른 설정은 요금에 영향을 줄 수 있다. 무료 성능 범위를 숫자만으로 단정하지 않고 실제 볼륨의 무료 표시·VPU·청구 SKU를 확인한다. boot volume에는 Lower Cost 0 VPU를 적용할 수 없으므로 비용 절감을 이유로 임의 전환하지 않는다. [가격표 p73](https://www.oracle.com/pl/a/ocom/docs/corporate/pricing/oracle-paas-and-iaas-global-price-list.pdf#page=73), [볼륨 성능](https://docs.oracle.com/en-us/iaas/Content/Block/Concepts/blockvolumeperformance.htm)

이전 단계에서 만든 `config.tar.gz`와 `pg_dump`는 **기존 VM 디스크의 일반 파일**이다. 새 OCI Boot Volume Backup·Object Storage bucket을 만든 작업과 다르다. OCI 볼륨 백업은 별도의 과금/무료 조건을 가지며 유료 백업 저장은 Object Storage 사용량으로 계산된다. [Block Volumes FAQ](https://www.oracle.com/cloud/storage/block-volumes/faq/)

### 네트워크 송수신

일반 수신은 무료이며 Osaka에서 발생한 송신은 APAC·Japan·South America 권역의 과금 서비스 B93455에 속한다. 해당 서비스의 월 첫 **10TB 무료**, 초과분은 **US$0.025/GB**다. 무료 수량을 이 VM에 따로 주어진 10TB로 해석하면 안 된다. [네트워크 가격표](https://www.oracle.com/cloud/price-list/), [2026-11-01 단가표 p72](https://www.oracle.com/pl/a/ocom/docs/corporate/pricing/oracle-paas-and-iaas-global-price-list.pdf#page=72)

계약은 관련 권역 데이터센터에서 발생한 해당 서비스의 월간 합계를 계량한다. 인터넷 응답·다운로드·리전 간 전송을 포함하며, 동일 리전 내 전송은 무료다. 계정의 다른 자원이 무료 수량을 먼저 소비할 수도 있다. 서버 vnStat의 한 NIC 송신량은 OCI 청구 집계 전체와 같지 않다. guard의 GB는 10진 bytes 기준이고 계약의 저장/전송 metric 단위도 함께 대조해야 한다. [Service Descriptions p16·p250·p258](https://www.oracle.com/contracts/docs/paas_iaas_universal_credits_3940775.pdf#page=250), [VCN 가격 설명](https://www.oracle.com/cloud/networking/virtual-cloud-network/pricing/)

### 예산·quota가 막는 범위

**Budget은 경보를 위한 soft limit**이다. 초과 과금을 자동 차단하지 않으며 경보 평가는 공식 안내상 24시간 주기다. 소액 경보가 있다는 이유만으로 빠른 송신·잘못 생성한 유료 자원의 비용이 즉시 멈추지 않는다. [Budgets](https://docs.oracle.com/en-us/iaas/Content/Billing/Concepts/budgetsoverview.htm)

Compartment quota는 자원 소비/생성을 제한하는 정책이며 서비스 한도와 다르다. 비용 금액 자체의 상한이나 기존 VM의 송신량 한도로 취급하지 않는다. 필요한 모든 서비스·compartment·리전에 정책이 적용되는지 확인해야 한다. 이번 작업에서는 quota·IAM·예산을 수정하지 않았다. [Quota 개요](https://docs.oracle.com/en-us/iaas/Content/Quotas/Concepts/resourcequotas.htm)

## 3. 월 비용 계산 — 실제 청구액 아님

가정: VM.Standard.A1.Flex 1 OCPU·6GB, 50GB Balanced 10 VPU, 한 달 전체 실행/보관. 공식 USD 공시 단가이며 세금·환율·할인·크레딧·클라우드 백업·송신 초과·다른 자원은 제외한다. 볼륨의 실제 무료/VPU 설정은 계정 측 확인이 필요하다.

| 무료 사용량이 소진되거나 적용되지 않는 경우 | 30일 | 31일 |
| --- | ---: | ---: |
| Compute 실행시간 | 720h | 744h |
| CPU: 시간×1×$0.01 | $7.200 | $7.440 |
| RAM: 시간×6×$0.0015 | $6.480 | $6.696 |
| 볼륨 용량: 50×$0.0255/월 | $1.275 | $1.275 |
| Balanced 성능: 50×10×$0.0017/월 | $0.850 | $0.850 |
| 기본 합계 | **$15.805** | **$16.261** |

센트로 반올림하면 약 **$15.81 / $16.26**다. 볼륨은 전체 달 보관의 월 단가를 적용한 예시이며 부분 사용은 안분된다. 위 숫자는 **현재 실제 청구액·최대 비용·가입 계약의 확정 견적이 아니다**. [공시 가격표](https://www.oracle.com/cloud/price-list/)

| 상황 | 예상과 한계 |
| --- | --- |
| 현재 월간 실제 청구/forecast | **미확인**. OCI 계정의 Cost to Date·Forecast·Invoices를 직접 확인해야 함 |
| 정상 소규모 베타, 무료 조건 모두 충족 | 해당 기본 Compute/volume/범위 내 네트워크는 $0 가능. 계정 전체 수량·SKU 적용 확인이 전제 |
| Compute는 무료, 50GB Balanced는 유료 | 볼륨 공시 환산 $2.125/월 + 다른 과금 항목 |
| Compute·볼륨 모두 무료 미적용 | 위 기본 $15.805~16.261 + 송신/백업/기타 서비스 |
| 비정상 접근 | 요청/송신·로그·DB 증가, 가용성 저하. 다른 자원과 합산한 무료 송신 초과분에 $0.025/청구 GB 등이 추가될 수 있으며 상한 미보장 |

호스트 TX가 적다는 사실, 오늘 화면이 0이라는 사실만으로 청구 0을 확정하지 않는다. Cost Analysis에는 최대 48시간 지연이 있을 수 있고 forecast는 과거 사용 추세 추정이다. 신규 프로젝트에서는 예측에 필요한 이력이 부족할 수도 있다. 결제 완료·세금/크레딧 포함 금액은 Invoices/Payment History와 대조한다. [Cost Analysis](https://docs.oracle.com/en-us/iaas/Content/Billing/Concepts/costanalysisoverview.htm), [Invoices](https://docs.oracle.com/en-us/iaas/Content/Billing/Concepts/invoices.htm)

## 4. 서버 자체 비용 보호 재점검

**2026-11-28 22:23 KST**에 서버를 읽기 전용으로 재점검했다. [audit_cost_protection.py](../tools/audit_cost_protection.py)의 결과는 Git 제외 `output/cost-protection-audit.json`에, 후속 Monitor 지표 존재 확인은 `output/cost-monitor-audit.json`에 있다. 실제 서비스 중단·재부팅은 승인 범위에 포함되지 않아 실행하지 않았다.

| 요청한 항목 | 직접 확인한 결과 / 검증 경계 |
| --- | --- |
| 실제 할당 | IMDSv2의 필요한 필드만 읽어 `VM.Standard.A1.Flex`, `ap-osaka-1`, 1 OCPU·6GB 확인. 전체 메타데이터/OCID/user-data를 출력하지 않음 |
| 디스크 크기 | OS의 물리 디스크 `sda` **53,687,091,200 bytes = 50GiB**. OCI의 volume 무료/VPU/autotune 상태는 별개로 미조회 |
| vnStat | 2.12, JSON v2, `enp0s6`, service enabled/active. UTC 2026-11 누적 TX **28,572,778B(약 28.6MB)**, RX **353,498,613B** |
| 계측 시차 | 마지막 전체 재점검에서 약 **185초**. 앞선 관측은 약 40초였다. 60초 timer 실행과 vnStat 저장 데이터의 갱신은 같은 주기가 아님 |
| Monitor·Guard | 두 timer enabled/active, `OnBootSec=30s`, `OnUnitActiveSec=60s`, `AccuracySec=1s`. 최근 실행 모두 Result success·exit 0. oneshot service가 다음 실행 전 inactive/dead인 것은 이 구조에서 정상 |
| Monitor 기록 | systemd 자체 실행 메시지를 제외한 최근 **지표 텍스트 10건**이 journal에 있음. JSON/CSV 파일이라고 기록하지 않음. 22:23 후속 확인에서도 지표 메시지 존재 확인 |
| 5GB 경고 / 10GB 차단 | **운영 원본 소스의** `5,000,000,000 / 10,000,000,000 bytes` 유지. 모의 5GB에서 WARNING, 모의 10GB에서 latch 생성→`systemctl stop nginx jumpbugi` 순서 확인 |
| 실제 서비스 중단 | **미실행**. 위 검사는 원본 guard를 가짜 subprocess·Path로 실행한 7개 시나리오이며 live stop 명령 0회. 실제 중단 성공/복구 검증과 구분 |
| 재부팅 뒤 차단 | `/var/lib/dev-lab-guard`는 root 0700, ext4 루트 디스크에 있음. Nginx·FastAPI에 동일한 `ConditionPathExists=!…/blocked` 존재, 현재 latch 없음. **실제 차단 상태의 재부팅 시험은 미실행** |
| SSH·PostgreSQL 유지 | 현재 두 서비스 active, SSH socket enabled/active, 운영 DB는 read-only 연결로 **사용자 2명·결과 3건** 확인. 모의 중단 대상에 SSH·PG 없음. 실제 차단 이후 생존은 미시험 |
| 수집 실패 | 현행 소스에 예외 처리·업데이트 시각·JSON 버전 검사 없음. 모의 vnStat 실패/현재 월 누락은 예외만 내고 stop/latch 없음. 1시간 오래된 측정도 NORMAL. **보완 필요** |
| 요청 제한 | 현재 Nginx 설정 유효, IP당 **5r/s·burst 15**, IP당 동시 처리 연결 **20**, 본문 **64KiB**. 공개 health에서 TLS 검증 유지한 소량 GET 24개: **200 17개 / 429 7개** 확인 |
| 동시 접속·분산 부하 | 연결 20 제한은 **설정만 확인**. 실제 장시간 연결/분산 IP/DDoS 시험은 미실행. 요청 제한을 bytes/sec나 계정 비용 상한으로 취급하지 않음 |
| 디스크 여유·inode | root 총 **50,884,108,288B**, 사용 약 **4.28GB(8.4%)**, 여유 **46,589,980,672B(약 46.59GB)**. inode 여유 **6,238,308 / 6,422,528** |
| DB·WAL | 앱 DB **7,937,047B(약 7.94MB)**, 클러스터 디렉터리 약 65.1MB, WAL 파일 디렉터리 약 33.6MB. 앱 역할의 WAL 관리 뷰 권한은 추가하지 않고 root 파일 크기로 확인 |
| 로그·백업 | Nginx 로그 약 9.1KB, PG 로그 약 3.9KB, journal 사용량 약 32MiB. 이전 승인된 로컬 백업 디렉터리 약 24.5KB. 현재 `players/runs` 외 공개 후보 테이블은 운영에 없음 |
| 디스크 고갈 보호 | Nginx daily·14개·압축, PostgreSQL 로그 weekly·10개·압축 확인. 크기 기준 조기 회전·별도 디스크 임계 경보·DB/백업 저장 한도는 이번에 완료로 확인하지 않음 |

요청 제한 증거는 `output/cost-rate-limit.json`이다. 이 소량 요청 검사는 DB 저장·게임 플레이·서비스 중단을 하지 않았으며 실제 파일 전송 스트레스 테스트와 다르다. 정상 health·제한 응답의 네트워크와 일반 서버 로그는 통상적인 읽기 요청의 부수 효과다.

현재 journal에 별도로 지정한 `SystemMaxUse`·`MaxRetentionSec` 등의 값은 확인되지 않았다. 이는 journal이 무제한이라는 판정이 아니며 systemd 기본 정책과 디스크 여유를 함께 검토해야 한다. [journal 보관 설정](https://www.freedesktop.org/software/systemd/man/latest/journald.conf.html) PostgreSQL의 `logging_collector=off`이므로 `log_rotation_age/size` 값만으로 내장 로그 회전이 작동한다고 판단하지 않는다. 현재 외부 logrotate 규칙과 구분한다. `max_wal_size=1024MB`도 checkpoint 기준의 설정이지 전체 DB·WAL 공간의 절대 상한으로 간주하지 않는다. [PostgreSQL 16 WAL 설정](https://www.postgresql.org/docs/16/runtime-config-wal.html)

이번 관측은 공간의 한 시점 크기다. 월간 증가율·가득 차는 날짜를 산출할 표본이 없으므로 이를 추정하지 않았다. 백업 전 1GB 여유 확인만으로 큰 dump·임시 복구 DB·WAL에 필요한 모든 공간을 예약했다고 볼 수 없다. 기존 결과를 임의 삭제하는 대신 승인된 보관 정책과 외부 사본을 정해야 한다.

재점검 명령은 소스를 SSH stdin으로 전달하며 서버에 감사 도구를 설치하지 않는다.

```powershell
Get-Content -Raw tools/audit_cost_protection.py | & "$env:WINDIR\System32\OpenSSH\ssh.exe" `
  -o BatchMode=yes -o StrictHostKeyChecking=yes ubuntu@140.83.82.104 `
  'sudo -n /home/ubuntu/projects/jumpbugi/jumpbugi/.venv/bin/python -B -'
```

### 기존 안전장치로 줄일 수 있는 위험

- Nginx 경로·본문·IP별 요청/동시 접속 제한은 불필요한 API 처리와 응답량을 줄인다. 현재 운영은 health만 공개하며 새 공개 API 제한 후보는 아직 미적용이다.
- 월 5GB 경고·10GB 차단과 영구 차단 파일은 웹 서비스 송신을 줄이고 systemd를 통한 재시작을 제한한다. quota/예산은 다른 계층에서 신규 자원 실수를 줄이거나 과금 이상을 알린다.
- loopback DB/API, SSH 공개키, 기존 방화벽은 무단 접근 위험을 줄인다. 이번 비용 점검을 이유로 방화벽이나 Oracle 전용 규칙을 변경하지 않는다.

### 기존 안전장치가 막지 못하는 과금·장애

1. **프로세스 중단은 VM 중지가 아니다.** Nginx/FastAPI가 꺼져도 Compute 할당과 volume 보관 조건은 유지된다. OCI Console/API의 instance STOP과 `systemctl stop`, OS shutdown을 혼동하지 않는다. Standard shape의 OCI STOP과 달리 OS 종료만으로 과금이 중지되지 않는다고 공식 문서는 안내한다. 이번 작업은 인스턴스나 서비스를 중지하지 않았다. [중지된 인스턴스 과금](https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/resource-billing-stopped-instances.htm)
2. **10GB는 정확한 hard cap이 아니다.** timer 간격, vnStat 저장/계측 지연, 서비스 중단 시간 사이에 송신이 더 발생한다. 측정 누락·카운터 초기화·다른 NIC/리전 자원·월 집계 경계 차이도 고려한다.
3. **SSH·PostgreSQL·인스턴스는 보존된다.** SSH 파일 전송·운영자 백업 다운로드·다른 프로세스/침해된 프로세스의 송신은 웹 중단 뒤에도 가능하다. 로컬 guard가 계정 전체 네트워크·자원 비용을 제한하지 않는다.
4. **현재 guard의 계측 오류 대응은 불충분하다.** 개선 후보 코드·정책 검사가 있다는 사실을 운영 적용으로 간주하지 않는다. 실제 단절/재부팅 검사는 별도 승인 후 해야 한다.
5. **디스크 증가는 자동 비용 차단 대상이 아니다.** 로그·CSV·원본 결과·인덱스·WAL·백업은 50GB를 고갈시킬 수 있다. 고정 볼륨에서 파일이 커지는 것 자체와 볼륨 증설 비용은 다르지만, 공간 부족은 DB 장애·백업 실패·차단 파일 쓰기 실패로 이어질 수 있다. 자동 성능/크기/복제 설정은 콘솔 확인이 필요하다.
6. **새 서비스·다른 계정 자원·이미 발생한 비용**은 웹 guard로 취소할 수 없다. 예산 지연, quota 미지원 범위·잘못된 scope, IAM 권한 확대·자격 증명 유출도 별도 문제다.

## 5. 사용자가 콘솔에서 직접 확인할 항목

아래는 모두 **미확인 체크**다. 계정 비밀·카드/개인정보·API 키·연결 문자열을 보고서나 Git에 넣지 않는다. 금액·통화·수량·조회 시각·판정만 요약한다.

1. **Tenancy Details / Manage Regions**: home region이 Osaka인지, 현재 구독이 PAYG인지 확인한다. 다른 리전도 선택해 자원을 확인하거나 Tenancy Explorer의 교차 리전 목록을 본다. [리전 보기](https://docs.oracle.com/en-us/iaas/Content/GSG/Concepts/working-with-regions.htm), [자원 찾기](https://docs.oracle.com/en-us/iaas/Content/GSG/Concepts/finding-resources.htm)
2. **Billing & Cost Management → Cost Analysis**: UTC 기준 `2026-11-01`부터 현재까지, tenancy 전체/모든 compartment·리전으로 조회한다. Service+SKU로 묶어 Cost to Date·통화·forecast·마지막 데이터 시각을 기록하고, project만 필터한 값과 전체를 구분한다. A1 OCPU/Memory·Block Storage/Performance·backup·Zone2 egress·다른 서비스의 실제 비용을 확인한다.
3. **Billing → Invoices / Payment History**: 발행 금액·납부액·세금·크레딧·미납을 확인한다. Invoice가 없다는 것과 당월 발생 비용이 없다는 것은 다르다. [Payment History](https://docs.oracle.com/en-us/iaas/Content/Billing/Concepts/paymenthistory.htm)
4. **Compute → Instances**: shape·OCPU·RAM·라이선스·autoscaling 관련 설정과 다른 A1 자원까지 월간 누적 사용량을 확인한다. 삭제한 자원의 이미 사용한 시간도 고려한다.
5. **Storage → Boot Volumes / Block Volumes**: home region의 할당 용량 합계, 사용 중/분리된 볼륨, 무료 표시, 성능 VPU·autotune·복제와 실제 청구 SKU를 확인한다. `df` 여유 공간만으로 유료/무료를 판정하지 않는다.
6. **Boot/Block Volume Backups·Backup Policies·Object Storage**: 기존 백업 수·합계 저장량·보존 정책·리전 간 복사·bucket/요청 비용을 확인한다. 이번 로컬 dump 파일과 OCI snapshot을 구분한다.
7. **Budgets**: 기존 예산의 유효 상태·금액·통화·root/하위 compartment 범위·actual/forecast 조건·알림 수신자·마지막 평가/발송 결과를 확인한다. 경보가 지출을 강제 중단한다고 표시하지 않는다.
8. **Limits, Quotas and Usage / Quota Policies**: 기존 정책 본문·scope·적용 서비스·OCPU/RAM/볼륨 수량·사용량을 확인한다. 큰 service limit만 있는 상태를 작은 quota로 오해하지 않는다. 변경 전후 증거가 없으므로 현재 유지 여부는 직접 확인해 기록한다.
9. **전체 자원 및 Audit**: 이 프로젝트 이외 instance·volume·backup·bucket·LB·관리형 서비스·로그 수집의 유료 SKU가 없는지 확인한다. 이번 에이전트의 생성 작업이 없었다는 사실이 tenancy 전체에 유료 자원이 없다는 증거는 아니다.

기록 양식:

```text
콘솔 확인 시각(KST) / 데이터 기준 시각(UTC):
구독 종류 / home region:
Cost to Date(통화 포함) / 월말 forecast / 미표시 사유:
최근 발행 청구액 / 세금·크레딧·납부 상태:
A1 누적 OCPUh·GBh / 무료 적용 확인:
boot+block 총 할당GB / VPU·autotune / 무료 적용:
OCI 백업 개수·합계GB / 자동 정책·리전 복사:
권역별 월간 egress / 유료 SKU:
Budget 범위·조건·알림 정상 여부:
Quota 정책·scope·실제 사용량:
다른 리전/compartment 유료 자원:
확인하지 못한 항목:
```

## 6. 개선 우선순위 — 변경 미승인·미적용

| 우선순위 | 권장 작업 | 승인·검증 경계 |
| --- | --- | --- |
| 공개 전 | guard의 조회 오류·stale·카운터 후퇴·차단 파일 쓰기 실패 대응 보완 | 기존 5GB/10GB와 SSH/DB 생존 유지. 소스·모의 검사 후 별도 승인된 실제 차단/재시작/재부팅 확인 |
| 공개 전 | 계정 청구·무료 적용·현재 Budget/Quota를 콘솔에서 확인 | 조회만 수행. 예산·quota·IAM 수정은 정확한 변경안으로 사전 승인 |
| 공개 전 | 준비한 API 제한과 소유권 검사, Nginx 경로 제한의 실제 적용 확인 | 현재 후보를 이미 운영 중인 것으로 표시하지 않음. 앞선 배포 승인 별도 |
| 운영 전 | 디스크 여유·inode 경보, monitor CSV·Nginx·journal 보관량, DB/WAL·백업 공간 정책 | 로그 정리/행 삭제·한도 변경·새 수집 서비스는 승인 없이 실행하지 않음 |
| 운영 전 | 정기 dump·독립 복구와 운영자 PC의 비공개 외부 사본 | 기존 무료/로컬 도구 우선. OCI 유료 백업/스토리지 추가 금지, 데이터 삭제 금지 |
| 운영 중 | 매일 Cost Analysis 지연을 고려한 비용·사용량 대조, 인증서·timer·guard 결과 확인 | 0 표시만으로 검사 종료하지 않음. 가격/무료 정책 변경 시 이 문서 갱신 |

전체 배포/백업 증거는 [CLOUD_DEPLOYMENT](CLOUD_DEPLOYMENT.md), 실제 완료 이력은 [CHANGELOG](CHANGELOG.md), 남은 작업은 [TODO](TODO.md), 기술 역할과 실습은 [ARCHITECTURE](ARCHITECTURE.md)·[LEARNING_ROADMAP](LEARNING_ROADMAP.md)을 따른다. 서버/계정 설정 변경 뒤에는 이 검증을 다시 수행한다.
