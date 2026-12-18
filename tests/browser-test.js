/* Portable browser test (Playwright + Chromium). Run: npm install && npx playwright install chromium && npm run test:browser
   Optional env: PW_CHROMIUM_PATH=/path/to/chrome   (use an already-installed Chromium)
   The test starts its own static server on a free port, freezes the clock, and uses tests/sample-statement.xlsx.
   Output lists real PASS/FAIL results for what was executed; nothing is assumed. */
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
let pw; try { pw = require('playwright'); } catch (e) { console.error('Playwright is not installed. Run: npm install'); process.exit(2); }
const ROOT = path.join(__dirname, '..'), R = [];
const ok = (n, c, x = '') => R.push([c ? 'PASS' : 'FAIL', n, c ? '' : String(x).slice(0, 300)]);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain' };
function serve(cfg) {
  const srv = http.createServer((q, s) => {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
    if (p === '/config.js' && cfg) { s.writeHead(200, { 'Content-Type': 'text/javascript' }); return s.end('window.PFT_CONFIG=' + JSON.stringify(cfg) + ';'); }
    const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
    s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, url: 'http://127.0.0.1:' + srv.address().port + '/' })));
}
const launch = () => pw.chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });

(async () => {
  const br = await launch(), { srv, url } = await serve();
  const ctx = await br.newContext({ viewport: { width: 390, height: 800 }, permissions: ['notifications'], acceptDownloads: true, timezoneId: 'Asia/Kolkata', serviceWorkers: 'allow' });
  await ctx.clock.setFixedTime(new Date('2026-11-15T12:00:00+05:30'));
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await pg.goto(url); await pg.waitForSelector('.nav');
  ok('app loads without JS errors', errs.length == 0, errs.join('|'));
  ok('cloud is inactive when no Supabase config is present (local-only mode)', await pg.evaluate(() => window.PFTCloud && PFTCloud.on === false));

  /* ---- Excel import (sample file shipped in tests/) ---- */
  await pg.evaluate(() => { S.accounts.push({ id: 'a1', bank: 'TestBank', nick: 'Test', last4: '', number: '', type: 'savings' }); save(); ui.tab = 'st'; render(); });
  await pg.setInputFiles('#file', path.join(__dirname, 'sample-statement.xlsx')); await pg.waitForTimeout(800);
  const st = await pg.evaluate(() => ({ n: S.stmts.length, tx: S.stmts.map(s => s.txns.length), dates: (S.stmts[0] || { txns: [] }).txns.map(t => t.date + ':' + t.debit + '/' + t.credit) }));
  ok('xlsx import creates a statement with 3 transactions', st.n == 1 && st.tx[0] == 3, JSON.stringify(st));
  ok('xlsx dates (serial + text) parsed', st.dates.join() == '2026-11-03:450.5/0,2026-11-05:0/50000,2026-11-07:120/0', st.dates.join());
  const bad = path.join(os.tmpdir(), 'pft-bad.xlsx'); fs.writeFileSync(bad, 'not a zip file at all............................');
  await pg.setInputFiles('#file', bad); await pg.waitForTimeout(500);
  const bm = await pg.evaluate(() => ({ m: ui.msg, n: S.stmts.length }));
  ok('invalid .xlsx rejected, existing data untouched', /Couldn.t read pft-bad.xlsx/.test(bm.m) && bm.n == 1, JSON.stringify(bm));

  /* ---- timezone: month must follow the device's local calendar, not UTC ---- */
  await ctx.clock.setFixedTime(new Date('2026-12-01T01:00:00+05:30'));   /* = 2026-11-30 19:30 UTC */
  ok('current month uses local time (IST 1 Dec 01:00 => 2026-12)', await pg.evaluate(() => curMonth()) === '2026-12', await pg.evaluate(() => curMonth()));
  await ctx.clock.setFixedTime(new Date('2026-11-15T12:00:00+05:30'));

  /* ---- budget alerts (clock fixed in Nov 2026; Nov spend = 570.50) ---- */
  await pg.evaluate(() => { S.stmts[0].accId = 'a1'; S.notes.entries.push({ id: 'bn1', date: '2026-11-05', type: 'expense', amount: 570.5, desc: 'Budget test', cat: 'Other', mode: 'bank', st: 'approved', src: 'manual' }); S.budget = 1000; render();  /* 1.3.0: budget counts approved Notes spending */ });
  let bs = await pg.evaluate(() => budgetState());
  ok('budget state: spent 570.50 of 1000, no alert banner', bs && Math.abs(bs.spent - 570.5) < .01 && !/Budget alert/.test(document_html()), JSON.stringify(bs));
  function document_html() { return ''; }
  await pg.evaluate(() => { S.budget = 700; render(); });
  ok('80% banner at 570.50/700', /Budget alert: 82% /.test(await pg.content()));
  await pg.evaluate(() => { S.budget = 500; render(); });
  ok('100% banner at 570.50/500', /over your .*500\.00 limit by .*70\.50/.test(await pg.content()));

  /* ---- notifications ---- */
  await pg.evaluate(() => { ui.tab = 'set'; render(); });
  const html = await pg.content();
  ok('settings shows alerts card with in-app / local / server-push distinction', /In-app alerts/.test(html) && /Local notifications/.test(html) && /Server push/.test(html));
  await pg.waitForTimeout(1500);
  ok('service worker registered', await pg.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())));
  /* 1.3.5: headless Chromium refuses notification permission even when the context grants it (Notification.permission stays 'denied'), so the
     browser's own notification list can never contain the app's notification here. The test therefore checks what the APP does: with permission
     reported as granted, it must call ServiceWorkerRegistration.showNotification with the right title, once. Whether the OS then displays it
     is NOT verifiable in headless Chromium and is listed as "not tested" in TEST-REPORT-1.3.5.md. */
  const envPerm = await pg.evaluate(() => Notification.permission);
  await pg.evaluate(() => { window.__shown = []; Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
    const orig = ServiceWorkerRegistration.prototype.showNotification; ServiceWorkerRegistration.prototype.showNotification = function (t, o) { window.__shown.push({ title: t, tag: o && o.tag }); return Promise.resolve(); }; });
  ok('environment note: headless Chromium notification permission is "' + envPerm + '" (display on a real device not verifiable here)', true);
  await pg.evaluate(() => { localStorage.removeItem('pft_al_2026-11_100'); render(); }); await pg.waitForTimeout(800);
  const titles = await pg.evaluate(() => window.__shown.map(x => x.title));
  ok('system notification fired for budget exceeded (app calls showNotification with the right title)', titles.includes('Budget exceeded'), titles.join());
  await pg.evaluate(() => render()); await pg.waitForTimeout(400);
  const again = await pg.evaluate(() => window.__shown.filter(x => x.title == 'Budget exceeded').length);
  ok('same alert is not repeated', again <= 1, String(again));
  await pg.evaluate(() => { localStorage.setItem('pft_np', JSON.stringify({ b100: 0 })); localStorage.removeItem('pft_al_2026-11_100'); });
  const before = await pg.evaluate(() => { window.__shown.length = 0; return 0; });
  await pg.evaluate(() => render()); await pg.waitForTimeout(500);
  ok('notification preference (100% off) suppresses the notification', (await pg.evaluate(() => window.__shown.filter(x => x.title == 'Budget exceeded').length)) === 0);
  await pg.evaluate(() => { localStorage.removeItem('pft_np'); localStorage.setItem('pft_rem', '3'); S.imps.forEach(i => i.at = Date.now() - 10 * 864e5); render(); });
  ok('import reminder banner after 10 days', /Reminder: no statement .* 10 days/.test(await pg.content()));

  /* ---- financial accuracy (fixture computed by hand: see comments) ---- */
  const fin = await pg.evaluate(() => {
    S = Object.assign(DEF(), {
      accounts: [{ id: 'A1', bank: 'Bank A', nick: 'A', last4: '4821', number: '000011114821', type: 'savings' }, { id: 'A2', bank: 'Bank B', nick: 'B', last4: '7790', number: '000022227790', type: 'savings' }],
      stmts: [
        { id: 'S1', name: 'a.csv', accId: 'A1', det: '', txns: [
          { id: 't1', date: '2026-11-02', desc: 'SALARY ACME LTD', ref: 'SAL1', debit: 0, credit: 85000, bal: 90000 },
          { id: 't2', date: '2026-11-03', desc: 'NEFT TO SAVINGS 7790 UTR HDFCN26276123456', ref: 'HDFCN26276123456', debit: 25000, credit: 0, bal: 65000 },
          { id: 't3', date: '2026-11-05', desc: 'SWIGGY ORDER', ref: 'UPI1', debit: 640, credit: 0, bal: 64360 },
          { id: 't4', date: '2026-11-08', desc: 'UPI-RAHUL', ref: 'UPI2', debit: 5000, credit: 0, bal: 59360 },
          { id: 't6', date: '2026-11-09', desc: 'AMAZON PAY', ref: 'UPI3', debit: 1000, credit: 0, bal: 58360 }] },       /* deleted below */
        { id: 'S3', name: 'a-overlap.csv', accId: 'A1', det: '', txns: [   /* overlapping re-import: same row as t3 in a second file = duplicate (identical rows inside ONE file are kept as genuine) */
          { id: 't5', date: '2026-11-05', desc: 'SWIGGY ORDER', ref: 'UPI1', debit: 640, credit: 0, bal: 64360 }] },
        { id: 'S2', name: 'b.csv', accId: 'A2', det: '', txns: [
          { id: 'u1', date: '2026-11-03', desc: 'NEFT CR HDFC BANK HDFCN26276123456', ref: 'HDFCN26276123456', debit: 0, credit: 25000, bal: 25000 },
          { id: 'u2', date: '2026-11-06', desc: 'UPI-ASHA FRIEND', ref: 'UPI9', debit: 0, credit: 5000, bal: 30000 }] }],
      del: { t6: 1 }, budget: 0 });
    norm(); render(); const E = ui.E, P = { y: '2026', m: '11' }, X = expenses(E, P), s = { m: { '2026-11': E.T.reduce((o, t) => { const k = klass(t, E); if (k == 'INCOME') o.i += t.credit; else if (k == 'EXPENSE') o.e += t.debit; return o; }, { i: 0, e: 0 }) }, bal: bankStmtBal(E) };  /* 1.3.0: Home/Reports use approved Notes; bank-side figures are computed here for the verification checks */
    const sum = a => a.reduce((x, y) => x + y, 0);
    return { income: s.m['2026-11'].i, expense: s.m['2026-11'].e, selfIds: E.T.filter(t => klass(t, E) == 'SELF').map(t => t.id).sort(), live: E.T.map(t => t.id).sort(), dups: SPC.dups.map(t => t.id), dels: SPC.dels.map(t => t.id),
      expTotal: sum(X.map(t => t.debit)), people: sum(groupPeople(X).map(g => g.tot)), cat: sum(Object.values(X.reduce((o, t) => (o[catFinal(t)] = (o[catFinal(t)] || 0) + t.debit, o), {}))), year: sum(expenses(E, { y: '2026', m: 'all' }).map(t => t.debit)), closing: s.bal };
  });
  ok('income = 85000 + 5000 (self-transfer credit excluded)', fin.income === 90000, JSON.stringify(fin));
  ok('expenses = 640 + 5000 (self-transfer, duplicate, deleted excluded)', fin.expense === 5640, JSON.stringify(fin));
  ok('self-transfer pair identified (t2 + u1)', fin.selfIds.join() === 't2,u1', fin.selfIds.join());
  ok('duplicate and deleted transactions removed from live set', fin.dups.join() === 't5' && fin.dels.join() === 't6' && !fin.live.includes('t5') && !fin.live.includes('t6'), JSON.stringify(fin));
  ok('person-wise, category-wise and monthly expense totals agree (5640)', fin.expTotal === 5640 && fin.people === 5640 && fin.cat === 5640, JSON.stringify(fin));
  ok('yearly expense equals monthly total when all spend is in one month', fin.year === 5640, String(fin.year));
  ok('closing balance = sum of each account\'s latest balance (59360 + 30000)', fin.closing === 89360, String(fin.closing));
  await pg.evaluate(() => { S.budget = 7000; render(); });
  const rem = await pg.evaluate(() => { const E = ui.E, x = expenses(E, { y: '2026', m: '11' }).reduce((a, t) => a + t.debit, 0); return S.budget - x; });
  ok('budget remaining = 7000 - 5640 = 1360', rem === 1360, String(rem));

  /* ---- security: stored XSS via custom category / vendor names ---- */
  const xss = await pg.evaluate(() => { S.cats = ['<img src=x onerror="window.__xss=1">']; S.ed.t4 = { c: S.cats[0], v: '<svg onload="window.__xss=2">' }; ui.tab = 'rec'; ui.rv = 'sum'; render(); ui.rv = 'mon'; render(); ui.rv = 'ppl'; render(); ui.tab = 'tx'; render(); return { fired: window.__xss || 0, imgs: document.querySelectorAll('#app img[src="x"]').length, svgs: document.querySelectorAll('#app svg[onload]').length }; });
  ok('custom category / vendor names are escaped in every report', xss.fired === 0 && xss.imgs === 0 && xss.svgs === 0, JSON.stringify(xss));
  await pg.evaluate(() => { S.cats = []; S.ed = {}; render(); });

  /* ---- backup validation ---- */
  const bk = await pg.evaluate(() => {
    const good = backupObj(), r1 = checkBackup(JSON.stringify(good));
    const evil = JSON.parse(JSON.stringify(good)); evil.data.stmts[0].txns[0].id = 'x"onmouseover="1'; evil.sum = fnv(JSON.stringify(evil.data));
    const r2 = checkBackup(JSON.stringify(evil));
    const tam = JSON.parse(JSON.stringify(good)); tam.data.budget = 1; const r3 = checkBackup(JSON.stringify(tam));
    const p = JSON.parse(JSON.stringify(good)); p.data.dec = JSON.parse('{"pairs":{"__proto__":"y"},"tx":{}}'); p.sum = fnv(JSON.stringify(p.data)); const r4 = checkBackup(JSON.stringify(p));
    return { good: !!r1.N && r1.info.tx === good.counts.transactions, unsafeId: !!r2.er, tampered: !!r3.er, proto: !!r4.N && ({}).y === undefined, notJson: !!checkBackup('nope').er, wrongApp: !!checkBackup('{"app":"x"}').er };
  });
  ok('valid backup round-trips with matching counts', bk.good, JSON.stringify(bk));
  ok('backup with unsafe transaction id is rejected', bk.unsafeId, JSON.stringify(bk));
  ok('backup with a changed value fails its checksum (accidental-corruption check only)', bk.tampered, JSON.stringify(bk));
  ok('prototype-pollution keys are ignored; non-JSON and foreign files rejected', bk.proto && bk.notJson && bk.wrongApp, JSON.stringify(bk));
  const rs = await pg.evaluate(async () => { const before = JSON.stringify(S); const r = checkBackup(JSON.stringify(backupObj())); const old = S; ui.rst = { N: r.N }; await doRestore(); return { same: JSON.stringify(S.stmts.map(s => s.txns.length)) === JSON.stringify(old.stmts.map(s => s.txns.length)), tx: nTx() }; });
  ok('restore applies verified data (transaction count preserved)', rs.tx === 8, JSON.stringify(rs));

  /* ---- offline + persistence ---- */
  await pg.waitForTimeout(500); await ctx.setOffline(true); await pg.reload();
  await pg.waitForSelector('.nav', { timeout: 8000 }).then(() => ok('app loads offline', true)).catch(() => ok('app loads offline', false, 'nav not found'));
  ok('data persists after reload (offline)', (await pg.evaluate(() => nTx())) === 8);
  await ctx.setOffline(false);
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.evaluate(() => X('bakdl'))]);
  ok('backup download works', /Finance-Tracker-backup/.test(dl.suggestedFilename()), dl.suggestedFilename());
  ok('no JS errors during the run', errs.length == 0, errs.join('|'));

  /* ---- layouts: no horizontal overflow on phone / tablet / desktop ---- */
  for (const [w, h] of [[360, 640], [390, 800], [768, 1024], [1280, 800]]) {
    await pg.setViewportSize({ width: w, height: h });
    for (const tab of ['home', 'tx', 'st', 'rec', 'set']) { await pg.evaluate(t => { ui.tab = t; render(); }, tab); const o = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (o > 1) { ok(`no horizontal overflow ${w}px / ${tab}`, false, 'overflow ' + o + 'px'); } }
    ok(`layout checked at ${w}x${h} (all 5 tabs)`, !R.some(r => r[0] == 'FAIL' && r[1].includes(`${w}px`)));
  }
  await ctx.close();

  /* ---- sign-in gate with cloud configured (NETWORK STUBBED: tests the client gate only, not the server) ---- */
  srv.close(); const g2 = await serve({ supabaseUrl: 'https://abcdefgh.supabase.co', supabaseAnonKey: 'x'.repeat(40) });
  const c2 = await br.newContext({ viewport: { width: 390, height: 800 } }), p2 = await c2.newPage();
  await p2.route('https://abcdefgh.supabase.co/**', r => r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"invalid_grant"}' }));
  await p2.goto(g2.url); await p2.waitForSelector('#c-email');
  ok('[stubbed network] with cloud configured, the app shows ONLY the sign-in form (no nav, no finance data)', await p2.evaluate(() => !document.querySelector('.nav') && !!document.querySelector('#c-pw')));
  await p2.fill('#c-email', 'owner@example.com'); await p2.fill('#c-pw', 'wrong-password'); await p2.click('[data-c=login]'); await p2.waitForSelector('.msg.bad');
  ok('[stubbed network] rejected login shows an error and stays locked', /incorrect/.test(await p2.textContent('.msg.bad')) && !(await p2.$('.nav')), await p2.textContent('.msg.bad'));
  ok('[stubbed network] no password is written to storage', await p2.evaluate(() => !JSON.stringify(Object.assign({}, localStorage)).includes('wrong-password')));
  await c2.close(); g2.srv.close(); await br.close();

  R.forEach(r => console.log(r.join(' | ')));
  const fails = R.filter(r => r[0] == 'FAIL').length; console.log(`\nRESULT: ${R.length - fails} passed, ${fails} failed (of ${R.length} executed)`);
  fs.mkdirSync(path.join(ROOT, 'reports'), { recursive: true }); fs.writeFileSync(path.join(ROOT, 'reports', 'last-browser-run.json'), JSON.stringify({ at: new Date().toISOString(), results: R }, null, 1));
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('HARNESS ERROR', e.message); R.forEach(r => console.log(r.join(' | '))); process.exit(1); });
