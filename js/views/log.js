import { $, h, clear, setStatus } from '../util/dom.js';
import { toISO, fromISO, niceDate, shortDate } from '../util/dates.js';
import { parseNum, phaseName } from '../model/calc.js';
import { state } from '../model/store.js';

let actions;
export function init(a) {
  actions = a;
  $('moreLog').addEventListener('click', () => { state.logShown += 15; render(); });
  $('logAdd').addEventListener('click', () => { $('logForm').classList.contains('hidden') ? openForm() : closeForm(); });
  $('logCancel').addEventListener('click', closeForm);
  $('logType').addEventListener('change', formType);
  $('phType').addEventListener('change', formType);
  $('logDate').addEventListener('change', formType);
  $('logForm').addEventListener('submit', save);
}
export function openForm(type) {
  $('logForm').classList.remove('hidden'); $('logDate').value = toISO(new Date());
  if (type) $('logType').value = type;
  formType();
}
function closeForm() { $('logForm').classList.add('hidden'); }
function formType() {
  const t = $('logType').value, pt = $('phType').value, month = pt === 'Bulk';
  $('logForm').querySelectorAll('[data-for]').forEach(el => el.classList.toggle('hidden', el.dataset.for !== t));
  $('phPctRow').classList.toggle('hidden', t !== 'Phase' || pt === 'Maintain');
  $('phPctLbl').textContent = month ? 'Monthly target %' : 'Weekly target %';
  $('phMaxLbl').textContent = month ? 'Max monthly %' : 'Max weekly %';
  const nm = phaseName(pt, $('logDate').value || toISO(new Date()), state.phases);
  $('phHelp').textContent = `Will be named "${nm}". ` + (pt === 'Cut' ? 'Cut goal is per week, measured from the first weigh-in of each week (Monday). Entries from the start date on are re-labelled to this phase.'
    : pt === 'Bulk' ? 'Bulk goal is per month, measured from the first weigh-in of each month. Entries from the start date on are re-labelled to this phase.'
    : 'Maintain has no % goal. Set a target average per week in History. Entries from the start date on are re-labelled to this phase.');
}

function items() {
  const out = state.log.filter(l => l.type === 'Dose' || l.type === 'Note')
    .map(l => ({ ...l, title: l.type === 'Dose' ? `${l.medication || 'T3'} ${l.value}` : l.value, sub: l.note, del: true }));
  state.phases.forEach(p => out.push({ date: p.start, type: 'Phase', title: p.name,
    sub: `${p.type}${p.pct !== null ? ` · ${p.pct}%/${p.type === 'Bulk' ? 'mo' : 'wk'}` : ''}${p.maxPct !== null ? ` (max ${p.maxPct}%)` : ''}`, del: false }));
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
export function render() {
  const f = $('logFilter'); clear(f);
  ['All', 'Dose', 'Phase', 'Note'].forEach(t => f.append(h('button', { type: 'button', 'aria-pressed': String(state.logFilter === t), style: '--c: var(--accent)',
    onclick: () => { state.logFilter = t; state.logShown = 15; render(); } }, t)));
  const box = $('logList'); clear(box);
  const list = items().filter(i => state.logFilter === 'All' || i.type === state.logFilter);
  if (!list.length) box.append(h('div', { class: 'empty', text: 'Nothing logged yet.' }));
  list.slice(0, state.logShown).forEach(i => box.append(h('div', { class: 'logitem' },
    h('div', { class: 'd', text: shortDate(i.date) + '/' + String(fromISO(i.date).getFullYear()).slice(2) }),
    h('div', {}, h('div', { class: 'tag', text: i.type }), h('div', { text: i.title }), i.sub ? h('div', { class: 'n', text: i.sub }) : null),
    i.del ? h('button', { type: 'button', 'aria-label': `Delete ${i.title}`, text: 'Delete', onclick: () => del(i) }) : h('span'))));
  const more = $('moreLog'); more.classList.toggle('hidden', list.length <= state.logShown);
  more.textContent = `Load more (${Math.max(0, list.length - state.logShown)} left)`;
}
async function del(i) {
  if (!confirm(`Delete "${i.title}" from ${niceDate(i.date)}?`)) return;
  try { await actions.deleteLog({ date: i.date, type: i.type, medication: i.medication || '', value: i.value }); }
  catch (err) { alert(err.message); }
}
async function save(ev) {
  ev.preventDefault();
  const st = $('logStatus'), btn = $('logSave'), t = $('logType').value, date = $('logDate').value;
  try {
    if (!date) throw new Error('Pick a date');
    btn.disabled = true; setStatus(st, 'Saving…');
    if (t === 'Dose') {
      const n = parseNum($('logDose').value, 0.01, 1000, 'Dose (mcg)'); if (n === null) throw new Error('Enter the new dose in mcg');
      const value = `${n}mcg`;
      await actions.saveLog({ date, type: 'Dose', medication: 'T3', value, note: '' });
    } else if (t === 'Note') {
      const value = $('logNote').value.trim(); if (!value) throw new Error('Write a note');
      await actions.saveLog({ date, type: 'Note', medication: '', value, note: '' });
    } else {
      const type = $('phType').value, name = phaseName(type, date, state.phases);
      const per = type === 'Bulk' ? 'monthly' : 'weekly';
      const pct = type === 'Maintain' ? null : parseNum($('phPct').value, 0, 10, `Target % (${per})`);
      const maxPct = type === 'Maintain' ? null : parseNum($('phMax').value, 0, 10, `Max % (${per})`);
      await actions.startPhase({ name, type, start: date, pct, maxPct });
    }
    closeForm(); ['logDose', 'logNote', 'phPct', 'phMax'].forEach(id => { $(id).value = ''; });
    setStatus(st, '');
  } catch (err) { setStatus(st, err.message, 'err'); }
  finally { btn.disabled = false; }
}
