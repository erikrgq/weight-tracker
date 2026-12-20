/* Local calendar dates as 'YYYY-MM-DD' strings, no timezone math. Weeks run Monday to Sunday. */
const pad = n => String(n).padStart(2, '0');
export const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromISO = x => { const [y, m, d] = x.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (x, n) => { const d = fromISO(x); d.setDate(d.getDate() + n); return toISO(d); };
export const weekStart = x => addDays(x, -((fromISO(x).getDay() + 6) % 7));
export const monthStart = x => x.slice(0, 7) + '-01';
export const monthEnd = x => { const d = fromISO(x); return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };
export const isoFromDay = n => new Date(Math.round(n) * 864e5).toISOString().slice(0, 10);
export const dayNum = x => { const [y, m, d] = x.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
export const niceDate = x => fromISO(x).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
export const shortDate = x => { const d = fromISO(x); return `${d.getMonth() + 1}/${d.getDate()}`; };
export const monthLabel = x => fromISO(x).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
export const f1 = n => (n === null || n === undefined ? '—' : Number(n).toFixed(1));
export const signed = (n, d = 1) => (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(d);
