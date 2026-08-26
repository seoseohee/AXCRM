/**
 * OpportunityService.gs
 * 영업건(Opportunity) · Pipeline — 기획서 13~15항
 */

/* ============================================================
 * Next Action
 * ============================================================ */

function isSystemOpportunityActivity_(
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


function opportunityActionMeta_(
  opp,
  allActivities
) {

  const acts =
    (allActivities || [])
      .filter(
        a =>
          a.opportunityId ===
            opp.opportunityId ||
          (
            opp.leadId &&
            a.leadId ===
              opp.leadId
          )
      )
      .sort(
        (a, b) =>
          new Date(b.activityDate) -
          new Date(a.activityDate)
      );


  const humanActs =
    acts.filter(
      a =>
        !isSystemOpportunityActivity_(a)
    );


  const latest =
    humanActs[0] ||
    null;


  const closed =
    opp.result === true ||
    opp.result === false ||
    WON_STAGES.indexOf(
      opp.stage
    ) >= 0;


  if (!latest) {

    return {

      actionState:
        closed
          ? 'complete'
          : 'none',

      actionLabel:
        closed
          ? '영업 완료'
          : '활동 없음',

      nextActionDate:
        '',

      lastActivityDate:
        '',

      lastActivityType:
        '',

      lastActivityContent:
        ''

    };

  }


  const lastActivityDate =
    latest.activityDate
      ? ymd_(latest.activityDate)
      : '';


  if (
    closed &&
    !latest.nextActionDate
  ) {

    return {

      actionState:
        'complete',

      actionLabel:
        '영업 완료',

      nextActionDate:
        '',

      lastActivityDate:
        lastActivityDate,

      lastActivityType:
        latest.activityType || '',

      lastActivityContent:
        latest.content || ''

    };

  }


  if (
    !latest.nextActionDate
  ) {

    const staleDays =
      latest.activityDate
        ? daysBetween_(
            new Date(
              latest.activityDate
            ),
            today_()
          )
        : null;


    return {

      actionState:
        'none',

      actionLabel:
        staleDays > 0
          ? '다음 액션 없음 · ' +
            staleDays +
            '일 정체'
          : '다음 액션 없음',

      nextActionDate:
        '',

      lastActivityDate:
        lastActivityDate,

      lastActivityType:
        latest.activityType || '',

      lastActivityContent:
        latest.content || ''

    };

  }


  const due =
    new Date(
      latest.nextActionDate
    );


  const delta =
    daysBetween_(
      today_(),
      due
    );


  let state =
    'scheduled';


  let label =
    'D-' +
    delta;


  if (
    delta < 0
  ) {

    state =
      'overdue';

    label =
      Math.abs(delta) +
      '일 지연';

  } else if (
    delta === 0
  ) {

    state =
      'today';

    label =
      '오늘 액션';

  } else if (
    delta === 1
  ) {

    label =
      '내일';

  }


  return {

    actionState:
      state,

    actionLabel:
      label,

    nextActionDate:
      ymd_(due),

    lastActivityDate:
      lastActivityDate,

    lastActivityType:
      latest.activityType || '',

    lastActivityContent:
      latest.content || ''

  };
}


function opportunityActionRank_(
  o
) {

  const rank = {
    overdue: 0,
    today: 1,
    none: 2,
    scheduled: 3,
    complete: 4
  };


  return rank[
    o.actionState
  ] !== undefined
    ? rank[
        o.actionState
      ]
    : 9;
}

function listOpportunities(
  filter
) {

  filter =
    filter ||
    {};


  const users =
    readAll_(
      'USERS'
    );


  const accounts =
    readAll_(
      'ACCOUNTS'
    );


  const activities =
    readAll_(
      'ACTIVITIES'
    );


  const tasks =
    readAll_(
      'TASKS'
    );


  const nameOf =
    id =>
      (
        users.find(
          u =>
            u.userId === id
        ) ||
        {}
      ).name ||
      '';


  const accOf =
    id =>
      (
        accounts.find(
          a =>
            a.accountId === id
        ) ||
        {}
      ).accountName ||
      '';


  let rows =
    readAll_(
      'OPPORTUNITIES'
    );


  if (filter.stage) {
    rows =
      rows.filter(
        r =>
          r.stage === filter.stage
      );
  }


  if (filter.ownerId) {
    rows =
      rows.filter(
        r =>
          r.ownerId === filter.ownerId
      );
  }


  if (filter.product) {
    rows =
      rows.filter(
        r =>
          r.product === filter.product
      );
  }


  if (filter.accountId) {
    rows =
      rows.filter(
        r =>
          r.accountId === filter.accountId
      );
  }


  if (filter.openOnly) {

    rows =
      rows.filter(
        r =>
          WON_STAGES.indexOf(
            r.stage
          ) < 0 &&
          r.result !== false
      );

  }


  return rows
    .map(o => {

      const p =
        plain_(o);


      p.accountName =
        accOf(
          o.accountId
        );


      p.ownerName =
        nameOf(
          o.ownerId
        );


      p.probability =
        STAGE_PROB[
          o.stage
        ] ||
        0;


      p.weightedAmount =
        Math.round(
          num_(
            o.expectedAmount
          ) *
          p.probability /
          100
        );


      Object.assign(
        p,
        workflowOpportunityActionMeta_(
          o,
          activities,
          tasks
        )
      );


      return p;

    })
    .sort(
      (a, b) =>
        num_(
          b.expectedAmount
        ) -
        num_(
          a.expectedAmount
        )
    );
}

/** Kanban용 — 단계별로 묶어서 반환 */
function getPipeline(
  filter
) {

  const rows =
    listOpportunities(
      Object.assign(
        {},
        filter
      )
    );


  /*
   * Pipeline은 계약완료까지.
   * 운영 / 종료는 계약·운영 탭에서 관리.
   */
  const stages =
    CODES.OPP_STAGE
      .slice(
        0,
        7
      );


  return stages.map(stage => {

    const items =
      rows
        .filter(
          r =>
            r.stage === stage &&
            r.result !== false
        )
        .sort(
          (a, b) => {

            const rank =
              opportunityActionRank_(a) -
              opportunityActionRank_(b);


            if (rank !== 0) {
              return rank;
            }


            if (
              a.nextActionDate &&
              b.nextActionDate
            ) {

              const dateDiff =
                String(
                  a.nextActionDate
                )
                  .localeCompare(
                    String(
                      b.nextActionDate
                    )
                  );


              if (dateDiff !== 0) {
                return dateDiff;
              }

            }


            return (
              num_(
                b.expectedAmount
              ) -
              num_(
                a.expectedAmount
              )
            );

          }
        );


    return {

      stage:
        stage,

      count:
        items.length,

      amount:
        items.reduce(
          (sum, r) =>
            sum +
            num_(
              r.expectedAmount
            ),
          0
        ),

      items:
        items.slice(
          0,
          20
        )

    };

  });
}

function getOpportunity(
  opportunityId
) {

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


  const quotes =
    readAll_(
      'QUOTES'
    )
      .filter(
        q =>
          q.opportunityId ===
          opportunityId
      )
      .sort(
        (a, b) =>
          new Date(b.quoteDate) -
          new Date(a.quoteDate)
      );


  const contract =
    readAll_(
      'CONTRACTS'
    )
      .find(
        c =>
          c.opportunityId ===
          opportunityId
      ) ||
    null;


  const allActivities =
    readAll_(
      'ACTIVITIES'
    );


  /*
   * Opportunity 이후 Activity뿐 아니라
   * 같은 Lead의 전환 전 Activity까지 포함.
   */
  const acts =
    allActivities
      .filter(
        a =>
          a.opportunityId ===
            opportunityId ||
          (
            opp.leadId &&
            a.leadId ===
              opp.leadId
          )
      )
      .sort(
        (a, b) =>
          new Date(b.activityDate) -
          new Date(a.activityDate)
      );


  return {

    opportunity:
      plain_(opp),

    account:
      opp.accountId
        ? plain_(
            findById_(
              'ACCOUNTS',
              opp.accountId
            )
          )
        : null,

    contact:
      opp.contactId
        ? plain_(
            findById_(
              'CONTACTS',
              opp.contactId
            )
          )
        : null,

    lead:
      opp.leadId
        ? plain_(
            findById_(
              'LEADS',
              opp.leadId
            )
          )
        : null,

    quotes:
      plain_(quotes),

    contract:
      contract
        ? plain_(contract)
        : null,

    activities:
      plain_(acts),

    probability:
      STAGE_PROB[
        opp.stage
      ] ||
      0,

    action:
      workflowOpportunityActionMeta_(
        opp,
        allActivities,
        readAll_('TASKS')
      )

  };
}

function createOpportunity(data) {
  required_(data, ['accountId', 'name']);
  return plain_(insert_('OPPORTUNITIES', {
    accountId: data.accountId,
    contactId: data.contactId || '',
    leadId: data.leadId || '',
    name: data.name,
    product: data.product || '',
    stage: data.stage || '신규문의',
    ownerId: data.ownerId || currentUser_().userId,
    expectedAmount: num_(data.expectedAmount),
    expectedCloseDate: data.expectedCloseDate || '',
    memo: data.memo || ''
  }));
}

function updateOpportunity(opportunityId, patch) {
  if (patch.expectedAmount !== undefined) patch.expectedAmount = num_(patch.expectedAmount);
  if (patch.finalAmount !== undefined) patch.finalAmount = num_(patch.finalAmount);
  return plain_(update_('OPPORTUNITIES', opportunityId, patch));
}

/**
 * 단계 변경. 변경 이력은 활동으로 자동 기록한다.
 * 계약완료로 옮기면 최종 계약금액과 실제 계약일이 필요하다.
 */
function changeStage(opportunityId, stage, opt) {
  opt = opt || {};
  if (CODES.OPP_STAGE.indexOf(stage) < 0) throw new Error('알 수 없는 영업단계: ' + stage);
  const opp = findById_('OPPORTUNITIES', opportunityId);
  const before = opp.stage;
  const patch = { stage: stage };

  if (stage === '계약완료') {
    if (!opt.finalAmount) throw new Error('최종 계약금액을 입력해 주세요.');
    patch.finalAmount = num_(opt.finalAmount);
    patch.closeDate = opt.closeDate ? new Date(opt.closeDate) : new Date();
    patch.result = true;
  }
  update_('OPPORTUNITIES', opportunityId, patch);

  // 연결된 문의 상태도 맞춰준다
  if (opp.leadId) {
    const map = { '초기연락':'초기연락','상담':'상담','소개/옵션안내':'소개/옵션안내','견적':'견적',
                  '계약협의':'계약협의','계약완료':'계약완료' };
    if (map[stage]) update_('LEADS', opp.leadId, { status: map[stage] });
  }

  insert_('ACTIVITIES', {
    accountId: opp.accountId, opportunityId: opportunityId, leadId: opp.leadId || '',
    activityDate: new Date(), activityType: '기타', result: '기타',
    content: '영업단계 변경: ' + before + ' → ' + stage,
    ownerId: currentUser_().userId
  });

  return plain_(findById_('OPPORTUNITIES', opportunityId));
}

/** 실패 처리 */
function loseOpportunity(opportunityId, lostReason) {
  if (!lostReason) throw new Error('실패 사유를 선택해 주세요.');
  const opp = update_('OPPORTUNITIES', opportunityId, { result: false, lostReason: lostReason, closeDate: new Date() });
  if (opp.leadId) update_('LEADS', opp.leadId, { status: '실패', lostReason: lostReason });
  insert_('ACTIVITIES', {
    accountId: opp.accountId, opportunityId: opportunityId, activityDate: new Date(),
    activityType: '기타', result: '기타', content: '영업 실패 처리 (' + lostReason + ')',
    ownerId: currentUser_().userId
  });
  return plain_(opp);
}

/* ============================================================
 * 계약 전 파이프라인 병목 현황 (관리자/영업 공용)
 * ownerId='' → 전사, ownerId 지정 → 해당 담당자.
 * 각 단계별 건수 · 가중예상금액 · '정체'(다음 액션 없음/지연) 건수를 집계한다.
 * 정체 = actionState 가 'none'(다음 할 일 없음) 또는 'overdue'(지연).
 * ============================================================ */
function getPipelineHealth(ownerId) {
  const filter = { openOnly: true };
  if (ownerId) filter.ownerId = ownerId;

  // listOpportunities 가 이미 stage · expectedAmount · weightedAmount · actionState 를 계산해 준다.
  const rows = listOpportunities(filter);

  // 계약 전 단계만 (신규문의 ~ 계약협의). 계약완료/운영/종료는 openOnly 로 이미 제외됨.
  const preStages = CODES.OPP_STAGE.slice(0, 6);

  const stat = {};
  preStages.forEach(s => {
    stat[s] = { stage: s, count: 0, expectedAmount: 0, weightedAmount: 0, stuck: 0 };
  });

  let tCount = 0, tExp = 0, tW = 0, tStuck = 0;

  rows.forEach(o => {
    const st = stat[o.stage];
    if (!st) return;
    const stuck = (o.actionState === 'none' || o.actionState === 'overdue');
    st.count++;                        tCount++;
    st.expectedAmount += num_(o.expectedAmount); tExp += num_(o.expectedAmount);
    st.weightedAmount += num_(o.weightedAmount); tW   += num_(o.weightedAmount);
    if (stuck) { st.stuck++;           tStuck++; }
  });

  return {
    ownerId: ownerId || '',
    stages: preStages.map(s => stat[s]),
    totals: { count: tCount, expectedAmount: tExp, weightedAmount: tW, stuck: tStuck }
  };
}
