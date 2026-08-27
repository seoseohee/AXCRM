/**
 * Config.gs
 * 시트 스키마 · 코드값 · 공통 설정
 */

const CFG = {
  APP_NAME: '영업 CRM',

  // 비워두면 이 스크립트가 바인딩된 CRM 스프레드시트를 사용한다.
  SPREADSHEET_ID: '',

  VAT_RATE: 0.1,
  TZ: 'Asia/Seoul',

  // 테스트 시 현재 CRM DB의 INBOUND_RAW 사용.
  // 실제 회사 원본 시트가 별도 Spreadsheet이면
  // Script Properties의 INBOUND_SPREADSHEET_ID / INBOUND_SHEET_NAME을 사용한다.
  INBOUND_SHEET_NAME: 'INBOUND_RAW'
};


/* ============================================================
 * CRM DB SCHEMA
 * ============================================================ */

const SCHEMA = {

  USERS: {
    prefix: 'USR',
    cols: [
      'userId',
      'email',
      'name',
      'role',
      'active',
      'createdAt',
      'updatedAt'
    ]
  },


  ACCOUNTS: {
    prefix: 'ACC',
    cols: [
      'accountId',
      'accountName',
      'accountType',
      'businessNumber',
      'phone',
      'website',
      'address',
      'customerStatus',
      'ownerId',
      'firstInquiryDate',
      'lastContactDate',
      'createdAt',
      'updatedAt'
    ]
  },


  CONTACTS: {
    prefix: 'CON',
    cols: [
      'contactId',
      'accountId',
      'name',
      'department',
      'position',
      'phone',
      'email',
      'isPrimary',
      'createdAt',
      'updatedAt'
    ]
  },


  /**
   * 기존 17개 필드는 그대로 유지.
   * 그 뒤에 회사 공식 인입 데이터용 9개 필드 추가.
   */
  LEADS: {
    prefix: 'LEAD',
    cols: [
      'leadId',
      'inquiryDate',
      'source',
      'product',
      'accountName',
      'accountType',
      'contactName',
      'phone',
      'email',
      'inquiryContent',
      'ownerId',
      'status',
      'lostReason',
      'accountId',
      'opportunityId',
      'createdAt',
      'updatedAt',

      // 신규 필드
      'projectType',
      'inquiryType',
      'purpose',
      'requestedUseDate',
      'expectedUserCount',
      'requestedOption',
      'referenceNote',
      'slackUrl',
      'notionUrl'
    ]
  },


  OPPORTUNITIES: {
    prefix: 'OPP',
    cols: [
      'opportunityId',
      'accountId',
      'contactId',
      'leadId',
      'name',
      'product',
      'stage',
      'ownerId',
      'expectedAmount',
      'finalAmount',
      'expectedCloseDate',
      'closeDate',
      'startDate',
      'endDate',
      'result',
      'lostReason',
      'memo',
      'createdAt',
      'updatedAt'
    ]
  },


  QUOTES: {
    prefix: 'QUO',
    cols: [
      'quoteId',
      'opportunityId',
      'quoteDate',
      'quoteNumber',
      'product',
      'option',
      'quantity',
      'unitPrice',
      'discountRate',
      'supplyAmount',
      'vat',
      'totalAmount',
      'status',
      'driveUrl',
      'note',
      'createdAt',
      'updatedAt'
    ]
  },


  CONTRACTS: {
    prefix: 'CTR',
    cols: [
      'contractId',
      'opportunityId',
      'contractNumber',
      'contractDate',
      'contractAmount',
      'vat',
      'totalAmount',
      'startDate',
      'endDate',
      'status',
      'operationStatus',
      'operationManager',
      'userCount',
      'service',
      'driveUrl',
      'note',
      'createdAt',
      'updatedAt'
    ]
  },


  SALES: {
    prefix: 'SAL',
    cols: [
      'salesId',
      'contractId',
      'accountId',
      'salesDate',
      'amount',
      'note',
      'createdAt',
      'updatedAt'
    ]
  },


  ACTIVITIES: {
    prefix: 'ACT',
    cols: [
      'activityId',
      'accountId',
      'contactId',
      'opportunityId',
      'leadId',
      'activityDate',
      'activityType',
      'result',
      'content',
      'nextActionDate',
      'ownerId',
      'createdAt',
      'updatedAt'
    ]
  },


  TASKS: {
    prefix: 'TSK',
    cols: [
      'taskId',
      'accountId',
      'contactId',
      'opportunityId',
      'leadId',
      'title',
      'taskType',
      'dueDate',
      'ownerId',
      'status',
      'completedAt',
      'note',
      'createdAt',
      'updatedAt'
    ]
  },


  PRODUCTS: {
    prefix: 'PRD',
    cols: [
      'productId',
      'productName',
      'option',
      'unitPrice',
      'active',
      'createdAt',
      'updatedAt'
    ]
  },


  CODE_MASTER: {
    prefix: 'COD',
    cols: [
      'codeId',
      'codeGroup',
      'code',
      'codeName',
      'sortOrder',
      'active',
      'createdAt',
      'updatedAt'
    ]
  }

};


