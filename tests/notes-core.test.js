/* Unit tests for js/notes-core.js (pure logic). Run: node --test tests/ */
const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../js/notes-core.js');
const E = (o) => C.mkEntry(Object.assign({ date: '2026-11-03', type: 'expense', amount: 320, desc: 'Swiggy dinner' }, o));
const B = (o) => Object.assign({ id: 'b' + Math.random().toString(36).slice(2, 7), date: '2026-11-03', debit: 320.4, credit: 0, desc: 'UPI-SWIGGY-ORDER', ref: '', acc: 'a1', accNick: 'Salary', self: null }, o);
const rec = (entries, bank, o, rules, extra) => C.reconcile(entries, bank, o, rules || [], Object.assign({ month: '2026-11' }, extra));

test('Rule 1: 320 in Notes matches 320.40 in bank; Notes amount is kept, bank amount shown separately', () => {
  const e = E({}), b = B({}), r = rec([e], [b], { tol: 0.5 });
  assert.equal(r.rows[0].st, 'matched'); assert.equal(r.rows[0].tx.id, b.id);
  assert.equal(r.rows[0].bankAmount, 320.4); assert.equal(r.rows[0].diff, 0.4); assert.equal(e.amount, 320);
  assert.equal(r.bankOnly.length, 0);
});
test('tolerance is configurable (smaller tolerance does not match; percent works)', () => {
  assert.equal(rec([E({})], [B({})], { tol: 0.1 }).rows[0].st, 'none');
  assert.equal(rec([E({ amount: 1000 })], [B({ debit: 1004 })], { tol: 0, pct: 0.5 }).rows[0].st, 'matched');
  assert.equal(rec([E({ amount: 320 })], [B({ debit: 321 })], { tol: 0.5 }).rows[0].st, 'none');
});
test('date window is configurable', () => {
  const b = B({ date: '2026-11-06', debit: 320 });
  assert.equal(rec([E({})], [b], { days: 2 }).rows[0].st, 'none');
  assert.notEqual(rec([E({})], [b], { days: 3 }).rows[0].st, 'none');
});
test('one bank row is never used twice (no duplicate transactions)', () => {
  const a = E({ desc: 'Swiggy' }), c = E({ desc: 'Swiggy' }), b = B({ debit: 320 });
  const r = rec([a, c], [b], { tol: 0.5 }), used = r.rows.filter(x => x.tx).map(x => x.tx.id);
  assert.equal(used.length, 1); assert.equal(r.rows.filter(x => x.st === 'none').length, 1);
});
test('identical Notes entries with two identical bank rows both match without asking', () => {
  const r = rec([E({}), E({})], [B({ id: 'x1', debit: 320 }), B({ id: 'x2', debit: 320 })], {});
  assert.deepEqual(r.rows.map(x => x.st), ['matched', 'matched']);
});
test('two different bank rows that both fit one Note => ask (review)', () => {
  const r = rec([E({ desc: 'Shopping' })], [B({ id: 'p', debit: 320, desc: 'AMAZON' }), B({ id: 'q', debit: 320, desc: 'FLIPKART' })], {});
  assert.equal(r.rows[0].st, 'review'); assert.ok(r.rows[0].alts.length >= 1);
});
test('type conflict (Notes expense, bank credit) is never silently matched', () => {
  const r = rec([E({})], [B({ debit: 0, credit: 320 })], {});
  assert.equal(r.rows[0].st, 'review'); assert.match(r.rows[0].why.join(' '), /Type differs/);
});
test('Rule 4: bank rows not in Notes are only reported; Notes unmatched are kept', () => {
  const entries = [E({ amount: 999, desc: 'Something' })], bank = [B({ debit: 55, desc: 'CHAI', date: '2026-11-10' })], n0 = entries.length;
  const r = rec(entries, bank, {});
  assert.equal(entries.length, n0); assert.equal(r.rows[0].st, 'none'); assert.equal(r.bankOnly.length, 1);
});
test('Rule 2: a possible self-transfer is never auto-classified; it asks', () => {
  const b = B({ debit: 5000, desc: 'NEFT TO SBI 7790', self: { why: 'looks like a transfer to Savings' } });
  const r = rec([E({ amount: 5000, desc: 'Moved money' })], [b], {});
  assert.equal(r.rows[0].needSelf, true); assert.equal(r.rows[0].cls, undefined);
});
test('Notes wording like "transfer to savings" also asks', () => {
  const r = rec([E({ amount: 5000, desc: 'Transfer to savings' })], [], {});
  assert.equal(r.rows[0].needSelf, true);
});
test('Rule 3: Bhadu/Rent 1500 self-transfer => Rent expense by remembered rule, no extra question', () => {
  const b = B({ debit: 1500, desc: 'NEFT TO 7790', self: { why: 'confirmed transfer to Savings', pair: 'cr1', strong: 1 } });
  const credit = B({ id: 'cr1', debit: 0, credit: 1500, acc: 'a2', accNick: 'Savings', desc: 'NEFT FROM 4821', self: { why: 'x', pair: b.id, strong: 1 } });
  const r = rec([E({ amount: 1500, desc: 'Bhadu', cat: '' })], [b, credit], { tol: 0.5 }, C.seedRules());
  const row = r.rows[0];
  assert.equal(row.st, 'matched'); assert.equal(row.cls, 'EXPENSE'); assert.equal(row.cat, 'Rent'); assert.equal(row.clsBy, 'rule'); assert.equal(row.needSelf, false);
  assert.equal(r.bankOnly.length, 0, 'no separate self-transfer entry for the other leg'); assert.equal(r.linked.length, 1);
});
test('Bhadu rule does not capture an unrelated 1500 note', () => {
  const b = B({ debit: 1500, desc: 'NEFT TO 7790', self: { why: 'x' } });
  const row = rec([E({ amount: 1500, desc: 'Gift' })], [b], {}, C.seedRules()).rows[0];
  assert.equal(row.cls, undefined); assert.equal(row.needSelf, true);
});
test('confirmed classification is remembered as a rule and applied next time', () => {
  const first = E({ amount: 2500, desc: 'Savings top up' }), rule = C.ruleFromEntry(first, 'TRANSFER', '');
  const b = B({ debit: 2500, desc: 'TO SAVINGS', self: { why: 'x' } });
  const row = rec([E({ amount: 2500, desc: 'Savings top up', date: '2026-11-05' })], [Object.assign(b, { date: '2026-11-05' })], {}, [rule]).rows[0];
  assert.equal(row.cls, 'TRANSFER'); assert.equal(row.needSelf, false);
});
test('duplicate detection: exact and near duplicates in Notes, dismissable', () => {
  const a = E({}), c = E({}), d = E({ desc: 'Swiggy dinner', amount: 320.3 });
  const r = rec([a, c, d], [], {}); assert.ok(r.dups.length >= 1); assert.ok(r.dups.some(x => x.exact));
  a.dupOk = c.dupOk = d.dupOk = 1; assert.equal(rec([a, c, d], [], {}).dups.length, 0);
});
test('import never adds an exact duplicate of an existing entry (multiset aware)', () => {
  const have = [E({})], inc = [{ e: E({}), line: 1 }, { e: E({}), line: 2 }, { e: E({ amount: 10, desc: 'tea' }), line: 3 }];
  const d = C.dedupeImport(have, inc); assert.equal(d.skipped.length, 1); assert.equal(d.add.length, 2);
});
test('parse: free text, headings, amounts with ₹ and /-, signs, issues reported not dropped', () => {
  const r = C.parseNotes('Income\n1 Nov Salary 85000\nExpenses\n03/11/2026 Swiggy ₹320\n4 Nov - Bhadu rent 1500/-\n5. Milk 60.50\nPetrol -1,250\nno amount\n', { month: '2026-11' });
  const x = r.entries.map(z => [z.e.date, z.e.type, z.e.amount, z.e.desc]);
  assert.deepEqual(x[0], ['2026-11-01', 'income', 85000, 'Salary']); assert.deepEqual(x[1], ['2026-11-03', 'expense', 320, 'Swiggy']);
  assert.deepEqual(x[2], ['2026-11-04', 'expense', 1500, 'Bhadu rent']); assert.deepEqual(x[3], ['2026-11-05', 'expense', 60.5, 'Milk']);
  assert.equal(r.entries[4].e.amount, 1250); assert.equal(r.entries[4].e.guess, 'date'); assert.equal(r.issues.length, 1);
});
test('parse: CSV table with type, category and separate income/expense columns', () => {
  const a = C.parseNotes('Date,Description,Amount,Type,Category\n03/11/2026,Swiggy,320,Expense,Food\n05/11/2026,Salary,85000,Income,\n', { month: '2026-11' });
  assert.deepEqual(a.entries.map(z => [z.e.type, z.e.amount, z.e.cat]), [['expense', 320, 'Food'], ['income', 85000, '']]);
  const b = C.parseNotes('Date;Particulars;Income;Expense\n01-11-2026;Salary;50000;\n02-11-2026;Rent;;1500\n', { month: '2026-11' });
  assert.deepEqual(b.entries.map(z => [z.e.type, z.e.amount]), [['income', 50000], ['expense', 1500]]);
});
test('ledger counts approved entries only and excludes self-transfers; balances roll forward by cash/bank', () => {
  const mk = (o) => Object.assign(E({}), { st: 'approved' }, o);
  const list = [mk({ type: 'income', amount: 1000, desc: 'Salary', mode: 'bank' }), mk({ amount: 200, cat: 'Food', mode: 'cash' }), mk({ amount: 500, cls: 'TRANSFER' }), Object.assign(E({ amount: 999 }), { st: 'draft' }), mk({ date: '2026-12-02', amount: 100, mode: 'bank' })];
  const L = C.ledger(list); assert.equal(L.months['2026-11'].i, 1000); assert.equal(L.months['2026-11'].e, 200); assert.equal(L.months['2026-11'].t, 500); assert.equal(L.months['2026-11'].s, 800);
  const open = { month: '2026-11', cash: 300, bank: 5000 }, b11 = C.balances(list, open, '2026-11'), b12 = C.balances(list, open, '2026-12');
  assert.deepEqual(b11.open, { cash: 300, bank: 5000, total: 5300 }); assert.deepEqual(b11.close, { cash: 100, bank: 6000, total: 6100 });
  assert.deepEqual(b12.open, b11.close); assert.equal(b12.close.bank, 5900);
});
test('sanitize rejects unsafe/invalid data and ignores prototype keys', () => {
  const good = C.sanitize({ entries: [E({ id: 'n_ok1' })], rules: C.seedRules(), seeded: 1 }); assert.equal(good.er.length, 0); assert.equal(good.notes.entries.length, 1);
  const bad = C.sanitize({ entries: [{ id: '../x', date: '2026-11-03', amount: 5 }, { id: 'n_2', date: '2026-02-31', amount: 5 }, { id: 'n_3', date: '2026-11-03', amount: -5 }, { id: 'n_4', date: '2026-11-03', amount: 5, link: { tx: 'a b' } }], __proto__: { x: 1 }, rules: [{ id: 'r1', re: '(' }] });
  assert.equal(bad.notes.entries.length, 1); assert.equal(bad.notes.entries[0].link, undefined); assert.ok(bad.er.length >= 4);
  assert.equal(C.sanitize(null).notes.entries.length, 0); assert.ok(C.sanitize([]).er.length);
});
test('PDF writer output is a valid PDF', () => {
  const b = C.pdfDoc(C.sheetsToLines('T', [{ name: 'S', head: ['A', 'B'], rows: [['x', { n: 1.5 }]] }])); assert.equal(Buffer.from(b.slice(0, 5)).toString(), '%PDF-'); assert.match(Buffer.from(b.slice(-6)).toString(), /%%EOF/);
});

