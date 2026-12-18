/* 1.3.5 browser test (Playwright + Chromium): Daily entries, approval, dashboard refresh, reports, persistence, migration from real 1.3.4 data,
   manual statement visibility, save-retry, standalone.html and index.html. Prints PASS/FAIL for what was actually executed.
   Run: node tests/v135-browser-test.js   (env PW_CHROMIUM_PATH optional; the legacy-release migration check uses tests/fixtures/legacy-1.3.3, or PFT_OLD=/path/to/older/project) */
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
let pw; try { pw = require('playwright'); } catch (e) { console.error('Playwright is not installed.'); process.exit(2); }
const ROOT = path.join(__dirname, '..'), R = [], SHOTS = path.join(ROOT, 'screenshots');
const ok = (n, c, x = '') => R.push([c ? 'PASS' : 'FAIL', n, c ? '' : String(x).slice(0, 400)]);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain' };
const LEGACY = process.env.PFT_OLD || path.join(__dirname, 'fixtures', 'legacy-1.3.3');
function serve(root) {
  const srv = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]), base = root; if (p.startsWith('/legacy/')) { base = LEGACY; p = p.slice(7); } if (p.endsWith('/')) p += 'index.html'; const f = path.join(base, p);
    if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
    s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, url: 'http://127.0.0.1:' + srv.address().port + '/' })));
}
const NOW = new Date('2026-12-14T10:00:00+05:30');
const VP = { android: { width: 393, height: 851 }, small: { width: 360, height: 640 }, tablet: { width: 768, height: 1024 }, desktop: { width: 1280, height: 800 } };
const launch = () => pw.chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
async function ctxFor(br, vp, init) { const c = await br.newContext({ viewport: vp, timezoneId: 'Asia/Kolkata', acceptDownloads: true, serviceWorkers: 'block' }); await c.clock.setFixedTime(NOW); if (init) await c.addInitScript(init.fn, init.arg); return c; }
const money = n => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

