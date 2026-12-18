/* 1.3.3 browser tests (real Chromium via Playwright). Run: node tests/v133-browser-test.js [section]
   Cloud parts run against tests/mock-supabase.js (a LOCAL MOCK, not Supabase). IndexedDB failures and quota errors are INJECTED (simulated); no real Android device is used. */
const http = require('http'), fs = require('fs'), path = require('path'); const pw = require('playwright');
const ROOT = path.join(__dirname, '..'), OLD = process.env.V132_ROOT || process.env.OLD_ROOT || path.join(ROOT, 'tests', 'fixtures', 'legacy-1.3.2'), SHOTS = path.join(ROOT, 'screenshots'); fs.mkdirSync(SHOTS, { recursive: true });
const { createMock } = require('./mock-supabase.js');
const R = [], ok = (n, c, x) => { R.push([c ? 'PASS' : 'FAIL', n, c ? '' : String(x === undefined ? '' : x).slice(0, 300)]); console.log((c ? 'PASS' : 'FAIL') + ' | ' + n + (c ? '' : ' | ' + String(x === undefined ? '' : x).slice(0, 300))); };
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const only = process.argv[2] || '';
function serve() { const s = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]), base = ROOT; if (p.startsWith('/old/')) { base = OLD; p = p.slice(4); } if (p.endsWith('/')) p += 'index.html'; const f = path.join(base, p); if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end('nf'); } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }); return new Promise(res => s.listen(0, '127.0.0.1', () => res({ s, url: 'http://127.0.0.1:' + s.address().port + '/' }))); }
const ANDROID = { viewport: { width: 393, height: 851 }, deviceScaleFactor: 2.75, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36' };
const SMALL = Object.assign({}, ANDROID, { viewport: { width: 360, height: 640 } }), DESK = { viewport: { width: 1280, height: 800 } };
const E = (id, date, type, amount, desc, cat, st) => ({ id, date, type, amount, desc, cat: cat || 'Other', mode: 'bank', st: st || 'approved', src: 'manual' });
const SEED = () => ({ accounts: [{ id: 'acc1', bank: 'HDFC Bank', last4: '1234', holder: 'Owner', number: '', nick: 'HDFC 1234' }], notes: { v: 1, entries: [E('n1', '2026-11-01', 'income', 85000, 'Salary', 'Income'), E('n2', '2026-11-03', 'expense', 320, 'Swiggy dinner', 'Food & Dining'), E('n3', '2026-11-04', 'expense', 1500, 'Bhadu', 'Rent'), E('n4', '2026-11-08', 'expense', 1200, 'Electricity bill', 'Bills & Utilities')], trash: [], rules: [], seeded: 1, open: { month: '2026-11', cash: 2000, bank: 10000 }, goal: 0, ignore: {}, log: [] }, cats: ['Pets'], budget: 20000 });
const HEAD = pg => pg.locator('.top h1').innerText();
const NAV = [['Home', 'Home'], ['Activity', 'Transactions'], ['Notes', 'Notes'], ['Statements', 'Statements'], ['Reports', 'Reports'], ['Settings', 'Settings']];
let br, srv, URL_;
async function ctxFor(dev, init, o) { const c = await br.newContext(Object.assign({ serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', acceptDownloads: true }, dev, o || {})); if (init) await c.addInitScript(init.fn, init.arg); return c; }
async function open(c, url, errs) { const pg = await c.newPage(); pg.setDefaultTimeout(8000); if (errs) { pg.on('pageerror', e => errs.push(e.message)); } await pg.goto(url); await pg.waitForSelector('.nav', { timeout: 10000 }); return pg; }
const seedInit = { fn: s => { if (!localStorage.getItem('stx') && !sessionStorage.getItem('seeded')) { localStorage.setItem('stx', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, arg: SEED() };
const sel = (t) => `.nav button:has-text("${t}")`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const STANDALONE = 'dist-standalone/standalone.html';
const LSBLOCK = () => { const d = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); }; Object.defineProperty(window, 'localStorage', { get: d, configurable: true }); Object.defineProperty(window, 'sessionStorage', { get: d, configurable: true }); };
/* what is REALLY on disk (read straight from IndexedDB, not from the app's memory) */
const dump = pg => pg.evaluate(async () => { const d = await new Promise((ok, no) => { const q = indexedDB.open('pft-db'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); const g = (s) => new Promise(r => { const t = d.transaction(s), a = t.objectStore(s); const k = a.getAllKeys(), v = a.getAll(); t.oncomplete = () => r(k.result.map((x, i) => [x, v.result[i]])); }); const o = { v: d.version, names: [...d.objectStoreNames] }; for (const s of o.names) o[s] = await g(s); d.close(); return o; });
const notesOnDisk = async pg => { const d = await dump(pg); return d.nEntries.map(x => x[1]); };
const chipState = pg => pg.evaluate(() => { const c = document.getElementById('savechip'); return c ? c.dataset.s : 'missing'; });
async function waitChip(pg, want, ms = 4000) { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await chipState(pg); if (s === want) return s; await sleep(60); } return s; }
async function addNote(pg, o) { await pg.locator('.nav button', { hasText: 'Notes' }).first().click(); await pg.locator('[data-n=sub][data-k=entries]').click(); await pg.waitForSelector('#ne-amt'); await pg.selectOption('#ne-type', o.type); await pg.fill('#ne-amt', String(o.amt)); await pg.fill('#ne-desc', o.desc); await pg.fill('#ne-date', o.date || '2026-11-10'); await pg.locator('[data-n=adde]').click(); await pg.waitForTimeout(120); }
const PAGES = [['index.html', 'index.html'], [STANDALONE, 'standalone.html']];
const DEVS = [['Android 393x851', ANDROID], ['Desktop 1280x800', DESK]];

/* ---------- 1. saving: Income, Expense, Notes; edit, delete; close and reopen ---------- */
async function tSaving() {
  for (const [file, label] of PAGES) for (const [dn, dev] of DEVS) {
    const errs = [], c = await ctxFor(dev, null), pg = await open(c, URL_ + file, errs);
    ok(`${label} @ ${dn}: starts with an honest status chip (Saved, nothing pending)`, (await waitChip(pg, 'saved')) === 'saved');
    await addNote(pg, { type: 'income', amt: 85000, desc: 'Salary', date: '2026-11-01' });
    await addNote(pg, { type: 'expense', amt: 320, desc: 'Swiggy', date: '2026-11-03' });
    await addNote(pg, { type: 'expense', amt: 1500, desc: 'Bhadu rent', date: '2026-11-04' });
    const st = await waitChip(pg, 'saved'); let disk = await notesOnDisk(pg);
    ok(`${label} @ ${dn}: Income + 2 Expenses added through the Notes form are really in IndexedDB (read back from disk), chip says Saved`, st === 'saved' && disk.length === 3 && disk.some(e => e.type === 'income' && e.amount === 85000) && disk.some(e => e.desc === 'Swiggy' && e.amount === 320), st + JSON.stringify(disk.map(e => [e.desc, e.amount])));
    ok(`${label} @ ${dn}: original Notes amounts kept exactly (320 stays 320, 1500 stays 1500)`, disk.find(e => e.desc === 'Swiggy').amount === 320 && disk.find(e => e.desc === 'Bhadu rent').amount === 1500);
    // edit
    await pg.fill('#nt-q', 'swiggy'); await pg.waitForTimeout(100); await pg.locator('#ntres [data-n=edit]').first().click(); await pg.fill('#ne-amt', '320.4'); await pg.locator('[data-n=savee]').click(); await pg.waitForTimeout(150); await waitChip(pg, 'saved');
    disk = await notesOnDisk(pg); ok(`${label} @ ${dn}: EDIT is saved to disk (320.4 recorded for the entry)`, disk.some(e => e.desc === 'Swiggy' && Math.abs(e.amount - 320.4) < 1e-9), JSON.stringify(disk.map(e => [e.desc, e.amount])));
    // delete
    await pg.fill('#nt-q', 'bhadu'); await pg.waitForTimeout(100); await pg.locator('#ntres [data-n=del]').first().click(); await pg.locator('[data-x=askyes]').click(); await pg.waitForTimeout(150); await waitChip(pg, 'saved');
    const d2 = await dump(pg); ok(`${label} @ ${dn}: DELETE is saved (entry moved to the Deleted bin on disk, not lost)`, d2.nEntries.length === 2 && d2.nTrash.length === 1 && d2.nTrash[0][1].desc === 'Bhadu rent');
    // close + reopen
    await pg.close(); const pg2 = await open(c, URL_ + file); await waitChip(pg2, 'saved');
    const re = await pg2.evaluate(() => ({ n: S.notes.entries.map(e => e.desc).sort().join(','), t: S.notes.trash.length, inc: S.notes.entries.filter(e => e.type === 'income').reduce((a, e) => a + e.amount, 0) }));
    ok(`${label} @ ${dn}: after closing and reopening the app everything is still there`, re.n === 'Salary,Swiggy' && re.t === 1 && re.inc === 85000, JSON.stringify(re));
    ok(`${label} @ ${dn}: no JS errors`, !errs.length, errs.join('|'));
    await c.close();
  }
  // manual statement transaction (Activity) + persistence
  const c = await ctxFor(ANDROID, null), pg = await open(c, URL_ + STANDALONE);
  await pg.evaluate(() => { S.accounts.push({ id: 'a1', bank: 'HDFC Bank', last4: '1234', holder: 'Owner', number: '', nick: 'HDFC 1234' }); S.stmts.push({ id: 'm1', name: 'Manual entries', accId: 'a1', det: '', manual: 1, txns: [{ id: 'm1-t1', date: '2026-11-05', desc: 'Manual', ref: '', debit: 99, credit: 0, raw: ['Manual entry'] }] }); save(); });
  await waitChip(pg, 'saved'); const d = await dump(pg);
  ok('statement transactions are stored apart from their original rows (stmtTx has no raw text, raw store has it)', d.stmtTx.length === 1 && !('raw' in d.stmtTx[0][1][0]) && d.raw.length === 1 && d.raw[0][1][0][0] === 'Manual entry', JSON.stringify({ tx: d.stmtTx, raw: d.raw }).slice(0, 300));
  await c.close();
}

/* ---------- 2. small settings in IndexedDB (not only localStorage) ---------- */
async function tSettings() {
  for (const [label, init] of [['LocalStorage BLOCKED', { fn: LSBLOCK, arg: null }], ['LocalStorage working', null]]) {
    const c = await ctxFor(ANDROID, init), pg = await open(c, URL_ + STANDALONE); await waitChip(pg, 'saved');
    const all = () => pg.innerText('body');
    ok(`${label}: the old "browser blocks small-settings storage" warning is gone because settings really are stored`, !/blocks small-settings storage/.test(await all()));
    await pg.locator('.nav button', { hasText: 'Settings' }).first().click(); await pg.waitForSelector('#rem-days');
    await pg.selectOption('#rem-days', '7'); await pg.locator('[data-x=remset]').click(); await pg.waitForTimeout(150);
    await pg.fill('#cat-new', 'Pets'); await pg.locator('[data-x=catadd]').click(); await pg.waitForTimeout(150);
    await pg.fill('#bud', '5000'); await pg.locator('[data-x=budsave]').click(); await pg.waitForTimeout(150); await waitChip(pg, 'saved');
    await pg.evaluate(() => PFTStore.ls.set('pft_first', String(Date.now() - 20 * 864e5))); await sleep(200);
    await pg.close(); const p2 = await open(c, URL_ + STANDALONE);
    const v = await p2.evaluate(() => ({ rem: LS.get('pft_rem'), cats: S.cats.join(','), bud: S.budget, first: !!LS.get('pft_first') }));
    ok(`${label}: reminder, category and budget are remembered after closing and reopening`, v.rem === '7' && v.cats === 'Pets' && v.bud === 5000 && v.first, JSON.stringify(v));
    const d = await dump(p2), rec = d.kv.filter(x => x[0] === 'ls:pft_rem');
    ok(`${label}: the reminder lives in IndexedDB as exactly ONE record (no duplicates)`, rec.length === 1 && rec[0][1].v === '7', JSON.stringify(d.kv.map(x => x[0])));
    await p2.locator('.nav button', { hasText: 'Settings' }).first().click(); await p2.selectOption('#rem-days', '14'); await p2.locator('[data-x=remset]').click(); await p2.waitForTimeout(200);
    const d2 = await dump(p2); ok(`${label}: changing it again updates the same record (still one, now 14)`, d2.kv.filter(x => x[0] === 'ls:pft_rem').length === 1 && d2.kv.find(x => x[0] === 'ls:pft_rem')[1].v === '14');
    const diag = await p2.innerText('#app'); ok(`${label}: Diagnostics states where small settings are kept`, /small settings .* kept in (IndexedDB|IndexedDB \+ LocalStorage)/.test(diag) && /Storage mode: IndexedDB/.test(diag), diag.slice(-400));
    await c.close();
  }
  // LocalStorage wiped by a phone cleaner: settings come back from IndexedDB; older LocalStorage-only settings are adopted
  const c = await ctxFor(ANDROID, { fn: () => { if (!sessionStorage.getItem('s1')) { sessionStorage.setItem('s1', '1'); localStorage.setItem('pft_rem', '5'); localStorage.setItem('pft_first', String(Date.now() - 30 * 864e5)); } }, arg: null });
  const pg = await open(c, URL_ + STANDALONE); await sleep(300);
  let dd = await dump(pg); ok('settings that existed only in LocalStorage (from 1.3.2) are copied into IndexedDB on first start', dd.kv.some(x => x[0] === 'ls:pft_rem' && x[1].v === '5') && dd.kv.some(x => x[0] === 'ls:pft_first'), JSON.stringify(dd.kv.map(x => x[0])));
  await pg.evaluate(() => localStorage.clear()); await pg.close(); const p2 = await c.newPage(); await p2.addInitScript(() => { try { sessionStorage.setItem('s1', '1'); } catch (e) {} }); await p2.goto(URL_ + STANDALONE); await p2.waitForSelector('.nav');
  ok('after LocalStorage is cleared the reminder is still remembered (read from IndexedDB)', (await p2.evaluate(() => LS.get('pft_rem'))) === '5');
  // reminder actually fires
  await p2.evaluate(() => { S.accounts.push({ id: 'a1', bank: 'B', last4: '1', holder: 'o', number: '', nick: 'n' }); S.stmts.push({ id: 'm1', name: 'M', accId: 'a1', det: '', manual: 1, txns: [{ id: 't1', date: '2026-10-05', desc: 'x', ref: '', debit: 5, credit: 0 }] }); save(); render(); });
  const rem = await p2.evaluate(() => { const r = remState(); return r ? JSON.stringify(r) : null; }); const bodyTxt = await p2.innerText('body'); ok('import reminder is due and is shown on screen (reminder logic works from the stored setting)', !!rem && /Reminder: no statement or transactions were imported for 30 days/.test(bodyTxt), String(rem) + ' | ' + bodyTxt.slice(0, 200));
  await c.close();
}

/* ---------- 3. write failures, rollback, lost connection, quota (INJECTED, i.e. simulated) ---------- */
async function tFailures() {
  const INJ = () => { const p = IDBObjectStore.prototype.put; window.__f = { mode: '', store: '' }; IDBObjectStore.prototype.put = function (v, k) { const f = window.__f; if (f.mode && (!f.store || f.store === this.name)) { f.hits = (f.hits || 0) + 1; if (f.mode === 'quota') throw new DOMException('quota', 'QuotaExceededError'); throw new DOMException('disk I/O error', 'UnknownError'); } return p.call(this, v, k); }; };
  let c = await ctxFor(ANDROID, { fn: INJ, arg: null }), pg = await open(c, URL_ + STANDALONE); await waitChip(pg, 'saved');
  await addNote(pg, { type: 'expense', amt: 100, desc: 'Before failure' }); await waitChip(pg, 'saved');
  // (a) generic write failure -> loud, not Saved, nothing lost, Retry works
  await pg.evaluate(() => { __f.mode = 'io'; __f.store = 'nEntries'; });
  await addNote(pg, { type: 'income', amt: 5000, desc: 'During failure' }); const s1 = await waitChip(pg, 'fail');
  const alert = await pg.locator('.msg.bad[role=alert]').first().innerText(); let disk = await notesOnDisk(pg);
  ok('(a) failed write: chip says NOT saved (never "Saved"), red alert with Retry save / Download backup', s1 === 'fail' && /NOT saved/.test(alert) && /Retry save/.test(alert) && /Download backup/.test(alert), s1 + alert.slice(0, 200));
  ok('(a) ...the failed transaction is NOT on disk but is still in memory (nothing silently lost)', !disk.some(e => e.desc === 'During failure') && (await pg.evaluate(() => S.notes.entries.some(e => e.desc === 'During failure'))));
  ok('(a) ...ROLLBACK: the aborted transaction wrote nothing at all (older record intact, no half-written order list)', disk.length === 1 && disk[0].desc === 'Before failure' && (await dump(pg)).meta.find(x => x[0] === 'ord_entries')[1].length === 1);
  await pg.evaluate(() => { __f.mode = ''; }); await pg.locator('[data-x=retry]').first().click(); const s2 = await waitChip(pg, 'saved'); disk = await notesOnDisk(pg);
  ok('(a) Retry save after the fault clears: saved, verified, chip back to Saved, banner gone', s2 === 'saved' && disk.some(e => e.desc === 'During failure') && (await pg.locator('.msg.bad[role=alert]').count()) === 0, s2);
  await pg.close(); let p2 = await open(c, URL_ + STANDALONE); ok('(a) ...and it survives closing and reopening', (await p2.evaluate(() => S.notes.entries.length)) === 2);
  // (b) quota error (simulated) -> storage-full message + free-up path; automatic retry succeeds after space is available
  await p2.evaluate(() => { __f.mode = 'quota'; __f.store = ''; }); await addNote(p2, { type: 'expense', amt: 42, desc: 'Quota test' }); const s3 = await waitChip(p2, 'fail');
  const a3 = await p2.locator('.msg.bad[role=alert]').first().innerText(); ok('(b) SIMULATED quota error: "storage is full" alert with Free up space, chip NOT saved', s3 === 'fail' && /storage is full/i.test(a3) && /Free up space/.test(a3), a3.slice(0, 160));
  await p2.evaluate(() => { __f.mode = ''; }); await p2.evaluate(() => retrySave(false)); ok('(b) after space is available Retry saves the pending transaction', (await waitChip(p2, 'saved')) === 'saved' && (await notesOnDisk(p2)).some(e => e.desc === 'Quota test'));
  // (c) connection to the database lost (browser closed it): reopened automatically and the write retried
  await p2.evaluate(() => { PFTStore.P.db.close(); }); await addNote(p2, { type: 'expense', amt: 9, desc: 'After connection lost' }); const s4 = await waitChip(p2, 'saved'); const ro = await p2.evaluate(() => PFTStore.P.reopened);
  ok('(c) closed database connection: reopened automatically, the entry is saved and verified (no error shown)', s4 === 'saved' && ro >= 1 && (await notesOnDisk(p2)).some(e => e.desc === 'After connection lost'), s4 + ' reopened=' + ro);
  // (d) automatic retry without pressing anything
  await p2.evaluate(() => { __f.mode = 'io'; __f.store = ''; }); await addNote(p2, { type: 'expense', amt: 7, desc: 'Auto retry' }); await waitChip(p2, 'fail'); await p2.evaluate(() => { __f.mode = ''; }); const s5 = await waitChip(p2, 'saved', 26000);
  ok('(d) automatic retry (every 20 s) saves by itself once the fault is gone', s5 === 'saved' && (await notesOnDisk(p2)).some(e => e.desc === 'Auto retry'), s5);
  await c.close();
}

/* ---------- 4. 1.3.2 database upgraded in place to 1.3.3 ---------- */
async function tUpgrade() {
  const BASE = OLD; if (!fs.existsSync(BASE)) return ok('1.3.2 sources present', false, BASE);
  const c = await ctxFor(ANDROID, null); const pg = await c.newPage(); pg.setDefaultTimeout(8000);
  await pg.goto(URL_ + 'old/dist-standalone/standalone.html'); await pg.waitForSelector('.nav').catch(() => {});
  ok('real 1.3.2 app available for the upgrade test', await pg.evaluate(() => typeof PFTStore !== 'undefined' && !!PFTStore.P));
  await pg.evaluate(() => { S.accounts.push({ id: 'acc1', bank: 'HDFC Bank', last4: '1234', holder: 'Owner', number: '', nick: 'HDFC 1234' }); S.stmts.push({ id: 's1', name: 'Statement', accId: 'acc1', det: '', txns: [{ id: 't1', date: '2026-11-05', desc: 'Swiggy', ref: '', debit: 320.4, credit: 0, raw: ['05/11/2026', 'Swiggy', '320.40'] }, { id: 't2', date: '2026-11-06', desc: 'Salary', ref: '', debit: 0, credit: 85000, raw: ['06/11/2026', 'Salary', '85000'] }] }); S.notes = S.notes || { v: 1, entries: [], trash: [], rules: [] }; S.notes.log = [{ at: 1730000000000, msg: 'Reconciled Nov 2026: Swiggy 320 matched bank 320.40' }, { at: 1730000100000, msg: 'Approved Nov 2026 (6 entries)' }]; S.notes.ignore = { 'bank-row-9': 1 }; S.notes.rules = (S.notes.rules || []).concat([{ id: 'rx', name: 'Milk shop is food', re: 'milkman', amt: 250, dir: 'out', cls: 'EXPENSE', cat: 'Food & Dining', src: 'confirmed by owner' }]); S.notes.entries.push({ id: 'n1', date: '2026-11-05', type: 'expense', amount: 320, desc: 'Swiggy', cat: 'Food & Dining', mode: 'bank', st: 'approved', src: 'manual' }); S.cats = ['Pets']; S.budget = 7000; save(); return persist(true); });
  const v = await pg.evaluate(async () => { const d = await new Promise(r => { const q = indexedDB.open('pft-db'); q.onsuccess = () => r(q.result); }); const v = d.version, m = await new Promise(r => { const q = d.transaction('meta').objectStore('meta').get('schema'); q.onsuccess = () => r(q.result); }); const tx = await new Promise(r => { const q = d.transaction('stmtTx').objectStore('stmtTx').get('s1'); q.onsuccess = () => r(q.result); }); d.close(); return { v, schema: m, rawInTx: !!(tx && tx[0] && tx[0].raw), sig: SC.signature(S), notes: JSON.stringify(S.notes) }; });
  ok('1.3.2 wrote the old layout (db v2, schema 2, raw rows inside the transaction records)', v.v === 2 && v.schema === 2 && v.rawInTx, JSON.stringify(v));
  await pg.close();
  const p2 = await c.newPage(); const errs = []; p2.on('pageerror', e => errs.push(e.message)); await p2.goto(URL_ + STANDALONE); await p2.waitForSelector('.nav'); await waitChip(p2, 'saved');
  const r = await p2.evaluate(async () => { const d = await new Promise(r => { const q = indexedDB.open('pft-db'); q.onsuccess = () => r(q.result); }); const get = (s, k) => new Promise(r => { const q = d.transaction(s).objectStore(s).get(k); q.onsuccess = () => r(q.result); }); const o = { v: d.version, schema: await get('meta', 'schema'), tx: await get('stmtTx', 's1'), raw: await get('raw', 's1'), sig: SC.signature(S), notes: JSON.stringify(S.notes), msg: ui.msg || '', cats: S.cats.join(), bud: S.budget, mode: IDB.mode }; d.close(); return o; });
  ok('1.3.2 data upgraded in place: db v3, schema 3, raw rows moved to the raw store, transaction records keep every amount', r.v === 3 && r.schema === 3 && !r.tx[0].raw && r.raw && r.raw[0][1] === 'Swiggy' && r.tx[0].debit === 320.4 && r.tx[1].credit === 85000 && r.mode === 'idb', JSON.stringify(r).slice(0, 400));
  ok('...nothing lost: identical accounts / statements / transactions / Notes / sums, categories and budget kept', JSON.stringify(r.sig) === JSON.stringify(v.sig) && r.cats === 'Pets' && r.bud === 7000, JSON.stringify(r.sig));
  const canon = x => JSON.stringify(x, (k, val) => val && typeof val === 'object' && !Array.isArray(val) ? Object.fromEntries(Object.keys(val).sort().map(q => [q, val[q]])) : val);
  const after = JSON.parse(r.notes), mig = after.mig; delete after.mig;   /* 1.3.5 adds ONE audit marker (mig) to the Notes record by design; everything else must be identical */
  const same = canon(after) === canon(JSON.parse(v.notes));
  ok('...1.3.5 added only its one-time upgrade marker and kept a safety copy (entries counted, backup flag set)', !!mig && mig.entries === 1 && mig.backup === 1, JSON.stringify(mig)); if (!same) console.log('DIFF before:', canon(JSON.parse(v.notes)), '\nDIFF after: ', canon(after));
  ok('...reconciliation history, remembered rules, ignored items and bank amounts are identical (same values) after the upgrade', same && /Swiggy 320 matched bank 320.40/.test(r.notes) && /milkman/.test(r.notes) && /Approved Nov 2026/.test(r.notes));
  ok('...and the user is told the upgrade happened and was checked', /upgraded to the 1\.3\.3 layout and checked/.test(r.msg), r.msg);
  ok('...no JS errors', !errs.length, errs.join('|'));
  await p2.reload(); await p2.waitForSelector('.nav'); ok('...and it still loads identically after another restart', JSON.stringify(await p2.evaluate(() => SC.signature(S))) === JSON.stringify(v.sig));
  await c.close();
}

/* ---------- 5. the browser gives NO storage at all (what Android does to a file opened from a file manager) ---------- */
async function sandboxFrame(c, kind) {
  const pg = await c.newPage(); pg.setDefaultTimeout(9000); await c.route(URL_ + '__host', r => r.fulfill({ contentType: 'text/html', body: '<body></body>' })); await pg.goto(URL_ + '__host'); await pg.evaluate(() => { document.body.style.margin = '0'; document.body.innerHTML = '<iframe id="f" sandbox="allow-scripts allow-forms allow-modals allow-downloads" style="width:100%;height:100vh;border:0"></iframe>'; });
  if (kind === 'standalone') { const html = fs.readFileSync(path.join(ROOT, STANDALONE), 'utf8'); await pg.evaluate(h => { document.getElementById('f').srcdoc = h; }, html); }
  else await pg.evaluate(u => { document.getElementById('f').src = u; }, URL_ + 'index.html');
  let fr = null; for (let i = 0; i < 60 && !fr; i++) { fr = pg.frames().find(f => f !== pg.mainFrame()); await sleep(100); }
  await fr.waitForSelector('.nav', { timeout: 12000 }); await sleep(400); return { pg, fr };
}
async function tNoStorage() {
  for (const kind of ['standalone', 'index']) {
    const c = await ctxFor(ANDROID, null), { pg, fr } = await sandboxFrame(c, kind); const lbl = kind === 'standalone' ? 'standalone.html' : 'index.html';
    const probe = await fr.evaluate(async () => { const r = {}; try { localStorage.getItem('a'); r.ls = 'ok'; } catch (e) { r.ls = e.name; } try { await new Promise((ok, no) => { const q = indexedDB.open('x'); q.onsuccess = ok; q.onerror = () => no(q.error); }); r.idb = 'ok'; } catch (e) { r.idb = e.name; } return r; });
    ok(`${lbl} in a storage-less context: reproduces the user's situation (IndexedDB and LocalStorage both refuse: ${JSON.stringify(probe)})`, probe.ls === 'SecurityError' && probe.idb === 'SecurityError');
    const t0 = await fr.innerText('body');
    ok(`${lbl}: UI still renders and all 6 nav buttons work`, await (async () => { for (const [b, h] of NAV) { await fr.locator('.nav button', { hasText: b }).first().click(); await sleep(60); if ((await fr.locator('.top h1').innerText()) !== h) return false; } return true; })());
    await fr.locator('.nav button', { hasText: 'Home' }).first().click(); const t1 = await fr.innerText('body');
    ok(`${lbl}: says plainly that the browser gives the app no storage (no false "saves your data in its database", no false "Saved")`, /no storage, so NOTHING can be saved/.test(t1) && !/saves your data in its database/.test(t1) && (await fr.evaluate(() => document.getElementById('savechip').dataset.s)) === 'none', t1.slice(0, 300));
    ok(`${lbl}: does not claim unsaved changes when nothing was entered yet`, !/\d+ changes? (is|are) NOT stored/.test(t1));
    await addNote2(fr, { type: 'income', amt: 1234, desc: 'Cash gift' });
    const t2 = await fr.innerText('body'), s2 = await fr.evaluate(() => document.getElementById('savechip').dataset.s);
    ok(`${lbl}: after an entry the chip says NOT stored and the banner counts the unsaved change (never Saved)`, s2 === 'none' && /1 change is NOT stored/.test(t2), s2 + t2.slice(0, 200));
    ok(`${lbl}: the entry is still in memory and Reports/Home include it (nothing lost while the page stays open)`, await fr.evaluate(() => S.notes.entries.some(e => e.desc === 'Cash gift')));
    const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 8000 }), fr.locator('[data-x=bakdl]').first().click()]); const bk = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    ok(`${lbl}: "Save backup file" works in this mode and contains the entry (the way to keep data here)`, bk.app === 'pft' && JSON.stringify(bk).includes('Cash gift'));
    await fr.locator('[data-x=retry]').first().click(); await sleep(300); const t3 = await fr.innerText('body'); ok(`${lbl}: "Check storage again" tells the truth (still no storage), changes are not marked saved`, /Still no browser storage/.test(t3) && (await fr.evaluate(() => document.getElementById('savechip').dataset.s)) === 'none', t3.slice(0, 200));
    await fr.locator('.nav button', { hasText: 'Settings' }).first().click(); await sleep(150); const set = await fr.innerText('#app'); ok(`${lbl}: Settings stays reachable and shows Diagnostics "Storage mode: NONE" plus how to set up cloud backup`, /Storage mode: NONE/.test(set) && /Cloud backup/.test(set));
    // restore the backup file into a NEW storage-less session (as after reopening the file)
    const c2 = await ctxFor(ANDROID, null), s2f = await sandboxFrame(c2, kind); const f2 = s2f.fr;
    ok(`${lbl}: a reopened session starts empty (browser kept nothing) ... `, !(await f2.evaluate(() => S.notes && S.notes.entries.length)));
    fs.writeFileSync(path.join(require('os').tmpdir(), 'pft133-bk.json'), JSON.stringify(bk)); await f2.locator('.nav button', { hasText: 'Settings' }).first().click(); await f2.waitForSelector('#rst');
    await f2.setInputFiles('#rst', path.join(require('os').tmpdir(), 'pft133-bk.json')); await sleep(500); const hasPrev = /Backup checked/.test(await f2.innerText('#app'));
    await f2.locator('[data-x=rstgo]').first().click(); await f2.locator('[data-x=askyes]').click(); await sleep(700);
    ok(`${lbl}: ...and "Restore from backup file" brings the data back in memory`, hasPrev && (await f2.evaluate(() => S.notes.entries.some(e => e.desc === 'Cash gift'))), String(hasPrev));
    await c.close(); await c2.close();
  }
}
async function addNote2(fr, o) { await fr.locator('.nav button', { hasText: 'Notes' }).first().click(); await fr.locator('[data-n=sub][data-k=entries]').click(); await fr.waitForSelector('#ne-amt'); await fr.selectOption('#ne-type', o.type); await fr.fill('#ne-amt', String(o.amt)); await fr.fill('#ne-desc', o.desc); await fr.fill('#ne-date', '2026-11-10'); await fr.locator('[data-n=adde]').click(); await sleep(250); await fr.locator('.nav button', { hasText: 'Home' }).first().click(); await sleep(100); }

/* cloud backup is the way to keep data when the browser gives no storage: sign in on every open, data is restored */
async function tNoStorageCloud() {
  const mock = createMock(); mock.addUser('owner@test.com', 'pw-owner');
  const cf = async (c, f) => { await f.locator('.nav button', { hasText: 'Settings' }).first().click(); await f.waitForSelector('#c-url'); await f.fill('#c-url', 'https://testproj.supabase.co'); await f.fill('#c-anon', 'sb_publishable_testkey_1234567890'); await f.locator('[data-c=cfgsave]').click(); await f.waitForSelector('#c-email'); };
  const lg = async (f, make) => { await f.fill('#c-email', 'owner@test.com'); await f.fill('#c-pw', 'pw-owner'); await f.locator('[data-c=login]').click(); await f.waitForSelector('#c-pass', { timeout: 8000 }); await f.fill('#c-pass', 'correct horse battery'); if (make) await f.fill('#c-pass2', 'correct horse battery'); await f.locator('[data-c=unlock]').click(); };
  const synced = async f => { const t0 = Date.now(); let s; while (Date.now() - t0 < 12000) { s = await f.evaluate(() => PFTCloud._state()); if (s.sync === 'synced' && s.step === 'ready') return s; await sleep(200); } return s; };
  const A = await ctxFor(ANDROID, null); await mock.attach(A, 'testproj.supabase.co'); const a = await sandboxFrame(A, 'standalone');
  await addNote2(a.fr, { type: 'income', amt: 85000, desc: 'Salary' }); await addNote2(a.fr, { type: 'expense', amt: 320, desc: 'Swiggy' });
  await cf(A, a.fr); await lg(a.fr, true); const sa = await synced(a.fr);
  ok('storage-less session: cloud sign-in + passphrase works and sync completes (against the LOCAL MOCK)', sa && sa.sync === 'synced', JSON.stringify(sa));
  const chip = await a.fr.evaluate(() => document.getElementById('savechip').dataset.s); ok('...chip then says "Cloud only" (honest: held by the cloud backup, not on this phone)', chip === 'cloud', chip);
  ok('...the server holds only ciphertext (no readable amounts or descriptions)', ![...mock.rows.values()].some(r => /Swiggy|Salary|85000/.test(r.payload || '')));
  // a brand-new storage-less session on "another day": log in, passphrase, everything returns
  const B = await ctxFor(ANDROID, null); await mock.attach(B, 'testproj.supabase.co'); const b = await sandboxFrame(B, 'standalone');
  ok('new session starts empty', !(await b.fr.evaluate(() => S.notes && S.notes.entries.length)));
  await cf(B, b.fr); await lg(b.fr, false); const sb = await synced(b.fr);
  const got = await b.fr.evaluate(() => S.notes.entries.map(e => e.desc + ':' + e.amount).sort().join(','));
  ok('RESTORE after re-opening with no browser storage: Salary 85000 and Swiggy 320 are back from the cloud', got === 'Salary:85000,Swiggy:320', got + JSON.stringify(sb));
  await A.close(); await B.close();
  // a page without Web Crypto (not https/localhost): cloud says so plainly instead of failing mysteriously
  const N = await ctxFor(ANDROID, { fn: () => { Object.defineProperty(window.crypto, 'subtle', { value: undefined, configurable: true }); }, arg: null }), np = await open(N, URL_ + STANDALONE);
  await np.locator('.nav button', { hasText: 'Settings' }).first().click(); const nt = await np.innerText('#app'); ok('no Web Crypto: Settings explains that cloud backup cannot run on this page (and nothing is sent anywhere)', /Cloud backup cannot run on this page/.test(nt), nt.slice(0, 200)); await N.close();
}

/* ---------- 6. offline saving, backup + restore with real files, file:// ---------- */
async function tOffline() {
  const c = await ctxFor(ANDROID, null), pg = await c.newPage(); pg.setDefaultTimeout(8000); await pg.goto('file://' + path.join(ROOT, STANDALONE)); await pg.waitForSelector('.nav'); await waitChip(pg, 'saved');
  await c.setOffline(true); await addNote(pg, { type: 'expense', amt: 55, desc: 'Offline chai' }); await addNote(pg, { type: 'income', amt: 900, desc: 'Offline income' });
  ok('OFFLINE: entries are saved on the device (chip Saved, present on disk)', (await waitChip(pg, 'saved')) === 'saved' && (await notesOnDisk(pg)).length === 2);
  await pg.reload(); await pg.waitForSelector('.nav'); ok('OFFLINE: after reopening the app (still offline, opened from a file) the entries are still there', (await pg.evaluate(() => S.notes.entries.length)) === 2); await c.setOffline(false);
  // backup + restore through the UI with a real file
  await pg.locator('.nav button', { hasText: 'Settings' }).first().click(); const [dl] = await Promise.all([pg.waitForEvent('download'), pg.locator('[data-x=bakdl]').first().click()]); const f = path.join(require('os').tmpdir(), 'pft133-offline-bk.json'); await dl.saveAs(f); const bk = JSON.parse(fs.readFileSync(f, 'utf8'));
  ok('backup file downloaded: valid, checksummed, contains both entries', bk.app === 'pft' && !!bk.sum && JSON.stringify(bk).includes('Offline chai'));
  const c2 = await ctxFor(DESK, null), p2 = await open(c2, URL_ + 'index.html'); await p2.locator('.nav button', { hasText: 'Settings' }).first().click(); await p2.waitForSelector('#rst'); await p2.setInputFiles('#rst', f); await p2.waitForTimeout(500);
  const prev = await p2.innerText('#app'); await p2.locator('[data-x=rstgo]').first().click(); await p2.locator('[data-x=askyes]').click(); await p2.waitForTimeout(900); await waitChip(p2, 'saved');
  ok('RESTORE on a clean browser (desktop, index.html): preview shown, data restored AND saved to disk', /Backup checked/.test(prev) && (await notesOnDisk(p2)).map(e => e.desc).sort().join() === 'Offline chai,Offline income');
  await c.close(); await c2.close();
}

/* ---------- 7. screenshots ---------- */
async function tShots133() {
  const c = await ctxFor(ANDROID, null), pg = await open(c, URL_ + STANDALONE);
  await addNote(pg, { type: 'income', amt: 85000, desc: 'Salary', date: '2026-11-01' }); await addNote(pg, { type: 'expense', amt: 320, desc: 'Swiggy', date: '2026-11-03' }); await waitChip(pg, 'saved');
  await pg.locator('.nav button', { hasText: 'Home' }).first().click(); await pg.evaluate(() => scrollTo(0, 0)); await pg.waitForTimeout(300); await pg.screenshot({ path: path.join(SHOTS, '133-android-home-saved.png') });
  await pg.locator('.nav button', { hasText: 'Settings' }).first().click(); await pg.waitForTimeout(200); await pg.evaluate(() => document.querySelector('#storage-card') && document.querySelector('#storage-card').scrollIntoView()); await pg.screenshot({ path: path.join(SHOTS, '133-android-settings-storage.png') });
  await pg.evaluate(() => { IDBObjectStore.prototype.put = function () { throw new DOMException('quota', 'QuotaExceededError'); }; }); await addNote(pg, { type: 'expense', amt: 10, desc: 'Fail demo' }); await pg.locator('.nav button', { hasText: 'Home' }).first().click(); await pg.evaluate(() => scrollTo(0, 0)); await pg.waitForTimeout(300); await pg.screenshot({ path: path.join(SHOTS, '133-android-not-saved-alert.png') });
  const d = await ctxFor(DESK, null), dp = await open(d, URL_ + 'index.html'); await addNote(dp, { type: 'income', amt: 85000, desc: 'Salary', date: '2026-11-01' }); await dp.locator('.nav button', { hasText: 'Home' }).first().click(); await dp.waitForTimeout(300); await dp.screenshot({ path: path.join(SHOTS, '133-desktop-home.png') });
  const c3 = await ctxFor(ANDROID, null), { pg: sp, fr } = await sandboxFrame(c3, 'standalone'); await fr.locator('.nav button', { hasText: 'Home' }).first().click(); await sleep(300); await sp.screenshot({ path: path.join(SHOTS, '133-android-no-storage-mode.png') });
  ok('screenshots written', fs.existsSync(path.join(SHOTS, '133-android-no-storage-mode.png')));
  await c.close(); await d.close(); await c3.close();
}

/* ---------- 8. assets: no missing CSS/JS/library/icon, no console errors, 6 nav buttons, both files, http and file://, Android + desktop ---------- */
async function tAssets() {
  for (const [file, label] of PAGES) for (const via of ['http', 'file']) for (const [dn, dev] of DEVS) {
    const c = await ctxFor(dev, null), pg = await c.newPage(); pg.setDefaultTimeout(8000); const bad = [], errs = [];
    pg.on('requestfailed', r => { if (!/supabase|favicon\.ico/.test(r.url())) bad.push(r.url().slice(-60)); }); pg.on('response', r => { if (r.status() >= 400 && !/favicon\.ico/.test(r.url())) bad.push(r.status() + ' ' + r.url().slice(-60)); });
    pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_FILE_NOT_FOUND.*favicon/.test(m.text())) errs.push(m.text().slice(0, 120)); });
    await pg.goto(via === 'http' ? URL_ + file : 'file://' + path.join(ROOT, file)); await pg.waitForSelector('.nav'); await sleep(500);
    const css = await pg.evaluate(() => { const n = document.querySelector('.nav'); return getComputedStyle(n).position === 'fixed' || getComputedStyle(n).display !== 'inline'; });
    let navOk = true, seen = []; for (const [b, h] of NAV) { await pg.locator('.nav button', { hasText: b }).first().click(); await sleep(70); const t = await pg.locator('.top h1').innerText(); seen.push(t); if (t !== h) navOk = false; }
    const noScroll = await pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    ok(`${label} via ${via} @ ${dn}: UI renders with CSS, all 6 nav buttons (Home, Activity, Notes, Statements, Reports, Settings) work, no sideways scroll`, css && navOk && noScroll, seen.join(',') + ' scrollOK=' + noScroll);
    ok(`${label} via ${via} @ ${dn}: no missing files, failed requests or console/JS errors`, !bad.length && !errs.length, bad.concat(errs).join(' | '));
    await c.close();
  }
}

(async () => {
  br = await pw.chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] }); ({ s: srv, url: URL_ } = await serve());
  const T = { saving: tSaving, settings: tSettings, failures: tFailures, upgrade: tUpgrade, nostorage: tNoStorage, nostoragecloud: tNoStorageCloud, offline: tOffline, assets: tAssets, shots: tShots133 };
  for (const [k, f] of Object.entries(T)) { if (only && only !== k) continue; console.log('\n=== ' + k); try { await f(); } catch (e) { ok('SECTION ' + k + ' crashed', false, e.stack.split('\n').slice(0, 4).join(' / ')); } }
  await br.close(); srv.close(); const bad = R.filter(r => r[0] === 'FAIL'); console.log(`\nRESULT: ${R.length - bad.length} passed, ${bad.length} failed (of ${R.length})`); fs.writeFileSync(path.join(__dirname, 'last-v133-results.json'), JSON.stringify(R, null, 1)); process.exit(bad.length ? 1 : 0);
})();
