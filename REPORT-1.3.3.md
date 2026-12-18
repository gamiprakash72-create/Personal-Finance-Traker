# Personal Finance Tracker 1.3.3: testing report

Base: the exact `Personal-Finance-Tracker-1.3.2.zip` you attached (verified byte-identical to what I delivered). The project was modified in place; nothing was rebuilt.

## 1. "Your latest changes are NOT saved yet": cause and fix
**Reproduction.** On the untouched 1.3.2, standalone.html in a context where the browser refuses all storage (IndexedDB and LocalStorage both throw `SecurityError`, which is how Android Chrome treats a file opened from a file manager / viewer via `content://`) shows exactly your two messages: "Your latest changes are NOT saved yet." and "This browser blocks small-settings storage. The app still works and saves your data in its database."
**Findings in 1.3.2.**
- When IndexedDB could not be opened, the app treated it as a failed save, so the red alert appeared even before you entered anything.
- The second message was false in that situation: there was no database.
- The real cause on your phone is not proven (I have no access to it); Settings > Diagnostics now reports the storage mode and the browser's own error.
- Found while testing: the 1.3.2 first-run migration and Safe-cleanup checks compared a version tag that 1.3.3 changed; fixed and covered by tests (a real regression caught by the existing suite).
**Fixes.**
- Three honest storage modes: IndexedDB, LocalStorage-only, and NONE. In NONE mode the app says that nothing can be stored, shows chip **No storage / NOT stored**, counts unsaved changes, warns before closing, and offers Save backup file, Restore, and cloud backup. It never shows Saved.
- Status chip in the header: **Saving… / Saved hh:mm / NOT saved / NOT stored / Cloud only**. "Saved" appears only after the IndexedDB transaction committed AND every written record was read back and matched.
- Every save is one atomic transaction (all-or-nothing). Failure keeps the change in memory, shows a red alert with Retry save / Download backup / Free up space, retries automatically every 20 s, and warns on leaving.
- If the browser drops the database connection, it is reopened automatically and the write retried once.
- Restore from a backup file now also works in NONE mode (held in the open page, with a clear note).

## 2. Small-settings storage
Reminders, backup dates and other small settings are stored in IndexedDB (one record per setting, key `ls:<name>`, so no duplicates), mirrored to LocalStorage when allowed, and read back on start. Settings that existed only in LocalStorage are copied into IndexedDB once. Categories, budget and theme were already inside the IndexedDB data. The old warning is gone because the problem it described no longer exists; where nothing can be stored at all the NONE-mode banner says so.

## 3. Storage optimization
- Original statement rows (`raw`) now live in their own IndexedDB store, apart from the essential transaction records. Saving or editing a transaction no longer rewrites them, and Safe cleanup can drop them without touching any amount.
- 1.3.2 databases are upgraded in place (schema 2 to 3), atomically and verified by a count/sum signature; tested against the real 1.3.2 app's database.
- Existing: split stores, diff-based writes, 80% warning, Safe cleanup locked until a backup is verified, PDFs never stored, approved Notes/Income/Expenses never deleted.

## 4. Cloud backup
Unchanged design (end-to-end encrypted, owner-only RLS, per-record sync, retry, duplicate prevention). New in 1.3.3: works in NONE mode (sign in + passphrase each open restores everything; tested), clear message when the page has no Web Crypto, and key/session storage no longer throws when storage is blocked. **No Supabase schema change in 1.3.3.**

## 5. Tests actually run (real Chromium via Playwright; Android 393x851 touch + desktop 1280x800; index.html and standalone.html)
| Suite | Result |
|---|---|
| Unit (Node) | 68 pass, 0 fail |
| v133 browser (new): saving, settings, failures, upgrade, no-storage, cloud-in-no-storage, offline/backup/restore, assets, screenshots | **108/108** |
| v132 browser (re-run on 1.3.3) | 103/103 |
| Regression: notes-browser 51/51, master-ledger 8/8, pdf-standalone 17/17, browser-test 39/40 | see note |

What v133 covers: Income, Expense and Notes added through the real Notes form, edited, deleted, app closed and reopened, each verified by reading IndexedDB directly; the original amounts (320, 1500) kept; settings persistence with LocalStorage blocked and working (one record, no duplicates, survives LocalStorage being cleared); reminder shown; injected write failure with rollback proof, Retry, automatic retry, lost-connection reopen; simulated quota error; real 1.3.2 to 1.3.3 upgrade; storage-less context for both HTML files; cloud sign-in/restore in that context; offline saving from a file; backup file download and restore on a clean browser.
Known failing test (not a regression): browser-test "system notification fired for budget exceeded" fails identically on untouched 1.3.0 in headless Chromium.

## 6. NOT verified
- **No real Android device was used.** Android means emulated Chrome (393x851, touch). I could not open the file on your phone, so whether your phone is in NONE mode is unconfirmed; use Settings > Diagnostics.
- **Supabase was tested only against `tests/mock-supabase.js` (a local simulation) and PostgreSQL 16 for the SQL (1.3.2).** Not against a real Supabase project.
- **IndexedDB failures and quota errors are injected (simulated)**, not a genuine full disk.
- Second-device restore was a second isolated browser context, not a second phone.
- In NONE mode data cannot stay in the browser; that is a browser restriction, not something the app can fix.

## Reproduce
`npm run test:unit`, `npm run test:v133`, `npm run test:v132` (needs `OLD_ROOT` = 1.3.0 sources for the migration part), `npm run test:browser`, `npm run standalone`. The upgrade test needs the 1.3.2 sources in `V132_ROOT`.

## Stage 1 audit pass (after the 1.3.3 ZIP was re-uploaded)
The re-uploaded ZIP was verified byte-identical to the delivered 1.3.3. The audit changed **no application code**; it added tests and documentation only (the rebuilt standalone.html is byte-identical to the uploaded one).
- **Assets/paths:** every file referenced by index.html and the service-worker list exists. New test: index.html and standalone.html, over http and from file://, at Android 393x851 and desktop 1280x800 (16/16): CSS applied, all 6 nav buttons work, no sideways scroll, no failed request, no console or JS error.
- **No automatic clearing of data:** the only code that deletes stored data is Safe cleanup (old duplicate copies and caches), locked until a verified backup exists; there is no "erase all" feature. Restore asks for confirmation and reverts if it cannot be stored.
- **Reconciliation history:** log, remembered rules, ignored bank rows, tolerance settings and the bank amount beside each Notes amount are proven to survive: split storage, 1.3.2-layout read, cloud round trip, backup round trip, Safe-cleanup compaction (5 new unit tests), and an upgrade of a database written by the REAL 1.3.2 app (browser test). While building that test, my first seed used invented data shapes that the Notes normalizer (unchanged since 1.3.0) legitimately reshapes; I corrected the seed to real shapes and did not change the app.
- **Financial rules:** re-run and passing (notes-core unit tests and notes/ledger browser tests): 320 matches 320.40 with the Notes amount kept; Bhadu 1,500 is a Rent expense by rule with no extra self-transfer; self-transfers require confirmation and block approval; transfers are not counted as income or expense; unmatched bank rows are never auto-added.
