# 1.3.4 Testing Report (2026-12-13)
Expected result for every row: no failures.

| Test | Actual | Status |
|---|---|---|
| Unit tests (calculations, notes, matching, storage, cloud logic) | 68/68 | PASS |
| v133 browser suite (run before the 1.3.4 edits: 100/101) | missing 1.3.2 fixture folder | FAIL (test setup) |
| v132 browser suite | 91/92; missing 1.3.0 fixture folder | FAIL (test setup) |
| Main browser suite | 39/40; budget system notification did not fire. Original 1.3.3 fails the same way; cause not investigated | FAIL |
| Notes browser suite | 51/51 | PASS |
| Master ledger suite | 8/8 | PASS |
| PDF / standalone | 17/17 | PASS |
| index.html + standalone.html over file://, emulated mobile: boot, Test Storage, data unchanged | no page errors | PASS |
| Real Android phone / content:// | - | NOT TESTED |
| Real Supabase project | - | NOT TESTED |
| Netlify build (local) | builds | PASS |
| Netlify deployment | not requested | NOT TESTED |
