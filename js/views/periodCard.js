/* Card for one period (week or month) of a phase. Shared by History. */
import { h } from '../util/dom.js';
import { f1, signed, shortDate, monthLabel } from '../util/dates.js';
import { isPctPhase } from '../model/calc.js';
import { phaseObj } from '../model/store.js';

function stat(k, v, sub, cls) {
  return h('div', { class: 'stat' }, h('div', { class: 'k', text: k }),
           h('div', { class: 'v' + (cls ? ' ' + cls : '') }, v, sub ? h('small', { text: ' ' + sub }) : null));
}
export function periodCard(w, phaseName, actions, showPhase = false) {
  const ph = phaseObj(phaseName), pct = isPctPhase(ph), month = w.kind === 'month', unit = month ? 'month' : 'week';
  const card = h('div', { class: 'card wk' });
  const when = month ? monthLabel(w.from) : `Week of ${shortDate(w.from)}`;
  card.append(h('h3', {}, h('span', { text: showPhase ? `${phaseName} · ${when}` : when }),
                          h('span', { text: `${w.count} weigh-in${w.count === 1 ? '' : 's'}` })));
  if (w.avg === null) card.append(h('div', { class: 'hint', text: `No weights logged this ${unit} yet.` }));
  else {
    const g = h('div', { class: 'stats' });
    g.append(stat(month ? 'Monthly average' : 'Weekly average', f1(w.avg), 'lb'));
    g.append(stat('Low / high', `${f1(w.low)} / ${f1(w.high)}`));
    g.append(stat(`vs last ${unit}`, w.deltaPct === null ? '—' : signed(w.deltaPct, 2) + '%'));
    if (w.target !== null) {
      g.append(stat(pct ? `End-of-${unit} target` : 'Target average', f1(w.target), 'lb'));
      const good = pct ? (ph.type === 'Cut' ? w.vsTarget <= 0 : w.vsTarget >= 0) : Math.abs(w.vsTarget) <= 1;
      g.append(stat(pct ? 'Latest vs target' : 'Average vs target', signed(w.vsTarget), 'lb', good ? 'good' : 'bad'));
    }
    if (w.limit !== null) g.append(stat(ph.type === 'Cut' ? 'Max-loss floor' : 'Max-gain ceiling', f1(w.limit), 'lb'));
    card.append(g);
  }
  if (!pct && ph) card.append(targetEditor(w.key, w.target, actions));
  return card;
}
function targetEditor(week, current, actions) {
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
      save.disabled = true; st.textContent = 'Saving…'; st.className = 'status';
      await actions.saveTarget({ week, target: v });
    } catch (err) { st.textContent = err.message; st.className = 'status err'; save.disabled = false; }
  });
  wrap.append(btn, form, st);
  return wrap;
}
