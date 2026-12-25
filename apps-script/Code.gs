/**
 * THE MARVEL TRACKER – Google Sheets backend (v4)
 *
 * SETUP (once)
 * 1. Create a Google Sheet. Extensions > Apps Script. Paste this file as Code.gs.
 * 2. Run setup() and approve permissions. It creates/upgrades the "Progress" sheet and sync token.
 * 3. Run showToken() and copy the token from View > Logs.
 * 4. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the /exec URL.
 * 5. In the tracker: Home > Google Sheets sync (bottom) > paste URL + token > Save and sync.
 *
 * UPGRADING FROM v1: paste this file over the old one, run setup() once (it adds the
 * rating / note / rewatches columns without touching existing rows), then
 * Deploy > Manage deployments > Edit > New version.
 * UPGRADING FROM v2/v3: paste this file over the old one, run setup() once to add
 * the episodes and episode_history columns, then deploy a new version. Existing rows are retained.
 *
 * Movie and series data lives in data.js. The "Progress" sheet stores watch state,
 * planned dates, ratings, notes and rewatch counts (with a legacy title column retained
 * for existing sheets). Columns A–E are unchanged from v1, so old clients keep working.
 */
const API_VERSION = 4;
const PROGRESS = 'Progress';
const PROG_HEADERS = ['id', 'title', 'watched', 'watched_at', 'planned_date', 'rating', 'note', 'rewatches', 'episodes', 'episode_history'];
const COLS = PROG_HEADERS.length;
const MAX_OPS = 300;
const MAX_NOTE = 500;
const MAX_ID = 100000;

function setup() {
  const ss = SpreadsheetApp.getActive();
  const prog = sheet_(ss, PROGRESS, PROG_HEADERS);
  prog.getRange('D2:E').setNumberFormat('@');     // watched_at, planned_date stay text
  prog.getRange('G2:G').setNumberFormat('@');     // note stays text (never evaluated as a formula)
  prog.getRange('I2:J').setNumberFormat('@');     // episode progress and episode history are JSON text
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SYNC_TOKEN')) {
    props.setProperty('SYNC_TOKEN', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 48));
  }
  showToken();
}

function showToken() {
  Logger.log('Sync token: ' + PropertiesService.getScriptProperties().getProperty('SYNC_TOKEN'));
}

/** Run this if you ever need a new token (the old one stops working immediately). */
function rotateToken() {
  PropertiesService.getScriptProperties().setProperty('SYNC_TOKEN', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 48));
  showToken();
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
    if (!e || !e.postData || !e.postData.contents || e.postData.contents.length > 200000) throw new Error('Bad request.');
    const b = JSON.parse(e.postData.contents);
    if (!auth_(b.token)) throw new Error('Invalid token.');
    if (b.action !== 'ops' || !Array.isArray(b.ops) || b.ops.length > MAX_OPS) throw new Error('Bad request.');
    out = withLock_(() => applyOps_(b.ops));
  } catch (err) { out = { ok: false, error: String(err.message || err) }; }
  return respond_(out);
}

function auth_(token) {
  const saved = PropertiesService.getScriptProperties().getProperty('SYNC_TOKEN');
  if (!saved || typeof token !== 'string' || token.length !== saved.length) return false;
  let diff = 0;                                    // constant-time comparison
  for (let i = 0; i < saved.length; i++) diff |= saved.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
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
  return { ok: true, v: API_VERSION, progress: readProgress_(prog), updatedAt: new Date().toISOString() };
}

function readProgress_(prog) {
  const n = Math.max(prog.getLastRow() - 1, 0);
  if (!n) return [];
  return prog.getRange(2, 1, n, COLS).getValues().map(r => ({
    id: Number(r[0]),
    w: r[2] === true || String(r[2]).toUpperCase() === 'TRUE',
    at: text_(r[3]),
    d: text_(r[4]),
    r: clampInt_(r[5], 0, 5),
    n: text_(r[6]).slice(0, MAX_NOTE),
    rw: clampInt_(r[7], 0, 99),
    e: readEpisodes_(r[8]),
    eh: readEpisodeHistory_(r[9])
  })).filter(r => r.id && (r.w || r.d || r.r || r.n || r.rw || r.e.length || Object.keys(r.eh).length));
}

