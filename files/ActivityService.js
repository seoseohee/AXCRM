/**
 * ActivityService.gs
 * 활동이력 · Task · 오늘 할 일
 *
 * 원칙
 * - ACTIVITY = 이미 한 일
 * - TASK     = 앞으로 할 일
 * - 기존 ACTIVITIES.nextActionDate 데이터는 하위 호환용으로 읽기만 한다.
 */

/* ============================================================
 * 1회 마이그레이션
 * ============================================================ */

function migrateWorkflowV2() {
  // TASKS 시트가 없으면 생성한다. 기존 데이터는 건드리지 않는다.
  sheet_('TASKS');

  // 기존 CODE_MASTER가 이미 채워져 있어도 신규 Task 코드만 보충한다.
  const existing = {};

  readAll_('CODE_MASTER').forEach(r => {
    existing[String(r.codeGroup) + '|' + String(r.code)] = true;
  });

  const added = [];

  ['TASK_TYPE', 'TASK_STATUS'].forEach(group => {
    (CODES[group] || []).forEach((code, i) => {
      const key = group + '|' + code;

      if (!existing[key]) {
        insert_('CODE_MASTER', {
          codeGroup: group,
          code: code,
          codeName: code,
          sortOrder: i + 1,
          active: true
        });

        existing[key] = true;
        added.push(key);
      }
    });
  });

  return {
    ok: true,
    taskSheet: 'TASKS',
    addedCodes: added.length
  };
}


/* ============================================================
 * Activity
 * ============================================================ */

function listActivities(filter) {
  filter = filter || {};

  const users = readAll_('USERS');
  const accounts = readAll_('ACCOUNTS');

  const nameOf = id =>
    (users.filter(u => u.userId === id)[0] || {}).name || '';

  const accOf = id =>
    (accounts.filter(a => a.accountId === id)[0] || {}).accountName || '';

  let rows = readAll_('ACTIVITIES')
    .sort((a, b) => new Date(b.activityDate) - new Date(a.activityDate));

  if (filter.accountId) {
    rows = rows.filter(r => r.accountId === filter.accountId);
  }

  if (filter.opportunityId) {
    rows = rows.filter(r => r.opportunityId === filter.opportunityId);
  }

  if (filter.leadId) {
    rows = rows.filter(r => r.leadId === filter.leadId);
  }

  if (filter.activityType) {
    rows = rows.filter(r => r.activityType === filter.activityType);
  }

  if (filter.ownerId) {
    rows = rows.filter(r => r.ownerId === filter.ownerId);
  }

  if (filter.limit) {
    rows = rows.slice(0, Number(filter.limit));
  }

  return rows.map(a => {
    const p = plain_(a);
    p.ownerName = nameOf(a.ownerId);
    p.accountName = accOf(a.accountId);
    p.activityDate = ymdhm_(a.activityDate);
    return p;
  });
}


/**
 * 활동 기록.
 * 다음 할 일이 있으면 TASKS에 별도로 생성한다.
 *
 * data:
 * {
 *   accountId, contactId, opportunityId, leadId,
 *   activityDate, activityType, result, content,
 *
 *   // 새 방식
 *   nextTaskTitle, nextTaskType, nextTaskDueDate,
 *
 *   // 하위 호환 입력
 *   nextActionDate,
 *
 *   // 단계 반영
 *   stageAfter: '__auto__' | '__keep__' | 실제 stage
 * }
 */
function createActivity(data) {
  data = data || {};

  required_(data, ['activityType', 'content']);

  if (!data.accountId && !data.leadId) {
    throw new Error('고객사 또는 도입문의를 지정해 주세요.');
  }

  const ownerId =
    data.ownerId || currentUser_().userId;

  const act = insert_('ACTIVITIES', {
    accountId: data.accountId || '',
    contactId: data.contactId || '',
    opportunityId: data.opportunityId || '',
    leadId: data.leadId || '',
    activityDate: data.activityDate
      ? new Date(data.activityDate)
      : new Date(),
    activityType: data.activityType,
    result: data.result || '',
    content: data.content,

    // 새 데이터부터는 미래 할 일을 ACTIVITY에 저장하지 않는다.
    nextActionDate: '',

    ownerId: ownerId
  });

  if (data.accountId) {
    update_('ACCOUNTS', data.accountId, {
      lastContactDate: act.activityDate
    });
  }

  // 이 활동이 예정돼 있던 '다음 할 일'을 완료 처리한다.
  // (오늘 할 일 탭에서 또 완료를 눌러 활동이 이중 기록되는 것을 방지)
  if (data.completeTaskId) {
    const doneTask = findById_('TASKS', data.completeTaskId);
    if (doneTask && doneTask.status !== '완료') {
      update_('TASKS', data.completeTaskId, {
        status: '완료',
        completedAt: act.activityDate || new Date()
      });
    }
  }

  // 신규 문의에 첫 활동을 남기면 초기연락으로 올린다.
  if (data.leadId) {
    const lead = findById_('LEADS', data.leadId);

    if (lead && lead.status === '신규') {
      update_('LEADS', data.leadId, {
        status: '초기연락'
      });
    }
  }

  // 영업 단계 반자동 반영.
  if (data.opportunityId) {
    applyStageAfterActivity_(
      data.opportunityId,
      data.stageAfter,
      data
    );
  }

  // 새 방식 또는 이전 UI의 nextActionDate를 Task로 승격한다.
  const nextDue =
    data.nextTaskDueDate || data.nextActionDate || '';

  const nextTitle =
    data.nextTaskTitle ||
    (nextDue ? defaultNextTaskTitle_(data) : '');

  let task = null;

  if (nextTitle || nextDue) {
    if (!nextTitle || !nextDue) {
      throw new Error('다음 할 일의 내용과 기한을 함께 입력해 주세요.');
    }

    task = createTask({
      accountId: data.accountId || '',
      contactId: data.contactId || '',
      opportunityId: data.opportunityId || '',
      leadId: data.leadId || '',
      title: nextTitle,
      taskType: data.nextTaskType || inferTaskType_(nextTitle),
      dueDate: nextDue,
      ownerId: ownerId,
      note: '활동 ' + act.activityId + '에서 생성'
    });
  }

  return {
    activity: plain_(act),
    task: task
  };
}


