(() => {
'use strict';
const API = (window.TRACKER_API || '').trim();
const DEMO = window.TRACKER_DEMO === true;
const KEY_STORE = 'tracker.passcode', CHART_STORE = 'tracker.chart';
const $ = id => document.getElementById(id);
const state = { entries: [], log: [], phases: [], targets: [], key: '', view: 'today',
                dayPage: 1, weekPage: 1, logShown: 15, logFilter: 'All', segment: 'days' };

/* ---------- tiny DOM helpers (text only, never innerHTML) ---------- */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  kids.flat().forEach(c => { if (c !== null && c !== undefined && c !== false) el.append(c); });
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs, text) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
}
const clear = el => { while (el.firstChild) el.removeChild(el.firstChild); };
const setStatus = (el, msg, kind) => { el.textContent = msg || ''; el.className = 'status' + (kind ? ' ' + kind : ''); };

/* ---------- dates (local calendar dates, no timezone math) ---------- */
const pad = n => String(n).padStart(2, '0');
const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromISO = x => { const [y, m, d] = x.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (x, n) => { const d = fromISO(x); d.setDate(d.getDate() + n); return toISO(d); };
const weekStart = x => addDays(x, -((fromISO(x).getDay() + 6) % 7));
const isoFromDay = n => new Date(Math.round(n) * 864e5).toISOString().slice(0, 10);
const dayNum = x => { const [y, m, d] = x.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const niceDate = x => fromISO(x).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const shortDate = x => { const d = fromISO(x); return `${d.getMonth() + 1}/${d.getDate()}`; };
const f1 = n => (n === null || n === undefined ? '—' : Number(n).toFixed(1));
const signed = (n, d = 1) => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(d);

/* ---------- API ---------- */
async function api(action, payload) {
  if (DEMO) return window.DemoBackend.call(action, payload);
  if (!API) throw new Error('config.js has no API address yet');
  let res;
  if (action === 'load') res = await fetch(`${API}?action=load&key=${encodeURIComponent(state.key)}`);
  else res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                                body: JSON.stringify({ key: state.key, action, ...payload }) });
  if (!res.ok) throw new Error('Network error ' + res.status);
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data;
}
async function reload() {
  const d = await api('load');
  state.entries = d.entries; state.log = d.log; state.phases = d.phases; state.targets = d.targets;
}

/* ---------- lookups ---------- */
const entryFor = d => state.entries.find(e => e.date === d);
const phaseObj = name => state.phases.find(p => p.name === name);
function phaseFor(d) {
  const p = state.phases.find(p => p.start <= d && (!p.end || d <= p.end));
  if (p) return p.name;
  const sorted = [...state.phases].sort((a, b) => (a.start < b.start ? -1 : 1));
  let last = null;
  for (const p of sorted) if (p.start <= d) last = p;
  return (last || sorted[sorted.length - 1] || {}).name || '';
}
function latestPhaseName() {
  return [...state.phases].sort((a, b) => (a.start < b.start ? 1 : -1))[0]?.name || '';
}
function doseFor(d) {
  let cur = null;
  for (const x of state.log) if (x.type === 'Dose' && x.date <= d) cur = x; // log is oldest-first
  return cur;
}
function targetFor(weekISO, ph) {
  const floor = ph ? weekStart(ph.start) : '';          // never carry a target over from an earlier phase
  let t = null;
  for (const x of state.targets) if (x.week <= weekISO && x.week >= floor) t = x; // oldest-first
  return t ? t.target : null;
}

/* ---------- weekly calculations ---------- */
function weeksFor(name) {
  const ph = phaseObj(name), by = {};
  state.entries.filter(e => e.phase === name).forEach(e => { (by[weekStart(e.date)] ||= []).push(e); });
  const out = []; let prevAvg = null;
  for (const k of Object.keys(by).sort()) {
    const ws = by[k].sort((a, b) => (a.date < b.date ? -1 : 1)).filter(e => e.weight !== null).map(e => e.weight);
    const w = { week: k, count: ws.length, avg: null, low: null, high: null, start: null, last: null,
                target: null, limit: null, deltaPct: null, vsTarget: null, kind: ph ? ph.type : 'Maintain' };
    if (ws.length) {
      w.avg = ws.reduce((a, b) => a + b, 0) / ws.length; w.low = Math.min(...ws); w.high = Math.max(...ws);
      w.start = ws[0]; w.last = ws[ws.length - 1];
    }
    const pctPhase = ph && (ph.type === 'Cut' || ph.type === 'Bulk') && ph.pct !== null;
    if (pctPhase && w.start !== null) {
      const sign = ph.type === 'Cut' ? -1 : 1;
      w.target = w.start * (1 + sign * ph.pct / 100);
      if (ph.maxPct !== null) w.limit = w.start * (1 + sign * ph.maxPct / 100);
      w.vsTarget = w.last - w.target;           // latest weight against end-of-week target
    } else if (!pctPhase) {
      w.target = targetFor(k, ph);
      if (w.target !== null && w.avg !== null) w.vsTarget = w.avg - w.target; // weekly average against target average
    }
    if (w.avg !== null) { if (prevAvg !== null) w.deltaPct = (w.avg - prevAvg) / prevAvg * 100; prevAvg = w.avg; }
    out.push(w);
  }
  return out;
}

