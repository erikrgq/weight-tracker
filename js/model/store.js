/* App data + UI state, loaded through whichever backend is configured. */
import { backend } from '../backends/index.js';
import { phaseFor, doseFor, latestPhaseName, periodsFor } from './calc.js';

export const state = { entries: [], log: [], phases: [], targets: [], view: 'today',
                       dayPage: 1, weekPage: 1, logShown: 15, logFilter: 'All', segment: 'days' };

export async function reload() {
  const d = await backend.call('load');
  Object.assign(state, { entries: d.entries, log: d.log, phases: d.phases, targets: d.targets });
}
export const api = (action, payload) => backend.call(action, payload);

export const entryFor = d => state.entries.find(e => e.date === d);
export const phaseObj = name => state.phases.find(p => p.name === name);
export const phaseOn = d => phaseFor(d, state.phases);
export const latestPhase = () => latestPhaseName(state.phases);
export const doseOn = d => doseFor(d, state.log);
export const periods = name => periodsFor(name, state);
