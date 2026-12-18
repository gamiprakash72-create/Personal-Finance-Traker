/* Unit tests for js/store-core.js: the split-database layout must be lossless and write only what changed. */
const test = require('node:test'), assert = require('node:assert/strict'); const C = require('../js/store-core.js');
const mk = () => ({ accounts: [{ id: 'a1', bank: 'X', last4: '1' }, { id: 'a2', bank: 'Y', last4: '2' }], stmts: [{ id: 's1', name: 'S1', accId: 'a1', det: '', txns: [{ id: 't1', date: '2026-11-01', desc: 'A', debit: 10, credit: 0, raw: ['r1'] }, { id: 't2', date: '2026-11-02', desc: 'B', debit: 0, credit: 5 }] }, { id: 's2', name: 'S2', accId: 'a2', manual: 1, txns: [] }], dec: { pairs: { k: 1 }, tx: {} }, win: 0, theme: 'dark', ed: { t1: { c: 'Food' } }, del: {}, cats: ['Pets'], va: {}, keep: {}, budget: 5000, imps: [{ id: 'i1', at: 2 }, { id: 'i2', at: 1 }], undo: [{ id: 'u1' }], notes: { v: 1, entries: [{ id: 'n1', st: 'approved', amount: 320 }, { id: 'n2', st: 'draft', amount: 5 }], trash: [{ id: 'n3' }], rules: [{ id: 'r1' }], open: { month: '2026-11', cash: 1, bank: 2 }, goal: 0, ignore: {}, log: [] } });
test('split -> join is lossless and keeps order', () => { const S = mk(); assert.deepEqual(C.join(C.split(S)), S); });
test('notes === null round-trips as null', () => { const S = mk(); S.notes = null; assert.equal(C.join(C.split(S)).notes, null); });
test('data lives in SEPARATE stores', () => { const R = C.split(mk()); assert.deepEqual(Object.keys(R.nEntries).sort(), ['n1', 'n2']); assert.deepEqual(Object.keys(R.stmtTx).sort(), ['s1', 's2']); assert.equal(R.accounts.a1.bank, 'X'); assert.ok(!('txns' in R.stmts.s1)); assert.equal(R.meta.schema, 3); });
test('a record missing from the order list is still kept (never dropped)', () => { const R = C.split(mk()); R.meta.ord_entries = ['n1']; assert.equal(C.join(R).notes.entries.length, 2); });
test('diff: unchanged state writes nothing', () => { const S = mk(), d1 = C.diff(C.split(S), {}); assert.ok(d1.put.length > 5); const d2 = C.diff(C.split(S), d1.next); assert.equal(d2.put.length, 0); assert.equal(d2.del.length, 0); });
test('diff: adding one Note writes the Note, the order list and nothing else big', () => { const S = mk(), k = C.diff(C.split(S), {}).next; S.notes.entries.push({ id: 'n9', st: 'approved', amount: 1 }); const d = C.diff(C.split(S), k); assert.deepEqual(d.put.map(p => p[0] + '/' + p[1]).sort(), ['meta/ord_entries', 'nEntries/n9']); });
test('diff: editing one transaction rewrites only that statement\'s transaction list', () => { const S = mk(), k = C.diff(C.split(S), {}).next; S.stmts[0].txns[0].desc = 'changed'; const d = C.diff(C.split(S), k); assert.deepEqual(d.put.map(p => p[0] + '/' + p[1]), ['stmtTx/s1']); });
test('diff: removing a record deletes exactly that record', () => { const S = mk(), k = C.diff(C.split(S), {}).next; S.notes.entries.splice(1, 1); const d = C.diff(C.split(S), k); assert.deepEqual(d.del, [['nEntries', 'n2']]); });
test('level: warning from 80%, critical from 95%', () => { assert.equal(C.level(79, 100), 'ok'); assert.equal(C.level(80, 100), 'warn'); assert.equal(C.level(94, 100), 'warn'); assert.equal(C.level(95, 100), 'crit'); assert.equal(C.level(1, 0), 'unknown'); });
test('analyze/compactRaw only touch the duplicated raw text', () => { const S = mk(), sig = C.signature(S), a = C.analyze(S); assert.equal(a.rawRows, 1); assert.equal(C.compactRaw(S), 1); assert.ok(C.sameSig(sig, C.signature(S)), 'financial signature unchanged'); assert.equal(S.stmts[0].txns[0].debit, 10); assert.equal(S.stmts[0].txns[0].desc, 'A'); assert.equal(C.analyze(S).rawRows, 0); });
test('signature detects a lost Note or transaction', () => { const S = mk(), sig = C.signature(S); S.notes.entries.pop(); assert.ok(!C.sameSig(sig, C.signature(S))); const T = mk(); T.stmts[0].txns.pop(); assert.ok(!C.sameSig(sig, C.signature(T))); });
test('signature counts approved Notes and their total', () => { const g = C.signature(mk()); assert.equal(g.approved, 1); assert.equal(g.approvedSum, 320); assert.equal(g.notes, 2); assert.equal(g.tx, 2); });

/* ---- 1.3.3: original statement rows live in their own store, apart from the essential transaction records ---- */
test('1.3.3: raw statement rows are split into their own store and the essential transaction record has no raw text', () => {
  const R = C.split(mk()); assert.deepEqual(R.raw.s1, [['r1'], null]); assert.ok(!('raw' in R.stmtTx.s1[0])); assert.equal(R.stmtTx.s1[0].desc, 'A'); assert.ok(!('s2' in R.raw));
});
test('1.3.3: join puts raw rows back exactly (lossless) and tolerates a missing raw store entry', () => {
  const S = mk(), R = C.split(S); assert.deepEqual(C.join(R), S); delete R.raw.s1; const J = C.join(R); assert.equal(J.stmts[0].txns[0].desc, 'A'); assert.equal(J.stmts[0].txns[0].raw, undefined); assert.equal(J.stmts[0].txns[0].debit, 10);
});
test('1.3.3: a 1.3.2 layout (raw text inside stmtTx, no raw store) still joins to the same data', () => {
  const S = mk(), R = C.split(S); R.stmtTx.s1 = S.stmts[0].txns; R.raw = {}; R.meta.schema = 2; assert.deepEqual(C.join(R), S);
});
test('1.3.3: removing the raw store entries (Safe cleanup) deletes only raw records and keeps every amount', () => {
  const S = mk(), k = C.diff(C.split(S), {}).next, before = C.signature(S); assert.equal(C.compactRaw(S), 1);
  const d = C.diff(C.split(S), k); assert.deepEqual(d.del.map(x => x[0] + ':' + x[1]), ['raw:s1']); assert.ok(C.sameSig(before, C.signature(S)));
});
test('1.3.3: editing a transaction does not rewrite the raw rows', () => {
  const S = mk(), k = C.diff(C.split(S), {}).next; S.stmts[0].txns[1].desc = 'edited'; const d = C.diff(C.split(S), k); assert.deepEqual(d.put.map(x => x[0]), ['stmtTx']);
});
