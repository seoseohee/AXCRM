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
    return { oppName: o.name || '', accountName: a.accountName || '', accountId: a.accountId || '' };
  };

  let rows = readAll_('CONTRACTS').sort((a, b) => new Date(b.contractDate) - new Date(a.contractDate));
  if (filter.operationStatus) rows = rows.filter(r => r.operationStatus === filter.operationStatus);
  if (filter.status) rows = rows.filter(r => r.status === filter.status);

  return rows.map(c => {
    const p = plain_(c);
    const i = info(c.opportunityId);
    p.accountName = i.accountName;
    p.accountId = i.accountId;
    p.opportunityName = i.oppName;
    p.daysToEnd = c.endDate ? daysBetween_(today_(), new Date(c.endDate)) : null;
    return p;
  });
}

function contractCounts() {
  const rows = readAll_('CONTRACTS');
  const c = { 전체: rows.length, 운영예정: 0, 운영중: 0, 운영종료: 0 };
  rows.forEach(r => { if (c[r.operationStatus] !== undefined) c[r.operationStatus]++; });
  return c;
}

/**
 * 계약 등록. 영업건을 계약완료로 옮기고 매출 데이터를 만든다.
 */
function createContract(data) {
  required_(data, ['opportunityId', 'contractDate', 'contractAmount']);
  const opp = findById_('OPPORTUNITIES', data.opportunityId);
  if (!opp) throw new Error('영업건을 찾을 수 없습니다.');
  if (readAll_('CONTRACTS').filter(c => c.opportunityId === data.opportunityId).length) {
    throw new Error('이미 계약이 등록된 영업건입니다.');
  }

  const amount = num_(data.contractAmount);
  const vat = data.vat !== undefined && data.vat !== '' ? num_(data.vat) : Math.round(amount * CFG.VAT_RATE);
  const seq = readAll_('CONTRACTS').length + 1;

  const ctr = insert_('CONTRACTS', {
    opportunityId: data.opportunityId,
    contractNumber: data.contractNumber || ('C' + Utilities.formatDate(new Date(), CFG.TZ, 'yyyy') + '-' + String(seq).padStart(4, '0')),
    contractDate: new Date(data.contractDate),
    contractAmount: amount,
    vat: vat,
    totalAmount: amount + vat,
    startDate: data.startDate ? new Date(data.startDate) : '',
    endDate: data.endDate ? new Date(data.endDate) : '',
    status: '계약완료',
    operationStatus: '운영예정',
    operationManager: data.operationManager || '',
    userCount: num_(data.userCount),
    service: data.service || opp.product || '',
    driveUrl: data.driveUrl || '',
    note: data.note || ''
  });

  // 영업건 계약완료 처리
  changeStage(data.opportunityId, '계약완료', { finalAmount: amount, closeDate: data.contractDate });
  update_('OPPORTUNITIES', data.opportunityId, {
    startDate: ctr.startDate, endDate: ctr.endDate
  });

  // 매출 생성 (기획서 22항 — 원천은 계약)
  insert_('SALES', {
    contractId: ctr.contractId,
    accountId: opp.accountId,
    salesDate: new Date(data.contractDate),
    amount: amount,
    note: opp.name
  });

  // 고객사 상태를 기존고객으로
  update_('ACCOUNTS', opp.accountId, { customerStatus: '기존', lastContactDate: new Date() });

  return plain_(ctr);
}

function updateContract(contractId, patch) {
  ['contractAmount', 'vat', 'userCount'].forEach(k => { if (patch[k] !== undefined) patch[k] = num_(patch[k]); });
  if (patch.contractAmount !== undefined) {
    const vat = patch.vat !== undefined ? patch.vat : Math.round(patch.contractAmount * CFG.VAT_RATE);
    patch.vat = vat;
    patch.totalAmount = patch.contractAmount + vat;
    // 매출도 함께 갱신
    const sale = readAll_('SALES').filter(s => s.contractId === contractId)[0];
    if (sale) update_('SALES', sale.salesId, { amount: patch.contractAmount });
  }
  return plain_(update_('CONTRACTS', contractId, patch));
}

/** 운영 정보 입력 (계약 이후에 확정되는 값) */
function updateOperation(contractId, data) {
  const patch = {
    operationManager: data.operationManager || '',
    userCount: num_(data.userCount),
    service: data.service || '',
    note: data.note || ''
  };
  if (data.startDate) patch.startDate = new Date(data.startDate);
  if (data.endDate) patch.endDate = new Date(data.endDate);
  if (data.operationStatus) patch.operationStatus = data.operationStatus;
  return plain_(update_('CONTRACTS', contractId, patch));
}

/**
 * 운영 상태 자동 갱신 — 하루 1회 트리거 권장.
 * 시작일이 지나면 운영중, 종료일이 지나면 운영종료로 바꾼다.
 */
function refreshOperationStatus() {
  const now = today_();
  let n = 0;
  readAll_('CONTRACTS').forEach(c => {
    if (c.status !== '계약완료') return;
    let next = c.operationStatus;
    if (c.startDate && new Date(c.startDate) <= now) next = '운영중';
    if (c.endDate && new Date(c.endDate) < now) next = '운영종료';
    if (next !== c.operationStatus) {
      update_('CONTRACTS', c.contractId, { operationStatus: next });
      if (next === '운영종료') update_('OPPORTUNITIES', c.opportunityId, { stage: '종료' });
      else if (next === '운영중') update_('OPPORTUNITIES', c.opportunityId, { stage: '운영' });
      n++;
    }
  });
  return n;
}

/* ---------- 매출 집계 (기획서 20~22항) ---------- */

function getSalesSummary(opt) {
  opt = opt || {};
  const sales = readAll_('SALES');
  const accounts = readAll_('ACCOUNTS');
  const accOf = id => accounts.filter(a => a.accountId === id)[0] || {};

  const thisMonth = ym_(new Date());
  const thisYear = String(new Date().getFullYear());

  let monthTotal = 0, yearTotal = 0, allTotal = 0;
  const byType = {}, byAccount = {}, byMonth = {};

  sales.forEach(s => {
    const amt = num_(s.amount);
    const m = ym_(s.salesDate), y = String(new Date(s.salesDate).getFullYear());
    allTotal += amt;
    if (y === thisYear) yearTotal += amt;
    if (m === thisMonth) monthTotal += amt;

    const acc = accOf(s.accountId);
    const t = acc.accountType || '기타';
    byType[t] = (byType[t] || 0) + amt;
    const key = acc.accountName || s.accountId;
    byAccount[key] = (byAccount[key] || 0) + amt;
    byMonth[m] = (byMonth[m] || 0) + amt;
  });

  // 최근 12개월
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(); d.setMonth(d.getMonth() - i);
    const k = ym_(d);
    months.push({ month: k, amount: byMonth[k] || 0 });
  }

  const topAccounts = Object.keys(byAccount)
    .map(k => ({ accountName: k, amount: byAccount[k] }))
    .sort((a, b) => b.amount - a.amount).slice(0, 10);

  // 이번달 계약 예정 금액 (계약협의 단계)
  const expected = readAll_('OPPORTUNITIES')
    .filter(o => o.stage === '계약협의' && o.result !== false)
    .reduce((s, o) => s + num_(o.expectedAmount), 0);

  return {
    monthTotal: monthTotal, yearTotal: yearTotal, allTotal: allTotal,
    expectedThisMonth: expected,
    byType: Object.keys(byType).map(k => ({ type: k, amount: byType[k] })).sort((a, b) => b.amount - a.amount),
    byMonth: months,
    topAccounts: topAccounts
  };
}
