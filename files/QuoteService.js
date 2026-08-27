/**
 * QuoteService.gs
 * 견적(Quote)
 *
 * - 견적 생성 시 영업단계를 자동으로 '견적'까지 전진
 * - 견적 전달 시 활동이력 + 3일 뒤 '견적 회신 확인' Task 자동 생성
 */

/* ============================================================
 * 외부 견적서 앱 연동 — CRM 코드만 변경
 * ============================================================
 * 외부 견적서 앱 자체 코드는 수정하지 않는다.
 * 외부 앱이 기존부터 기록하는 공유 발행이력 Sheet를 CRM이 읽어
 * 특정 영업건에서 시작한 견적 발행을 감지하고 QUOTES에 반영한다.
 */

const EXTERNAL_QUOTE_APP_URL_ =
  'https://script.google.com/a/macros/goorm.io/s/AKfycbwFQOP2q4b4l4XDjjL32hb3-DlG-Q497r83fD1sKty30JreyJol5_IBsYsS4k_3hjXv/exec';

// 외부 견적서 앱 Main.gs의 기존 CONFIG.LOG_SHEET_ID.
// 외부 앱은 수정하지 않고 이 기존 로그를 읽기 전용으로 사용한다.
const EXTERNAL_QUOTE_LOG_SHEET_ID_ =
  '19ZeFJxWm7dMLmxhzaWUpBz7H7jsBnfvMbYaFjnfihgU';


function externalQuoteLogAccess_() {
  const effectiveUser =
    (() => {
      try {
        return Session.getEffectiveUser().getEmail() || '';
      } catch (e) {
        return '';
      }
    })();

  const activeUser =
    (() => {
      try {
        return Session.getActiveUser().getEmail() || '';
      } catch (e) {
        return '';
      }
    })();

  try {
    const ss =
      SpreadsheetApp.openById(
        EXTERNAL_QUOTE_LOG_SHEET_ID_
      );

    const sh =
      ss.getSheets()[0];

    // 실제 읽기 권한까지 확인
    sh.getLastRow();

    return {
      ok: true,
      sheet: sh,
      effectiveUser: effectiveUser,
      activeUser: activeUser,
      error: ''
    };

  } catch (e) {

    return {
      ok: false,
      sheet: null,
      effectiveUser: effectiveUser,
      activeUser: activeUser,
      error: String(
        e && e.message
          ? e.message
          : e
      )
    };
  }
}


function externalQuoteLogSheet_() {
  const access =
    externalQuoteLogAccess_();

  if (!access.ok) {
    throw new Error(
      '외부 견적서 발행이력 접근 권한이 없습니다. ' +
      (
        access.effectiveUser
          ? 'CRM 실행계정: ' +
            access.effectiveUser +
            '. '
          : ''
      ) +
      '로그 시트에 이 계정의 보기 권한을 추가해 주세요.'
    );
  }

  return access.sheet;
}


function beginExternalQuoteSync(opportunityId) {
  const opp =
    findById_(
      'OPPORTUNITIES',
      opportunityId
    );

  if (!opp) {
    throw new Error(
      '영업건을 찾을 수 없습니다.'
    );
  }

  const acc =
    findById_(
      'ACCOUNTS',
      opp.accountId
    );

  if (!acc) {
    throw new Error(
      '고객사를 찾을 수 없습니다.'
    );
  }

  /*
   * 중요:
   * 견적서 작성 자체는 외부 로그 시트 권한과 무관하게 항상 가능해야 한다.
   * 따라서 여기서는 권한 오류를 throw 하지 않고 상태값만 반환한다.
   */
  const access =
    externalQuoteLogAccess_();

  return {
    url: EXTERNAL_QUOTE_APP_URL_,
    opportunityId: opportunityId,
    accountName: acc.accountName || '',
    product: opp.product || '',
    afterRow:
      access.ok && access.sheet
        ? access.sheet.getLastRow()
        : 0,
    startedAt: new Date().getTime(),

    syncAvailable: access.ok,
    effectiveUser: access.effectiveUser || '',
    activeUser: access.activeUser || '',
    syncError: access.error || '',

    logSheetUrl:
      'https://docs.google.com/spreadsheets/d/' +
      EXTERNAL_QUOTE_LOG_SHEET_ID_ +
      '/edit'
  };
}


