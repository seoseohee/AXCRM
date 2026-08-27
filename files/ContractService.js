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
 * 매출 공통 Helpers
 * ============================================================ */


/**
 * 대시보드 / 매출 분석용 제품명 정규화
 *
 * DB 원본 값은 수정하지 않는다.
 */
function normalizeSalesProduct_(name) {

  const raw =
    String(
      name || ''
    )
    .trim();


  if (!raw) {
    return '미지정';
  }


  const s =
    raw
      .toLowerCase()
      .replace(
        /\s+/g,
        ''
      );


  if (
    s.indexOf(
      'devth'
    ) >= 0
  ) {
    return '구름DEVTH';
  }


  if (
    s.indexOf(
      'aisa'
    ) >= 0
  ) {
    return 'AISA';
  }


  if (
    s.indexOf(
      'edu'
    ) >= 0
  ) {
    return '구름EDU';
  }


  if (
    s.indexOf(
      '아케인'
    ) >= 0 ||
    s.indexOf(
      'arcane'
    ) >= 0
  ) {
    return '아케인 컨테이너';
  }


  if (
    s.indexOf(
      '부가옵션'
    ) >= 0 ||
    s.indexOf(
      '부정행위'
    ) >= 0
  ) {
    return '부가옵션';
  }


  return raw;
}


/**
 * 날짜를 시각을 제외한 Date로 변환
 */
function salesDateOnly_(value) {

  if (!value) {
    return null;
  }


  if (
    value instanceof Date &&
    !isNaN(
      value.getTime()
    )
  ) {

    return new Date(

      Number(
        Utilities.formatDate(
          value,
          CFG.TZ,
          'yyyy'
        )
      ),

      Number(
        Utilities.formatDate(
          value,
          CFG.TZ,
          'M'
        )
      ) - 1,

      Number(
        Utilities.formatDate(
          value,
          CFG.TZ,
          'd'
        )
      )

    );

  }


  const s =
    String(
      value
    )
    .trim();


  const match =
    s.match(
      /^(\d{4})-(\d{2})-(\d{2})$/
    );


  if (match) {

    return new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3])
    );

  }


  const d =
    new Date(
      value
    );


  return isNaN(
    d.getTime()
  )
    ? null
    : salesDateOnly_(d);
}


function salesShiftDays_(
  date,
  days
) {

  const d =
    new Date(
      date
    );


  d.setDate(
    d.getDate() +
    days
  );


  return d;
}


function salesDaysInclusive_(
  start,
  end
) {

  return (
    Math.floor(
      (
        end -
        start
      ) /
      86400000
    ) +
    1
  );
}


/**
 * 주 / 월 / 연 그룹 정보
 */
function salesGroupMeta_(
  date,
  groupBy
) {

  const d =
    salesDateOnly_(
      date
    );


  if (!d) {

    return {
      key: '',
      label: ''
    };

  }


  /*
   * 연간
   */
  if (
    groupBy ===
    'year'
  ) {

    const y =
      Utilities.formatDate(
        d,
        CFG.TZ,
        'yyyy'
      );


    return {
      key:
        y,

      label:
        y +
        '년'
    };

  }


  /*
   * 주간
   * 월요일 ~ 일요일
   */
  if (
    groupBy ===
    'week'
  ) {

    const monday =
      new Date(
        d
      );


    const diff =
      (
        monday.getDay() +
        6
      ) %
      7;


    monday.setDate(
      monday.getDate() -
      diff
    );


    const sunday =
      salesShiftDays_(
        monday,
        6
      );


    return {

      key:
        ymd_(
          monday
        ),

      label:
        Utilities.formatDate(
          monday,
          CFG.TZ,
          'MM.dd'
        ) +
        '~' +
        Utilities.formatDate(
          sunday,
          CFG.TZ,
          'MM.dd'
        )

    };

  }


  /*
   * 월간
   */
  const key =
    Utilities.formatDate(
      d,
      CFG.TZ,
      'yyyy-MM'
    );


  return {

    key:
      key,

    label:
      key.replace(
        '-',
        '.'
      )

  };
}