function stat(k, v, sub, cls) {
  return h('div', { class: 'stat' }, h('div', { class: 'k', text: k }),
           h('div', { class: 'v' + (cls ? ' ' + cls : '') }, v, sub ? h('small', { text: ' ' + sub }) : null));
}
function weekCard(w, title, phaseName) {
  const ph = phaseObj(phaseName), pctPhase = ph && (ph.type === 'Cut' || ph.type === 'Bulk') && ph.pct !== null;
  const card = h('div', { class: 'card wk' });
  card.append(h('h3', {}, h('span', { text: title }), h('span', { text: `${w.count} weigh-in${w.count === 1 ? '' : 's'}` })));
  if (w.avg === null) { card.append(h('div', { class: 'hint', text: 'No weights logged this week yet.' })); }
  else {
    const g = h('div', { class: 'stats' });
    g.append(stat('Weekly average', f1(w.avg), 'lb'));
    g.append(stat('Low / high', `${f1(w.low)} / ${f1(w.high)}`));
    g.append(stat('vs last week', w.deltaPct === null ? '—' : signed(w.deltaPct, 2) + '%'));
    if (w.target !== null) {
      g.append(stat(pctPhase ? 'End-of-week target' : 'Target average', f1(w.target), 'lb'));
      const good = pctPhase ? (ph.type === 'Cut' ? w.vsTarget <= 0 : w.vsTarget >= 0) : Math.abs(w.vsTarget) <= 1;
      g.append(stat(pctPhase ? 'Latest vs target' : 'Average vs target', signed(w.vsTarget), 'lb', good ? 'good' : 'bad'));
    }
    if (w.limit !== null) g.append(stat(ph.type === 'Cut' ? 'Max-loss floor' : 'Max-gain ceiling', f1(w.limit), 'lb'));
    card.append(g);
  }
  if (!pctPhase && ph) card.append(targetEditor(w.week, w.target));
  return card;
}
function targetEditor(week, current) {
  const wrap = h('div', { class: 'wkact' });
  const btn = h('button', { type: 'button', class: 'link', text: current === null ? 'Set target for this week' : 'Change target' });
  const form = h('div', { class: 'row two hidden' });
  const input = h('input', { inputmode: 'decimal', placeholder: 'e.g. 170', 'aria-label': 'Target average for the week' });
  const save = h('button', { type: 'button', class: 'primary', text: 'Save target' });
  const st = h('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
  form.append(input, save);
  btn.addEventListener('click', () => { form.classList.toggle('hidden'); if (!form.classList.contains('hidden')) input.focus(); });
  save.addEventListener('click', async () => {
    try {
      const v = Number(input.value);
      if (!isFinite(v) || v < 50 || v > 500) throw new Error('Target should be between 50 and 500');
      save.disabled = true; setStatus(st, 'Saving…');
      await api('saveTarget', { target: { week, target: v } });
      await reload(); renderCurrent();
    } catch (err) { setStatus(st, err.message, 'err'); save.disabled = false; }
  });
  wrap.append(btn, form, st);
  return wrap;
}

/* ---------- view switching ---------- */
function showView(v) {
  state.view = v;
  document.querySelectorAll('.view').forEach(el => el.classList.toggle('hidden', el.id !== 'view-' + v));
  document.querySelectorAll('#tabbar button').forEach(b => b.setAttribute('aria-current', b.dataset.view === v ? 'page' : 'false'));
  renderCurrent(); window.scrollTo(0, 0);
}
function renderCurrent() {
  fillPhaseSelects();
  ({ today: renderToday, history: renderHistory, chart: renderChart, log: renderLog })[state.view]();
}
function fillSelect(sel, opts, wanted) {
  const keep = wanted !== undefined ? wanted : sel.value;
  clear(sel);
  opts.forEach(([v, label]) => sel.append(h('option', { value: v, text: label })));
  if (opts.some(([v]) => v === keep)) sel.value = keep;
}
function fillPhaseSelects() {
  const names = [...state.phases].sort((a, b) => (a.start < b.start ? 1 : -1)).map(p => [p.name, p.name]);
  const cur = latestPhaseName();
  fillSelect($('histPhase'), [['__all', 'All phases'], ...names], $('histPhase').dataset.init ? undefined : cur);
  $('histPhase').dataset.init = '1';
  fillSelect($('chartPhase'), [['__all', 'All phases'], ...names], $('chartPhase').dataset.init ? undefined : cur);
  $('chartPhase').dataset.init = '1';
}

/* ---------- TODAY ---------- */
function renderToday() {
  const d = $('date').value;
  if (!d) return;
  const e = entryFor(d);
  $('weight').value = e && e.weight !== null ? e.weight : '';
  $('wake').value = e && e.wakingTemp !== null ? e.wakingTemp : '';
  $('eat').value = e && e.eatingTemp !== null ? e.eatingTemp : '';
  $('notes').value = e ? e.notes : '';
  $('editing').classList.toggle('hidden', !e);
  $('deleteBtn').classList.toggle('hidden', !e);
  $('doseNew').classList.add('hidden'); $('doseInput').value = ''; $('doseToggle').textContent = 'Dose changed today';
  const dose = doseFor(d);
  $('doseLabel').textContent = dose ? `${dose.medication || 'T3'} · ${dose.value}` : 'None logged yet';
  const names = [...state.phases].sort((a, b) => (a.start < b.start ? 1 : -1)).map(p => p.name);
  const ph = e && e.phase ? e.phase : phaseFor(d);
  if (ph && !names.includes(ph)) names.unshift(ph);
  fillSelect($('phase'), names.length ? names.map(n => [n, n]) : [['', 'No phases yet']], ph);
  $('phaseChip').textContent = ph; $('phaseChip').classList.toggle('hidden', !ph);
  renderAverages();
  setStatus($('status'), '');
}
/* Averages card: this week so far vs last week and vs last calendar month, with arrows. */
const mean = (list, key) => { const v = list.map(e => e[key]).filter(x => x !== null && x !== undefined); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; };
function renderAverages() {
  const box = $('avgCard'); clear(box);
  const today = toISO(new Date()), ws = weekStart(today), lw = addDays(ws, -7);
  const first = new Date(fromISO(today).getFullYear(), fromISO(today).getMonth() - 1, 1);
  const mStart = toISO(first), mEnd = toISO(new Date(first.getFullYear(), first.getMonth() + 1, 1));
  const mLabel = first.toLocaleDateString(undefined, { month: 'short' });
  const now = state.entries.filter(e => e.date >= ws && e.date <= today);
  const last = state.entries.filter(e => e.date >= lw && e.date < ws);
  const month = state.entries.filter(e => e.date >= mStart && e.date < mEnd);
  box.append(h('h2', {}, h('span', { text: 'Averages' }), h('span', { text: 'arrow = current vs that period' })));
  const metrics = [['weight', 'Weight', 'lb', 1, 0.05], ['wakingTemp', 'Waking temp', '°F', 2, 0.005], ['eatingTemp', 'After eating', '°F', 2, 0.005]];
  const tbl = h('table', { class: 'avgtbl' });
  tbl.append(h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: '' }), h('th', { scope: 'col', text: 'Current' }),
    h('th', { scope: 'col', text: 'Last week' }), h('th', { scope: 'col', text: 'Last month' }))));
  const body = h('tbody');
  metrics.forEach(([key, label, unit, dp, eps]) => {
    const cur = mean(now, key);
    const cell = list => {
      const b = mean(list, key); let arrow = '', aria = null;
      if (cur !== null && b !== null) {
        const d = cur - b;
        if (Math.abs(d) < eps) { arrow = '→'; aria = 'current average is about the same'; }
        else if (d > 0) { arrow = '↑'; aria = 'current average is higher'; }
        else { arrow = '↓'; aria = 'current average is lower'; }
      }
      return h('td', {}, h('span', { text: b === null ? '—' : b.toFixed(dp) }), arrow ? h('span', { class: 'arrow', text: ' ' + arrow, 'aria-label': aria }) : null);
    };
    body.append(h('tr', {}, h('th', { scope: 'row' }, label, h('small', { text: ' ' + unit })),
      h('td', { class: 'curv', text: cur === null ? '—' : cur.toFixed(dp) }), cell(last), cell(month)));
  });
  tbl.append(body);
  box.append(tbl);
  box.append(h('div', { class: 'hint', text: `Current = this week so far (Mon–today). Last month = ${mLabel}.` }));
}
function parseNum(v, lo, hi, name) {
  const t = String(v).trim();
  if (!t) return null;
  const n = Number(t);
  if (!isFinite(n) || n < lo || n > hi) throw new Error(`${name} should be between ${lo} and ${hi}`);
  return n;
}
async function saveEntry(ev) {
  ev.preventDefault();
  const st = $('status'), btn = $('saveBtn');
  try {
    const date = $('date').value;
    if (!date) throw new Error('Pick a date');
    const weight = parseNum($('weight').value, 50, 500, 'Weight');
    const wakingTemp = parseNum($('wake').value, 90, 110, 'Waking temp');
    const eatingTemp = parseNum($('eat').value, 90, 110, 'Eating temp');
    if (weight === null && wakingTemp === null && eatingTemp === null) throw new Error('Enter at least one reading');
    const newDose = !$('doseNew').classList.contains('hidden') && $('doseInput').value.trim();
    btn.disabled = true; setStatus(st, 'Saving…');
    let doseText;
    if (newDose) {
      const rec = { date, type: 'Dose', medication: 'T3', value: newDose, note: '' };
      await api('saveLog', { log: rec });
      const i = state.log.findIndex(x => x.date === date && x.type === 'Dose' && x.medication === 'T3');
      if (i >= 0) state.log[i] = rec; else { state.log.push(rec); state.log.sort((a, b) => (a.date < b.date ? -1 : 1)); }
      doseText = newDose;
    } else { const cur = doseFor(date); doseText = cur ? cur.value : ''; }
    const entry = { date, phase: $('phase').value, weight, wakingTemp, eatingTemp, dose: doseText, notes: $('notes').value.trim() };
    const r = await api('saveEntry', { entry });
    const i = state.entries.findIndex(e => e.date === date);
    if (i >= 0) state.entries[i] = entry; else state.entries.push(entry);
    state.entries.sort((a, b) => (a.date < b.date ? 1 : -1));
    renderToday();
    setStatus(st, r.created ? 'Saved' : 'Updated', 'ok');
  } catch (err) { setStatus(st, err.message, 'err'); }
  finally { btn.disabled = false; }
}
async function deleteEntry() {
  const date = $('date').value;
  if (!confirm(`Delete the entry for ${niceDate(date)}?`)) return;
  try {
    setStatus($('status'), 'Deleting…');
    await api('deleteEntry', { date });
    state.entries = state.entries.filter(e => e.date !== date);
    renderToday(); setStatus($('status'), 'Deleted', 'ok');
  } catch (err) { setStatus($('status'), err.message, 'err'); }
}

