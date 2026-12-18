/* Unit tests for the 1.3.2 sync guarantees (js/cloud-core.js). Pure logic, no network. */
const test = require('node:test'), assert = require('node:assert/strict');
const K = require('../js/cloud-core.js');
const E = (id, o) => Object.assign({ id, date: '2026-11-03', type: 'expense', amount: 320, desc: 'Swiggy', cat: 'Food & Dining', mode: 'bank', st: 'approved', src: 'manual' }, o || {});
const base = () => ({ accounts: [{ id: 'a1', bank: 'X', last4: '1234' }], stmts: [], dec: { pairs: {}, tx: {} }, ed: {}, del: {}, cats: ['Rent'], va: {}, keep: {}, budget: 0, imps: [], undo: [], notes: { v: 1, entries: [E('n1')], trash: [], rules: [], seeded: 1, open: { month: '2026-11', cash: 1, bank: 2 }, goal: 0, ignore: {}, log: [] } });
const asRemote = (r, x) => Object.assign({ key: r.key, kind: r.kind, rec_id: r.rec_id, data: r.data, hash: r.hash, mod: 5000, deleted: false }, x || {});
const empty = () => ({ accounts: [], stmts: [], dec: { pairs: {}, tx: {} }, ed: {}, del: {}, cats: [], va: {}, keep: {}, budget: 0, imps: [], undo: [], notes: null });

test('FRESH PHONE: empty defaults never overwrite cloud data (the 1.3.0 bug)', () => {
  const cloud = K.buildRecords(base()).map(r => asRemote(r)), phone = empty();
  assert.ok(K.isPristine(phone));
  const p = K.plan(K.buildRecords(phone), cloud, {}, true, { 'meta/m_cats': 9e12 }, { pristine: true });
  assert.equal(p.push.length, 0, 'nothing is pushed from a pristine device'); assert.equal(p.tomb.length, 0); assert.equal(p.merge.length, 0);
  K.applyPull(phone, p.pull); assert.equal(phone.notes.entries.length, 1); assert.equal(phone.accounts.length, 1); assert.deepEqual(phone.cats, ['Rent']);
});
test('two devices add DIFFERENT notes entries: both survive (no whole-Notes overwrite)', () => {
  const A = base(), B = base(); B.notes.entries.push(E('n_phone', { amount: 99 })); A.notes.entries.push(E('n_laptop', { amount: 77 }));
  const syncedBase = Object.fromEntries(K.buildRecords(base()).map(r => [r.key, { hash: r.hash }]));
  const p = K.plan(K.buildRecords(A), K.buildRecords(B).map(r => asRemote(r)), syncedBase, false, {});
  assert.ok(p.pull.some(r => r.key === 'note/n_n_phone')); assert.ok(p.push.some(r => r.key === 'note/n_n_laptop')); assert.equal(p.conflicts.length, 0);
  K.applyPull(A, p.pull); assert.deepEqual(A.notes.entries.map(e => e.id).sort(), ['n1', 'n_laptop', 'n_phone']);
});
test('same entry never duplicated by repeated pulls (id-bound upsert)', () => {
  const S = base(), recs = K.buildRecords(S).filter(r => r.kind === 'note').map(r => ({ kind: r.kind, rec_id: r.rec_id, key: r.key, data: r.data }));
  for (let i = 0; i < 3; i++) K.applyPull(S, recs); assert.equal(S.notes.entries.length, 1);
});
test('entry moved to the bin on one side is live OR binned, never both', () => {
  const S = base(), bin = Object.assign({}, S.notes.entries[0], { deletedAt: 1 });
  K.applyPull(S, [{ kind: 'ntrash', rec_id: K.safeId('t_', 'n1'), key: 'ntrash/' + K.safeId('t_', 'n1'), data: bin }]);
  assert.equal(S.notes.entries.length, 0); assert.equal(S.notes.trash.length, 1);
});
test('settings changed on both devices are MERGED, nothing lost', () => {
  const A = base(), B = base(); A.cats = ['Rent', 'Pets']; B.cats = ['Rent', 'Gifts']; A.ed = { t1: { c: 'X' } }; B.ed = { t2: { c: 'Y' } };
  const sy = Object.fromEntries(K.buildRecords(base()).map(r => [r.key, { hash: r.hash }]));
  const p = K.plan(K.buildRecords(A), K.buildRecords(B).map(r => asRemote(r)), sy, false, { 'meta/m_cats': 1, 'meta/m_ed': 1 });
  const m = Object.fromEntries(p.merge.map(x => [x.key, x.data]));
  assert.deepEqual(m['meta/m_cats'].slice().sort(), ['Gifts', 'Pets', 'Rent']); assert.deepEqual(Object.keys(m['meta/m_ed']).sort(), ['t1', 't2']);
});
test('merge keeps time order for import history (newest first) and undo (oldest first)', () => {
  const imps = K.mergeVal([{ id: 'b', at: 20 }, { id: 'a', at: 10 }], [{ id: 'c', at: 30 }, { id: 'a', at: 10 }], true);
  assert.deepEqual(imps.map(x => x.id), ['c', 'b', 'a']);
  const undo = K.mergeVal([{ id: 'a', at: 10 }, { id: 'b', at: 20 }], [{ id: 'c', at: 15 }], false);
  assert.deepEqual(undo.map(x => x.id), ['a', 'c', 'b']);
});
test('legacy 1.3.0 m_notes blob is merged by id and never replaces per-entry notes', () => {
  const S = base(); K.applyPull(S, [{ kind: 'meta', rec_id: 'm_notes', key: 'meta/m_notes', data: { entries: [E('n1', { amount: 1 }), E('old2')] } }]);
  assert.deepEqual(S.notes.entries.map(e => e.id).sort(), ['n1', 'old2']); assert.equal(S.notes.entries.find(e => e.id === 'n1').amount, 320);
});
test('a device with real data is not pristine', () => { assert.ok(!K.isPristine(base())); const s = empty(); s.budget = 5; assert.ok(!K.isPristine(s)); });
test('record ids stay inside the server-allowed alphabet for notes', () => { assert.match(K.safeId('n_', 'n_ab"c/d'), K.ID_RE); });