function defaultNextTaskTitle_(data) {
  if (data.result === '부재') return '재연락';
  if (data.result === '회신대기') return '회신 확인';
  if (data.result === '상담') return '다음 영업 단계 진행';
  return '후속 연락';
}


/* ============================================================
 * Task Helpers
 * ============================================================ */

function inferTaskType_(title) {
  const s = String(title || '');

  if (/견적/.test(s)) return '견적';
  if (/계약/.test(s)) return '계약협의';
  if (/제안|옵션|소개서|브로셔/.test(s)) return '제안/옵션';
  if (/상담|시연|데모/.test(s)) return '상담';
  if (/메일|이메일|회신/.test(s)) return '이메일';
  if (/미팅|회의/.test(s)) return '미팅';
  if (/전화|연락/.test(s)) return '전화';

  return '기타';
}


function taskState_(task, now) {
  now = now || today_();

  if (!task || task.status === '완료') {
    return {
      state: 'complete',
      label: '완료',
      overdueDays: 0,
      daysUntil: null
    };
  }

  if (!task.dueDate) {
    return {
      state: 'none',
      label: '기한 없음',
      overdueDays: 0,
      daysUntil: null
    };
  }

  const due = new Date(task.dueDate);
  const delta = daysBetween_(now, due);

  if (delta < 0) {
    return {
      state: 'overdue',
      label: Math.abs(delta) + '일 지연',
      overdueDays: Math.abs(delta),
      daysUntil: delta
    };
  }

  if (delta === 0) {
    return {
      state: 'today',
      label: '오늘',
      overdueDays: 0,
      daysUntil: 0
    };
  }

  return {
    state: 'scheduled',
    label: delta === 1 ? '내일' : 'D-' + delta,
    overdueDays: 0,
    daysUntil: delta
  };
}


function taskRecordForUi_(task, maps) {
  maps = maps || {};

  const users = maps.users || readAll_('USERS');
  const accounts = maps.accounts || readAll_('ACCOUNTS');
  const opps = maps.opps || readAll_('OPPORTUNITIES');
  const leads = maps.leads || readAll_('LEADS');

  const user = users.find(u => u.userId === task.ownerId) || {};
  const lead = leads.find(l => l.leadId === task.leadId) || {};
  const opp =
    opps.find(o => o.opportunityId === task.opportunityId) ||
    (lead.opportunityId ? opps.find(o => o.opportunityId === lead.opportunityId) : null) ||
    {};
  const account =
    accounts.find(a => a.accountId === task.accountId) ||
    (opp.accountId ? accounts.find(a => a.accountId === opp.accountId) : null) ||
    (lead.accountId ? accounts.find(a => a.accountId === lead.accountId) : null) ||
    {};

  const state = taskState_(task, today_());
  const p = plain_(task);

  if (!p.opportunityId && opp.opportunityId) p.opportunityId = opp.opportunityId;
  if (!p.accountId && account.accountId) p.accountId = account.accountId;
  if (!p.contactId && opp.contactId) p.contactId = opp.contactId;

  p.ownerName = user.name || '';
  p.accountName = account.accountName || lead.accountName || '-';
  p.opportunityName = opp.name || '';
  p.stage = opp.stage || lead.status || '';
  p.actionState = state.state;
  p.actionLabel = state.label;
  p.overdueDays = state.overdueDays;
  p.daysUntil = state.daysUntil;

  return p;
}


/* ============================================================
 * Task CRUD
 * ============================================================ */

function listTasks(filter) {
  filter = filter || {};

  const users = readAll_('USERS');
  const accounts = readAll_('ACCOUNTS');
  const opps = readAll_('OPPORTUNITIES');
  const leads = readAll_('LEADS');

  let rows = readAll_('TASKS');

  if (filter.status) {
    rows = rows.filter(t => t.status === filter.status);
  }

  if (filter.ownerId) {
    rows = rows.filter(t => t.ownerId === filter.ownerId);
  }

  if (filter.accountId) {
    rows = rows.filter(t => t.accountId === filter.accountId);
  }

  if (filter.leadId) {
    rows = rows.filter(t => t.leadId === filter.leadId);
  }

  if (filter.opportunityId) {
    const opp = opps.find(o => o.opportunityId === filter.opportunityId);

    rows = rows.filter(t =>
      t.opportunityId === filter.opportunityId ||
      (
        opp &&
        opp.leadId &&
        t.leadId === opp.leadId
      )
    );
  }

  return rows
    .map(t => taskRecordForUi_(t, {
      users: users,
      accounts: accounts,
      opps: opps,
      leads: leads
    }))
    .sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === '대기' ? -1 : 1;
      }

      return String(a.dueDate || '9999-12-31')
        .localeCompare(String(b.dueDate || '9999-12-31'));
    });
}


function getTask(taskId) {
  const task = findById_('TASKS', taskId);

  if (!task) {
    throw new Error('할 일을 찾을 수 없습니다.');
  }

  return taskRecordForUi_(task);
}


