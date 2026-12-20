# Daily Tracker (weight, temperature, T3, phases)

A phone-friendly static page for GitHub Pages. Your data lives in a private Google Sheet behind an Apps Script web app.
**No personal data is stored in this repo.** The repo ships in demo mode (synthetic sample data, nothing saved).

## Views
- **Today**: averages (this week vs last week and last month, with arrows) and the quick-entry form.
- **History**: past days (paginated) and weekly stats per phase (Cut: end-of-week target and loss band; Maintain/Bulk: average vs target).
- **Chart**: weight, weekly average, target, waking and after-eating temps, and change markers. Toggle any series.
- **Log**: T3 dose changes, phase starts, notes.

## Use your real data
1. Import `Weight_Tracker_Data.xlsx` (kept out of this repo) into Google Sheets. Tabs: Entries, Log, Phases, Targets.
2. In the sheet: Extensions > Apps Script, paste `apps-script/Code.gs`.
3. Deploy > New deployment > Web app. Execute as: Me. Access: Anyone. Copy the `/exec` URL.
4. In `config.js` set `TRACKER_DEMO = false` and paste the URL into `TRACKER_API`.
5. Before publishing that URL, turn the passcode on: set `REQUIRE_PASSCODE = true` in `Code.gs`, add a `PASSCODE` script property, redeploy.

Updating the script later: Deploy > Manage deployments > edit > New version (the URL stays the same).

## Code layout

Plain ES modules, no build step (index.html loads `js/main.js`).

- `js/model/calc.js` – pure calculations (phases, doses, weekly/monthly periods, averages). No DOM.
- `js/model/store.js` – app data and UI state, loaded through the backend.
- `js/backends/` – `demo.js`, `appsScript.js`, `index.js` picks one from `config.js`. A new backend (for example Supabase) only has to implement `call(action, payload)`.
- `js/views/` – one module per screen (today, history, chart, log) plus the shared period card.
- `js/controller.js` – connects views, model and backend. `js/util/` – DOM and date helpers.

Goal rules: Cut goals are per week (from the first weigh-in of the week, Monday). Bulk goals are per calendar month. Maintain uses weekly target averages. Phase and T3 dose are changed in the Log tab; Today shows them read-only.
