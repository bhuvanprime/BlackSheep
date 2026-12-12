/**
 * BlackSheep word editor backend (Google Apps Script web app).
 *
 * Setup (once):
 *  1. Open the "BlackSheep Words" sheet > Extensions > Apps Script.
 *  2. Replace the contents of Code.gs with this file and save.
 *  3. Add an editor: fill in NEW_USERNAME / NEW_PASSWORD below, pick
 *     `addEditor` in the toolbar and press Run (approve the permissions
 *     prompt). Then blank the two values again and save. Repeat per editor.
 *  4. Deploy > New deployment > type "Web app":
 *       Execute as: Me    Who has access: Anyone
 *     Copy the Web app URL (ends in /exec) into src/admin/config.ts.
 *
 * Passwords are stored only as salted SHA-256 hashes in Script Properties.
 * Every change is recorded in a "Log" tab.
 */

const SHEET_ID = '1xI_Icc-Jorofi7XLvf2EzuHbwjfE0p8i_I3ufZxqZxw';
const WORDS_TAB = 'Words';
const LOG_TAB = 'Log';
const HEADERS = ['category_id', 'category', 'word', 'hint_1', 'hint_2', 'hint_3'];

// Fill these in only while running addEditor / removeEditor, then clear them.
const NEW_USERNAME = '';
const NEW_PASSWORD = '';

const SESSION_SECONDS = 6 * 60 * 60;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_SECONDS = 15 * 60;
const MAX_FIELD_LENGTH = 200;

// ---------- Editor management (run from the Apps Script editor) ----------

function addEditor() {
  const username = String(NEW_USERNAME).trim().toLowerCase();
  if (!username || String(NEW_PASSWORD).length < 8) {
    throw new Error('Set NEW_USERNAME and a NEW_PASSWORD of at least 8 characters first.');
  }
  const users = getUsers_();
  const salt = Utilities.getUuid();
  users[username] = { salt: salt, hash: hash_(salt, NEW_PASSWORD) };
  PropertiesService.getScriptProperties().setProperty('USERS', JSON.stringify(users));
  Logger.log('Editor "' + username + '" saved. Now clear NEW_USERNAME and NEW_PASSWORD.');
}

function removeEditor() {
  const username = String(NEW_USERNAME).trim().toLowerCase();
  const users = getUsers_();
  delete users[username];
  PropertiesService.getScriptProperties().setProperty('USERS', JSON.stringify(users));
  Logger.log('Editor "' + username + '" removed.');
}

function listEditors() {
  Logger.log(Object.keys(getUsers_()).join(', ') || '(none)');
}

// ---------- Web app entry points ----------

function doGet() {
  return json_({ ok: true, service: 'blacksheep-words' });
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    switch (body.action) {
      case 'login': return json_(login_(body));
      case 'list': return json_(withUser_(body, list_));
      case 'add': return json_(withUser_(body, add_));
      case 'save': return json_(withUser_(body, save_));
      case 'delete': return json_(withUser_(body, remove_));
      case 'logout':
        CacheService.getScriptCache().remove('tok:' + body.token);
        return json_({ ok: true });
      default: return json_({ ok: false, error: 'Unknown action' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

// ---------- Auth ----------

function login_(body) {
  const username = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');
  const cache = CacheService.getScriptCache();
  const failKey = 'fail:' + username;
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= MAX_FAILED_LOGINS) {
    return { ok: false, error: 'Too many attempts. Try again in 15 minutes.' };
  }
  const user = getUsers_()[username];
  if (!user || hash_(user.salt, password) !== user.hash) {
    cache.put(failKey, String(fails + 1), LOCKOUT_SECONDS);
    return { ok: false, error: 'Wrong username or password.' };
  }
  cache.remove(failKey);
  const token = Utilities.getUuid() + Utilities.getUuid();
  cache.put('tok:' + token, username, SESSION_SECONDS);
  return { ok: true, token: token, username: username };
}

function withUser_(body, fn) {
  const username = CacheService.getScriptCache().get('tok:' + String(body.token || ''));
  if (!username) return { ok: false, error: 'Session expired. Please log in again.', expired: true };
  return fn(body, username);
}

function getUsers_() {
  return JSON.parse(PropertiesService.getScriptProperties().getProperty('USERS') || '{}');
}

function hash_(salt, password) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + password, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

// ---------- Data ----------

function wordsSheet_() {
  return SpreadsheetApp.openById(SHEET_ID).getSheetByName(WORDS_TAB);
}

function list_() {
  const sh = wordsSheet_();
  const last = sh.getLastRow();
  const values = last < 2 ? [] : sh.getRange(2, 1, last - 1, HEADERS.length).getDisplayValues();
  const rows = [];
  values.forEach(function (v, i) {
    if (!v[0] && !v[2]) return;
    rows.push({ row: i + 2, category_id: v[0], category: v[1], word: v[2], hints: [v[3], v[4], v[5]] });
  });
  return { ok: true, rows: rows };
}

function clean_(data) {
  const out = HEADERS.map(function (h) {
    const s = String((data && data[h]) || '').replace(/\s+/g, ' ').trim();
    if (s.length > MAX_FIELD_LENGTH) throw new Error(h + ' is too long (max ' + MAX_FIELD_LENGTH + ').');
    return s;
  });
  if (!out[0] || !out[1] || !out[2]) throw new Error('Category id, category and word are required.');
  if (!/^[a-z0-9-]+$/i.test(out[0])) throw new Error('Category id may only use letters, numbers and dashes.');
  return out;
}

function writeRow_(sh, row, values) {
  const range = sh.getRange(row, 1, 1, HEADERS.length);
  range.setNumberFormat('@'); // plain text: stops "=..." becoming a formula and words becoming numbers/dates
  range.setValues([values]);
}

// The client sends the word it last saw in that row; if the row has since
// moved or changed, refuse rather than overwrite someone else's edit.
function checkRow_(sh, row, expectedWord) {
  if (!(row >= 2 && row <= sh.getLastRow())) throw new Error('That word no longer exists. Reload.');
  const current = sh.getRange(row, 3).getDisplayValue();
  if (current !== String(expectedWord || '')) throw new Error('Someone else changed this row. Reload and try again.');
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function add_(body, username) {
  return withLock_(function () {
    const values = clean_(body.data);
    const sh = wordsSheet_();
    const row = sh.getLastRow() + 1;
    writeRow_(sh, row, values);
    log_(username, 'add', values);
    return { ok: true, row: row };
  });
}

function save_(body, username) {
  return withLock_(function () {
    const values = clean_(body.data);
    const sh = wordsSheet_();
    checkRow_(sh, Number(body.row), body.expectedWord);
    writeRow_(sh, Number(body.row), values);
    log_(username, 'edit', values);
    return { ok: true };
  });
}

function remove_(body, username) {
  return withLock_(function () {
    const sh = wordsSheet_();
    const row = Number(body.row);
    checkRow_(sh, row, body.expectedWord);
    const old = sh.getRange(row, 1, 1, HEADERS.length).getDisplayValues()[0];
    sh.deleteRow(row);
    log_(username, 'delete', old);
    return { ok: true };
  });
}

function log_(username, action, values) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sh = ss.getSheetByName(LOG_TAB);
  if (!sh) {
    sh = ss.insertSheet(LOG_TAB);
    sh.appendRow(['time', 'user', 'action'].concat(HEADERS));
    sh.setFrozenRows(1);
  }
  sh.appendRow([new Date(), username, action].concat(values.map(function (v) { return "'" + v; })));
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