function createTask(data) {
  data = data || {};

  required_(data, ['title', 'dueDate']);

  if (!data.accountId && !data.leadId) {
    throw new Error('고객사 또는 도입문의를 지정해 주세요.');
  }

  const ownerId = data.ownerId || currentUser_().userId;
  const taskType =
    CODES.TASK_TYPE.indexOf(data.taskType) >= 0
      ? data.taskType
      : inferTaskType_(data.title);

  // 동일 영업건에 같은 제목의 대기 Task를 재생성하는 경우 갱신 가능.
  if (data.replaceSameTitle) {
    const existing = readAll_('TASKS').find(t =>
      t.status === '대기' &&
      t.title === data.title &&
      (
        (data.opportunityId && t.opportunityId === data.opportunityId) ||
        (!data.opportunityId && data.leadId && t.leadId === data.leadId)
      )
    );

    if (existing) {
      return plain_(update_('TASKS', existing.taskId, {
        dueDate: new Date(data.dueDate),
        taskType: taskType,
        ownerId: ownerId,
        note: data.note || existing.note || ''
      }));
    }
  }

  return plain_(insert_('TASKS', {
    accountId: data.accountId || '',
    contactId: data.contactId || '',
    opportunityId: data.opportunityId || '',
    leadId: data.leadId || '',
    title: data.title,
    taskType: taskType,
    dueDate: new Date(data.dueDate),
    ownerId: ownerId,
    status: '대기',
    completedAt: '',
    note: data.note || ''
  }));
}


function updateTask(taskId, patch) {
  patch = patch || {};

  if (patch.dueDate !== undefined) {
    patch.dueDate = patch.dueDate ? new Date(patch.dueDate) : '';
  }

  if (patch.taskType && CODES.TASK_TYPE.indexOf(patch.taskType) < 0) {
    throw new Error('알 수 없는 할 일 유형: ' + patch.taskType);
  }

  return plain_(update_('TASKS', taskId, patch));
}


function rescheduleTask(taskId, dueDate) {
  if (!dueDate) {
    throw new Error('새 기한을 선택해 주세요.');
  }

  updateTask(taskId, {
    dueDate: dueDate,
    status: '대기',
    completedAt: ''
  });

  return getTask(taskId);
}


function activityTypeFromTask_(taskType) {
  if (taskType === '이메일') return '이메일';
  if (taskType === '미팅' || taskType === '상담') return '미팅';
  if (taskType === '전화') return '전화';
  if (taskType === '제안/옵션' || taskType === '견적') return '이메일';
  if (taskType === '계약협의') return '전화';
  return '기타';
}


function stageIndex_(stage) {
  return CODES.OPP_STAGE.indexOf(stage);
}


function autoStageForTask_(task, opp, result) {
  if (!opp) return '';

  let target = '';

  if (
    opp.stage === '신규문의' &&
    ['전화', '이메일', '미팅'].indexOf(task.taskType) >= 0
  ) {
    target = '초기연락';
  } else if (task.taskType === '상담') {
    target = '상담';
  } else if (task.taskType === '제안/옵션') {
    target = '소개/옵션안내';
  } else if (task.taskType === '계약협의') {
    target = '계약협의';
  } else if (result === '상담') {
    target = '상담';
  }

  if (!target) return '';

  const currentIndex = stageIndex_(opp.stage);
  const targetIndex = stageIndex_(target);

  // 자동화는 절대 뒤로 이동시키지 않는다.
  return targetIndex > currentIndex ? target : '';
}


function autoStageForActivity_(opp, data) {
  if (!opp) return '';

  let target = '';

  if (
    opp.stage === '신규문의' &&
    ['전화', '이메일', '미팅', '문자/메신저'].indexOf(data.activityType) >= 0
  ) {
    target = '초기연락';
  } else if (data.result === '상담') {
    target = '상담';
  }

  if (!target) return '';

  return stageIndex_(target) > stageIndex_(opp.stage)
    ? target
    : '';
}


function applyStageAfterActivity_(opportunityId, stageAfter, data) {
  if (!opportunityId) return '';

  const opp = findById_('OPPORTUNITIES', opportunityId);
  if (!opp || opp.result === false || WON_STAGES.indexOf(opp.stage) >= 0) {
    return '';
  }

  let target = '';

  if (!stageAfter || stageAfter === '__auto__') {
    target = autoStageForActivity_(opp, data || {});
  } else if (stageAfter === '__keep__') {
    target = '';
  } else if (CODES.OPP_STAGE.indexOf(stageAfter) >= 0) {
    target = stageAfter;
  }

  if (!target || target === opp.stage || target === '계약완료') {
    return '';
  }

  changeStage(opportunityId, target, {});
  return target;
}


/**
 * Task 완료 + 결과 Activity + 다음 Task + 단계 반자동 변경을 한 번에 처리한다.
 */
