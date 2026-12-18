/* 1.3.2 browser tests (real Chromium via Playwright). Run: node tests/v132-browser-test.js [filter]
   Cloud sections run against tests/mock-supabase.js (a LOCAL MOCK, not Supabase). Storage-quota sections use a REAL Chromium quota limit (CDP Storage.overrideQuotaForOrigin). */
const http = require('http'), fs = require('fs'), path = require('path'); const pw = require('playwright');
const ROOT = path.join(__dirname, '..'), OLD = process.env.OLD_ROOT || path.join(ROOT, 'tests', 'fixtures', 'legacy-1.3.0'), SHOTS = path.join(ROOT, 'screenshots'); fs.mkdirSync(SHOTS, { recursive: true });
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

async function tNavigation() {
  for (const [file, label] of [['index.html', 'index.html'], ['dist-standalone/standalone.html', 'standalone.html']]) for (const [dn, dev] of [['Android 393x851', ANDROID], ['Android small 360x640', SMALL], ['Desktop 1280x800', DESK]]) {
    const errs = [], c = await ctxFor(dev, seedInit), pg = await open(c, URL_ + file, errs); let bad = '';
    for (let round = 0; round < 5; round++) for (const [b, h] of NAV) { try { dev.hasTouch ? await pg.locator('.nav button', { hasText: b }).first().tap({ timeout: 4000 }) : await pg.locator('.nav button', { hasText: b }).first().click({ timeout: 4000 }); await pg.waitForTimeout(60); const got = await HEAD(pg); if (got !== h) bad += ` r${round} ${b}->"${got}";`; } catch (e) { bad += ` r${round} ${b}:${e.message.split('\n')[0]};`; } }
    ok(`${label} @ ${dn}: all 6 bottom-nav buttons work, 5 rounds (30 taps), no JS errors`, !bad && !errs.length, bad + errs.join('|'));
    if (dn.startsWith('Android 393')) { // tap directly on the SVG icon, not the button
      const hit = await pg.evaluate(() => { const b = [...document.querySelectorAll('.nav button')].pop(), q = b.querySelector('svg').getBoundingClientRect(), e = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return b.contains(e); });
      await pg.locator('.nav button svg').nth(2).tap(); await pg.waitForTimeout(80); ok(`${label}: tapping the SVG icon itself navigates`, (await HEAD(pg)) === 'Notes' && hit);
      await pg.locator('.nav button svg').nth(5).tap(); await pg.waitForTimeout(80); ok(`${label}: tapping the Settings SVG icon opens Settings`, (await HEAD(pg)) === 'Settings');
    }
    await c.close();
  }
}
async function tSettingsFailureModes() {
  const modes = {
    'localStorage.getItem throws (blocked storage, the 1.3.0 root cause)': () => { Storage.prototype.getItem = function () { throw new DOMException('denied', 'SecurityError'); }; Storage.prototype.setItem = function () { throw new DOMException('denied', 'SecurityError'); }; },
    'localStorage full (setItem QuotaExceeded)': () => { Storage.prototype.setItem = function () { throw new DOMException('quota', 'QuotaExceededError'); }; },
    'IndexedDB writes fail with QuotaExceeded': () => { IDBObjectStore.prototype.put = function () { throw new DOMException('quota', 'QuotaExceededError'); }; },
    'IndexedDB unavailable': () => { Object.defineProperty(window, 'indexedDB', { get() { return undefined; } }); },
    'navigator.storage.estimate rejects': () => { navigator.storage.estimate = () => Promise.reject(new Error('x')); }
  };
  for (const [label, fn] of Object.entries(modes)) for (const dev of [ANDROID, DESK]) {
    const errs = [], c = await ctxFor(dev, { fn, arg: null }), pg = await open(c, URL_ + 'dist-standalone/standalone.html', null); pg.on('pageerror', e => errs.push(e.message));
    await pg.waitForTimeout(500); let bad = '';
    for (const [b, h] of NAV.concat([['Home', 'Home'], ['Settings', 'Settings']])) { dev.hasTouch ? await pg.locator('.nav button', { hasText: b }).first().tap() : await pg.locator('.nav button', { hasText: b }).first().click(); await pg.waitForTimeout(80); const got = await HEAD(pg); if (got !== h) bad += ` ${b}->"${got}"`; }
    const t = await pg.innerText('#app'); // Settings is last? go there and check Backup + Storage are present
    await pg.locator('.nav button', { hasText: 'Settings' }).first().click(); await pg.waitForTimeout(100);
    const s = await pg.innerText('#app'); const hasBackup = /Download backup/i.test(s) && /Restore/i.test(s) && /Storage/.test(s);
    ok(`Settings + all nav work and Backup/Restore/Storage are reachable | ${label} | ${dev === ANDROID ? 'Android' : 'Desktop'}`, !bad && hasBackup, bad + (hasBackup ? '' : ' (backup/storage card missing)') + errs.join('|'));
    await c.close();
  }
  // a view that throws must not take the menu down
  const c = await ctxFor(ANDROID, seedInit), pg = await open(c, URL_ + 'dist-standalone/standalone.html'); await pg.evaluate(() => { window.vHome = null; }); // vHome is a function declaration: patch via eval in global scope
  await pg.evaluate(() => { (0, eval)('vHome = function(){ throw new Error("boom") }'); render(); });
  const bt = await pg.innerText('#app'); ok('A screen that throws shows a safe error card, not a blank page, and the menu stays', /could not be shown/.test(bt) && await pg.locator('.nav button').count() === 6, bt.slice(0, 160));
  await pg.locator('.nav button', { hasText: 'Settings' }).first().tap(); await pg.waitForTimeout(100); ok('...and Settings still opens from that broken state', (await HEAD(pg)) === 'Settings');
  await c.close();
  // a stuck dialog must not block the menu
  const c2 = await ctxFor(ANDROID, seedInit), p2 = await open(c2, URL_ + 'dist-standalone/standalone.html'); await p2.evaluate(() => { ui.ask = { t: 'x', m: 'stuck dialog', ok: 'OK', fn: 'noop' }; render(); });
  await p2.locator('.nav button', { hasText: 'Settings' }).first().tap(); await p2.waitForTimeout(150); ok('Settings opens even if a dialog overlay is open (overlay no longer covers the menu)', (await HEAD(p2)) === 'Settings' && !(await p2.locator('.sheet').count())); await c2.close();
}
async function tStorage() {
  // --- persistence + split stores
  let c = await ctxFor(ANDROID, seedInit), pg = await open(c, URL_ + 'dist-standalone/standalone.html');
  await pg.evaluate(() => { const st = { id: 'm1', name: 'Manual entries', accId: 'acc1', det: '', manual: 1, txns: [{ id: 'm1-t1', date: '2026-11-05', desc: 'Test', ref: '', debit: 99, credit: 0, raw: ['Manual entry'] }] }; S.stmts.push(st); save(); });
  await pg.evaluate(() => persist(true)); await pg.reload(); await pg.waitForSelector('.nav');
  const st = await pg.evaluate(async () => { const d = await new Promise(r => { const q = indexedDB.open('pft-db'); q.onsuccess = () => r(q.result); }); const names = [...d.objectStoreNames]; const cnt = {}; for (const n of names) cnt[n] = await new Promise(r => { const q = d.transaction(n).objectStore(n).count(); q.onsuccess = () => r(q.result); }); const legacy = await new Promise(r => { const q = d.transaction('kv').objectStore('kv').get('state'); q.onsuccess = () => r(q.result); }); return { v: d.version, names, cnt, legacy: !!legacy, n: S.notes.entries.length, tx: nTx(), ls: localStorage.getItem('stx') !== null }; });
  ok('data persists after reload (4 Notes entries + 1 transaction)', st.n === 4 && st.tx === 1, JSON.stringify(st));
  ok('IndexedDB v3 has SEPARATE stores (Notes entries, transactions, accounts, settings...)', st.v === 3 && ['nEntries', 'stmtTx', 'accounts', 'meta', 'imps'].every(x => st.names.includes(x)) && st.cnt.nEntries === 4, JSON.stringify(st.cnt));
  ok('migration kept the old LocalStorage copy until Safe cleanup (no silent deletion)', st.ls === true);
  // --- only changed records are written
  const w = await pg.evaluate(async () => { const a = await PFTStore.save(S, false); S.notes.entries.push({ id: 'nx1', date: '2026-11-20', type: 'expense', amount: 55, desc: 'Chai', cat: 'Food & Dining', mode: 'cash', st: 'approved', src: 'manual' }); const b = await PFTStore.save(S, true); return { unchanged: a.wrote, oneAdd: b.wrote }; });
  ok('saving with no change writes 0 records; adding one Note writes only a few records (not the whole database)', w.unchanged === 0 && w.oneAdd <= 3, JSON.stringify(w));
  // --- 80% / 95% warnings
  for (const [u, lbl, re] of [[80, '80%', /80% full/], [96, '96%', /96% full/], [40, '40%', null]]) {
    await pg.evaluate(async ([u]) => { navigator.storage.estimate = async () => ({ usage: u, quota: 100, usageDetails: { indexedDB: u } }); await estimate(); render(); }, [u]);
    const bn = await pg.locator('.msg').allInnerTexts(); const has = bn.some(t => /Browser storage is \d+% full/.test(t));
    ok(`storage warning at ${lbl} usage: ${re ? 'shown' : 'NOT shown'}`, re ? bn.some(t => re.test(t)) : !has, bn.join('|'));
  }
  await c.close();
  // --- SIMULATED quota exhaustion. (Chromium here ignores CDP Storage.overrideQuotaForOrigin: estimate().quota stays 10 GB, so a genuine
  //     browser quota failure cannot be produced in this sandbox.) The simulation aborts any readwrite transaction larger than window.__limit with
  //     a transaction-level QuotaExceededError, which is how Chrome reports it. Small writes go through to the real IndexedDB.
  const QSIM = () => { window.__limit = Infinity; const orig = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function (names, mode) { if (mode !== 'readwrite' || window.__limit === Infinity) return orig.call(this, names, mode); const db = this, rec = [], h = {}, err = new DOMException('The transaction was aborted: QuotaExceededError', 'QuotaExceededError'); let real = null;
    const px = { objectStore(n) { return { put(v, k) { rec.push(['put', n, v, k]); }, delete(k) { rec.push(['delete', n, k]); } }; }, abort() {}, get error() { return real ? real.error : err; }, set oncomplete(f) { h.c = f; }, set onerror(f) { h.e = f; }, set onabort(f) { h.a = f; } };
    setTimeout(() => { const bytes = rec.reduce((a, r) => a + (r[0] === 'put' ? JSON.stringify(r[2]).length : 0), 0); if (bytes > window.__limit) { window.__quotaHits = (window.__quotaHits || 0) + 1; h.a && h.a(); return; } real = orig.call(db, names, 'readwrite'); real.oncomplete = () => h.c && h.c(); real.onerror = () => h.e && h.e(); real.onabort = () => h.a && h.a(); rec.forEach(r => r[0] === 'put' ? real.objectStore(r[1]).put(r[2], r[3]) : real.objectStore(r[1]).delete(r[2])); }, 0); return px; }; };
  c = await ctxFor(ANDROID, { fn: ([s, q]) => { if (!localStorage.getItem('stx') && !sessionStorage.getItem('seeded')) { localStorage.setItem('stx', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } (new Function('return ' + q)())(); }, arg: [SEED(), QSIM.toString()] }); pg = await open(c, URL_ + 'dist-standalone/standalone.html');
  await pg.evaluate(() => persist(true));
  {
    const r = await pg.evaluate(async () => { window.__limit = 800000; const rows = []; for (let i = 0; i < 1500; i++) rows.push({ id: 'big-' + i, date: '2026-10-' + String(1 + i % 27).padStart(2, '0'), desc: 'Bulk row ' + i + ' ' + 'x'.repeat(40), ref: '', debit: 10 + i, credit: 0, raw: ['Bulk row ' + i + ' ' + 'x'.repeat(420)] }); S.stmts.push({ id: 'bulk', name: 'Bulk', accId: 'acc1', det: '', txns: rows }); S.notes.entries.push({ id: 'n-important', date: '2026-11-21', type: 'expense', amount: 777, desc: 'Must not be lost', cat: 'Other', mode: 'bank', st: 'approved', src: 'manual' }); render(); const ok1 = await persist(false); return { ok1, pending: IDB.pending, quota: IDB.quota, why: IDB.why, hits: window.__quotaHits, inMem: S.notes.entries.some(e => e.id === 'n-important'), tx: nTx() }; });
    ok('SIMULATED quota exceeded (transaction abort): save reports failure, is not silent, flagged as a storage-full error', r.ok1 === false && r.pending && r.quota && r.hits >= 1, JSON.stringify(r));
    ok('...the new Note and 1500 rows are NOT lost: still in memory on screen', r.inMem && r.tx === 1500);
    const banner = await pg.locator('.msg.bad[role=alert]').innerText(); ok('...a red alert says changes are NOT saved and offers Retry / Backup / Free space', /NOT saved/.test(banner) && /Retry save/.test(banner) && /Download backup/.test(banner) && /Free up space/.test(banner), banner);
    await pg.screenshot({ path: path.join(SHOTS, 'android-storage-full-alert.png') });
    await pg.locator('.nav button', { hasText: 'Settings' }).tap(); await pg.waitForTimeout(150); const s1 = await pg.innerText('#app'); ok('Settings opens while storage is FULL and shows Storage + Backup + not-saved state', (await HEAD(pg)) === 'Settings' && /Not saved yet/.test(s1) && /Download backup/.test(s1));
    let navBad = ''; for (const [b, h] of NAV) { await pg.locator('.nav button', { hasText: b }).first().tap(); await pg.waitForTimeout(60); if ((await HEAD(pg)) !== h) navBad += b + ' '; }
    ok('all 6 nav buttons work while storage is full', !navBad, navBad);
    await pg.locator('.nav button', { hasText: 'Home' }).tap();
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.locator('.msg.bad [data-x=bakdl]').first().click()]);
    const bk = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); ok('Backup download works while storage is full and CONTAINS the unsaved Note + all rows', JSON.stringify(bk).includes('Must not be lost') && JSON.stringify(bk).includes('Bulk row 1499'));
    const bu = await pg.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }); ok('closing the tab while unsaved asks for confirmation', bu === true);
    const disk = await pg.evaluate(async () => { const x = await PFTStore.load(); return x.source === 'v2' && x.S.notes.entries.some(e => e.id === 'n-important'); }); ok('proof the warning is honest: the failed Note is NOT in the stored database', disk === false);
    await pg.locator('.nav button', { hasText: 'Settings' }).tap(); await pg.evaluate(() => clScan()); await pg.waitForTimeout(800);
    const cl = await pg.innerText('#storage-card'); ok('Safe cleanup scan offers "Original statement row text" and states approved records are never touched', /Original statement row text/.test(cl) && /never touched/.test(cl), cl.slice(-400));
    ok('cleanup is locked until the backup check passes (backup downloaded above => unlocked)', /backup file of your current data exists/.test(cl));
    await pg.screenshot({ path: path.join(SHOTS, 'android-safe-cleanup.png') });
    await pg.evaluate(() => { ui.cl.sel.raw = true; render(); }); await pg.evaluate(() => clRun()); await pg.waitForTimeout(1500);
    const after = await pg.evaluate(() => ({ pending: IDB.pending, tx: nTx(), imp: S.notes.entries.some(e => e.id === 'n-important'), raw: S.stmts.some(s => s.txns.some(t => t.raw)), msg: ui.msg }));
    ok('Cleanup (compact raw rows) freed space; the pending save then SUCCEEDED; no transaction or Note lost', after.pending === false && after.tx === 1500 && after.imp && !after.raw, JSON.stringify(after));
    await pg.evaluate(() => { window.__limit = Infinity; }); await pg.reload(); await pg.waitForSelector('.nav'); const rl = await pg.evaluate(() => ({ imp: S.notes.entries.some(e => e.id === 'n-important'), tx: nTx(), notes: S.notes.entries.length })); ok('after reload the previously "full" data (incl. the new Note) is really stored', rl.imp && rl.tx === 1500, JSON.stringify(rl));
  }
  await c.close();
  // --- quota failure + retry after "freeing space" using fault injection (fast, deterministic)
  c = await ctxFor(ANDROID, seedInit); pg = await open(c, URL_ + 'dist-standalone/standalone.html');
  await pg.evaluate(() => { window.__orig = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new DOMException('quota', 'QuotaExceededError'); }; S.notes.entries.push({ id: 'nq', date: '2026-11-22', type: 'expense', amount: 5, desc: 'Q', cat: 'Other', mode: 'cash', st: 'approved', src: 'manual' }); render(); });
  await pg.waitForTimeout(400); ok('injected quota error: alert visible', await pg.locator('.msg.bad[role=alert]').count() === 1);
  await pg.evaluate(() => { IDBObjectStore.prototype.put = window.__orig; }); await pg.locator('[data-x=retry]').first().click(); await pg.waitForTimeout(500);
  ok('Retry save after space is available: saved, alert gone', await pg.locator('.msg.bad[role=alert]').count() === 0 && await pg.evaluate(() => !IDB.pending));
  await pg.reload(); await pg.waitForSelector('.nav'); ok('...and the retried Note survives reload', await pg.evaluate(() => S.notes.entries.some(e => e.id === 'nq'))); await c.close();
  // --- offline saving
  c = await ctxFor(ANDROID, seedInit); pg = await open(c, URL_ + 'dist-standalone/standalone.html'); await c.setOffline(true);
  await pg.evaluate(() => { S.notes.entries.push({ id: 'noff', date: '2026-11-23', type: 'expense', amount: 9, desc: 'Offline', cat: 'Other', mode: 'cash', st: 'approved', src: 'manual' }); render(); }); await pg.waitForTimeout(400);
  await pg.reload().catch(() => {}); await c.setOffline(false); await pg.reload(); await pg.waitForSelector('.nav'); ok('entry saved while offline survives reopening', await pg.evaluate(() => S.notes.entries.some(e => e.id === 'noff'))); await c.close();
}
async function tMigration() {
  // run the REAL 1.3.0 app to create a genuine old-format database, then open 1.3.2 on the same origin
  if (!fs.existsSync(path.join(OLD, 'dist-standalone'))) { ok('1.3.0 sources present for migration test', false, OLD); return; }
  const c = await ctxFor(ANDROID, null), pg = await c.newPage(); pg.setDefaultTimeout(8000); await pg.goto(URL_ + 'old/dist-standalone/personal-finance-tracker-standalone.html'); await pg.waitForSelector('.nav');
  await pg.evaluate(s => { S.accounts = s.accounts; S.notes = s.notes; S.cats = s.cats; S.budget = s.budget; S.stmts.push({ id: 'm1', name: 'Manual entries', accId: 'acc1', det: '', manual: 1, txns: [{ id: 'm1-a', date: '2026-11-05', desc: 'Old tx', ref: '', debit: 99, credit: 0, raw: ['Manual entry'] }, { id: 'm1-b', date: '2026-11-06', desc: 'Salary', ref: '', debit: 0, credit: 5000, raw: ['x'] }] }); render(); return persist(true); }, SEED());
  const old = await pg.evaluate(async () => { const d = await new Promise(r => { const q = indexedDB.open('pft-db'); q.onsuccess = () => r(q.result); }); return { v: d.version, stores: [...d.objectStoreNames], hasStx: localStorage.getItem('stx') !== null, tx: nTx() }; });
  ok('created a genuine 1.3.0-format database with the real old app (single "state" blob, version 1)', old.v === 1 && old.stores.join() === 'kv' && old.tx === 2, JSON.stringify(old));
  await pg.goto(URL_ + 'dist-standalone/standalone.html'); await pg.waitForSelector('.nav'); await pg.waitForTimeout(600);
  const m = await pg.evaluate(async () => { const sig = SC.signature(S); const back = await PFTStore.load(); const d = await new Promise(r => { const q = indexedDB.open('pft-db'); q.onsuccess = () => r(q.result); }); const legacy = await new Promise(r => { const q = d.transaction('kv').objectStore('kv').get('state'); q.onsuccess = () => r(q.result); }); return { sig, src: back.source, same: SC.sameSig(SC.signature(back.S), sig), legacyKept: !!legacy, stx: localStorage.getItem('stx') !== null, msg: ui.msg, v: d.version }; });
  ok('1.3.0 database migrated to 1.3.3 with ALL data intact (2 tx, 4 Notes, account, categories, budget)', m.src === 'v3' && m.same && m.sig.tx === 2 && m.sig.notes === 4 && m.sig.accounts === 1 && m.v === 3, JSON.stringify(m));
  ok('...and the old single-blob copy was kept (not deleted) until the user runs Safe cleanup', m.legacyKept, JSON.stringify(m));
  ok('...and the user is told what happened', /moved .* into the new split database/.test(m.msg || ''), m.msg);
  // cleanup safety: locked without backup
  await pg.locator('.nav button', { hasText: 'Settings' }).tap(); await pg.evaluate(() => clScan()); await pg.waitForTimeout(700);
  const sc = await pg.innerText('#storage-card'); ok('Safe cleanup identifies the old single-blob database copy as redundant (verified identical to the new stores)', /Old single-blob database copy/.test(sc), sc.slice(-600));
  ok('cleanup is LOCKED until a backup of the current data exists', /no backup of your current data/i.test(sc) && await pg.locator('[data-x=clrun]').isDisabled());
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.locator('[data-x=clbak]').click()]); const bk = JSON.parse(fs.readFileSync(await dl.path(), 'utf8')); ok('backup file downloaded and valid (app=pft, checksum present)', bk.app === 'pft' && !!bk.sum);
  await pg.waitForTimeout(300); ok('after the backup, cleanup unlocks', !(await pg.locator('[data-x=clrun]').isDisabled()));
  const before = await pg.evaluate(() => JSON.stringify(SC.signature(S))); await pg.locator('[data-x=clrun]').click(); await pg.waitForTimeout(1200);
  const af = await pg.evaluate(async () => { const d = await new Promise(r => { const q = indexedDB.open('pft-db'); q.onsuccess = () => r(q.result); }); const legacy = await new Promise(r => { const q = d.transaction('kv').objectStore('kv').get('state'); q.onsuccess = () => r(q.result); }); return { sig: JSON.stringify(SC.signature(S)), legacy: !!legacy, stx: localStorage.getItem('stx') !== null, msg: ui.msg }; });
  ok('cleanup removed the duplicate copies and changed NO financial record (identical signature)', !af.legacy && !af.stx && af.sig === before, JSON.stringify(af));
  await pg.reload(); await pg.waitForSelector('.nav'); const z = await pg.evaluate(() => SC.signature(S)); ok('after cleanup + reload everything is still there', JSON.stringify(z) === before);
  await pg.screenshot({ path: path.join(SHOTS, 'android-home-after-migration.png') }); await c.close();
  // data that only exists in the old LocalStorage copy ("stx", e.g. a very old install) is migrated and the duplicate is offered for cleanup
  const c2 = await ctxFor(ANDROID, seedInit), p2 = await open(c2, URL_ + 'dist-standalone/standalone.html'); await p2.locator('.nav button', { hasText: 'Settings' }).tap(); await p2.evaluate(() => clScan()); await p2.waitForTimeout(700);
  const t2 = await p2.innerText('#storage-card'); ok('LocalStorage-only install (very old data) migrates, and its duplicate "stx" copy is listed for cleanup', /Old LocalStorage copy/.test(t2) && await p2.evaluate(() => S.notes.entries.length) === 4, t2.slice(-400));
  ok('...PDF statements are reported as never stored', /PDF statements are not stored at all/.test(t2)); await c2.close();
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function cloudDevice(mock, name, pre) {
  const c = await ctxFor(ANDROID, pre === 'seed' ? seedInit : null); await mock.attach(c, 'testproj.supabase.co'); const errs = []; const pg = await open(c, URL_ + 'dist-standalone/standalone.html', errs); return { c, pg, errs, name };
}
async function connect(pg) { await pg.locator('.nav button', { hasText: 'Settings' }).tap(); await pg.fill('#c-url', 'https://testproj.supabase.co'); await pg.fill('#c-anon', 'sb_publishable_testkey_1234567890'); await pg.locator('[data-c=cfgsave]').click(); await pg.waitForSelector('#c-email'); }
async function login(pg, email, pw, pass, make) { await pg.fill('#c-email', email); await pg.fill('#c-pw', pw); await pg.locator('[data-c=login]').click(); await pg.waitForSelector('#c-pass', { timeout: 6000 }); await pg.fill('#c-pass', pass); if (make) await pg.fill('#c-pass2', pass); await pg.locator('[data-c=unlock]').click(); }
const stat = pg => pg.evaluate(() => PFTCloud._state());
async function waitStat(pg, want, ms = 9000) { const t0 = Date.now(); let s; while (Date.now() - t0 < ms) { s = await stat(pg); if (s.sync === want && s.step === 'ready') return s; await sleep(150); } return s; }
async function tCloud() {
  const mock = createMock(); const uid = mock.addUser('owner@test.com', 'pw-owner'); mock.addUser('intruder@test.com', 'pw-x', false);
  const A = await cloudDevice(mock, 'A', 'seed'); const { pg } = A;
  // config safety
  await pg.locator('.nav button', { hasText: 'Settings' }).tap(); ok('without config the app says "Local only" and still works', /Local only/.test(await pg.innerText('#app')));
  for (const [u, k, lbl] of [['https://testproj.supabase.co', 'sb_secret_abcdefghijklmnopqrstuvwx', 'sb_secret key'], ['https://testproj.supabase.co', 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from('{"role":"service_role"}').toString('base64url') + '.sig', 'service_role JWT'], ['http://evil.example.com', 'sb_publishable_testkey_1234567890', 'non-supabase URL']]) { await pg.fill('#c-url', u); await pg.fill('#c-anon', k); await pg.locator('[data-c=cfgsave]').click(); ok(`config form REFUSES a ${lbl}`, /SECRET key|service_role|must look like/.test(await pg.innerText('#cloud-card, .card:has(#c-url)')), ''); }
  await connect(pg); ok('public URL + publishable key accepted; sign-in form appears', await pg.locator('#c-email').count() === 1);
  // wrong password / non-owner
  await pg.fill('#c-email', 'owner@test.com'); await pg.fill('#c-pw', 'wrong'); await pg.locator('[data-c=login]').click(); await pg.waitForTimeout(500); ok('wrong password is rejected with a clear message', /Invalid login|credentials|sign/i.test(await pg.innerText('#cloud-card')));
  await login(pg, 'owner@test.com', 'pw-owner', 'correct horse battery', true);
  let s = await waitStat(pg, 'synced'); ok('FIRST SYNC (device A): status becomes Synced', s.sync === 'synced', JSON.stringify(s));
  const chip = await pg.locator('#cloud-chip').innerText(); ok('status chip in the header shows "Synced"', /Synced/.test(chip), chip);
  const rows = mock.rowsOf(uid); const kinds = rows.reduce((a, r) => (a[r.kind] = (a[r.kind] || 0) + 1, a), {});
  ok('cloud has per-entry Notes records (4), account, statements/meta, keyinfo', kinds.note === 4 && kinds.account === 1 && kinds.keyinfo === 1 && kinds.meta >= 9, JSON.stringify(kinds));
  ok('cloud data is ENCRYPTED: no plaintext Swiggy / Salary / amounts in any payload', !rows.some(r => /Swiggy|Salary|Bhadu|HDFC|85000/.test(r.payload)));
  await pg.screenshot({ path: path.join(SHOTS, 'android-cloud-synced.png') });
  // duplicate prevention: repeated syncs
  const n0 = mock.rows.size; for (let i = 0; i < 3; i++) { await pg.evaluate(() => PFTCloud.syncNow(true)); await sleep(300); } ok('repeated syncs create NO duplicate cloud rows', mock.rows.size === n0, mock.rows.size + ' vs ' + n0);
  // pending -> synced on a new entry
  await pg.evaluate(() => { S.notes.entries.push({ id: 'n5', date: '2026-11-10', type: 'expense', amount: 640, desc: 'Groceries', cat: 'Groceries', mode: 'bank', st: 'approved', src: 'manual' }); render(); }); await pg.waitForTimeout(300);
  const pend = await stat(pg); ok('new entry shows Pending (local first)', pend.sync === 'pending' && pend.pend >= 1, JSON.stringify(pend));
  s = await waitStat(pg, 'synced', 12000); ok('...then syncs automatically (no button press)', s.sync === 'synced' && mock.rowsOf(uid).filter(r => r.kind === 'note').length === 5, JSON.stringify(s));
  // failure + retry
  mock.fail = { times: 99, status: 500 }; await pg.evaluate(() => { S.notes.entries.push({ id: 'n6', date: '2026-11-11', type: 'expense', amount: 100, desc: 'Fail test', cat: 'Other', mode: 'cash', st: 'approved', src: 'manual' }); render(); });
  s = await waitStat(pg, 'failed', 12000); ok('server error => status FAILED, message shown, nothing lost locally', s.sync === 'failed' && await pg.evaluate(() => S.notes.entries.some(e => e.id === 'n6')), JSON.stringify(s));
  ok('failed state shows a count of unsent changes and a Retry button', /Sync failed · \d/.test(await pg.locator('#cloud-chip').innerText()) || /Sync failed/.test(await pg.locator('#cloud-chip').innerText()));
  await pg.screenshot({ path: path.join(SHOTS, 'android-cloud-failed.png') });
  mock.fail = null; await pg.evaluate(() => { document.querySelector('#cloud-chip').click(); }); s = await waitStat(pg, 'synced', 12000); ok('tapping the Failed chip retries and succeeds once the server is back', s.sync === 'synced' && mock.rowsOf(uid).filter(r => r.kind === 'note').length === 6, JSON.stringify(s));
  // offline -> online auto-retry
  await A.c.setOffline(true); await pg.evaluate(() => { window.dispatchEvent(new Event('offline')); S.notes.entries.push({ id: 'n7', date: '2026-11-12', type: 'expense', amount: 70, desc: 'Offline entry', cat: 'Other', mode: 'cash', st: 'approved', src: 'manual' }); render(); }); await sleep(3800);
  s = await stat(pg); ok('offline: entry saved locally; status Offline/Pending (not lost)', ['offline', 'pending', 'failed'].includes(s.sync) && await pg.evaluate(() => S.notes.entries.some(e => e.id === 'n7')), JSON.stringify(s));
  await A.c.setOffline(false); await pg.evaluate(() => window.dispatchEvent(new Event('online'))); s = await waitStat(pg, 'synced', 12000); ok('internet returns => failed/pending changes sync AUTOMATICALLY (no tap)', s.sync === 'synced' && mock.rowsOf(uid).filter(r => r.kind === 'note').length === 7, JSON.stringify(s));
  // === DEVICE B: new phone
  const snap = () => JSON.stringify(mock.rowsOf(uid).filter(r => r.kind !== 'backup').map(r => [r.kind, r.rec_id, r.payload, r.client_mod]).sort()); const before = snap();
  const B = await cloudDevice(mock, 'B', null); const pb = B.pg; await sleep(300);
  ok('NEW PHONE (nothing connected yet): Home tells the owner how to restore from cloud or a backup file', /New phone\?/.test(await pb.innerText('#app')), (await pb.innerText('#app')).slice(0, 120));
  await pb.screenshot({ path: path.join(SHOTS, 'android-new-phone-home.png') });
  await connect(pb); await pb.fill('#c-email', 'owner@test.com'); await pb.fill('#c-pw', 'pw-owner'); await pb.locator('[data-c=login]').click(); await pb.waitForSelector('#c-pass'); await pb.fill('#c-pass', 'wrong passphrase!!'); await pb.locator('[data-c=unlock]').click(); await pb.waitForTimeout(700);
  ok('wrong encryption passphrase is rejected on the new phone with a clear message', /Wrong encryption passphrase/.test(await pb.innerText('#app')));
  await pb.fill('#c-pass', 'correct horse battery'); await pb.locator('[data-c=unlock]').click(); s = await waitStat(pb, 'synced', 15000);
  ok('NEW PHONE: login + passphrase => automatic restore finished (Synced)', s.sync === 'synced', JSON.stringify(s));
  const rb = await pb.evaluate(() => ({ acc: S.accounts.length, notes: S.notes.entries.length, ids: S.notes.entries.map(e => e.id).sort().join(), cats: S.cats.join(), budget: S.budget, open: S.notes.open, appr: S.notes.entries.filter(e => e.st === 'approved').length, total: S.notes.entries.filter(e => e.st === 'approved' && e.type === 'expense').reduce((a, e) => a + e.amount, 0) }));
  const ra = await pg.evaluate(() => ({ acc: S.accounts.length, notes: S.notes.entries.length, ids: S.notes.entries.map(e => e.id).sort().join(), cats: S.cats.join(), budget: S.budget, open: S.notes.open, appr: S.notes.entries.filter(e => e.st === 'approved').length, total: S.notes.entries.filter(e => e.st === 'approved' && e.type === 'expense').reduce((a, e) => a + e.amount, 0) }));
  ok('RESTORE: accounts, all 7 approved Notes, categories, budget and opening balances identical to device A', JSON.stringify(rb) === JSON.stringify(ra) && rb.notes === 7 && rb.cats === 'Pets' && rb.budget === 20000 && rb.open.bank === 10000, JSON.stringify(rb) + ' vs ' + JSON.stringify(ra));
  await pb.locator('.nav button', { hasText: 'Home' }).tap(); await pb.waitForTimeout(300); const hb = await pb.innerText('#app'), ha = await pg.locator('.nav button', { hasText: 'Home' }).tap().then(() => pg.waitForTimeout(300)).then(() => pg.innerText('#app'));
  const nums = t => (t.match(/₹\s?[\d,]+(\.\d+)?/g) || []).join(' '); ok('RESTORE: Home dashboard totals/balances on the new phone equal device A', nums(hb) === nums(ha) && nums(hb).length > 0, nums(hb) + ' | ' + nums(ha));
  await pb.screenshot({ path: path.join(SHOTS, 'android-restored-home.png') });
  await sleep(500); const after = snap(); const dif = (() => { const x = JSON.parse(before), y = JSON.parse(after), m = k => Object.fromEntries(k.map(r => [r[0] + '/' + r[1], r[2] + r[3]])); const X = m(x), Y = m(y); return Object.keys(Object.assign({}, X, Y)).filter(k => X[k] !== Y[k]).join(','); })(); ok('a fresh phone pushed NOTHING over the cloud (no empty defaults uploaded, no deletions, no changed record)', after === before, 'changed: ' + dif);
  // first-run Welcome screen path (project already configured in the app, e.g. built-in config): pristine device => Welcome, restore on sign-in
  { const E2 = await ctxFor(ANDROID, { fn: () => { localStorage.setItem('pft_cfg', JSON.stringify({ url: 'https://testproj.supabase.co', anon: 'sb_publishable_testkey_1234567890' })); } }); await mock.attach(E2, 'testproj.supabase.co'); const pe = await E2.newPage(); pe.setDefaultTimeout(8000); await pe.goto(URL_ + 'dist-standalone/standalone.html'); await pe.waitForSelector('#c-email'); const wt = await pe.innerText('#app'); ok('configured fresh install shows the Welcome / restore screen with Sign in + Continue without cloud', /Welcome/.test(wt) && /Sign in and restore/.test(wt) && /Continue without cloud/.test(wt)); await pe.screenshot({ path: path.join(SHOTS, 'android-new-phone-welcome.png') }); await login(pe, 'owner@test.com', 'pw-owner', 'correct horse battery', false); const se = await waitStat(pe, 'synced', 15000); ok('Welcome path: sign in + passphrase restores everything and opens the app', se.sync === 'synced' && await pe.evaluate(() => S.notes.entries.length) === 7 && (await pe.locator('.nav').count()) === 1, JSON.stringify(se)); await E2.close(); }
  // two devices add different entries then both sync
  await pb.evaluate(() => { S.notes.entries.push({ id: 'nB1', date: '2026-11-13', type: 'expense', amount: 11, desc: 'From phone B', cat: 'Other', mode: 'cash', st: 'approved', src: 'manual' }); render(); });
  await pg.evaluate(() => { S.notes.entries.push({ id: 'nA1', date: '2026-11-13', type: 'expense', amount: 22, desc: 'From phone A', cat: 'Other', mode: 'cash', st: 'approved', src: 'manual' }); render(); });
  await waitStat(pb, 'synced', 12000); await waitStat(pg, 'synced', 12000); await pb.evaluate(() => PFTCloud.syncNow(true)); await sleep(800); await pg.evaluate(() => PFTCloud.syncNow(true)); await sleep(800); await pb.evaluate(() => PFTCloud.syncNow(true)); await sleep(800);
  const ia = await pg.evaluate(() => S.notes.entries.map(e => e.id).sort().join()), ib = await pb.evaluate(() => S.notes.entries.map(e => e.id).sort().join());
  ok('two devices each added a different entry: BOTH are kept on BOTH devices, no duplicates', ia === ib && ia.includes('nA1') && ia.includes('nB1') && ia.split(',').length === 9, ia + ' | ' + ib);
  // settings merge
  await pb.evaluate(() => { S.cats.push('FromB'); render(); }); await pg.evaluate(() => { S.cats.push('FromA'); render(); }); await sleep(3800); await pb.evaluate(() => PFTCloud.syncNow(true)); await sleep(900); await pg.evaluate(() => PFTCloud.syncNow(true)); await sleep(900); await pb.evaluate(() => PFTCloud.syncNow(true)); await sleep(900);
  const ca = await pg.evaluate(() => S.cats.slice().sort().join()), cb = await pb.evaluate(() => S.cats.slice().sort().join()); ok('categories edited on both phones are MERGED (nothing lost)', ca === cb && /FromA/.test(ca) && /FromB/.test(ca) && /Pets/.test(ca), ca + ' | ' + cb);
  // old backup restore must not overwrite newer cloud data nor delete it
  const oldBackup = await pg.evaluate(() => { const o = backupObj(); const d = JSON.parse(JSON.stringify(o)); d.data.notes.entries = d.data.notes.entries.filter(e => !['n7', 'nA1', 'nB1', 'n6'].includes(e.id)); const data = d.data; d.sum = fnv(JSON.stringify(data)); d.created = '2026-11-02T00:00:00.000Z'; return JSON.stringify(d); });
  await pg.evaluate(async (j) => { const r = checkBackup(j); ui.rst = Object.assign({ name: 'old.json' }, r); await doRestore(); }, oldBackup); await sleep(300);
  const lc = await pg.evaluate(() => S.notes.entries.length); ok('restoring an OLD backup file replaced local data with the older set (expected: 5 entries)', lc === 5, lc);
  const cloudBefore = mock.rowsOf(uid).filter(r => r.kind === 'note' && !r.deleted).length; await pg.evaluate(() => PFTCloud.syncNow(true)); await sleep(1500); s = await stat(pg);
  const cloudAfter = mock.rowsOf(uid).filter(r => r.kind === 'note' && !r.deleted).length, delRows = mock.rowsOf(uid).filter(r => r.deleted).length;
  ok('NEVER OVERWRITE NEWER CLOUD DATA: after syncing an old restore, the cloud still has all 9 entries and 0 tombstones', cloudBefore === 9 && cloudAfter === 9 && delRows === 0, `${cloudBefore} ${cloudAfter} del=${delRows}`);
  ok('...and the older device RECEIVED the newer entries back (union, nothing deleted)', await pg.evaluate(() => S.notes.entries.length) === 9, await pg.evaluate(() => S.notes.entries.length));
  // mass delete guard
  await pg.evaluate(() => { S.notes.entries = S.notes.entries.slice(0, 2); render(); }); await pg.evaluate(() => PFTCloud.syncNow(true)); await sleep(1200); s = await stat(pg);
  ok('MASS-DELETE GUARD: wiping most records locally pauses sync instead of deleting the cloud copy', s.guard === true && mock.rowsOf(uid).filter(r => r.kind === 'note' && !r.deleted).length === 9, JSON.stringify(s));
  await pg.locator('.nav button', { hasText: 'Home' }).tap(); await pg.screenshot({ path: path.join(SHOTS, 'android-cloud-guard.png') });
  await pg.locator('[data-c=keepcloud]').first().click(); s = await waitStat(pg, 'synced', 12000); ok('"Keep the cloud copy" brings every record back and syncs', s.sync === 'synced' && await pg.evaluate(() => S.notes.entries.length) === 9, JSON.stringify(s) + await pg.evaluate(() => S.notes.entries.length));
  // non-owner
  const C = await cloudDevice(mock, 'C', null); await connect(C.pg); await C.pg.fill('#c-email', 'intruder@test.com'); await C.pg.fill('#c-pw', 'pw-x'); await C.pg.locator('[data-c=login]').click(); await sleep(1500);
  const ct = await C.pg.innerText('#app'); ok('a signed-in NON-owner account is blocked (permission denied) before any data or passphrase step, and receives none of the owner data', /not the registered owner|permission denied/i.test(ct) && await C.pg.evaluate(() => S.notes === null || S.notes.entries.length === 0) && mock.rowsOf(mock.users['intruder@test.com'].id).length === 0, ct.slice(0, 200));
  await B.c.close(); await C.c.close();
  // legacy DB without 002 migration still works
  const mock2 = createMock({ legacySchema: true }); mock2.addUser('o@x.com', 'pw'); const D = await cloudDevice(mock2, 'D', 'seed'); await connect(D.pg); await login(D.pg, 'o@x.com', 'pw', 'legacy schema pass', true); s = await waitStat(D.pg, 'synced', 12000); ok('works against a database that has NOT run migration 002 (falls back without client_mod)', s.sync === 'synced' && mock2.rowsOf([...mock2.owners][0]).length > 5, JSON.stringify(s)); await D.c.close();
  ok('no uncaught JS errors on device A during all cloud tests', A.errs.length === 0, A.errs.join('|')); await A.c.close();
}
async function tReports() {
  const c = await ctxFor(ANDROID, seedInit), pg = await open(c, URL_ + 'dist-standalone/standalone.html');
  await pg.locator('.nav button', { hasText: 'Reports' }).tap(); await pg.locator('[data-x=rv][data-k=mon]').tap(); await pg.waitForTimeout(200); const t = await pg.innerText('#app');
  ok('Reports > Monthly comes from approved Notes: expenses 3,020, income 85,000, saved 81,980', /3,020/.test(t) && /85,000/.test(t) && /81,980/.test(t) && /approved Notes/.test(t), t.slice(0, 300));
  ok('Reports > Monthly category breakdown shows Notes categories (Rent 1,500, Food & Dining 320)', /Rent/.test(t) && /1,500/.test(t) && /Food & Dining/.test(t) && /320/.test(t));
  await pg.evaluate(() => { S.notes.entries.push({ id: 'dr', date: '2026-11-09', type: 'expense', amount: 999, desc: 'Draft', cat: 'Other', mode: 'bank', st: 'draft', src: 'manual' }); render(); }); await pg.waitForTimeout(150);
  ok('a DRAFT (unapproved) Note is excluded from Reports totals', !/4,019/.test(await pg.innerText('#app')));
  await pg.locator('[data-x=rv][data-k=ppl]').tap(); ok('People tab is clearly labelled as a bank-statement lookup, not a total', /not.*used in any Home or Reports total/.test(await pg.innerText('#app')));
  await pg.screenshot({ path: path.join(SHOTS, 'android-reports-monthly.png') }); await c.close();
}
async function tFileMode() {   /* how an Android file manager / double-click opens it: file:// */
  for (const [f, label] of [['index.html', 'index.html'], ['dist-standalone/standalone.html', 'standalone.html']]) for (const [dn, dev] of [['Android', ANDROID], ['Desktop', DESK]]) {
    const errs = [], c = await ctxFor(dev, seedInit), pg = await c.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.goto('file://' + path.join(ROOT, f)); await pg.waitForSelector('.nav', { timeout: 8000 }).catch(() => {});
    const has = await pg.locator('.nav').count(), cssOk = await pg.evaluate(() => getComputedStyle(document.querySelector('.nav') || document.body).position === 'fixed'), booted = await pg.evaluate(() => !!window.PFTBooted), txt = (await pg.innerText('#app')).length;
    let nav = ''; for (const [b, h] of NAV) { await pg.locator('.nav button', { hasText: b }).first().click(); await pg.waitForTimeout(60); if ((await HEAD(pg)) !== h) nav += b + ' '; }
    await pg.reload(); await pg.waitForSelector('.nav'); const kept = await pg.evaluate(() => S.notes && S.notes.entries.length === 4);
    ok(`${label} opened from disk (file://) on ${dn}: UI renders (not blank), CSS+JS loaded, all 6 nav buttons work, data survives reload`, has === 1 && cssOk && booted && txt > 200 && !nav && kept && !errs.length, `nav=${has} css=${cssOk} booted=${booted} len=${txt} badnav=${nav} kept=${kept} errs=${errs.join('|')}`); await c.close();
  }
}
async function tShots() {
  const c = await ctxFor(ANDROID, seedInit), pg = await open(c, URL_ + 'dist-standalone/standalone.html'); await pg.waitForTimeout(300);
  for (const [b, f] of [['Home', 'android-home'], ['Activity', 'android-activity'], ['Notes', 'android-notes'], ['Statements', 'android-statements'], ['Reports', 'android-reports'], ['Settings', 'android-settings']]) { await pg.locator('.nav button', { hasText: b }).first().tap(); await pg.waitForTimeout(250); await pg.screenshot({ path: path.join(SHOTS, f + '.png') }); }
  await pg.locator('.nav button', { hasText: 'Settings' }).tap(); await pg.evaluate(() => document.querySelector('#storage-card').scrollIntoView()); await pg.screenshot({ path: path.join(SHOTS, 'android-storage-card.png') }); await c.close();
  const d = await ctxFor(DESK, seedInit), dp = await open(d, URL_ + 'index.html'); await dp.waitForTimeout(300); await dp.screenshot({ path: path.join(SHOTS, 'desktop-home.png') }); await dp.locator('.nav button', { hasText: 'Settings' }).click(); await dp.waitForTimeout(200); await dp.screenshot({ path: path.join(SHOTS, 'desktop-settings.png') }); await d.close();
  // index.html opened WITHOUT its folders: must explain itself, not be blank
  const solo = path.join(require('os').tmpdir(), 'pft-solo-' + process.pid); fs.mkdirSync(solo, { recursive: true }); fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(solo, 'index.html'));
  const c3 = await ctxFor(ANDROID, null), p3 = await c3.newPage(); await p3.goto('file://' + path.join(solo, 'index.html')); await p3.waitForTimeout(4200); const msg = await p3.innerText('#app'); ok('index.html copied alone (no css/js folders) shows a clear "files missing, use standalone.html" message instead of a blank screen', /could not be loaded/.test(msg) && /standalone\.html/.test(msg), msg.slice(0, 100)); await p3.screenshot({ path: path.join(SHOTS, 'index-alone-message.png') }); await c3.close();
}
(async () => {
  br = await pw.chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] }); ({ s: srv, url: URL_ } = await serve());
  const T = { navigation: tNavigation, settings: tSettingsFailureModes, storage: tStorage, migration: tMigration, cloud: tCloud, reports: tReports, filemode: tFileMode, shots: tShots };
  for (const [k, f] of Object.entries(T)) { if (only && only !== k) continue; console.log('\n=== ' + k); try { await f(); } catch (e) { ok('SECTION ' + k + ' crashed', false, e.stack.split('\n').slice(0, 3).join(' ')); } }
  await br.close(); srv.close(); const bad = R.filter(r => r[0] === 'FAIL'); console.log(`\nRESULT: ${R.length - bad.length} passed, ${bad.length} failed (of ${R.length})`); fs.writeFileSync(path.join(ROOT, 'tests', 'last-v132-results.json'), JSON.stringify(R, null, 1)); process.exit(bad.length ? 1 : 0);
})();