function externalQuoteNumber_(opportunityId, quoteDate) {
  const seq = readAll_('QUOTES')
    .filter(q => q.opportunityId === opportunityId)
    .length + 1;

  const d = quoteDate instanceof Date && !isNaN(quoteDate.getTime())
    ? quoteDate
    : new Date();

  return 'Q' +
    Utilities.formatDate(d, CFG.TZ, 'yyyyMM') +
    '-' +
    String(seq).padStart(2, '0');
}


function externalQuoteDate_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return value;

  const s = String(value || '').trim();
  if (!s) return new Date();

  const d = new Date(s);
  return isNaN(d.getTime()) ? new Date() : d;
}


function externalQuoteTotals_(formData) {
  formData = formData || {};

  let gross = 0;
  let supply = 0;
  let units = 0;
  let itemCount = 0;
  const itemNames = [];
  const serviceNames = [];

  (formData.sections || []).forEach(sec => {
    const serviceName = String((sec || {}).serviceName || '').trim();
    if (serviceName && serviceNames.indexOf(serviceName) < 0) {
      serviceNames.push(serviceName);
    }

    ((sec || {}).items || []).forEach(it => {
      const name = String((it || {}).name || '').trim();
      if (!name) return;

      const price = num_(it.price);
      const discountRate = num_(it.discountRate);
      const qty = num_(it.qty);
      const count = num_(it.count);
      const lineUnits = qty * count;
      const lineGross = price * lineUnits;
      const lineSupply = price * (1 - discountRate / 100) * lineUnits;

      gross += lineGross;
      supply += lineSupply;
      units += lineUnits;
      itemCount++;
      itemNames.push(name);
    });
  });

  gross = Math.round(gross);
  supply = Math.round(supply);

  const vat = Math.round(supply * CFG.VAT_RATE);
  const total = supply + vat;
  const discountRate = gross > 0
    ? +((1 - supply / gross) * 100).toFixed(2)
    : 0;

  return {
    grossAmount: gross,
    supplyAmount: supply,
    vat: vat,
    totalAmount: total,
    quantity: units || itemCount || 1,
    unitPrice: units > 0
      ? Math.round(gross / units)
      : gross,
    discountRate: discountRate,
    itemCount: itemCount,
    itemNames: itemNames,
    serviceNames: serviceNames
  };
}


function externalQuoteFingerprint_(meta, formData, totals) {
  const raw = [
    String((meta || {}).company || '').trim(),
    String((formData || {}).issueDate || '').trim(),
    String((formData || {}).sheetName || '').trim(),
    String((formData || {}).serviceName || '').trim(),
    String((totals || {}).supplyAmount || 0),
    String((totals || {}).totalAmount || 0)
  ].join('|');

  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    raw,
    Utilities.Charset.UTF_8
  );

  return digest
    .slice(0, 12)
    .map(b => ((b + 256) % 256).toString(16).padStart(2, '0'))
    .join('');
}


function externalQuoteLogRows_(startRow, sheetOpt) {
  const sh = sheetOpt || externalQuoteLogSheet_();
  const lastRow = sh.getLastRow();
  const first = Math.max(2, Number(startRow || 1) + 1);

  if (lastRow < first) {
    return { lastRow: lastRow, rows: [] };
  }

  const values = sh
    .getRange(first, 1, lastRow - first + 1, 10)
    .getValues();

  const rows = values.map((r, i) => ({
    row: first + i,
    id: String(r[0] || ''),
    issuedAt: r[1],
    docType: String(r[2] || ''),
    company: String(r[3] || ''),
    product: String(r[4] || ''),
    issueDate: r[5],
    author: String(r[6] || ''),
    sheetName: String(r[7] || ''),
    fileUrl: String(r[8] || ''),
    json: String(r[9] || '')
  }));

  return { lastRow: lastRow, rows: rows };
}


