/* 1.3.5 unit tests: daily entries, approval states, audit trail, period reports, migration safety. Run: node --test tests/daily-core.test.js */
const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../js/notes-core.js'), D = require('../js/daily-core.js');
const mk = (date, type, amount, desc, extra) => Object.assign(C.mkEntry({ id: 'n_' + Math.random().toString(36).slice(2, 9), date, type, amount, desc, src: 'daily' }), extra || {});
const NOW = 1760000000000;

test('new entries start Pending (stored as draft) and are not counted by the ledger', () => {
  const e = mk('2026-11-15', 'expense', 320, 'Swiggy');
  assert.equal(D.statusOf(e), 'pending'); assert.equal(e.st, 'draft');
  assert.deepEqual(C.ledger([e]).total, { i: 0, e: 0, t: 0, s: 0 });
});
test('approve-all approves only valid pending entries and never counts anything twice', () => {
  const L = [mk('2026-11-01', 'income', 85000, 'Salary'), mk('2026-11-02', 'expense', 320, 'Swiggy'), mk('2026-11-03', 'expense', 1500, 'Bhadu rent')];
  const r1 = D.approve(L, NOW); assert.equal(r1.approved.length, 3);
  const before = JSON.stringify(C.ledger(L).total);
  const r2 = D.approve(L, NOW + 1); assert.equal(r2.approved.length, 0); assert.equal(r2.already, 3);
  assert.equal(JSON.stringify(C.ledger(L).total), before, 'second approval changes nothing');
  assert.equal(L[0].aud.length, 1, 'no duplicate audit line from the second approval');
  assert.deepEqual([C.ledger(L).total.i, C.ledger(L).total.e], [85000, 1820]);
});
test('rejected entries are never approved and never counted', () => {
  const a = mk('2026-11-02', 'expense', 100, 'x'), b = mk('2026-11-02', 'expense', 50, 'y');
  assert.ok(D.reject(a, 'wrong amount', NOW)); const r = D.approve([a, b], NOW);
  assert.deepEqual(r.approved, [b.id]); assert.equal(r.rejected, 1);
  assert.equal(C.ledger([a, b]).total.e, 50);
});
test('invalid entries (bad date or amount) are reported, not approved', () => {
  const bad = mk('2026-11-02', 'expense', 10, 'z'); bad.amount = 0; const bad2 = mk('2026-11-02', 'expense', 10, 'q'); bad2.date = '2026-13-40';
  const r = D.approve([bad, bad2], NOW); assert.equal(r.approved.length, 0); assert.equal(r.invalid.length, 2);
});
test('held entries (needing a self-transfer or duplicate decision) stay pending', () => {
  const a = mk('2026-11-02', 'expense', 25000, 'transfer to savings'), b = mk('2026-11-02', 'expense', 40, 'tea');
  const r = D.approve([a, b], NOW, { [a.id]: 1 }); assert.deepEqual(r.held, [a.id]); assert.equal(D.statusOf(a), 'pending'); assert.equal(D.statusOf(b), 'approved');
});
test('reopen puts an approved entry back to pending, drops it from totals and keeps an audit trail', () => {
  const e = mk('2026-11-05', 'expense', 200, 'Fuel'); e.link = { tx: 'b1', bank: 200 }; D.approve([e], NOW);
  assert.equal(C.ledger([e]).total.e, 200);
  assert.ok(D.reopen(e, 'amount was 250', NOW + 5)); assert.equal(D.statusOf(e), 'pending'); assert.equal(C.ledger([e]).total.e, 0); assert.equal(e.link.bank, undefined);
  assert.deepEqual(e.aud.map(x => x.act), ['approved', 'reopened']);
  assert.ok(D.edit(e, { amount: 250 }, NOW + 6)); assert.match(e.aud[2].msg, /amount 200 → 250/); D.approve([e], NOW + 7); assert.equal(C.ledger([e]).total.e, 250);
});
test('approved entries cannot be edited in place', () => {
  const e = mk('2026-11-05', 'expense', 200, 'Fuel'); D.approve([e], NOW); assert.equal(D.edit(e, { amount: 1 }, NOW), false); assert.equal(e.amount, 200);
});
test('daily totals: income, expense and balance; entered vs approved', () => {
  const L = [mk('2026-11-15', 'income', 1000, 'a'), mk('2026-11-15', 'expense', 300, 'b'), mk('2026-11-15', 'expense', 99, 'c'), mk('2026-11-14', 'expense', 7, 'd')];
  D.approve([L[0], L[1]], NOW); D.reject(L[2], '', NOW);
  assert.deepEqual([D.dayTotals(L, '2026-11-15', 'entered').i, D.dayTotals(L, '2026-11-15', 'entered').e, D.dayTotals(L, '2026-11-15', 'entered').bal], [1000, 300, 700]);
  assert.equal(D.dayTotals(L, '2026-11-15', 'approved').e, 300); assert.equal(D.dayTotals(L, '2026-11-14', 'approved').e, 0);
});
test('self-transfers are not counted as income or expense in daily totals', () => {
  const t = mk('2026-11-15', 'expense', 25000, 'to savings', { cls: 'TRANSFER' }); D.approve([t], NOW);
  const T = D.dayTotals([t], '2026-11-15', 'approved'); assert.deepEqual([T.i, T.e, T.t], [0, 0, 25000]);
});
test('rent stays an expense (Bhadu 1,500 rule keeps its classification)', () => {
  const e = mk('2026-11-03', 'expense', 1500, 'Bhadu', { cls: 'EXPENSE', cat: 'Rent' }); D.approve([e], NOW);
  const L = C.ledger([e]); assert.equal(L.total.e, 1500); assert.equal(L.months['2026-11'].cats.Rent, 1500);
});
test('monthly ledger equals the sum of approved daily entries (integrity) across month boundaries', () => {
  const L = [mk('2026-10-31', 'expense', 10, 'a'), mk('2026-11-01', 'expense', 20.1, 'b'), mk('2026-11-30', 'income', 500.25, 'c'), mk('2026-11-30', 'expense', 0.3, 'd'), mk('2026-12-01', 'expense', 5, 'e')];
  D.approve(L, NOW); const m = D.integrity(L, '2026-11'); assert.ok(m.ok); assert.deepEqual(m.ledger, { i: 500.25, e: 20.4, t: 0 });
});
test('rounding: 0.1 + 0.2 style sums stay exact to 2 decimals', () => {
  const L = [mk('2026-11-02', 'expense', 0.1, 'a'), mk('2026-11-02', 'expense', 0.2, 'b')]; D.approve(L, NOW); assert.equal(D.dayTotals(L, '2026-11-02', 'approved').e, 0.3);
});
test('week bounds run Monday to Sunday, including across a month end', () => {
  assert.deepEqual(D.weekBounds('2026-11-15'), { from: '2026-11-09', to: '2026-11-15' });   /* Sunday */
  assert.deepEqual(D.weekBounds('2026-11-30'), { from: '2026-11-30', to: '2026-12-06' });   /* Monday */
  assert.deepEqual(D.weekBounds('2026-01-01'), { from: '2025-12-29', to: '2026-01-04' });
});
test('daily / weekly / monthly reports use approved entries and show pending separately', () => {
  const L = [mk('2026-11-09', 'income', 100, 'a'), mk('2026-11-12', 'expense', 40, 'b', { cat: 'Food' }), mk('2026-11-15', 'expense', 10, 'c', { cat: 'Food' }), mk('2026-11-20', 'expense', 7, 'd')];
  D.approve(L.slice(0, 3), NOW);
  const w = D.report(L, 'week', '2026-11-12'); assert.deepEqual([w.income, w.expense, w.balance, w.count], [100, 50, 50, 3]); assert.equal(w.cats.Food, 50);
  const d = D.report(L, 'day', '2026-11-20'); assert.equal(d.expense, 0); assert.equal(d.pending.e, 7);
  const m = D.report(L, 'month', '2026-11-01'); assert.equal(m.to, '2026-11-30'); assert.equal(m.expense, 50); assert.equal(m.pending.e, 7);
  assert.equal(D.report(L, 'month', '2026-02-10').to, '2026-02-28');
});
test('search and history filter by date range, status, type and text', () => {
  const L = [mk('2026-11-01', 'expense', 320, 'Swiggy dinner'), mk('2026-11-02', 'income', 50, 'refund'), mk('2026-11-03', 'expense', 90, 'Milk')]; D.approve([L[2]], NOW);
  assert.equal(D.search(L, { q: 'swiggy' }).length, 1); assert.equal(D.search(L, { status: 'approved' }).length, 1); assert.equal(D.search(L, { type: 'income' }).length, 1);
  assert.equal(D.search(L, { from: '2026-11-02', to: '2026-11-03' }).length, 2); assert.equal(D.search(L, { q: '320' }).length, 1);
  assert.deepEqual(D.history(L).map(g => g.date), ['2026-11-03', '2026-11-02', '2026-11-01']);
});
test('bank statement rows never change Notes amounts: 320 stays 320 against a 320.40 bank row', () => {
  const e = mk('2026-11-05', 'expense', 320, 'Swiggy'), bank = [{ id: 'b1', date: '2026-11-05', debit: 320.4, credit: 0, desc: 'UPI SWIGGY', ref: '', self: null }];
  const R = C.reconcile([e], bank, null, [], { month: '2026-11' }); assert.equal(R.rows[0].st, 'matched'); assert.equal(e.amount, 320); D.approve([e], NOW); assert.equal(C.ledger([e]).total.e, 320);
});
test('sanitize keeps rejected status, audit trail and migration marker (backup/restore/cloud round trip)', () => {
  const e = mk('2026-11-05', 'expense', 200, 'Fuel'); D.reject(e, 'duplicate', NOW);
  const raw = { v: 1, entries: [e], mig: { at: NOW, from: '1.3.4', entries: 1, approved: 0, backup: 1 } }, r = C.sanitize(JSON.parse(JSON.stringify(raw))).notes;
  assert.equal(r.entries[0].st, 'rejected'); assert.equal(r.entries[0].rejWhy, 'duplicate'); assert.equal(r.entries[0].aud[0].act, 'rejected'); assert.equal(r.mig.from, '1.3.4');
});
test('1.3.4 data loads unchanged: every field of every entry survives sanitize', () => {
  const old = { v: 1, entries: [{ id: 'n_a1', date: '2026-10-03', type: 'expense', amount: 640, desc: 'Swiggy', cat: 'Food & Dining', mode: 'bank', st: 'approved', src: 'import', link: { tx: 'tx1', bank: 640, date: '2026-10-03' } },
    { id: 'n_a2', date: '2026-10-04', type: 'income', amount: 85000, desc: 'Salary', cat: '', mode: 'bank', st: 'draft', src: 'manual' }], trash: [], rules: [], seeded: 1, opts: { tol: 0.5, pct: 0, days: 2, remind: true }, open: null, goal: 0, ignore: {}, log: [] };
  const r = C.sanitize(JSON.parse(JSON.stringify(old))).notes;
  assert.equal(r.entries.length, 2); assert.equal(r.entries[0].st, 'approved'); assert.equal(r.entries[0].link.bank, 640); assert.equal(r.entries[1].st, 'draft'); assert.equal(D.statusOf(r.entries[1]), 'pending');
  assert.equal(C.ledger(r.entries).total.e, 640);
});
test('preMigrate takes a full copy of the raw 1.3.4 notes once, and is skipped after the marker exists', () => {
  const raw = { v: 1, entries: [{ id: 'a', date: '2026-10-01', type: 'expense', amount: 1, st: 'approved' }, { id: 'b', date: '2026-10-01', type: 'expense', amount: 2, st: 'draft' }] };
  const p = D.preMigrate(raw); assert.equal(p.entries, 2); assert.equal(p.approved, 1); assert.deepEqual(JSON.parse(p.json), raw);
  assert.equal(D.preMigrate(Object.assign({}, raw, { mig: { at: 1 } })), null); assert.equal(D.preMigrate(null), null);
});