function completeTask(taskId, data) {
  data = data || {};

  const task = findById_('TASKS', taskId);

  if (!task) {
    throw new Error('할 일을 찾을 수 없습니다.');
  }

  if (task.status === '완료') {
    throw new Error('이미 완료된 할 일입니다.');
  }

  const now = new Date();
  const ownerId = task.ownerId || currentUser_().userId;

  const linkedLead = task.leadId ? findById_('LEADS', task.leadId) : null;
  const effectiveOpportunityId =
    task.opportunityId ||
    (linkedLead && linkedLead.opportunityId) ||
    '';
  const effectiveAccountId =
    task.accountId ||
    (linkedLead && linkedLead.accountId) ||
    '';
  const effectiveOpp = effectiveOpportunityId
    ? findById_('OPPORTUNITIES', effectiveOpportunityId)
    : null;

  update_('TASKS', taskId, {
    status: '완료',
    completedAt: now,
    accountId: effectiveAccountId || task.accountId || '',
    opportunityId: effectiveOpportunityId || task.opportunityId || '',
    contactId: task.contactId || (effectiveOpp ? effectiveOpp.contactId || '' : '')
  });

  const activity = insert_('ACTIVITIES', {
    accountId: effectiveAccountId || '',
    contactId: task.contactId || (effectiveOpp ? effectiveOpp.contactId || '' : ''),
    opportunityId: effectiveOpportunityId || '',
    leadId: task.leadId || (effectiveOpp ? effectiveOpp.leadId || '' : ''),
    activityDate: data.activityDate
      ? new Date(data.activityDate)
      : now,
    activityType: data.activityType || activityTypeFromTask_(task.taskType),
    result: data.result || '',
    content: data.content || (task.title + ' 완료'),
    nextActionDate: '',
    ownerId: ownerId
  });

  if (effectiveAccountId) {
    update_('ACCOUNTS', effectiveAccountId, {
      lastContactDate: activity.activityDate
    });
  }

  if (task.leadId) {
    const lead = findById_('LEADS', task.leadId);
    if (lead && lead.status === '신규') {
      update_('LEADS', task.leadId, {
        status: '초기연락'
      });
    }
  }

  let movedStage = '';

  if (effectiveOpportunityId && data.autoStage !== false) {
    const target = autoStageForTask_(task, effectiveOpp, data.result || '');

    if (target) {
      changeStage(effectiveOpportunityId, target, {});
      movedStage = target;
    }
  }

  let nextTask = null;

  if (data.nextTaskTitle || data.nextTaskDueDate) {
    if (!data.nextTaskTitle || !data.nextTaskDueDate) {
      throw new Error('다음 할 일의 내용과 기한을 함께 입력해 주세요.');
    }

    nextTask = createTask({
      accountId: effectiveAccountId || '',
      contactId: task.contactId || (effectiveOpp ? effectiveOpp.contactId || '' : ''),
      opportunityId: effectiveOpportunityId || '',
      leadId: task.leadId || (effectiveOpp ? effectiveOpp.leadId || '' : ''),
      title: data.nextTaskTitle,
      taskType: data.nextTaskType || inferTaskType_(data.nextTaskTitle),
      dueDate: data.nextTaskDueDate,
      ownerId: ownerId,
      note: 'Task ' + taskId + ' 완료 후 생성'
    });
  }

  return {
    task: plain_(findById_('TASKS', taskId)),
    activity: plain_(activity),
    nextTask: nextTask,
    movedStage: movedStage
  };
}


/* ============================================================
 * Opportunity Workspace V2
 * 기존 OpportunityService는 건드리지 않고 Task 관점만 덧씌운다.
 * ============================================================ */

function workflowSystemActivity_(activity) {
  const content = String((activity || {}).content || '');
  return (
    content.indexOf('영업단계 변경:') === 0 ||
    content.indexOf('영업 전환 완료') === 0
  );
}

function workflowTaskMatchesOpp_(task, opp) {
  return (
    task.opportunityId === opp.opportunityId ||
    (opp.leadId && task.leadId === opp.leadId)
  );
}

function workflowOpportunityActionMeta_(opp, activities, tasks) {
  const acts = (activities || [])
    .filter(a =>
      a.opportunityId === opp.opportunityId ||
      (opp.leadId && a.leadId === opp.leadId)
    )
    .sort((a,b)=>new Date(b.activityDate)-new Date(a.activityDate));

  const human = acts.filter(a=>!workflowSystemActivity_(a));
  const latest = human[0] || null;

  const closed =
    opp.result === true ||
    opp.result === false ||
    WON_STAGES.indexOf(opp.stage) >= 0;

  const lastActivityDate = latest && latest.activityDate ? ymd_(latest.activityDate) : '';
  const lastActivityType = latest ? latest.activityType || '' : '';
  const lastActivityContent = latest ? latest.content || '' : '';

  if (closed) {
    return {
      actionState:'complete',
      actionLabel:'영업 완료',
      actionTitle:'',
      taskId:'',
      taskType:'',
      nextActionDate:'',
      lastActivityDate:lastActivityDate,
      lastActivityType:lastActivityType,
      lastActivityContent:lastActivityContent
    };
  }

  const openTasks = (tasks || [])
    .filter(t=>t.status==='대기' && workflowTaskMatchesOpp_(t,opp))
    .sort((a,b)=>String(a.dueDate||'9999-12-31').localeCompare(String(b.dueDate||'9999-12-31')));

  const nextTask = openTasks[0] || null;

  if (nextTask) {
    const state = taskState_(nextTask,today_());
    return {
      actionState:state.state,
      actionLabel:state.label,
      actionTitle:nextTask.title || '다음 할 일',
      taskId:nextTask.taskId,
      taskType:nextTask.taskType || '',
      nextActionDate:nextTask.dueDate ? ymd_(nextTask.dueDate) : '',
      lastActivityDate:lastActivityDate,
      lastActivityType:lastActivityType,
      lastActivityContent:lastActivityContent
    };
  }

  // 기존 nextActionDate 하위 호환
  if (latest && latest.nextActionDate) {
    const due = new Date(latest.nextActionDate);
    const delta = daysBetween_(today_(),due);

    return {
      actionState:delta<0?'overdue':delta===0?'today':'scheduled',
      actionLabel:delta<0?Math.abs(delta)+'일 지연':delta===0?'오늘':delta===1?'내일':'D-'+delta,
      actionTitle:latest.content || '후속 연락',
      taskId:'',
      taskType:'',
      nextActionDate:ymd_(due),
      lastActivityDate:lastActivityDate,
      lastActivityType:lastActivityType,
      lastActivityContent:lastActivityContent
    };
  }

  const staleDays = latest && latest.activityDate
    ? Math.max(0,daysBetween_(new Date(latest.activityDate),today_())||0)
    : opp.createdAt
      ? Math.max(0,daysBetween_(new Date(opp.createdAt),today_())||0)
      : 0;

  return {
    actionState:'none',
    actionLabel:staleDays>0?'다음 할 일 없음 · '+staleDays+'일 정체':'다음 할 일 없음',
    actionTitle:'',
    taskId:'',
    taskType:'',
    nextActionDate:'',
    lastActivityDate:lastActivityDate,
    lastActivityType:lastActivityType,
    lastActivityContent:lastActivityContent
  };
}


