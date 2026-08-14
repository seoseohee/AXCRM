/**
 * ActivityService.gs
 * 활동이력 · Follow-up — 기획서 23~24항
 */

function listActivities(filter) {
  filter = filter || {};
  const users = readAll_('USERS');
  const accounts = readAll_('ACCOUNTS');
  const nameOf = id => (users.filter(u => u.userId === id)[0] || {}).name || '';
  const accOf = id => (accounts.filter(a => a.accountId === id)[0] || {}).accountName || '';

  let rows = readAll_('ACTIVITIES').sort((a, b) => new Date(b.activityDate) - new Date(a.activityDate));
  if (filter.accountId) rows = rows.filter(r => r.accountId === filter.accountId);
  if (filter.opportunityId) rows = rows.filter(r => r.opportunityId === filter.opportunityId);
  if (filter.activityType) rows = rows.filter(r => r.activityType === filter.activityType);
  if (filter.ownerId) rows = rows.filter(r => r.ownerId === filter.ownerId);
  if (filter.limit) rows = rows.slice(0, filter.limit);

  return rows.map(a => {
    const p = plain_(a);
    p.ownerName = nameOf(a.ownerId);
    p.accountName = accOf(a.accountId);
    p.activityDate = ymdhm_(a.activityDate);
    return p;
  });
}

/**
 * 활동 등록. 고객사 최근 접점일을 함께 갱신한다.
 * 기획서 24항: 결과가 부재면 다음 액션을 반드시 남기도록 유도한다.
 */
function createActivity(data) {
  required_(data, ['activityType', 'content']);
  if (!data.accountId && !data.leadId) throw new Error('고객사 또는 도입문의를 지정해 주세요.');

  const act = insert_('ACTIVITIES', {
    accountId: data.accountId || '',
    contactId: data.contactId || '',
    opportunityId: data.opportunityId || '',
    leadId: data.leadId || '',
    activityDate: data.activityDate ? new Date(data.activityDate) : new Date(),
    activityType: data.activityType,
    result: data.result || '',
    content: data.content,
    nextActionDate: data.nextActionDate ? new Date(data.nextActionDate) : '',
    ownerId: data.ownerId || currentUser_().userId
  });

  if (data.accountId) {
    update_('ACCOUNTS', data.accountId, { lastContactDate: act.activityDate });
  }
  // 신규 문의에 첫 연락을 남기면 초기연락으로 올린다
  if (data.leadId) {
    const lead = findById_('LEADS', data.leadId);
    if (lead && lead.status === '신규') update_('LEADS', data.leadId, { status: '초기연락' });
  }
  return plain_(act);
}

/**
 * Follow-up 목록 — 다음 액션일이 오늘 이전이거나 오늘인 건
 * scope: 'me' | 'all'
 */
function getFollowUps(scope) {
  const me = currentUser_();
  const now = today_();
  const accounts = readAll_('ACCOUNTS');
  const opps = readAll_('OPPORTUNITIES');
  const accOf = id => (accounts.filter(a => a.accountId === id)[0] || {}).accountName || '';
  const oppOf = id => (opps.filter(o => o.opportunityId === id)[0] || {}).name || '';

  // 영업건/문의별로 가장 최근 활동만 본다
  const latest = {};
  readAll_('ACTIVITIES').forEach(a => {
    if (!a.nextActionDate) return;
    if (scope === 'me' && a.ownerId !== me.userId) return;
    const key = a.opportunityId || a.leadId || a.accountId;
    if (!latest[key] || new Date(a.activityDate) > new Date(latest[key].activityDate)) latest[key] = a;
  });

  return Object.keys(latest).map(k => {
    const a = latest[k];
    const due = new Date(a.nextActionDate);
    return {
      activityId: a.activityId,
      accountId: a.accountId,
      accountName: accOf(a.accountId),
      opportunityId: a.opportunityId,
      opportunityName: oppOf(a.opportunityId),
      leadId: a.leadId,
      content: a.content,
      result: a.result,
      nextActionDate: ymd_(due),
      overdueDays: daysBetween_(due, now)
    };
  })
  .filter(x => x.overdueDays >= 0)
  .sort((a, b) => b.overdueDays - a.overdueDays);
}

/**
 * 미대응 문의 — 등록 후 N일 안에 활동이 없는 신규 문의
 */
function getStaleLeads(days) {
  days = days || 1;
  const acts = readAll_('ACTIVITIES');
  const now = today_();
  return readAll_('LEADS')
    .filter(l => ['신규', '초기연락'].indexOf(l.status) >= 0)
    .map(l => {
      const has = acts.filter(a => a.leadId === l.leadId).length > 0;
      const elapsed = daysBetween_(new Date(l.inquiryDate), now);
      return { leadId: l.leadId, accountName: l.accountName, contactName: l.contactName,
               inquiryDate: ymd_(l.inquiryDate), elapsed: elapsed, hasActivity: has,
               assigned: !!l.ownerId, status: l.status };
    })
    .filter(x => (!x.hasActivity || !x.assigned) && x.elapsed >= days)
    .sort((a, b) => b.elapsed - a.elapsed);
}

/**
 * Follow-up 알림 메일 — 시간 기반 트리거로 매일 아침 실행 권장 (Phase 3)
 */
function sendFollowUpMail() {
  const users = readAll_('USERS').filter(u => u.active === true);
  users.forEach(u => {
    const items = getFollowUps('all').filter(f => {
      const act = findById_('ACTIVITIES', f.activityId);
      return act && act.ownerId === u.userId;
    });
    if (!items.length) return;
    const body = items.map(f =>
      '· ' + (f.accountName || '(고객사 미지정)') + ' — ' + f.content +
      ' (예정 ' + f.nextActionDate + (f.overdueDays > 0 ? ', ' + f.overdueDays + '일 지연' : '') + ')'
    ).join('\n');
    MailApp.sendEmail({
      to: u.email,
      subject: '[영업 CRM] 오늘 Follow-up ' + items.length + '건',
      body: body + '\n\nCRM 열기: ' + ScriptApp.getService().getUrl()
    });
  });
}
