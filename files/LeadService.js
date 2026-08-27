/**
 * LeadService.gs
 * 도입문의(Lead)
 *
 * - 기존 CRM 도입문의 관리
 * - 신규 LEADS 필드 관리
 * - 회사 공식 고객관리 시트 → LEADS 자동 동기화
 */


/* ============================================================
 * 목록
 * ============================================================ */

/**
 * filter:
 * {
 *   status,
 *   statusGroup,
 *   source,
 *   accountType,
 *   ownerId,
 *   q
 * }
 */
function listLeads(filter) {

  filter = filter || {};

  const users = readAll_('USERS');

  const nameOf = id =>
    (users.filter(u => u.userId === id)[0] || {}).name || '';


  let rows = readAll_('LEADS')
    .sort(
      (a, b) =>
        new Date(b.inquiryDate) -
        new Date(a.inquiryDate)
    );


  if (filter.status) {
    rows = rows.filter(r => r.status === filter.status);
  }

  if (filter.statusGroup) {

  rows = rows.filter(
    r =>
      leadGroup_(
        r.status,
        r.opportunityId
      ) ===
      filter.statusGroup
  );

}

  if (filter.source) {
    rows = rows.filter(
      r => r.source === filter.source
    );
  }

  if (filter.accountType) {
    rows = rows.filter(
      r => r.accountType === filter.accountType
    );
  }

  if (filter.ownerId) {
    rows = rows.filter(
      r => r.ownerId === filter.ownerId
    );
  }


  if (filter.q) {

    const q = String(filter.q).toLowerCase();

    rows = rows.filter(r => [

      r.accountName,
      r.contactName,
      r.email,
      r.phone,
      r.inquiryContent,

      r.projectType,
      r.inquiryType,
      r.purpose,
      r.requestedOption,
      r.referenceNote

    ]
      .join(' ')
      .toLowerCase()
      .indexOf(q) >= 0
    );
  }


  return rows.map(row => {

    const r =
      plain_(row);


    r.ownerName =
      nameOf(
        row.ownerId
      );


    r.inquiryDate =
      ymdhm_(
        row.inquiryDate
      );


    r.uiGroup =
      leadGroup_(
        row.status,
        row.opportunityId
      );


    r.uiStatus =
      row.status === '실패'
        ? '실패'
        : row.opportunityId
          ? '영업전환'
          : row.status === '신규'
            ? '신규'
            : '진행';


    return r;

  });
}



/* ============================================================
 * 도입문의 UI 상태 그룹
 *
 * DB의 기존 LEAD_STATUS는 유지.
 * 화면에서는 신규 → 진행 → 전환 → 실패로 단순화한다.
 * ============================================================ */

function leadGroup_(
  status,
  opportunityId
) {

  if (
    status === '실패'
  ) {
    return '실패';
  }


  if (
    opportunityId
  ) {
    return '전환';
  }


  if (
    status === '신규'
  ) {
    return '신규';
  }


  return '진행';
}


function leadCounts() {

  const rows =
    readAll_(
      'LEADS'
    );


  const c = {
    전체: rows.length,
    신규: 0,
    진행: 0,
    전환: 0,
    실패: 0
  };


  rows.forEach(r => {

    const g =
      leadGroup_(
        r.status,
        r.opportunityId
      );


    if (
      c[g] !== undefined
    ) {
      c[g]++;
    }

  });


  return c;
}



/* ============================================================
 * 상세
 * ============================================================ */

function isSystemLeadActivity_(
  activity
) {

  const content =
    String(
      (activity || {}).content || ''
    );


  return (
    content.indexOf('영업단계 변경:') === 0 ||
    content.indexOf('영업 전환 완료') === 0
  );
}


