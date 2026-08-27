/**
 * DashboardService.gs
 * Freshsales-style Sales Dashboard
 */


/* ============================================================
 * UI 검증용 임시 경영 기준값
 * ============================================================ */

const DASHBOARD_MOCK = {

  annualSalesTarget:
    200000000,

  ytdCost:
    90000000

};


/* ============================================================
 * Bootstrap
 * ============================================================ */

function getBootstrap() {

  return {

    user:
      currentUser_(),

    codes:
      CODES,

    stageProb:
      STAGE_PROB,

    users:
      plain_(
        readAll_('USERS')
          .filter(
            u =>
              u.active === true
          )
      )
      .map(
        u => ({
          userId:
            u.userId,

          name:
            u.name,

          email:
            u.email,

          role:
            u.role
        })
      ),

    products:
      plain_(
        readAll_('PRODUCTS')
          .filter(
            p =>
              p.active === true
          )
      )

  };
}


/* ============================================================
 * 연간 기간 진행률
 * ============================================================ */

function annualElapsedRate_() {

  const now =
    new Date();


  const year =
    Number(
      Utilities.formatDate(
        now,
        CFG.TZ,
        'yyyy'
      )
    );


  const month =
    Number(
      Utilities.formatDate(
        now,
        CFG.TZ,
        'M'
      )
    );


  const day =
    Number(
      Utilities.formatDate(
        now,
        CFG.TZ,
        'd'
      )
    );


  const start =
    new Date(
      year,
      0,
      1
    );


  const current =
    new Date(
      year,
      month - 1,
      day
    );


  const nextYear =
    new Date(
      year + 1,
      0,
      1
    );


  const daysInYear =
    Math.round(
      (
        nextYear -
        start
      ) /
      86400000
    );


  const elapsedDays =
    Math.floor(
      (
        current -
        start
      ) /
      86400000
    ) +
    1;


  return +(
    elapsedDays /
    daysInYear *
    100
  )
  .toFixed(1);
}


/* ============================================================
 * Dashboard
 * ============================================================ */

