/* Pure calculations. No DOM, no globals: every function takes the data it needs. */
import { addDays, weekStart, monthStart, monthEnd, fromISO, toISO } from '../util/dates.js';

export const isPctPhase = ph => !!ph && (ph.type === 'Cut' || ph.type === 'Bulk') && ph.pct !== null && ph.pct !== undefined;
/* Cut goals are weekly. Bulk goals are monthly (calendar month). Everything else is tracked weekly. */
export const periodKind = ph => (ph && ph.type === 'Bulk' && isPctPhase(ph) ? 'month' : 'week');

export function phaseFor(d, phases) {
  const p = phases.find(p => p.start <= d && (!p.end || d <= p.end));
  if (p) return p.name;
  const sorted = [...phases].sort((a, b) => (a.start < b.start ? -1 : 1));
  let last = null;
  for (const p of sorted) if (p.start <= d) last = p;
  return (last || sorted[sorted.length - 1] || {}).name || '';
}
export const latestPhaseName = phases => [...phases].sort((a, b) => (a.start < b.start ? 1 : -1))[0]?.name || '';

/* log is oldest-first */
export function doseFor(d, log) {
  let cur = null;
  for (const x of log) if (x.type === 'Dose' && x.date <= d) cur = x;
  return cur;
}
/* Weekly target for Maintain phases: carries forward, but never from before the phase began. */
export function targetFor(weekISO, ph, targets) {
  const floor = ph ? weekStart(ph.start) : '';
  let t = null;
  for (const x of targets) if (x.week <= weekISO && x.week >= floor) t = x;
  return t ? t.target : null;
}

/* One entry per period (week or month) of a phase, oldest first. */
export function periodsFor(name, { entries, phases, targets }) {
  const ph = phases.find(p => p.name === name), kind = periodKind(ph), by = {};
  const keyOf = kind === 'month' ? monthStart : weekStart;
  entries.filter(e => e.phase === name).forEach(e => { (by[keyOf(e.date)] ||= []).push(e); });
  const out = []; let prevAvg = null;
  for (const k of Object.keys(by).sort()) {
    const ws = by[k].sort((a, b) => (a.date < b.date ? -1 : 1)).filter(e => e.weight !== null).map(e => e.weight);
    const w = { key: k, kind, from: k, to: kind === 'month' ? monthEnd(k) : addDays(k, 6), count: ws.length,
                avg: null, low: null, high: null, startW: null, last: null, target: null, limit: null, deltaPct: null, vsTarget: null };
    if (ws.length) {
      w.avg = ws.reduce((a, b) => a + b, 0) / ws.length; w.low = Math.min(...ws); w.high = Math.max(...ws);
      w.startW = ws[0]; w.last = ws[ws.length - 1];
    }
    if (isPctPhase(ph) && w.startW !== null) {
      const sign = ph.type === 'Cut' ? -1 : 1;
      w.target = w.startW * (1 + sign * ph.pct / 100);                       // from the first weigh-in of the period
      if (ph.maxPct !== null && ph.maxPct !== undefined) w.limit = w.startW * (1 + sign * ph.maxPct / 100);
      w.vsTarget = w.last - w.target;                                         // latest weight vs end-of-period target
    } else if (!isPctPhase(ph)) {
      w.target = targetFor(k, ph, targets);
      if (w.target !== null && w.avg !== null) w.vsTarget = w.avg - w.target; // period average vs target average
    }
    if (w.avg !== null) { if (prevAvg !== null) w.deltaPct = (w.avg - prevAvg) / prevAvg * 100; prevAvg = w.avg; }
    out.push(w);
  }
  return out;
}

/* Standard phase name: type + start year ("Cut 2026"). A second phase of the same type and year gets " (2)", " (3)"... */
export function phaseName(type, startISO, phases) {
  const base = `${type} ${startISO.slice(0, 4)}`;
  const taken = new Set(phases.map(p => p.name));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} (${n})`)) n++;
  return `${base} (${n})`;
}

export const mean = (list, key) => {
  const v = list.map(e => e[key]).filter(x => x !== null && x !== undefined);
  return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null;
};
/* Current week so far, last week, last calendar month. */
export function averageWindows(entries, today) {
  const ws = weekStart(today), lw = addDays(ws, -7);
  const t = fromISO(today), first = new Date(t.getFullYear(), t.getMonth() - 1, 1);
  const mStart = toISO(first), mEnd = toISO(new Date(first.getFullYear(), first.getMonth() + 1, 1));
  return {
    now: entries.filter(e => e.date >= ws && e.date <= today),
    last: entries.filter(e => e.date >= lw && e.date < ws),
    month: entries.filter(e => e.date >= mStart && e.date < mEnd),
    monthName: first.toLocaleDateString(undefined, { month: 'short' })
  };
}
/* 'up' | 'down' | 'same' (or null when either side is missing) */
export function trend(cur, base, eps) {
  if (cur === null || base === null) return null;
  const d = cur - base;
  return Math.abs(d) < eps ? 'same' : d > 0 ? 'up' : 'down';
}

export function parseNum(v, lo, hi, name) {
  const t = String(v).trim();
  if (!t) return null;
  const n = Number(t);
  if (!isFinite(n) || n < lo || n > hi) throw new Error(`${name} should be between ${lo} and ${hi}`);
  return n;
}