function leadLifecycleMeta_(
  lead,
  activities
) {

  const humanActs =
    (activities || [])
      .filter(
        a =>
          !isSystemLeadActivity_(a)
      )
      .sort(
        (a, b) =>
          new Date(b.activityDate) -
          new Date(a.activityDate)
      );


  const latest =
    humanActs[0] ||
    null;


  const first =
    humanActs.length
      ? humanActs[
          humanActs.length - 1
        ]
      : null;


  let nextActionDate = '';
  let nextActionState = 'none';
  let nextActionLabel = '다음 액션 없음';


  if (
    latest &&
    latest.nextActionDate
  ) {

    const due =
      new Date(
        latest.nextActionDate
      );


    const delta =
      daysBetween_(
        today_(),
        due
      );


    nextActionDate =
      ymd_(due);


    if (
      delta < 0
    ) {

      nextActionState =
        'overdue';

      nextActionLabel =
        Math.abs(delta) +
        '일 지연';

    } else if (
      delta === 0
    ) {

      nextActionState =
        'today';

      nextActionLabel =
        '오늘 액션';

    } else {

      nextActionState =
        'scheduled';

      nextActionLabel =
        delta === 1
          ? '내일'
          : 'D-' + delta;

    }

  }


  return {

    assigned:
      !!lead.ownerId,

    contacted:
      humanActs.length > 0,

    converted:
      !!lead.opportunityId,

    firstContactDate:
      first &&
      first.activityDate
        ? ymd_(first.activityDate)
        : '',

    latestActivityDate:
      latest &&
      latest.activityDate
        ? ymd_(latest.activityDate)
        : '',

    latestActivityType:
      latest
        ? latest.activityType || ''
        : '',

    latestActivityContent:
      latest
        ? latest.content || ''
        : '',

    nextActionDate:
      nextActionDate,

    nextActionState:
      nextActionState,

    nextActionLabel:
      nextActionLabel

  };
}


function getLead(
  leadId
) {

  const lead =
    findById_(
      'LEADS',
      leadId
    );


  if (!lead) {
    throw new Error(
      '문의를 찾을 수 없습니다.'
    );
  }


  const acts =
    readAll_(
      'ACTIVITIES'
    )
      .filter(
        a =>
          a.leadId === leadId
      )
      .sort(
        (a, b) =>
          new Date(b.activityDate) -
          new Date(a.activityDate)
      );


  const opportunity =
    lead.opportunityId
      ? findById_(
          'OPPORTUNITIES',
          lead.opportunityId
        )
      : null;


  const contract =
    opportunity
      ? (
          readAll_(
            'CONTRACTS'
          )
            .filter(
              c =>
                c.opportunityId ===
                opportunity.opportunityId
            )[0] ||
          null
        )
      : null;


  return {

    lead:
      plain_(lead),

    account:
      lead.accountId
        ? plain_(
            findById_(
              'ACCOUNTS',
              lead.accountId
            )
          )
        : null,

    opportunity:
      opportunity
        ? plain_(opportunity)
        : null,

    contract:
      contract
        ? plain_(contract)
        : null,

    lifecycle:
      leadLifecycleMeta_(
        lead,
        acts
      ),

    activities:
      plain_(acts)

  };
}



/* ============================================================
 * 도입문의 등록
 * ============================================================ */

/**
 * 수동 등록 /
 * Gmail·Webhook /
 * 공식 인입 동기화
 *
 * 모두 이 함수 사용.
 */
function createLead(data) {

  data = data || {};


  /*
   * 사수분 샘플 기준:
   * 전화번호가 없을 수 있고
   * 이메일이 비정상 형식일 수도 있음.
   *
   * 따라서 회사명 + 문의자명만 필수.
   */
  required_(
    data,
    [
      'accountName',
      'contactName'
    ]
  );


  if (data.email) {
    checkEmail_(data.email);
  }


  if (data.phone) {
    checkPhone_(data.phone);
  }


  const lead = insert_(
    'LEADS',
    {

      inquiryDate:
        data.inquiryDate
          ? new Date(data.inquiryDate)
          : new Date(),


      source:
        data.source || '기타',


      product:
        data.product || '',


      accountName:
        data.accountName,


      accountType:
        data.accountType || '기타',


      contactName:
        data.contactName,


      phone:
        data.phone || '',


      email:
        data.email || '',


      inquiryContent:
        data.inquiryContent ||
        data.purpose ||
        (
          (data.product || '서비스') +
          ' 도입 문의'
        ),


      ownerId:
        data.ownerId || '',


      status:
        data.status || '신규',


      lostReason:
        data.lostReason || '',


      accountId:
        data.accountId || '',


      opportunityId:
        data.opportunityId || '',


      /* 신규 필드 */

      projectType:
        data.projectType || '',


      inquiryType:
        data.inquiryType || '',


      purpose:
        data.purpose || '',


      requestedUseDate:
        parseInboundDate_(
          data.requestedUseDate
        ) || '',


      expectedUserCount:
        (
          data.expectedUserCount === '' ||
          data.expectedUserCount === null ||
          data.expectedUserCount === undefined
        )
          ? ''
          : num_(
              data.expectedUserCount
            ),


      requestedOption:
        data.requestedOption || '',


      referenceNote:
        data.referenceNote || '',


      slackUrl:
        data.slackUrl || '',


      notionUrl:
        data.notionUrl || ''

    }
  );


  return plain_(lead);
}



