/**
 * LeadService.gs
 * 도입문의(Lead) — 기획서 6~9항
 */

/** 목록 조회. filter: {status, source, accountType, ownerId, q} */
function listLeads(filter) {
  filter = filter || {};
  const users = readAll_('USERS');
  const nameOf = id => (users.filter(u => u.userId === id)[0] || {}).name || '';

  let rows = readAll_('LEADS').sort((a, b) => new Date(b.inquiryDate) - new Date(a.inquiryDate));

  if (filter.status)      rows = rows.filter(r => r.status === filter.status);
  if (filter.statusGroup) rows = rows.filter(r => leadGroup_(r.status) === filter.statusGroup);
  if (filter.source)      rows = rows.filter(r => r.source === filter.source);
  if (filter.accountType) rows = rows.filter(r => r.accountType === filter.accountType);
  if (filter.ownerId)     rows = rows.filter(r => r.ownerId === filter.ownerId);
  if (filter.q) {
    const q = String(filter.q).toLowerCase();
    rows = rows.filter(r => [r.accountName, r.contactName, r.email, r.phone, r.inquiryContent]
      .join(' ').toLowerCase().indexOf(q) >= 0);
  }

  return plain_(rows).map((r, i) => {
    r.ownerName = nameOf(rows[i].ownerId);
    r.inquiryDate = ymdhm_(rows[i].inquiryDate);
    return r;
  });
}

function leadGroup_(status) {
  if (status === '신규') return '신규';
  if (status === '실패') return '실패';
  if (status === '계약완료') return '계약';
  return '진행';
}

/** 상태별 건수 (목록 상단 탭) */
function leadCounts() {
  const rows = readAll_('LEADS');
  const c = { 전체: rows.length, 신규: 0, 진행: 0, 계약: 0, 실패: 0 };
  rows.forEach(r => c[leadGroup_(r.status)]++);
  return c;
}

/** 상세 — 문의 + 연결 고객사/영업건 + 활동이력 */
function getLead(leadId) {
  const lead = findById_('LEADS', leadId);
  if (!lead) throw new Error('문의를 찾을 수 없습니다.');
  const acts = readAll_('ACTIVITIES')
    .filter(a => a.leadId === leadId)
    .sort((a, b) => new Date(b.activityDate) - new Date(a.activityDate));
  return {
    lead: plain_(lead),
    account: lead.accountId ? plain_(findById_('ACCOUNTS', lead.accountId)) : null,
    opportunity: lead.opportunityId ? plain_(findById_('OPPORTUNITIES', lead.opportunityId)) : null,
    activities: plain_(acts)
  };
}

/** 등록 (수동 / 폼 · Gmail 연동에서도 이 함수를 호출) */
function createLead(data) {
  required_(data, ['accountName', 'contactName', 'phone', 'email', 'inquiryContent']);
  checkEmail_(data.email);
  checkPhone_(data.phone);

  const lead = insert_('LEADS', {
    inquiryDate: data.inquiryDate ? new Date(data.inquiryDate) : new Date(),
    source: data.source || '기타',
    product: data.product || '',
    accountName: data.accountName,
    accountType: data.accountType || '기타',
    contactName: data.contactName,
    phone: data.phone,
    email: data.email,
    inquiryContent: data.inquiryContent,
    ownerId: data.ownerId || '',
    status: '신규',
    accountId: '',
    opportunityId: ''
  });
  return plain_(lead);
}

/** 담당 영업 배정 */
function assignLead(leadId, ownerId) {
  const lead = update_('LEADS', leadId, { ownerId: ownerId });
  if (lead.status === '신규') update_('LEADS', leadId, { status: '초기연락' });
  return plain_(findById_('LEADS', leadId));
}