/* ---------- HISTORY ---------- */
function histPhaseName() { const v = $('histPhase').value; return v === '__all' ? '' : v; }
function renderHistory() {
  const days = state.segment === 'days';
  $('seg-days').setAttribute('aria-selected', days); $('seg-weeks').setAttribute('aria-selected', !days);
  $('histDays').classList.toggle('hidden', !days); $('histWeeks').classList.toggle('hidden', days);
  days ? renderDays() : renderWeeks();
}
const DAY_PAGE = 15, WEEK_PAGE = 4;
function pager(box, page, pages, onChange) {
  clear(box);
  if (pages <= 1) return;
  box.append(h('button', { type: 'button', text: '← Newer', disabled: page <= 1, onclick: () => onChange(page - 1) }),
             h('span', { text: `Page ${page} of ${pages}` }),
             h('button', { type: 'button', text: 'Older →', disabled: page >= pages, onclick: () => onChange(page + 1) }));
}
function renderDays() {
  const box = $('dayList'); clear(box);
  const ph = histPhaseName();
  const list = state.entries.filter(e => !ph || e.phase === ph);
  const pages = Math.max(1, Math.ceil(list.length / DAY_PAGE)); state.dayPage = Math.min(state.dayPage, pages);
  if (!list.length) box.append(h('div', { class: 'empty', text: 'No entries yet.' }));
  list.slice((state.dayPage - 1) * DAY_PAGE, state.dayPage * DAY_PAGE).forEach(e => {
    const temps = [e.wakingTemp, e.eatingTemp].map(x => (x === null ? '–' : x)).join(' / ');
    box.append(h('button', { type: 'button', class: 'item', onclick: () => { $('date').value = e.date; showView('today'); } },
      h('span', { class: 'd', text: niceDate(e.date) }),
      h('span', { class: 'w' }, e.weight !== null ? `${e.weight} lb` : '—', ph ? null : h('span', { class: 'ph', text: e.phase })),
      h('span', { class: 't', text: (e.wakingTemp !== null || e.eatingTemp !== null ? temps + '°F' : '') + (e.dose ? `  ${e.dose}` : '') })));
  });
  pager($('pagerDays'), state.dayPage, pages, p => { state.dayPage = p; renderDays(); window.scrollTo(0, 0); });
}
function renderWeeks() {
  const box = $('weekList'); clear(box);
  const name = histPhaseName() || latestPhaseName();
  if (!histPhaseName() && name) box.append(h('div', { class: 'hint', text: `Weekly stats are per phase, showing ${name}.` }));
  const weeks = weeksFor(name).reverse();
  const pages = Math.max(1, Math.ceil(weeks.length / WEEK_PAGE)); state.weekPage = Math.min(state.weekPage, pages);
  if (!weeks.length) box.append(h('div', { class: 'empty', text: 'No weeks yet.' }));
  weeks.slice((state.weekPage - 1) * WEEK_PAGE, state.weekPage * WEEK_PAGE).forEach(w => box.append(weekCard(w, `Week of ${shortDate(w.week)}`, name)));
  pager($('pagerWeeks'), state.weekPage, pages, p => { state.weekPage = p; renderWeeks(); window.scrollTo(0, 0); });
}