function normalizeExternalCompanyName_(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/주식회사/g, '')
    .replace(/\(주\)/g, '')
    .replace(/㈜/g, '')
    .replace(/[\s\-_.·,()]/g, '')
    .trim();
}


function externalQuoteMatch_(row, acc, opp) {
  if (!row || row.docType !== '견적서') return false;

  const company =
    normalizeExternalCompanyName_(
      row.company
    );

  const accountName =
    normalizeExternalCompanyName_(
      (acc || {}).accountName
    );

  if (
    !company ||
    !accountName ||
    company !== accountName
  ) {
    return false;
  }

  // 상품명 표기 차이는 허용한다.
  // 동일 고객사에 여러 영업건이 동시에 존재하면
  // 수동 '외부 견적 가져오기'에서 최종 선택한다.
  return true;
}


function importExternalQuoteRow_(opportunityId, row) {
  const opp = findById_('OPPORTUNITIES', opportunityId);
  if (!opp) throw new Error('영업건을 찾을 수 없습니다.');

  const acc = findById_('ACCOUNTS', opp.accountId);
  if (!acc) throw new Error('고객사를 찾을 수 없습니다.');

  if (!externalQuoteMatch_(row, acc, opp)) {
    throw new Error('선택한 외부 견적은 이 영업건의 고객사와 일치하지 않습니다.');
  }

  let formData = {};
  try {
    formData = row.json ? JSON.parse(row.json) : {};
  } catch (e) {
    throw new Error('외부 견적서의 발행 데이터를 읽을 수 없습니다.');
  }

  const totals = externalQuoteTotals_(formData);
  if (!totals.itemCount) {
    throw new Error('외부 견적서에 반영할 품목이 없습니다.');
  }

  const fingerprint = externalQuoteFingerprint_(row, formData, totals);
  const idMarker = '[EXTQID:' + row.id + ']';
  const fpMarker = '[EXTQFP:' + fingerprint + ']';

  const existing = readAll_('QUOTES').find(q => {
    if (q.opportunityId !== opportunityId) return false;
    const note = String(q.note || '');
    return note.indexOf(idMarker) >= 0 || note.indexOf(fpMarker) >= 0;
  });

  const quoteDate = externalQuoteDate_(formData.issueDate || row.issueDate || row.issuedAt);
  const serviceName = String(
    formData.serviceName ||
    totals.serviceNames.join('+') ||
    row.product ||
    opp.product ||
    '외부 견적'
  );
  const option = totals.itemCount + '개 품목';
  const summary = totals.itemNames.slice(0, 5).join(', ') +
    (totals.itemNames.length > 5 ? ' 외 ' + (totals.itemNames.length - 5) + '개' : '');
  const note = [
    idMarker,
    fpMarker,
    '외부 견적서 연동',
    row.sheetName ? '문서: ' + row.sheetName : '',
    summary ? '품목: ' + summary : ''
  ].filter(Boolean).join(' | ');

  let quote;
  let created = false;

  if (existing) {
    quote = update_('QUOTES', existing.quoteId, {
      quoteDate: quoteDate,
      product: serviceName,
      option: option,
      quantity: totals.quantity,
      unitPrice: totals.unitPrice,
      discountRate: totals.discountRate,
      supplyAmount: totals.supplyAmount,
      vat: totals.vat,
      totalAmount: totals.totalAmount,
      driveUrl: row.fileUrl || existing.driveUrl || '',
      note: note
    });
  } else {
    quote = insert_('QUOTES', {
      opportunityId: opportunityId,
      quoteDate: quoteDate,
      quoteNumber: externalQuoteNumber_(opportunityId, quoteDate),
      product: serviceName,
      option: option,
      quantity: totals.quantity,
      unitPrice: totals.unitPrice,
      discountRate: totals.discountRate,
      supplyAmount: totals.supplyAmount,
      vat: totals.vat,
      totalAmount: totals.totalAmount,
      status: '작성',
      driveUrl: row.fileUrl || '',
      note: note
    });
    created = true;
  }

  // Pipeline / 계약 기본금액은 VAT 별도 공급가액을 기준으로 통일한다.
  if (
    opp.result !== false &&
    WON_STAGES.indexOf(opp.stage) < 0
  ) {
    update_('OPPORTUNITIES', opportunityId, {
      expectedAmount: totals.supplyAmount,
      product: opp.product || serviceName
    });

    if (
      CODES.OPP_STAGE.indexOf(opp.stage) <
      CODES.OPP_STAGE.indexOf('견적')
    ) {
      changeStage(opportunityId, '견적', {});
    }
  }

  return {
    created: created,
    quote: plain_(quote),
    supplyAmount: totals.supplyAmount,
    vat: totals.vat,
    totalAmount: totals.totalAmount,
    externalLogId: row.id,
    fileUrl: row.fileUrl || ''
  };
}


