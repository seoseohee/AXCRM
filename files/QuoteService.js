/**
 * QuoteService.gs
 * 견적(Quote)
 *
 * - 견적 생성 시 영업단계를 자동으로 '견적'까지 전진
 * - 견적 전달 시 활동이력 + 3일 뒤 '견적 회신 확인' Task 자동 생성
 */

function listQuotes(filter) {
  filter = filter || {};

  const accounts = readAll_('ACCOUNTS');
  const opps = readAll_('OPPORTUNITIES');

  const accName = oppId => {
    const o = opps.filter(x => x.opportunityId === oppId)[0];
    if (!o) return '';

    const a =
      accounts.filter(
        x => x.accountId === o.accountId
      )[0];

    return a
      ? a.accountName
      : '';
  };

  const oppName = oppId =>
    (
      opps.filter(
        x => x.opportunityId === oppId
      )[0] || {}
    ).name || '';

  let rows =
    readAll_('QUOTES')
      .sort(
        (a,b)=>
          new Date(b.quoteDate) -
          new Date(a.quoteDate)
      );

  if (filter.status) {
    rows =
      rows.filter(
        r => r.status === filter.status
      );
  }

  if (filter.opportunityId) {
    rows =
      rows.filter(
        r =>
          r.opportunityId ===
          filter.opportunityId
      );
  }

  return rows.map(q=>{
    const p = plain_(q);

    p.accountName =
      accName(q.opportunityId);

    p.opportunityName =
      oppName(q.opportunityId);

    return p;
  });
}


/** 금액 계산 */
function calcQuote(
  quantity,
  unitPrice,
  discountRate
) {
  const qty =
    num_(quantity);

  const up =
    num_(unitPrice);

  const dc =
    num_(discountRate);

  const gross =
    qty * up;

  const supply =
    Math.round(
      gross *
      (
        1 -
        dc / 100
      )
    );

  const vat =
    Math.round(
      supply *
      CFG.VAT_RATE
    );

  return {
    grossAmount:gross,
    supplyAmount:supply,
    vat:vat,
    totalAmount:supply + vat
  };
}


function createQuote(data) {
  required_(
    data,
    [
      'opportunityId',
      'product',
      'quantity',
      'unitPrice'
    ]
  );

  const calc =
    calcQuote(
      data.quantity,
      data.unitPrice,
      data.discountRate
    );

  const seq =
    readAll_('QUOTES')
      .filter(q=>
        q.opportunityId ===
        data.opportunityId
      )
      .length + 1;

  const quote =
    insert_(
      'QUOTES',
      {
        opportunityId:
          data.opportunityId,

        quoteDate:
          data.quoteDate
            ? new Date(
                data.quoteDate
              )
            : new Date(),

        quoteNumber:
          data.quoteNumber ||
          (
            'Q' +
            Utilities.formatDate(
              new Date(),
              CFG.TZ,
              'yyyyMM'
            ) +
            '-' +
            String(seq)
              .padStart(
                2,
                '0'
              )
          ),

        product:
          data.product,

        option:
          data.option || '',

        quantity:
          num_(data.quantity),

        unitPrice:
          num_(data.unitPrice),

        discountRate:
          num_(
            data.discountRate
          ),

        supplyAmount:
          calc.supplyAmount,

        vat:
          calc.vat,

        totalAmount:
          calc.totalAmount,

        status:
          data.status || '작성',

        note:
          data.note || ''
      }
    );

  const opp =
    findById_(
      'OPPORTUNITIES',
      data.opportunityId
    );

  update_(
    'OPPORTUNITIES',
    data.opportunityId,
    {
      expectedAmount:
        calc.totalAmount
    }
  );

  /*
   * 견적을 실제로 만들었으면
   * 초기 단계의 영업건은 자동으로 '견적'으로 전진.
   */
  if (
    opp &&
    CODES.OPP_STAGE.indexOf(
      opp.stage
    ) <
    CODES.OPP_STAGE.indexOf(
      '견적'
    ) &&
    opp.result !== false
  ) {
    changeStage(
      data.opportunityId,
      '견적',
      {}
    );
  }

  return plain_(quote);
}