function workflowActionRank_(o) {
  const rank = {
    overdue:0,
    today:1,
    none:2,
    scheduled:3,
    complete:4
  };

  return rank[o.actionState] !== undefined
    ? rank[o.actionState]
    : 9;
}


function listOpportunitiesV2(filter) {
  const rows = listOpportunities(filter || {});
  const raw = readAll_('OPPORTUNITIES');
  const activities = readAll_('ACTIVITIES');
  const tasks = readAll_('TASKS');
  const rawById = {};

  raw.forEach(o=>{
    rawById[o.opportunityId] = o;
  });

  return rows.map(row=>{
    const opp = rawById[row.opportunityId] || row;

    return Object.assign(
      {},
      row,
      workflowOpportunityActionMeta_(
        opp,
        activities,
        tasks
      )
    );
  });
}


function getPipelineV2(filter) {
  const rows = listOpportunitiesV2(filter || {});
  const stages = CODES.OPP_STAGE.slice(0,7);

  return stages.map(stage=>{
    const items = rows
      .filter(r=>
        r.stage === stage &&
        r.result !== false
      )
      .sort((a,b)=>{
        const rank =
          workflowActionRank_(a) -
          workflowActionRank_(b);

        if (rank !== 0) return rank;

        if (a.nextActionDate && b.nextActionDate) {
          const dd =
            String(a.nextActionDate)
              .localeCompare(
                String(b.nextActionDate)
              );

          if (dd !== 0) return dd;
        }

        return (
          num_(b.expectedAmount) -
          num_(a.expectedAmount)
        );
      });

    return {
      stage:stage,
      count:items.length,
      amount:items.reduce(
        (sum,r)=>sum+num_(r.expectedAmount),
        0
      ),
      items:items.slice(0,20)
    };
  });
}


function getOpportunityWorkspace(opportunityId) {
  const d = getOpportunity(opportunityId);
  const opp = findById_(
    'OPPORTUNITIES',
    opportunityId
  );

  const activities = readAll_('ACTIVITIES');
  const tasks = readAll_('TASKS');

  d.tasks = tasks
    .filter(t=>
      workflowTaskMatchesOpp_(
        t,
        opp
      )
    )
    .map(t=>taskRecordForUi_(t))
    .sort((a,b)=>{
      if (a.status !== b.status) {
        return a.status === '대기'
          ? -1
          : 1;
      }

      return String(
        a.dueDate || '9999-12-31'
      )
        .localeCompare(
          String(
            b.dueDate || '9999-12-31'
          )
        );
    });

  d.action =
    workflowOpportunityActionMeta_(
      opp,
      activities,
      tasks
    );

  return d;
}


/* ============================================================
 * 오늘 할 일
 * ============================================================ */

function legacyNextActionsForOwner_(ownerId, activities) {
  const latestByEntity = {};

  (activities || []).forEach(a => {
    if (ownerId && a.ownerId !== ownerId) return;

    const key =
      a.opportunityId ||
      a.leadId ||
      a.accountId;

    if (!key) return;

    if (
      !latestByEntity[key] ||
      new Date(a.activityDate) >
        new Date(
          latestByEntity[key].activityDate
        )
    ) {
      latestByEntity[key] = a;
    }
  });

  return Object.keys(latestByEntity)
    .map(k=>latestByEntity[k])
    .filter(a=>!!a.nextActionDate);
}


