[README.md](https://github.com/user-attachments/files/31054659/README.md)
# 영업 CRM — Apps Script

기획서(내부 영업 CRM 구축 기획서)의 Phase 1 + Phase 2 범위를 구현한 Apps Script Web App입니다.

## 파일 구성

| 파일 | 역할 |
|---|---|
| `Code.gs` | Web App 진입점(doGet/doPost), include, 트리거 설치, Gmail·폼 연동 |
| `Config.gs` | 시트 스키마 · 코드값 · 영업단계 확도 |
| `Utils.gs` | 시트 접근, ID 채번, 공통 CRUD, 검증, 로그인 사용자 |
| `Setup.gs` | 최초 초기화(`initCrm`), 샘플 데이터 |
| `LeadService.gs` | 도입문의 등록·상태·중복확인·고객사 전환 |
| `AccountService.gs` | 고객사·담당자, 집계, 휴면 전환, 통합검색 |
| `OpportunityService.gs` | 영업건, Pipeline, 단계 변경, 실패 처리 |
| `QuoteService.gs` | 견적 계산·저장, 견적서 PDF 생성 |
| `ContractService.gs` | 계약·운영·매출 집계 |
| `ActivityService.gs` | 활동이력, Follow-up, 알림 메일 |
| `DashboardService.gs` | 대시보드 / 전환 분석 |
| `index.html` | 화면 전체 (CSS · 렌더링 · 서버 호출 포함) |

> 기획서 29항은 화면을 페이지별 HTML로 나누도록 되어 있지만, Apps Script는 HTML 파일 간에 스크립트 스코프가
> 이어지지 않아 화면을 `index.html` 한 파일로 합쳤습니다. 페이지별 렌더 함수(`PAGE.dash`, `PAGE.lead` …)로
> 구분되어 있어 나중에 나누기 쉽습니다. 나눌 때는 `Code.gs`의 `include()` 와
> `<?!= include('css'); ?>` 를 쓰면 됩니다.

## 설치 순서

1. Google Sheets 새 문서를 만들고 이름을 `영업 CRM DB` 등으로 지정
2. 확장 프로그램 → Apps Script 열기
3. 위 파일들을 그대로 만들어 붙여넣기 (`.gs`는 스크립트 파일, `.html`은 HTML 파일로 생성)
4. 편집기에서 `initCrm` 함수를 한 번 실행 → 권한 승인 → 시트 10개, 코드값, 상품이 생성됨
5. (선택) `seedSampleData` 실행 → 샘플 데이터로 화면 확인. 운영 전 `clearSampleData`로 삭제
6. 배포 → 새 배포 → 유형: **웹 앱**
   - 실행 계정: **나**
   - 액세스 권한: **Google Workspace 내 사용자**
7. 생성된 URL로 접속

## 선택 설정 (스크립트 속성)

프로젝트 설정 → 스크립트 속성에 등록하면 해당 기능이 켜집니다.

| 키 | 용도 |
|---|---|
| `QUOTE_TEMPLATE_ID` | 견적서 Google Docs 템플릿 ID. 본문에 `{{고객사}}` `{{총액}}` 같은 자리표시자를 넣어둡니다 |
| `CRM_ROOT_FOLDER_ID` | 견적서 PDF를 저장할 Drive 루트 폴더. 고객사명 폴더가 자동 생성됩니다 |
| `LEAD_GMAIL_LABEL` | 대표메일에서 문의를 읽어올 Gmail 라벨 (기본 `CRM/도입문의`) |
| `WEBHOOK_TOKEN` | 랜딩페이지에서 doPost로 문의를 보낼 때 쓰는 토큰 |

## 자동 실행

`installTriggers()` 를 한 번 실행하면 아래가 등록됩니다.

- 매일 08:30 — Follow-up 메일 발송
- 매일 00:10 — 운영 상태 갱신(시작일/종료일 기준으로 운영예정→운영중→운영종료)
- 매월 1일 — 최근 접점 6개월 경과 고객을 휴면으로 전환

Gmail 자동 등록은 `importLeadsFromGmail` 을 별도 트리거(예: 10분마다)로 걸면 됩니다.

## 랜딩페이지 연동

배포 URL로 아래 형태의 JSON을 POST하면 도입문의가 등록됩니다.

```json
{
  "token": "WEBHOOK_TOKEN 값",
  "company": "ABC대학교",
  "accountType": "학교",
  "name": "김서연",
  "phone": "010-1234-5678",
  "email": "seoyeon@abc.ac.kr",
  "product": "구름EDU",
  "message": "2학기 코딩테스트 플랫폼 도입 문의"
}
```

## 데이터 원칙

- 고객사의 누적 계약금액·매출은 시트에 저장하지 않고 계약/매출에서 매번 계산합니다(기획서 22항).
  계약금액을 수정하면 고객사 화면 숫자도 함께 바뀝니다.
- 시트를 직접 고치는 대신 화면에서 수정하는 것을 원칙으로 합니다. ID 컬럼은 절대 바꾸지 않습니다.
- 계약을 등록하면 영업건이 계약완료로 바뀌고, 매출 행이 생성되고, 고객사가 기존고객으로 전환됩니다.

## 아직 안 만든 것 (Phase 3)

- Google Calendar 연동
- 계약서 Drive 자동 연결(현재는 URL 수동 입력)
- Google Chat 알림(현재는 Gmail)