function updateQuoteStatus(
  quoteId,
  status
) {
  if (
    CODES.QUOTE_STATUS
      .indexOf(status) < 0
  ) {
    throw new Error(
      '알 수 없는 견적상태: ' +
      status
    );
  }

  const before =
    findById_(
      'QUOTES',
      quoteId
    );

  const beforeStatus =
    before
      ? before.status
      : '';

  const q =
    update_(
      'QUOTES',
      quoteId,
      {
        status:status
      }
    );

  /*
   * 견적 전달 시:
   *
   * 과거 행동 = ACTIVITY
   * 미래 행동 = TASK
   */
  if (
    status === '전달' &&
    beforeStatus !== '전달'
  ) {
    const opp =
      findById_(
        'OPPORTUNITIES',
        q.opportunityId
      );

    insert_(
      'ACTIVITIES',
      {
        accountId:
          opp.accountId,

        contactId:
          opp.contactId || '',

        opportunityId:
          q.opportunityId,

        leadId:
          opp.leadId || '',

        activityDate:
          new Date(),

        activityType:
          '이메일',

        result:
          '회신대기',

        content:
          '견적 전달 (' +
          q.quoteNumber +
          ' · ' +
          num_(
            q.totalAmount
          )
            .toLocaleString(
              'ko-KR'
            ) +
          '원)',

        nextActionDate:
          '',

        ownerId:
          currentUser_()
            .userId
      }
    );

    createTask({
      accountId:
        opp.accountId,

      contactId:
        opp.contactId || '',

      opportunityId:
        q.opportunityId,

      leadId:
        opp.leadId || '',

      title:
        '견적 회신 확인',

      taskType:
        '이메일',

      dueDate:
        taskAddDays_(
          new Date(),
          3
        ),

      ownerId:
        opp.ownerId ||
        currentUser_()
          .userId,

      note:
        q.quoteNumber +
        ' 전달 후 후속 확인',

      replaceSameTitle:
        true
    });
  }

  if (
    status === '최종'
  ) {
    update_(
      'OPPORTUNITIES',
      q.opportunityId,
      {
        expectedAmount:
          num_(q.totalAmount)
      }
    );
  }

  return plain_(q);
}


function taskAddDays_(
  d,
  n
) {
  const t =
    new Date(d);

  t.setDate(
    t.getDate() + n
  );

  return t;
}


/**
 * 견적서 PDF 생성
 */
function generateQuoteDoc(quoteId) {
  const props =
    PropertiesService
      .getScriptProperties();

  const templateId =
    props.getProperty(
      'QUOTE_TEMPLATE_ID'
    );

  const rootId =
    props.getProperty(
      'CRM_ROOT_FOLDER_ID'
    );

  if (
    !templateId ||
    !rootId
  ) {
    throw new Error(
      '스크립트 속성에 QUOTE_TEMPLATE_ID 와 CRM_ROOT_FOLDER_ID 를 먼저 등록해 주세요.'
    );
  }

  const q =
    findById_(
      'QUOTES',
      quoteId
    );

  const opp =
    findById_(
      'OPPORTUNITIES',
      q.opportunityId
    );

  const acc =
    findById_(
      'ACCOUNTS',
      opp.accountId
    );

  const con =
    opp.contactId
      ? findById_(
          'CONTACTS',
          opp.contactId
        )
      : null;

  const root =
    DriveApp
      .getFolderById(
        rootId
      );

  const it =
    root
      .getFoldersByName(
        acc.accountName
      );

  const folder =
    it.hasNext()
      ? it.next()
      : root.createFolder(
          acc.accountName
        );

  const copy =
    DriveApp
      .getFileById(
        templateId
      )
      .makeCopy(
        acc.accountName +
        '_견적서_' +
        q.quoteNumber,
        folder
      );

  const doc =
    DocumentApp
      .openById(
        copy.getId()
      );

  const body =
    doc.getBody();

  const map = {
    '{{고객사}}':
      acc.accountName,

    '{{담당자}}':
      con
        ? con.name
        : '',

    '{{견적번호}}':
      q.quoteNumber,

    '{{견적일}}':
      ymd_(q.quoteDate),

    '{{영업건}}':
      opp.name,

    '{{상품}}':
      q.product,

    '{{옵션}}':
      q.option,

    '{{수량}}':
      num_(q.quantity)
        .toLocaleString(
          'ko-KR'
        ),

    '{{단가}}':
      num_(q.unitPrice)
        .toLocaleString(
          'ko-KR'
        ),

    '{{할인율}}':
      num_(q.discountRate) +
      '%',

    '{{공급가액}}':
      num_(q.supplyAmount)
        .toLocaleString(
          'ko-KR'
        ),

    '{{부가세}}':
      num_(q.vat)
        .toLocaleString(
          'ko-KR'
        ),

    '{{총액}}':
      num_(q.totalAmount)
        .toLocaleString(
          'ko-KR'
        ),

    '{{비고}}':
      q.note || ''
  };

  Object.keys(map)
    .forEach(
      k =>
        body.replaceText(
          k,
          map[k]
        )
    );

  doc.saveAndClose();

  const pdf =
    folder
      .createFile(
        copy.getAs(
          'application/pdf'
        )
      )
      .setName(
        acc.accountName +
        '_견적서_' +
        q.quoteNumber +
        '.pdf'
      );

  DriveApp
    .getFileById(
      copy.getId()
    )
    .setTrashed(
      true
    );

  update_(
    'QUOTES',
    quoteId,
    {
      driveUrl:
        pdf.getUrl()
    }
  );

  return {
    url:
      pdf.getUrl(),

    name:
      pdf.getName()
  };
}