function getTodayWorkForOwner_(ownerId) {
  const now = today_();
  const horizon = new Date(now);

  horizon.setDate(
    horizon.getDate() + 7
  );

  const users = readAll_('USERS');
  const accounts = readAll_('ACCOUNTS');
  const leads = readAll_('LEADS');
  const opps = readAll_('OPPORTUNITIES');
  const activities = readAll_('ACTIVITIES');
  const tasks = readAll_('TASKS');

  const userById = {};
  const accountById = {};
  const leadById = {};
  const oppById = {};

  users.forEach(u=>{
    userById[u.userId] = u;
  });

  const ownerNameOf = id =>
    (userById[id] || {}).name ||
    (id ? '알 수 없음' : '미배정');

  accounts.forEach(a=>{
    accountById[a.accountId] = a;
  });

  leads.forEach(l=>{
    leadById[l.leadId] = l;
  });

  opps.forEach(o=>{
    oppById[o.opportunityId] = o;
  });

  const buckets = {
    overdue:[],
    today:[],
    upcoming:[],
    noAction:[]
  };

  const coveredEntities = {};


  function resolveTaskItem_(task) {
    const lead =
      leadById[task.leadId] || {};

    const linkedOpp =
      oppById[task.opportunityId] ||
      (
        lead.opportunityId
          ? oppById[lead.opportunityId]
          : null
      ) ||
      null;

    if (
      linkedOpp &&
      (
        linkedOpp.result === false ||
        WON_STAGES.indexOf(
          linkedOpp.stage
        ) >= 0
      )
    ) {
      return null;
    }

    const account =
      accountById[task.accountId] ||
      (
        linkedOpp
          ? accountById[linkedOpp.accountId]
          : null
      ) ||
      {};

    const state =
      taskState_(
        task,
        now
      );

    return {
      source:'task',
      taskId:task.taskId,
      ownerId:task.ownerId || '',
      ownerName:ownerNameOf(task.ownerId),
      kind:linkedOpp
        ? 'opportunity'
        : 'lead',
      opportunityId:linkedOpp
        ? linkedOpp.opportunityId
        : '',
      leadId:
        task.leadId ||
        (
          linkedOpp
            ? linkedOpp.leadId || ''
            : ''
        ),
      accountId:
        task.accountId ||
        (
          linkedOpp
            ? linkedOpp.accountId || ''
            : ''
        ),
      contactId:
        task.contactId ||
        (
          linkedOpp
            ? linkedOpp.contactId || ''
            : ''
        ),
      accountName:
        account.accountName ||
        lead.accountName ||
        '-',
      title:task.title,
      taskType:task.taskType || '기타',
      stage:linkedOpp
        ? linkedOpp.stage
        : lead.status || '',
      actionState:state.state,
      actionLabel:state.label,
      nextActionDate:task.dueDate
        ? ymd_(task.dueDate)
        : '',
      overdueDays:state.overdueDays,
      daysUntil:state.daysUntil,
      content:task.note || '',
      staleDays:0
    };
  }


  const openTasks = tasks
    .filter(t=>
      t.status === '대기' &&
      (
        !ownerId ||
        t.ownerId === ownerId
      )
    )
    .sort((a,b)=>
      String(
        a.dueDate || '9999-12-31'
      )
        .localeCompare(
          String(
            b.dueDate || '9999-12-31'
          )
        )
    );


  openTasks.forEach(task=>{
    const item =
      resolveTaskItem_(task);

    if (!item) return;

    if (item.opportunityId) {
      coveredEntities[
        'opp:' + item.opportunityId
      ] = true;
    }

    if (item.leadId) {
      coveredEntities[
        'lead:' + item.leadId
      ] = true;
    }

    if (
      item.actionState === 'overdue'
    ) {
      buckets.overdue.push(item);

    } else if (
      item.actionState === 'today'
    ) {
      buckets.today.push(item);

    } else if (
      item.actionState === 'scheduled' &&
      item.nextActionDate &&
      new Date(item.nextActionDate) <= horizon
    ) {
      buckets.upcoming.push(item);
    }
  });


  // 기존 Activity.nextActionDate 데이터도
  // Task가 없는 경우에만 유지한다.
  legacyNextActionsForOwner_(
    ownerId,
    activities
  )
    .forEach(a=>{
      const lead =
        leadById[a.leadId] || {};

      const linkedOpp =
        oppById[a.opportunityId] ||
        (
          lead.opportunityId
            ? oppById[lead.opportunityId]
            : null
        ) ||
        null;

      const oppKey =
        linkedOpp
          ? 'opp:' + linkedOpp.opportunityId
          : '';

      const leadKey =
        a.leadId
          ? 'lead:' + a.leadId
          : '';

      if (
        (
          oppKey &&
          coveredEntities[oppKey]
        ) ||
        (
          leadKey &&
          coveredEntities[leadKey]
        )
      ) {
        return;
      }

      const due =
        new Date(
          a.nextActionDate
        );

      const delta =
        daysBetween_(
          now,
          due
        );

      const account =
        accountById[a.accountId] ||
        (
          linkedOpp
            ? accountById[linkedOpp.accountId]
            : null
        ) ||
        {};

      const item = {
        source:'legacy',
        taskId:'',
        activityId:a.activityId,
        ownerId:a.ownerId || '',
        ownerName:ownerNameOf(a.ownerId),
        kind:linkedOpp
          ? 'opportunity'
          : 'lead',
        opportunityId:linkedOpp
          ? linkedOpp.opportunityId
          : '',
        leadId:a.leadId || '',
        accountId:
          a.accountId ||
          (
            linkedOpp
              ? linkedOpp.accountId || ''
              : ''
          ),
        contactId:a.contactId || '',
        accountName:
          account.accountName ||
          lead.accountName ||
          '-',
        title:
          a.content ||
          '후속 연락',
        taskType:
          inferTaskType_(
            a.content
          ),
        stage:linkedOpp
          ? linkedOpp.stage
          : lead.status || '',
        actionState:
          delta < 0
            ? 'overdue'
            : delta === 0
              ? 'today'
              : 'scheduled',
        actionLabel:
          delta < 0
            ? Math.abs(delta) + '일 지연'
            : delta === 0
              ? '오늘'
              : delta === 1
                ? '내일'
                : 'D-' + delta,
        nextActionDate:ymd_(due),
        overdueDays:
          delta < 0
            ? Math.abs(delta)
            : 0,
        daysUntil:delta,
        content:'기존 Follow-up 데이터',
        staleDays:0
      };

      if (oppKey) {
        coveredEntities[oppKey] = true;
      }

      if (leadKey) {
        coveredEntities[leadKey] = true;
      }

      if (
        item.actionState === 'overdue'
      ) {
        buckets.overdue.push(item);

      } else if (
        item.actionState === 'today'
      ) {
        buckets.today.push(item);

      } else if (
        due <= horizon
      ) {
        buckets.upcoming.push(item);
      }
    });


  // 진행 중 영업건인데 열린 Task/Legacy Follow-up이 없으면 경고.
  opps
    .filter(o=>
      (
        !ownerId ||
        o.ownerId === ownerId
      ) &&
      o.result !== false &&
      WON_STAGES.indexOf(
        o.stage
      ) < 0
    )
    .forEach(o=>{
      if (
        coveredEntities[
          'opp:' + o.opportunityId
        ]
      ) {
        return;
      }

      const humanActs =
        activities
          .filter(a=>
            (
              a.opportunityId ===
                o.opportunityId ||
              (
                o.leadId &&
                a.leadId ===
                  o.leadId
              )
            ) &&
            String(
              a.content || ''
            )
              .indexOf(
                '영업단계 변경:'
              ) !== 0 &&
            String(
              a.content || ''
            )
              .indexOf(
                '영업 전환 완료'
              ) !== 0
          )
          .sort(
            (a,b)=>
              new Date(b.activityDate) -
              new Date(a.activityDate)
          );

      const latest =
        humanActs[0] || null;

      const base =
        latest
          ? latest.activityDate
          : o.createdAt;

      const staleDays =
        base
          ? Math.max(
              0,
              daysBetween_(
                new Date(base),
                now
              ) || 0
            )
          : 0;

      const account =
        accountById[o.accountId] || {};

      buckets.noAction.push({
        source:'none',
        taskId:'',
        ownerId:o.ownerId || '',
        ownerName:ownerNameOf(o.ownerId),
        kind:'opportunity',
        opportunityId:o.opportunityId,
        leadId:o.leadId || '',
        accountId:o.accountId || '',
        contactId:o.contactId || '',
        accountName:
          account.accountName || '-',
        title:
          o.name || '영업건',
        taskType:'',
        stage:o.stage || '',
        actionState:'none',
        actionLabel:
          staleDays > 0
            ? '다음 할 일 없음 · ' +
              staleDays +
              '일 정체'
            : '다음 할 일 없음',
        nextActionDate:'',
        overdueDays:0,
        daysUntil:null,
        content:
          latest
            ? latest.content || ''
            : '',
        staleDays:staleDays
      });
    });


  // 아직 Opportunity 전환 전인 담당 Lead.
  leads
    .filter(l=>
      (
        !ownerId ||
        l.ownerId === ownerId
      ) &&
      !l.opportunityId &&
      l.status !== '실패' &&
      l.status !== '계약완료'
    )
    .forEach(l=>{
      if (
        coveredEntities[
          'lead:' + l.leadId
        ]
      ) {
        return;
      }

      const humanActs =
        activities
          .filter(a=>
            a.leadId ===
            l.leadId
          )
          .sort(
            (a,b)=>
              new Date(b.activityDate) -
              new Date(a.activityDate)
          );

      const latest =
        humanActs[0] || null;

      const base =
        latest
          ? latest.activityDate
          : l.inquiryDate;

      const staleDays =
        base
          ? Math.max(
              0,
              daysBetween_(
                new Date(base),
                now
              ) || 0
            )
          : 0;

      buckets.noAction.push({
        source:'none',
        taskId:'',
        ownerId:l.ownerId || '',
        ownerName:ownerNameOf(l.ownerId),
        kind:'lead',
        opportunityId:'',
        leadId:l.leadId,
        accountId:l.accountId || '',
        contactId:'',
        accountName:l.accountName || '-',
        title:
          (l.product || '서비스') +
          ' 도입문의',
        taskType:'',
        stage:l.status || '신규',
        actionState:'none',
        actionLabel:
          latest
            ? '다음 할 일 없음'
            : '첫 연락 필요',
        nextActionDate:'',
        overdueDays:0,
        daysUntil:null,
        content:
          latest
            ? latest.content || ''
            : l.inquiryContent || '',
        staleDays:staleDays
      });
    });


  const endingSoon =
    listContracts({
      operationStatus:'운영중'
    })
      .filter(c=>{
        const opp =
          oppById[c.opportunityId];

        return (
          opp &&
          (
            !ownerId ||
            opp.ownerId === ownerId
          ) &&
          c.daysToEnd !== null &&
          c.daysToEnd >= 0 &&
          c.daysToEnd <= 90
        );
      })
      .map(c=>{
        const opp =
          oppById[c.opportunityId] ||
          {};

        return Object.assign(
          {},
          c,
          {
            ownerId:opp.ownerId || '',
            ownerName:ownerNameOf(opp.ownerId)
          }
        );
      })
      .sort(
        (a,b)=>
          a.daysToEnd -
          b.daysToEnd
      )
      .slice(0,20);


  buckets.overdue.sort(
    (a,b)=>
      String(a.nextActionDate)
        .localeCompare(
          String(b.nextActionDate)
        )
  );

  buckets.today.sort(
    (a,b)=>
      String(a.accountName)
        .localeCompare(
          String(b.accountName)
        )
  );

  buckets.upcoming.sort(
    (a,b)=>
      String(a.nextActionDate)
        .localeCompare(
          String(b.nextActionDate)
        )
  );

  buckets.noAction.sort(
    (a,b)=>
      b.staleDays -
      a.staleDays
  );


  return {
    summary:{
      overdue:buckets.overdue.length,
      today:buckets.today.length,
      upcoming:buckets.upcoming.length,
      noAction:buckets.noAction.length,
      endingSoon:endingSoon.length,
      urgent:
        buckets.overdue.length +
        buckets.today.length +
        buckets.noAction.length
    },

    overdue:
      buckets.overdue.slice(0,30),

    today:
      buckets.today.slice(0,30),

    upcoming:
      buckets.upcoming.slice(0,30),

    noAction:
      buckets.noAction.slice(0,30),

    endingSoon:
      endingSoon
  };
}