test('cloud sync (1.3.2): every Notes entry is its own record and applies back; missing notes sync as null notesmeta', () => {
  const K = require('../js/cloud-core.js');
  const S1 = { accounts: [], stmts: [], dec: {}, ed: {}, del: {}, cats: [], va: {}, keep: {}, budget: 0, imps: [], undo: [], notes: { entries: [E({ id: 'n_1' }), E({ id: 'n_2' })], trash: [E({ id: 'n_3' })], rules: [], goal: 5 } };
  const recs = K.buildRecords(S1);
  assert.equal(recs.filter(x => x.kind === 'note').length, 2); assert.equal(recs.filter(x => x.kind === 'ntrash').length, 1);
  assert.ok(!recs.some(x => x.key === 'meta/m_notes'), 'no single blob record any more');
  const S2 = { accounts: [], stmts: [] }; K.applyPull(S2, recs.filter(x => /^(note|ntrash)$/.test(x.kind) || x.rec_id === 'm_notesmeta').map(r => ({ kind: r.kind, rec_id: r.rec_id, data: r.data, key: r.key })));
  assert.deepEqual(S2.notes.entries.map(e => e.id).sort(), ['n_1', 'n_2']); assert.equal(S2.notes.trash[0].id, 'n_3'); assert.equal(S2.notes.goal, 5);
  const none = K.buildRecords({ accounts: [], stmts: [] }).find(x => x.key === 'meta/m_notesmeta'); assert.equal(none.data, null);
});