/** 상태 변경. 실패 시 lostReason 필수 */
function updateLeadStatus(leadId, status, lostReason) {
  if (CODES.LEAD_STATUS.indexOf(status) < 0) throw new Error('알 수 없는 상태값: ' + status);
  if (status === '실패' && !lostReason) throw new Error('실패 사유를 선택해 주세요.');
  const patch = { status: status, lostReason: status === '실패' ? lostReason : '' };
  update_('LEADS', leadId, patch);

  // 연결된 영업건도 함께 정리
  const lead = findById_('LEADS', leadId);
  if (lead.opportunityId && status === '실패') {
    update_('OPPORTUNITIES', lead.opportunityId, { result: false, lostReason: lostReason });
  }
  return plain_(lead);
}

/**
 * 고객사 중복 확인 (기획서 32항)
 * 같은 이름 또는 같은 이메일 도메인을 쓰는 기존 고객사를 돌려준다.
 */
function checkDuplicateAccount(accountName, email) {
  const domain = email ? String(email).split('@')[1] : '';
  const accounts = readAll_('ACCOUNTS');
  const byName = accounts.filter(a => a.accountName === accountName);
  let byDomain = [];
  if (domain) {
    const contacts = readAll_('CONTACTS').filter(c => String(c.email).split('@')[1] === domain);
    const ids = contacts.map(c => c.accountId);
    byDomain = accounts.filter(a => ids.indexOf(a.accountId) >= 0);
  }
  const merged = {};
  byName.concat(byDomain).forEach(a => merged[a.accountId] = a);
  return plain_(Object.keys(merged).map(k => merged[k]));
}

/**
 * 문의 → 고객사 · 담당자 · 영업건 전환
 * mode: 'new'(새 고객사) | 'link'(기존 고객사 연결)
 */
function convertLead(leadId, opt) {
  opt = opt || {};
  const lead = findById_('LEADS', leadId);
  if (!lead) throw new Error('문의를 찾을 수 없습니다.');
  const me = currentUser_();
  const owner = lead.ownerId || me.userId;

  // 1) 고객사
  let accountId = lead.accountId;
  if (!accountId) {
    if (opt.mode === 'link') {
      if (!opt.accountId) throw new Error('연결할 고객사를 선택해 주세요.');
      accountId = opt.accountId;
    } else {
      const acc = insert_('ACCOUNTS', {
        accountName: lead.accountName,
        accountType: lead.accountType || '기타',
        customerStatus: '잠재',
        ownerId: owner,
        firstInquiryDate: lead.inquiryDate,
        lastContactDate: lead.inquiryDate
      });
      accountId = acc.accountId;
    }
  }

  // 2) 담당자 (같은 이메일이 없을 때만)
  let contactId = '';
  const exist = readAll_('CONTACTS').filter(c => c.accountId === accountId && c.email === lead.email)[0];
  if (exist) {
    contactId = exist.contactId;
  } else {
    const primary = readAll_('CONTACTS').filter(c => c.accountId === accountId).length === 0;
    contactId = insert_('CONTACTS', {
      accountId: accountId, name: lead.contactName, phone: lead.phone,
      email: lead.email, isPrimary: primary
    }).contactId;
  }

  // 3) 영업건
  let opportunityId = lead.opportunityId;
  if (!opportunityId) {
    const opp = insert_('OPPORTUNITIES', {
      accountId: accountId,
      contactId: contactId,
      leadId: leadId,
      name: opt.oppName || (lead.accountName + ' ' + (lead.product || '플랫폼') + ' 도입'),
      product: lead.product || '',
      stage: '초기연락',
      ownerId: owner,
      expectedAmount: num_(opt.expectedAmount),
      expectedCloseDate: opt.expectedCloseDate || ''
    });
    opportunityId = opp.opportunityId;
  }

  update_('LEADS', leadId, {
    accountId: accountId, opportunityId: opportunityId, ownerId: owner,
    status: lead.status === '신규' ? '초기연락' : lead.status
  });

  return { accountId: accountId, contactId: contactId, opportunityId: opportunityId };
}
