/**
 * ContractService.gs
 * 계약(Contract) · 운영 · 매출(Sales) — 기획서 18~22항
 * 매출은 고객사에 직접 쓰지 않고 계약에서 생성한다.
 */

function listContracts(filter) {
  filter = filter || {};
  const opps = readAll_('OPPORTUNITIES');
  const accounts = readAll_('ACCOUNTS');

  const info = oppId => {
    const o = opps.filter(x => x.opportunityId === oppId)[0] || {};
    const a = accounts.filter(x => x.accountId === o.accountId)[0] || {};

    return {
      oppName: o.name || '',
      accountName: a.accountName || '',
      accountId: a.accountId || ''
    };
  };

  let rows = readAll_('CONTRACTS')
    .sort((a, b) => new Date(b.contractDate) - new Date(a.contractDate));

  if (filter.operationStatus) {
    rows = rows.filter(r => r.operationStatus === filter.operationStatus);
  }

  if (filter.status) {
    rows = rows.filter(r => r.status === filter.status);
  }

  return rows.map(c => {
    const p = plain_(c);
    const i = info(c.opportunityId);

    p.accountName = i.accountName;
    p.accountId = i.accountId;
    p.opportunityName = i.oppName;
    p.daysToEnd = c.endDate
      ? daysBetween_(today_(), new Date(c.endDate))
      : null;

    return p;
  });
}


function contractCounts() {
  const rows = readAll_('CONTRACTS');

  const c = {
    전체: rows.length,
    운영예정: 0,
    운영중: 0,
    운영종료: 0
  };

  rows.forEach(r => {
    if (c[r.operationStatus] !== undefined) {
      c[r.operationStatus]++;
    }
  });

  return c;
}


/**
 * 계약 등록.
 * 영업건을 계약완료로 옮기고 매출 데이터를 만든다.
 */
function createContract(data) {
  required_(data, [
    'opportunityId',
    'contractDate',
    'contractAmount'
  ]);

  const opp = findById_(
    'OPPORTUNITIES',
    data.opportunityId
  );

  if (!opp) {
    throw new Error(
      '영업건을 찾을 수 없습니다.'
    );
  }

  if (
    readAll_('CONTRACTS')
      .filter(
        c =>
          c.opportunityId ===
          data.opportunityId
      )
      .length
  ) {
    throw new Error(
      '이미 계약이 등록된 영업건입니다.'
    );
  }

  const amount =
    num_(data.contractAmount);

  const vat =
    data.vat !== undefined &&
    data.vat !== ''
      ? num_(data.vat)
      : Math.round(
          amount *
          CFG.VAT_RATE
        );

  const seq =
    readAll_('CONTRACTS').length + 1;

  const ctr =
    insert_(
      'CONTRACTS',
      {
        opportunityId:
          data.opportunityId,

        contractNumber:
          data.contractNumber ||
          (
            'C' +
            Utilities.formatDate(
              new Date(),
              CFG.TZ,
              'yyyy'
            ) +
            '-' +
            String(seq)
              .padStart(4, '0')
          ),

        contractDate:
          new Date(
            data.contractDate
          ),

        contractAmount:
          amount,

        vat:
          vat,

        totalAmount:
          amount + vat,

        startDate:
          data.startDate
            ? new Date(
                data.startDate
              )
            : '',

        endDate:
          data.endDate
            ? new Date(
                data.endDate
              )
            : '',

        status:
          '계약완료',

        operationStatus:
          '운영예정',

        operationManager:
          data.operationManager ||
          '',

        userCount:
          num_(
            data.userCount
          ),

        service:
          data.service ||
          opp.product ||
          '',

        driveUrl:
          data.driveUrl ||
          '',

        note:
          data.note ||
          ''
      }
    );

  /*
   * 영업건 계약완료 처리
   */
  changeStage(
    data.opportunityId,
    '계약완료',
    {
      finalAmount:
        amount,

      closeDate:
        data.contractDate
    }
  );

  update_(
    'OPPORTUNITIES',
    data.opportunityId,
    {
      startDate:
        ctr.startDate,

      endDate:
        ctr.endDate
    }
  );

  /*
   * 매출 생성
   * 원천은 계약금액
   */
  insert_(
    'SALES',
    {
      contractId:
        ctr.contractId,

      accountId:
        opp.accountId,

      salesDate:
        new Date(
          data.contractDate
        ),

      amount:
        amount,

      note:
        opp.name
    }
  );

  /*
   * 고객사 상태
   */
  update_(
    'ACCOUNTS',
    opp.accountId,
    {
      customerStatus:
        '기존',

      lastContactDate:
        new Date()
    }
  );

  return plain_(ctr);
}


