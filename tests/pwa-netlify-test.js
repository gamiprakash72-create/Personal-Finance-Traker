/* PWA + Netlify verification against the real dist/ folder. Run: node tests/pwa-netlify-test.js
   Static checks (manifest, icons, service-worker file list, headers, no secrets) + a real Chromium run:
   register the service worker over http://localhost, go OFFLINE, reload, and confirm the app shell still opens.
   NOT covered: a real Android install (needs a phone) and real HTTPS hosting (needs Netlify). */
const fs = require('fs'), path = require('path'), http = require('http');
const D = path.join(__dirname, '..', 'dist'); let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL:', m); } };
const mf = JSON.parse(fs.readFileSync(path.join(D, 'manifest.json'), 'utf8'));
ok(mf.name === 'Personal Finance Tracker' && mf.short_name, 'manifest name/short_name');
ok(mf.display === 'standalone', 'display standalone'); ok(mf.start_url === './' && mf.scope === './', 'start_url/scope');
ok(/^#[0-9a-f]{6}$/i.test(mf.theme_color) && /^#[0-9a-f]{6}$/i.test(mf.background_color), 'theme/background colours');
const png = f => { const b = fs.readFileSync(path.join(D, f)); return b.readUInt32BE(0) === 0x89504e47 ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null; };
for (const i of mf.icons) { const f = png(i.src); const [w, h] = i.sizes.split('x').map(Number); ok(f && f[0] === w && f[1] === h, 'icon size ' + i.src + ' is ' + i.sizes + ' (file: ' + f + ')'); }
ok(mf.icons.some(i => i.purpose === 'maskable' && i.sizes === '512x512') && mf.icons.some(i => i.purpose === 'any' && i.sizes === '512x512') && mf.icons.some(i => i.sizes === '192x192'), '192 + 512 any + maskable icons');
for (const s of mf.shortcuts || []) ok(fs.existsSync(path.join(D, s.icons[0].src)), 'shortcut icon');
const sw = fs.readFileSync(path.join(D, 'sw.js'), 'utf8');
const list = [...sw.match(/const ASSETS = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
for (const a of list) ok(a === './' || fs.existsSync(path.join(D, a)), 'sw ASSETS file exists: ' + a);
const idx = fs.readFileSync(path.join(D, 'index.html'), 'utf8');
for (const m of idx.matchAll(/(?:src|href)="([^"#:]+)"/g)) ok(fs.existsSync(path.join(D, m[1].split('?')[0])), 'index.html reference exists: ' + m[1]);
for (const m of idx.matchAll(/(?:src|href)="(js\/[^"]+|css\/[^"]+|libs\/[^"]+)"/g)) ok(list.includes(m[1]), 'referenced file is precached: ' + m[1]);
ok(/rel="manifest"/.test(idx) && /theme-color/.test(idx) && /apple-touch-icon/.test(idx) && /viewport/.test(idx), 'index.html manifest/theme-color/apple-touch-icon/viewport');
const hd = fs.readFileSync(path.join(D, '_headers'), 'utf8');
ok(/\/sw\.js\s+Cache-Control: no-cache/.test(hd) && /\/manifest\.json\s+Cache-Control: no-cache/.test(hd), 'sw.js + manifest not long-cached');
ok(/X-Content-Type-Options: nosniff/.test(hd) && /Strict-Transport-Security/.test(hd), 'security headers');
ok(/publish = "dist"/.test(fs.readFileSync(path.join(__dirname, '..', 'netlify.toml'), 'utf8')), 'netlify publish = dist');
const cfg = fs.readFileSync(path.join(D, 'config.js'), 'utf8');
ok(!/service_role|sb_secret_/i.test(cfg) && /supabaseAnonKey/.test(cfg), 'config.js holds no secret key');
(function w(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) w(p); else if (/\.(js|html|json)$/.test(f) && !/pdfjs/.test(f)) ok(!/service_role|sb_secret_[A-Za-z0-9]/.test(fs.readFileSync(p, 'utf8').replace(/service_role[^\n]{0,80}(?:refuse|never|not|NOT)/gi, '')) || /cloud-core|cloud\.js|standalone/.test(f), 'no secret key in ' + path.relative(D, p)); } })(D);
ok(!fs.existsSync(path.join(D, 'screenshots')) && !fs.readdirSync(D).some(f => /\.md$/.test(f)), 'dist has no screenshots or report files');
ok(fs.readFileSync(path.join(D, 'standalone.html')).equals(fs.readFileSync(path.join(__dirname, '..', 'standalone.html'))), 'dist/standalone.html byte-identical to root standalone.html');
(async () => {
  const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', svg: 'image/svg+xml' };
  const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html'; const f = path.join(D, u); if (!f.startsWith(D) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }).listen(0);
  const port = srv.address().port, base = 'http://localhost:' + port + '/';
  const { chromium } = require('playwright'); const br = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
  const ctx = await br.newContext({ viewport: { width: 390, height: 800 } }), pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  for (const a of list) { const r = await ctx.request.get(new URL(a, base).href); ok(r.status() === 200, 'served 200: ' + a); }
  await pg.goto(base); await pg.waitForFunction(() => window.PFTBooted, null, { timeout: 15000 });
  const sws = await pg.evaluate(async () => { const r = await Promise.race([navigator.serviceWorker.ready, new Promise(x => setTimeout(() => x(null), 8000))]); return r ? { scope: r.scope, active: !!r.active } : { scope: '', active: false }; });
  ok(sws.active && sws.scope === base, 'service worker active with correct scope ' + JSON.stringify(sws));
  const cached = await pg.evaluate(async () => { const k = (await caches.keys()).filter(x => x.startsWith('pft-static-')); const c = await caches.open(k[0]); return (await c.keys()).length; });
  ok(cached >= list.length - 1, 'precache holds the app shell (' + cached + ' entries)');
  await ctx.setOffline(true); await pg.reload(); await pg.waitForFunction(() => window.PFTBooted, null, { timeout: 15000 });
  ok(await pg.evaluate(() => document.querySelectorAll('nav button, .nav button, [data-a="tab"]').length >= 5), 'app opens OFFLINE with navigation');
  await ctx.setOffline(false); ok(errs.length === 0, 'no page errors: ' + errs.join('; '));
  await br.close(); srv.close(); console.log(`pwa-netlify: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('ERROR', e); process.exit(1); });