/* ============================================================
 * 담당 영업 배정
 * ============================================================ */

function assignLead(
  leadId,
  ownerId
) {

  const lead =
    update_(
      'LEADS',
      leadId,
      {
        ownerId: ownerId
      }
    );


  /*
   * 담당자가 배정되면
   * 신규 → 초기연락
   */
  if (
    lead.status === '신규'
  ) {

    update_(
      'LEADS',
      leadId,
      {
        status: '초기연락'
      }
    );
  }


  return plain_(
    findById_(
      'LEADS',
      leadId
    )
  );
}



/* ============================================================
 * 상태 변경
 * ============================================================ */

function updateLeadStatus(
  leadId,
  status,
  lostReason
) {

  if (
    CODES.LEAD_STATUS
      .indexOf(status) < 0
  ) {

    throw new Error(
      '알 수 없는 상태값: ' +
      status
    );
  }


  if (
    status === '실패' &&
    !lostReason
  ) {

    throw new Error(
      '실패 사유를 선택해 주세요.'
    );
  }


  const patch = {

    status: status,

    lostReason:
      status === '실패'
        ? lostReason
        : ''

  };


  update_(
    'LEADS',
    leadId,
    patch
  );


  /*
   * 연결된 Opportunity도
   * 실패 처리
   */
  const lead =
    findById_(
      'LEADS',
      leadId
    );


  if (
    lead.opportunityId &&
    status === '실패'
  ) {

    update_(
      'OPPORTUNITIES',
      lead.opportunityId,
      {

        result: false,

        lostReason:
          lostReason

      }
    );
  }


  return plain_(lead);
}



/* ============================================================
 * 고객사 중복 확인
 * ============================================================ */

function checkDuplicateAccount(
  accountName,
  email
) {

  const domain =
    email
      ? String(email)
          .split('@')[1]
      : '';


  const accounts =
    readAll_('ACCOUNTS');


  const byName =
    accounts.filter(
      a =>
        a.accountName ===
        accountName
    );


  let byDomain = [];


  if (domain) {

    const contacts =
      readAll_('CONTACTS')
        .filter(
          c =>
            String(c.email)
              .split('@')[1] ===
            domain
        );


    const ids =
      contacts.map(
        c => c.accountId
      );


    byDomain =
      accounts.filter(
        a =>
          ids.indexOf(
            a.accountId
          ) >= 0
      );
  }


  const merged = {};


  byName
    .concat(byDomain)
    .forEach(
      a =>
        merged[a.accountId] = a
    );


  return plain_(
    Object.keys(merged)
      .map(
        k => merged[k]
      )
  );
}



/* ============================================================
 * LEAD → Account / Contact / Opportunity
 * ============================================================ */