function getTodayWork(scope) {
  const me =
    currentUser_();

  const canViewAll =
    me.role === '관리자';

  const requestedScope =
    scope === 'all'
      ? 'all'
      : 'me';

  // 전사 조회는 관리자에게만 허용한다.
  // 일반 영업 사용자가 all을 넘겨도 본인 데이터로 안전하게 축소한다.
  const appliedScope =
    requestedScope === 'all' &&
    canViewAll
      ? 'all'
      : 'me';

  const work =
    getTodayWorkForOwner_(
      appliedScope === 'all'
        ? ''
        : me.userId
    );

  work.user = {
    userId:me.userId,
    name:me.name,
    role:me.role
  };

  work.scope =
    appliedScope;

  work.canViewAll =
    canViewAll;

  return work;
}


/**
 * Dashboard를 한 번의 Apps Script 호출로 가져온다.
 * getDashboard()와 getTodayWork()는 같은 실행 캐시를 공유한다.
 */
function getDashboardPageData() {
  return {
    dashboard:
      getDashboard('all'),

    myWork:
      getTodayWork('me')
  };
}


function getLeadWorkspace(leadId) {
  const d =
    getLead(leadId);

  d.tasks =
    listTasks({
      leadId:leadId,
      status:'대기'
    });

  return d;
}


