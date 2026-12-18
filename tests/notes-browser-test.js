/* Browser test for the Monthly Notes feature (Playwright + Chromium). Real execution; prints PASS/FAIL for each check.
   Run: npm install && npx playwright install chromium && node tests/notes-browser-test.js   (or set PW_CHROMIUM_PATH)
   Writes downloads to a temp folder and prints it, so exported Excel/CSV/PDF files can be inspected. */
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
let pw; try { pw = require('playwright'); } catch (e) { console.error('Playwright is not installed. Run: npm install'); process.exit(2); }
const ROOT = path.join(__dirname, '..'), R = [], OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'pft-notes-'));
const ok = (n, c, x = '') => R.push([c ? 'PASS' : 'FAIL', n, c ? '' : String(x).slice(0, 400)]);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain' };
function serve() {
  const srv = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
    s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, url: 'http://127.0.0.1:' + srv.address().port + '/' })));
}
const A = `Account Number: XXXXXXXX4821
Date,Narration,Reference,Debit,Credit
01/11/2026,SALARY ACME LTD,SAL1101,,85000
03/11/2026,UPI-SWIGGY ORDER,UPI111111111,320.40,
04/11/2026,NEFT TO 7790 SAVINGS UTR N26300000001,N26300000001,1500,
06/11/2026,UPI-ZOMATO,UPI222222222,250,
08/11/2026,UPI-BESCOM ELECTRIC,UPI333333333,1200,
`;
const B = `Account Number: XXXXXXXX7790
Date,Narration,Reference,Debit,Credit
04/11/2026,NEFT CR HDFC N26300000001,N26300000001,,1500
`;
const NOTES = `Income
1 Nov Salary 85000
Expenses
3 Nov Swiggy 320
4 Nov Bhadu 1500
8 Nov Electricity bill 1200
10 Nov Chai 20
5 Nov Transfer to savings 5000
`;
(async () => {
  const br = await pw.chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] }), { srv, url } = await serve();
  const ctx = await br.newContext({ viewport: { width: 390, height: 800 }, acceptDownloads: true, timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' });
  await ctx.clock.setFixedTime(new Date('2026-11-15T12:00:00+05:30'));
  const pg = await ctx.newPage(), errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await pg.goto(url); await pg.waitForSelector('.nav');
  const ev = (f, a) => pg.evaluate(f, a), txt = () => pg.evaluate(() => document.body.innerText);
  const click = async (sel) => { await pg.click(sel); await pg.waitForTimeout(60); };
  const dlFile = async (sel, name) => { const [d] = await Promise.all([pg.waitForEvent('download'), pg.click(sel)]); const f = path.join(OUT, name || d.suggestedFilename()); await d.saveAs(f); return f; };

  ok('Notes tab exists in the navigation (6 tabs)', await ev(() => document.querySelectorAll('.nav button').length) === 6);
  /* accounts + bank statements through the real upload path */
  await ev(() => { S.accounts.push({ id: 'a1', bank: 'HDFC Bank', holder: 'Gami', number: '', last4: '4821', nick: 'Salary' }, { id: 'a2', bank: 'SBI', holder: 'Gami', number: '', last4: '7790', nick: 'Savings' }); save(); ui.tab = 'st'; render(); });
  const fa = path.join(OUT, 'a.csv'), fb = path.join(OUT, 'b.csv'); fs.writeFileSync(fa, A); fs.writeFileSync(fb, B);
  await pg.setInputFiles('#file', [fa, fb]); await pg.waitForTimeout(700);
  ok('bank statements imported (6 transactions, 2 statements)', await ev(() => S.stmts.length == 2 && nTx() == 6), await ev(() => JSON.stringify([S.stmts.length, nTx()])));

  /* ---- Notes import ---- */
  await click('[data-a=tab][data-k=notes]');
  ok('1.3.5: Notes opens on the Daily tab', /Add to /.test(await txt()) && await ev(() => ui.nt.sub === 'daily'));
  await click('[data-n=sub][data-k=entries]');
  ok('Notes tab renders Entries with month bar for the current month (Nov 2026)', /November 2026/.test(await txt()) && /Import or paste your Notes/.test(await txt()));
  await pg.fill('#nt-txt', NOTES); await click('[data-n=prev]');
  let t = await txt();
  ok('import preview lists 6 entries and groups by month', /6 new entries to add/.test(t) && /November 2026 \(6\)/.test(t), t.slice(0, 300));
  await click('[data-n=impgo]');
  const ent = await ev(() => S.notes.entries.map(e => [e.date, e.type, e.amount, e.desc, e.st]));
  ok('6 entries saved as drafts with the exact Notes amounts', ent.length == 6 && ent.every(e => e[4] == 'draft') && ent.some(e => e[3] == 'Swiggy' && e[2] == 320), JSON.stringify(ent));
  await pg.fill('#nt-txt', NOTES); await click('[data-n=prev]'); t = await txt();
  ok('pasting the same Notes again adds nothing (exact duplicates skipped)', /0 new entries/.test(t) && /6 skipped as exact duplicates/.test(t), t.slice(0, 400));
  await click('[data-n=impno]');

  /* ---- manual add / edit / delete / restore / search ---- */
  await pg.fill('#ne-amt', '75'); await pg.fill('#ne-desc', 'Auto fare'); await pg.fill('#ne-date', '2026-11-09'); await click('[data-n=adde]');
  ok('manual add works', await ev(() => S.notes.entries.length == 7 && S.notes.entries.some(e => e.desc == 'Auto fare' && e.amount == 75)));
  await pg.fill('#ne-amt', '0'); await pg.fill('#ne-desc', 'bad'); await click('[data-n=adde]');
  ok('zero amount rejected, nothing added', /greater than zero/.test(await txt()) && await ev(() => S.notes.entries.length == 7));
  await pg.fill('#nt-q', 'auto'); await pg.waitForTimeout(80);
  ok('search filters the list without losing focus', await ev(() => document.activeElement.id == 'nt-q' && document.querySelectorAll('#ntres .tc').length == 1));
  await click('#ntres [data-n=edit]'); await pg.fill('#ne-amt', '80'); await click('[data-n=savee]');
  ok('edit saves new amount', await ev(() => S.notes.entries.some(e => e.desc == 'Auto fare' && e.amount == 80)));
  await pg.fill('#nt-q', 'auto'); await pg.waitForTimeout(80); await click('#ntres [data-n=del]'); await click('[data-x=askyes]');
  ok('delete moves to Deleted entries (not lost)', await ev(() => S.notes.entries.length == 6 && S.notes.trash.length == 1));
  await click('[data-n=trtoggle]'); await click('[data-n=restore]');
  ok('restore brings it back as a draft', await ev(() => S.notes.entries.length == 7 && S.notes.trash.length == 0));
  await click('#ntres [data-n=del]'); await click('[data-x=askyes]'); // delete again to keep fixture at 6 (search still "auto")
  await pg.fill('#nt-q', ''); await pg.waitForTimeout(60);

  /* ---- reconcile ---- */
  await click('[data-n=sub][data-k=rec]'); t = await txt();
  const sum = await ev(() => { const R = ui.R; return { s: R.sum, rows: R.rows.map(r => [r.e.desc, r.st, r.bankAmount, r.diff, r.cls, r.cat, r.needSelf]), bo: R.bankOnly.map(b => b.desc), lk: R.linked.length }; });
  const by = d => sum.rows.find(r => r[0] == d);
  ok('Salary and Electricity match the bank', by('Salary')[1] == 'matched' && by('Electricity bill')[1] == 'matched', JSON.stringify(sum.rows));
  ok('Swiggy 320 matches bank 320.40; Notes amount kept, bank amount and difference reported', by('Swiggy')[1] == 'matched' && by('Swiggy')[2] == 320.4 && by('Swiggy')[3] == 0.4 && ent.find(e => e[3] == 'Swiggy')[2] == 320);
  ok('Rule 3: Bhadu 1500 (a self-transfer in the bank) => Rent expense by your rule, no question asked', by('Bhadu')[1] == 'matched' && by('Bhadu')[4] == 'EXPENSE' && by('Bhadu')[5] == 'Rent' && by('Bhadu')[6] === false, JSON.stringify(by('Bhadu')));
  ok('Rule 3: the other leg of that transfer is not listed as a missing entry and not counted', sum.lk == 1 && !sum.bo.some(d => /NEFT CR/.test(d)), JSON.stringify(sum));
  ok('Chai (not in bank) stays, flagged as not in bank', by('Chai')[1] == 'none');
  ok('Zomato 250 is reported as in bank but not in Notes, and was NOT added', sum.bo.some(d => /ZOMATO/.test(d)) && await ev(() => !S.notes.entries.some(e => /zomato/i.test(e.desc))));
  ok('Rule 2: "Transfer to savings" asks for confirmation (not auto-classified)', by('Transfer to savings')[6] === true && by('Transfer to savings')[4] === undefined);
  ok('Approve is blocked while a self-transfer question is open', await ev(() => document.querySelector('[data-n=approve]').disabled === true));
  ok('report page shows tolerance, sections and download buttons', /Matching allows an amount difference up to ±₹0\.50/.test(await txt()) && await ev(() => document.querySelectorAll('[data-n=exp]').length == 3));
  /* answer the question: self-transfer, remember */
  const sid = await ev(() => S.notes.entries.find(e => e.desc == 'Transfer to savings').id);
  await pg.selectOption('#sc-' + sid, 'TRANSFER'); await click('[data-n=selfapply]');
  const after = await ev(() => ({ cls: S.notes.entries.find(e => e.desc == 'Transfer to savings').cls, rules: S.notes.rules.length, dis: document.querySelector('[data-n=approve]').disabled }));
  ok('self-transfer confirmed by you is stored, remembered as a rule, and unblocks approval', after.cls == 'TRANSFER' && after.rules == 2 && after.dis === false, JSON.stringify(after));
  /* manual 'add to my Notes' is explicit and links */
  const exps = [];
  for (const k of ['xlsx', 'csv', 'pdf']) exps.push(await dlFile(`[data-n=exp][data-k="rec:${k}"]`, 'reconciliation.' + k));
  ok('reconciliation report downloads (xlsx, csv, pdf)', exps.every(f => fs.statSync(f).size > 300), exps.join());
  await click('[data-n=approve]'); await click('[data-x=askyes]');
  const ap = await ev(() => ({ st: S.notes.entries.map(e => e.st), sw: S.notes.entries.find(e => e.desc == 'Swiggy'), b: S.notes.entries.find(e => e.desc == 'Bhadu') }));
  ok('approval makes all 6 entries final, with bank amount saved beside the unchanged Notes amount', ap.st.every(s => s == 'approved') && ap.sw.amount == 320 && ap.sw.link.bank == 320.4 && ap.b.cls == 'EXPENSE' && ap.b.cat == 'Rent', JSON.stringify(ap));
  ok('after approval the app opens the Ledger', await ev(() => ui.nt.sub == 'led'));

  /* ---- ledger numbers ---- */
  const led = await ev(() => { const L = PFTNotesCore.ledger(S.notes.entries).months['2026-11']; return L; });
  ok('ledger: income 85000, expenses 320+1500+1200+20 = 3040, transfer 5000 not counted, savings 81960', led.i == 85000 && led.e == 3040 && led.t == 5000 && led.s == 81960, JSON.stringify(led));
  ok('ledger: Rent counted as a Rent expense; transfers not double counted', led.cats.Rent == 1500);
  t = await txt(); ok('ledger screen shows income, expenses and daily transactions', /₹85,000\.00/.test(t) && /₹3,040\.00/.test(t) && /Daily transactions/.test(t) && /Spending by category/.test(t));
  ok('draft-only entries are excluded from totals', await ev(() => { const e = PFTNotesCore.mkEntry({ date: '2026-11-20', type: 'expense', amount: 7777, desc: 'draft' }); S.notes.entries.push(e); const L = PFTNotesCore.ledger(S.notes.entries).months['2026-11']; S.notes.entries.pop(); return L.e == 3040; }));
  /* opening balance */
  await click('[data-n=sub][data-k=set]');
  await pg.fill('#so-oc', '500'); await pg.fill('#so-ob', '10000'); await pg.fill('#so-om', '2026-11'); await pg.fill('#so-goal', '200000'); await click('[data-n=saveopen]');
  await click('[data-n=sub][data-k=led]'); t = await txt();
  ok('opening and closing balances (cash/bank) shown: closing bank 10000+85000-3040(all bank) = 91960 + cash 500', /Opening and closing balance/.test(t) && /₹91,960\.00/.test(t) && /Savings goal/.test(t), t.slice(0, 800));
  for (const [k, n] of [['month', 'month-ledger'], ['year', 'year-ledger']]) { await click(`[data-n=led][data-k=${k}]`); for (const x of ['xlsx', 'csv', 'pdf']) exps.push(await dlFile(`[data-n=exp][data-k="${k}:${x}"]`, `${n}.${x}`)); }
  ok('month and year ledger exports download', exps.length == 9 && exps.every(f => fs.statSync(f).size > 300));
  await click('[data-n=led][data-k=year]'); t = await txt(); ok('yearly report shows November row and totals', /November 2026/.test(t) && /Savings rate/.test(t));
  await click('[data-n=led][data-k=month]');

  /* ---- locked month, reopen ---- */
  await click('[data-n=sub][data-k=entries]');
  ok('approved month is locked (no edit/delete buttons, import hidden)', await ev(() => !document.querySelector('[data-n=edit]') && !document.querySelector('#nt-txt')));
  await click('[data-n=sub][data-k=rec]'); await click('[data-n=reopen]'); await click('[data-x=askyes]');
  ok('reopen returns entries to draft, nothing deleted', await ev(() => S.notes.entries.length == 6 && S.notes.entries.every(e => e.st == 'draft')));
  await click('[data-n=approve]'); await click('[data-x=askyes]');

  /* ---- tolerance setting ---- */
  await click('[data-n=sub][data-k=set]'); await pg.fill('#so-tol', '0.1'); await click('[data-n=saveopts]');
  await click('[data-n=sub][data-k=rec]'); t = await txt();
  ok('changed tolerance setting (₹0.10) is saved and shown on the Reconcile page (matching behaviour itself is covered by the unit tests)', /±₹0\.10/.test(t));
  await click('[data-n=sub][data-k=set]'); await pg.fill('#so-tol', '0.5'); await click('[data-n=saveopts]');

  /* ---- bank-only: explicit add ---- */
  await click('[data-n=sub][data-k=rec]'); await click('[data-n=pm]'); await click('[data-n=nm]');
  await click('[data-n=reopen]'); await click('[data-x=askyes]');
  await ev(() => document.querySelectorAll('details').forEach(d => d.open = true)); await click('[data-n=addbank]');
  ok('"Add to my Notes" is explicit, creates a linked draft from the bank row', await ev(() => { const e = S.notes.entries.find(x => /zomato/i.test(x.desc)); return !!e && e.amount == 250 && e.src == 'bank' && !!e.link && e.st == 'draft'; }));

  /* ---- backup / restore includes Notes ---- */
  await click('[data-a=tab][data-k=set]');
  const bak = await dlFile('[data-x=bakdl]', 'backup.json'), bj = JSON.parse(fs.readFileSync(bak, 'utf8'));
  ok('backup file contains Notes (entries, rules, settings)', bj.v == 3 && bj.data.notes.entries.length == 7 && bj.data.notes.rules.length == 2 && bj.counts.notes == 7);
  await ev(() => { S.notes.entries = []; S.notes.rules = []; save(); render(); });
  await pg.setInputFiles('#rst', bak); await pg.waitForTimeout(300); await click('[data-x=rstgo]'); await click('[data-x=askyes]');
  ok('restore brings Notes back (7 entries, 2 rules) with statements intact', await ev(() => S.notes.entries.length == 7 && S.notes.rules.length == 2 && S.stmts.length == 2), await ev(() => JSON.stringify([S.notes.entries.length, S.notes.rules.length, S.stmts.length, ui.msg])));
  const tamper = JSON.parse(fs.readFileSync(bak, 'utf8')); tamper.data.notes.entries[0].amount = 1; const tf = path.join(OUT, 'tamper.json'); fs.writeFileSync(tf, JSON.stringify(tamper));
  await pg.setInputFiles('#rst', tf); await pg.waitForTimeout(300); ok('tampered backup rejected (checksum), data untouched', /checksum/i.test(await txt()) && await ev(() => S.notes.entries.length == 7));
  const evil = JSON.parse(fs.readFileSync(bak, 'utf8')); evil.data.notes.entries[0].id = '../../x'; evil.sum = await ev(s => fnv(s), JSON.stringify(evil.data)); const ef = path.join(OUT, 'evil.json'); fs.writeFileSync(ef, JSON.stringify(evil));
  await pg.setInputFiles('#rst', ef); await pg.waitForTimeout(300); ok('backup with unsafe Notes id rejected even with a valid checksum', /unsafe|invalid|repeated/i.test(await txt()) && await ev(() => S.notes.entries.length == 7));

  /* ---- persistence ---- */
  await pg.reload(); await pg.waitForSelector('.nav');
  ok('Notes persist after reload (IndexedDB)', await ev(() => S.notes.entries.length == 7 && S.notes.opts.tol == 0.5));
  /* ---- reminder + home card ---- */
  await ev(() => { ui.tab = 'home'; render(); }); t = await txt(); ok('Home shows the Notes ledger card', /Notes ledger · November 2026/.test(t));
  /* ---- appearance + layouts ---- */
  for (const theme of ['light', 'dark']) {
    await ev(th => { S.theme = th; save(); render(); }, theme);
    for (const [w, h] of [[360, 640], [390, 800], [768, 1024], [1280, 800]]) {
      await pg.setViewportSize({ width: w, height: h }); let bad = [];
      for (const sub of ['entries', 'rec', 'led', 'set']) { await ev(s => { ui.tab = 'notes'; render(); ui.nt.sub = s; ui.nt.led = 'month'; render(); }, sub); await pg.waitForTimeout(40);
        const o = await ev(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, nav: !!document.querySelector('.nav') && document.querySelector('.nav').getBoundingClientRect().width > 0 })); if (o.sw > o.iw + 1 || !o.nav) bad.push(sub + ':' + JSON.stringify(o)); }
      ok(`Notes layout ${theme} ${w}x${h}: no horizontal overflow, nav visible`, bad.length == 0, bad.join('|'));
    }
  }
  await pg.screenshot({ path: path.join(OUT, 'desktop-dark-notes.png') });
  ok('no JS errors during the run', errs.length == 0, errs.join('|'));
  await br.close(); srv.close();
  const f = R.filter(r => r[0] == 'FAIL'); R.forEach(r => console.log(r[0], '|', r[1], '|', r[2]));
  console.log('\nOUTPUT FOLDER:', OUT); console.log(`RESULT: ${R.length - f.length} passed, ${f.length} failed (of ${R.length} executed)`); process.exit(f.length ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e); process.exit(3); });
