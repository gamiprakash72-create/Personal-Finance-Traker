# Personal Finance Tracker 1.3.0 – Upgrade & Test Report

Base: Personal-Finance-Tracker-1_2_0.zip. Original untouched copy = that ZIP (rollback: deploy it again). No user data is modified by this upgrade; the app only reads existing stored data differently.

## Done in this delivery
- **One master ledger for Home, Reports summary and budget.** `stats()` in `js/app.js` now reads `PFTNotesCore.ledger()` over *approved* Notes. Previously these came from bank-statement rows.
- Home balance = opening balance + approved income − approved expenses, split Cash/Bank. Bank-statement balance shown separately.
- Home recent list = approved Notes. Category breakdown = approved Notes expenses. Budget alerts count approved Notes spending.
- Version bumped to 1.3.0 (package.json, sw.js). Standalone rebuilt (`dist-standalone/`).

## Already in 1.2.0 and unchanged (verified by existing tests)
Matching with ±0.50 tolerance (₹320 ≈ ₹320.40, Notes amount kept), self-transfer confirmation + remembered rules, Bhadu/Rent ₹1,500 rule, bank-as-verification-only, duplicate protection, opening/closing balance, Notes reports with Excel/CSV/PDF export, password-protected PDF import, backup/restore, Supabase sync.

## Test results (actually run, Chromium via Playwright, offline sandbox)
| Suite | Result |
|---|---|
| Unit (`npm run test:unit`) | 37/37 pass |
| New `master-ledger-browser-test.js` | 8/8 pass (Home visible, totals from approved Notes, draft excluded, balance 93,980, reload persistence, dark mode, no console errors) |
| `notes-browser-test.js` | 51/51 pass |
| `pdf-standalone-test.js` | 17/17 pass |
| `browser-test.js` | 39/40 pass. The one failure (“system notification fired for budget exceeded”) fails identically on the untouched 1.2.0 code, so it is pre-existing, not caused by 1.3.0. Not yet investigated. Two assertions in this file were adapted because they asserted the old bank-based Home/budget behaviour. |

Screenshots: `screenshots/` (mobile light/dark, desktop, reports).

## NOT done (be aware)
- Reports > Monthly and People views and the Activity tab still show bank-statement transactions (they are the verification/transaction view). Weekly/yearly comparison reports, cash-vs-bank report and financial-trends charts were not added.
- Excel/CSV/PDF export of the *Home/Reports summary* was not changed.
- Supabase RLS/schema and Netlify config were not re-audited or changed; no live Supabase or Netlify test was possible (no network here).
- Standalone was rebuilt and its PDF test passes, but the new master-ledger test ran against `index.html` only.
- Real-device Android testing not performed.