/* ============================================================
 * Follow-up 하위 호환 API
 * ============================================================ */

function getFollowUps(scope) {
  const me =
    currentUser_();

  const ownerId =
    scope === 'me'
      ? me.userId
      : '';

  const now =
    today_();

  const accounts =
    readAll_('ACCOUNTS');

  const opps =
    readAll_('OPPORTUNITIES');

  const leads =
    readAll_('LEADS');

  const accountById = {};
  const oppById = {};
  const leadById = {};

  accounts.forEach(a=>{
    accountById[a.accountId] = a;
  });

  opps.forEach(o=>{
    oppById[o.opportunityId] = o;
  });

  leads.forEach(l=>{
    leadById[l.leadId] = l;
  });

  const rows = [];

  readAll_('TASKS')
    .filter(t=>
      t.status === '대기'
    )
    .filter(t=>
      !ownerId ||
      t.ownerId === ownerId
    )
    .forEach(t=>{
      if (!t.dueDate) {
        return;
      }

      const due =
        new Date(t.dueDate);

      const overdueDays =
        daysBetween_(
          due,
          now
        );

      // 대시보드 Follow-up: 지연·오늘 + 향후 7일 예정까지 포함
      // (오늘 할 일 탭의 '예정' 버킷과 동일한 창)
      if (
        overdueDays < -7
      ) {
        return;
      }

      const lead =
        leadById[t.leadId] || {};

      const opp =
        oppById[t.opportunityId] ||
        (
          lead.opportunityId
            ? oppById[lead.opportunityId]
            : null
        ) ||
        {};

      if (
        opp.opportunityId &&
        (
          opp.result === false ||
          WON_STAGES.indexOf(
            opp.stage
          ) >= 0
        )
      ) {
        return;
      }

      const account =
        accountById[t.accountId] ||
        accountById[opp.accountId] ||
        {};

      rows.push({
        taskId:t.taskId,
        activityId:'',
        accountId:
          t.accountId ||
          opp.accountId ||
          '',
        accountName:
          account.accountName ||
          lead.accountName ||
          '-',
        opportunityId:
          opp.opportunityId || '',
        opportunityName:
          opp.name || '',
        leadId:
          t.leadId ||
          opp.leadId ||
          '',
        content:t.title,
        result:'',
        nextActionDate:ymd_(due),
        overdueDays:overdueDays
      });
    });

  return rows.sort(
    (a,b)=>
      b.overdueDays -
      a.overdueDays
  );
}


/* ============================================================
 * 미대응 문의
 * ============================================================ */

function getStaleLeads(days) {
  days = days || 1;

  const acts =
    readAll_('ACTIVITIES');

  const now =
    today_();

  return readAll_('LEADS')
    .filter(l=>
      ['신규','초기연락']
        .indexOf(
          l.status
        ) >= 0
    )
    .map(l=>{
      const has =
        acts.filter(a=>
          a.leadId ===
          l.leadId
        ).length > 0;

      const elapsed =
        daysBetween_(
          new Date(
            l.inquiryDate
          ),
          now
        );

      return {
        leadId:l.leadId,
        accountName:l.accountName,
        contactName:l.contactName,
        inquiryDate:ymd_(l.inquiryDate),
        elapsed:elapsed,
        hasActivity:has,
        assigned:!!l.ownerId,
        status:l.status
      };
    })
    .filter(x=>
      (
        !x.hasActivity ||
        !x.assigned
      ) &&
      x.elapsed >= days
    )
    .sort(
      (a,b)=>
        b.elapsed -
        a.elapsed
    );
}


/* ============================================================
 * 메일 알림
 * ============================================================ */

function sendFollowUpMail() {
  const users =
    readAll_('USERS')
      .filter(u=>
        u.active === true
      );

  users.forEach(u=>{
    const work =
      getTodayWorkForOwner_(
        u.userId
      );

    const dueItems = []
      .concat(
        work.overdue || []
      )
      .concat(
        work.today || []
      )
      .slice(0,20);

    if (
      !dueItems.length &&
      !(work.noAction || []).length
    ) {
      return;
    }

    const lines = [];

    dueItems.forEach(item=>{
      lines.push(
        '· ' +
        (
          item.accountName ||
          '(고객사 미지정)'
        ) +
        ' — ' +
        item.title +
        ' (' +
        item.actionLabel +
        (
          item.nextActionDate
            ? ', ' +
              item.nextActionDate
            : ''
        ) +
        ')'
      );
    });

    (work.noAction || [])
      .slice(0,5)
      .forEach(item=>{
        lines.push(
          '· ' +
          (
            item.accountName ||
            '(고객사 미지정)'
          ) +
          ' — 다음 할 일 미등록 (' +
          (
            item.stage ||
            '진행'
          ) +
          ')'
        );
      });

    MailApp.sendEmail({
      to:u.email,

      subject:
        '[영업 CRM] 오늘 할 일 ' +
        (
          dueItems.length +
          Math.min(
            (work.noAction || []).length,
            5
          )
        ) +
        '건',

      body:
        lines.join('\n') +
        '\n\nCRM 열기: ' +
        ScriptApp
          .getService()
          .getUrl()
    });
  });
}