#!/usr/bin/env node
/* Netlify build: copies the static app to dist/, writes config.js from environment variables, stamps the
   service-worker version (so every deploy reaches installed Android apps) and writes the security headers.
   Only PUBLIC values go into the site: SUPABASE_URL and SUPABASE_ANON_KEY. NEVER put the service_role key here. */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'dist');
const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, ''), anon = process.env.SUPABASE_ANON_KEY || '';
if (/service_role/i.test(anon) || (anon.split('.')[1] && /service_role/.test(Buffer.from(anon.split('.')[1], 'base64').toString('utf8') || ''))) {
  console.error('Refusing to build: SUPABASE_ANON_KEY looks like a service_role key. Use the public anon key.'); process.exit(1);
}
if (url && !/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(url)) { console.error('SUPABASE_URL must look like https://<project>.supabase.co'); process.exit(1); }
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const SKIP = new Set(['dist', 'node_modules', '.git', 'tests', 'scripts', 'supabase', 'package.json', 'package-lock.json', 'netlify.toml', 'DEPLOY.md', 'CHANGES.txt', 'README-PWA.txt', 'reports', 'dist-standalone', 'REPORT.md', 'README.md', 'docs']);
(function cp(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (src === root && (SKIP.has(e.name) || e.name === 'screenshots' || /\.md$/i.test(e.name))) continue;   /* docs and screenshots are not published */
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    e.isDirectory() ? cp(s, d) : fs.copyFileSync(s, d);
  }
})(root, out);
fs.writeFileSync(path.join(out, 'config.js'), 'window.PFT_CONFIG = ' + JSON.stringify({ supabaseUrl: url, supabaseAnonKey: anon }) + ';\n');
const build = (process.env.COMMIT_REF || process.env.BUILD_ID || String(Date.now())).slice(0, 8);
const swp = path.join(out, 'sw.js'); let sw = fs.readFileSync(swp, 'utf8');
sw = sw.replace(/const VERSION = '([^']*)';/, (m, v) => `const VERSION = '${v.split('+')[0]}+${build}';`); fs.writeFileSync(swp, sw);
const enforce = process.env.CSP_MODE === 'enforce' ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';
const conn = ["'self'", 'https://cdn.jsdelivr.net', 'https://cdnjs.cloudflare.com', 'https://tessdata.projectnaptha.com'].concat(url ? [url] : ['https://*.supabase.co']).join(' ');
const csp = `default-src 'self'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src ${conn}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
const headers = `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Cross-Origin-Opener-Policy: same-origin
  ${enforce}: ${csp}
/sw.js
  Cache-Control: no-cache, max-age=0, must-revalidate
/manifest.json
  Cache-Control: no-cache, max-age=0, must-revalidate
/config.js
  Cache-Control: no-cache, max-age=0, must-revalidate
`;
fs.writeFileSync(path.join(out, '_headers'), headers);
console.log(`built dist/ | cloud ${url ? 'ENABLED for ' + url : 'not configured (local-only)'} | CSP ${enforce} | sw ${build}`);
