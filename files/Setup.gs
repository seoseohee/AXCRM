/**
 * Setup.gs
 *   initCrm()          시트 10개 + 코드값 + 상품 + 사용자 생성
 *   seedSampleData()   화면 확인용 가짜 데이터 (문의 60여건 + 계약/매출 이력)
 *   clearSampleData()  데이터 시트 비우기
 *
 * 시더는 행을 메모리에 모아 한 번에 쓴다. appendRow를 반복하면 6분 제한에 걸린다.
 */

function initCrm() {
  Object.keys(SCHEMA).forEach(name => sheet_(name));

  if (readAll_('CODE_MASTER').length === 0) {
    const rows = [];
    Object.keys(CODES).forEach(group => {
      CODES[group].forEach((code, i) => {
        rows.push({ codeGroup: group, code: code, codeName: code, sortOrder: i + 1, active: true });
      });
    });
    bulk_('CODE_MASTER', rows);
  }

  if (readAll_('PRODUCTS').length === 0) {
    bulk_('PRODUCTS', [
      { productName:'구름EDU', option:'기본', unitPrice:19000, active:true },
      { productName:'구름EDU', option:'고급', unitPrice:25000, active:true },
      { productName:'구름EDU', option:'옵저뷰', unitPrice:30000, active:true },
      { productName:'구름DEVTH', option:'기본', unitPrice:22000, active:true },
      { productName:'아케인 컨테이너', option:'기본', unitPrice:40000, active:true },
      { productName:'부가옵션', option:'부정행위 방지 App', unitPrice:5000, active:true }
    ]);
  }

  currentUser_();
  SpreadsheetApp.getActive().toast('CRM 초기화 완료', CFG.APP_NAME, 5);
}

/* ---------- 배치 저장 헬퍼 ---------- */

