/**
 * THE MARVEL TRACKER – Google Sheets backend
 *
 * SETUP (once)
 * 1. Create a Google Sheet. Extensions > Apps Script. Paste this file as Code.gs.
 * 2. Run setup() and approve permissions. It creates the "Progress" sheet and sync token.
 * 3. Run showToken() and copy the token from View > Logs.
 * 4. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the /exec URL.
 * 5. In the tracker: Home > Google Sheets sync (bottom) > paste URL + token > Save and sync.
 *
 * Movie and series data lives in data.json. The "Progress" sheet stores watch
 * state and planned dates (with a legacy title column retained for existing sheets).
 */
const PROGRESS = 'Progress';
const PROG_HEADERS = ['id','title','watched','watched_at','planned_date'];


function setup() {
  const ss = SpreadsheetApp.getActive();
  const prog = sheet_(ss, PROGRESS, PROG_HEADERS);
  prog.getRange('D2:E').setNumberFormat('@');     // watched_at, planned_date stay text
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SYNC_TOKEN')) {
    props.setProperty('SYNC_TOKEN', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 48));
  }
  showToken();
}

function showToken() {
  Logger.log('Sync token: ' + PropertiesService.getScriptProperties().getProperty('SYNC_TOKEN'));
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  let out;
  try {
    if (!auth_(p.token)) throw new Error('Invalid token.');
    if (p.action !== 'load') throw new Error('Unknown action.');
    out = withLock_(load_);
  } catch (err) { out = { ok: false, error: String(err.message || err) }; }
  return respond_(out, p.callback);
}

function doPost(e) {
  let out;
  try {
    const b = JSON.parse(e.postData.contents);
    if (!auth_(b.token)) throw new Error('Invalid token.');
    if (b.action !== 'ops' || !Array.isArray(b.ops) || b.ops.length > 300) throw new Error('Bad request.');
    out = withLock_(() => applyOps_(b.ops));
  } catch (err) { out = { ok: false, error: String(err.message || err) }; }
  return respond_(out);
}

function auth_(token) {
  const saved = PropertiesService.getScriptProperties().getProperty('SYNC_TOKEN');
  return !!saved && typeof token === 'string' && token === saved;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function respond_(obj, callback) {
  const json = JSON.stringify(obj);
  if (callback && /^[A-Za-z_$][\w$]*$/.test(callback)) {
    return ContentService.createTextOutput(callback + '(' + json + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function sheet_(ss, name, headers) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  sh.setFrozenRows(1);
  return sh;
}

function text_(v) {
  return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd') : String(v == null ? '' : v).trim();
}

function load_() {
  const ss = SpreadsheetApp.getActive();
  const prog = sheet_(ss, PROGRESS, PROG_HEADERS);
  return { ok: true, progress: readProgress_(prog), updatedAt: new Date().toISOString() };
}

function readProgress_(prog) {
  const n = Math.max(prog.getLastRow() - 1, 0);
  if (!n) return [];
  return prog.getRange(2, 1, n, 5).getValues().map(r => ({
    id: Number(r[0]), w: r[2] === true || String(r[2]).toUpperCase() === 'TRUE', at: text_(r[3]), d: text_(r[4])
  })).filter(r => r.id && (r.w || r.d));
}

function applyOps_(ops) {
  const ss = SpreadsheetApp.getActive();
  const prog = sheet_(ss, PROGRESS, PROG_HEADERS);
  const n = Math.max(prog.getLastRow() - 1, 0);
  const rows = n ? prog.getRange(2, 1, n, 5).getValues() : [];
  const index = {};
  rows.forEach((r, i) => { index[Number(r[0])] = i; });
  ops.forEach(op => {
    const id = Number(op && op.id);
    if (!Number.isInteger(id) || id < 1) return;
    let i = index[id];
    if (i === undefined) { rows.push([id, '', false, '', '']); i = index[id] = rows.length - 1; }
    const r = rows[i];
    if (typeof op.w === 'boolean') { r[2] = op.w; r[3] = op.w ? new Date().toISOString() : ''; }
    if (typeof op.d === 'string' && (op.d === '' || /^\d{4}-\d{2}-\d{2}$/.test(op.d))) r[4] = op.d;
  });
  if (rows.length) {
    prog.getRange(2, 4, rows.length, 2).setNumberFormat('@');
    prog.getRange(2, 1, rows.length, 5).setValues(rows);
  }
  return { ok: true, applied: ops.length };
}