function readEpisodes_(value) {
  try {
    const episodes = JSON.parse(text_(value));
    return Array.isArray(episodes) ? [...new Set(episodes.map(Number).filter(n => Number.isInteger(n) && n > 0 && n <= 500))].sort((a, b) => a - b) : [];
  } catch (_) { return []; }
}

function readEpisodeHistory_(value) {
  try {
    const history = JSON.parse(text_(value));
    if (!history || typeof history !== 'object' || Array.isArray(history)) return {};
    const out = {};
    Object.keys(history).forEach(key => {
      const episode = Number(key), at = history[key];
      if (Number.isInteger(episode) && episode > 0 && episode <= 500 && typeof at === 'string' && !isNaN(Date.parse(at))) out[episode] = new Date(at).toISOString();
    });
    return out;
  } catch (_) { return {}; }
}

function safeEpisodeHistory_(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out = {};
  Object.keys(value).forEach(key => {
    const episode = Number(key), at = value[key];
    if (Number.isInteger(episode) && episode > 0 && episode <= 500 && typeof at === 'string' && !isNaN(Date.parse(at))) out[episode] = new Date(at).toISOString();
  });
  return out;
}

function clampInt_(v, lo, hi) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : 0;
}

/** Notes are plain text: control characters are stripped and the column is formatted as text (@),
 *  so a note beginning with = + - @ is never evaluated as a formula. */
function safeNote_(s) {
  return String(s || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, MAX_NOTE);
}

function applyOps_(ops) {
  const ss = SpreadsheetApp.getActive();
  const prog = sheet_(ss, PROGRESS, PROG_HEADERS);
  const n = Math.max(prog.getLastRow() - 1, 0);
  const rows = n ? prog.getRange(2, 1, n, COLS).getValues() : [];
  const index = {};
  rows.forEach((r, i) => { index[Number(r[0])] = i; });
  let applied = 0;
  ops.forEach(op => {
    if (!op || typeof op !== 'object') return;
    const id = Number(op.id);
    if (!Number.isInteger(id) || id < 1 || id > MAX_ID) return;
    let i = index[id];
    if (i === undefined) { rows.push([id, '', false, '', '', '', '', '', '', '']); i = index[id] = rows.length - 1; }
    const r = rows[i];
    if (typeof op.w === 'boolean') { r[2] = op.w; const activityAt = typeof op.at === 'string' && !isNaN(Date.parse(op.at)) ? new Date(op.at).toISOString() : new Date().toISOString(); r[3] = (op.w || (Array.isArray(op.e) && op.e.length)) ? activityAt : ''; }
    if (typeof op.d === 'string' && (op.d === '' || /^\d{4}-\d{2}-\d{2}$/.test(op.d))) r[4] = op.d;
    if (op.r !== undefined) { const v = clampInt_(op.r, 0, 5); r[5] = v || ''; }
    if (typeof op.n === 'string') r[6] = safeNote_(op.n);
    if (op.rw !== undefined) { const v = clampInt_(op.rw, 0, 99); r[7] = v || ''; }
    if (Array.isArray(op.e)) r[8] = JSON.stringify([...new Set(op.e.map(Number).filter(v => Number.isInteger(v) && v > 0 && v <= 500))].sort((a, b) => a - b));
    if (op.eh && typeof op.eh === 'object' && !Array.isArray(op.eh)) r[9] = JSON.stringify(safeEpisodeHistory_(op.eh));
    applied++;
  });
  if (rows.length) {
    prog.getRange(2, 4, rows.length, 2).setNumberFormat('@');
    prog.getRange(2, 7, rows.length, 1).setNumberFormat('@');
    prog.getRange(2, 9, rows.length, 1).setNumberFormat('@');
    prog.getRange(2, 1, rows.length, COLS).setValues(rows);
  }
  return { ok: true, v: API_VERSION, applied: applied };
}
