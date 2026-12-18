# 1.3.5 status (read first)
| Area | Status |
|---|---|
| Daily Entry, history, search, edit/delete with confirmation | Done, tested |
| Pending / Approved / Rejected, monthly Review, no double approval, audit trail | Done, tested |
| Daily / weekly / monthly reports, Home Today card, immediate refresh | Done, tested |
| Bank statement rules unchanged; manual statement rows visible in Statements | Done, tested |
| Migration with safety copy | Tested from real 1.3.0, 1.3.2, 1.3.3 releases (fixtures). Real 1.3.4 build NOT TESTED (not provided) |
| Financial oracle test, build freshness check, hashed fixtures | Done, passing (441 browser, 93 unit) |
| Storage: save retry, diagnostics, Data check | Done, tested with simulated storage-full error |
| PWA manifest/icons/shortcuts, standalone.html and index.html | Done, tested in Chromium |
| Supabase cloud backup | Code from 1.3.2 kept. NOT CONFIGURED here. NOT tested against a real project |
| SQL security tests | Passed on local PostgreSQL 16 (not Supabase) |
| Real Android phone, OS notification display, real Supabase, real 1.3.4, Netlify deploy | NOT done / NOT tested |

# Project progress: Personal Finance Tracker

Current build: **1.3.5** (tested in headless Chromium only; not deployed; real Android device and real Supabase project NOT tested).

## Stage 1: done and tested (see REPORT-1.3.3.md)
| Item | Status |
|---|---|
| "Your latest changes are NOT saved yet": honest save status, read-back verification, Retry save, auto-retry, auto-reconnect | Done, tested |
| "Blocks small-settings storage": settings stored in IndexedDB + LocalStorage mirror, one record each | Done, tested |
| Storage full / IndexedDB: split stores, raw rows separated, 80% warning, Safe cleanup gated on verified backup | Done, tested (quota error simulated) |
| Every transaction and setting saves: add/edit/delete, close and reopen, offline | Done, tested |
| Settings button and navigation (6 buttons) | Done, tested on both files, http and file://, Android + desktop size |
| index.html and standalone.html load with CSS/JS/libs/icons | Done, tested (16/16 asset checks) |
| No financial data deleted, no storage cleared without verified backup | Verified in code and tests |
| Financial rules (Approved Notes ledger, 320 vs 320.40, Bhadu 1,500, self-transfers, no double counting, reconciliation history) | Preserved, tested |

## Remaining errors / known limitations
1. When a browser gives a page NO storage (e.g. an HTML file opened from an Android file manager as content://), nothing can be kept on the phone. The app now says so and offers backup file / cloud; real local saving needs the app opened from Chrome at an https address.
2. browser-test "system notification fired for budget exceeded" fails in headless Chromium; it fails identically on untouched 1.3.0 (environment limit, not a defect found in the app).
3. index.html needs its css/, js/, libs/ folders beside it (it says so if they are missing); standalone.html is self-contained.

## Not yet verified (needs things I do not have)
- A real Android phone (only emulated Chrome so far).
- A real Supabase project (cloud sync tested only against a local mock; SQL tested on PostgreSQL 16).
- A genuine browser-quota failure (simulated).
- Restore on a second physical phone.

## Next pending tasks
1. You: run the app on your phone from Chrome and send Settings > Diagnostics ("Storage mode" line) if any message still appears.
2. You: create the Supabase project and give me the URL + anon key (or test it yourself with DEPLOY.md), so cloud backup can be verified for real.
3. Stage 2: not started; waiting for your Stage 2 specification.
4. Netlify deployment: deliberately NOT done, as instructed.

## 1.3.4 (2026-12-13)
Done: backup of original, index message, storage retry, diagnostics, tests (TEST-REPORT-1.3.4.md), local Netlify build.
Existing, not changed: backup/restore, Supabase code and SQL (supabase/), financial rules. Setup: README.md, DEPLOY.md.
Pending: real Android test (compatibility: NOT TESTED), real Supabase test, budget notification failure.

## 1.3.5 revision 2 (2026-12-15)
Done: real legacy fixtures, freshness check + pretest, financial oracle, migration marker label fix, docs corrected (see TEST-REPORT-1.3.5.md).
Next (needs you): real Supabase URL + anon key, a real Android test, the 1.3.4 zip (`PFT_OLD`). Not deployed. Stage 2 not started.

## 1.3.5 revision 3 (2026-12-15)
Done: PWA/Netlify checks (117), bad-input checks (16), dist trimmed of screenshots/reports, full `npm test` green (93 unit + 574 browser), SQL tests pass on local PostgreSQL. Still NOT tested: real Android install, real Supabase, real 1.3.4, deploy.
