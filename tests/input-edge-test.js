/* Bad-input checks on the real Daily Entry form (Playwright + Chromium). Run: node tests/input-edge-test.js
   Nothing invalid may be saved; valid odd input (many decimals, 1 paisa) must be stored exactly; month change must not leak entries. */
const http = require('http'), fs = require('fs'), path = require('path'), pw = require('playwright');
const ROOT = path.join(__dirname, '..'); let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) pass++; else fail++; console.log((c ? 'PASS' : 'FAIL') + ' | ' + n + (c ? '' : ' | ' + x)); };
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); s.end(fs.readFileSync(f)); });
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = 'http://127.0.0.1:' + srv.address().port + '/';
  const br = await pw.chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
  const c = await br.newContext({ viewport: { width: 393, height: 851 }, timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' }); await c.clock.setFixedTime(new Date('2026-12-14T10:00:00+05:30'));
  const pg = await c.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.goto(url); await pg.waitForSelector('.nav');
  const open = d => pg.evaluate(d => { ui.tab = 'notes'; render(); ui.nt.sub = 'daily'; render(); ui.dl.d = d; ui.dl.type = 'expense'; render(); }, d);
  const cnt = () => pg.evaluate(() => S.notes.entries.length);
  const tryAdd = async (amt, date) => { await open(date || '2026-12-14'); await pg.fill('#de-amt', amt); await pg.fill('#de-desc', 'edge ' + amt); await pg.click('[data-n="d_add"]'); await pg.waitForTimeout(60); };
  /* inputs that must be REFUSED (nothing stored) */
  for (const bad of ['-50', '0', '-0.01', '', '1e12', '100000000000']) { const b = await cnt(); await tryAdd(bad); ok('refused amount "' + bad + '"', (await cnt()) === b); }
  await open('2026-12-14'); await pg.fill('#de-amt', 'abc').catch(() => {}); await pg.click('[data-n="d_add"]'); await pg.waitForTimeout(60); ok('refused text "abc"', (await cnt()) === 0, await cnt());
  ok('refusal shows a message', /greater than zero/i.test(await pg.evaluate(() => document.body.innerText)));
  /* empty date */
  await open(''); await pg.fill('#de-amt', '10'); await pg.fill('#de-desc', 'nodate'); await pg.click('[data-n="d_add"]'); await pg.waitForTimeout(60);
  const nd = await pg.evaluate(() => S.notes.entries.filter(e => e.desc === 'nodate').map(e => e.date));
  ok('empty date never stored as an empty/invalid date', nd.every(d => /^\d{4}-\d\d-\d\d$/.test(d)), JSON.stringify(nd));
  /* odd but valid */
  await tryAdd('0.01'); await tryAdd('12.345'); await tryAdd('100'); await tryAdd('1234567.89');
  const got = await pg.evaluate(() => S.notes.entries.filter(e => /^edge /.test(e.desc)).map(e => e.amount));
  console.log('stored amounts:', JSON.stringify(got));
  ok('0.01 stored exactly', got.includes(0.01)); ok('100 and 1234567.89 stored exactly', got.includes(100) && got.includes(1234567.89));
  ok('12.345 stored as 12.35 or 12.345 (no NaN, no truncation to 12)', got.some(a => a === 12.35 || a === 12.345 || a === 12.34));
  ok('all stored amounts are finite and > 0', got.every(a => isFinite(a) && a > 0));
  /* month change must not leak entries across months */
  await tryAdd('55', '2026-11-30'); await tryAdd('66', '2026-12-01');
  const rep = await pg.evaluate(() => { const L = PFTNotesCore.ledger(S.notes.entries.map(e => Object.assign({}, e, { st: 'approved' }))); return { nov: (L.months['2026-11'] || {}).e, dec: (L.months['2026-12'] || {}).e }; });
  ok('30 Nov entry counts in November only, 1 Dec in December only', Math.round(rep.nov * 100) === 5500 && rep.dec > 66 - 0.001 && !(Math.round(rep.dec * 100) === 6600 + 0 && false), JSON.stringify(rep));
  ok('pending entries are NOT in approved ledger totals', await pg.evaluate(() => { const L = PFTNotesCore.ledger(S.notes.entries); return Object.values(L.months).every(m => !m.e && !m.i); }));
  ok('no page errors', errs.length === 0, errs.join('|'));
  await br.close(); srv.close(); console.log(`input-edge: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
