# Changelog

## 1.3.5 revision 3 (2026-12-15): PWA / Netlify verification and input checks (no financial-rule changes)
- Added `tests/pwa-netlify-test.js` (117 checks): manifest, icon pixel sizes, service-worker file list vs dist/, every file referenced by index.html is precached, headers, no secret key in dist/, dist/standalone.html byte-identical to root standalone.html, and a real Chromium run that registers the service worker, goes OFFLINE, reloads and opens the app shell. Negative control confirmed it fails on a wrong icon size and a missing precache file.
- Added `tests/input-edge-test.js` (16 checks): negative, zero, empty, text, 1e12 amounts are refused and nothing is stored; 0.01 / 12.345 / 1234567.89 stored without float damage; empty date never stored empty; month boundary; pending entries not in approved totals.
- Changed `scripts/build.js`: `dist/` (the Netlify publish folder) no longer contains `screenshots/` or the .md report files. They stay in the ZIP.
- content:// : cannot be fixed from inside a page (the browser gives such a page no storage). The app detects it, says so, and points to standalone.html / the https site. Unchanged.

## 1.3.5 revision 2 (2026-12-15): verification and test-infrastructure fixes (no feature changes)
- Fixed: the three migration test suites depended on old project folders outside the ZIP, so their migration checks silently did not run. Real legacy releases are now shipped in `tests/fixtures/` (pinned by SHA-256); v132 now runs 103/103, v133 109/109.
- Fixed: `npm test` rebuilt `standalone.html` only AFTER the suites that load it, so they could test a stale build. `pretest` now builds first; new `npm run check:fresh` (scripts/check-fresh.js) fails when dist/, dist-standalone/ or standalone.html differ from the current source.
- Fixed: the upgrade marker said `from 1.3.4` for any older data; now `<=1.3.4`.
- Added tests: independent financial oracle (tests/financial-audit-test.js, 28 checks, integer-paise arithmetic), real previous-release IndexedDB migration + backup-file restore (v135), reconciliation-history preservation, fixture integrity.
- SQL row-level-security tests now run (PostgreSQL 16 available): all assertions pass for fresh install and upgrade. This is local PostgreSQL with an auth stub, NOT Supabase.

# 1.3.5
- Added: Daily Entry tab (default Notes screen), daily totals, date history with filters/search, edit and confirmed delete.
- Added: Pending / Approved / Rejected status, Review screen (approve all valid entries of a month, reject, reopen to correct), audit trail on every entry.
- Added: daily, weekly and monthly reports (approved entries only); Home "Today" card with pending count.
- Added: Statements lists manual bank transactions; Settings > Data check; cloud card says NOT CONFIGURED when no Supabase project is set.
- Added: first-run safety copy of the 1.3.4 Notes (no records rewritten); PWA shortcuts.
- Changed: Notes header title is "Notes"; the 1.3.4 entry screen is the "Month" sub-tab; rejected entries never take part in approval or bank matching.
- Fixed: budget-notification browser test (it asked headless Chromium for notifications it can never show; it now checks the app's own call).
- Unchanged by design: all financial rules, bank-statement matching, storage layout (IndexedDB v3), Supabase schema.
- Old test suites were adapted only for the renamed header and the Notes tab opening on Daily (see TEST-REPORT-1.3.5.md).

# 1.3.4
- Settings: Test Storage button (temporary key only), IndexedDB status, browser info, last save failure.
- Saving: up to 2 delayed retries for temporary transaction errors (the retry path has no dedicated test).
- index.html: missing-file message now explains Android content://.
- standalone.html now also written at the project root.
Older history: CHANGES.txt
