/* Wires views to the model and backend. The only place that talks to both. */
import { $, setStatus } from './util/dom.js';
import { toISO } from './util/dates.js';
import { downloadAll } from './util/exportCsv.js';
import { backend, DEMO } from './backends/index.js';
import { state, reload, api, entryFor } from './model/store.js';
import * as today from './views/today.js';
import * as history from './views/history.js';
import * as chart from './views/chart.js';
import * as log from './views/log.js';

const KEY_STORE = 'tracker.passcode';
const VIEWS = { today, history, chart, log };

function showView(v) {
  state.view = v;
  document.querySelectorAll('.view').forEach(el => el.classList.toggle('hidden', el.id !== 'view-' + v));
  document.querySelectorAll('#tabbar button').forEach(b => b.setAttribute('aria-current', b.dataset.view === v ? 'page' : 'false'));
  renderCurrent(); window.scrollTo(0, 0);
}
function renderCurrent() {
  history.fillPhases(); chart.fillPhases();
  VIEWS[state.view].render();
}
/* After a write that changes shared data: reload from the backend and redraw. */
const mutate = fn => async (...args) => { const r = await fn(...args); await reload(); renderCurrent(); return r; };

const actions = {
  saveEntry: async entry => {           // optimistic local update, no reload (keeps saving quick)
    const created = !entryFor(entry.date);
    await api('saveEntry', { entry });
    const i = state.entries.findIndex(e => e.date === entry.date);
    if (i >= 0) state.entries[i] = entry; else state.entries.push(entry);
    state.entries.sort((a, b) => (a.date < b.date ? 1 : -1));
    return created;
  },
  deleteEntry: async date => { await api('deleteEntry', { date }); state.entries = state.entries.filter(e => e.date !== date); },
  saveLog: mutate(log_ => api('saveLog', { log: log_ })),
  deleteLog: mutate(log_ => api('deleteLog', { log: log_ })),
  startPhase: mutate(phase => api('startPhase', { phase })),
  saveTarget: mutate(target => api('saveTarget', { target })),
  openDay: d => { today.setDate(d); showView('today'); },
  goLog: type => { showView('log'); log.openForm(type); }
};

async function openApp() {
  await reload();
  $('lock').classList.add('hidden'); $('app').classList.remove('hidden'); $('tabbar').classList.remove('hidden');
  today.ensureDate();
  showView(state.view);
}
function showLock(msg, kind) {
  $('app').classList.add('hidden'); $('tabbar').classList.add('hidden'); $('lock').classList.remove('hidden');
  const pw = !!backend.usesPassword;
  $('emailRow').classList.toggle('hidden', !pw); $('rememberRow').classList.toggle('hidden', !pw);
  $('email').required = pw; $('passLbl').textContent = pw ? 'Password' : 'Passcode';
  $('lockMsg').textContent = pw ? 'Sign in to open the tracker.' : 'Enter your passcode to open the tracker.';
  $('unlockBtn').textContent = pw ? 'Sign in' : 'Open';
  $('lockBtn').textContent = pw ? 'Sign out' : 'Lock';
  delete $('histPhase').dataset.init; delete $('chartPhase').dataset.init;   // next person gets fresh phase lists
  setStatus($('lockStatus'), msg || '', kind);
}
function wire() {
  today.init(actions); history.init(actions); chart.init(); log.init(actions);
  $('lockForm').addEventListener('submit', async ev => {
    ev.preventDefault();
    const btn = $('unlockBtn'); btn.disabled = true; setStatus($('lockStatus'), backend.usesPassword ? 'Signing in…' : 'Checking…');
    try {
      if (backend.usesPassword) await backend.signIn($('email').value, $('passcode').value, $('remember').checked);
      else backend.setKey($('passcode').value);
      await openApp();
      if (!backend.usesPassword) { try { localStorage.setItem(KEY_STORE, $('passcode').value); } catch (e) {} }
      $('passcode').value = ''; setStatus($('lockStatus'), '');
    } catch (err) { setStatus($('lockStatus'), err.message, 'err'); }
    finally { btn.disabled = false; }
  });
  document.querySelectorAll('#tabbar button').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));
  $('exportBtn').addEventListener('click', () => downloadAll(state));
  $('lockBtn').addEventListener('click', async () => {
    try { localStorage.removeItem(KEY_STORE); } catch (e) {}
    if (backend.usesPassword) { try { await backend.signOut(); } catch (e) { /* ignore */ } } else backend.setKey && backend.setKey('');
    Object.assign(state, { entries: [], log: [], phases: [], targets: [] });
    showLock('');
  });
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (state.view === 'chart') chart.drawChart(); }, 150); });
}

export async function boot() {
  wire();
  if (DEMO) { $('demoBanner').classList.remove('hidden'); $('lockBtn').classList.add('hidden'); try { await openApp(); } catch (e) { setStatus($('lockStatus'), e.message, 'err'); } return; }
  if (backend.usesPassword) {
    showLock('Loading…');
    try { const who = await backend.restore(); if (who) { await openApp(); setStatus($('lockStatus'), ''); } else showLock(''); }
    catch (err) { showLock(err.message, 'err'); }
    return;
  }
  let saved = '';
  try { saved = localStorage.getItem(KEY_STORE) || ''; } catch (e) {}
  backend.setKey && backend.setKey(saved); setStatus($('lockStatus'), 'Loading…');
  try { await openApp(); if (!saved) $('lockBtn').classList.add('hidden'); setStatus($('lockStatus'), ''); }
  catch (err) {
    backend.setKey && backend.setKey('');
    const quiet = !saved && err.message === 'Wrong passcode';   // server wants a passcode: show the lock screen without an error
    setStatus($('lockStatus'), quiet ? '' : err.message, quiet ? '' : 'err');
  }
}
