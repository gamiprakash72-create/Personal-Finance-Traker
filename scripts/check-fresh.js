/* Verifies that the checked-in build outputs (dist/, dist-standalone/, standalone.html) are exactly what the CURRENT source produces.
   It copies the project to a temp folder, runs both build scripts there, and compares. The only allowed difference is the build stamp in sw.js.
   Run: node scripts/check-fresh.js   (exit 1 when stale). */
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..'), T = fs.mkdtempSync(path.join(os.tmpdir(), 'pft-fresh-'));
const SKIP = new Set(['node_modules', 'fixtures', 'screenshots', 'reports']);
(function copy(a, b) { fs.mkdirSync(b, { recursive: true }); for (const f of fs.readdirSync(a)) { if (SKIP.has(f)) continue; const s = path.join(a, f), d = path.join(b, f), st = fs.statSync(s); st.isDirectory() ? copy(s, d) : fs.copyFileSync(s, d); } })(ROOT, T);
const run = c => cp.execFileSync('node', [c], { cwd: T, stdio: 'pipe', env: Object.assign({}, process.env) });
run('scripts/make-standalone.js'); run('scripts/build.js');   /* standalone first: build.js copies the root standalone.html into dist/ */
const norm = (f, b) => path.basename(f) === 'sw.js' ? Buffer.from(b.toString().replace(/(VERSION = '[\d.]+)\+\d+/, '$1+STAMP')) : b;
const h = (f) => crypto.createHash('sha256').update(norm(f, fs.readFileSync(f))).digest('hex');
const files = (d) => { const o = []; (function w(x) { if (!fs.existsSync(x)) return; for (const f of fs.readdirSync(x)) { const p = path.join(x, f); fs.statSync(p).isDirectory() ? w(p) : o.push(p); } })(d); return o; };
let bad = 0;
const pairs = [['dist'], ['dist-standalone'], ['standalone.html']];   /* the single file is compared as itself */
for (const [p] of pairs) {
  const a = path.join(ROOT, p), b = path.join(T, p), A = fs.existsSync(a) && fs.statSync(a).isDirectory() ? files(a) : [a], B = fs.existsSync(b) && fs.statSync(b).isDirectory() ? files(b) : [b];
  const rel = (base, x) => (x === base ? p : path.relative(base, x)), ra = new Map(A.map(x => [rel(a, x), x])), rb = new Map(B.map(x => [rel(b, x), x]));
  for (const k of new Set([...ra.keys(), ...rb.keys()])) {
    if (/^screenshots[\\/]/.test(k) || /\.md$/.test(k)) continue;   /* copied documentation and screenshots are not build outputs */
    if (!ra.has(k) || !rb.has(k)) { if (/\.md$/.test(k) || /^screenshots[\\/]/.test(k)) continue; console.log('STALE (missing on one side):', p + '/' + k); bad++; continue; }
    if (h(ra.get(k)) !== h(rb.get(k))) { console.log('STALE (content differs):', p + '/' + k); bad++; }
  }
}
fs.rmSync(T, { recursive: true, force: true });
console.log(bad ? 'BUILD OUTPUT IS STALE: run "npm run build && npm run standalone"' : 'build outputs match the current source (sw.js build stamp ignored)'); process.exit(bad ? 1 : 0);