/* ---------- CHART ---------- */
const SERIES = [
  ['weight', 'Weight', '--c-weight', true], ['avg', 'Weekly average', '--c-avg', true], ['target', 'Target', '--c-target', true],
  ['wake', 'Waking temp', '--c-wake', false], ['eat', 'After-eating temp', '--c-eat', false], ['marks', 'Changes', '--c-mark', true]
];
let chartOn = Object.fromEntries(SERIES.map(([k, , , d]) => [k, d]));
try { Object.assign(chartOn, JSON.parse(localStorage.getItem(CHART_STORE) || '{}')); } catch (e) { /* ignore */ }

function renderChart() {
  const chips = $('chartChips'); clear(chips);
  SERIES.forEach(([k, label, cv]) => chips.append(h('button', { type: 'button', 'aria-pressed': String(chartOn[k]), style: `--c: var(${cv})`,
    onclick: () => { chartOn[k] = !chartOn[k]; try { localStorage.setItem(CHART_STORE, JSON.stringify(chartOn)); } catch (e) {} renderChart(); } },
    h('span', { class: 'dot' }), label)));
  drawChart();
}
function niceTicks(lo, hi, n = 5) {
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const raw = (hi - lo) / (n - 1), mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(x => x >= raw) || raw;
  const a = Math.floor(lo / step) * step, out = [];
  for (let v = a; v <= hi + step * 0.5 && out.length < 12; v += step) out.push(+v.toFixed(6));
  return out;
}
function drawChart() {
  const svg = $('chart'); clear(svg);
  const sel = $('chartPhase').value, names = sel === '__all' ? state.phases.map(p => p.name) : [sel];
  const es = state.entries.filter(e => names.includes(e.phase)).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!es.length) { svg.setAttribute('viewBox', '0 0 320 120'); svg.append(s('text', { x: 160, y: 60, 'text-anchor': 'middle' }, 'No entries for this phase yet.')); return; }
  const W = Math.max(300, Math.round((svg.parentElement.clientWidth || 360) - 20)), H = Math.round(Math.min(400, Math.max(260, W * 0.78)));
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const tempOn = chartOn.wake || chartOn.eat;
  const L = 44, R = tempOn ? 44 : 14, B = 28, markRows = chartOn.marks ? 3 : 0, T = 12 + markRows * 12;
  const d0 = dayNum(es[0].date), d1 = Math.max(dayNum(es[es.length - 1].date), d0 + 1);
  const X = day => L + (day - d0) / (d1 - d0) * (W - L - R);

  const weeks = names.flatMap(n => weeksFor(n));
  const wVals = [];
  if (chartOn.weight) es.forEach(e => e.weight !== null && wVals.push(e.weight));
  if (chartOn.avg) weeks.forEach(w => w.avg !== null && wVals.push(w.avg));
  if (chartOn.target) weeks.forEach(w => w.target !== null && wVals.push(w.target));
  if (!wVals.length) es.forEach(e => e.weight !== null && wVals.push(e.weight));
  const wt = niceTicks(Math.min(...wVals) - 0.4, Math.max(...wVals) + 0.4);
  const Yw = v => T + (1 - (v - wt[0]) / (wt[wt.length - 1] - wt[0])) * (H - T - B);
  const tVals = [];
  es.forEach(e => { if (chartOn.wake && e.wakingTemp !== null) tVals.push(e.wakingTemp); if (chartOn.eat && e.eatingTemp !== null) tVals.push(e.eatingTemp); });
  const tt = tVals.length ? niceTicks(Math.min(...tVals) - 0.1, Math.max(...tVals) + 0.1) : [96, 98];
  const Yt = v => T + (1 - (v - tt[0]) / (tt[tt.length - 1] - tt[0])) * (H - T - B);

  wt.forEach(v => { svg.append(s('line', { class: 'grid', x1: L, x2: W - R, y1: Yw(v), y2: Yw(v) })); svg.append(s('text', { x: L - 6, y: Yw(v) + 4, 'text-anchor': 'end' }, String(+v.toFixed(1)))); });
  if (tempOn) tt.forEach(v => svg.append(s('text', { x: W - R + 6, y: Yt(v) + 4, 'text-anchor': 'start', style: 'fill:var(--c-wake)' }, String(+v.toFixed(1)))));
  for (let i = 0; i < 5; i++) { const day = d0 + (d1 - d0) * i / 4; svg.append(s('text', { x: X(day), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === 4 ? 'end' : 'middle' }, shortDate(isoFromDay(day)))); }

  const poly = (pts, cls) => pts.length > 1 && svg.append(s('polyline', { class: cls, points: pts.map(p => p.join(',')).join(' ') }));
  const dots = (pts, cls, r) => pts.forEach(p => svg.append(s('circle', { class: cls, cx: p[0], cy: p[1], r })));
  const many = es.length > 120;

  if (chartOn.marks) {
    const marks = [...state.log.filter(l => l.type === 'Dose').map(l => ({ date: l.date, label: `${l.medication || 'T3'} ${l.value}` })),
                   ...state.phases.map(p => ({ date: p.start, label: p.name }))].filter(m => dayNum(m.date) >= d0 && dayNum(m.date) <= d1).sort((a, b) => (a.date < b.date ? -1 : 1));
    marks.forEach((m, i) => {
      const x = X(dayNum(m.date)), row = i % markRows;
      svg.append(s('line', { class: 'mark', x1: x, x2: x, y1: 12 + row * 12 + 2, y2: H - B }));
      svg.append(s('text', { class: 'marktxt', x: x + 3, y: 12 + row * 12 + 8, 'text-anchor': x > W - 90 ? 'end' : 'start', dx: x > W - 90 ? -6 : 0 }, m.label.slice(0, 16)));
    });
  }
  if (chartOn.target) weeks.filter(w => w.target !== null).forEach(w => {
    const x0 = X(Math.max(dayNum(w.week), d0)), x1 = X(Math.min(dayNum(w.week) + 6.9, d1));
    svg.append(s('line', { class: 's-target', x1: x0, x2: x1, y1: Yw(w.target), y2: Yw(w.target) }));
  });
  if (chartOn.weight) { const pts = es.filter(e => e.weight !== null).map(e => [X(dayNum(e.date)), Yw(e.weight)]); poly(pts, 's-weight'); dots(pts, 'dot-weight', many ? 1.6 : 2.6); }
  if (chartOn.avg) { const pts = weeks.filter(w => w.avg !== null).map(w => [X(Math.min(dayNum(w.week) + 3, d1)), Yw(w.avg)]); poly(pts, 's-avg'); dots(pts, 'dot-avg', 3.8); }
  if (chartOn.wake) { const pts = es.filter(e => e.wakingTemp !== null).map(e => [X(dayNum(e.date)), Yt(e.wakingTemp)]); poly(pts, 's-wake'); dots(pts, 'dot-wake', 2.4); }
  if (chartOn.eat) { const pts = es.filter(e => e.eatingTemp !== null).map(e => [X(dayNum(e.date)), Yt(e.eatingTemp)]); poly(pts, 's-eat'); dots(pts, 'dot-eat', 2.4); }

  const guide = s('line', { class: 'guide', y1: T, y2: H - B, x1: -10, x2: -10 }); svg.append(guide);
  const show = clientX => {
    const r = svg.getBoundingClientRect(), x = (clientX - r.left) / r.width * W, day = d0 + (x - L) / (W - L - R) * (d1 - d0);
    let best = es[0], bd = Infinity;
    es.forEach(e => { const dd = Math.abs(dayNum(e.date) - day); if (dd < bd) { bd = dd; best = e; } });
    guide.setAttribute('x1', X(dayNum(best.date))); guide.setAttribute('x2', X(dayNum(best.date)));
    const bits = [niceDate(best.date)];
    if (best.weight !== null) bits.push(`${best.weight} lb`);
    if (best.wakingTemp !== null) bits.push(`waking ${best.wakingTemp}°F`);
    if (best.eatingTemp !== null) bits.push(`after eating ${best.eatingTemp}°F`);
    if (best.dose) bits.push(`T3 ${best.dose}`);
    $('readout').textContent = bits.join(' · ') + `  (${best.phase})`;
  };
  svg.onpointermove = ev => show(ev.clientX); svg.onpointerdown = ev => show(ev.clientX);
}