function getDashboard(scope) {

  const me =
    currentUser_();


  const mine =
    scope === 'me';


  const leads =
    readAll_('LEADS')
      .filter(
        l =>
          !mine ||
          l.ownerId ===
            me.userId
      );


  const opps =
    readAll_('OPPORTUNITIES')
      .filter(
        o =>
          !mine ||
          o.ownerId ===
            me.userId
      );


  const accounts =
    readAll_('ACCOUNTS');


  /*
   * Account Map
   */
  const accountById =
    {};

  accounts.forEach(
    a => {
      accountById[
        a.accountId
      ] = a;
    }
  );


  const now =
    new Date();


  const thisMonth =
    ym_(now);


  const thisYear =
    Utilities.formatDate(
      now,
      CFG.TZ,
      'yyyy'
    );


  /* ==========================================================
   * KPI
   * ========================================================== */

  const newLeads =
    leads
      .filter(
        l =>
          ym_(
            l.inquiryDate
          ) ===
          thisMonth
      )
      .length;


  const openOpps =
    opps
      .filter(
        o =>
          WON_STAGES
            .indexOf(
              o.stage
            ) < 0 &&
          o.result !== false
      );


  const wonThisMonth =
    opps
      .filter(
        o =>
          o.result === true &&
          o.closeDate &&
          ym_(
            o.closeDate
          ) ===
          thisMonth
      );


  /*
   * 전체 Open Pipeline
   */
  const openPipelineAmount =
    openOpps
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


  /*
   * 전체 가중 Pipeline
   */
  const weightedOpenPipeline =
    openOpps
      .reduce(
        (
          sum,
          o
        ) => {

          const probability =
            STAGE_PROB[
              o.stage
            ] ||
            0;


          return (
            sum +
            Math.round(
              num_(
                o.expectedAmount
              ) *
              probability /
              100
            )
          );

        },
        0
      );


  /*
   * 예상 계약일 미입력
   */
  const missingExpectedCloseDateCount =
    openOpps
      .filter(
        o =>
          !o.expectedCloseDate
      )
      .length;


  /*
   * 올해 안에 계약 예정인
   * 가중 Pipeline
   */
  const weightedPipelineThisYear =
    openOpps
      .filter(
        o => {

          if (
            !o.expectedCloseDate
          ) {
            return false;
          }


          const d =
            new Date(
              o.expectedCloseDate
            );


          if (
            isNaN(
              d.getTime()
            )
          ) {
            return false;
          }


          return (
            Utilities.formatDate(
              d,
              CFG.TZ,
              'yyyy'
            ) ===
            thisYear
          );

        }
      )
      .reduce(
        (
          sum,
          o
        ) => {

          const probability =
            STAGE_PROB[
              o.stage
            ] ||
            0;


          return (
            sum +
            Math.round(
              num_(
                o.expectedAmount
              ) *
              probability /
              100
            )
          );

        },
        0
      );


  /* ==========================================================
   * Pipeline Stage
   * ========================================================== */

  const pipeline =
    CODES.OPP_STAGE
      .slice(
        0,
        7
      )
      .map(
        stage => {

          const items =
            opps
              .filter(
                o =>
                  o.stage ===
                    stage &&
                  o.result !== false
              );


          return {

            stage:
              stage,

            count:
              items.length,

            amount:
              items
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
                )

          };

        }
      );


  /* ==========================================================
   * 주요 진행 영업건 TOP 5
   * ========================================================== */

  const topOpenDeals =
    openOpps
      .map(
        o => {

          const account =
            accountById[
              o.accountId
            ] ||
            {};


          const probability =
            STAGE_PROB[
              o.stage
            ] ||
            0;


          return {

            opportunityId:
              o.opportunityId,

            accountName:
              account.accountName ||
              '-',

            name:
              o.name ||
              '',

            stage:
              o.stage,

            expectedAmount:
              num_(
                o.expectedAmount
              ),

            probability:
              probability,

            weightedAmount:
              Math.round(
                num_(
                  o.expectedAmount
                ) *
                probability /
                100
              ),

            expectedCloseDate:
              o.expectedCloseDate
                ? ymd_(
                    o.expectedCloseDate
                  )
                : ''

          };

        }
      )
      .sort(
        (
          a,
          b
        ) =>
          b.expectedAmount -
          a.expectedAmount
      )
      .slice(
        0,
        5
      );


  /* ==========================================================
   * 최근 6개월 계약 추이
   * ========================================================== */

  const wonTrend =
    [];


  for (
    let i = 5;
    i >= 0;
    i--
  ) {

    const d =
      new Date();


    d.setMonth(
      d.getMonth() -
      i
    );


    const month =
      ym_(d);


    wonTrend.push({

      month:
        month,

      count:
        opps
          .filter(
            o =>
              o.result ===
                true &&
              o.closeDate &&
              ym_(
                o.closeDate
              ) ===
                month
          )
          .length

    });

  }


  /* ==========================================================
   * Source Conversion
   * ========================================================== */

  const bySource =
    CODES.SOURCE
      .map(
        source => {

          const rows =
            leads
              .filter(
                l =>
                  l.source ===
                  source
              );


          const won =
            rows
              .filter(
                l =>
                  l.status ===
                  '계약완료'
              )
              .length;


          return {

            source:
              source,

            inquiry:
              rows.length,

            won:
              won,

            rate:
              rows.length
                ? +(
                    won /
                    rows.length *
                    100
                  )
                  .toFixed(1)
                : 0

          };

        }
      );


  /* ==========================================================
   * 실패사유
   * ========================================================== */

  const lostMap =
    {};


  leads
    .filter(
      l =>
        l.status ===
        '실패'
    )
    .forEach(
      l => {

        const reason =
          l.lostReason ||
          '기타';


        lostMap[
          reason
        ] =
          (
            lostMap[
              reason
            ] ||
            0
          ) +
          1;

      }
    );


  /* ==========================================================
   * Sales
   * ========================================================== */

  const sales =
    getSalesSummary({
      year:
        Number(
          thisYear
        )
    });


  /* ==========================================================
   * Finance
   * ========================================================== */

  const target =
    num_(
      DASHBOARD_MOCK
        .annualSalesTarget
    );


  const cost =
    num_(
      DASHBOARD_MOCK
        .ytdCost
    );


  const operatingProfit =
    sales.yearTotal -
    cost;


  const achievementRate =
    target
      ? +(
          sales.yearTotal /
          target *
          100
        )
        .toFixed(1)
      : 0;


  const operatingMargin =
    sales.yearTotal
      ? +(
          operatingProfit /
          sales.yearTotal *
          100
        )
        .toFixed(1)
      : 0;


  const remainingTarget =
    target -
    sales.yearTotal;


  const forecastSales =
    sales.yearTotal +
    weightedPipelineThisYear;


  const forecastAchievementRate =
    target
      ? +(
          forecastSales /
          target *
          100
        )
        .toFixed(1)
      : 0;


  const forecastGap =
    target -
    forecastSales;


  const elapsedRate =
    annualElapsedRate_();


  const paceGap =
    +(
      achievementRate -
      elapsedRate
    )
    .toFixed(1);


  /* ==========================================================
   * Win rate
   * ========================================================== */

  const closedWon =
    leads
      .filter(
        l =>
          l.status ===
          '계약완료'
      )
      .length;


  const closedLost =
    leads
      .filter(
        l =>
          l.status ===
          '실패'
      )
      .length;


  return {

    finance: {

      year:
        Number(
          thisYear
        ),

      target:
        target,

      cost:
        cost,

      operatingProfit:
        operatingProfit,

      operatingMargin:
        operatingMargin,

      achievementRate:
        achievementRate,

      remainingTarget:
        remainingTarget,

      elapsedRate:
        elapsedRate,

      paceGap:
        paceGap,

      openPipelineAmount:
        openPipelineAmount,

      weightedOpenPipeline:
        weightedOpenPipeline,

      weightedPipelineThisYear:
        weightedPipelineThisYear,

      forecastSales:
        forecastSales,

      forecastAchievementRate:
        forecastAchievementRate,

      forecastGap:
        forecastGap,

      missingExpectedCloseDateCount:
        missingExpectedCloseDateCount,

      previousMonthSamePeriodTotal:
        sales.previousMonthSamePeriodTotal,

      monthChangeRate:
        sales.monthChangeRate,

      isMockTarget:
        true,

      isMockCost:
        true

    },


    kpi: {

      newLeads:
        newLeads,

      openOpps:
        openOpps.length,

      wonCount:
        wonThisMonth.length,

      expectedAmount:
        weightedOpenPipeline,

      monthSales:
        sales.monthTotal,

      yearSales:
        sales.yearTotal,

      winRate:
        (
          closedWon +
          closedLost
        )
          ? +(
              closedWon /
              (
                closedWon +
                closedLost
              ) *
              100
            )
            .toFixed(1)
          : 0

    },


    pipeline:
      pipeline,


    topOpenDeals:
      topOpenDeals,


    wonTrend:
      wonTrend,


    bySource:
      bySource,


    lostReasons:
      Object.keys(
        lostMap
      )
      .map(
        k => ({
          reason:
            k,

          count:
            lostMap[k]
        })
      )
      .sort(
        (
          a,
          b
        ) =>
          b.count -
          a.count
      ),


    salesByType:
      sales.byType,


    salesByMonth:
      sales.yearByMonth,


    salesByProduct:
      sales.byProduct,


    topSalesAccounts:
      sales.topAccountsYear,


    recentLeads:
      listLeads({})
        .slice(
          0,
          6
        ),


    followUps:
      getFollowUps(
        mine
          ? 'me'
          : 'all'
      )
      .slice(
        0,
        8
      ),


    staleLeads:
      getStaleLeads(1)
        .slice(
          0,
          5
        ),


    endingSoon:
      listContracts({
        operationStatus:
          '운영중'
      })
      .filter(
        c =>
          c.daysToEnd !==
            null &&
          c.daysToEnd <=
            90 &&
          c.daysToEnd >=
            0
      )
      .sort(
        (
          a,
          b
        ) =>
          a.daysToEnd -
          b.daysToEnd
      )
      .slice(
        0,
        5
      ),


    recentActivities:
      listActivities({
        limit:
          6
      })

  };
}


