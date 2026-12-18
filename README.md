# Personal Finance Tracker 1.3.5

Offline-first PWA for one owner. Bank statements (PDF incl. password-protected, Excel, CSV) are imported on your device; optional
Supabase login + encrypted sync; **new: Monthly Notes as the final source of truth, verified against bank statements.**

## What's new in 1.3.5
- **Daily Entry** (Notes > Daily, now the first screen of the Notes tab): add income or expense for any date (today is preselected), see Today separately,
  Daily Income / Daily Expense / Daily Balance, date-wise history with date range, status, type, category and text search, edit, and delete with confirmation
  (deleted entries go to "Deleted entries", never destroyed). The Month tab (the 1.3.4 Monthly Notes entry screen, import, filters) is unchanged.
- **Approval**: entries stay **Pending** until approved. **Review** shows Pending / Approved / Rejected, approves all valid entries of the selected month after a
  confirmation, can reject an entry, and approving twice never counts anything twice. An approved entry is corrected by "Reopen to correct": it stops counting at
  once, you edit it, approve it again, and every step is kept in its History (audit trail). Entries that need a self-transfer or duplicate decision are held back
  until you decide in Reconcile (same rules as 1.3.4).
- **Reports** (Notes > Reports): daily, weekly (Monday to Sunday) and monthly, from approved entries only, with pending entries shown separately.
- **Home** shows today's approved income, expense and daily balance, entered-but-not-approved figures, the pending count, and refreshes at once after any change.
- **Statements** now lists manually entered bank transactions (matching only; never added to Income or Expense). Rules from 1.3.4 are untouched: Notes are the master
  ledger, Rs 320 matches Rs 320.40 while the Notes amount stays 320, Bhadu 1,500 stays Rent expense, self-transfers need your confirmation and are never counted twice.
- **Safety**: on first open after the upgrade a copy of your 1.3.4 Notes is saved on the device before anything else, nothing is rewritten, and Settings > Data check
  shows counts and whether every month equals the sum of its approved entries. See MIGRATION-1.3.5.md.
- Cloud backup shows **NOT CONFIGURED** until you connect your own Supabase project (nothing was tested against a real Supabase project, see TEST-REPORT-1.3.5.md).
- PWA: home-screen shortcuts "Add daily entry" and "Review month" (`?tab=daily`, `?tab=review`).

## Project structure
```
index.html               app shell (links css/style.css and the scripts below, in this order)
config.js                local-only default; build.js overwrites it from Netlify env vars (public URL + anon key ONLY)
css/style.css            all styles (light + dark, mobile + desktop)
js/cloud-core.js         sync planner + AES-GCM helpers (pure, unit-tested)
js/cloud.js              Supabase email/password login, token refresh, encrypted sync/backup
js/xlsx-import.js        Excel -> CSV reader
js/notes-core.js         NEW  Notes parser, matcher, rules, ledger maths, data validation, PDF writer (pure, unit-tested)
js/notes-ui.js           Notes tab (Daily / Review / Month / Reconcile / Ledger / Reports / Rules)
js/daily-core.js         NEW 1.3.5  daily entries, Pending/Approved/Rejected, audit trail, day/week/month reports, migration copy (pure, unit-tested)
js/daily-ui.js           NEW 1.3.5  Daily, Review and Reports screens + the Home "Today" card
js/app.js                original app (statements, transactions, reports, backup, alerts) + small hooks for Notes
js/pwa.js, sw.js, manifest.json, icons/, assets/   PWA files (sw.js lists every file it caches)
libs/pdfjs-bundle.js     PDF.js 5.6.205 (local, no CDN)
supabase/schema.sql      tables + Row Level Security (owner only); optional-block-signups.sql = extra backstop (untested)
scripts/build.js         Netlify build -> dist/ ; scripts/make-standalone.js -> dist-standalone/*.html
tests/                   unit + browser suites, financial-audit-test.js (independent oracle), fixtures/ (real previous releases, SHA-256 pinned; see tests/fixtures/README.md)
netlify.toml, package.json, DEPLOY.md, REPORT.md, CHANGES.txt
```

