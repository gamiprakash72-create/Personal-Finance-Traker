# Personal Finance Tracker 1.2.0: upgrade and test report

"Executed" = I ran it in this environment (Node 22 + Chromium via Playwright, frozen clock 15 Nov 2026, IST). "Not executed" = code exists but I could not run it for real.

## 1. Audit of the 1.1.0 ZIP (what I found)
- Working and preserved: statement import (CSV, Excel, PDF incl. password prompt, OCR via CDN), duplicate detection, self-transfer pairing between your own accounts, categories, budget + alerts, person/monthly reports, Excel/CSV export, JSON backup/restore with checksum, IndexedDB storage, PWA/offline, light/dark, optional Supabase login + AES-GCM encrypted sync, owner-only RLS schema.
- Baseline before any change: 16 unit tests and 40 browser tests passed.
- **Missing: there was no Monthly Notes feature at all**, no Notes-vs-bank reconciliation, no PDF export, no opening balance, no savings goal.
- Security review of the code: no service_role/secret in frontend files (grep); build.js refuses a service_role key; the app has no sign-up code path (only password login, refresh, logout); RLS policies require `user_id = auth.uid()` and membership in `pft_owner`; HTML output is escaped (esc()) in the new code.

## 2. What was added or changed
See README.md (how it works) and CHANGES.txt. Your four rules are implemented as follows:
1. **Amount tolerance** (default ±₹0.50, plus optional %, configurable under Notes > Rules): ₹320 matches ₹320.40. The Notes amount is kept; the bank amount and difference are shown in the report and stored beside it at approval. A bank row can never be used twice.
2. **Self-transfers**: detected from the existing transfer engine (confirmed/possible pairs, own-account mentions, "self") and from Notes wording ("transfer to savings"). Never classified automatically; you choose; choices can be remembered as rules; the other leg of a confirmed transfer is shown as "not counted" and transfers are excluded from income/expense totals, so nothing is counted twice.
3. **Rent / Bhadu**: pre-installed rule (description matches "bhadu|rent", about ₹1,500, outflow) => Rent expense; no separate self-transfer entry; Notes entry preserved. It does not capture unrelated ₹1,500 entries. You can delete it under Rules.
4. **Notes are the source of truth**: bank-only rows are only listed (an explicit "Add to my Notes" button exists and creates a draft); unmatched Notes entries are kept; deletions go to a restorable "Deleted entries" bin; imports skip exact duplicates; approval is blocked while anything needs confirmation.

