# Upgrading 1.3.4 to 1.3.5: database migration and backup instructions

## What changes in your data
Nothing is rewritten. Every 1.3.4 Notes entry keeps its id, date, type, amount, description, category, payment mode, class, bank link and status.
- "draft" in 1.3.4 simply means **Pending** in 1.3.5 (the stored value stays `draft`, so 1.3.4 can still read the data).
- Two optional fields are added only when used: `rejected` as a status, and `aud` (the audit trail list) on entries you act on.
- One marker is added to the Notes record: `mig` (`from`, date, entry counts, whether the safety copy was saved).
- IndexedDB layout (v3, split stores), LocalStorage keys, backup file format (`app: pft, v: 3`) and the Supabase schema are unchanged. No Supabase migration is needed.

## Before you upgrade (do this, 2 minutes)
1. In the **old** app open Settings > Backup and **download a backup**. Keep that file somewhere outside the phone/browser (email it to yourself or put it in cloud storage).
2. Do not clear browser data, "site storage" or the PWA before the new version has opened once and you have checked Settings > Data check.

## What the app does on first open of 1.3.5
1. Reads your Notes exactly as stored.
2. If it finds 1.3.4 Notes without the `mig` marker, it saves a full copy of the **original** Notes in LocalStorage under the key `pft_pre135_<timestamp>` **before** anything else runs.
   If the browser refuses that (storage full), it tells you and asks you to download a backup; the data itself is still not modified.
3. Writes the `mig` marker once. It never repeats, and never deletes anything.
4. Shows a message: how many entries were found and that none were changed.

## Checking the result
Settings > **Data check** shows: entries (approved / pending / rejected), deleted entries kept, whether every month equals the sum of its approved entries,
and the upgrade record. Compare the entry count with what you expect. If anything looks wrong, stop and restore the backup from step 1 (Settings > Restore).

## Rolling back
Settings > Restore, choose the backup file made before the upgrade. Entries made in 1.3.5 after the backup are not in that file; download a fresh backup first
if you want to keep them. A 1.3.4 build opening 1.3.5 data shows Rejected entries as Pending (it only knows Approved and draft); nothing is lost.

## Cloud (Supabase) and a new phone
Cloud backup is **NOT CONFIGURED** until you add your own project URL and anon key (never the service-role key). Existing 1.3.2 setup instructions in DEPLOY.md still apply.
Restoring on a new phone: connect, sign in, enter the encryption passphrase; the safe-merge logic from 1.3.2 never overwrites existing records silently.
This path was **not tested against a real Supabase project** in 1.3.5.

## Never
- Do not clear browser storage or reinstall the PWA without a verified backup file.
- The app never deletes financial records to free space; "Safe cleanup" in Settings only removes duplicate copies after a verified backup.


## Revision 2 notes (2026-12-15)
- The one-time marker `notes.mig` now records `from: "<=1.3.4"` (revision 1 wrote `1.3.4` even when the data came from an older release, which the app cannot tell apart). Only this label changed; no data is touched.
- Verified by running the REAL previous release (1.3.3 fixture) so it wrote its own IndexedDB, then opening 1.3.5 in the same browser profile: every field identical, one safety copy, no repeat on restart; and by restoring a backup file written by that release (see TEST-REPORT-1.3.5.md section 3). A real **1.3.4** build was not available: NOT TESTED with 1.3.4 itself.
- Observation (not changed): the safety copy is a `pft_pre135_<time>` setting, so it is mirrored into both LocalStorage and IndexedDB (stored twice). It is small for normal Notes sizes; it is not removed by Safe cleanup.