/**
 * 기간 안의 빈 주/월/년도
 * 그래프에도 0으로 표시하기 위한 Bucket 생성
 */
function buildSalesBuckets_(
  start,
  end,
  groupBy
) {

  const out =
    [];


  /*
   * 연간
   */
  if (
    groupBy ===
    'year'
  ) {

    for (
      let y =
        start.getFullYear();

      y <=
        end.getFullYear();

      y++
    ) {

      const meta =
        salesGroupMeta_(
          new Date(
            y,
            0,
            1
          ),
          'year'
        );


      out.push({

        key:
          meta.key,

        label:
          meta.label,

        amount:
          0,

        count:
          0

      });

    }


    return out;
  }


  /*
   * 월간
   */
  if (
    groupBy ===
    'month'
  ) {

    let cur =
      new Date(
        start.getFullYear(),
        start.getMonth(),
        1
      );


    const limit =
      new Date(
        end.getFullYear(),
        end.getMonth(),
        1
      );


    while (
      cur <=
      limit
    ) {

      const meta =
        salesGroupMeta_(
          cur,
          'month'
        );


      out.push({

        key:
          meta.key,

        label:
          meta.label,

        amount:
          0,

        count:
          0

      });


      cur =
        new Date(
          cur.getFullYear(),
          cur.getMonth() +
          1,
          1
        );

    }


    return out;
  }


  /*
   * 주간
   */
  let cur =
    new Date(
      start
    );


  cur.setDate(
    cur.getDate() -
    (
      (
        cur.getDay() +
        6
      ) %
      7
    )
  );


  while (
    cur <=
    end
  ) {

    const meta =
      salesGroupMeta_(
        cur,
        'week'
      );


    out.push({

      key:
        meta.key,

      label:
        meta.label,

      amount:
        0,

      count:
        0

    });


    cur =
      salesShiftDays_(
        cur,
        7
      );

  }


  return out;
}


/**
 * SALES를 분석 가능한 1차원 데이터로 변환
 *
 * SALES
 * → CONTRACTS
 * → OPPORTUNITIES
 * → ACCOUNTS
 * → USERS
 */
function buildSalesRows_() {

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


  const users =
    readAll_(
      'USERS'
    );


  const accountById =
    {};


  const contractById =
    {};


  const opportunityById =
    {};


  const userById =
    {};


  accounts.forEach(
    a => {

      accountById[
        a.accountId
      ] = a;

    }
  );


  contracts.forEach(
    c => {

      contractById[
        c.contractId
      ] = c;

    }
  );


  opportunities.forEach(
    o => {

      opportunityById[
        o.opportunityId
      ] = o;

    }
  );


  users.forEach(
    u => {

      userById[
        u.userId
      ] = u;

    }
  );


  return sales
    .map(
      s => {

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


        const acc =
          accountById[
            s.accountId
          ] ||
          accountById[
            opp.accountId
          ] ||
          {};


        const ownerId =
          opp.ownerId ||
          acc.ownerId ||
          '';


        const owner =
          userById[
            ownerId
          ] ||
          {};


        const saleDate =
          salesDateOnly_(
            s.salesDate
          );


        return {

          salesId:
            s.salesId,

          salesDateObj:
            saleDate,

          salesDate:
            saleDate
              ? ymd_(
                  saleDate
                )
              : '',

          amount:
            num_(
              s.amount
            ),

          contractId:
            s.contractId ||
            '',

          contractNumber:
            ctr.contractNumber ||
            '',

          opportunityId:
            ctr.opportunityId ||
            '',

          opportunityName:
            opp.name ||
            '',

          accountId:
            s.accountId ||
            opp.accountId ||
            '',

          accountName:
            acc.accountName ||
            '미지정',

          accountType:
            acc.accountType ||
            '기타',

          product:
            normalizeSalesProduct_(
              opp.product ||
              ctr.service ||
              '미지정'
            ),

          ownerId:
            ownerId,

          ownerName:
            owner.name ||
            '미지정'

        };

      }
    )
    .filter(
      r =>
        r.salesDateObj
    );
}


