/**
 * Utils.gs
 * 시트 접근 · ID 생성 · 공통 CRUD
 * 기획서 31항: Sheets를 DB 테이블처럼 운영한다.
 */

function ss_() {
  return CFG.SPREADSHEET_ID
    ? SpreadsheetApp.openById(CFG.SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();
}

/** 시트를 가져오고, 없으면 헤더와 함께 만든다. */
function sheet_(name) {
  const s = ss_();
  let sh = s.getSheetByName(name);
  if (!sh) {
    sh = s.insertSheet(name);
    sh.getRange(1, 1, 1, SCHEMA[name].cols.length).setValues([SCHEMA[name].cols]);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, SCHEMA[name].cols.length).setFontWeight('bold').setBackground('#f1f3f9');
  }
  return sh;
}

/**
 * 전체 행을 객체 배열로 읽는다.
 * 같은 실행 안에서는 캐시를 쓴다. 대시보드처럼 한 화면에서 여러 시트를 반복해서
 * 읽는 경우 시트 접근 횟수가 크게 줄어든다. 쓰기가 일어나면 해당 시트 캐시를 버린다.
 */
const CACHE_ = {};

function readAll_(name) {
  if (CACHE_[name]) return CACHE_[name];

  const sh = sheet_(name);
  const last = sh.getLastRow();
  if (last < 2) { CACHE_[name] = []; return CACHE_[name]; }

  const cols = SCHEMA[name].cols;
  const values = sh.getRange(2, 1, last - 1, cols.length).getValues();

  // 행 번호를 먼저 매긴 뒤 빈 행을 걸러낸다.
  // 순서를 바꾸면 중간에 빈 행이 있을 때 _row 가 밀려 엉뚱한 행을 덮어쓴다.
  CACHE_[name] = values
    .map((r, i) => {
      const o = { _row: i + 2 };
      cols.forEach((c, j) => o[c] = r[j]);
      return o;
    })
    .filter(o => String(o[cols[0]]).trim() !== '');

  return CACHE_[name];
}

function dropCache_(name) {
  if (name) delete CACHE_[name]; else Object.keys(CACHE_).forEach(k => delete CACHE_[k]);
}

/** PK로 한 건 조회 */
function findById_(name, id) {
  return readAll_(name).filter(r => r[SCHEMA[name].cols[0]] === id)[0] || null;
}

/** 다음 ID 채번 (ACC-000001 형식) */
function nextId_(name) {
  const cfg = SCHEMA[name];
  const rows = readAll_(name);
  let max = 0;
  rows.forEach(r => {
    const m = String(r[cfg.cols[0]]).match(/-(\d+)$/);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return cfg.prefix + '-' + String(max + 1).padStart(6, '0');
}

/** 신규 행 저장. obj에 PK가 없으면 채번한다. */
function insert_(name, obj) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const cols = SCHEMA[name].cols;
    const pk = cols[0];
    const now = new Date();
    if (!obj[pk]) obj[pk] = nextId_(name);
    obj.createdAt = now;
    obj.updatedAt = now;
    const row = cols.map(c => obj[c] === undefined ? '' : obj[c]);
    sheet_(name).appendRow(row);
    dropCache_(name);
    return obj;
  } finally {
    lock.releaseLock();
  }
}

/** PK 기준 부분 수정 */
function update_(name, id, patch) {
  const cols = SCHEMA[name].cols;
  const rec = findById_(name, id);
  if (!rec) throw new Error(name + ' 에서 ' + id + ' 를 찾을 수 없습니다.');
  Object.keys(patch).forEach(k => {
    if (k === cols[0] || k === 'createdAt' || k === '_row') return;
    rec[k] = patch[k];
  });
  rec.updatedAt = new Date();
  const values = cols.map(c => rec[c] === undefined ? '' : rec[c]);
  sheet_(name).getRange(rec._row, 1, 1, cols.length).setValues([values]);
  dropCache_(name);
  return rec;
}

/* ---------- 값 유틸 ---------- */

function ymd_(d) {
  if (!d) return '';
  if (typeof d === 'string') return d;
  return Utilities.formatDate(new Date(d), CFG.TZ, 'yyyy-MM-dd');
}
function ymdhm_(d) {
  if (!d) return '';
  if (typeof d === 'string') return d;
  return Utilities.formatDate(new Date(d), CFG.TZ, 'yyyy-MM-dd HH:mm');
}
function ym_(d) {
  if (!d) return '';
  return Utilities.formatDate(new Date(d), CFG.TZ, 'yyyy-MM');
}
function today_() {
  return new Date(Utilities.formatDate(new Date(), CFG.TZ, 'yyyy/MM/dd'));
}
function num_(v) {
  const n = Number(String(v).replace(/[^0-9.-]/g, ''));
  return isNaN(n) ? 0 : n;
}
function daysBetween_(a, b) {
  if (!a || !b) return null;
  return Math.round((new Date(b) - new Date(a)) / 86400000);
}

/** 화면으로 넘길 때 Date를 문자열로 바꾼다 (google.script.run 직렬화 대응) */
function plain_(rows) {
  const out = Array.isArray(rows) ? rows : [rows];
  const res = out.map(r => {
    const o = {};
    Object.keys(r).forEach(k => {
      if (k === '_row') return;
      const v = r[k];
      if (v instanceof Date) {
        o[k] = /Date$|At$/.test(k) && /At$/.test(k) ? ymdhm_(v) : ymd_(v);
      } else {
        o[k] = v;
      }
    });
    return o;
  });
  return Array.isArray(rows) ? res : res[0];
}

/* ---------- 검증 (기획서 32항) ---------- */

function required_(obj, fields) {
  const miss = fields.filter(f => !obj[f] || String(obj[f]).trim() === '');
  if (miss.length) throw new Error('필수값이 비어 있습니다: ' + miss.join(', '));
}
function checkEmail_(v) {
  if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new Error('이메일 형식이 올바르지 않습니다: ' + v);
}
function checkPhone_(v) {
  if (v && !/^[0-9\-+() ]{8,20}$/.test(String(v))) throw new Error('연락처 형식이 올바르지 않습니다: ' + v);
}

/* ---------- 사용자 ---------- */

function currentUser_() {
  // 도메인 밖 접근 등으로 getActiveUser 가 빈 값을 주는 경우가 있어 실행 계정으로 대체한다.
  const email = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail();
  if (!email) throw new Error('로그인 계정을 확인할 수 없습니다. Google Workspace 계정으로 접속해 주세요.');
  const users = readAll_('USERS');
  let u = users.filter(x => x.email === email)[0];
  if (!u) {
    u = insert_('USERS', { email: email, name: email.split('@')[0], role: '영업', active: true });
  }
  return { userId: u.userId, email: u.email, name: u.name, role: u.role };
}

function isAdmin_() {
  return currentUser_().role === '관리자';
}
