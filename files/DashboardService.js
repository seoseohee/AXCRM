/**
 * DashboardService.gs
 * 대시보드 집계 — 기획서 5항 / 21항
 */


/**
 * ============================================================
 * 대시보드 임시 경영 기준값 (MOCK)
 * ============================================================
 *
 * 현재 Google Sheet DB에는
 * 목표 / 비용 컬럼을 추가하지 않는다.
 *
 * UI 검증 단계에서 아래 두 값만
 * 임시 기준값으로 사용한다.
 *
 * annualSalesTarget
 * = 당해년도 연간 매출 목표
 *
 * ytdCost
 * = 당해년도 현재까지 누적 비용
 *
 * UI가 확정되면
 * 이 두 값만 Script Properties로
 * 옮기면 된다.
 */
const DASHBOARD_MOCK = {

  annualSalesTarget:
    200000000,

  ytdCost:
    90000000

};


/**
 * 화면 진입 시
 * 한 번에 받아가는 데이터
 */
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
        readAll_(
          'USERS'
        )
        .filter(
          u =>
            u.active ===
            true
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
        readAll_(
          'PRODUCTS'
        )
        .filter(
          p =>
            p.active ===
            true
        )
      )

  };
}


/**
 * 메인 대시보드
 */
function getDashboard(
  scope
) {

  const me =
    currentUser_();

  const mine =
    scope ===
    'me';


  const leads =
    readAll_(
      'LEADS'
    )
    .filter(
      l =>
        !mine ||
        l.ownerId ===
          me.userId
    );


  const opps =
    readAll_(
      'OPPORTUNITIES'
    )
    .filter(
      o =>
        !mine ||
        o.ownerId ===
          me.userId
    );


  const thisMonth =
    ym_(
      new Date()
    );


  const thisYear =
    Utilities.formatDate(
      new Date(),
      CFG.TZ,
      'yyyy'
    );


  /* ==========================================================
   * 기존 영업 KPI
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
          o.result !==
            false
      );


  const wonThisMonth =
    opps
      .filter(
        o =>
          o.result ===
            true &&
          ym_(
            o.closeDate
          ) ===
            thisMonth
      );


  /*
   * 전체 진행 영업건
   * 가중 예상금액
   */
  const expectedAmount =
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
   * ==========================================================
   * 당해년도 목표 달성 전망용 Pipeline
   * ==========================================================
   *
   * 예상 계약일이
   * 당해년도인 진행 영업건만 포함.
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

          return (
            Utilities.formatDate(
              new Date(
                o.expectedCloseDate
              ),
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
   * Pipeline
   * ========================================================== */

  const pipeline =
    CODES
      .OPP_STAGE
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
                  o.result !==
                    false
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
   * 유입경로별 전환
   * ========================================================== */

  const bySource =
    CODES
      .SOURCE
      .map(
        src => {

          const l =
            leads
              .filter(
                x =>
                  x.source ===
                    src
              );

          const won =
            l
              .filter(
                x =>
                  x.status ===
                    '계약완료'
              )
              .length;

          return {

            source:
              src,

            inquiry:
              l.length,

            won:
              won,

            rate:
              l.length
                ? +(
                    won /
                    l.length *
                    100
                  )
                  .toFixed(
                    1
                  )
                : 0

          };

        }
      );


  /* ==========================================================
   * 실패 사유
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

        const r =
          l.lostReason ||
          '기타';

        lostMap[r] =
          (
            lostMap[r] ||
            0
          ) +
          1;

      }
    );


  /* ==========================================================
   * 실제 매출
   * ========================================================== */

  const sales =
    getSalesSummary({
      year:
        Number(
          thisYear
        )
    });


  /* ==========================================================
   * MOCK 목표 / 비용
   * +
   * 실제 매출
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


  /*
   * 영업이익
   *
   * 현재 단계에서는
   * 실제 매출 - MOCK 누적 비용
   */
  const operatingProfit =
    sales.yearTotal -
    cost;


  /*
   * 목표 달성률
   */
  const achievementRate =
    target
      ? +(
          sales.yearTotal /
          target *
          100
        )
        .toFixed(
          1
        )
      : 0;


  /*
   * 영업이익률
   */
  const operatingMargin =
    sales.yearTotal
      ? +(
          operatingProfit /
          sales.yearTotal *
          100
        )
        .toFixed(
          1
        )
      : 0;


  /*
   * 목표까지 남은 금액
   *
   * 음수면 목표 초과
   */
  const remainingTarget =
    target -
    sales.yearTotal;


  /*
   * 연말 예상 매출
   *
   * 확정매출
   * +
   * 당해년도 가중 Pipeline
   */
  const forecastSales =
    sales.yearTotal +
    weightedPipelineThisYear;


  /*
   * 연말 예상 달성률
   */
  const forecastAchievementRate =
    target
      ? +(
          forecastSales /
          target *
          100
        )
        .toFixed(
          1
        )
      : 0;


  /*
   * 연말 예상 Gap
   *
   * 음수면 목표 초과 예상
   */
  const forecastGap =
    target -
    forecastSales;


  /* ==========================================================
   * 수주율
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

    /*
     * 신규:
     * 매출 중심 경영 KPI
     */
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

      weightedPipelineThisYear:
        weightedPipelineThisYear,

      forecastSales:
        forecastSales,

      forecastAchievementRate:
        forecastAchievementRate,

      forecastGap:
        forecastGap,

      isMockTarget:
        true,

      isMockCost:
        true

    },


    /*
     * 기존 KPI
     */
    kpi: {

      newLeads:
        newLeads,

      openOpps:
        openOpps.length,

      wonCount:
        wonThisMonth.length,

      expectedAmount:
        expectedAmount,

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
            .toFixed(
              1
            )
          : 0

    },


    pipeline:
      pipeline,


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
        (a, b) =>
          b.count -
          a.count
      ),


    /*
     * 기존
     */
    salesByType:
      sales.byType,


    /*
     * 신규:
     * 당해년도 월별 매출
     */
    salesByMonth:
      sales.yearByMonth,


    /*
     * 신규:
     * 제품 / 서비스별 실제 매출
     */
    salesByProduct:
      sales.byProduct,


    /*
     * 필요할 경우
     * 이후 UI에 사용할 수 있음.
     */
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
      getStaleLeads(
        1
      )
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
        (a, b) =>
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
 * 전환 분석 탭
 * ============================================================ */

function getConversionReport() {

  const leads =
    readAll_(
      'LEADS'
    );

  const opps =
    readAll_(
      'OPPORTUNITIES'
    );

  const quotes =
    readAll_(
      'QUOTES'
    );


  /*
   * 월별 문의 / 견적 / 계약
   */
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
              ym_(
                o.closeDate
              ) ===
              k
          )
          .length

    });

  }


  /*
   * 제품별
   */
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
          .filter(
            x =>
              x.opportunityId ===
              q.opportunityId
          )[0];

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


  /*
   * 평균 계약 소요일
   */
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
            findById_(
              'LEADS',
              o.leadId
            );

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
          .toFixed(
            1
          )
        : 0,

    leadToWin:
      leads.length
        ? +(
            wonCount /
            leads.length *
            100
          )
          .toFixed(
            1
          )
        : 0

  };
}