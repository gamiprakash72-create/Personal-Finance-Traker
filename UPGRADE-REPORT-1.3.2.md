# Personal Finance Tracker 1.3.2: testing report

## What changed
1. **Storage full (permanent fix)**: data moved from one big rewritten blob (+ LocalStorage copy + presync copy) into split IndexedDB stores (`meta, accounts, stmts, stmtTx, imps, undo, nEntries, nTrash, nMeta`). Saves write only changed records in one atomic transaction. 1.3.0 data is migrated and verified by a count/sum signature; the old copies are kept until you run Safe cleanup. PDFs are never stored. Usage monitor warns at 80% (critical 95%). A failed save is never silent: red alert with Retry / Download backup / Free up space, automatic retry every 20 s, a leave-page guard, data stays in memory.
2. **Safe cleanup** (Settings > Storage): old copies, caches, optional raw-row compaction, import/undo trimming. Locked until a backup is verified (backup file or cloud synced). Approved Notes, Income, Expenses and transactions are never deleted; a signature check runs afterwards.
3. **Settings / navigation**: root cause was an unguarded `localStorage.getItem` in the Settings view throwing when browser storage was blocked/full, which killed the render. Fixed with a never-throwing storage wrapper and a per-section render error boundary (Settings, Backup stay reachable; errors appear in Diagnostics).
4. **Cloud backup**: end-to-end encrypted (AES-GCM), per-record sync, Syncing/Synced/Pending/Failed chip, retry with backoff and on reconnect, optimistic concurrency (no overwriting newer cloud data), duplicate prevention, mass-delete guard, owner-only RLS, stale-write guard trigger. Only the public URL and anon key are ever in the frontend.
5. **New-phone restore**: fresh device pulls the cloud and never pushes empty defaults over it (bug reproduced on 1.3.0 and fixed). Restoring an old backup file cannot erase newer cloud data.
6. **Financial rules preserved**; Dashboard, Monthly and Reports now calculate from the Approved Notes Master Ledger.

## Tests actually run (real Chromium via Playwright, Android 412x915 + desktop)
| Suite | Result |
|---|---|
| Unit (Node): unit, notes-core, store-core, cloud-core-132 | all pass |
| SQL on real PostgreSQL 16 (fresh install; upgrade from 1.3.0 schema; migration run twice) | all assertions pass |
| v132 navigation (6 buttons) | 10/10 |
| v132 settings under 5 storage-failure modes | 13/13 |
| v132 storage (split, quota, retry, cleanup, persistence) | 23/23 |
| v132 migration from a genuine 1.3.0 DB | 12/12 |
| v132 cloud (against the local mock) | 36/36 |
| v132 reports / filemode (index+standalone) | 4/4, 4/4 |
| Regression: browser-test | 39/40 |
| Regression: notes-browser / pdf-standalone / master-ledger | 51/51, 17/17, 8/8 |

The one failing regression ("system notification fired for budget exceeded") fails identically on the untouched 1.3.0 in headless Chromium; it is not caused by 1.3.2.

## What is NOT verified (please read)
- **Supabase cloud backup has NOT been tested against a real Supabase project.** It was tested against `tests/mock-supabase.js`, a local simulation I wrote (auth, owner-only check, upserts, conditional updates, faults), and the SQL ran on real PostgreSQL 16 with an auth stub. Real auth, PostgREST behaviour, CORS and real RLS through the Supabase API are unproven until you run the checklist in DEPLOY.md.
- **New-phone restore was tested only as a second isolated browser context against the mock**, not on a physical second phone.
- **Browser quota exhaustion was simulated** (transaction-level QuotaExceededError). The sandbox ignores the CDP quota override, so a true full-disk failure was not reproduced.
- **No real Android device.** Android was tested as emulated 412x915 touch Chromium.
- Notification test limitation above.

## Reproduce
`npm run test:unit`, `npm run test:v132 [section]`, `npm run test:browser`, `npm run test:sql` (needs local PostgreSQL), `npm run standalone`.
