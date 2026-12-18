/* Tests (real execution): password-protected and plain PDF statement import through the UI, and the STANDALONE html opened from file://.
   Run after `npm run standalone`. Needs Playwright + Chromium (or PW_CHROMIUM_PATH). */
const http = require('http'), fs = require('fs'), path = require('path');
let pw; try { pw = require('playwright'); } catch (e) { console.error('Playwright is not installed. Run: npm install'); process.exit(2); }
const ROOT = path.join(__dirname, '..'), R = [], ok = (n, c, x = '') => R.push([c ? 'PASS' : 'FAIL', n, c ? '' : String(x).slice(0, 300)]);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
srv.listen(0, '127.0.0.1', async () => {
  const url = 'http://127.0.0.1:' + srv.address().port + '/', br = await pw.chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
  async function pdfFlow(pg, label) {
    await pg.evaluate(() => { S.accounts.push({ id: 'a1', bank: 'HDFC Bank', holder: 'Gami', number: '', last4: '4821', nick: 'Salary' }); ui.tab = 'st'; render(); });
    await pg.setInputFiles('#pdf', path.join(__dirname, 'sample-statement-locked.pdf')); await pg.waitForTimeout(2500);
    ok(label + ' locked PDF asks for a password and imports nothing yet', await pg.evaluate(() => ui.q[0].st == 'pwd' && S.stmts.length == 0));
    await pg.fill('[data-pw]', 'wrong'); await pg.click('[data-p=retry]'); await pg.waitForTimeout(2000);
    ok(label + ' wrong password is rejected with a clear message', await pg.evaluate(() => ui.q[0].st == 'pwd' && /Wrong password/.test(ui.q[0].msg)));
    await pg.fill('[data-pw]', 'Gami@1234'); await pg.click('[data-p=retry]'); await pg.waitForTimeout(2500);
    ok(label + ' correct password reads 4 transactions', await pg.evaluate(() => ui.q[0].st == 'done' && ui.q[0].txns.length == 4), await pg.evaluate(() => JSON.stringify(ui.q.map(i => [i.st, i.msg]))));
    await pg.click('[data-p=save]'); await pg.waitForTimeout(800);
    const tx = await pg.evaluate(() => S.stmts.flatMap(s => s.txns.map(t => t.date + ':' + t.debit + '/' + t.credit)));
    ok(label + ' saved amounts and dates are exact', tx.join() == '2026-11-01:0/85000,2026-11-03:320.4/0,2026-11-04:1500/0,2026-11-08:1200/0', tx.join());
    ok(label + ' password was not stored', await pg.evaluate(() => !JSON.stringify(S).includes('Gami@1234') && !JSON.stringify(localStorage).includes('Gami@1234')));
  }
  for (const [label, target] of [['[hosted]', url], ['[standalone file://]', 'file://' + path.join(ROOT, 'dist-standalone', 'personal-finance-tracker-standalone.html')]]) {
    if (label.startsWith('[stand') && !fs.existsSync(target.replace('file://', ''))) { ok('standalone file exists (run npm run standalone)', false); continue; }
    const ctx = await br.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block', acceptDownloads: true }), pg = await ctx.newPage(), errs = [];
    pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await pg.goto(target); await pg.waitForSelector('.nav');
    ok(label + ' loads without JS errors and has 6 tabs', errs.length == 0 && await pg.evaluate(() => document.querySelectorAll('.nav button').length == 6), errs.join('|'));
    if (label.startsWith('[stand')) {
      ok(label + ' is local-only (cloud disabled, no sign-in wall)', await pg.evaluate(() => PFTCloud.on === false));
      await pg.evaluate(() => { ui.tab = 'notes'; render(); document.querySelector('[data-n=sub][data-k=entries]').click(); }); await pg.fill('#nt-txt', '3 Nov Swiggy 320\n4 Nov Bhadu 1500'); await pg.click('[data-n=prev]'); await pg.click('[data-n=impgo]');
      ok(label + ' Notes work offline from file://', await pg.evaluate(() => S.notes.entries.length == 2));
      await pg.waitForTimeout(600); await pg.reload(); await pg.waitForSelector('.nav'); ok(label + ' Notes survive a reload (browser storage works on file://)', await pg.evaluate(() => S.notes && S.notes.entries.length == 2), await pg.evaluate(() => IDB.ready + ' ' + (S.notes && S.notes.entries.length)));
      await pg.evaluate(() => { S.notes.entries = []; save(); });
    }
    await pdfFlow(pg, label); ok(label + ' no JS errors during PDF flow', errs.length == 0, errs.join('|')); await ctx.close();
  }
  await br.close(); srv.close(); const f = R.filter(r => r[0] == 'FAIL'); R.forEach(r => console.log(r[0], '|', r[1], '|', r[2])); console.log(`\nRESULT: ${R.length - f.length} passed, ${f.length} failed (of ${R.length} executed)`); process.exit(f.length ? 1 : 0);
});
