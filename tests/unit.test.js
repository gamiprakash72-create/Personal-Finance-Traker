/* Unit tests for js/cloud-core.js (encryption + sync planner). Run: npm run test:unit
   These test the LOGIC with an in-memory model. They do not talk to Supabase; real cloud tests need your project. */
const test = require('node:test'), assert = require('node:assert/strict');
const K = require('../js/cloud-core.js');

const S0 = () => ({ accounts: [{ id: 'a1', bank: 'X', last4: '1234' }], stmts: [{ id: 's1', txns: [{ id: 't1', date: '2026-01-02', debit: 5, credit: 0 }] }], dec: { pairs: {}, tx: {} }, ed: {}, del: {}, cats: [], va: {}, keep: {}, budget: 0, imps: [], undo: [] });
const hashes = recs => Object.fromEntries(recs.map(r => [r.key, { hash: r.hash }]));
const asRemote = (r, extra) => Object.assign({ key: r.key, kind: r.kind, rec_id: r.rec_id, data: r.data, hash: r.hash, mod: 1, deleted: false }, extra || {});

test('AES-GCM round trip', async () => {
  const salt = K.randomSalt(), key = await K.deriveKey('correct horse battery', salt, 1000);
  const env = await K.encrypt(key, { hello: 'rupee ₹' }, 'stmt/s_1');
  assert.deepEqual(await K.decrypt(key, env, 'stmt/s_1'), { hello: 'rupee ₹' });
  assert.ok(!env.includes('rupee'), 'ciphertext must not contain plaintext');
});
test('wrong passphrase fails', async () => {
  const salt = K.randomSalt(), k1 = await K.deriveKey('aaaaaaaaaa', salt, 1000), k2 = await K.deriveKey('bbbbbbbbbb', salt, 1000);
  const env = await K.encrypt(k1, { a: 1 }, 'x/y');
  await assert.rejects(K.decrypt(k2, env, 'x/y'));
});
test('tampered ciphertext is rejected', async () => {
  const key = await K.deriveKey('passphrase-1', K.randomSalt(), 1000), env = await K.encrypt(key, { a: 1 }, 'x/y');
  const p = env.split('.'), ct = K.unb64(p[2]); ct[0] ^= 1; p[2] = K.b64(ct);
  await assert.rejects(K.decrypt(key, p.join('.'), 'x/y'));
});
test('record cannot be swapped to another id (AAD binding)', async () => {
  const key = await K.deriveKey('passphrase-1', K.randomSalt(), 1000), env = await K.encrypt(key, { a: 1 }, 'stmt/s_1');
  await assert.rejects(K.decrypt(key, env, 'stmt/s_2'));
});
test('derived key is not extractable', async () => {
  const key = await K.deriveKey('passphrase-1', K.randomSalt(), 1000);
  assert.equal(key.extractable, false);
  await assert.rejects(globalThis.crypto.subtle.exportKey('raw', key));
});
test('safeId produces only server-allowed characters', () => {
  const id = K.safeId('s_', 'we"ird/id<>'); assert.match(id, K.ID_RE);
});
test('first sync with empty cloud pushes everything and deletes nothing', () => {
  const local = K.buildRecords(S0()), p = K.plan(local, [], {}, true, {});
  assert.equal(p.push.length, local.length); assert.equal(p.pull.length, 0); assert.equal(p.tomb.length, 0);
});
test('first sync merges union: remote-only record is pulled, local-only is pushed, nothing deleted', () => {
  const A = S0(), B = S0(); B.stmts.push({ id: 's2', txns: [] }); A.accounts.push({ id: 'a2', bank: 'Y', last4: '9999' });
  const p = K.plan(K.buildRecords(A), K.buildRecords(B).map(r => asRemote(r)), {}, true, {});
  assert.ok(p.pull.some(r => r.key === 'stmt/s_s2')); assert.ok(p.push.some(r => r.key === 'account/a_a2')); assert.equal(p.tomb.length, 0);
});
test('no duplicate records: identical data on both sides is "same", not re-sent', () => {
  const local = K.buildRecords(S0()), p = K.plan(local, local.map(r => asRemote(r)), {}, true, {});
  assert.equal(p.push.length, 0); assert.equal(p.pull.length, 0); assert.equal(p.same.length, local.length);
});
test('local edit after sync is pushed, untouched remote is not pulled', () => {
  const S = S0(), base = K.buildRecords(S), synced = hashes(base); S.stmts[0].name = 'edited';
  const p = K.plan(K.buildRecords(S), base.map(r => asRemote(r)), synced, false, {});
  assert.deepEqual(p.push.map(r => r.key), ['stmt/s_s1']); assert.equal(p.pull.length, 0);
});
test('remote edit after sync is pulled', () => {
  const S = S0(), base = K.buildRecords(S), synced = hashes(base), R = S0(); R.stmts[0].name = 'from phone';
  const p = K.plan(base, K.buildRecords(R).map(r => asRemote(r)), synced, false, {});
  assert.deepEqual(p.pull.map(r => r.key), ['stmt/s_s1']); assert.equal(p.push.length, 0); assert.equal(p.conflicts.length, 0);
});
test('conflict: both changed, newer wins and the loser is kept in the conflict list', () => {
  const S = S0(), base = K.buildRecords(S), synced = hashes(base); S.stmts[0].name = 'desktop';
  const R = S0(); R.stmts[0].name = 'phone';
  const remote = K.buildRecords(R).map(r => asRemote(r, { mod: 2000 }));
  let p = K.plan(K.buildRecords(S), remote, synced, false, { 'stmt/s_s1': 1000 });
  assert.equal(p.conflicts.length, 1); assert.equal(p.conflicts[0].kept, 'remote'); assert.equal(p.conflicts[0].lost.name, 'desktop');
  p = K.plan(K.buildRecords(S), remote, synced, false, { 'stmt/s_s1': 3000 });
  assert.equal(p.conflicts[0].kept, 'local'); assert.equal(p.conflicts[0].lost.name, 'phone');
});
test('local delete after sync becomes a tombstone only if remote is unchanged', () => {
  const S = S0(), base = K.buildRecords(S), synced = hashes(base); S.stmts = [];
  let p = K.plan(K.buildRecords(S), base.map(r => asRemote(r)), synced, false, {});
  assert.deepEqual(p.tomb, ['stmt/s_s1']);
  const R = S0(); R.stmts[0].name = 'edited elsewhere';
  p = K.plan(K.buildRecords(S), K.buildRecords(R).map(r => asRemote(r)), synced, false, {});
  assert.equal(p.tomb.length, 0); assert.ok(p.pull.some(r => r.key === 'stmt/s_s1'), 'edited record is restored, not lost');
});
test('remote tombstone never deletes local data on the first sync', () => {
  const local = K.buildRecords(S0()), remote = local.map(r => asRemote(r, { deleted: true, hash: 'del', data: undefined }));
  const p = K.plan(local, remote, {}, true, {});
  assert.equal(p.pull.length, 0); assert.equal(p.push.length, local.length);
});
test('remote tombstone deletes an untouched record after a prior sync; locally edited record survives', () => {
  const S = S0(), base = K.buildRecords(S), synced = hashes(base), tomb = base.map(r => asRemote(r, { deleted: true, hash: 'del' }));
  let p = K.plan(base, tomb, synced, false, {}); assert.equal(p.pull.filter(r => r.deleted).length, base.length);
  S.stmts[0].name = 'changed'; p = K.plan(K.buildRecords(S), tomb, synced, false, {});
  assert.ok(p.push.some(r => r.key === 'stmt/s_s1'));
});
test('applyPull inserts, replaces and removes records without duplicating', () => {
  const S = S0(), n = { id: 's1', name: 'new', txns: [] };
  K.applyPull(S, [{ kind: 'stmt', key: 'stmt/s_s1', rec_id: 's_s1', data: n }]); assert.equal(S.stmts.length, 1); assert.equal(S.stmts[0].name, 'new');
  K.applyPull(S, [{ kind: 'stmt', key: 'stmt/s_s2', rec_id: 's_s2', data: { id: 's2', txns: [] } }]); assert.equal(S.stmts.length, 2);
  K.applyPull(S, [{ kind: 'stmt', key: 'stmt/s_s1', rec_id: 's_s1', deleted: true }]); assert.deepEqual(S.stmts.map(s => s.id), ['s2']);
  K.applyPull(S, [{ kind: 'meta', key: 'meta/m_budget', rec_id: 'm_budget', data: 500 }]); assert.equal(S.budget, 500);
});
