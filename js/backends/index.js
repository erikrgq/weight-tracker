/* Picks the backend from config.js. To add Supabase later, write backends/supabase.js with the same
   `call(action, payload)` shape (load, saveEntry, deleteEntry, saveLog, deleteLog, startPhase, saveTarget)
   and return it here. Nothing else in the app needs to change. */
import { createAppsScript } from './appsScript.js';
import { createDemo } from './demo.js';

export const DEMO = window.TRACKER_DEMO === true;
export const backend = DEMO ? createDemo() : createAppsScript((window.TRACKER_API || '').trim());