function convertLead(
  leadId,
  opt
) {

  opt = opt || {};


  const lead =
    findById_(
      'LEADS',
      leadId
    );


  if (!lead) {

    throw new Error(
      '문의를 찾을 수 없습니다.'
    );
  }


  const me =
    currentUser_();


  const owner =
    lead.ownerId ||
    me.userId;


  /* --------------------------------------------------------
   * 1. 고객사
   * -------------------------------------------------------- */

  let accountId =
    lead.accountId;


  if (!accountId) {

    if (
      opt.mode === 'link'
    ) {

      if (!opt.accountId) {

        throw new Error(
          '연결할 고객사를 선택해 주세요.'
        );
      }


      accountId =
        opt.accountId;

    } else {


      const acc =
        insert_(
          'ACCOUNTS',
          {

            accountName:
              lead.accountName,

            accountType:
              lead.accountType ||
              '기타',

            customerStatus:
              '잠재',

            ownerId:
              owner,

            firstInquiryDate:
              lead.inquiryDate,

            lastContactDate:
              lead.inquiryDate

          }
        );


      accountId =
        acc.accountId;
    }
  }



  /* --------------------------------------------------------
   * 2. 고객사 담당자
   * -------------------------------------------------------- */

  let contactId = '';


  const contacts =
    readAll_('CONTACTS')
      .filter(
        c =>
          c.accountId ===
          accountId
      );


  const exist =
    contacts.filter(
      c => {

        /*
         * 이메일이 있으면 이메일 기준.
         */
        if (
          lead.email &&
          c.email
        ) {

          return (
            String(c.email)
              .toLowerCase() ===
            String(lead.email)
              .toLowerCase()
          );
        }


        /*
         * 이메일이 없다면
         * 이름 기준으로 확인.
         */
        return (
          !lead.email &&
          String(
            c.name || ''
          ) ===
          String(
            lead.contactName || ''
          )
        );

      }
    )[0];


  if (exist) {

    contactId =
      exist.contactId;

  } else {


    const primary =
      contacts.length === 0;


    const newContact =
      insert_(
        'CONTACTS',
        {

          accountId:
            accountId,

          name:
            lead.contactName,

          phone:
            lead.phone || '',

          email:
            lead.email || '',

          isPrimary:
            primary

        }
      );


    contactId =
      newContact.contactId;
  }



  /* --------------------------------------------------------
   * 3. 영업건
   * -------------------------------------------------------- */

  let opportunityId =
    lead.opportunityId;


  if (!opportunityId) {


    const memo =
      buildLeadOpportunityMemo_(
        lead
      );


    const opp =
      insert_(
        'OPPORTUNITIES',
        {

          accountId:
            accountId,

          contactId:
            contactId,

          leadId:
            leadId,

          name:
            opt.oppName ||
            (
              lead.accountName +
              ' ' +
              (
                lead.product ||
                '플랫폼'
              ) +
              ' 도입'
            ),

          product:
            lead.product || '',

          stage:
            '초기연락',

          ownerId:
            owner,

          expectedAmount:
            num_(
              opt.expectedAmount
            ),

          expectedCloseDate:
            opt.expectedCloseDate ||
            '',

          /*
           * 이번 DB 변경에서는
           * OPPORTUNITIES 컬럼을 늘리지 않으므로
           * 신규 인입 정보는 memo에 보존.
           */
          memo:
            memo

        }
      );


    opportunityId =
      opp.opportunityId;
  }



  /*
   * LEAD 연결 정보 업데이트
   */

  update_(
    'LEADS',
    leadId,
    {

      accountId:
        accountId,

      opportunityId:
        opportunityId,

      ownerId:
        owner,

      status:
        lead.status === '신규'
          ? '초기연락'
          : lead.status

    }
  );

  /*
 * 전환 이전의 Lead 활동을
 * 고객사 / Opportunity Timeline에도 연결한다.
 */
const leadActivities =
  readAll_(
    'ACTIVITIES'
  )
    .filter(
      a =>
        a.leadId === leadId
    );


leadActivities.forEach(a => {

  const patch = {};


  if (!a.accountId) {
    patch.accountId =
      accountId;
  }


  if (!a.contactId) {
    patch.contactId =
      contactId;
  }


  if (!a.opportunityId) {
    patch.opportunityId =
      opportunityId;
  }


  if (
    Object.keys(patch).length
  ) {

    update_(
      'ACTIVITIES',
      a.activityId,
      patch
    );

  }

});


/*
 * 고객사의 최근 접점도
 * 전환 전 활동 기준으로 이어준다.
 */
if (
  leadActivities.length
) {

  const latestContact =
    leadActivities
      .slice()
      .sort(
        (a, b) =>
          new Date(b.activityDate) -
          new Date(a.activityDate)
      )[0];


  if (
    latestContact &&
    latestContact.activityDate
  ) {

    update_(
      'ACCOUNTS',
      accountId,
      {
        lastContactDate:
          latestContact.activityDate
      }
    );

  }

}


/*
 * Lead → Opportunity 전환 자체도
 * Timeline 이벤트로 기록
 */
insert_(
  'ACTIVITIES',
  {

    accountId:
      accountId,

    contactId:
      contactId,

    opportunityId:
      opportunityId,

    leadId:
      leadId,

    activityDate:
      new Date(),

    activityType:
      '기타',

    result:
      '기타',

    content:
      '영업 전환 완료: 도입문의 → 고객사/담당자/영업건 연결',

    ownerId:
      owner

  }
);


  return {

    accountId:
      accountId,

    contactId:
      contactId,

    opportunityId:
      opportunityId

  };
}