/* ============================================================
 * 기존 Dashboard용 매출 요약
 * ============================================================ */

function getSalesSummary(opt) {

  opt =
    opt ||
    {};


  const rows =
    buildSalesRows_();


  const opportunities =
    readAll_(
      'OPPORTUNITIES'
    );


  const now =
    new Date();


  const thisMonth =
    ym_(
      now
    );


  const thisYear =
    String(
      opt.year ||
      Utilities.formatDate(
        now,
        CFG.TZ,
        'yyyy'
      )
    );


  const localYear =
    Number(
      Utilities.formatDate(
        now,
        CFG.TZ,
        'yyyy'
      )
    );


  const localMonth =
    Number(
      Utilities.formatDate(
        now,
        CFG.TZ,
        'M'
      )
    );


  const localDay =
    Number(
      Utilities.formatDate(
        now,
        CFG.TZ,
        'd'
      )
    );


  /*
   * 전월 동기간
   */
  const prevBase =
    new Date(
      localYear,
      localMonth -
      2,
      1
    );


  const prevMonthKey =
    ym_(
      prevBase
    );


  const prevMonthLastDay =
    new Date(
      localYear,
      localMonth -
      1,
      0
    )
    .getDate();


  const prevCompareDay =
    Math.min(
      localDay,
      prevMonthLastDay
    );


  let monthTotal =
    0;


  let previousMonthSamePeriodTotal =
    0;


  let yearTotal =
    0;


  let allTotal =
    0;


  const byType =
    {};


  const byAccount =
    {};


  const byAccountYear =
    {};


  const byMonth =
    {};


  const byProduct =
    {};


  rows.forEach(
    r => {

      const m =
        r.salesDate
          .slice(
            0,
            7
          );


      const y =
        r.salesDate
          .slice(
            0,
            4
          );


      const saleDay =
        Number(
          r.salesDate
            .slice(
              8,
              10
            )
        );


      const amt =
        r.amount;


      allTotal +=
        amt;


      byType[
        r.accountType
      ] =
        (
          byType[
            r.accountType
          ] ||
          0
        ) +
        amt;


      byAccount[
        r.accountName
      ] =
        (
          byAccount[
            r.accountName
          ] ||
          0
        ) +
        amt;


      byMonth[
        m
      ] =
        (
          byMonth[
            m
          ] ||
          0
        ) +
        amt;


      if (
        m ===
        thisMonth
      ) {

        monthTotal +=
          amt;

      }


      if (
        m ===
          prevMonthKey &&
        saleDay <=
          prevCompareDay
      ) {

        previousMonthSamePeriodTotal +=
          amt;

      }


      if (
        y ===
        thisYear
      ) {

        yearTotal +=
          amt;


        byProduct[
          r.product
        ] =
          (
            byProduct[
              r.product
            ] ||
            0
          ) +
          amt;


        byAccountYear[
          r.accountName
        ] =
          (
            byAccountYear[
              r.accountName
            ] ||
            0
          ) +
          amt;

      }

    }
  );


  const monthChangeRate =
    previousMonthSamePeriodTotal >
    0

      ? +(
          (
            (
              monthTotal -
              previousMonthSamePeriodTotal
            ) /
            previousMonthSamePeriodTotal
          ) *
          100
        )
        .toFixed(
          1
        )

      : null;


  /*
   * 최근 12개월
   */
  const months =
    [];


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
      ym_(
        d
      );


    months.push({

      month:
        k,

      amount:
        byMonth[
          k
        ] ||
        0

    });

  }


  /*
   * 올해 월별
   */
  const yearMonths =
    [];


  const dashboardYearIsCurrent =
    thisYear ===
    String(
      localYear
    );


  const endMonth =
    dashboardYearIsCurrent
      ? localMonth
      : 12;


  for (
    let month = 1;
    month <=
      endMonth;
    month++
  ) {

    const key =
      thisYear +
      '-' +
      String(
        month
      )
      .padStart(
        2,
        '0'
      );


    yearMonths.push({

      month:
        key,

      amount:
        byMonth[
          key
        ] ||
        0

    });

  }


  const topAccounts =
    Object.keys(
      byAccount
    )
    .map(
      k => ({

        accountName:
          k,

        amount:
          byAccount[
            k
          ]

      })
    )
    .sort(
      (
        a,
        b
      ) =>
        b.amount -
        a.amount
    )
    .slice(
      0,
      10
    );


  const topAccountsYear =
    Object.keys(
      byAccountYear
    )
    .map(
      k => ({

        accountName:
          k,

        amount:
          byAccountYear[
            k
          ]

      })
    )
    .sort(
      (
        a,
        b
      ) =>
        b.amount -
        a.amount
    )
    .slice(
      0,
      10
    );


  const productSales =
    Object.keys(
      byProduct
    )
    .map(
      k => ({

        product:
          k,

        amount:
          byProduct[
            k
          ],

        share:
          yearTotal
            ? +(
                (
                  byProduct[
                    k
                  ] /
                  yearTotal
                ) *
                100
              )
              .toFixed(
                1
              )
            : 0

      })
    )
    .sort(
      (
        a,
        b
      ) =>
        b.amount -
        a.amount
    );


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

    previousMonthSamePeriodTotal:
      previousMonthSamePeriodTotal,

    monthChangeRate:
      monthChangeRate,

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
            byType[
              k
            ]

        })
      )
      .sort(
        (
          a,
          b
        ) =>
          b.amount -
          a.amount
      ),


    byMonth:
      months,


    yearByMonth:
      yearMonths,


    byProduct:
      productSales,


    topAccounts:
      topAccounts,


    topAccountsYear:
      topAccountsYear

  };
}


