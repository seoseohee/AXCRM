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

/** 전체 행을 객체 배열로 읽는다. */
function readAll_(name) {
  const sh = sheet_(name);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const cols = SCHEMA[name].cols;
  const values = sh.getRange(2, 1, last - 1, cols.length).getValues();
  return values
    .filter(r => String(r[0]).trim() !== '')
    .map(r => {
      const o = {};
      cols.forEach((c, i) => o[c] = r[i]);
      o._row = 0; // 아래에서 채움
      return o;
    })
    .map((o, i) => { o._row = i + 2; return o; });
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
  const email = Session.getActiveUser().getEmail();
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