/* ============================================================
 * Lead → Opportunity memo
 * ============================================================ */

function buildLeadOpportunityMemo_(
  lead
) {

  const parts = [];


  if (lead.projectType) {

    parts.push(
      '프로젝트 유형: ' +
      lead.projectType
    );
  }


  if (lead.inquiryType) {

    parts.push(
      '문의 유형: ' +
      lead.inquiryType
    );
  }


  if (lead.purpose) {

    parts.push(
      '도입 목적: ' +
      lead.purpose
    );
  }


  if (lead.requestedUseDate) {

    parts.push(
      '사용 예정일: ' +
      ymd_(
        lead.requestedUseDate
      )
    );
  }


  if (
    num_(
      lead.expectedUserCount
    )
  ) {

    parts.push(
      '예상 사용 인원: ' +
      num_(
        lead.expectedUserCount
      ) +
      '명'
    );
  }


  if (lead.requestedOption) {

    parts.push(
      '요청 옵션: ' +
      lead.requestedOption
    );
  }


  if (lead.referenceNote) {

    parts.push(
      '참고사항: ' +
      lead.referenceNote
    );
  }


  if (lead.slackUrl) {

    parts.push(
      'Slack: ' +
      lead.slackUrl
    );
  }


  if (lead.notionUrl) {

    parts.push(
      'Notion: ' +
      lead.notionUrl
    );
  }


  return parts.join('\n');
}



/* ============================================================
 * 회사 공식 고객관리 Sheet → LEADS
 * ============================================================
 *
 * 실제 원본 Sheet가 별도 Spreadsheet라면:
 *
 * Script Properties
 *
 * INBOUND_SPREADSHEET_ID
 * INBOUND_SHEET_NAME
 *
 * 등록.
 *
 * 비워두면 현재 CRM DB의
 * INBOUND_RAW 탭을 읽는다.
 * ============================================================ */


/**
 * 메인 동기화 함수
 *
 * 신규 문의 → create
 * 이미 있는 문의 → 인입 상세 / Slack / Notion만 update
 */
