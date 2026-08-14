/**
 * AccountService.gs
 * 고객사(Account) · 담당자(Contact) — 기획서 10~12항
 * 누적 계약금액/매출은 저장하지 않고 계약·매출 데이터에서 집계한다 (기획서 22항).
 */

function listAccounts(filter) {
  filter = filter || {};
  const users = readAll_('USERS');
  const nameOf = id => (users.filter(u => u.userId === id)[0] || {}).name || '';
  const opps = readAll_('OPPORTUNITIES');
  const contracts = readAll_('CONTRACTS');
  const sales = readAll_('SALES');
  const acts = readAll_('ACTIVITIES');

  let rows = readAll_('ACCOUNTS');
  if (filter.customerStatus) rows = rows.filter(r => r.customerStatus === filter.customerStatus);
  if (filter.accountType)    rows = rows.filter(r => r.accountType === filter.accountType);
  if (filter.ownerId)        rows = rows.filter(r => r.ownerId === filter.ownerId);
  if (filter.q) {
    const q = String(filter.q).toLowerCase();
    rows = rows.filter(r => String(r.accountName).toLowerCase().indexOf(q) >= 0);
  }

  return rows.map(a => {
    const myOpps = opps.filter(o => o.accountId === a.accountId);
    const oppIds = myOpps.map(o => o.opportunityId);
    const myCtr = contracts.filter(c => oppIds.indexOf(c.opportunityId) >= 0);
    const lastAct = acts.filter(x => x.accountId === a.accountId)
      .map(x => new Date(x.activityDate)).sort((x, y) => y - x)[0];

    const o = plain_(a);
    o.ownerName = nameOf(a.ownerId);
    o.openOppCount = myOpps.filter(x => WON_STAGES.indexOf(x.stage) < 0 && x.result !== false).length;
    o.contractCount = myCtr.length;
    o.totalContractAmount = myCtr.reduce((s, c) => s + num_(c.contractAmount), 0);
    o.totalSales = sales.filter(s => s.accountId === a.accountId).reduce((s, x) => s + num_(x.amount), 0);
    o.lastContactDate = lastAct ? ymd_(lastAct) : ymd_(a.lastContactDate);
    return o;
  }).sort((a, b) => (b.lastContactDate || '').localeCompare(a.lastContactDate || ''));
}

function accountCounts() {
  const rows = readAll_('ACCOUNTS');
  const c = { 전체: rows.length, 잠재: 0, 기존: 0, 휴면: 0 };
  rows.forEach(r => { if (c[r.customerStatus] !== undefined) c[r.customerStatus]++; });
  return c;
}

/** 고객사 상세 — 담당자 / 영업건 / 계약 / 매출 / 활동 */
function getAccount(accountId) {
  const acc = findById_('ACCOUNTS', accountId);
  if (!acc) throw new Error('고객사를 찾을 수 없습니다.');

  const contacts = readAll_('CONTACTS').filter(c => c.accountId === accountId);
  const opps = readAll_('OPPORTUNITIES').filter(o => o.accountId === accountId);
  const oppIds = opps.map(o => o.opportunityId);
  const contracts = readAll_('CONTRACTS').filter(c => oppIds.indexOf(c.opportunityId) >= 0);
  const sales = readAll_('SALES').filter(s => s.accountId === accountId);
  const leads = readAll_('LEADS').filter(l => l.accountId === accountId);
  const acts = readAll_('ACTIVITIES').filter(a => a.accountId === accountId)
    .sort((a, b) => new Date(b.activityDate) - new Date(a.activityDate));

  // 연도별 매출
  const byYear = {};
  sales.forEach(s => {
    const y = String(new Date(s.salesDate).getFullYear());
    byYear[y] = (byYear[y] || 0) + num_(s.amount);
  });

  return {
    account: plain_(acc),
    contacts: plain_(contacts),
    opportunities: plain_(opps),
    contracts: plain_(contracts),
    leads: plain_(leads),
    activities: plain_(acts.slice(0, 20)),
    summary: {
      leadCount: leads.length,
      openOppCount: opps.filter(o => WON_STAGES.indexOf(o.stage) < 0).length,
      contractCount: contracts.length,
      totalContractAmount: contracts.reduce((s, c) => s + num_(c.contractAmount), 0),
      totalSales: sales.reduce((s, x) => s + num_(x.amount), 0),
      salesByYear: byYear
    }
  };
}

function createAccount(data) {
  required_(data, ['accountName', 'accountType']);
  const dup = readAll_('ACCOUNTS').filter(a => a.accountName === data.accountName);
  if (dup.length && !data.force) {
    return { duplicated: true, accounts: plain_(dup) };
  }
  const acc = insert_('ACCOUNTS', {
    accountName: data.accountName,
    accountType: data.accountType,
    businessNumber: data.businessNumber || '',
    phone: data.phone || '',
    website: data.website || '',
    address: data.address || '',
    customerStatus: data.customerStatus || '잠재',
    ownerId: data.ownerId || currentUser_().userId,
    firstInquiryDate: data.firstInquiryDate || new Date(),
    lastContactDate: new Date()
  });
  return { duplicated: false, account: plain_(acc) };
}

function updateAccount(accountId, patch) {
  return plain_(update_('ACCOUNTS', accountId, patch));
}

function createContact(data) {
  required_(data, ['accountId', 'name']);
  checkEmail_(data.email);
  checkPhone_(data.phone);
  if (data.isPrimary) {
    readAll_('CONTACTS').filter(c => c.accountId === data.accountId && c.isPrimary === true)
      .forEach(c => update_('CONTACTS', c.contactId, { isPrimary: false }));
  }
  return plain_(insert_('CONTACTS', {
    accountId: data.accountId, name: data.name, department: data.department || '',
    position: data.position || '', phone: data.phone || '', email: data.email || '',
    isPrimary: !!data.isPrimary
  }));
}

/**
 * 휴면 전환 배치 — 최근 접점 후 N개월이 지난 기존 고객을 휴면으로 바꾼다.
 * 시간 기반 트리거로 월 1회 실행 권장.
 */
function markDormantAccounts(months) {
  months = months || 6;
  const limit = new Date();
  limit.setMonth(limit.getMonth() - months);
  const opps = readAll_('OPPORTUNITIES');
  let n = 0;
  readAll_('ACCOUNTS').forEach(a => {
    if (a.customerStatus !== '기존') return;
    const open = opps.filter(o => o.accountId === a.accountId && WON_STAGES.indexOf(o.stage) < 0).length;
    if (open > 0) return;
    if (a.lastContactDate && new Date(a.lastContactDate) < limit) {
      update_('ACCOUNTS', a.accountId, { customerStatus: '휴면' });
      n++;
    }
  });
  return n;
}

/** 통합검색 (기획서 25항) */
function globalSearch(q) {
  if (!q || String(q).trim().length < 1) return { accounts: [], contacts: [], opportunities: [], leads: [] };
  const s = String(q).toLowerCase();
  const has = v => String(v || '').toLowerCase().indexOf(s) >= 0;

  return {
    accounts: plain_(readAll_('ACCOUNTS').filter(a => has(a.accountName)).slice(0, 5)),
    contacts: plain_(readAll_('CONTACTS').filter(c => has(c.name) || has(c.email) || has(c.phone)).slice(0, 5)),
    opportunities: plain_(readAll_('OPPORTUNITIES').filter(o => has(o.name)).slice(0, 5)),
    leads: plain_(readAll_('LEADS').filter(l => has(l.accountName) || has(l.contactName) || has(l.inquiryContent)).slice(0, 5))
  };
}
