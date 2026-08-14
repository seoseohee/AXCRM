/**
 * DashboardService.gs
 * 대시보드 집계 — 기획서 5항 / 21항
 */

/** 화면 진입 시 한 번에 받아가는 데이터 */
function getBootstrap() {
  return {
    user: currentUser_(),
    codes: CODES,
    stageProb: STAGE_PROB,
    users: plain_(readAll_('USERS').filter(u => u.active === true))
      .map(u => ({ userId: u.userId, name: u.name, email: u.email, role: u.role })),
    products: plain_(readAll_('PRODUCTS').filter(p => p.active === true))
  };
}

function getDashboard(scope) {
  const me = currentUser_();
  const mine = scope === 'me';

  const leads = readAll_('LEADS').filter(l => !mine || l.ownerId === me.userId);
  const opps  = readAll_('OPPORTUNITIES').filter(o => !mine || o.ownerId === me.userId);
  const contracts = readAll_('CONTRACTS');
  const thisMonth = ym_(new Date());

  // KPI
  const newLeads = leads.filter(l => ym_(l.inquiryDate) === thisMonth).length;
  const openOpps = opps.filter(o => WON_STAGES.indexOf(o.stage) < 0 && o.result !== false);
  const wonThisMonth = opps.filter(o => o.result === true && ym_(o.closeDate) === thisMonth);
  const expectedAmount = openOpps.reduce((s, o) =>
    s + Math.round(num_(o.expectedAmount) * (STAGE_PROB[o.stage] || 0) / 100), 0);

  // Pipeline
  const pipeline = CODES.OPP_STAGE.slice(0, 7).map(stage => {
    const items = opps.filter(o => o.stage === stage && o.result !== false);
    return { stage: stage, count: items.length, amount: items.reduce((s, o) => s + num_(o.expectedAmount), 0) };
  });

  // 유입경로별 전환 (기획서 21항)
  const bySource = CODES.SOURCE.map(src => {
    const l = leads.filter(x => x.source === src);
    const won = l.filter(x => x.status === '계약완료').length;
    return { source: src, inquiry: l.length, won: won, rate: l.length ? +(won / l.length * 100).toFixed(1) : 0 };
  });

  // 실패 사유
  const lostMap = {};
  leads.filter(l => l.status === '실패').forEach(l => {
    const r = l.lostReason || '기타';
    lostMap[r] = (lostMap[r] || 0) + 1;
  });

  // 고객유형별 매출
  const sales = getSalesSummary();

  // 종결 기준 수주율
  const closedWon = leads.filter(l => l.status === '계약완료').length;
  const closedLost = leads.filter(l => l.status === '실패').length;

  return {
    kpi: {
      newLeads: newLeads,
      openOpps: openOpps.length,
      wonCount: wonThisMonth.length,
      expectedAmount: expectedAmount,
      monthSales: sales.monthTotal,
      yearSales: sales.yearTotal,
      winRate: (closedWon + closedLost) ? +(closedWon / (closedWon + closedLost) * 100).toFixed(1) : 0
    },
    pipeline: pipeline,
    bySource: bySource,
    lostReasons: Object.keys(lostMap).map(k => ({ reason: k, count: lostMap[k] })).sort((a, b) => b.count - a.count),
    salesByType: sales.byType,
    recentLeads: listLeads({}).slice(0, 6),
    followUps: getFollowUps(mine ? 'me' : 'all').slice(0, 8),
    staleLeads: getStaleLeads(1).slice(0, 5),
    endingSoon: listContracts({ operationStatus: '운영중' })
      .filter(c => c.daysToEnd !== null && c.daysToEnd <= 90 && c.daysToEnd >= 0)
      .sort((a, b) => a.daysToEnd - b.daysToEnd).slice(0, 5),
    recentActivities: listActivities({ limit: 6 })
  };
}

/** 전환 분석 탭 */
function getConversionReport() {
  const leads = readAll_('LEADS');
  const opps = readAll_('OPPORTUNITIES');
  const quotes = readAll_('QUOTES');

  // 월별 문의/견적/계약
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(); d.setMonth(d.getMonth() - i);
    const k = ym_(d);
    months.push({
      month: k,
      inquiry: leads.filter(l => ym_(l.inquiryDate) === k).length,
      quote: quotes.filter(q => ym_(q.quoteDate) === k).length,
      won: opps.filter(o => o.result === true && ym_(o.closeDate) === k).length
    });
  }

  // 제품별
  const products = {};
  leads.forEach(l => {
    const p = l.product || '미지정';
    products[p] = products[p] || { product: p, inquiry: 0, quote: 0, won: 0 };
    products[p].inquiry++;
  });
  opps.forEach(o => {
    const p = o.product || '미지정';
    products[p] = products[p] || { product: p, inquiry: 0, quote: 0, won: 0 };
    if (o.result === true) products[p].won++;
  });
  quotes.forEach(q => {
    const o = opps.filter(x => x.opportunityId === q.opportunityId)[0];
    const p = (o && o.product) || '미지정';
    products[p] = products[p] || { product: p, inquiry: 0, quote: 0, won: 0 };
    products[p].quote++;
  });

  // 평균 소요일 (문의 → 계약)
  const durations = opps.filter(o => o.result === true && o.leadId && o.closeDate).map(o => {
    const l = findById_('LEADS', o.leadId);
    return l ? daysBetween_(new Date(l.inquiryDate), new Date(o.closeDate)) : null;
  }).filter(x => x !== null && x >= 0);
  const avgDays = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

  const wonCount = opps.filter(o => o.result === true).length;
  return {
    months: months,
    products: Object.keys(products).map(k => products[k]),
    avgDays: avgDays,
    quoteToWin: quotes.length ? +(wonCount / quotes.length * 100).toFixed(1) : 0,
    leadToWin: leads.length ? +(wonCount / leads.length * 100).toFixed(1) : 0
  };
}