function syncInboundToLeads() {


  const sh =
    inboundSheet_();


  if (!sh) {

    throw new Error(
      '회사 공식 도입문의 원본 시트를 찾을 수 없습니다.'
    );
  }


  const range =
    sh.getDataRange();


  if (
    range.getNumRows() < 2
  ) {

    return {
      created: 0,
      updated: 0,
      skipped: 0,
      total: 0
    };
  }


  const values =
    range.getValues();


  const displays =
    range.getDisplayValues();


  const formulas =
    range.getFormulas();


  const rich =
    range.getRichTextValues();


  const headers =
    displays[0]
      .map(
        h =>
          String(h || '')
            .trim()
      );


  validateInboundHeaders_(
    headers
  );


  const index = {};


  headers.forEach(
    (h, i) => {

      index[h] = i;

    }
  );


  /*
   * 현재 LEADS를 색인한다.
   */

  const existing = {};


  readAll_('LEADS')
    .forEach(
      l => {

        const key =
          leadInboundKey_(
            l.inquiryDate,
            l.product,
            l.accountName,
            l.contactName
          );


        if (key) {

          existing[key] = l;

        }

      }
    );


  let created = 0;
  let updated = 0;
  let skipped = 0;


  /*
   * 공식 원본 데이터 순회
   */

  for (
    let r = 1;
    r < values.length;
    r++
  ) {


    const raw =
      inboundRowToLead_(
        values[r],
        displays[r],
        formulas[r],
        rich[r],
        index
      );


    /*
     * 완전히 빈 행
     */

    if (
      !raw.accountName &&
      !raw.contactName &&
      !raw.product &&
      !raw.inquiryDate
    ) {

      skipped++;
      continue;
    }


    /*
     * 최소 필수 정보 부족
     */

    if (
      !raw.accountName ||
      !raw.contactName
    ) {

      console.warn(
        'INBOUND 행 ' +
        (r + 1) +
        ' 건너뜀: 회사명 또는 문의자명이 없음'
      );

      skipped++;

      continue;
    }


    const key =
      leadInboundKey_(
        raw.inquiryDate,
        raw.product,
        raw.accountName,
        raw.contactName
      );


    const current =
      existing[key];


    /*
     * 신규 문의
     */

    if (!current) {


      const lead =
        createLead(raw);


      existing[key] =
        findById_(
          'LEADS',
          lead.leadId
        );


      created++;

      continue;
    }



    /*
     * 기존 문의.
     *
     * 영업 담당 / 영업 상태 /
     * accountId / opportunityId 등은
     * 절대 덮어쓰지 않는다.
     */

    const patch = {};


    const syncFields = [

      'projectType',
      'inquiryType',
      'purpose',
      'requestedUseDate',
      'expectedUserCount',
      'requestedOption',
      'referenceNote',
      'slackUrl',
      'notionUrl'

    ];


    syncFields.forEach(
      f => {

        if (
          raw[f] !== '' &&
          raw[f] !== null &&
          raw[f] !== undefined
        ) {

          if (
            String(
              current[f] || ''
            ) !==
            String(
              raw[f]
            )
          ) {

            patch[f] =
              raw[f];

          }

        }

      }
    );


    /*
     * 기존 CRM에 값이 비어 있을 경우에만
     * 공식 원본으로 기본 정보 보충.
     */

    [
      'source',
      'product',
      'accountName',
      'accountType',
      'contactName',
      'phone',
      'email',
      'inquiryContent'
    ]
      .forEach(
        f => {

          if (
            (
              !current[f] ||
              String(current[f])
                .trim() === ''
            ) &&
            raw[f]
          ) {

            patch[f] =
              raw[f];

          }

        }
      );


    /*
     * 실제 변경 필요
     */

    if (
      Object.keys(patch)
        .length
    ) {


      update_(
        'LEADS',
        current.leadId,
        patch
      );


      existing[key] =
        findById_(
          'LEADS',
          current.leadId
        );


      updated++;

    } else {


      skipped++;

    }

  }


  return {

    created:
      created,

    updated:
      updated,

    skipped:
      skipped,

    total:
      values.length - 1

  };
}



/* ============================================================
 * 공식 원본 Spreadsheet / Sheet
 * ============================================================ */

function inboundSheet_() {


  const props =
    PropertiesService
      .getScriptProperties();


  const spreadsheetId =
    props.getProperty(
      'INBOUND_SPREADSHEET_ID'
    ) || '';


  const sheetName =
    props.getProperty(
      'INBOUND_SHEET_NAME'
    ) ||
    CFG.INBOUND_SHEET_NAME;


  const spreadsheet =
    spreadsheetId
      ? SpreadsheetApp
          .openById(
            spreadsheetId
          )
      : ss_();


  return spreadsheet
    .getSheetByName(
      sheetName
    );
}



/* ============================================================
 * 공식 원본 헤더 검증
 * ============================================================ */

function validateInboundHeaders_(
  headers
) {


  const required = [

    '신청시간',

    '서비스 유형',

    '기업/공공/학교명',

    '문의자 정보'

  ];


  const missing =
    required.filter(
      h =>
        headers.indexOf(h) < 0
    );


  if (
    missing.length
  ) {


    throw new Error(
      '공식 인입 시트에 필수 컬럼이 없습니다: ' +
      missing.join(', ')
    );

  }

}