/* ============================================================
 * 매출 분석 전용 API
 *
 * filter:
 * {
 *   startDate,
 *   endDate,
 *   groupBy: week | month | year,
 *   product,
 *   accountType,
 *   ownerId
 * }
 * ============================================================ */

function getSalesAnalysis(filter) {

  filter =
    filter ||
    {};


  const today =
    salesDateOnly_(
      new Date()
    );


  const defaultStart =
    new Date(
      today.getFullYear(),
      0,
      1
    );


  const start =
    salesDateOnly_(
      filter.startDate
    ) ||
    defaultStart;


  const end =
    salesDateOnly_(
      filter.endDate
    ) ||
    today;


  if (
    start >
    end
  ) {

    throw new Error(
      '시작일은 종료일보다 늦을 수 없습니다.'
    );

  }


  const groupBy =
    [
      'week',
      'month',
      'year'
    ]
    .indexOf(
      filter.groupBy
    ) >= 0

      ? filter.groupBy
      : 'month';


  const startKey =
    ymd_(
      start
    );


  const endKey =
    ymd_(
      end
    );


  /*
   * 직전 동일 기간
   */
  const durationDays =
    salesDaysInclusive_(
      start,
      end
    );


  const prevEnd =
    salesShiftDays_(
      start,
      -1
    );


  const prevStart =
    salesShiftDays_(
      prevEnd,
      -(
        durationDays -
        1
      )
    );


  const prevStartKey =
    ymd_(
      prevStart
    );


  const prevEndKey =
    ymd_(
      prevEnd
    );


  const normalizedProduct =
    filter.product

      ? normalizeSalesProduct_(
          filter.product
        )

      : '';


  const allRows =
    buildSalesRows_();


  /*
   * 제품 / 유형 / 담당자 조건
   */
  const dimensionMatch =
    r => {

      if (
        normalizedProduct &&
        r.product !==
          normalizedProduct
      ) {
        return false;
      }


      if (
        filter.accountType &&
        r.accountType !==
          filter.accountType
      ) {
        return false;
      }


      if (
        filter.ownerId &&
        r.ownerId !==
          filter.ownerId
      ) {
        return false;
      }


      return true;
    };


  /*
   * 선택 기간
   */
  const selected =
    allRows
      .filter(
        r =>
          dimensionMatch(r) &&
          r.salesDate >=
            startKey &&
          r.salesDate <=
            endKey
      );


  /*
   * 직전 동일 기간
   */
  const previous =
    allRows
      .filter(
        r =>
          dimensionMatch(r) &&
          r.salesDate >=
            prevStartKey &&
          r.salesDate <=
            prevEndKey
      );


  const total =
    selected
      .reduce(
        (
          sum,
          r
        ) =>
          sum +
          r.amount,
        0
      );


  const previousTotal =
    previous
      .reduce(
        (
          sum,
          r
        ) =>
          sum +
          r.amount,
        0
      );


  const count =
    selected.length;


  const average =
    count
      ? Math.round(
          total /
          count
        )
      : 0;


  let changeRate =
    null;


  if (
    previousTotal >
    0
  ) {

    changeRate =
      +(
        (
          (
            total -
            previousTotal
          ) /
          previousTotal
        ) *
        100
      )
      .toFixed(
        1
      );

  } else if (
    previousTotal ===
      0 &&
    total ===
      0
  ) {

    changeRate =
      0;

  }


  /* ==========================================================
   * 추이
   * ========================================================== */

  const buckets =
    buildSalesBuckets_(
      start,
      end,
      groupBy
    );


  const bucketByKey =
    {};


  buckets.forEach(
    b => {

      bucketByKey[
        b.key
      ] = b;

    }
  );


  selected.forEach(
    r => {

      const meta =
        salesGroupMeta_(
          r.salesDateObj,
          groupBy
        );


      if (
        !bucketByKey[
          meta.key
        ]
      ) {

        bucketByKey[
          meta.key
        ] = {

          key:
            meta.key,

          label:
            meta.label,

          amount:
            0,

          count:
            0

        };


        buckets.push(
          bucketByKey[
            meta.key
          ]
        );

      }


      bucketByKey[
        meta.key
      ].amount +=
        r.amount;


      bucketByKey[
        meta.key
      ].count++;

    }
  );


  buckets.sort(
    (
      a,
      b
    ) =>
      a.key.localeCompare(
        b.key
      )
  );


  /* ==========================================================
   * 제품 / 유형 / 담당자 / 고객사
   * ========================================================== */

  const byProductMap =
    {};


  const byTypeMap =
    {};


  const byOwnerMap =
    {};


  const byAccountMap =
    {};


  selected.forEach(
    r => {

      /*
       * 제품
       */
      byProductMap[
        r.product
      ] =
        (
          byProductMap[
            r.product
          ] ||
          0
        ) +
        r.amount;


      /*
       * 고객유형
       */
      byTypeMap[
        r.accountType
      ] =
        (
          byTypeMap[
            r.accountType
          ] ||
          0
        ) +
        r.amount;


      /*
       * 담당자
       */
      const ownerKey =
        r.ownerId ||
        '__none__';


      if (
        !byOwnerMap[
          ownerKey
        ]
      ) {

        byOwnerMap[
          ownerKey
        ] = {

          ownerId:
            r.ownerId,

          ownerName:
            r.ownerName,

          amount:
            0

        };

      }


      byOwnerMap[
        ownerKey
      ].amount +=
        r.amount;


      /*
       * 고객사
       */
      const accountKey =
        r.accountId ||
        r.accountName;


      if (
        !byAccountMap[
          accountKey
        ]
      ) {

        byAccountMap[
          accountKey
        ] = {

          accountId:
            r.accountId,

          accountName:
            r.accountName,

          accountType:
            r.accountType,

          amount:
            0,

          products:
            {},

          owners:
            {}

        };

      }


      byAccountMap[
        accountKey
      ].amount +=
        r.amount;


      byAccountMap[
        accountKey
      ].products[
        r.product
      ] =
        true;


      byAccountMap[
        accountKey
      ].owners[
        r.ownerName
      ] =
        true;

    }
  );


  const byProduct =
    Object.keys(
      byProductMap
    )
    .map(
      k => ({

        product:
          k,

        amount:
          byProductMap[
            k
          ],

        share:
          total
            ? +(
                (
                  byProductMap[
                    k
                  ] /
                  total
                ) *
                100
              )
              .toFixed(
                1
              )
            : 0

      })
    )
    .sort(
      (
        a,
        b
      ) =>
        b.amount -
        a.amount
    );


  const byType =
    Object.keys(
      byTypeMap
    )
    .map(
      k => ({

        type:
          k,

        amount:
          byTypeMap[
            k
          ],

        share:
          total
            ? +(
                (
                  byTypeMap[
                    k
                  ] /
                  total
                ) *
                100
              )
              .toFixed(
                1
              )
            : 0

      })
    )
    .sort(
      (
        a,
        b
      ) =>
        b.amount -
        a.amount
    );


  const byOwner =
    Object.keys(
      byOwnerMap
    )
    .map(
      k => ({

        ownerId:
          byOwnerMap[
            k
          ].ownerId,

        ownerName:
          byOwnerMap[
            k
          ].ownerName,

        amount:
          byOwnerMap[
            k
          ].amount,

        share:
          total
            ? +(
                (
                  byOwnerMap[
                    k
                  ].amount /
                  total
                ) *
                100
              )
              .toFixed(
                1
              )
            : 0

      })
    )
    .sort(
      (
        a,
        b
      ) =>
        b.amount -
        a.amount
    );


  const topAccounts =
    Object.keys(
      byAccountMap
    )
    .map(
      k => {

        const a =
          byAccountMap[
            k
          ];


        return {

          accountId:
            a.accountId,

          accountName:
            a.accountName,

          accountType:
            a.accountType,

          products:
            Object.keys(
              a.products
            )
            .join(
              ', '
            ),

          owners:
            Object.keys(
              a.owners
            )
            .join(
              ', '
            ),

          amount:
            a.amount,

          share:
            total
              ? +(
                  (
                    a.amount /
                    total
                  ) *
                  100
                )
                .toFixed(
                  1
                )
              : 0

        };

      }
    )
    .sort(
      (
        a,
        b
      ) =>
        b.amount -
        a.amount
    )
    .slice(
      0,
      10
    );


  /* ==========================================================
   * 상세 매출
   * ========================================================== */

  const details =
    selected
      .slice()
      .sort(
        (
          a,
          b
        ) =>
          b.salesDate
            .localeCompare(
              a.salesDate
            )
      )
      .map(
        r => ({

          salesId:
            r.salesId,

          salesDate:
            r.salesDate,

          contractId:
            r.contractId,

          contractNumber:
            r.contractNumber,

          opportunityId:
            r.opportunityId,

          accountId:
            r.accountId,

          accountName:
            r.accountName,

          accountType:
            r.accountType,

          product:
            r.product,

          ownerId:
            r.ownerId,

          ownerName:
            r.ownerName,

          amount:
            r.amount

        })
      );


  return {

    applied: {

      startDate:
        startKey,

      endDate:
        endKey,

      groupBy:
        groupBy,

      product:
        normalizedProduct,

      accountType:
        filter.accountType ||
        '',

      ownerId:
        filter.ownerId ||
        ''

    },


    comparison: {

      startDate:
        prevStartKey,

      endDate:
        prevEndKey,

      total:
        previousTotal,

      changeRate:
        changeRate

    },


    summary: {

      total:
        total,

      count:
        count,

      average:
        average,

      previousTotal:
        previousTotal,

      changeRate:
        changeRate

    },


    trend:
      buckets,


    byProduct:
      byProduct,


    byType:
      byType,


    byOwner:
      byOwner,


    topAccounts:
      topAccounts,


    details:
      details

  };
}