## Install and run
```
npm install                          # tests only (Playwright). Needs network; pre-installed in the test sandbox
npx playwright install chromium      # or set PW_CHROMIUM_PATH
npm test                             # pretest rebuilds standalone + dist and checks freshness, then runs every suite
npm run check:fresh                  # fails if dist/, dist-standalone/ or standalone.html differ from a fresh build of the source
npm run test:audit                   # financial-audit-test.js only
npm run test:pwa                     # manifest, icons, service worker, headers, offline reload (needs dist/)
npm run test:edge                    # bad-input checks on the Daily Entry form
npm run test:unit                    # node --test tests/*.test.js
npm run build                        # writes dist/ for Netlify (run `npm run standalone` first)
npm run standalone                   # writes dist-standalone/standalone.html and the root standalone.html
bash tests/sql/run-sql-tests.sh      # SQL security tests; needs local PostgreSQL (NOT Supabase)
PFT_OLD=/path/to/1.3.4-project node tests/v135-browser-test.js   # migration test against a real 1.3.4 build
```
To try it locally without a build: serve this folder with any static server (e.g. `npx serve .`) and open it. Opening `index.html`
straight from disk is not supported for the hosted version (service worker); use the standalone file for that.

## Monthly Notes: how it works
1. **Statements tab**: upload bank statements as before (PDF, Excel, CSV; enter the PDF password when asked).
2. **Notes tab > Entries**: add entries, or paste / import your Notes. One entry per line, for example
   `3 Nov Swiggy 320`, `4 Nov - Bhadu 1500`, `Salary +85000`, or a CSV/Excel table with Date, Description, Amount (+ optional Type, Category, Mode),
   or Income/Expense columns. Section lines `Income` / `Expenses` and date-only lines set context. A line with no date goes to the 1st of the
   month and is marked **Date guessed**; unclear income/expense is marked **Type guessed**. Lines that cannot be read are listed, never dropped.
   Importing the same Notes twice adds nothing (exact duplicates are skipped).
3. **Reconcile**: every entry is compared with the bank rows using amount (tolerance), date (window), type (expense=debit, income=credit)
   and description. Results: *Matched*, *Needs your confirmation*, *In Notes, not in bank*, *In bank, not in Notes*, *Duplicates*.
   - Your Notes amount is never changed. The bank amount and the difference are shown beside it (and saved at approval).
   - Bank rows that are not in your Notes are only listed. Nothing is added unless you tap **Add to my Notes**.
   - A Notes entry missing from the bank is kept; nothing is deleted automatically.
4. **Self-transfers** are never classified automatically. You choose Expense / Income / Self-transfer (not counted); the choice can be
   remembered as a rule (Notes > Rules). Pre-installed rule: *Bhadu/Rent, about 1,500, outflow* => **Rent expense** (the other leg of the
   transfer is not counted again). Delete or change rules any time.
5. **Approve month**: only possible when nothing needs confirmation. Approved entries are locked and feed the **Ledger**; "Reopen month" unlocks.
6. **Ledger**: monthly/yearly income, expenses, savings, categories, daily list, search/filters, analytics, opening/closing cash + bank balance,
   savings goal, and Excel/CSV/PDF exports.

Design note: the original statement-based Home, Transactions and Reports tabs are unchanged and still describe the **bank statements**.
The Notes ledger describes **your approved Notes**. Approving Notes does not rewrite statement classifications.

## Netlify and Supabase
See DEPLOY.md. Short version: create the Supabase project, add yourself as the only user, switch off sign-ups, run `supabase/schema.sql`,
set `SUPABASE_URL` and `SUPABASE_ANON_KEY` (public anon key only; never the service_role key) in Netlify, deploy. Keep a backup before first sync.

## Standalone HTML
`standalone.html` (also `dist-standalone/standalone.html`) has CSS, JavaScript and PDF.js embedded and opens by double-click.
It has no installable/offline PWA (needs a hosted origin). Cloud backup can be configured inside the app (Supabase URL + anon key only),
but it has NOT been tested against a real Supabase project. Its data lives in that browser profile and is separate from the hosted app:
use Backup / Restore to move data between them.