/* ============================================================
 * 공식 원본 1행 → LEADS
 * ============================================================ */

function inboundRowToLead_(
  row,
  displayRow,
  formulaRow,
  richRow,
  index
) {


  const get =
    name => {

      const i =
        index[name];

      return i === undefined
        ? ''
        : row[i];

    };


  const getText =
    name => {

      const i =
        index[name];

      return i === undefined
        ? ''
        : String(
            displayRow[i] ||
            row[i] ||
            ''
          )
          .trim();

    };


  const getUrl =
    name => {

      const i =
        index[name];


      if (
        i === undefined
      ) {

        return '';

      }


      return inboundCellUrl_(
        row[i],
        displayRow[i],
        formulaRow[i],
        richRow[i]
      );

    };


  /*
   * 문의자 정보
   */

  const contactRaw =
    getText(
      '문의자 정보'
    );


  const contact =
    parseInboundContact_(
      contactRaw
    );


  /*
   * 날짜
   */

  const inquiryDate =
    parseInboundDate_(
      get(
        '신청시간'
      )
    );


  const requestedUseDate =
    parseInboundDate_(
      get(
        '사용 일자'
      )
    );


  /*
   * 주요 값
   */

  const product =
    getText(
      '서비스 유형'
    );


  const purpose =
    getText(
      '도입 목적'
    );


  const note =
    getText(
      '참고사항'
    );


  /*
   * 공식 원본 문의자 정보도
   * referenceNote에 보존.
   */

  const referenceParts = [];


  if (note) {

    referenceParts.push(
      note
    );

  }


  if (contactRaw) {

    referenceParts.push(
      '[원본 문의자 정보] ' +
      contactRaw
    );

  }


  const rawUserCount =
    get(
      '사용 인원'
    );


  return {


    inquiryDate:
      inquiryDate ||
      new Date(),


    source:
      normalizeInboundSource_(
        getText(
          '도입 채널'
        )
      ),


    product:
      product,


    projectType:
      getText(
        '프로젝트 유형'
      ),


    inquiryType:
      getText(
        '문의 유형'
      ),


    accountName:
      getText(
        '기업/공공/학교명'
      ),


    accountType:
      inferInboundAccountType_(
        getText(
          '기업/공공/학교명'
        )
      ),


    contactName:
      contact.name ||
      '미확인',


    phone:
      contact.phone || '',


    email:
      contact.email || '',


    purpose:
      purpose,


    requestedUseDate:
      requestedUseDate ||
      '',


    expectedUserCount:
      (
        rawUserCount === '' ||
        rawUserCount === null ||
        rawUserCount === undefined
      )
        ? ''
        : num_(rawUserCount),


    requestedOption:
      getText(
        '옵션'
      ),


    inquiryContent:
      purpose
        ? (
            purpose +
            (
              product
                ? ' / ' + product
                : ''
            )
          )
        : (
            note ||
            (
              product
                ? product +
                  ' 도입 문의'
                : '도입 문의'
            )
          ),


    referenceNote:
      referenceParts.join('\n'),


    slackUrl:
      getUrl(
        '슬랙'
      ),


    notionUrl:
      getUrl(
        '노션'
      ),


    /*
     * 공식 인입 → CRM 시점에서는
     * 담당 영업 미배정.
     */

    ownerId:
      '',


    status:
      '신규'

  };
}



/* ============================================================
 * "이름 / 이메일 / 전화번호" 파싱
 * ============================================================ */

function parseInboundContact_(
  text
) {


  const s =
    String(
      text || ''
    )
    .trim();


  if (!s) {

    return {

      name: '',
      email: '',
      phone: ''

    };
  }


  const parts =
    s
      .split('/')
      .map(
        x =>
          x.trim()
      )
      .filter(Boolean);


  let name =
    parts.length
      ? parts[0]
      : '';


  let email = '';
  let phone = '';


  parts.forEach(
    p => {


      if (
        !email &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/
          .test(p)
      ) {

        email = p;

        return;
      }


      if (
        !phone &&
        /^[0-9\-+() ]{8,20}$/
          .test(p) &&
        /\d/.test(p)
      ) {

        phone = p;

      }

    }
  );


  return {

    name:
      name,

    email:
      email,

    phone:
      phone

  };
}