function updateContract(
  contractId,
  patch
) {

  [
    'contractAmount',
    'vat',
    'userCount'
  ].forEach(
    k => {

      if (
        patch[k] !==
        undefined
      ) {

        patch[k] =
          num_(
            patch[k]
          );

      }

    }
  );

  if (
    patch.contractAmount !==
    undefined
  ) {

    const vat =
      patch.vat !==
      undefined
        ? patch.vat
        : Math.round(
            patch.contractAmount *
            CFG.VAT_RATE
          );

    patch.vat =
      vat;

    patch.totalAmount =
      patch.contractAmount +
      vat;

    /*
     * 매출도 함께 갱신
     */
    const sale =
      readAll_('SALES')
        .filter(
          s =>
            s.contractId ===
            contractId
        )[0];

    if (sale) {

      update_(
        'SALES',
        sale.salesId,
        {
          amount:
            patch.contractAmount
        }
      );

    }
  }

  return plain_(
    update_(
      'CONTRACTS',
      contractId,
      patch
    )
  );
}


/**
 * 운영 정보 입력
 */
function updateOperation(
  contractId,
  data
) {

  const patch = {

    operationManager:
      data.operationManager ||
      '',

    userCount:
      num_(
        data.userCount
      ),

    service:
      data.service ||
      '',

    note:
      data.note ||
      ''

  };

  if (
    data.startDate
  ) {

    patch.startDate =
      new Date(
        data.startDate
      );

  }

  if (
    data.endDate
  ) {

    patch.endDate =
      new Date(
        data.endDate
      );

  }

  if (
    data.operationStatus
  ) {

    patch.operationStatus =
      data.operationStatus;

  }

  return plain_(
    update_(
      'CONTRACTS',
      contractId,
      patch
    )
  );
}


/**
 * 운영 상태 자동 갱신
 */
function refreshOperationStatus() {

  const now =
    today_();

  let n = 0;

  readAll_('CONTRACTS')
    .forEach(
      c => {

        if (
          c.status !==
          '계약완료'
        ) {

          return;

        }

        let next =
          c.operationStatus;

        if (
          c.startDate &&
          new Date(
            c.startDate
          ) <= now
        ) {

          next =
            '운영중';

        }

        if (
          c.endDate &&
          new Date(
            c.endDate
          ) < now
        ) {

          next =
            '운영종료';

        }

        if (
          next !==
          c.operationStatus
        ) {

          update_(
            'CONTRACTS',
            c.contractId,
            {
              operationStatus:
                next
            }
          );

          if (
            next ===
            '운영종료'
          ) {

            update_(
              'OPPORTUNITIES',
              c.opportunityId,
              {
                stage:
                  '종료'
              }
            );

          } else if (
            next ===
            '운영중'
          ) {

            update_(
              'OPPORTUNITIES',
              c.opportunityId,
              {
                stage:
                  '운영'
              }
            );

          }

          n++;

        }

      }
    );

  return n;
}


/* ============================================================
 * 매출 집계
 * ============================================================ */

/**
 * SALES가 실제 매출 원천이다.
 *
 * 제품/서비스별 매출:
 *
 * SALES
 * → CONTRACTS
 * → OPPORTUNITIES.product
 *
 * product가 비어 있을 경우
 * CONTRACTS.service를 보조값으로 사용한다.
 *
 * 별도 사업구분 컬럼은 현재 DB에 없기 때문에
 * 위탁사업 등을 임의로 추정하지 않는다.
 */
