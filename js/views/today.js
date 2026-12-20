import { $, h, clear, setStatus } from '../util/dom.js';
import { toISO, addDays, niceDate } from '../util/dates.js';
import { averageWindows, mean, trend, parseNum } from '../model/calc.js';
import { state, entryFor, phaseOn, doseOn } from '../model/store.js';

let actions;
export function init(a) {
  actions = a;
  $('entryForm').addEventListener('submit', save);
  $('deleteBtn').addEventListener('click', del);
  $('date').addEventListener('change', render);
  $('prevDay').addEventListener('click', () => { $('date').value = addDays($('date').value || toISO(new Date()), -1); render(); });
  $('nextDay').addEventListener('click', () => { $('date').value = addDays($('date').value || toISO(new Date()), 1); render(); });
  $('doseLink').addEventListener('click', () => actions.goLog('Dose'));
  $('phaseLink').addEventListener('click', () => actions.goLog('Phase'));
}
export function setDate(d) { $('date').value = d; }
export function ensureDate() { if (!$('date').value) $('date').value = toISO(new Date()); }

export function render() {
  const d = $('date').value;
  if (!d) return;
  const e = entryFor(d);
  $('weight').value = e && e.weight !== null ? e.weight : '';
  $('wake').value = e && e.wakingTemp !== null ? e.wakingTemp : '';
  $('eat').value = e && e.eatingTemp !== null ? e.eatingTemp : '';
  $('notes').value = e ? e.notes : '';
  $('editing').classList.toggle('hidden', !e);
  $('deleteBtn').classList.toggle('hidden', !e);
  const dose = doseOn(d);
  $('doseLabel').textContent = dose ? `${dose.medication || 'T3'} · ${dose.value}` : 'None logged yet';
  const ph = e && e.phase ? e.phase : phaseOn(d);        // read-only: phases are managed in the Log tab
  $('phaseLabel').textContent = ph || 'No phase yet';
  $('phaseChip').textContent = ph; $('phaseChip').classList.toggle('hidden', !ph);
  renderAverages();
  setStatus($('status'), '');
}

const METRICS = [['weight', 'Weight', 'lb', 1, 0.05], ['wakingTemp', 'Waking temp', '°F', 2, 0.005], ['eatingTemp', 'After eating', '°F', 2, 0.005]];
const ARROW = { up: ['↑', 'current average is higher'], down: ['↓', 'current average is lower'], same: ['→', 'current average is about the same'] };
function renderAverages() {
  const box = $('avgCard'); clear(box);
  const { now, last, month, monthName } = averageWindows(state.entries, toISO(new Date()));
  box.append(h('h2', {}, h('span', { text: 'Averages' }), h('span', { text: 'arrow = current vs that period' })));
  const tbl = h('table', { class: 'avgtbl' });
  tbl.append(h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: '' }), h('th', { scope: 'col', text: 'Current' }),
    h('th', { scope: 'col', text: 'Last week' }), h('th', { scope: 'col', text: 'Last month' }))));
  const body = h('tbody');
  METRICS.forEach(([key, label, unit, dp, eps]) => {
    const cur = mean(now, key);
    const cell = list => {
      const b = mean(list, key), t = trend(cur, b, eps);
      return h('td', {}, h('span', { text: b === null ? '—' : b.toFixed(dp) }),
        t ? h('span', { class: 'arrow', text: ' ' + ARROW[t][0], 'aria-label': ARROW[t][1] }) : null);
    };
    body.append(h('tr', {}, h('th', { scope: 'row' }, label, h('small', { text: ' ' + unit })),
      h('td', { class: 'curv', text: cur === null ? '—' : cur.toFixed(dp) }), cell(last), cell(month)));
  });
  tbl.append(body); box.append(tbl);
  box.append(h('div', { class: 'hint', text: `Current = this week so far (Mon–today). Last month = ${monthName}.` }));
}

async function save(ev) {
  ev.preventDefault();
  const st = $('status'), btn = $('saveBtn');
  try {
    const date = $('date').value;
    if (!date) throw new Error('Pick a date');
    const weight = parseNum($('weight').value, 50, 500, 'Weight');
    const wakingTemp = parseNum($('wake').value, 90, 110, 'Waking temp');
    const eatingTemp = parseNum($('eat').value, 90, 110, 'Eating temp');
    if (weight === null && wakingTemp === null && eatingTemp === null) throw new Error('Enter at least one reading');
    btn.disabled = true; setStatus(st, 'Saving…');
    const old = entryFor(date), dose = doseOn(date);
    const entry = { date, phase: old && old.phase ? old.phase : phaseOn(date), weight, wakingTemp, eatingTemp,
                    dose: dose ? dose.value : '', notes: $('notes').value.trim() };
    const created = await actions.saveEntry(entry);
    render(); setStatus(st, created ? 'Saved' : 'Updated', 'ok');
  } catch (err) { setStatus(st, err.message, 'err'); }
  finally { btn.disabled = false; }
}
async function del() {
  const date = $('date').value;
  if (!confirm(`Delete the entry for ${niceDate(date)}?`)) return;
  try { setStatus($('status'), 'Deleting…'); await actions.deleteEntry(date); render(); setStatus($('status'), 'Deleted', 'ok'); }
  catch (err) { setStatus($('status'), err.message, 'err'); }
}