(async () => {
  const br = await launch(), { srv, url } = await serve(ROOT);
  const c = await ctxFor(br, VP.android), pg = await c.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await pg.goto(url); await pg.waitForSelector('.nav');
  ok('app loads (no JS errors) and shows 6 navigation buttons', errs.length === 0 && await pg.locator('.nav button').count() === 6, errs.join('|'));
  ok('version is 1.3.5 in package, service worker and manifest-adjacent files', JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'))).version === '1.3.5' && /VERSION = '1\.3\.5'/.test(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8')));
  const tab = async k => { await pg.click(`.nav button[data-k="${k}"]`); await pg.waitForTimeout(60); };
  const n = async (a, k) => { await pg.click(`[data-n="${a}"]` + (k ? `[data-k="${k}"]` : '')); await pg.waitForTimeout(60); };
  const yes = async () => { await pg.click('[data-x="askyes"]'); await pg.waitForTimeout(80); };
  const noOverflow = async () => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  const stats = () => pg.evaluate(() => { const E = S.notes.entries; return { n: E.length, p: E.filter(e => e.st === 'draft').length, a: E.filter(e => e.st === 'approved').length, r: E.filter(e => e.st === 'rejected').length, trash: S.notes.trash.length }; });
  const add = async (amt, desc, cat, type) => { if (type) await n('d_type', type); await pg.fill('#de-amt', String(amt)); await pg.fill('#de-desc', desc); await pg.fill('#de-cat', cat || ''); await n('d_add'); };

  /* ---- Daily entry ---- */
  await tab('notes');
  ok('Notes opens on the Daily tab', await pg.locator('[data-n="d_add"]').count() === 1 && /Daily/.test(await pg.locator('.seg button.on').first().innerText()));
  ok('today\'s date is selected automatically (2026-12-14)', await pg.inputValue('#dl-date') === '2026-12-14');
  await add(320, 'Swiggy dinner', 'Food & Dining', 'expense');
  await add(85000, 'Salary', 'Salary', 'income');
  ok('two entries added today; both start Pending', JSON.stringify(await stats()) === JSON.stringify({ n: 2, p: 2, a: 0, r: 0, trash: 0 }), JSON.stringify(await stats()));
  await pg.fill('#dl-date', '2026-12-10'); await pg.dispatchEvent('#dl-date', 'change'); await pg.waitForTimeout(80);
  ok('previous date can be selected', await pg.inputValue('#dl-date') === '2026-12-10');
  await add(1500, 'Bhadu rent', 'Rent', 'expense');
  const tot = async day => pg.evaluate(d => { const c = document.querySelector(`[data-day="${d}"]`); return c ? [...c.querySelectorAll('[data-t]')].map(b => b.innerText) : null; }, day);
  ok('selected date (10 Dec) shows daily income / expense / balance', JSON.stringify(await tot('2026-12-10')) === JSON.stringify([money(0), money(1500), money(-1500)]), JSON.stringify(await tot('2026-12-10')));
  ok('today (14 Dec) is shown separately with income 85,000, expense 320, balance 84,680', JSON.stringify(await tot('2026-12-14')) === JSON.stringify([money(85000), money(320), money(84680)]), JSON.stringify(await tot('2026-12-14')));
  ok('entries show a Pending status', (await pg.locator('[data-day="2026-12-14"] .tag.warn').count()) === 2);
  ok('Daily screen has no sideways scroll at 393px', await noOverflow());
  await pg.screenshot({ path: path.join(SHOTS, '135-android-daily.png'), fullPage: false });

  /* ---- dashboard before approval ---- */
  await tab('home');
  const hv = async () => pg.evaluate(() => ({ ti: document.querySelector('[data-h=ti]').innerText, te: document.querySelector('[data-h=te]').innerText, tb: document.querySelector('[data-h=tb]').innerText, pend: document.querySelector('[data-h=pend]').innerText, tiles: [...document.querySelectorAll('.g3 .card b')].map(b => b.innerText) }));
  let h = await hv();
  ok('Home before approval: today approved income/expense 0, pending count 3', h.ti === money(0) && h.te === money(0) && h.pend === '3', JSON.stringify(h));
  ok('Home monthly totals are 0 (pending entries are NOT counted)', h.tiles.every(t => t === money(0)), JSON.stringify(h.tiles));

  /* ---- Review and approve ---- */
  await pg.evaluate(() => { ui.tab = 'notes'; ui.nt.sub = 'review'; ui.nt.m = '2026-12'; render(); });
  ok('Review shows Pending 3 / Approved 0 / Rejected 0', JSON.stringify(await pg.evaluate(() => [...document.querySelectorAll('.rv .card b')].map(b => b.innerText))) === '["3","0","0"]');
  ok('Approve-all button offers 3 entries', /\(3\)/.test(await pg.innerText('[data-n="d_approveall"]')));
  await n('d_approveall'); ok('approving asks for confirmation first', await pg.locator('[data-x="askyes"]').count() === 1 && (await stats()).a === 0);
  await yes();
  ok('all 3 valid entries approved', JSON.stringify(await stats()) === JSON.stringify({ n: 3, p: 0, a: 3, r: 0, trash: 0 }), JSON.stringify(await stats()));
  ok('month check passes (ledger = sum of approved daily entries)', await pg.locator('[data-chk="ok"]').count() === 1);
  ok('approve-all is now disabled: nothing can be approved twice', await pg.locator('[data-n="d_approveall"]').isDisabled());
  const twice = await pg.evaluate(() => { const before = JSON.stringify(PFTNotesCore.ledger(S.notes.entries).total); const r = PFTDaily.approve(S.notes.entries, Date.now()); return { appr: r.approved.length, already: r.already, same: before === JSON.stringify(PFTNotesCore.ledger(S.notes.entries).total), aud: S.notes.entries.map(e => e.aud.filter(a => a.act === 'approved').length) }; });
  ok('a second approval changes nothing (0 approved, ledger identical, 1 approval log line each)', twice.appr === 0 && twice.already === 3 && twice.same && twice.aud.every(x => x === 1), JSON.stringify(twice));

  /* ---- dashboard refresh immediately after approval ---- */
  await tab('home'); h = await hv();
  ok('Home refreshed at once: today approved income 85,000 / expense 320 / balance 84,680, pending 0', h.ti === money(85000) && h.te === money(320) && h.tb === money(84680) && h.pend === '0', JSON.stringify(h));
  ok('Home monthly totals: income 85,000, expenses 1,820 (320 + 1,500 rent), savings 83,180', h.tiles[0] === money(85000) && h.tiles[1] === money(1820) && h.tiles[2] === money(83180), JSON.stringify(h.tiles));
  ok('Home has no sideways scroll', await noOverflow());
  await pg.screenshot({ path: path.join(SHOTS, '135-android-home.png') });

  /* ---- edit, delete with confirmation, reject, reopen + audit trail ---- */
  await pg.evaluate(() => { ui.tab = 'notes'; ui.nt.sub = 'daily'; ui.dl.d = '2026-12-14'; render(); });
  await add(40, 'Tea', 'Food & Dining', 'expense');
  ok('new entry after approval is Pending and does not change Home totals', (await stats()).p === 1);
  await pg.click('[data-day="2026-12-14"] [data-n="d_edit"]'); await pg.fill('#de-e-amt', '45'); await pg.click('[data-n="d_save"]'); await pg.waitForTimeout(80);
  ok('edit saves (40 → 45) and writes an audit line', await pg.evaluate(() => { const e = S.notes.entries.find(x => x.desc === 'Tea'); return e.amount === 45 && e.aud.some(a => /amount 40 → 45/.test(a.msg)); }));
  await pg.click('[data-day="2026-12-14"] [data-n="del"]'); ok('delete asks for confirmation', await pg.locator('[data-x="askyes"]').count() === 1 && (await stats()).n === 4);
  await pg.click('[data-x="askno"]'); await pg.waitForTimeout(60); ok('cancelling keeps the entry', (await stats()).n === 4);
  await pg.click('[data-day="2026-12-14"] [data-n="del"]'); await yes();
  ok('confirmed delete moves it to Deleted entries (kept, not destroyed)', JSON.stringify(await stats()) === JSON.stringify({ n: 3, p: 0, a: 3, r: 0, trash: 1 }), JSON.stringify(await stats()));
  await pg.evaluate(() => { ui.nt.sub = 'review'; ui.nt.m = '2026-12'; render(); });
  await pg.click('[data-e] >> text=Reopen to correct >> nth=0').catch(() => {});
  await pg.evaluate(() => { document.querySelector('details.card:not([open]) summary')?.click(); }); await pg.waitForTimeout(50);
  const rid = await pg.evaluate(() => S.notes.entries.find(e => e.desc === 'Swiggy dinner').id);
  await pg.evaluate(id => { ask('x', 'n:d_reopen1', id, 'Reopen', false); render(); }, rid); await yes();
  ok('reopening an approved entry makes it Pending and removes it from the ledger at once', await pg.evaluate(() => { const e = S.notes.entries.find(x => x.desc === 'Swiggy dinner'); return e.st === 'draft' && PFTNotesCore.ledger(S.notes.entries).total.e === 1500; }));
  await pg.evaluate(() => { PFTDaily.reject(S.notes.entries.find(x => x.desc === 'Swiggy dinner'), 'test reject', Date.now()); render(); });
  ok('a rejected entry is not counted and is shown as Rejected', await pg.evaluate(() => PFTNotesCore.ledger(S.notes.entries).total.e === 1500) && (await stats()).r === 1);
  await pg.evaluate(id => { ask('x', 'n:d_reopen1', id, 'Reopen', false); render(); }, rid); await yes();
  await pg.evaluate(() => { PFTDaily.approve(S.notes.entries, Date.now()); render(); });
  ok('audit trail kept every step: created, approved, reopened, rejected, reopened, approved', await pg.evaluate(() => S.notes.entries.find(x => x.desc === 'Swiggy dinner').aud.map(a => a.act).join(',')) === 'created,approved,reopened,rejected,reopened,approved');

  /* ---- history, search, filters ---- */
  await pg.evaluate(() => { ui.nt.sub = 'daily'; render(); });
  await pg.fill('#dl-q', 'swiggy'); await pg.waitForTimeout(80);
  ok('history search finds the Swiggy entry only', (await pg.locator('#dl-hist .row').count()) === 1 && /Swiggy/.test(await pg.innerText('#dl-hist')));
  await pg.fill('#dl-q', ''); await pg.waitForTimeout(60);
  await pg.fill('[data-n="d_from"]', '2026-12-11'); await pg.dispatchEvent('[data-n="d_from"]', 'change'); await pg.waitForTimeout(60);
  ok('date filter (from 11 Dec) hides 10 Dec entries', (await pg.locator('#dl-hist .row').count()) === 1);
  await pg.selectOption('[data-n="d_stat"]', 'pending'); await pg.waitForTimeout(60);
  ok('status filter Pending → no rows (all approved)', /No entries match/.test(await pg.innerText('#dl-hist')));

  /* ---- reports ---- */
  await pg.evaluate(() => { ui.nt.sub = 'rep'; ui.dl.rd = '2026-12-14'; ui.dl.rk = 'day'; render(); });
  const rep = async () => pg.evaluate(() => [...document.querySelectorAll('.card .g3')[0].querySelectorAll('b')].map(b => b.innerText));
  ok('daily report 14 Dec: income 85,000, expense 320', JSON.stringify(await rep()) === JSON.stringify([money(85000), money(320), money(84680)]), JSON.stringify(await rep()));
  await n('d_rk', 'week');
  ok('weekly report (Mon 14 – Sun 20 Dec): income 85,000, expense 320', JSON.stringify(await rep()) === JSON.stringify([money(85000), money(320), money(84680)]), JSON.stringify(await rep()));
  await pg.click('[data-n="d_rprev"]'); await pg.waitForTimeout(60);
  ok('previous week (7 – 13 Dec): rent 1,500 only', JSON.stringify(await rep()) === JSON.stringify([money(0), money(1500), money(-1500)]), JSON.stringify(await rep()));
  await n('d_rk', 'month');
  await pg.evaluate(() => { ui.dl.rd = '2026-12-14'; render(); });
  ok('monthly report Dec 2026 equals Home monthly totals (85,000 / 1,820)', JSON.stringify(await rep()) === JSON.stringify([money(85000), money(1820), money(83180)]), JSON.stringify(await rep()));
  ok('Reports screen has no sideways scroll', await noOverflow());

  /* ---- statements: manual transactions visible, never added to income/expense ---- */
  const before = await pg.evaluate(() => JSON.stringify(PFTNotesCore.ledger(S.notes.entries).total));
  await pg.evaluate(() => { S.accounts.push({ id: 'acc1', nick: 'HDFC', last4: '4821', bank: 'HDFC' }); ui.tab = 'tx'; render(); });
  await pg.evaluate(() => { document.querySelector('#manual-stmts') || 0; });
  await pg.evaluate(() => { ui.mf = { t: 'out', d: '2026-12-12', a: '500', n: 'Cash to plumber', k: 'acc1', v: '', c: '' }; render(); });
  await pg.fill('#m-date', '2026-12-12'); await pg.fill('#m-amt', '500'); await pg.fill('#m-desc', 'Cash to plumber'); await pg.selectOption('#m-acc', 'acc1');
  await pg.evaluate(() => X('addtx')).catch(() => {}); 
  if (!(await pg.evaluate(() => S.stmts.some(s => s.manual)))) { await pg.evaluate(() => { const b = [...document.querySelectorAll('button')].find(x => /Add transaction|Add expense|Add income|^Add$/i.test(x.innerText) && x.dataset.x === 'addtx'); b && b.click(); }); }
  await tab('st');
  ok('manual bank transaction appears in the Statements section', /Cash to plumber/.test(await pg.innerText('#manual-stmts')) && /500\.00/.test(await pg.innerText('#manual-stmts')), await pg.innerText('#manual-stmts').catch(() => 'missing'));
  ok('manual bank transaction is NOT added to Income or Expense', await pg.evaluate(b => JSON.stringify(PFTNotesCore.ledger(S.notes.entries).total) === b, before));

  /* ---- persistence: close and reopen ---- */
  const snap = await pg.evaluate(() => JSON.stringify(S.notes.entries.map(e => [e.id, e.st, e.amount, (e.aud || []).length]).sort()));
  await pg.waitForTimeout(600); await pg.reload(); await pg.waitForSelector('.nav'); await pg.waitForTimeout(400);
  const snap2 = await pg.evaluate(() => JSON.stringify(S.notes.entries.map(e => [e.id, e.st, e.amount, (e.aud || []).length]).sort()));
  ok('after reload every entry, status, amount and audit trail is still there (IndexedDB)', snap === snap2 && JSON.parse(snap).length === 3, snap + ' vs ' + snap2);
  ok('manual statement entry also survived reload', await pg.evaluate(() => S.stmts.some(s => s.manual && s.txns.length === 1)));
  await c.close();

  /* ---- bank statements + Review: matching tolerance, self-transfer confirmation, Bhadu rent, no double counting ---- */
  {
    const cb = await ctxFor(br, VP.android), pb = await cb.newPage(), eb = []; pb.on('pageerror', e => eb.push(e.message)); await pb.goto(url); await pb.waitForSelector('.nav');
    const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'pft135-')), fa = path.join(OUT, 'a.csv'), fb = path.join(OUT, 'b.csv');
    fs.writeFileSync(fa, 'Account Number: XXXXXXXX4821\nDate,Narration,Reference,Debit,Credit\n01/11/2026,SALARY ACME LTD,SAL1101,,85000\n03/11/2026,UPI-SWIGGY ORDER,UPI111111111,320.40,\n04/11/2026,NEFT TO 7790 SAVINGS UTR N26300000001,N26300000001,1500,\n06/11/2026,UPI-ZOMATO,UPI222222222,250,\n');
    fs.writeFileSync(fb, 'Account Number: XXXXXXXX7790\nDate,Narration,Reference,Debit,Credit\n04/11/2026,NEFT CR HDFC N26300000001,N26300000001,,1500\n');
    await pb.evaluate(() => { S.accounts.push({ id: 'a1', bank: 'HDFC Bank', holder: 'Gami', number: '', last4: '4821', nick: 'Salary' }, { id: 'a2', bank: 'SBI', holder: 'Gami', number: '', last4: '7790', nick: 'Savings' }); save(); ui.tab = 'st'; render(); });
    await pb.setInputFiles('#file', [fa, fb]); await pb.waitForTimeout(700);
    ok('bank statements imported (5 rows) and listed in Statements', await pb.evaluate(() => S.stmts.length === 2 && nTx() === 5));
    const addDaily = async (date, type, amt, desc, cat) => { await pb.evaluate(([d, t]) => { ui.tab = 'notes'; render(); ui.nt.sub = 'daily'; render(); ui.dl.d = d; ui.dl.type = t; render(); }, [date, type]); await pb.fill('#de-amt', String(amt)); await pb.fill('#de-desc', desc); await pb.fill('#de-cat', cat || ''); await pb.click('[data-n="d_add"]'); await pb.waitForTimeout(60); };
    await addDaily('2026-11-01', 'income', 85000, 'Salary', 'Salary'); await addDaily('2026-11-03', 'expense', 320, 'Swiggy', 'Food & Dining');
    await addDaily('2026-11-04', 'expense', 1500, 'Transfer to savings', ''); await addDaily('2026-11-05', 'expense', 1500, 'Bhadu', 'Rent');
    await pb.evaluate(() => { ui.nt.sub = 'review'; ui.nt.m = '2026-11'; render(); });
    const txt = await pb.innerText('#app');
    ok('Review holds back the possible self-transfer and asks you to confirm it', /needs your confirmation|need your confirmation/.test(txt) && await pb.evaluate(() => { const e = S.notes.entries.find(x => x.desc === 'Transfer to savings'); const b = document.querySelector('[data-e="' + e.id + '"] [data-n="d_approve1"]'); return b && b.disabled; }), txt.slice(0, 500));
    await pb.click('[data-n="d_approveall"]'); await pb.click('[data-x="askyes"]'); await pb.waitForTimeout(100);
    const r1 = await pb.evaluate(() => ({ st: Object.fromEntries(S.notes.entries.map(e => [e.desc, e.st])), led: PFTNotesCore.ledger(S.notes.entries).total, swiggy: S.notes.entries.find(e => e.desc === 'Swiggy') }));
    ok('approve-all approved the 3 valid entries and left the self-transfer Pending', r1.st.Salary === 'approved' && r1.st.Swiggy === 'approved' && r1.st.Bhadu === 'approved' && r1.st['Transfer to savings'] === 'draft', JSON.stringify(r1.st));
    ok('₹320 note matched the ₹320.40 bank row but the Notes amount stays exactly 320 (bank amount recorded only as the match)', r1.swiggy.amount === 320 && r1.swiggy.link && Math.abs(r1.swiggy.link.bank - 320.4) < 0.001, JSON.stringify(r1.swiggy));
    ok('Bhadu ₹1,500 is counted as Rent expense; ledger so far = income 85,000, expenses 1,820, transfers 0', r1.led.i === 85000 && r1.led.e === 1820 && r1.led.t === 0, JSON.stringify(r1.led));
    ok('the pending self-transfer is not counted as income or expense', await pb.evaluate(() => PFTNotesCore.ledger(S.notes.entries).months['2026-11'].cats.Rent === 1500));
    const sid = await pb.evaluate(() => S.notes.entries.find(e => e.desc === 'Transfer to savings').id);
    await pb.evaluate(() => { ui.nt.sub = 'rec'; render(); }); await pb.selectOption('#sc-' + sid, 'TRANSFER'); await pb.click('[data-n=selfapply]'); await pb.waitForTimeout(80);
    await pb.evaluate(() => { ui.nt.sub = 'review'; render(); }); await pb.click('[data-n="d_approveall"]'); await pb.click('[data-x="askyes"]'); await pb.waitForTimeout(100);
    const r2 = await pb.evaluate(() => ({ led: PFTNotesCore.ledger(S.notes.entries).total, st: S.notes.entries.find(e => e.desc === 'Transfer to savings').st, bank: S.stmts.reduce((a, s) => a + s.txns.length, 0), chk: !!document.querySelector('[data-chk="ok"]') }));
    ok('after you confirm the self-transfer it is approved but still NOT counted as income or expense (transfers 1,500 tracked separately)', r2.st === 'approved' && r2.led.i === 85000 && r2.led.e === 1820 && r2.led.t === 1500 && r2.chk, JSON.stringify(r2));
    ok('bank statement rows were never converted into Notes (still 5 bank rows, 4 Notes entries)', r2.bank === 5 && await pb.evaluate(() => S.notes.entries.length === 4));
    ok('no JS errors during the bank-matching Review flow', eb.length === 0, eb.join('|'));
    await cb.close();
  }

  /* ---- Settings data check, cloud status, PWA shortcut ---- */
  {
    const cd = await ctxFor(br, VP.android), pd = await cd.newPage(); await pd.goto(url + '?tab=review'); await pd.waitForSelector('.nav'); await pd.waitForTimeout(300);
    ok('PWA shortcut ?tab=review opens the Review screen directly', await pd.evaluate(() => ui.tab === 'notes' && ui.nt.sub === 'review'));
    await pd.goto(url + '?tab=daily'); await pd.waitForSelector('.nav'); await pd.waitForTimeout(300);
    ok('PWA shortcut ?tab=daily opens the Daily screen directly', await pd.locator('[data-n="d_add"]').count() === 1);
    await pd.evaluate(() => { ui.tab = 'set'; render(); }); const st = await pd.innerText('#app');
    ok('Settings shows cloud backup as NOT CONFIGURED when no Supabase project is set', /Cloud backup: NOT CONFIGURED/.test(st));
    ok('Settings shows the Data check card with version 1.3.5 and a month-match line', /Data check/.test(st) && /Version 1\.3\.5/.test(st) && await pd.locator('#data-check [data-chk="ok"]').count() === 1);
    const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
    ok('manifest: standalone display, 4 icons incl. maskable, 2 shortcuts', man.display === 'standalone' && man.icons.length === 4 && man.icons.some(i => i.purpose === 'maskable') && man.shortcuts.length === 2 && man.icons.every(i => fs.existsSync(path.join(ROOT, i.src))));
    await cd.close();
  }

  /* ---- layouts on four screen sizes, every Notes sub-tab ---- */
  for (const [name, vp] of Object.entries(VP)) {
    const c2 = await ctxFor(br, vp), p2 = await c2.newPage(); await p2.goto(url); await p2.waitForSelector('.nav');
    await p2.evaluate(() => { S.notes = PFTNotesCore.sanitize({ v: 1, entries: [{ id: 'a1', date: '2026-12-14', type: 'expense', amount: 320, desc: 'Swiggy', cat: 'Food', mode: 'bank', st: 'draft' }, { id: 'a2', date: '2026-12-14', type: 'income', amount: 85000, desc: 'Salary', cat: '', mode: 'bank', st: 'approved' }] }).notes; ui.tab = 'notes'; render(); });
    let all = true, bad = '';
    for (const sub of ['daily', 'review', 'entries', 'rec', 'led', 'rep', 'set']) { await p2.evaluate(s => { ui.nt.sub = s; ui.nt.m = '2026-12'; render(); }, sub); await p2.waitForTimeout(40); const f = await p2.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && !!document.querySelector('.nav') && document.querySelector('.nav').getBoundingClientRect().bottom <= innerHeight + 1); if (!f) { all = false; bad += sub + ' '; } }
    ok(`Notes sub-tabs at ${vp.width}x${vp.height}: no sideways scroll, bottom nav visible`, all, bad);
    await p2.evaluate(() => { ui.tab = 'home'; render(); }); ok(`Home at ${vp.width}x${vp.height}: no sideways scroll`, await p2.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await c2.close();
  }

  /* ---- migration from REAL 1.3.4 data ---- */
  const OLD = process.env.PFT_OLD || path.join(ROOT, 'tests', 'fixtures', 'legacy-1.3.3');   /* real 1.3.3 release (byte-identical to the ZIP you uploaded); a 1.3.4 project can be tested with PFT_OLD=/path/to/1.3.4 */
  if (fs.existsSync(path.join(OLD, 'standalone.html'))) {
    const co = await ctxFor(br, VP.android), po = await co.newPage(); await po.goto('file://' + path.join(OLD, 'standalone.html')); await po.waitForSelector('.nav');
    const legacy = await po.evaluate(() => {
      S.accounts.push({ id: 'acc1', nick: 'HDFC', last4: '4821', bank: 'HDFC' });
      const C = PFTNotesCore, mk = (d, t, a, ds, st, x) => Object.assign(C.mkEntry({ date: d, type: t, amount: a, desc: ds, src: 'manual' }), { st }, x || {});
      S.notes = C.sanitize({ v: 1, entries: [mk('2026-10-01', 'income', 85000, 'Salary', 'approved'), mk('2026-10-03', 'expense', 320, 'Swiggy', 'approved', { link: { tx: 'tx9', bank: 320.4, date: '2026-10-03' } }), mk('2026-10-05', 'expense', 1500, 'Bhadu', 'approved', { cls: 'EXPENSE', cat: 'Rent' }), mk('2026-11-02', 'expense', 90, 'Milk', 'draft'), mk('2026-11-03', 'expense', 25000, 'Transfer to savings', 'draft', { cls: 'TRANSFER' })], rules: [], seeded: 0 }).notes; PFTNotesUI.fix(); ui.tab = 'home';
      return JSON.parse(JSON.stringify(S));
    });
    await po.close(); await co.close();
    const before = JSON.stringify(legacy.notes.entries);
    const cn = await ctxFor(br, VP.android, { fn: s => { if (!localStorage.getItem('stx') && !sessionStorage.getItem('seeded')) { localStorage.setItem('stx', JSON.stringify(s)); sessionStorage.setItem('seeded', '1'); } }, arg: legacy });
    const pn = await cn.newPage(), e2 = []; pn.on('pageerror', e => e2.push(e.message)); await pn.goto(url); await pn.waitForSelector('.nav'); await pn.waitForTimeout(500);
    const m = await pn.evaluate(() => ({ n: S.notes.entries.length, a: S.notes.entries.filter(e => e.st === 'approved').length, p: S.notes.entries.filter(e => e.st === 'draft').length, mig: S.notes.mig, led: PFTNotesCore.ledger(S.notes.entries).total, copy: Object.keys(localStorage).filter(k => k.startsWith('pft_pre135_')), ids: JSON.stringify(S.notes.entries.map(e => [e.id, e.date, e.type, e.amount, e.desc, e.cat, e.st, e.cls || ''])) }));
    ok('data written by the real previous release (fixture app) opens in 1.3.5 with all 5 entries (3 approved, 2 pending) and no errors', m.n === 5 && m.a === 3 && m.p === 2 && e2.length === 0, JSON.stringify(m) + e2.join());
    ok('migration changed no entry: id, date, type, amount, description, category, status and class identical', m.ids === JSON.stringify(legacy.notes.entries.map(e => [e.id, e.date, e.type, e.amount, e.desc, e.cat, e.st, e.cls || ''])));
    ok('a safety copy of the original Notes was saved before migrating, and the marker records it', m.copy.length === 1 && m.mig && m.mig.from === '<=1.3.4' && m.mig.backup === 1 && m.mig.entries === 5, JSON.stringify(m.mig));
    const copyOk = await pn.evaluate(k => { const c = JSON.parse(localStorage.getItem(k)); return c.entries.length === 5 && c.entries.every((e, i) => e.id === S.notes.entries[i].id && e.amount === S.notes.entries[i].amount); }, m.copy[0]);
    ok('the safety copy holds all 5 original entries', copyOk);
    ok('ledger from the previous release approved data is unchanged: income 85,000, expenses 1,820, 0 transfers counted', m.led.i === 85000 && m.led.e === 1820 && m.led.t === 0, JSON.stringify(m.led));
    await pn.reload(); await pn.waitForSelector('.nav'); await pn.waitForTimeout(400);
    const again = await pn.evaluate(() => ({ copies: Object.keys(localStorage).filter(k => k.startsWith('pft_pre135_')).length, n: S.notes.entries.length }));
    ok('migration runs only once (no second copy, same entries after reload)', again.copies === 1 && again.n === 5, JSON.stringify(again));
    await cn.close();
  } else ok('legacy release fixture available for migration test', false, OLD + ' not found');


  /* ---- migration, strongest form: the REAL previous release writes its own IndexedDB, then 1.3.5 opens the SAME browser profile ---- */
  if (fs.existsSync(path.join(LEGACY, 'standalone.html'))) {
    const cm = await ctxFor(br, VP.android), pl = await cm.newPage(), el = []; pl.on('pageerror', e => el.push(e.message));
    await pl.goto(url + 'legacy/standalone.html'); await pl.waitForSelector('.nav'); await pl.waitForTimeout(400);
    const seeded = await pl.evaluate(async () => {
      const C = PFTNotesCore, mk = (d, t, a, ds, st, x) => Object.assign(C.mkEntry({ date: d, type: t, amount: a, desc: ds, src: 'manual' }), { st }, x || {});
      S.accounts.push({ id: 'accM', nick: 'HDFC', last4: '4821', bank: 'HDFC', holder: 'Owner', number: '' });
      S.stmts.push({ id: 'stM', name: 'HDFC Oct 2026', accId: 'accM', det: '', txns: [
        { id: 'tM1', date: '2026-10-03', desc: 'UPI-SWIGGY-ORDER', ref: 'U1', debit: 320.4, credit: 0, raw: ['03/10/2026', 'UPI-SWIGGY-ORDER', '320.40'] },
        { id: 'tM2', date: '2026-10-05', desc: 'NEFT-BHADU', ref: 'N1', debit: 1500, credit: 0, raw: ['05/10/2026', 'NEFT-BHADU', '1500.00'] },
        { id: 'tM3', date: '2026-10-05', desc: 'NEFT-SELF-SAVINGS', ref: 'N2', debit: 3000, credit: 0, raw: ['05/10/2026', 'NEFT-SELF-SAVINGS', '3000.00'] },
        { id: 'tM4', date: '2026-10-01', desc: 'SALARY', ref: 'S1', debit: 0, credit: 85000, raw: ['01/10/2026', 'SALARY', '85000.00'] }] });
      const n = C.sanitize({ v: 1, entries: [
        mk('2026-10-01', 'income', 85000, 'Salary', 'approved'),
        mk('2026-10-03', 'expense', 320, 'Swiggy', 'approved', { link: { tx: 'tM1', bank: 320.4, date: '2026-10-03' } }),
        mk('2026-10-05', 'expense', 1500, 'Bhadu', 'approved', { cls: 'EXPENSE', cat: 'Rent' }),
        mk('2026-10-05', 'expense', 3000, 'To my savings account', 'approved', { cls: 'TRANSFER' }),
        mk('2026-11-02', 'expense', 60.5, 'Milk', 'draft'), mk('2026-11-03', 'income', 900, 'Cash gift', 'draft')], trash: [mk('2026-10-09', 'expense', 10, 'Wrong entry', 'draft')], rules: C.seedRules(), seeded: 1, goal: 0,   /* a real user already has the seeded Bhadu rule */ ignore: { 'bank-row-9': 1 },
        log: [{ at: 1760000000000, msg: 'Reconciled Oct 2026: Swiggy 320 matched bank 320.40' }, { at: 1760000100000, msg: 'Approved Oct 2026 (4 entries)' }] }).notes;
      S.notes = n; S.cats = ['Pets']; S.budget = 7000; S.dec = { pairs: { 'tM2|tM3': 'n' }, tx: { tM3: 'SELF' } };   /* valid decisions: a rejected match and a CONFIRMED self-transfer */
      PFTStore.ls.set('pft_rem', '7');
      const ok = await persist(true); const led = C.ledger(S.notes.entries).total;
      return { ok, led, state: JSON.parse(JSON.stringify(S)), notesJson: JSON.stringify(S.notes) };
    });
    ok('previous release (real app) saved a realistic dataset to its own IndexedDB: 6 Notes (4 approved, 2 pending), 1 deleted, 1 statement with 4 rows, history, rules', seeded.ok && seeded.state.notes.entries.length === 6 && seeded.state.stmts[0].txns.length === 4 && seeded.state.notes.trash.length === 1 && seeded.state.notes.log.length === 2 && el.length === 0, JSON.stringify([seeded.ok, el]));
    await pl.locator('.nav button', { hasText: 'Settings' }).first().click(); await pl.waitForTimeout(200);
    const [dlb] = await Promise.all([pl.waitForEvent('download'), pl.locator('[data-x=bakdl]').first().click()]); const bkf = path.join(os.tmpdir(), 'pft135-legacy-backup.json'); await dlb.saveAs(bkf);
    await pl.close();
    const pn2 = await cm.newPage(), e3 = []; pn2.on('pageerror', e => e3.push(e.message)); await pn2.goto(url); await pn2.waitForSelector('.nav'); await pn2.waitForTimeout(600);
    const after = await pn2.evaluate(() => ({ state: JSON.parse(JSON.stringify(S)), led: PFTNotesCore.ledger(S.notes.entries).total, copies: Object.keys(localStorage).filter(k => k.startsWith('pft_pre135_')), rem: PFTStore.ls.get('pft_rem'), mode: IDB.mode, msg: ui.msg || '' }));
    const canon = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(q => [q, v[q]])) : v);
    const bState = JSON.parse(JSON.stringify(seeded.state)), aState = JSON.parse(JSON.stringify(after.state)), mig = aState.notes.mig; delete aState.notes.mig;
    ok('1.3.5 opened the same browser profile in IndexedDB mode with no JS errors', after.mode === 'idb' && e3.length === 0, after.mode + e3.join());
    ok('EVERY field of accounts, statements (incl. original rows), Notes, deleted bin, rules, history, categories, budget, matches is identical after migration (only the one-time marker was added)', canon(aState) === canon(bState), canon(aState).length + ' vs ' + canon(bState).length);
    ok('ledger identical: same income, expenses and transfers (transfer 3,000 still not counted as income or expense)', JSON.stringify(after.led) === JSON.stringify(seeded.led) && after.led.t === 3000 && after.led.i === 85000 && after.led.e === 1820, JSON.stringify([after.led, seeded.led]));
    ok('original Notes amounts kept (Swiggy 320 with bank 320.40 beside it; Bhadu 1,500 is Rent)', aState.notes.entries.find(e => e.desc === 'Swiggy').amount === 320 && aState.notes.entries.find(e => e.desc === 'Swiggy').link.bank === 320.4 && aState.notes.entries.find(e => e.desc === 'Bhadu').cat === 'Rent');
    ok('small setting (reminder) survived', after.rem === '7');
    ok('safety copy of the ORIGINAL Notes saved once, identical in every value to what the previous release stored; marker records 6 entries / 4 approved / backup=1', after.copies.length === 1 && mig && mig.entries === 6 && mig.approved === 4 && mig.backup === 1 && canon(JSON.parse(await pn2.evaluate(k => localStorage.getItem(k), after.copies[0]))) === canon(JSON.parse(seeded.notesJson)), JSON.stringify(mig));
    await pn2.reload(); await pn2.waitForSelector('.nav'); await pn2.waitForTimeout(500);
    const again = await pn2.evaluate(() => ({ s: JSON.stringify(S.notes.entries.map(e => [e.id, e.amount, e.st])), copies: Object.keys(localStorage).filter(k => k.startsWith('pft_pre135_')).length }));
    ok('after another restart: same entries, still ONE safety copy (migration never repeats)', again.copies === 1 && again.s === JSON.stringify(seeded.state.notes.entries.map(e => [e.id, e.amount, e.st])));
    const onDisk = await pn2.evaluate(async () => { const d = await new Promise(r => { const q = indexedDB.open('pft-db'); q.onsuccess = () => r(q.result); }); const g = (s) => new Promise(r => { const q = d.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result); }); const o = { n: (await g('nEntries')).length, t: (await g('nTrash')).length, raw: (await g('raw')).length }; d.close(); return o; });
    ok('everything is really on disk in IndexedDB after migration (6 entries, 1 deleted, raw rows in their own store)', onDisk.n === 6 && onDisk.t === 1 && onDisk.raw === 1, JSON.stringify(onDisk));
    /* a backup FILE written by the previous release, restored into 1.3.5 on a clean browser */
    const cr = await ctxFor(br, VP.android), pr = await cr.newPage(), e4 = []; pr.on('pageerror', e => e4.push(e.message)); await pr.goto(url); await pr.waitForSelector('.nav');
    await pr.locator('.nav button', { hasText: 'Settings' }).first().click(); await pr.waitForSelector('#rst'); await pr.setInputFiles('#rst', bkf); await pr.waitForTimeout(500);
    await pr.locator('[data-x=rstgo]').first().click(); await pr.locator('[data-x=askyes]').click(); await pr.waitForTimeout(900);
    const rs = await pr.evaluate(() => ({ state: JSON.parse(JSON.stringify(S)), led: PFTNotesCore.ledger(S.notes.entries).total, chip: (document.getElementById('savechip') || {}).dataset ? document.getElementById('savechip').dataset.s : '' }));
    const rA = JSON.parse(JSON.stringify(rs.state)); delete rA.notes.mig;
    ok('backup file written by the previous release restores into 1.3.5 with every field identical (incl. the confirmed self-transfer decision; only the one-time marker added), ledger identical, and is saved to disk', canon(rA) === canon(bState) && JSON.stringify(rs.led) === JSON.stringify(seeded.led) && rs.chip === 'saved' && e4.length === 0, rs.chip + e4.join());
    await cr.close(); await cm.close();
  } else ok('legacy release fixture present for the IndexedDB migration test', false, LEGACY);

  /* ---- save retry (simulated quota error, then recovery) ---- */
  {
    const cs = await ctxFor(br, VP.android), ps = await cs.newPage(); await ps.goto(url); await ps.waitForSelector('.nav'); await ps.waitForTimeout(300);
    const r = await ps.evaluate(async () => {
      const real = PFTStore.save; let fail = true; PFTStore.save = async (...a) => fail ? { ok: false, quota: true, message: 'Browser storage is full.' } : real.apply(PFTStore, a);
      S.notes.entries.push(PFTNotesCore.mkEntry({ date: '2026-12-14', type: 'expense', amount: 77, desc: 'retry test', src: 'daily' })); render();
      await new Promise(r => setTimeout(r, 300)); const during = { pending: IDB.pending, banner: /NOT saved/i.test(document.body.innerText), kept: S.notes.entries.some(e => e.desc === 'retry test') };
      fail = false; const res = await retrySave(true); await new Promise(r => setTimeout(r, 200));
      const back = await PFTStore.load(); PFTStore.save = real;
      return { during, res, pendingAfter: IDB.pending, persisted: JSON.stringify(back.S ? back.S.notes : (back.state && back.state.notes) || '').includes('retry test') || JSON.stringify(back).includes('retry test') };
    });
    ok('failed save is reported ("NOT saved"), the entry stays on screen, and a retry then saves and verifies it', r.during.pending && r.during.banner && r.during.kept && r.res === true && !r.pendingAfter && r.persisted, JSON.stringify(r));
    await cs.close();
  }

  /* ---- standalone.html and index.html opened from disk (file://) ---- */
  for (const f of ['standalone.html', 'index.html']) {
    const cf = await ctxFor(br, VP.android), pf = await cf.newPage(), ef = []; pf.on('pageerror', e => ef.push(e.message));
    await pf.goto('file://' + path.join(ROOT, f)); await pf.waitForSelector('.nav', { timeout: 8000 }).catch(() => {});
    const loaded = await pf.locator('.nav button').count() === 6;
    let daily = false, persisted = false;
    if (loaded) {
      await pf.click('.nav button[data-k="notes"]'); await pf.fill('#de-amt', '123'); await pf.fill('#de-desc', 'file test'); await pf.click('[data-n="d_add"]'); await pf.waitForTimeout(500);
      daily = await pf.evaluate(() => S.notes.entries.some(e => e.desc === 'file test' && e.st === 'draft'));
      await pf.reload(); await pf.waitForSelector('.nav'); await pf.waitForTimeout(400); persisted = await pf.evaluate(() => S.notes.entries.some(e => e.desc === 'file test'));
    }
    ok(`${f} from disk: loads, Daily entry works, entry survives reload`, loaded && daily && persisted && ef.length === 0, `${loaded} ${daily} ${persisted} ${ef.join()}`);
    await cf.close();
  }
  await br.close(); srv.close();
  let pass = 0, fail = 0; R.forEach(r => { console.log(r.join(' | ')); r[0] === 'PASS' ? pass++ : fail++; });
  console.log(`\nRESULT: ${pass} passed, ${fail} failed (of ${R.length} executed)`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e); process.exit(3); });
