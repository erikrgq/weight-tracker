/* Demo backend: synthetic sample data held in memory, same actions as the Apps Script. Nothing is saved. */
export function createDemo() {
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  function build() {
    const r = rng(42), now = new Date(); now.setHours(0, 0, 0, 0);
    const monday = add(now, -((now.getDay() + 6) % 7));
    const cutStart = add(monday, -20 * 7), maintStart = add(monday, -8 * 7), bulkStart = add(cutStart, -16 * 7);
    const db = { entries: [], log: [], targets: [], phases: [
      { name: 'Bulk 2026', type: 'Bulk', start: iso(bulkStart), end: iso(add(cutStart, -1)), pct: 1, maxPct: 2 },
      { name: 'Cut 2026', type: 'Cut', start: iso(cutStart), end: iso(add(maintStart, -1)), pct: 0.5, maxPct: 1.5 },
      { name: 'Maintain 2026', type: 'Maintain', start: iso(maintStart), end: '', pct: null, maxPct: null } ] };
    const doses = [[2, '6mcg'], [5, '12mcg'], [7, '25mcg']].map(([w, v]) => ({ date: iso(add(maintStart, w * 7)), type: 'Dose', medication: 'T3', value: v, note: '' }));
    db.log.push(...doses, { date: iso(add(maintStart, 3 * 7 + 2)), type: 'Note', medication: '', value: 'Traveled for work', note: 'Eating out most days' });
    const doseOn = d => { let c = ''; doses.forEach(x => { if (x.date <= d) c = x.value; }); return c; };
    for (let i = 0; i < 36 * 7 + (now - monday) / 864e5 + 1; i++) {
      const d = add(bulkStart, i), s = iso(d), inBulk = d < cutStart, inCut = !inBulk && d < maintStart, wk = Math.floor((d - cutStart) / (7 * 864e5));
      if (d > now || r() < 0.16) continue; // missed days
      const base = inBulk ? 170 * Math.pow(1.0095, (i / 7) * 7 / 30.4) : inCut ? 182 * Math.pow(1 - 0.0065, wk) : 170.4 + Math.min(wk - 12, 8) * 0.15;
      const e = { date: s, phase: inBulk ? 'Bulk 2026' : inCut ? 'Cut 2026' : 'Maintain 2026', weight: +(base + (r() - 0.5) * 1.4).toFixed(1),
                  wakingTemp: null, eatingTemp: null, dose: inCut || inBulk ? '' : doseOn(s), notes: '' };
      if (!inCut && !inBulk && r() < 0.8) { e.wakingTemp = +(96.35 + r() * 0.9 + (doseOn(s) ? 0.2 : 0)).toFixed(2); if (r() < 0.7) e.eatingTemp = +(e.wakingTemp + 0.6 + r() * 0.6).toFixed(2); }
      db.entries.push(e);
    }
    for (let w = 0; w < 8; w++) db.targets.push({ week: iso(add(maintStart, w * 7)), target: w < 5 ? 170 : 171 });
    db.entries.sort((a, b) => (a.date < b.date ? 1 : -1));
    return db;
  }

  const db = build();
  const clone = o => JSON.parse(JSON.stringify(o));
  const num = v => (v === '' || v === null || v === undefined ? null : Number(v));
  const dayBefore = s => { const [y, m, d] = s.split('-').map(Number); return iso(new Date(y, m - 1, d - 1)); };
  const fail = m => { throw new Error(m); };

  function relabel(from) {   // each entry gets the latest-starting phase whose range contains it
    let n = 0;
    db.entries.forEach(e => {
      if (from && e.date < from) return;
      const c = db.phases.filter(p => p.start <= e.date && (!p.end || e.date <= p.end)).sort((a, b) => (a.start < b.start ? 1 : -1))[0];
      if (c && e.phase !== c.name) { e.phase = c.name; n++; }
    });
    return n;
  }

  const actions = {
    load: () => clone({ entries: db.entries, log: db.log.slice().sort((a, b) => (a.date < b.date ? -1 : 1)), phases: db.phases, targets: db.targets.slice().sort((a, b) => (a.week < b.week ? -1 : 1)) }),
    saveEntry({ entry: e }) {
      const w = num(e.weight), a = num(e.wakingTemp), b = num(e.eatingTemp);
      if (w !== null && !(w >= 50 && w <= 500)) fail('Weight out of range');
      if (a !== null && !(a >= 90 && a <= 110)) fail('Waking temp out of range');
      if (b !== null && !(b >= 90 && b <= 110)) fail('Eating temp out of range');
      if (w === null && a === null && b === null) fail('Enter at least one reading');
      const i = db.entries.findIndex(x => x.date === e.date);
      const rec = { date: e.date, phase: e.phase || '', weight: w, wakingTemp: a, eatingTemp: b, dose: e.dose || '', notes: e.notes || '' };
      if (i >= 0) { db.entries[i] = rec; return { ok: true, created: false }; }
      db.entries.push(rec); db.entries.sort((x, y) => (x.date < y.date ? 1 : -1)); return { ok: true, created: true };
    },
    deleteEntry({ date }) { const n = db.entries.length; db.entries = db.entries.filter(x => x.date !== date); return { ok: true, deleted: n !== db.entries.length }; },
    saveLog({ log: l }) {
      if (!['Dose', 'Note'].includes(l.type)) fail('Bad log type');
      const value = String(l.value || '').trim(); if (!value) fail('Value is empty');
      const med = l.type === 'Dose' ? (l.medication || 'T3') : '';
      const i = l.type === 'Dose' ? db.log.findIndex(x => x.date === l.date && x.type === 'Dose' && x.medication === med) : -1;
      const rec = { date: l.date, type: l.type, medication: med, value, note: l.note || '' };
      if (i >= 0) db.log[i] = rec; else db.log.push(rec);
      return { ok: true };
    },
    deleteLog({ log: l }) { const n = db.log.length; db.log = db.log.filter(x => !(x.date === l.date && x.type === l.type && x.medication === (l.medication || '') && x.value === l.value)); return { ok: true, deleted: n !== db.log.length }; },
    startPhase({ phase: p }) {
      const name = String(p.name || '').trim(); if (!name) fail('Phase needs a name');
      if (!['Cut', 'Maintain', 'Bulk'].includes(p.type)) fail('Bad phase type');
      db.phases.forEach(x => { if (x.name !== name && x.start < p.start && (x.end === '' || x.end >= p.start)) x.end = dayBefore(p.start); });
      const rec = { name, type: p.type, start: p.start, end: '', pct: num(p.pct), maxPct: num(p.maxPct) };
      const i = db.phases.findIndex(x => x.name === name);
      if (i >= 0) db.phases[i] = rec; else db.phases.push(rec);
      relabel(p.start);
      return { ok: true, created: i < 0 };
    },
    relabelEntries({ from }) { return { ok: true, changed: relabel(from || '') }; },
    saveTarget({ target: t }) {
      const v = num(t.target); if (v === null || !(v >= 50 && v <= 500)) fail('Target out of range');
      const i = db.targets.findIndex(x => x.week === t.week);
      if (i >= 0) db.targets[i].target = v; else db.targets.push({ week: t.week, target: v });
      return { ok: true };
    }
  };

  return { call: async (action, payload) => { await new Promise(r => setTimeout(r, 120)); if (!actions[action]) fail('Unknown action'); return actions[action](payload || {}); } };
}
