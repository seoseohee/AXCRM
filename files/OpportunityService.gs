/**
 * OpportunityService.gs
 * 영업건(Opportunity) · Pipeline — 기획서 13~15항
 */

function listOpportunities(filter) {
  filter = filter || {};
  const users = readAll_('USERS');
  const accounts = readAll_('ACCOUNTS');
  const nameOf = id => (users.filter(u => u.userId === id)[0] || {}).name || '';
  const accOf  = id => (accounts.filter(a => a.accountId === id)[0] || {}).accountName || '';

  let rows = readAll_('OPPORTUNITIES');
  if (filter.stage)     rows = rows.filter(r => r.stage === filter.stage);
  if (filter.ownerId)   rows = rows.filter(r => r.ownerId === filter.ownerId);
  if (filter.product)   rows = rows.filter(r => r.product === filter.product);
  if (filter.accountId) rows = rows.filter(r => r.accountId === filter.accountId);
  if (filter.openOnly)  rows = rows.filter(r => WON_STAGES.indexOf(r.stage) < 0 && r.result !== false);

  return rows.map(o => {
    const p = plain_(o);
    p.accountName = accOf(o.accountId);
    p.ownerName = nameOf(o.ownerId);
    p.probability = STAGE_PROB[o.stage] || 0;
    p.weightedAmount = Math.round(num_(o.expectedAmount) * p.probability / 100);
    return p;
  }).sort((a, b) => num_(b.expectedAmount) - num_(a.expectedAmount));
}

/** Kanban용 — 단계별로 묶어서 반환 */
function getPipeline(filter) {
  const rows = listOpportunities(Object.assign({ }, filter));
  const cols = CODES.OPP_STAGE.map(stage => {
    const items = rows.filter(r => r.stage === stage && r.result !== false);
    return {
      stage: stage,
      count: items.length,
      amount: items.reduce((s, r) => s + num_(r.expectedAmount), 0),
      items: items.slice(0, 20)
    };
  });
  return cols;
}

function getOpportunity(opportunityId) {
  const opp = findById_('OPPORTUNITIES', opportunityId);
  if (!opp) throw new Error('영업건을 찾을 수 없습니다.');
  const quotes = readAll_('QUOTES').filter(q => q.opportunityId === opportunityId)
    .sort((a, b) => new Date(b.quoteDate) - new Date(a.quoteDate));
  const contract = readAll_('CONTRACTS').filter(c => c.opportunityId === opportunityId)[0] || null;
  const acts = readAll_('ACTIVITIES').filter(a => a.opportunityId === opportunityId)
    .sort((a, b) => new Date(b.activityDate) - new Date(a.activityDate));

  return {
    opportunity: plain_(opp),
    account: opp.accountId ? plain_(findById_('ACCOUNTS', opp.accountId)) : null,
    contact: opp.contactId ? plain_(findById_('CONTACTS', opp.contactId)) : null,
    lead: opp.leadId ? plain_(findById_('LEADS', opp.leadId)) : null,
    quotes: plain_(quotes),
    contract: contract ? plain_(contract) : null,
    activities: plain_(acts),
    probability: STAGE_PROB[opp.stage] || 0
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
