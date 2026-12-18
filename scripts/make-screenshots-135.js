/* Generates the 1.3.5 screenshots in screenshots/ from sample (fake) data in a throw-away browser profile. Never touches real data. */
const pw = require('playwright'), path = require('path'), fs = require('fs');
(async () => {
  const br = await pw.chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
  const c = await br.newContext({ viewport: { width: 393, height: 851 }, deviceScaleFactor: 2, timezoneId: 'Asia/Kolkata' }); await c.clock.setFixedTime(new Date('2026-12-14T10:00:00+05:30'));
  const p = await c.newPage(); await p.goto('file://' + path.join(__dirname, '..', 'standalone.html')); await p.waitForSelector('.nav');
  await p.evaluate(() => { const C = PFTNotesCore, D = PFTDaily, mk = (d, t, a, ds, cat, st) => { const e = C.mkEntry({ date: d, type: t, amount: a, desc: ds, cat, src: 'daily' }); D.audit(e, 'created', 'Added on the Daily tab', Date.now()); if (st === 'a') D.approve([e], Date.now()); if (st === 'r') D.reject(e, 'duplicate', Date.now()); return e; };
    S.notes = C.sanitize({ v: 1, entries: [] }).notes; S.notes.entries.push(mk('2026-12-01', 'income', 85000, 'Salary', 'Salary', 'a'), mk('2026-12-03', 'expense', 1500, 'Bhadu rent', 'Rent', 'a'), mk('2026-12-10', 'expense', 640, 'Groceries', 'Food & Dining', 'a'), mk('2026-12-14', 'expense', 320, 'Swiggy dinner', 'Food & Dining'), mk('2026-12-14', 'income', 1200, 'Freelance', 'Other'), mk('2026-12-14', 'expense', 90, 'Milk', 'Food & Dining', 'r')); ui.tab = 'home'; render(); });
  const shot = async n => { await p.waitForTimeout(150); await p.screenshot({ path: path.join(__dirname, '..', 'screenshots', n) }); };
  await shot('135-home.png');
  await p.evaluate(() => { ui.tab = 'notes'; render(); ui.nt.sub = 'daily'; render(); }); await shot('135-daily.png');
  await p.evaluate(() => { ui.nt.sub = 'review'; ui.nt.m = '2026-12'; render(); }); await shot('135-review.png');
  await p.evaluate(() => { ui.nt.sub = 'rep'; ui.dl.rk = 'week'; render(); }); await shot('135-reports-week.png');
  await p.evaluate(() => { ui.tab = 'set'; render(); document.getElementById('data-check').scrollIntoView(); }); await shot('135-settings-data-check.png');
  await br.close(); console.log('screenshots written');
})();