/* ============================================================
 * 회사 공식 도입문의 원본 시트
 * 이 구조는 CRM이 임의로 변경하지 않는다.
 * ============================================================ */

const INBOUND_HEADERS = [
  '신청시간',
  '서비스 유형',
  '도입 채널',
  '프로젝트 유형',
  '문의 유형',
  '기업/공공/학교명',
  '문의자 정보',
  '도입 목적',
  '사용 일자',
  '사용 인원',
  '옵션',
  '참고사항',
  '슬랙',
  '클릭업',
  '노션'
];


/* ============================================================
 * 코드값
 * ============================================================ */

const CODES = {

  SOURCE: [
    '대표메일',
    '랜딩페이지',
    '기타'
  ],

  ACCOUNT_TYPE: [
    '기업',
    '학교',
    '기관',
    '기타'
  ],

  CUSTOMER_STATUS: [
    '잠재',
    '기존',
    '휴면'
  ],

  LEAD_STATUS: [
    '신규',
    '초기연락',
    '상담',
    '소개/옵션안내',
    '견적',
    '계약협의',
    '계약완료',
    '실패'
  ],

  OPP_STAGE: [
    '신규문의',
    '초기연락',
    '상담',
    '소개/옵션안내',
    '견적',
    '계약협의',
    '계약완료',
    '운영',
    '종료'
  ],

  LOST_REASON: [
    '가격',
    '경쟁사 선정',
    '일정 불일치',
    '내부 사정',
    '사업 취소',
    '연락 두절',
    '기타'
  ],

  QUOTE_STATUS: [
    '작성',
    '전달',
    '수정',
    '최종'
  ],

  CONTRACT_STATUS: [
    '계약완료',
    '해지',
    '갱신'
  ],

  OPERATION_STATUS: [
    '운영예정',
    '운영중',
    '운영종료'
  ],

  ACTIVITY_TYPE: [
    '전화',
    '이메일',
    '미팅',
    '문자/메신저',
    '기타'
  ],

  ACTIVITY_RESULT: [
    '연결',
    '부재',
    '상담',
    '회신대기',
    '기타'
  ],


  TASK_TYPE: [
    '전화',
    '이메일',
    '미팅',
    '상담',
    '제안/옵션',
    '견적',
    '계약협의',
    '기타'
  ],

  TASK_STATUS: [
    '대기',
    '완료'
  ],

  ROLE: [
    '영업',
    '관리자'
  ]

};


/* ============================================================
 * 영업 단계별 확도
 * ============================================================ */

const STAGE_PROB = {
  '신규문의': 10,
  '초기연락': 15,
  '상담': 20,
  '소개/옵션안내': 35,
  '견적': 50,
  '계약협의': 80,
  '계약완료': 100,
  '운영': 100,
  '종료': 100
};


/** 계약 성공으로 간주 */
const WON_STAGES = [
  '계약완료',
  '운영',
  '종료'
];