function getSalesSummary(opt) {

  opt =
    opt ||
    {};

  const sales =
    readAll_(
      'SALES'
    );

  const accounts =
    readAll_(
      'ACCOUNTS'
    );

  const contracts =
    readAll_(
      'CONTRACTS'
    );

  const opportunities =
    readAll_(
      'OPPORTUNITIES'
    );


  /*
   * 반복 filter를 줄이기 위한 Map
   */
  const accountById = {};

  accounts.forEach(
    a =>
      accountById[
        a.accountId
      ] = a
  );


  const contractById = {};

  contracts.forEach(
    c =>
      contractById[
        c.contractId
      ] = c
  );


  const opportunityById = {};

  opportunities.forEach(
    o =>
      opportunityById[
        o.opportunityId
      ] = o
  );


  const now =
    new Date();

  const thisMonth =
    ym_(now);

  const thisYear =
    String(
      opt.year ||
      Utilities.formatDate(
        now,
        CFG.TZ,
        'yyyy'
      )
    );

  const currentMonthNumber =
    Number(
      Utilities.formatDate(
        now,
        CFG.TZ,
        'M'
      )
    );


  let monthTotal = 0;
  let yearTotal = 0;
  let allTotal = 0;


  const byType = {};
  const byAccount = {};
  const byMonth = {};

  /*
   * 이번 대시보드 개선에서 추가
   */
  const byProduct = {};
  const byAccountYear = {};


  sales.forEach(
    s => {

      const amt =
        num_(
          s.amount
        );

      const saleDate =
        new Date(
          s.salesDate
        );

      const m =
        ym_(
          saleDate
        );

      const y =
        Utilities.formatDate(
          saleDate,
          CFG.TZ,
          'yyyy'
        );


      /*
       * 전체 / 연간 / 월 매출
       */
      allTotal +=
        amt;

      if (
        y ===
        thisYear
      ) {

        yearTotal +=
          amt;

      }

      if (
        m ===
        thisMonth
      ) {

        monthTotal +=
          amt;

      }


      /*
       * 고객사 정보
       */
      const acc =
        accountById[
          s.accountId
        ] ||
        {};

      const type =
        acc.accountType ||
        '기타';

      const accountName =
        acc.accountName ||
        s.accountId ||
        '미지정';


      /*
       * 기존 화면 호환:
       * 고객유형 / 고객사 / 월별
       */
      byType[type] =
        (
          byType[type] ||
          0
        ) +
        amt;

      byAccount[
        accountName
      ] =
        (
          byAccount[
            accountName
          ] ||
          0
        ) +
        amt;

      byMonth[m] =
        (
          byMonth[m] ||
          0
        ) +
        amt;


      /*
       * 당해년도 제품 / 서비스별 매출
       */
      if (
        y ===
        thisYear
      ) {

        const ctr =
          contractById[
            s.contractId
          ] ||
          {};

        const opp =
          opportunityById[
            ctr.opportunityId
          ] ||
          {};

        const product =
          String(
            opp.product ||
            ctr.service ||
            '미지정'
          )
          .trim() ||
          '미지정';


        byProduct[
          product
        ] =
          (
            byProduct[
              product
            ] ||
            0
          ) +
          amt;


        byAccountYear[
          accountName
        ] =
          (
            byAccountYear[
              accountName
            ] ||
            0
          ) +
          amt;

      }

    }
  );


  /*
   * 기존 매출 페이지용:
   * 최근 12개월
   */
  const months = [];

  for (
    let i = 11;
    i >= 0;
    i--
  ) {

    const d =
      new Date();

    d.setMonth(
      d.getMonth() -
      i
    );

    const k =
      ym_(d);

    months.push({
      month:
        k,

      amount:
        byMonth[k] ||
        0
    });

  }


  /*
   * 대시보드용:
   * 당해년도 1월 ~ 현재 월
   */
  const yearMonths = [];

  for (
    let month = 1;
    month <=
      currentMonthNumber;
    month++
  ) {

    const key =
      thisYear +
      '-' +
      String(month)
        .padStart(
          2,
          '0'
        );

    yearMonths.push({
      month:
        key,

      amount:
        byMonth[key] ||
        0
    });

  }


  /*
   * 전체 누적 고객사 TOP 10
   */
  const topAccounts =
    Object.keys(
      byAccount
    )
    .map(
      k => ({
        accountName:
          k,

        amount:
          byAccount[k]
      })
    )
    .sort(
      (a, b) =>
        b.amount -
        a.amount
    )
    .slice(
      0,
      10
    );


  /*
   * 당해년도 고객사 TOP 10
   */
  const topAccountsYear =
    Object.keys(
      byAccountYear
    )
    .map(
      k => ({
        accountName:
          k,

        amount:
          byAccountYear[k]
      })
    )
    .sort(
      (a, b) =>
        b.amount -
        a.amount
    )
    .slice(
      0,
      10
    );


  /*
   * 당해년도 제품 / 서비스별 매출
   */
  const productSales =
    Object.keys(
      byProduct
    )
    .map(
      k => ({
        product:
          k,

        amount:
          byProduct[k]
      })
    )
    .sort(
      (a, b) =>
        b.amount -
        a.amount
    );


  /*
   * 기존 매출 페이지의
   * 계약협의 단계 예상금액
   */
  const expected =
    opportunities
      .filter(
        o =>
          o.stage ===
            '계약협의' &&
          o.result !==
            false
      )
      .reduce(
        (
          sum,
          o
        ) =>
          sum +
          num_(
            o.expectedAmount
          ),
        0
      );


  return {

    year:
      Number(
        thisYear
      ),

    monthTotal:
      monthTotal,

    yearTotal:
      yearTotal,

    allTotal:
      allTotal,

    expectedThisMonth:
      expected,


    byType:
      Object.keys(
        byType
      )
      .map(
        k => ({
          type:
            k,

          amount:
            byType[k]
        })
      )
      .sort(
        (a, b) =>
          b.amount -
          a.amount
      ),


    /*
     * 기존 최근 12개월
     */
    byMonth:
      months,


    /*
     * 당해년도 1월 ~ 현재 월
     */
    yearByMonth:
      yearMonths,


    /*
     * 신규:
     * 당해년도 제품 / 서비스별 매출
     */
    byProduct:
      productSales,


    /*
     * 기존 누적 TOP
     */
    topAccounts:
      topAccounts,


    /*
     * 신규:
     * 당해년도 TOP
     */
    topAccountsYear:
      topAccountsYear

  };
}