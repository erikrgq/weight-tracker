import { $, h, clear, fillSelect, pager } from '../util/dom.js';
import { niceDate } from '../util/dates.js';
import { periodKind } from '../model/calc.js';
import { state, phaseObj, latestPhase, periods } from '../model/store.js';
import { periodCard } from './periodCard.js';

const DAY_PAGE = 15, WEEK_PAGE = 4;
let actions;
export function init(a) {
  actions = a;
  $('seg-days').addEventListener('click', () => { state.segment = 'days'; render(); });
  $('seg-weeks').addEventListener('click', () => { state.segment = 'weeks'; render(); });
  $('histPhase').addEventListener('change', () => { state.dayPage = 1; state.weekPage = 1; render(); });
}
export function fillPhases() {
  const names = [...state.phases].sort((a, b) => (a.start < b.start ? 1 : -1)).map(p => [p.name, p.name]);
  const sel = $('histPhase');
  fillSelect(sel, [['__all', 'All phases'], ...names], sel.dataset.init ? undefined : latestPhase());
  sel.dataset.init = '1';
}
const phaseName = () => { const v = $('histPhase').value; return v === '__all' ? '' : v; };

export function render() {
  const days = state.segment === 'days';
  $('seg-days').setAttribute('aria-selected', days); $('seg-weeks').setAttribute('aria-selected', !days);
  $('histDays').classList.toggle('hidden', !days); $('histWeeks').classList.toggle('hidden', days);
  $('seg-weeks').textContent = phaseName() && periodKind(phaseObj(phaseName())) === 'month' ? 'Months' : 'Weeks';
  days ? renderDays() : renderPeriods();
}
function renderDays() {
  const box = $('dayList'); clear(box);
  const ph = phaseName();
  const list = state.entries.filter(e => !ph || e.phase === ph);
  const pages = Math.max(1, Math.ceil(list.length / DAY_PAGE)); state.dayPage = Math.min(state.dayPage, pages);
  if (!list.length) box.append(h('div', { class: 'empty', text: 'No entries yet.' }));
  list.slice((state.dayPage - 1) * DAY_PAGE, state.dayPage * DAY_PAGE).forEach(e => {
    const temps = [e.wakingTemp, e.eatingTemp].map(x => (x === null ? '–' : x)).join(' / ');
    box.append(h('button', { type: 'button', class: 'item', onclick: () => actions.openDay(e.date) },
      h('span', { class: 'd', text: niceDate(e.date) }),
      h('span', { class: 'w' }, e.weight !== null ? `${e.weight} lb` : '—', ph ? null : h('span', { class: 'ph', text: e.phase })),
      h('span', { class: 't', text: (e.wakingTemp !== null || e.eatingTemp !== null ? temps + '°F' : '') + (e.dose ? `  ${e.dose}` : '') })));
  });
  pager($('pagerDays'), state.dayPage, pages, p => { state.dayPage = p; renderDays(); window.scrollTo(0, 0); });
}
function renderPeriods() {
  const box = $('weekList'); clear(box);
  const one = phaseName();
  /* One phase: its periods, newest first. All phases: every phase's periods, newest phase first, each card labelled with its phase. */
  const names = one ? [one] : [...state.phases].sort((a, b) => (a.start < b.start ? 1 : -1)).map(p => p.name);
  const list = names.flatMap(n => periods(n).reverse().map(w => ({ w, name: n })));
  const pages = Math.max(1, Math.ceil(list.length / WEEK_PAGE)); state.weekPage = Math.min(state.weekPage, pages);
  if (!list.length) box.append(h('div', { class: 'empty', text: 'Nothing here yet.' }));
  list.slice((state.weekPage - 1) * WEEK_PAGE, state.weekPage * WEEK_PAGE).forEach(({ w, name }) => box.append(periodCard(w, name, actions, !one)));
  pager($('pagerWeeks'), state.weekPage, pages, p => { state.weekPage = p; renderPeriods(); window.scrollTo(0, 0); });
}
