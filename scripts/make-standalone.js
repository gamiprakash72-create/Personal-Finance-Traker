#!/usr/bin/env node
/* Builds ONE self-contained HTML file (CSS + all JavaScript + PDF.js embedded) at dist-standalone/personal-finance-tracker-standalone.html.
   It runs from a double-click (file://) with no server. Local-first like the hosted app. Cloud backup is OFF until you connect your own Supabase project
   (Settings > Cloud backup and sync, or build with SUPABASE_URL / SUPABASE_ANON_KEY = PUBLIC values only). No service worker (needs a hosted origin). */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'dist-standalone');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const safe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
let html = read('index.html');
const ver = JSON.parse(read('package.json')).version;
html = html.replace(/<link rel="manifest"[^>]*>\s*/, '').replace(/<link rel="icon"[^>]*>\s*/g, '').replace(/<link rel="apple-touch-icon"[^>]*>\s*/, '');
html = html.replace('<link rel="stylesheet" href="css/style.css">', '<link rel="icon" href="data:image/svg+xml,' + encodeURIComponent(read('assets/favicon.svg')) + '"><style>\n' + read('css/style.css') + '\n</style>');
/* config.js is replaced by an explicit local-only config; pwa.js (service worker) is left out */
/* public values only; empty = connect from inside the app (Settings > Cloud backup) */
const cu = (process.env.SUPABASE_URL || '').replace(/\/+$/, ''), ck = process.env.SUPABASE_ANON_KEY || '';
if (/service_role|sb_secret_/i.test(ck)) { console.error('Refusing: that looks like a secret key'); process.exit(1); }
html = html.replace(/<script src="config\.js"><\/script>/, '<script>window.PFT_CONFIG=' + JSON.stringify({ supabaseUrl: cu, supabaseAnonKey: ck }) + ';</script>');
html = html.replace(/<script src="js\/pwa\.js"><\/script>/, '');
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => '<script>/* ' + src + ' */\n' + safe(read(src)) + '\n</script>');
html = html.replace('<title>Personal Finance Tracker</title>', '<title>Personal Finance Tracker (standalone ' + ver + ')</title>');
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const f = path.join(out, 'personal-finance-tracker-standalone.html'); fs.writeFileSync(f, html); fs.writeFileSync(path.join(out, 'standalone.html'), html);
if (/src="(js|libs|css)\//.test(html)) { console.error('standalone still references external project files'); process.exit(1); }
fs.copyFileSync(f, path.join(root, 'standalone.html'));
console.log('wrote', f, (fs.statSync(f).size / 1048576).toFixed(2) + ' MB');
