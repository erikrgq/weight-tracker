/**
 * Daily tracker backend (weight, temperature, T3 dose, phases).
 * Bound to the Google Sheet with four tabs: Entries, Log, Phases, Targets.
 *
 * Setup: Project Settings > Script properties > add PASSCODE = <your passcode>, set REQUIRE_PASSCODE = true below.
 * Deploy: Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone.
 */

// TESTING SWITCH: set to true to require the PASSCODE script property.
const REQUIRE_PASSCODE = false;

const HEADERS = {
  Entries: ['Date', 'Phase', 'Weight', 'WakingTemp', 'EatingTemp', 'Dose', 'Notes'],
  Log: ['Date', 'Type', 'Medication', 'Value', 'Note'],          // Type: Dose | Note
  Phases: ['Name', 'Type', 'Start', 'End', 'Pct', 'MaxPct'],     // Type: Cut | Maintain | Bulk
  Targets: ['WeekStart', 'Target']                              // weekly target average (Maintain/Bulk)
};
const PHASE_TYPES = ['Cut', 'Maintain', 'Bulk'];
const LOG_TYPES = ['Dose', 'Note'];

function doGet(e) {
  try {
    checkKey_(e.parameter.key);
    if (e.parameter.action === 'load') return json_(loadAll_());
    return json_({ error: 'Unknown action' });
  } catch (err) {
    return json_({ error: String(err.message || err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const b = JSON.parse(e.postData.contents);
    checkKey_(b.key);
    lock.waitLock(10000);
    switch (b.action) {
      case 'saveEntry': return json_(saveEntry_(b.entry));
      case 'deleteEntry': return json_(deleteEntry_(b.date));
      case 'saveLog': return json_(saveLog_(b.log));
      case 'deleteLog': return json_(deleteLog_(b.log));
      case 'startPhase': return json_(startPhase_(b.phase));
      case 'saveTarget': return json_(saveTarget_(b.target));
      default: return json_({ error: 'Unknown action' });
    }
  } catch (err) {
    return json_({ error: String(err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) { /* not held */ }
  }
}

/* ---------- auth + helpers ---------- */

function checkKey_(key) {
  if (!REQUIRE_PASSCODE) return;
  const expected = PropertiesService.getScriptProperties().getProperty('PASSCODE');
  if (!expected) throw new Error('Server passcode is not set');
  if (typeof key !== 'string' || key !== expected) { Utilities.sleep(1000); throw new Error('Wrong passcode'); }
}
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function tz_() { return ss_().getSpreadsheetTimeZone(); }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function ymd_(v) { return v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy-MM-dd') : String(v || '').slice(0, 10); }
function isDate_(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
function num_(v) { return v === '' || v === null || v === undefined ? null : Number(v); }
function dayBefore_(iso) {
  const p = iso.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1, p[2] - 1));
  return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
}
function sheet_(name) {
  let sh = ss_().getSheetByName(name);
  if (!sh) { sh = ss_().insertSheet(name); sh.appendRow(HEADERS[name]); }
  return sh;
}
function rows_(sh) {
  const n = sh.getLastRow();
  return n < 2 ? [] : sh.getRange(2, 1, n - 1, HEADERS[sh.getName()].length).getValues();
}
/** 1-based sheet row of the first data row where pred(row) is true, else -1. */
function findRow_(sh, pred) {
  const r = rows_(sh);
  for (let i = 0; i < r.length; i++) if (pred(r[i])) return i + 2;
  return -1;
}
function putRow_(sh, row, values, dateCols) {
  const r = row === -1 ? sh.getLastRow() + 1 : row;
  sh.getRange(r, 1, 1, values.length).setValues([values]);
  (dateCols || []).forEach(c => sh.getRange(r, c).setNumberFormat('yyyy-mm-dd'));
  return r;
}

/* ---------- read ---------- */

function loadAll_() {
  const entries = rows_(sheet_('Entries')).filter(r => r[0] !== '').map(r => ({
    date: ymd_(r[0]), phase: String(r[1] || ''), weight: num_(r[2]), wakingTemp: num_(r[3]),
    eatingTemp: num_(r[4]), dose: String(r[5] || ''), notes: String(r[6] || '')
  })).sort((a, b) => (a.date < b.date ? 1 : -1));
  const log = rows_(sheet_('Log')).filter(r => r[0] !== '').map(r => ({
    date: ymd_(r[0]), type: String(r[1] || ''), medication: String(r[2] || ''), value: String(r[3] || ''), note: String(r[4] || '')
  })).sort((a, b) => (a.date < b.date ? -1 : 1));
  const phases = rows_(sheet_('Phases')).filter(r => r[0] !== '').map(r => ({
    name: String(r[0]), type: String(r[1] || 'Maintain'), start: ymd_(r[2]), end: ymd_(r[3]),
    pct: num_(r[4]), maxPct: num_(r[5])
  }));
  const targets = rows_(sheet_('Targets')).filter(r => r[0] !== '' && r[1] !== '').map(r => ({ week: ymd_(r[0]), target: Number(r[1]) }))
    .sort((a, b) => (a.week < b.week ? -1 : 1));
  return { entries, log, phases, targets };
}

/* ---------- write ---------- */

function saveEntry_(e) {
  if (!e || !isDate_(e.date)) throw new Error('Bad date');
  const w = num_(e.weight), a = num_(e.wakingTemp), b = num_(e.eatingTemp);
  if (w !== null && !(w >= 50 && w <= 500)) throw new Error('Weight out of range');
  if (a !== null && !(a >= 90 && a <= 110)) throw new Error('Waking temp out of range');
  if (b !== null && !(b >= 90 && b <= 110)) throw new Error('Eating temp out of range');
  if (w === null && a === null && b === null) throw new Error('Enter at least one reading');
  const sh = sheet_('Entries');
  const row = findRow_(sh, r => ymd_(r[0]) === e.date);
  putRow_(sh, row, [e.date, String(e.phase || ''), w === null ? '' : w, a === null ? '' : a, b === null ? '' : b,
                    String(e.dose || ''), String(e.notes || '').slice(0, 500)], [1]);
  return { ok: true, created: row === -1 };
}

function deleteEntry_(date) {
  if (!isDate_(date)) throw new Error('Bad date');
  const sh = sheet_('Entries');
  const row = findRow_(sh, r => ymd_(r[0]) === date);
  if (row === -1) return { ok: true, deleted: false };
  sh.deleteRow(row);
  return { ok: true, deleted: true };
}

function saveLog_(l) {
  if (!l || !isDate_(l.date)) throw new Error('Bad date');
  if (LOG_TYPES.indexOf(l.type) === -1) throw new Error('Bad log type');
  const value = String(l.value || '').trim();
  if (!value) throw new Error('Value is empty');
  const med = l.type === 'Dose' ? String(l.medication || 'T3') : '';
  const sh = sheet_('Log');
  // A dose is unique per date + medication (re-saving the same day updates it); notes always add a row.
  const row = l.type === 'Dose' ? findRow_(sh, r => ymd_(r[0]) === l.date && r[1] === 'Dose' && String(r[2]) === med) : -1;
  putRow_(sh, row, [l.date, l.type, med, value.slice(0, 200), String(l.note || '').slice(0, 300)], [1]);
  return { ok: true };
}

function deleteLog_(l) {
  if (!l || !isDate_(l.date)) throw new Error('Bad date');
  const sh = sheet_('Log');
  const row = findRow_(sh, r => ymd_(r[0]) === l.date && String(r[1]) === l.type && String(r[2]) === String(l.medication || '') && String(r[3]) === String(l.value));
  if (row === -1) return { ok: true, deleted: false };
  sh.deleteRow(row);
  return { ok: true, deleted: true };
}

function startPhase_(p) {
  if (!p || !isDate_(p.start)) throw new Error('Bad start date');
  const name = String(p.name || '').trim();
  if (!name) throw new Error('Phase needs a name');
  if (PHASE_TYPES.indexOf(p.type) === -1) throw new Error('Bad phase type');
  const pct = num_(p.pct), maxPct = num_(p.maxPct);
  [pct, maxPct].forEach(v => { if (v !== null && !(v >= 0 && v <= 10)) throw new Error('Percent out of range'); });
  const sh = sheet_('Phases');
  // Close any phase that is still open on the new start date.
  rows_(sh).forEach((r, i) => {
    if (String(r[0]) === name) return;
    const s = ymd_(r[2]), e = ymd_(r[3]);
    if (s && s < p.start && (e === '' || e >= p.start)) sh.getRange(i + 2, 4).setValue(dayBefore_(p.start)).setNumberFormat('yyyy-mm-dd');
  });
  const row = findRow_(sh, r => String(r[0]) === name);
  putRow_(sh, row, [name, p.type, p.start, '', pct === null ? '' : pct, maxPct === null ? '' : maxPct], [3, 4]);
  return { ok: true, created: row === -1 };
}

function saveTarget_(t) {
  if (!t || !isDate_(t.week)) throw new Error('Bad week');
  const v = num_(t.target);
  if (v === null || !(v >= 50 && v <= 500)) throw new Error('Target out of range');
  const sh = sheet_('Targets');
  const row = findRow_(sh, r => ymd_(r[0]) === t.week);
  putRow_(sh, row, [t.week, v], [1]);
  return { ok: true };
}
