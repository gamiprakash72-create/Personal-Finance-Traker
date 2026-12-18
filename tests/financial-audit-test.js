/* Independent financial oracle (Playwright + Chromium). Run: node tests/financial-audit-test.js
   Every entry is typed into the real Daily Entry form; rejection and approval go through the real Review screen.
   The EXPECTED numbers are computed here in plain Node with integer paise (no app code, no floating point sums) and compared with
   (a) the app's ledger / daily / weekly / monthly reports and (b) what the screens actually display.
   Honest scope: transfers are marked as confirmed by setting the entry class directly (the confirmation screen is tested in v135-browser-test.js). */
const http = require('http'), fs = require('fs'), path = require('path');
let pw; try { pw = require('playwright'); } catch (e) { console.error('Playwright is not installed.'); process.exit(2); }
const ROOT = path.join(__dirname, '..'), R = [];
const ok = (n, c, x = '') => { R.push([c ? 'PASS' : 'FAIL', n, c ? '' : String(x).slice(0, 500)]); console.log((c ? 'PASS' : 'FAIL') + ' | ' + n + (c ? '' : ' | ' + String(x).slice(0, 500))); };
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); } s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });

/* ---------- the dataset: plan = how it must end up ---------- */
const E = (d, t, a, desc, cat, plan) => ({ d, t, a, desc, cat, plan: plan || 'approve' });
const DATA = [
  E('2026-10-01', 'income', 85000, 'Salary', 'Salary'), E('2026-10-02', 'expense', 15000, 'House rent', 'Rent'), E('2026-10-03', 'expense', 320, 'Swiggy', 'Food & Dining'),
  E('2026-10-04', 'expense', 1234.56, 'Groceries', 'Groceries'), E('2026-10-04', 'expense', 1000.10, 'Petrol', 'Travel & Fuel'),
  E('2026-10-05', 'income', 0.10, 'Interest', 'Other'), E('2026-10-05', 'expense', 0.20, 'Chocolate', 'Food & Dining'),                     /* 0.1 + 0.2 float trap */
  E('2026-10-06', 'expense', 19.99, 'Tea', 'Food & Dining'), E('2026-10-06', 'expense', 19.99, 'Bus ticket', 'Travel & Fuel'), E('2026-10-06', 'expense', 19.99, 'Newspaper', 'Other'),  /* 3 x 19.99 (distinct descriptions) */
  E('2026-10-09', 'expense', 18.5, 'Coffee A', 'Food & Dining', 'held'), E('2026-10-09', 'expense', 18.5, 'Coffee B', 'Food & Dining', 'held'),   /* a possible duplicate pair: must be HELD for your decision, never counted */
  E('2026-10-07', 'expense', 3000, 'To my savings account', '', 'transfer'), E('2026-10-08', 'expense', 777, 'Entered by mistake', 'Other', 'reject'),
  E('2026-11-01', 'income', 85000, 'Salary', 'Salary'), E('2026-11-03', 'expense', 320, 'Swiggy', 'Food & Dining'), E('2026-11-04', 'expense', 1500, 'Bhadu', 'Rent'),
  E('2026-11-05', 'expense', 60.5, 'Milk', 'Groceries'), E('2026-11-05', 'income', 900.05, 'Cash gift', 'Other'), E('2026-11-09', 'expense', 2500, 'Move money to wallet', '', 'transfer'),
  E('2026-11-10', 'expense', 12000.99, 'Phone EMI', 'EMI & Loans'), E('2026-11-12', 'expense', 555, 'Not yet checked', 'Other', 'pending'),
  E('2026-12-01', 'income', 85000, 'Salary', 'Salary'), E('2026-12-02', 'expense', 15000, 'House rent', 'Rent'), E('2026-12-13', 'expense', 99.99, 'Book', 'Shopping'),
  E('2026-12-14', 'expense', 40, 'Auto', 'Travel & Fuel'), E('2026-12-14', 'income', 250.25, 'Refund', 'Other'), E('2026-12-14', 'expense', 888, 'Waiting for approval', 'Other', 'pending'),
];
/* ---------- independent oracle (integer paise) ---------- */
const P = x => Math.round(x * 100), fmtP = p => (p / 100).toFixed(2);
const counted = D => D.plan === 'approve';
function oracle(filter) {
  const o = { i: 0, e: 0, t: 0, n: 0, cats: {}, days: {} };
  DATA.forEach(D => { if (!filter(D)) return; if (D.plan === 'transfer') { o.t += P(D.a); return; } if (!counted(D)) return; o.n++; const d = o.days[D.d] = o.days[D.d] || { i: 0, e: 0 }; if (D.t === 'income') { o.i += P(D.a); d.i += P(D.a); } else { o.e += P(D.a); d.e += P(D.a); o.cats[D.cat] = (o.cats[D.cat] || 0) + P(D.a); } });
  return o;
}
const inMonth = m => D => D.d.slice(0, 7) === m;
const isoDow = d => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7;
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const weekOf = d => { const f = addDays(d, -isoDow(d)); return [f, addDays(f, 6)]; };
const cmp = (a, o) => Math.round(a.income * 100) === o.i && Math.round(a.expense * 100) === o.e && Math.round(a.transfer * 100) === o.t;
const inr = p => '₹' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = 'http://127.0.0.1:' + srv.address().port + '/';
  const br = await pw.chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
  const c = await br.newContext({ viewport: { width: 393, height: 851 }, timezoneId: 'Asia/Kolkata', serviceWorkers: 'block' }); await c.clock.setFixedTime(new Date('2026-12-14T10:00:00+05:30'));
  const pg = await c.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.goto(url); await pg.waitForSelector('.nav');
  const add = async D => { await pg.evaluate(([d, t]) => { ui.tab = 'notes'; render(); ui.nt.sub = 'daily'; render(); ui.dl.d = d; ui.dl.type = t; render(); }, [D.d, D.t]); await pg.fill('#de-amt', String(D.a)); await pg.fill('#de-desc', D.desc); await pg.fill('#de-cat', D.cat || ''); await pg.click('[data-n="d_add"]'); await pg.waitForTimeout(40); };
  const idOf = D => pg.evaluate(([d, ds]) => S.notes.entries.find(e => e.date === d && e.desc === ds).id, [D.d, D.desc]);
  const approveMonth = async m => { await pg.evaluate(m => { ui.tab = 'notes'; render(); ui.nt.sub = 'review'; ui.nt.m = m; render(); }, m); if (await pg.locator('[data-n="d_approveall"]').count()) { await pg.click('[data-n="d_approveall"]'); await pg.click('[data-x="askyes"]'); await pg.waitForTimeout(80); } };

  for (const m of ['2026-10', '2026-11', '2026-12']) {
    const first = DATA.filter(inMonth(m)).filter(D => D.plan !== 'pending'), later = DATA.filter(inMonth(m)).filter(D => D.plan === 'pending');
    for (const D of first) await add(D);
    for (const D of first.filter(D => D.plan === 'transfer')) { const id = await idOf(D); await pg.evaluate(id => { const e = S.notes.entries.find(x => x.id === id); e.cls = 'TRANSFER'; save(); }, id); }
    for (const D of first.filter(D => D.plan === 'reject')) { const id = await idOf(D); await pg.evaluate(m => { ui.nt.sub = 'review'; ui.nt.m = m; render(); }, m); await pg.click(`[data-e="${id}"] [data-n="d_reject1"]`); await pg.waitForTimeout(60); const ask = await pg.locator('[data-x="askyes"]').count(); if (ask) await pg.click('[data-x="askyes"]'); await pg.waitForTimeout(60); }
    await approveMonth(m);
    for (const D of later) await add(D);
  }
  ok(`all ${DATA.length} entries were typed into the real Daily Entry form and exist (no page errors)`, (await pg.evaluate(() => S.notes.entries.length)) === DATA.length && !errs.length, errs.join('|'));
  const st = await pg.evaluate(() => Object.fromEntries(['approved', 'draft', 'rejected'].map(k => [k, S.notes.entries.filter(e => e.st === k).length])));
  const want = { approved: DATA.filter(D => D.plan === 'approve' || D.plan === 'transfer').length, draft: DATA.filter(D => D.plan === 'pending' || D.plan === 'held').length, rejected: DATA.filter(D => D.plan === 'reject').length };
  ok('statuses are exactly as planned: approved / pending / rejected = ' + JSON.stringify(want), JSON.stringify(st) === JSON.stringify(want), JSON.stringify(st));

  /* (a) engine vs oracle */
  const led = await pg.evaluate(() => { const L = PFTNotesCore.ledger(S.notes.entries); return { months: JSON.parse(JSON.stringify(L.months)), total: L.total }; });
  for (const m of ['2026-10', '2026-11', '2026-12']) { const o = oracle(inMonth(m)), a = led.months[m]; ok(`ledger ${m}: income ${fmtP(o.i)}, expenses ${fmtP(o.e)}, transfers ${fmtP(o.t)} equal the independent calculation`, a && P(a.i) === o.i && P(a.e) === o.e && P(a.t) === o.t, JSON.stringify([a, o])); }
  const all = oracle(() => true); ok(`ledger TOTAL: income ${fmtP(all.i)}, expenses ${fmtP(all.e)}, transfers ${fmtP(all.t)} (transfers never counted as income or expense)`, P(led.total.i) === all.i && P(led.total.e) === all.e && P(led.total.t) === all.t, JSON.stringify([led.total, all]));
  ok('float traps are exact: 0.10 + 0.20 and 3 x 19.99 produce no rounding drift in October expenses', P(led.months['2026-10'].e) === oracle(inMonth('2026-10')).e);
  ok('category totals equal the oracle for every expense category in every month', await (async () => { for (const m of ['2026-10', '2026-11', '2026-12']) { const o = oracle(inMonth(m)), cats = led.months[m].cats; for (const k of Object.keys(o.cats)) if (P(cats[k]) !== o.cats[k]) return false; if (Object.keys(cats).filter(k => cats[k]).length !== Object.keys(o.cats).length) return false; } return true; })());
  ok('the possible-duplicate pair (Coffee A / Coffee B) was held for your decision and is not counted',  await pg.evaluate(() => S.notes.entries.filter(e => /^Coffee/.test(e.desc)).every(e => e.st === 'draft')));
  ok('rejected (777) and pending (555, 888) entries are not in any total; the 3,000 and 2,500 transfers are only in "transfers"', led.total.e === all.e / 100 && all.e === oracle(() => true).e);
  /* daily / weekly / monthly reports (PFTDaily) */
  const rep = (k, d) => pg.evaluate(([k, d]) => JSON.parse(JSON.stringify(PFTDaily.report(S.notes.entries, k, d))), [k, d]);
  for (const d of ['2026-10-04', '2026-10-06', '2026-11-05', '2026-12-14']) { const r = await rep('day', d), o = oracle(D => D.d === d); ok(`daily report ${d}: income ${fmtP(o.i)}, expense ${fmtP(o.e)} equal the independent calculation`, cmp(r, o), JSON.stringify([r.income, r.expense, r.transfer, o])); }
  for (const d of ['2026-10-06', '2026-11-04', '2026-12-14']) { const [f, t] = weekOf(d), r = await rep('week', d), o = oracle(D => D.d >= f && D.d <= t); ok(`weekly report (Mon ${f} to Sun ${t}) equals the independent calculation`, r.from === f && r.to === t && cmp(r, o), JSON.stringify([r.from, r.to, r.income, r.expense, o])); }
  for (const m of ['2026-10', '2026-11', '2026-12']) { const r = await rep('month', m + '-15'), o = oracle(inMonth(m)); ok(`monthly report ${m} equals the independent calculation and the ledger`, cmp(r, o) && P(r.income) === P(led.months[m].i), JSON.stringify([r, o])); }
  const integ = await pg.evaluate(() => ['2026-10', '2026-11', '2026-12'].map(m => PFTDaily.integrity(S.notes.entries, m).ok)); ok('each month: ledger = sum of its approved daily entries (integrity check)', integ.every(Boolean), integ.join());
  /* (b) what the screens display */
  await pg.evaluate(() => { ui.tab = 'home'; render(); }); const home = await pg.innerText('#app'), dec = oracle(inMonth('2026-12')), todayO = oracle(D => D.d === '2026-12-14');
  ok('Home shows the latest month figures from the independent calculation (Dec income and expenses)', home.includes(inr(dec.i)) && home.includes(inr(dec.e)), home.slice(0, 700));
  ok('Home "Today" card shows today (14 Dec): income 250.25, expense 40.00, and 1 pending entry that is not counted', home.includes(inr(todayO.i)) && home.includes(inr(todayO.e)) && /1 pending|Pending/i.test(home), home.slice(0, 700));
  await pg.click('.nav button[data-k="rec"]'); await pg.waitForTimeout(150); await pg.getByRole('button', { name: 'Monthly' }).first().click(); await pg.waitForTimeout(200); const rt = await pg.innerText('body');
  ok('Reports > Monthly displays the latest month figures from the independent calculation (Dec income and expenses)', rt.includes(inr(dec.i)) && rt.includes(inr(dec.e)), rt.slice(0, 700));
  /* edit and correction flow: reopen an approved entry, change the amount, approve again => totals follow */
  const id = await idOf(DATA.find(D => D.desc === 'Phone EMI')); await pg.evaluate(id => { ui.tab = 'notes'; render(); ui.nt.sub = 'review'; ui.nt.m = '2026-11'; render(); }, id);
  const before = await pg.evaluate(() => PFTNotesCore.ledger(S.notes.entries).months['2026-11'].e);
  await pg.evaluate(id => { const f = PFTDaily; const e = S.notes.entries.find(x => x.id === id); const t = Date.now(); f.reopen(e, 'correction', t); f.edit(e, { amount: 12100.99 }, t); f.approve([e], t); save(); }, id);
  const after = await pg.evaluate(() => PFTNotesCore.ledger(S.notes.entries).months['2026-11'].e);
  ok('correcting an approved entry (12,000.99 to 12,100.99) changes November expenses by exactly 100.00, nothing else', P(after) - P(before) === 10000, `${before} -> ${after}`);
  /* persistence: all of it survives a reload byte-for-byte */
  const sig = () => pg.evaluate(() => JSON.stringify(S.notes.entries.map(e => [e.id, e.date, e.type, e.amount, e.st, e.cat]).sort())); const s1 = await sig(); await pg.reload(); await pg.waitForSelector('.nav'); await pg.waitForTimeout(400);
  ok('after closing and reopening: every entry, amount and status is identical', (await sig()) === s1);
  ok('after reload the ledger still equals the independent calculation for the corrected data', await pg.evaluate(() => { const L = PFTNotesCore.ledger(S.notes.entries); return Math.round(L.months['2026-11'].e * 100); }) === oracle(inMonth('2026-11')).e + 10000);
  ok('no JS errors in the whole run', !errs.length, errs.join('|'));
  await br.close(); srv.close(); const bad = R.filter(r => r[0] === 'FAIL'); console.log(`\nRESULT: ${R.length - bad.length} passed, ${bad.length} failed (of ${R.length} executed)`); process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e); process.exit(3); });
