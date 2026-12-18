/* 1.3.3 Stage 1: reconciliation history, remembered rules, ignored items and the Notes ledger settings must survive
   (a) the split IndexedDB layout, (b) reading a 1.3.2-layout database, (c) the cloud round trip, (d) a backup-style JSON round trip. */
const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../js/store-core.js'), K = require('../js/cloud-core.js');
const hist = () => ({ v: 1, seeded: 1, goal: 5000, open: '2026-11', opts: { tol: 0.5, days: 3 },
  ignore: { 'bank-row-9': 1 }, rules: [{ id: 'r1', name: 'Bhadu rent', re: 'bhadu|rent', amt: 1500, dir: 'out', cls: 'EXPENSE', cat: 'Rent', seeded: 1, src: 'confirmed by owner' }, { id: 'r2', name: 'Self', re: 'self', amt: 0, dir: 'out', cls: 'TRANSFER', cat: '', src: 'confirmed by owner' }],
  log: [{ at: 1730000000000, msg: 'Reconciled Nov 2026: Swiggy 320 matched bank 320.40' }, { at: 1730000100000, msg: 'Approved Nov 2026 (6 entries)' }],
  entries: [{ id: 'n1', date: '2026-11-03', type: 'expense', amount: 320, desc: 'Swiggy', cat: 'Food & Dining', mode: 'bank', st: 'approved', src: 'manual', link: 'b1', bankAmount: 320.4 },
            { id: 'n2', date: '2026-11-04', type: 'expense', amount: 1500, desc: 'Bhadu', cat: 'Rent', mode: 'bank', st: 'approved', src: 'manual', link: 'b2', bankAmount: 1500 }], trash: [{ id: 'n3', date: '2026-11-05', type: 'expense', amount: 10, desc: 'old', st: 'draft' }] });
const state = () => ({ accounts: [{ id: 'a1', bank: 'X', last4: '1' }], stmts: [{ id: 's1', name: 'S', accId: 'a1', txns: [{ id: 't1', date: '2026-11-03', desc: 'SWIGGY', debit: 320.4, credit: 0, raw: ['r'] }] }], dec: { pairs: { b1: 'n1' }, tx: {} }, ed: {}, del: {}, cats: ['Rent'], va: {}, keep: {}, budget: 0, imps: [], undo: [], notes: hist() });

test('history: split to the 1.3.3 stores and join back is byte-for-byte identical (log, rules, ignore, opts, bank amounts)', () => {
  const S = state(), J = C.join(C.split(S)); assert.deepEqual(J.notes, S.notes); assert.deepEqual(J.dec, S.dec); assert.deepEqual(J, S);
});
test('history: a database written by 1.3.2 (raw inside stmtTx, schema 2) reads back identically', () => {
  const S = state(), R = C.split(S); R.stmtTx.s1 = S.stmts[0].txns; R.raw = {}; R.meta.schema = 2; assert.deepEqual(C.join(R), S);
});
test('history: survives the cloud round trip (records out, applied to an empty phone)', () => {
  const S = state(), recs = K.buildRecords(S).map(r => ({ key: r.key, kind: r.kind, rec_id: r.rec_id, data: r.data, hash: r.hash, mod: 5000, deleted: false }));
  const phone = { accounts: [], stmts: [], dec: { pairs: {}, tx: {} }, ed: {}, del: {}, cats: [], va: {}, keep: {}, budget: 0, imps: [], undo: [], notes: null };
  const p = K.plan(K.buildRecords(phone), recs, {}, true, {}, { pristine: true }); K.applyPull(phone, p.pull);
  assert.deepEqual(phone.notes.log, S.notes.log); assert.deepEqual(phone.notes.rules, S.notes.rules); assert.deepEqual(phone.notes.ignore, S.notes.ignore);
  assert.deepEqual(phone.notes.entries.map(e => [e.id, e.amount, e.bankAmount]).sort(), S.notes.entries.map(e => [e.id, e.amount, e.bankAmount]).sort());
  assert.deepEqual(phone.dec, S.dec); assert.equal(phone.notes.trash.length, 1);
});
test('history: JSON backup round trip keeps everything and the original Notes amount (320 stays 320, bank 320.40 beside it)', () => {
  const S = JSON.parse(JSON.stringify(state())); assert.equal(S.notes.entries[0].amount, 320); assert.equal(S.notes.entries[0].bankAmount, 320.4); assert.ok(C.sameSig(C.signature(S), C.signature(state())));
});
test('history: Safe-cleanup compaction removes only raw statement text; log, rules, Notes and amounts are untouched', () => {
  const S = state(), before = JSON.stringify(S.notes), sig = C.signature(S); assert.equal(C.compactRaw(S), 1); assert.equal(JSON.stringify(S.notes), before); assert.ok(C.sameSig(sig, C.signature(S)));
});
