/**
 * Config.gs
 * 시트 스키마 · 코드값 · 공통 설정
 * 기획서 26~28항 (Sheets DB 구조 / 컬럼 / ID 설계)
 */

const CFG = {
  APP_NAME: '영업 CRM',
  // 비워두면 이 스크립트가 바인딩된 스프레드시트를 사용한다.
  // 독립 스크립트로 쓸 경우 스프레드시트 ID를 넣는다.
  SPREADSHEET_ID: '',
  VAT_RATE: 0.1,
  TZ: 'Asia/Seoul'
};

/** 시트별 스키마. cols의 첫 항목이 PK. */
const SCHEMA = {
  USERS: {
    prefix: 'USR',
    cols: ['userId','email','name','role','active','createdAt','updatedAt']
  },
  ACCOUNTS: {
    prefix: 'ACC',
    cols: ['accountId','accountName','accountType','businessNumber','phone','website','address',
           'customerStatus','ownerId','firstInquiryDate','lastContactDate','createdAt','updatedAt']
  },
  CONTACTS: {
    prefix: 'CON',
    cols: ['contactId','accountId','name','department','position','phone','email','isPrimary','createdAt','updatedAt']
  },
  LEADS: {
    prefix: 'LEAD',
    cols: ['leadId','inquiryDate','source','product','accountName','accountType','contactName','phone','email',
           'inquiryContent','ownerId','status','lostReason','accountId','opportunityId','createdAt','updatedAt']
  },
  OPPORTUNITIES: {
    prefix: 'OPP',
    cols: ['opportunityId','accountId','contactId','leadId','name','product','stage','ownerId',
           'expectedAmount','finalAmount','expectedCloseDate','closeDate','startDate','endDate',
           'result','lostReason','memo','createdAt','updatedAt']
  },
  QUOTES: {
    prefix: 'QUO',
    cols: ['quoteId','opportunityId','quoteDate','quoteNumber','product','option','quantity','unitPrice',
           'discountRate','supplyAmount','vat','totalAmount','status','driveUrl','note','createdAt','updatedAt']
  },
  CONTRACTS: {
    prefix: 'CTR',
    cols: ['contractId','opportunityId','contractNumber','contractDate','contractAmount','vat','totalAmount',
           'startDate','endDate','status','operationStatus','operationManager','userCount','service',
           'driveUrl','note','createdAt','updatedAt']
  },
  SALES: {
    prefix: 'SAL',
    cols: ['salesId','contractId','accountId','salesDate','amount','note','createdAt','updatedAt']
  },
  ACTIVITIES: {
    prefix: 'ACT',
    cols: ['activityId','accountId','contactId','opportunityId','leadId','activityDate','activityType',
           'result','content','nextActionDate','ownerId','createdAt','updatedAt']
  },
  PRODUCTS: {
    prefix: 'PRD',
    cols: ['productId','productName','option','unitPrice','active','createdAt','updatedAt']
  },
  CODE_MASTER: {
    prefix: 'COD',
    cols: ['codeId','codeGroup','code','codeName','sortOrder','active','createdAt','updatedAt']
  }
};

/** 기획서 6.1 / 9 / 11 / 15 / 16 / 19 / 23 의 코드값 */
const CODES = {
  SOURCE:          ['대표메일','랜딩페이지','기타'],
  ACCOUNT_TYPE:    ['기업','학교','기관','기타'],
  CUSTOMER_STATUS: ['잠재','기존','휴면'],
  LEAD_STATUS:     ['신규','초기연락','상담','소개/옵션안내','견적','계약협의','계약완료','실패'],
  OPP_STAGE:       ['신규문의','초기연락','상담','소개/옵션안내','견적','계약협의','계약완료','운영','종료'],
  LOST_REASON:     ['가격','경쟁사 선정','일정 불일치','내부 사정','사업 취소','연락 두절','기타'],
  QUOTE_STATUS:    ['작성','전달','수정','최종'],
  CONTRACT_STATUS: ['계약완료','해지','갱신'],
  OPERATION_STATUS:['운영예정','운영중','운영종료'],
  ACTIVITY_TYPE:   ['전화','이메일','미팅','문자/메신저','기타'],
  ACTIVITY_RESULT: ['연결','부재','상담','회신대기','기타'],
  ROLE:            ['영업','관리자']
};

/** 영업단계별 확도(%) — 예상매출 가중 계산용 */
const STAGE_PROB = {
  '신규문의':10,'초기연락':15,'상담':20,'소개/옵션안내':35,
  '견적':50,'계약협의':80,'계약완료':100,'운영':100,'종료':100
};

/** 계약완료로 간주하는 단계 */
const WON_STAGES = ['계약완료','운영','종료'];