function nextSeq_(name) {
  const cfg = SCHEMA[name];
  let max = 0;
  readAll_(name).forEach(r => {
    const m = String(r[cfg.cols[0]]).match(/-(\d+)$/);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return max + 1;
}

function bulk_(name, objs) {
  if (!objs || !objs.length) return objs || [];
  const cfg = SCHEMA[name], cols = cfg.cols, pk = cols[0];
  const sh = sheet_(name);
  const start = nextSeq_(name);
  const now = new Date();
  const rows = objs.map((o, i) => {
    if (!o[pk]) o[pk] = cfg.prefix + '-' + String(start + i).padStart(6, '0');
    o.createdAt = now; o.updatedAt = now;
    return cols.map(c => o[c] === undefined ? '' : o[c]);
  });
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, cols.length).setValues(rows);
  dropCache_(name);
  return objs;
}

/* ---------- 시더 ---------- */

let RND_ = 20260814;                       // 실행할 때마다 같은 데이터가 나오도록 고정 시드
function rnd_() { RND_ = (RND_ * 1103515245 + 12345) % 2147483648; return RND_ / 2147483648; }
function pick_(a) { return a[Math.floor(rnd_() * a.length)]; }
function ri_(a, b) { return a + Math.floor(rnd_() * (b - a + 1)); }
function dAgo_(n) { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(9 + (n % 8), (n * 7) % 60, 0, 0); return d; }
function dAdd_(base, n) { const d = new Date(base); d.setDate(d.getDate() + n); return d; }

const SEED_COMPANIES = [
  // 진행 중 · 최근 문의
  { co:'ABC대학교',      ty:'학교', person:'김서연', pos:'팀장',   mail:'seoyeon@abc.ac.kr',   src:'랜딩페이지', prod:'구름EDU',        opt:'고급', stage:'계약완료',      days:9,  qty:600, note:'2학기 코딩테스트 플랫폼 도입 문의' },
  { co:'가나다대학교',   ty:'학교', person:'박민준', pos:'팀장',   mail:'minjun@gnd.ac.kr',    src:'랜딩페이지', prod:'구름EDU',        opt:'기본', stage:'견적',          days:2,  qty:500, note:'500명 기준 견적 요청' },
  { co:'대한금융',       ty:'기업', person:'최우진', pos:'팀장',   mail:'woojin@dhf.co.kr',    src:'대표메일',   prod:'아케인 컨테이너', opt:'기본', stage:'소개/옵션안내', days:3,  qty:200, note:'폐쇄망 컨테이너 환경 가능 여부' },
  { co:'미래테크',       ty:'기업', person:'강수빈', pos:'매니저', mail:'subin@miraetech.com', src:'랜딩페이지', prod:'구름DEVTH',      opt:'기본', stage:'계약협의',      days:4,  qty:300, note:'신입 채용 평가 도입' },
  { co:'XYZ커머스',      ty:'기업', person:'이도현', pos:'리드',   mail:'dohyun@xyz.com',      src:'대표메일',   prod:'구름DEVTH',      opt:'기본', stage:'신규',          days:2,  qty:250, note:'개발자 채용 코딩테스트 문의' },
  { co:'한빛에듀',       ty:'기업', person:'정하윤', pos:'담당',   mail:'hayoon@hanbit.co.kr', src:'랜딩페이지', prod:'구름EDU',        opt:'기본', stage:'상담',          days:5,  qty:300, note:'플랫폼 시연 요청' },
  { co:'경일대학교',     ty:'학교', person:'오세훈', pos:'교수',   mail:'sehun@ki.ac.kr',      src:'랜딩페이지', prod:'구름EDU',        opt:'기본', stage:'견적',          days:6,  qty:800, note:'실습환경 도입 검토' },
  { co:'세종직업학교',   ty:'기관', person:'윤재호', pos:'실장',   mail:'jaeho@sejong.or.kr',  src:'기타',       prod:'구름EDU',        opt:'기본', stage:'초기연락',      days:7,  qty:200, note:'소개서·브로셔 요청' },
  { co:'그린모빌리티',   ty:'기업', person:'배지훈', pos:'팀장',   mail:'jihoon@greenm.com',   src:'랜딩페이지', prod:'구름DEVTH',      opt:'기본', stage:'상담',          days:11, qty:150, note:'경력 채용 평가 문의' },
  { co:'해든대학교',     ty:'학교', person:'서지우', pos:'주임',   mail:'jiwoo@haedeun.ac.kr', src:'랜딩페이지', prod:'구름EDU',        opt:'옵저뷰',stage:'계약협의',     days:13, qty:450, note:'감독 기능 포함 견적 요청' },
  { co:'오션소프트',     ty:'기업', person:'남기훈', pos:'이사',   mail:'kihoon@oceansoft.io', src:'대표메일',   prod:'아케인 컨테이너', opt:'기본', stage:'소개/옵션안내', days:15, qty:120, note:'사내 실습 환경 구축 문의' },

  // 계약 완료 이력
  { co:'XYZ기업',        ty:'기업', person:'한지민', pos:'팀장',   mail:'jimin@xyzcorp.com',   src:'대표메일',   prod:'구름DEVTH',      opt:'기본', stage:'계약완료', days:30,  qty:300, note:'AI 평가 도입' },
  { co:'국가교육진흥원', ty:'기관', person:'노현우', pos:'과장',   mail:'hyunwoo@nie.or.kr',   src:'기타',       prod:'구름EDU',        opt:'기본', stage:'계약완료', days:48,  qty:400, note:'공공 교육과정 실습 도입' },
  { co:'우리테크놀로지', ty:'기업', person:'조은채', pos:'매니저', mail:'eunchae@writech.com', src:'랜딩페이지', prod:'구름DEVTH',      opt:'기본', stage:'계약완료', days:72,  qty:250, note:'상반기 채용 평가' },
  { co:'남부대학교',     ty:'학교', person:'유상혁', pos:'팀장',   mail:'sanghyuk@nambu.ac.kr',src:'랜딩페이지', prod:'구름EDU',        opt:'고급', stage:'계약완료', days:96,  qty:700, note:'1학기 실습 플랫폼 도입' },
  { co:'블루카드',       ty:'기업', person:'문가온', pos:'차장',   mail:'gaon@bluecard.co.kr', src:'대표메일',   prod:'아케인 컨테이너', opt:'기본', stage:'계약완료', days:130, qty:180, note:'개발조직 실습환경' },
  { co:'정석항공고',     ty:'학교', person:'임태양', pos:'교사',   mail:'taeyang@jshs.hs.kr',  src:'랜딩페이지', prod:'구름EDU',        opt:'기본', stage:'계약완료', days:165, qty:150, note:'특성화고 코딩 수업' },
  { co:'한국폴리텍대학', ty:'학교', person:'구도윤', pos:'교수',   mail:'doyoon@kopo.ac.kr',   src:'랜딩페이지', prod:'구름EDU',        opt:'기본', stage:'계약완료', days:210, qty:520, note:'직업훈련 실습 플랫폼' },

  // 휴면 · 이탈
  { co:'서울공업고',     ty:'학교', person:'백승호', pos:'교사',   mail:'seungho@sic.hs.kr',   src:'기타',       prod:'구름EDU',        opt:'기본', stage:'계약완료', days:280, qty:150, note:'2025 실습 도입' },
  { co:'누리엔지니어링', ty:'기업', person:'권나래', pos:'부장',   mail:'narae@nurieng.co.kr', src:'대표메일',   prod:'구름DEVTH',      opt:'기본', stage:'계약완료', days:410, qty:200, note:'2024 채용 평가' },
  { co:'동해상사',       ty:'기업', person:'천민석', pos:'과장',   mail:'minseok@dhtrade.com', src:'대표메일',   prod:'구름EDU',        opt:'기본', stage:'실패', lost:'가격',         days:150, qty:100, note:'단가 협의 결렬' },
  { co:'케이랩스',       ty:'기업', person:'하윤슬', pos:'대표',   mail:'yunseul@klabs.io',    src:'랜딩페이지', prod:'구름DEVTH',      opt:'기본', stage:'실패', lost:'경쟁사 선정', days:88,  qty:80,  note:'타 플랫폼 선정' },
  { co:'서울시교육청',   ty:'기관', person:'표지안', pos:'주무관', mail:'jian@sen.go.kr',      src:'기타',       prod:'구름EDU',        opt:'기본', stage:'실패', lost:'사업 취소',   days:60,  qty:600, note:'예산 사업 취소' },
  { co:'한국산업인력공단',ty:'기관',person:'설한결', pos:'대리',   mail:'hangyeol@hrdkorea.or.kr', src:'대표메일', prod:'구름EDU',    opt:'기본', stage:'실패', lost:'일정 불일치', days:40,  qty:350, note:'도입 일정 연기' }
];

const UNIT = { '기본':19000, '고급':25000, '옵저뷰':30000 };
const UNIT_BY_PRODUCT = { '구름DEVTH':22000, '아케인 컨테이너':40000 };
const LOST_POOL = ['가격','경쟁사 선정','일정 불일치','내부 사정','사업 취소','연락 두절','기타'];
const FILLER_CO = ['우진테크','한결에듀','대성정보','서린소프트','금호아카데미','태산산업','예일직업전문학교',
  '유니콘랩','제일컴퍼니','상록대학교','도담교육원','씨앤에이치','명진기업','청림고등학교','넥스트스텝',
  '광명이앤씨','하나로시스템','성원인재개발원','비전아카데미','디에스컴퍼니'];
const FILLER_NAME = ['김도현','이서윤','박준우','정예린','최민서','강태호','조하린','윤성준','장서아','임지호'];

function unitPriceOf_(prod, opt) {
  return UNIT_BY_PRODUCT[prod] || UNIT[opt] || 19000;
}

function seedSampleData() {
  if (readAll_('ACCOUNTS').length > 0) {
    throw new Error('이미 데이터가 있습니다. clearSampleData() 를 먼저 실행하세요.');
  }
  RND_ = 20260814;
  const me = currentUser_();

  // 1) 사용자 3명
  const users = bulk_('USERS', [
    { email:'jiwon.kim@goorm.io',  name:'김지원', role:'영업',   active:true },
    { email:'woonyoung@goorm.io',  name:'박운영', role:'영업',   active:true }
  ]);
  const OWNERS = [me.userId, users[0].userId, users[1].userId];

  const accounts = [], contacts = [], leads = [], opps = [], quotes = [], contracts = [], sales = [], acts = [];
  const accIdOf = {};   // 회사명 → accountId
  let accSeq = 1, conSeq = 1, leadSeq = 1, oppSeq = 1, quoSeq = 1, ctrSeq = 1, salSeq = 1, actSeq = 1;
  const ID = (p, n) => p + '-' + String(n).padStart(6, '0');

  // 2) 시나리오 기반 데이터
  SEED_COMPANIES.forEach((c, i) => {
    const owner = OWNERS[i % OWNERS.length];
    const inquiry = dAgo_(c.days);
    const unit = unitPriceOf_(c.prod, c.opt);
    const amount = Math.round(c.qty * unit / 100000) * 100000;   // 10만원 단위 반올림
    const leadId = ID('LEAD', leadSeq++);
    const won = c.stage === '계약완료';
    const lost = c.stage === '실패';

    // 고객사 (신규 문의는 아직 전환 전)
    let accountId = '', contactId = '';
    if (c.stage !== '신규') {
      accountId = ID('ACC', accSeq++);
      accIdOf[c.co] = accountId;
      const lastContact = won ? dAgo_(Math.max(c.days - 6, 0)) : dAgo_(Math.max(c.days - 2, 0));
      accounts.push({
        accountId: accountId, accountName: c.co, accountType: c.ty,
        businessNumber: '', phone: '02-' + ri_(300, 999) + '-' + ri_(1000, 9999),
        website: '', address: '',
        customerStatus: won ? (c.days > 240 ? '휴면' : '기존') : (lost ? '휴면' : '잠재'),
        ownerId: owner, firstInquiryDate: inquiry, lastContactDate: lastContact
      });
      contactId = ID('CON', conSeq++);
      contacts.push({ contactId: contactId, accountId: accountId, name: c.person, department: '',
        position: c.pos, phone: '010-' + ri_(1000,9999) + '-' + ri_(1000,9999), email: c.mail, isPrimary: true });
    }

    leads.push({
      leadId: leadId, inquiryDate: inquiry, source: c.src, product: c.prod,
      accountName: c.co, accountType: c.ty, contactName: c.person,
      phone: '010-' + ri_(1000,9999) + '-' + ri_(1000,9999), email: c.mail,
      inquiryContent: c.note, ownerId: c.stage === '신규' ? '' : owner,
      status: c.stage, lostReason: c.lost || '',
      accountId: accountId, opportunityId: ''
    });

    if (c.stage === '신규') return;

    // 영업건
    const oppId = ID('OPP', oppSeq++);
    const oppStage = won ? (c.days > 130 ? '종료' : c.days > 20 ? '운영' : '계약완료') : c.stage;
    leads[leads.length - 1].opportunityId = oppId;
    opps.push({
      opportunityId: oppId, accountId: accountId, contactId: contactId, leadId: leadId,
      name: c.co + ' ' + c.prod + ' 도입', product: c.prod, stage: lost ? c.stage : oppStage,
      ownerId: owner, expectedAmount: amount, finalAmount: won ? amount : '',
      expectedCloseDate: dAdd_(inquiry, 20), closeDate: won ? dAdd_(inquiry, ri_(12, 25)) : (lost ? dAdd_(inquiry, 18) : ''),
      startDate: '', endDate: '', result: won ? true : (lost ? false : ''), lostReason: c.lost || '', memo: ''
    });

    // 견적 (견적 이후 단계)
    if (['견적','계약협의','계약완료'].indexOf(c.stage) >= 0) {
      const rounds = c.stage === '견적' ? 2 : 3;
      for (let r = 1; r <= rounds; r++) {
        const dc = r === rounds ? 10 : 0;
        const supply = Math.round(c.qty * unit * (1 - dc / 100));
        quotes.push({
          quoteId: ID('QUO', quoSeq++), opportunityId: oppId,
          quoteDate: dAdd_(inquiry, 5 + r * 3),
          quoteNumber: 'Q' + Utilities.formatDate(inquiry, CFG.TZ, 'yyyyMM') + '-' + String(quoSeq).padStart(2,'0'),
          product: c.prod, option: c.opt, quantity: c.qty, unitPrice: unit, discountRate: dc,
          supplyAmount: supply, vat: Math.round(supply * 0.1), totalAmount: supply + Math.round(supply * 0.1),
          status: r === rounds ? (c.stage === '견적' ? '전달' : '최종') : '수정',
          driveUrl: '', note: r === rounds ? '최종 협의안' : ''
        });
      }
    }

    // 계약 · 매출
    if (won) {
      const ctrId = ID('CTR', ctrSeq++);
      const cDate = dAdd_(inquiry, ri_(12, 25));
      const start = dAdd_(cDate, 10);
      const end = dAdd_(start, ri_(60, 150));
      const opStatus = end < new Date() ? '운영종료' : (start <= new Date() ? '운영중' : '운영예정');
      contracts.push({
        contractId: ctrId, opportunityId: oppId,
        contractNumber: 'C' + Utilities.formatDate(cDate, CFG.TZ, 'yyyy') + '-' + String(ctrSeq).padStart(4,'0'),
        contractDate: cDate, contractAmount: amount, vat: Math.round(amount * 0.1),
        totalAmount: amount + Math.round(amount * 0.1),
        startDate: start, endDate: end, status: '계약완료', operationStatus: opStatus,
        operationManager: opStatus === '운영예정' ? '' : '박운영',
        userCount: c.qty, service: c.prod + ' ' + c.opt, driveUrl: '', note: ''
      });
      opps[opps.length - 1].startDate = start;
      opps[opps.length - 1].endDate = end;
      sales.push({ salesId: ID('SAL', salSeq++), contractId: ctrId, accountId: accountId,
        salesDate: cDate, amount: amount, note: c.co + ' ' + c.prod });
    }

    // 활동이력 — 진행 건에는 다음 액션일을 남겨 Follow-up이 뜨게 한다
    const typeSeq = [['전화','부재','유선 연락 시도 (부재) → 메일 발송'],
                     ['이메일','회신대기','소개서·브로셔 발송'],
                     ['미팅','상담','플랫폼 시연 (응시자/관리자 화면)'],
                     ['이메일','회신대기','견적 전달'],
                     ['전화','상담','계약 조건 협의']];
    const n = lost ? 3 : Math.min(5, ['초기연락','상담','소개/옵션안내','견적','계약협의','계약완료'].indexOf(c.stage) + 2);
    for (let a = 0; a < n; a++) {
      const t = typeSeq[a % typeSeq.length];
      const isLast = a === n - 1;
      acts.push({
        activityId: ID('ACT', actSeq++), accountId: accountId, contactId: contactId,
        opportunityId: oppId, leadId: leadId,
        activityDate: dAdd_(inquiry, a * 3),
        activityType: t[0], result: t[1], content: t[2],
        nextActionDate: (isLast && !won && !lost) ? dAgo_(ri_(-3, 2)) : '',
        ownerId: owner
      });
    }
  });

  // 3) 볼륨용 문의 40건 — 최근 12개월에 흩뿌린다 (차트·전환율용)
  for (let i = 0; i < 40; i++) {
    const co = FILLER_CO[i % FILLER_CO.length] + (i >= FILLER_CO.length ? ' ' + (Math.floor(i / FILLER_CO.length) + 1) : '');
    const ty = pick_(['기업','학교','기관','기타']);
    const prod = pick_(['구름EDU','구름DEVTH','아케인 컨테이너']);
    const opt = prod === '구름EDU' ? pick_(['기본','고급']) : '기본';
    const unit = unitPriceOf_(prod, opt);
    const qty = ri_(80, 600);
    const amount = Math.round(qty * unit / 100000) * 100000;
    const days = ri_(10, 350);
    const inquiry = dAgo_(days);
    const owner = OWNERS[i % OWNERS.length];
    const roll = rnd_();
    const status = roll < 0.5 ? '실패' : roll < 0.72 ? '계약완료' : pick_(['상담','소개/옵션안내','견적','계약협의']);
    const won = status === '계약완료';
    const lost = status === '실패';
    const leadId = ID('LEAD', leadSeq++);

    const accountId = ID('ACC', accSeq++);
    accounts.push({
      accountId: accountId, accountName: co, accountType: ty, phone: '02-' + ri_(300,999) + '-' + ri_(1000,9999),
      customerStatus: won ? (days > 240 ? '휴면' : '기존') : (lost ? '휴면' : '잠재'),
      ownerId: owner, firstInquiryDate: inquiry, lastContactDate: dAdd_(inquiry, ri_(1, 10))
    });
    const contactId = ID('CON', conSeq++);
    const person = FILLER_NAME[i % FILLER_NAME.length];
    contacts.push({ contactId: contactId, accountId: accountId, name: person, position: pick_(['팀장','과장','주임','대리']),
      phone: '010-' + ri_(1000,9999) + '-' + ri_(1000,9999), email: 'contact' + i + '@example.com', isPrimary: true });

    leads.push({
      leadId: leadId, inquiryDate: inquiry, source: pick_(CODES.SOURCE), product: prod,
      accountName: co, accountType: ty, contactName: person,
      phone: '010-' + ri_(1000,9999) + '-' + ri_(1000,9999), email: 'contact' + i + '@example.com',
      inquiryContent: prod + ' 도입 문의', ownerId: owner, status: status,
      lostReason: lost ? pick_(LOST_POOL) : '', accountId: accountId, opportunityId: ''
    });

    const oppId = ID('OPP', oppSeq++);
    leads[leads.length - 1].opportunityId = oppId;
    opps.push({
      opportunityId: oppId, accountId: accountId, contactId: contactId, leadId: leadId,
      name: co + ' ' + prod + ' 도입', product: prod, stage: won ? '종료' : status,
      ownerId: owner, expectedAmount: amount, finalAmount: won ? amount : '',
      expectedCloseDate: dAdd_(inquiry, 20), closeDate: (won || lost) ? dAdd_(inquiry, ri_(10, 30)) : '',
      result: won ? true : (lost ? false : ''), lostReason: lost ? leads[leads.length-1].lostReason : ''
    });

    if (['견적','계약협의','계약완료'].indexOf(status) >= 0) {
      const supply = Math.round(qty * unit * 0.95);
      quotes.push({
        quoteId: ID('QUO', quoSeq++), opportunityId: oppId, quoteDate: dAdd_(inquiry, 7),
        quoteNumber: 'Q' + Utilities.formatDate(inquiry, CFG.TZ, 'yyyyMM') + '-' + String(quoSeq).padStart(2,'0'),
        product: prod, option: opt, quantity: qty, unitPrice: unit, discountRate: 5,
        supplyAmount: supply, vat: Math.round(supply*0.1), totalAmount: supply + Math.round(supply*0.1),
        status: won ? '최종' : '전달'
      });
    }

    if (won) {
      const ctrId = ID('CTR', ctrSeq++);
      const cDate = dAdd_(inquiry, ri_(10, 30));
      const start = dAdd_(cDate, 7);
      const end = dAdd_(start, ri_(60, 180));
      contracts.push({
        contractId: ctrId, opportunityId: oppId,
        contractNumber: 'C' + Utilities.formatDate(cDate, CFG.TZ, 'yyyy') + '-' + String(ctrSeq).padStart(4,'0'),
        contractDate: cDate, contractAmount: amount, vat: Math.round(amount*0.1),
        totalAmount: amount + Math.round(amount*0.1), startDate: start, endDate: end,
        status: '계약완료', operationStatus: end < new Date() ? '운영종료' : (start <= new Date() ? '운영중' : '운영예정'),
        operationManager: '박운영', userCount: qty, service: prod + ' ' + opt
      });
      sales.push({ salesId: ID('SAL', salSeq++), contractId: ctrId, accountId: accountId,
        salesDate: cDate, amount: amount, note: co + ' ' + prod });
    }

    acts.push({
      activityId: ID('ACT', actSeq++), accountId: accountId, contactId: contactId,
      opportunityId: oppId, leadId: leadId, activityDate: dAdd_(inquiry, 1),
      activityType: pick_(CODES.ACTIVITY_TYPE), result: pick_(CODES.ACTIVITY_RESULT),
      content: '초기 연락 및 니즈 확인', nextActionDate: '', ownerId: owner
    });
  }

  // 4) 재계약 이력 — 기존 고객사에 두 번째 계약을 붙여 누적 매출·재계약을 만든다
  ['ABC대학교','한국폴리텍대학','남부대학교'].forEach((co, i) => {
    const accountId = accIdOf[co];
    if (!accountId) return;
    const days = 300 + i * 60;
    const inquiry = dAgo_(days);
    const amount = [10000000, 9000000, 12000000][i];
    const oppId = ID('OPP', oppSeq++);
    opps.push({
      opportunityId: oppId, accountId: accountId, name: co + ' 이전 연도 플랫폼 도입',
      product: '구름EDU', stage: '종료', ownerId: OWNERS[i % OWNERS.length],
      expectedAmount: amount, finalAmount: amount,
      expectedCloseDate: dAdd_(inquiry, 20), closeDate: dAdd_(inquiry, 18),
      startDate: dAdd_(inquiry, 30), endDate: dAdd_(inquiry, 150), result: true
    });
    const ctrId = ID('CTR', ctrSeq++);
    contracts.push({
      contractId: ctrId, opportunityId: oppId,
      contractNumber: 'C' + Utilities.formatDate(dAdd_(inquiry,18), CFG.TZ, 'yyyy') + '-' + String(ctrSeq).padStart(4,'0'),
      contractDate: dAdd_(inquiry, 18), contractAmount: amount, vat: Math.round(amount*0.1),
      totalAmount: amount + Math.round(amount*0.1), startDate: dAdd_(inquiry, 30), endDate: dAdd_(inquiry, 150),
      status: '계약완료', operationStatus: '운영종료', operationManager: '박운영',
      userCount: 400, service: '구름EDU 기본'
    });
    sales.push({ salesId: ID('SAL', salSeq++), contractId: ctrId, accountId: accountId,
      salesDate: dAdd_(inquiry, 18), amount: amount, note: co + ' 이전 연도 계약' });
  });

  // 5) 미대응 신규 문의 3건 — 대시보드 "내 할 일"에 뜨게 한다
  [['우성전자','기업','서다인','랜딩페이지','구름DEVTH','채용 코딩테스트 도입 문의', 2],
   ['라온대학교','학교','문채원','랜딩페이지','구름EDU','2학기 실습 플랫폼 문의', 3],
   ['한독기업','기업','정우성','대표메일','아케인 컨테이너','개발환경 구축 문의', 1]].forEach(x => {
    leads.push({
      leadId: ID('LEAD', leadSeq++), inquiryDate: dAgo_(x[6]), source: x[3], product: x[4],
      accountName: x[0], accountType: x[1], contactName: x[2],
      phone: '010-' + ri_(1000,9999) + '-' + ri_(1000,9999),
      email: 'new' + leadSeq + '@example.com', inquiryContent: x[5],
      ownerId: '', status: '신규', accountId: '', opportunityId: ''
    });
  });

  // 6) 저장
  bulk_('ACCOUNTS', accounts);
  bulk_('CONTACTS', contacts);
  bulk_('LEADS', leads);
  bulk_('OPPORTUNITIES', opps);
  bulk_('QUOTES', quotes);
  bulk_('CONTRACTS', contracts);
  bulk_('SALES', sales);
  bulk_('ACTIVITIES', acts);

  SpreadsheetApp.getActive().toast(
    '샘플 생성 완료 — 문의 ' + leads.length + ' / 고객사 ' + accounts.length +
    ' / 영업건 ' + opps.length + ' / 계약 ' + contracts.length, CFG.APP_NAME, 8);

  return { leads: leads.length, accounts: accounts.length, opportunities: opps.length,
           quotes: quotes.length, contracts: contracts.length, activities: acts.length };
}

function clearSampleData() {
  ['ACCOUNTS','CONTACTS','LEADS','OPPORTUNITIES','QUOTES','CONTRACTS','SALES','ACTIVITIES'].forEach(n => {
    const sh = sheet_(n);
    if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
  });
  SpreadsheetApp.getActive().toast('샘플 데이터 삭제 완료', CFG.APP_NAME, 5);
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('영업 CRM')
    .addItem('① 초기화 (시트/코드값 생성)', 'initCrm')
    .addItem('② 샘플 데이터 생성', 'seedSampleData')
    .addSeparator()
    .addItem('샘플 데이터 삭제', 'clearSampleData')
    .addItem('트리거 설치', 'installTriggers')
    .addToUi();
}
