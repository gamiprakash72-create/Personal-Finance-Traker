/* The legacy-release fixtures used by the migration tests must be exactly the files recorded in tests/fixtures/SHA256SUMS. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const D = path.join(__dirname, 'fixtures');
const sums = fs.readFileSync(path.join(D, 'SHA256SUMS'), 'utf8').trim().split('\n').map(l => l.trim().split(/\s+/));
test('fixtures: SHA256SUMS lists the three legacy releases', () => { assert.ok(sums.length >= 4); ['legacy-1.3.0', 'legacy-1.3.2', 'legacy-1.3.3'].forEach(v => assert.ok(sums.some(s => s[1].includes(v)), v)); });
sums.forEach(([h, f]) => test('fixture unchanged: ' + f, () => { const b = fs.readFileSync(path.join(D, f)); assert.equal(crypto.createHash('sha256').update(b).digest('hex'), h); }));
test('fixtures: each is a real legacy app (has the app title and its own version in the page source)', () => {
  const want = { 'legacy-1.3.0/dist-standalone/personal-finance-tracker-standalone.html': /1\.3\.0/, 'legacy-1.3.2/dist-standalone/standalone.html': /1\.3\.2/, 'legacy-1.3.3/dist-standalone/standalone.html': /1\.3\.3/ };
  Object.keys(want).forEach(f => { const t = fs.readFileSync(path.join(D, f), 'utf8'); assert.ok(/Personal Finance Tracker|Finance Tracker/i.test(t), f); assert.ok(want[f].test(t), f + ' should mention its version'); });
});