## 3. Test results actually executed
| Suite | Result |
|---|---|
| `tests/unit.test.js` (original sync/crypto) | 16 / 16 passed |
| `tests/notes-core.test.js` (parser, tolerance, date window, one-to-one matching, ambiguity, type conflict, self-transfer rules, Bhadu rule and its non-capture of other 1,500s, remembered rules, duplicates, import dedupe, ledger, balances, data validation, PDF writer, cloud record for Notes) | 21 / 21 passed |
| `tests/browser-test.js` (original: Excel import, alerts, notifications, reports maths, backup/restore, offline, layouts, sign-in gate with stubbed network) | 40 / 40 passed (re-run on the upgraded code, now with 6 tabs) |
| `tests/notes-browser-test.js` (real UI: statements upload, Notes paste/import/duplicate skip, add/edit/delete/restore/search, reconcile, self-transfer question and remembered rule, approve/lock/reopen, ledger numbers, opening/closing balance, month+year exports, backup/restore incl. tampered and unsafe-id files, persistence after reload, Home card, light+dark at 360/390/768/1280 px) | 51 / 51 passed |
| `tests/pdf-standalone-test.js` (password-protected PDF: prompt, wrong password rejected, correct password parsed, exact amounts, password not stored; plain PDF; standalone file opened from file://) | 17 / 17 passed (3 repeat runs) |
Exported files were opened with independent readers: Excel with openpyxl (7 sheets, dates/numbers typed), PDF with pypdf (text extracted, columns readable), CSV text inspected.
Also executed: Netlify build with fake env vars (config.js written, security headers, service-worker version stamped, service_role key refused).

## 4. Requested feature checklist
| Feature | Status |
|---|---|
| Monthly Notes entry + import (text, CSV, Excel) | Done, tested |
| Bank statement read: CSV, Excel, PDF, password-protected PDF | Existing engine; tested with one synthetic HDFC-style PDF (plain + locked) |
| Matching: dates, amounts, descriptions, types; matched / unmatched / missing / duplicates; report; manual confirmation | Done, tested |
| Rules 1-4 | Done, tested |
| Monthly income/expenses, daily list, category-wise, monthly + yearly reports | Done for the Notes ledger, tested |
| Opening/closing balance, cash vs bank | Done for the Notes ledger (you enter the opening balance once; cash/bank is a per-entry field), tested. Original bank-balance on Home unchanged |
| Savings tracking | Monthly savings + rate, cumulative savings goal bar. Tested (goal bar shows) |
| Search and filters | Notes: text, type, category, paid-by. Original Transactions filters unchanged |
| Analytics | Average daily spend, top category, biggest expense, month-on-month change; category donut, daily chart |
| Export Excel / CSV / PDF | Notes reconciliation + ledger: all three, tested. **Original statement-based exports remain Excel/CSV only** (no PDF added there) |
| Import / backup / restore / automatic saving | Notes included in backup v3 and restore (validated); autosave to IndexedDB as before |
| Reminders | In-app month-end / last-month banner; phone notification only if you had already enabled notifications. Banner logic exercised indirectly; notification firing for Notes **not executed** |
| UI/UX | Refreshed theme, 6 tabs, desktop sidebar, charts; layouts checked at 4 widths in light and dark (no overflow). Looked at screenshots of mobile light/dark |
| Supabase / RLS / owner-only | Unchanged schema; code reviewed; **not executed against a real project** |
| Netlify deployment | Build script executed locally; **no real deploy** |
| Standalone HTML | Done (1.97 MB, PDF.js embedded), tested from file://; local-only |

## 5. Not executed / remaining issues (please read)
- **Real Supabase and Netlify**: login, RLS, encrypted sync of the new `notes` record, and deployment were not run (no accounts here). Test sync on a copy of your data and keep a JSON backup first. `supabase/optional-block-signups.sql` is untested.
- **Real devices / real bank files**: no Android device, no Lighthouse. Only one synthetic PDF layout and the sample xlsx were tested. Other banks' PDFs may parse differently (the parser reports rows it cannot read rather than guessing). Scanned PDFs need OCR from a CDN (online).
- **Design decision to confirm**: the Notes ledger and the original statement-based Home/Reports are two separate views. Approving Notes does not change statement classifications; Home/Reports totals still come from bank statements. If you want Home and Reports driven by approved Notes, that is a follow-up change.
- Notes import is heuristic: dd/mm/yyyy assumed; amount picked from the line; unclear type/date are marked "guessed" and must be checked. PDF/Word Notes files are not supported.
- Matching defaults (±₹0.50, ±2 days) are my choice; tune under Rules. The original self-transfer engine still pairs only same-date debits/credits (unchanged).
- No automatic comparison of the Notes closing balance with the statement closing balance, and no scheduled backup while the app is closed (carried over from 1.1.0 "not done").
- PDF exports use a built-in font: ₹ prints as "Rs." and accents become "?".
- Saves are written within milliseconds of a change; reloading or closing the tab in that instant could lose that one change (inherited behaviour; the tests wait before reloading).
- Standalone HTML: no login, no sync, no installable offline app; storage is separate from the hosted app (move data with Backup/Restore).
- Session tokens live in browser storage and local IndexedDB data is not encrypted at rest (as in 1.1.0). CSP is still Report-Only until you verify it in a browser.
