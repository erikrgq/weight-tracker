/* Picks the backend from config.js:
   TRACKER_DEMO = true                      -> demo (sample data)
   TRACKER_BACKEND = 'supabase' (+ URL, key) -> Supabase with email/password sign-in
   otherwise                                -> Google Apps Script (the Sheet) with an optional passcode
   Every backend exposes call(action, payload); sign-in capable ones also expose usesPassword, restore, signIn, signOut. */
import { createAppsScript } from './appsScript.js';
import { createDemo } from './demo.js';
import { createSupabase } from './supabase.js';

export const DEMO = window.TRACKER_DEMO === true;
const pick = () => {
  if (DEMO) return createDemo();
  if (window.TRACKER_BACKEND === 'supabase')
    return createSupabase({ url: (window.TRACKER_SUPABASE_URL || '').trim(), anonKey: (window.TRACKER_SUPABASE_KEY || '').trim(), clientFactory: window.TRACKER_SUPABASE_FACTORY });
  return createAppsScript((window.TRACKER_API || '').trim());
};
export const backend = pick();