/* ============================================================
 * 전환 분석
 * ============================================================ */

function getConversionReport() {

  const leads =
    readAll_('LEADS');


  const opps =
    readAll_('OPPORTUNITIES');


  const quotes =
    readAll_('QUOTES');


  const months =
    [];


  for (
    let i = 5;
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

      inquiry:
        leads
          .filter(
            l =>
              ym_(
                l.inquiryDate
              ) ===
              k
          )
          .length,

      quote:
        quotes
          .filter(
            q =>
              ym_(
                q.quoteDate
              ) ===
              k
          )
          .length,

      won:
        opps
          .filter(
            o =>
              o.result ===
                true &&
              o.closeDate &&
              ym_(
                o.closeDate
              ) ===
                k
          )
          .length

    });

  }


  const products =
    {};


  leads.forEach(
    l => {

      const p =
        l.product ||
        '미지정';


      products[p] =
        products[p] ||
        {
          product:
            p,

          inquiry:
            0,

          quote:
            0,

          won:
            0
        };


      products[p]
        .inquiry++;

    }
  );


  opps.forEach(
    o => {

      const p =
        o.product ||
        '미지정';


      products[p] =
        products[p] ||
        {
          product:
            p,

          inquiry:
            0,

          quote:
            0,

          won:
            0
        };


      if (
        o.result ===
        true
      ) {

        products[p]
          .won++;

      }

    }
  );


  quotes.forEach(
    q => {

      const o =
        opps
          .find(
            x =>
              x.opportunityId ===
              q.opportunityId
          );


      const p =
        (
          o &&
          o.product
        ) ||
        '미지정';


      products[p] =
        products[p] ||
        {
          product:
            p,

          inquiry:
            0,

          quote:
            0,

          won:
            0
        };


      products[p]
        .quote++;

    }
  );


  const leadById =
    {};


  leads.forEach(
    l => {

      leadById[
        l.leadId
      ] = l;

    }
  );


  const durations =
    opps
      .filter(
        o =>
          o.result ===
            true &&
          o.leadId &&
          o.closeDate
      )
      .map(
        o => {

          const l =
            leadById[
              o.leadId
            ];


          return l
            ? daysBetween_(
                new Date(
                  l.inquiryDate
                ),
                new Date(
                  o.closeDate
                )
              )
            : null;

        }
      )
      .filter(
        x =>
          x !==
            null &&
          x >=
            0
      );


  const avgDays =
    durations.length
      ? Math.round(
          durations
            .reduce(
              (
                a,
                b
              ) =>
                a +
                b,
              0
            ) /
          durations.length
        )
      : 0;


  const wonCount =
    opps
      .filter(
        o =>
          o.result ===
          true
      )
      .length;


  return {

    months:
      months,

    products:
      Object.keys(
        products
      )
      .map(
        k =>
          products[k]
      ),

    avgDays:
      avgDays,

    quoteToWin:
      quotes.length
        ? +(
            wonCount /
            quotes.length *
            100
          )
          .toFixed(1)
        : 0,

    leadToWin:
      leads.length
        ? +(
            wonCount /
            leads.length *
            100
          )
          .toFixed(1)
        : 0

  };
}