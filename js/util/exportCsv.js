/* Download everything the app has loaded as CSV files (one per table), so you always hold a copy. */
const esc = v => { const s = v === null || v === undefined ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const toCsv = (cols, rows) => [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\r\n') + '\r\n';
export function buildCsvs(state) {
  return {
    'entries.csv': toCsv(['date', 'phase', 'weight', 'wakingTemp', 'eatingTemp', 'dose', 'notes'], state.entries),
    'log.csv': toCsv(['date', 'type', 'medication', 'value', 'note'], state.log),
    'phases.csv': toCsv(['name', 'type', 'start', 'end', 'pct', 'maxPct'], state.phases),
    'targets.csv': toCsv(['week', 'target'], state.targets)
  };
}
export function downloadAll(state) {
  const stamp = new Date().toISOString().slice(0, 10);
  Object.entries(buildCsvs(state)).forEach(([name, text], i) => setTimeout(() => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = `tracker-${stamp}-${name}`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, i * 250));
}
