import { $, h, s, clear, fillSelect } from '../util/dom.js';
import { dayNum, isoFromDay, shortDate, niceDate } from '../util/dates.js';
import { state, latestPhase, periods } from '../model/store.js';

const CHART_STORE = 'tracker.chart';
const SERIES = [
  ['weight', 'Weight', '--c-weight', true], ['avg', 'Weekly average', '--c-avg', true], ['target', 'Target', '--c-target', true],
  ['wake', 'Waking temp', '--c-wake', false], ['eat', 'After-eating temp', '--c-eat', false], ['marks', 'Changes', '--c-mark', true]
];
let chartOn = Object.fromEntries(SERIES.map(([k, , , d]) => [k, d]));
try { Object.assign(chartOn, JSON.parse(localStorage.getItem(CHART_STORE) || '{}')); } catch (e) { /* ignore */ }

export function init() { $('chartPhase').addEventListener('change', drawChart); }
export function fillPhases() {
  const names = [...state.phases].sort((a, b) => (a.start < b.start ? 1 : -1)).map(p => [p.name, p.name]);
  const sel = $('chartPhase');
  fillSelect(sel, [['__all', 'All phases'], ...names], sel.dataset.init ? undefined : latestPhase());
  sel.dataset.init = '1';
}
export function render() {
  const chips = $('chartChips'); clear(chips);
  SERIES.forEach(([k, label, cv]) => chips.append(h('button', { type: 'button', 'aria-pressed': String(chartOn[k]), style: `--c: var(${cv})`,
    onclick: () => { chartOn[k] = !chartOn[k]; try { localStorage.setItem(CHART_STORE, JSON.stringify(chartOn)); } catch (e) {} render(); } },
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
export function drawChart() {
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

  const weeks = names.flatMap(n => periods(n));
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
    const x0 = X(Math.max(dayNum(w.from), d0)), x1 = X(Math.min(dayNum(w.to) + 0.9, d1));
    svg.append(s('line', { class: 's-target', x1: x0, x2: x1, y1: Yw(w.target), y2: Yw(w.target) }));
  });
  if (chartOn.weight) { const pts = es.filter(e => e.weight !== null).map(e => [X(dayNum(e.date)), Yw(e.weight)]); poly(pts, 's-weight'); dots(pts, 'dot-weight', many ? 1.6 : 2.6); }
  if (chartOn.avg) { const pts = weeks.filter(w => w.avg !== null).map(w => [X(Math.min((dayNum(w.from) + dayNum(w.to)) / 2, d1)), Yw(w.avg)]); poly(pts, 's-avg'); dots(pts, 'dot-avg', 3.8); }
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