function checkExternalQuoteSync(opportunityId, afterRow) {
  const opp =
    findById_(
      'OPPORTUNITIES',
      opportunityId
    );

  if (!opp) {
    throw new Error(
      '영업건을 찾을 수 없습니다.'
    );
  }

  const acc =
    findById_(
      'ACCOUNTS',
      opp.accountId
    );

  if (!acc) {
    throw new Error(
      '고객사를 찾을 수 없습니다.'
    );
  }

  const access =
    externalQuoteLogAccess_();

  /*
   * 폴링 중 권한 오류를 매번 toast로 터뜨리지 않는다.
   * 클라이언트가 syncAvailable=false를 보고 자동 폴링을 중단한다.
   */
  if (!access.ok) {
    return {
      found: false,
      syncAvailable: false,
      lastRow: Number(afterRow || 0),
      effectiveUser: access.effectiveUser || '',
      syncError: access.error || ''
    };
  }

  const scan =
    externalQuoteLogRows_(
      afterRow,
      access.sheet
    );

  const matches =
    scan.rows
      .filter(
        row =>
          externalQuoteMatch_(
            row,
            acc,
            opp
          )
      );

  if (!matches.length) {
    return {
      found: false,
      syncAvailable: true,
      lastRow: scan.lastRow
    };
  }

  /*
   * 같은 세션에서 PDF 다운로드 후 Drive 저장까지 연속 수행할 수 있으므로
   * 가장 마지막 발행건을 우선 반영한다.
   */
  const row =
    matches[
      matches.length - 1
    ];

  const imported =
    importExternalQuoteRow_(
      opportunityId,
      row
    );

  return Object.assign(
    {
      found: true,
      syncAvailable: true,
      lastRow: scan.lastRow,
      sheetName: row.sheetName || '',
      issuedAt:
        row.issuedAt instanceof Date
          ? Utilities.formatDate(
              row.issuedAt,
              CFG.TZ,
              'yyyy-MM-dd HH:mm:ss'
            )
          : String(
              row.issuedAt || ''
            )
    },
    imported
  );
}