/* ============================================================
 * 도입 채널 정규화
 * ============================================================ */

function normalizeInboundSource_(
  value
) {


  const s =
    String(
      value || ''
    )
    .trim();


  if (!s) {
    return '기타';
  }


  if (
    CODES.SOURCE
      .indexOf(s) >= 0
  ) {

    return s;
  }


  const low =
    s.toLowerCase();


  if (
    s.indexOf('랜딩') >= 0 ||
    low.indexOf('landing') >= 0
  ) {

    return '랜딩페이지';

  }


  if (
    s.indexOf('대표메일') >= 0 ||
    s.indexOf('contact') >= 0 ||
    s.indexOf('메일') >= 0 ||
    low.indexOf('email') >= 0
  ) {

    return '대표메일';

  }


  return '기타';
}



/* ============================================================
 * 고객 유형 추정
 * ============================================================ */

function inferInboundAccountType_(
  accountName
) {


  const s =
    String(
      accountName || ''
    );


  if (
    /대학교|대학|고등학교|중학교|초등학교|학교/
      .test(s)
  ) {

    return '학교';

  }


  if (
    /교육청|공단|공사|재단|진흥원|협회|연구원|정부|공공|센터/
      .test(s)
  ) {

    return '기관';

  }


  return s
    ? '기업'
    : '기타';
}



/* ============================================================
 * 날짜 파싱
 * ============================================================ */

function parseInboundDate_(
  value
) {


  if (!value) {

    return '';

  }


  if (
    value instanceof Date &&
    !isNaN(
      value.getTime()
    )
  ) {

    return value;

  }


  const d =
    new Date(value);


  return isNaN(
    d.getTime()
  )
    ? ''
    : d;
}



/* ============================================================
 * 중복 방지 Key
 * ============================================================ */

/**
 * 같은:
 *
 * 신청시간 + 서비스 + 회사 + 문의자
 *
 * 이면 같은 문의로 본다.
 */
function leadInboundKey_(
  inquiryDate,
  product,
  accountName,
  contactName
) {


  const d =
    parseInboundDate_(
      inquiryDate
    );


  /*
   * 분 단위 기준.
   */
  const dateKey =
    d
      ? String(
          Math.floor(
            d.getTime() /
            60000
          )
        )
      : String(
          inquiryDate || ''
        )
        .trim();


  const norm =
    value =>
      String(
        value || ''
      )
      .trim()
      .toLowerCase()
      .replace(
        /\s+/g,
        ' '
      );


  const key = [

    dateKey,

    norm(product),

    norm(accountName),

    norm(contactName)

  ]
    .join('|');


  return key === '|||'
    ? ''
    : key;
}



/* ============================================================
 * Slack / Notion URL 추출
 * ============================================================ */

function inboundCellUrl_(
  value,
  displayValue,
  formula,
  richText
) {


  /*
   * 1. 일반 URL
   */

  const candidates = [
    value,
    displayValue
  ];


  for (
    let i = 0;
    i < candidates.length;
    i++
  ) {


    const s =
      String(
        candidates[i] || ''
      )
      .trim();


    if (
      /^https?:\/\//i
        .test(s)
    ) {

      return s;

    }

  }


  /*
   * 2. HYPERLINK 공식
   */

  const f =
    String(
      formula || ''
    );


  const fm =
    f.match(
      /HYPERLINK\s*\(\s*"([^"]+)"/i
    );


  if (fm) {

    return fm[1];

  }


  /*
   * 3. RichText Link
   */

  if (richText) {


    const direct =
      richText.getLinkUrl &&
      richText.getLinkUrl();


    if (direct) {

      return direct;

    }


    if (
      richText.getRuns
    ) {


      const runs =
        richText.getRuns();


      for (
        let i = 0;
        i < runs.length;
        i++
      ) {


        const url =
          runs[i]
            .getLinkUrl();


        if (url) {

          return url;

        }

      }

    }

  }


  return '';
}