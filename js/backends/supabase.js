/* Supabase backend: email + password sign-in, one set of rows per user (row-level security does the separating).
   The library is loaded from a pinned CDN version only when this backend is chosen. */
const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';
const REMEMBER_FLAG = 'tracker.remember';       // 'session' = forget when the tab closes; anything else = stay signed in
const AUTH_KEY = 'sb-tracker-auth';

const num = v => (v === null || v === undefined ? null : Number(v));
const fail = error => { if (error) throw new Error(error.message || 'Request failed'); };

export function createSupabase({ url, anonKey, clientFactory }) {
  let sb = null;
  const store = () => { try { return localStorage.getItem(REMEMBER_FLAG) === 'session' ? sessionStorage : localStorage; } catch (e) { return undefined; } };
  async function client() {
    if (sb) return sb;
    if (!url || !anonKey) throw new Error('config.js is missing the Supabase URL or key');
    const make = clientFactory || (await import(LIB)).createClient;
    sb = make(url, anonKey, { auth: { storage: store(), storageKey: AUTH_KEY, persistSession: true, autoRefreshToken: true } });
    return sb;
  }

  const a = {
    kind: 'supabase',
    usesPassword: true,
    /* Returns the signed-in email, or null when nobody is signed in. */
    async restore() { const { data } = await (await client()).auth.getSession(); return data && data.session ? data.session.user.email : null; },
    async signIn(email, password, remember) {
      try { localStorage.setItem(REMEMBER_FLAG, remember ? 'local' : 'session'); } catch (e) { /* ignore */ }
      sb = null;                                  // rebuild so the chosen storage is used
      const { data, error } = await (await client()).auth.signInWithPassword({ email: String(email).trim(), password });
      if (error) throw new Error(/invalid login/i.test(error.message) ? 'Wrong email or password' : error.message);
      return data.user.email;
    },
    async signOut() {
      if (sb) await sb.auth.signOut();
      sb = null;
    },
    async call(action, p = {}) {
      const c = await client();
      switch (action) {
        case 'load': {
          const [e, l, ph, t] = await Promise.all([
            c.from('entries').select('*').order('date', { ascending: false }),
            c.from('log').select('*').order('date', { ascending: true }),
            c.from('phases').select('*').order('start', { ascending: true }),
            c.from('targets').select('*').order('week_start', { ascending: true })]);
          [e, l, ph, t].forEach(r => fail(r.error));
          return {
            entries: e.data.map(r => ({ date: r.date, phase: r.phase || '', weight: num(r.weight), wakingTemp: num(r.waking_temp),
                                        eatingTemp: num(r.eating_temp), dose: r.dose || '', notes: r.notes || '' })),
            log: l.data.map(r => ({ date: r.date, type: r.type, medication: r.medication || '', value: r.value, note: r.note || '' })),
            phases: ph.data.map(r => ({ name: r.name, type: r.type, start: r.start, end: r.end || '', pct: num(r.pct), maxPct: num(r.max_pct) })),
            targets: t.data.map(r => ({ week: r.week_start, target: num(r.target) }))
          };
        }
        case 'saveEntry': {
          const e = p.entry;
          fail((await c.from('entries').upsert({ date: e.date, phase: e.phase || '', weight: e.weight, waking_temp: e.wakingTemp,
            eating_temp: e.eatingTemp, dose: e.dose || '', notes: e.notes || '' }, { onConflict: 'user_id,date' })).error);
          return { ok: true };
        }
        case 'deleteEntry': fail((await c.from('entries').delete().eq('date', p.date)).error); return { ok: true };
        case 'saveLog': {
          const l = p.log;
          if (l.type === 'Dose') fail((await c.rpc('save_dose', { p_date: l.date, p_medication: l.medication || 'T3', p_value: l.value, p_note: l.note || '' })).error);
          else fail((await c.from('log').insert({ date: l.date, type: l.type, medication: '', value: l.value, note: l.note || '' })).error);
          return { ok: true };
        }
        case 'deleteLog': {
          const l = p.log;
          fail((await c.from('log').delete().eq('date', l.date).eq('type', l.type).eq('medication', l.medication || '').eq('value', l.value)).error);
          return { ok: true };
        }
        case 'startPhase': {
          const ph = p.phase;
          fail((await c.rpc('start_phase', { p_name: ph.name, p_type: ph.type, p_start: ph.start, p_pct: ph.pct, p_max_pct: ph.maxPct })).error);
          return { ok: true };
        }
        case 'relabelEntries': { const r = await c.rpc('relabel_entries', { p_from: p.from || null }); fail(r.error); return { ok: true, changed: r.data }; }
        case 'saveTarget': fail((await c.from('targets').upsert({ week_start: p.target.week, target: p.target.target }, { onConflict: 'user_id,week_start' })).error); return { ok: true };
        default: throw new Error('Unknown action');
      }
    }
  };
  return a;
}