function listExternalQuoteCandidates(opportunityId) {
  const opp =
    findById_(
      'OPPORTUNITIES',
      opportunityId
    );

  if (!opp) {
    throw new Error(
      '영업건을 찾을 수 없습니다.'
    );
  }

  const acc =
    findById_(
      'ACCOUNTS',
      opp.accountId
    );

  if (!acc) {
    throw new Error(
      '고객사를 찾을 수 없습니다.'
    );
  }

  const access =
    externalQuoteLogAccess_();

  if (!access.ok) {
    return {
      available: false,
      rows: [],
      effectiveUser: access.effectiveUser || '',
      activeUser: access.activeUser || '',
      error: access.error || '',
      logSheetUrl:
        'https://docs.google.com/spreadsheets/d/' +
        EXTERNAL_QUOTE_LOG_SHEET_ID_ +
        '/edit'
    };
  }

  const sh =
    access.sheet;

  const last =
    sh.getLastRow();

  if (last < 2) {
    return {
      available: true,
      rows: [],
      effectiveUser: access.effectiveUser || '',
      activeUser: access.activeUser || '',
      error: ''
    };
  }

  const first =
    Math.max(
      2,
      last - 99
    );

  const values =
    sh
      .getRange(
        first,
        1,
        last - first + 1,
        10
      )
      .getValues();

  const result = [];

  for (
    let i =
      values.length - 1;
    i >= 0;
    i--
  ) {
    const r =
      values[i];

    const row = {
      row: first + i,
      id: String(r[0] || ''),
      issuedAt: r[1],
      docType: String(r[2] || ''),
      company: String(r[3] || ''),
      product: String(r[4] || ''),
      issueDate: r[5],
      author: String(r[6] || ''),
      sheetName: String(r[7] || ''),
      fileUrl: String(r[8] || ''),
      json: String(r[9] || '')
    };

    if (
      !externalQuoteMatch_(
        row,
        acc,
        opp
      )
    ) {
      continue;
    }

    let formData = {};

    try {
      formData =
        row.json
          ? JSON.parse(row.json)
          : {};
    } catch (e) {
      continue;
    }

    const totals =
      externalQuoteTotals_(
        formData
      );

    const idMarker =
      '[EXTQID:' +
      row.id +
      ']';

    const alreadyImported =
      readAll_('QUOTES')
        .some(
          q =>
            q.opportunityId ===
              opportunityId &&
            String(
              q.note || ''
            )
              .indexOf(
                idMarker
              ) >= 0
        );

    result.push({
      id: row.id,
      issuedAt:
        row.issuedAt instanceof Date
          ? Utilities.formatDate(
              row.issuedAt,
              CFG.TZ,
              'yyyy-MM-dd HH:mm:ss'
            )
          : String(
              row.issuedAt || ''
            ),
      issueDate:
        String(
          formData.issueDate ||
          row.issueDate ||
          ''
        ),
      sheetName:
        row.sheetName || '',
      product:
        String(
          formData.serviceName ||
          row.product ||
          ''
        ),
      supplyAmount:
        totals.supplyAmount,
      vat:
        totals.vat,
      totalAmount:
        totals.totalAmount,
      itemCount:
        totals.itemCount,
      fileUrl:
        row.fileUrl || '',
      imported:
        alreadyImported
    });

    if (
      result.length >= 20
    ) {
      break;
    }
  }

  return {
    available: true,
    rows: result,
    effectiveUser: access.effectiveUser || '',
    error: ''
  };
}


function importExternalQuoteCandidate(opportunityId, externalLogId) {
  const sh = externalQuoteLogSheet_();
  const last = sh.getLastRow();
  if (last < 2) throw new Error('외부 견적서 발행 이력이 없습니다.');

  const values = sh.getRange(2, 1, last - 1, 10).getValues();

  for (let i = values.length - 1; i >= 0; i--) {
    if (String(values[i][0] || '') !== String(externalLogId || '')) continue;

    return importExternalQuoteRow_(opportunityId, {
      row: i + 2,
      id: String(values[i][0] || ''),
      issuedAt: values[i][1],
      docType: String(values[i][2] || ''),
      company: String(values[i][3] || ''),
      product: String(values[i][4] || ''),
      issueDate: values[i][5],
      author: String(values[i][6] || ''),
      sheetName: String(values[i][7] || ''),
      fileUrl: String(values[i][8] || ''),
      json: String(values[i][9] || '')
    });
  }

  throw new Error('선택한 외부 견적서 발행 이력을 찾을 수 없습니다.');
}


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
        calc.supplyAmount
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
          num_(q.supplyAmount)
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