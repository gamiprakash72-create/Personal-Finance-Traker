# Test report: Personal Finance Tracker 1.3.5 (revision 3)
Everything marked PASS was actually run in this sandbox (headless Chromium via Playwright, Node, local PostgreSQL 16). Anything not run is listed under NOT TESTED.

## Results
| Suite | Result |
|---|---|
| Unit (`node --test tests/*.test.js`) | 93/93 PASS |
| Build freshness (`scripts/check-fresh.js`) | PASS |
| browser-test | 41/41 PASS |
| notes-browser-test | 52/52 PASS |
| master-ledger | 8/8 PASS |
| pdf-standalone | 17/17 PASS |
| financial-audit-test (new) | 28/28 PASS |
| v132 (migration from real 1.3.0) | 103/103 PASS |
| v133 (migration from real 1.3.2) | 109/109 PASS |
| v135 (migration from real 1.3.3, Daily Notes, approval, reports) | 83/83 PASS |
| input-edge-test (new, rev 3): bad amounts/dates, month boundary | 16/16 PASS |
| pwa-netlify-test (new, rev 3): manifest, icons, sw file list, headers, secrets, offline reload in Chromium | 117/117 PASS |
| Browser total | 574 passed, 0 failed |

Revision 3 re-ran the whole `npm test` chain from a clean rebuild: every suite above passed.
| SQL security tests (fresh install, and 1.3.0 upgrade + migration 002 twice) | ALL ASSERTIONS PASSED, on local PostgreSQL 16 with an auth stub. NOT Supabase |

## The two legacy-migration failures: root cause
The v132/v133 (and v135) migration checks read old project folders that were not in the ZIP, so the migration checks never ran on a clean copy. The earlier report's "real 1.3.4 migration covered" held only on the original author's machine. Fix: real previous releases (1.3.0, 1.3.2, 1.3.3) are now shipped in `tests/fixtures/`, pinned by `SHA256SUMS` and checked by `fixtures-integrity.test.js`; test defaults point at them. No assertion was removed or weakened. (v133: the designed `mig` marker is now removed before the deep-equality comparison and asserted separately.)

## dist / standalone freshness
The shipped `dist/`, `dist-standalone/` and `standalone.html` matched a fresh build of the shipped source (only the sw.js build stamp differs). Separate bug found: `npm test` ran suites that load the standalone before rebuilding it. Fixed with `pretest` (standalone, then build, then `check:fresh`). `check:fresh` was confirmed to fail on a stale build.

## Migration
- The real legacy 1.3.3 app wrote a realistic dataset to its own IndexedDB; 1.3.5 opened the same profile. Deep equality (except the `mig` marker), identical ledger (income 85000, expenses 1820, transfers 3000), one safety copy equal to the original, none repeated on restart, and a legacy-written backup restored on a clean profile. No financial data lost.
- One real bug fixed: the migration marker said `from:'1.3.4'` for any older data; now `'<=1.3.4'`. This is the only app-code change in this pass.

## Financial calculations
`financial-audit-test.js` compares the app with an independent oracle in integer paise: 28 entries (Oct-Dec 2026), float traps, rejected/pending/held-duplicate entries, confirmed transfers, ledger, daily/weekly/monthly reports, categories, integrity, Home/Today/Monthly display, an edit, reload persistence. Mutation check (transfers counted as expense) made 3 checks fail, so the test can fail. Transfers were marked confirmed by setting the class directly; the confirmation screen is covered in v135.

## PWA / Netlify (rev 3)
Checked against the real `dist/`: name, short_name, standalone display, start_url/scope `./`, theme/background colours, 192/512 + maskable icons (real PNG pixel sizes), every sw precache file exists and is served 200, every file index.html references is precached, service worker active with correct scope, app shell opens with the network OFF, `_headers` (no-cache for sw.js/manifest/config, nosniff, HSTS), `publish = "dist"`, no service_role/sb_secret key anywhere in dist/. No redirects are needed (single page). CSP is Report-Only by default (set `CSP_MODE=enforce` after checking). `dist/` no longer includes screenshots or .md reports.
Not proven by this: that Android Chrome offers "Install app" and opens without an address bar (needs a real phone over HTTPS).

## Why the uploaded standalone.html could differ from the one in the ZIP
Cause found: `npm test` used to rebuild `standalone.html` only after suites that load it, and `dist/` copies the root file, so an old standalone could be left in one place. Fixed by `pretest` + `check:fresh`. In this revision root `standalone.html`, `dist/standalone.html` and `dist-standalone/standalone.html` are byte-identical (tested), and the separately delivered copy is the same file. I could not compare against your separately uploaded older file because only the ZIP reached me.

## content:// (Android file manager)
Not fixable from inside the page: such a page is given no storage by the browser. The app detects it, shows a red warning with Save backup file, and index.html explains to use standalone.html or the https site. Unchanged and still NOT tested on a real phone.

## NOT TESTED
- Real Android device and real PWA install (only emulated sizes in Chromium).
- A real Supabase project: setup, auth, backup, restore. Only a local mock and local PostgreSQL were used; no credentials exist here.
- A real 1.3.4 build (not provided). 1.3.3 is the nearest real release tested. Run `PFT_OLD=<1.3.4 project> node tests/v135-browser-test.js`.
- Real OS notification display (the earlier author changed that test to spy on `showNotification`, which is weaker; the original cannot pass headless).
- A genuine browser quota failure (simulated) and a full browser-process restart (only reload / new page, same profile).
- Netlify deploy: not done, not permitted without your approval.

## Observations (not changed)
- `dist/` includes screenshots and .md reports; they would be published if deployed.
- The `pft_pre135_*` safety copy is stored twice (LocalStorage + IndexedDB mirror) and is not removed by Safe cleanup.
- Stage 2 not started.