/* ---------- LOG ---------- */
function logItems() {
  const items = state.log.filter(l => l.type === 'Dose' || l.type === 'Note').map(l => ({ ...l, title: l.type === 'Dose' ? `${l.medication || 'T3'} ${l.value}` : l.value, sub: l.type === 'Dose' ? l.note : l.note, del: true }));
  state.phases.forEach(p => items.push({ date: p.start, type: 'Phase', title: p.name, sub: `${p.type}${p.pct !== null ? ` · ${p.pct}%/wk` : ''}${p.maxPct !== null ? ` (max ${p.maxPct}%)` : ''}`, del: false }));
  return items.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
function renderLog() {
  const f = $('logFilter'); clear(f);
  ['All', 'Dose', 'Phase', 'Note'].forEach(t => f.append(h('button', { type: 'button', 'aria-pressed': String(state.logFilter === t), style: '--c: var(--accent)',
    onclick: () => { state.logFilter = t; state.logShown = 15; renderLog(); } }, t)));
  const box = $('logList'); clear(box);
  const items = logItems().filter(i => state.logFilter === 'All' || i.type === state.logFilter);
  if (!items.length) box.append(h('div', { class: 'empty', text: 'Nothing logged yet.' }));
  items.slice(0, state.logShown).forEach(i => box.append(h('div', { class: 'logitem' },
    h('div', { class: 'd', text: shortDate(i.date) + '/' + String(fromISO(i.date).getFullYear()).slice(2) }),
    h('div', {}, h('div', { class: 'tag', text: i.type }), h('div', { text: i.title }), i.sub ? h('div', { class: 'n', text: i.sub }) : null),
    i.del ? h('button', { type: 'button', 'aria-label': `Delete ${i.title}`, text: 'Delete', onclick: () => delLog(i) }) : h('span'))));
  const more = $('moreLog'); more.classList.toggle('hidden', items.length <= state.logShown);
  more.textContent = `Load more (${Math.max(0, items.length - state.logShown)} left)`;
}
async function delLog(i) {
  if (!confirm(`Delete "${i.title}" from ${niceDate(i.date)}?`)) return;
  try { await api('deleteLog', { log: { date: i.date, type: i.type, medication: i.medication || '', value: i.value } }); await reload(); renderLog(); }
  catch (err) { alert(err.message); }
}
function logFormType() {
  const t = $('logType').value;
  $('logForm').querySelectorAll('[data-for]').forEach(el => el.classList.toggle('hidden', el.dataset.for !== t));
}
async function saveLogForm(ev) {
  ev.preventDefault();
  const st = $('logStatus'), btn = $('logSave'), t = $('logType').value, date = $('logDate').value;
  try {
    if (!date) throw new Error('Pick a date');
    btn.disabled = true; setStatus(st, 'Saving…');
    if (t === 'Dose') {
      const value = $('logDose').value.trim(); if (!value) throw new Error('Enter the new dose');
      await api('saveLog', { log: { date, type: 'Dose', medication: 'T3', value, note: '' } });
    } else if (t === 'Note') {
      const value = $('logNote').value.trim(); if (!value) throw new Error('Write a note');
      await api('saveLog', { log: { date, type: 'Note', medication: '', value, note: '' } });
    } else {
      const name = $('phName').value.trim(); if (!name) throw new Error('Name the phase');
      const pct = parseNum($('phPct').value, 0, 10, 'Weekly target %'), maxPct = parseNum($('phMax').value, 0, 10, 'Max weekly %');
      await api('startPhase', { phase: { name, type: $('phType').value, start: date, pct, maxPct } });
    }
    await reload();
    $('logForm').classList.add('hidden'); ['logDose', 'logNote', 'phName', 'phPct', 'phMax'].forEach(id => { $(id).value = ''; });
    setStatus(st, ''); renderCurrent();
  } catch (err) { setStatus(st, err.message, 'err'); }
  finally { btn.disabled = false; }
}

/* ---------- boot ---------- */
async function openApp() {
  await reload();
  $('lock').classList.add('hidden'); $('app').classList.remove('hidden'); $('tabbar').classList.remove('hidden');
  if (!$('date').value) $('date').value = toISO(new Date());
  showView(state.view);
}
function wire() {
  $('lockForm').addEventListener('submit', async ev => {
    ev.preventDefault(); state.key = $('passcode').value;
    const btn = $('unlockBtn'); btn.disabled = true; setStatus($('lockStatus'), 'Checking…');
    try { await openApp(); try { localStorage.setItem(KEY_STORE, state.key); } catch (e) {} $('passcode').value = ''; setStatus($('lockStatus'), ''); }
    catch (err) { setStatus($('lockStatus'), err.message, 'err'); }
    finally { btn.disabled = false; }
  });
  $('entryForm').addEventListener('submit', saveEntry);
  $('deleteBtn').addEventListener('click', deleteEntry);
  $('date').addEventListener('change', renderToday);
  $('phase').addEventListener('change', () => { $('phaseChip').textContent = $('phase').value; });
  $('prevDay').addEventListener('click', () => { $('date').value = addDays($('date').value || toISO(new Date()), -1); renderToday(); });
  $('nextDay').addEventListener('click', () => { $('date').value = addDays($('date').value || toISO(new Date()), 1); renderToday(); });
  $('doseToggle').addEventListener('click', () => {
    const show = $('doseNew').classList.contains('hidden');
    $('doseNew').classList.toggle('hidden', !show); $('doseToggle').textContent = show ? 'Cancel dose change' : 'Dose changed today';
    if (show) $('doseInput').focus(); else $('doseInput').value = '';
  });
  document.querySelectorAll('#tabbar button').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));
  $('seg-days').addEventListener('click', () => { state.segment = 'days'; renderHistory(); });
  $('seg-weeks').addEventListener('click', () => { state.segment = 'weeks'; renderHistory(); });
  $('histPhase').addEventListener('change', () => { state.dayPage = 1; state.weekPage = 1; renderHistory(); });
  $('chartPhase').addEventListener('change', drawChart);
  $('moreLog').addEventListener('click', () => { state.logShown += 15; renderLog(); });
  $('logAdd').addEventListener('click', () => { $('logForm').classList.toggle('hidden'); $('logDate').value = toISO(new Date()); logFormType(); });
  $('logCancel').addEventListener('click', () => $('logForm').classList.add('hidden'));
  $('logType').addEventListener('change', logFormType);
  $('logForm').addEventListener('submit', saveLogForm);
  $('lockBtn').addEventListener('click', () => {
    try { localStorage.removeItem(KEY_STORE); } catch (e) {}
    state.key = ''; $('app').classList.add('hidden'); $('tabbar').classList.add('hidden'); $('lock').classList.remove('hidden');
  });
}
let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (state.view === 'chart') drawChart(); }, 150); });
wire();
(async () => {
  if (DEMO) { $('demoBanner').classList.remove('hidden'); $('lockBtn').classList.add('hidden'); try { await openApp(); } catch (e) { setStatus($('lockStatus'), e.message, 'err'); } return; }
  let saved = '';
  try { saved = localStorage.getItem(KEY_STORE) || ''; } catch (e) {}
  state.key = saved; setStatus($('lockStatus'), 'Loading…');
  try { await openApp(); if (!saved) $('lockBtn').classList.add('hidden'); setStatus($('lockStatus'), ''); }
  catch (err) {
    state.key = '';
    const quiet = !saved && err.message === 'Wrong passcode'; // server wants a passcode: show the lock screen without an error
    setStatus($('lockStatus'), quiet ? '' : err.message, quiet ? '' : 'err');
  }
})();
})();
