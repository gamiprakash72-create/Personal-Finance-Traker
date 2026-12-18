/* Personal Finance Tracker - Monthly Notes core (pure logic, no DOM, no app globals).
 *
 * Purpose: parse the owner's monthly Notes, verify them against bank-statement rows, and compute the ledger.
 * The founding rule of this module: THE NOTES ARE THE SOURCE OF TRUTH. Bank rows are only used to verify.
 *   - Nothing in here ever creates, edits or deletes a Notes entry because of a bank row.
 *   - The amount typed in the Notes is never overwritten; the bank amount is reported next to it.
 *   - Self-transfers are never classified automatically except by a rule the owner confirmed.
 * Works in the browser (window.PFTNotesCore) and in Node (module.exports) so it can be unit-tested. */
(function (g) {
  'use strict';

  var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
  var MON_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

  var DEFAULT_OPTS = { tol: 0.5, pct: 0, days: 2, remind: true };
  var SELF_WORDS = /(^|[^a-z])(self|own\s*(a\/?c|acc\w*)|my\s*(own\s*)?(a\/?c|acc\w*|savings?|bank)|transfer(red)?\s*(to|from)\s*(my\s*)?(savings?|account|a\/?c|sbi|hdfc|icici|axis)|to\s*(my\s*)?savings?)([^a-z]|$)/i;

  /* ---------- small helpers ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function round2(x) { return Math.round((+x + Number.EPSILON) * 100) / 100; }
  function validDate(y, m, d) {
    if (!(y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return false;
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  function iso(y, m, d) { return validDate(y, m, d) ? y + '-' + pad(m) + '-' + pad(d) : ''; }
  function dayDiff(a, b) { return Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5); }
  function monthOf(d) { return String(d).slice(0, 7); }
  function lastDay(ym) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function rid(p) { return p + Math.random().toString(36).slice(2, 9); }
  function opts(o) { var r = {}; for (var k in DEFAULT_OPTS) r[k] = o && o[k] != null && o[k] !== '' ? o[k] : DEFAULT_OPTS[k]; r.tol = Math.max(0, Math.min(500, +r.tol || 0)); r.pct = Math.max(0, Math.min(10, +r.pct || 0)); r.days = Math.max(0, Math.min(15, Math.round(+r.days || 0))); return r; }
  function amtOk(noteAmt, bankAmt, o) { var diff = Math.abs(round2(noteAmt) - round2(bankAmt)); return diff <= Math.max(o.tol, noteAmt * o.pct / 100) + 1e-9; }

  /* ---------- descriptions: tokens + similarity ---------- */
  var STOP = {}; ('upi neft imps rtgs pos ach nach txn payment paid to from by for the and of ref no bank transfer self mr mrs ms via online pvt ltd limited india in on at dr cr credit debit cash').split(' ').forEach(function (w) { STOP[w] = 1; });
  function tokens(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(function (w) { return w.length >= 3 && /[a-z]/.test(w) && !STOP[w]; });
  }
  /* 0..1: share of the Note's words that also appear (exactly or as a prefix of 4+ letters) in the bank text */
  function similarity(noteDesc, bankDesc) {
    var a = tokens(noteDesc), b = tokens(bankDesc); if (!a.length || !b.length) return 0;
    var hit = 0;
    a.forEach(function (x) { if (b.some(function (y) { return x === y || (x.length >= 4 && y.length >= 4 && (y.indexOf(x) === 0 || x.indexOf(y) === 0 || y.indexOf(x) >= 0)); })) hit++; });
    return hit / a.length;
  }

  /* ---------- amounts and dates found inside free text ---------- */
  var AMT_RE = /(?:(₹|rs\.?|inr)\s*)?([+-])?\s*(\d[\d,]*(?:\.\d{1,2})?)(\s*\/-|\s*(?:rs\.?|rupees|inr)\b)?/gi;
  function toNum(s) { var v = parseFloat(String(s).replace(/,/g, '')); return isFinite(v) ? v : NaN; }

  /* date at the start of a line; returns {date, rest, assumedYear} or null. ctx.year/ctx.month used for missing parts. */
  function dateAtStart(line, ctx) {
    var m, y, mo, d, s = line.replace(/^[\s\-*•·>\d]{0,0}/, '');
    if ((m = /^\s*(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?!\d)/.exec(s))) { var dd = iso(+m[1], +m[2], +m[3]); if (dd) return { date: dd, rest: s.slice(m[0].length) }; }
    if ((m = /^\s*(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})(?!\d)/.exec(s))) { y = +m[3]; if (y < 100) y += 2000; var d2 = iso(y, +m[2], +m[1]); if (d2) return { date: d2, rest: s.slice(m[0].length) }; }
    if ((m = new RegExp('^\\s*(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-\\/.]+' + MON_RE + '\\b[,.]?(?:[\\s\\-\\/.,]+(\\d{4}|\\d{2})(?!\\d))?', 'i').exec(s))) {
      mo = MON[m[2].slice(0, 3).toLowerCase()]; y = m[3] ? +m[3] : ctx.year; if (y < 100) y += 2000; var d3 = iso(y, mo, +m[1]); if (d3) return { date: d3, rest: s.slice(m[0].length), noYear: !m[3] };
    }
    if ((m = new RegExp('^\\s*' + MON_RE + '\\b\\.?[\\s\\-]*(\\d{1,2})(?:st|nd|rd|th)?\\b(?:[\\s,.\\-]+(\\d{4})(?!\\d))?', 'i').exec(s))) {
      mo = MON[m[1].slice(0, 3).toLowerCase()]; y = m[3] ? +m[3] : ctx.year; var d4 = iso(y, mo, +m[2]); if (d4) return { date: d4, rest: s.slice(m[0].length), noYear: !m[3] };
    }
    /* "5 - Rent 1500", "12: Swiggy 320", "7) Milk 60": a bare day-of-month followed by a separator, in the month being worked on */
    if (ctx.month && (m = /^\s*(\d{1,2})\s*[:\-–.)]\s+(?=\D)/.exec(s))) { var d5 = iso(+ctx.month.slice(0, 4), +ctx.month.slice(5, 7), +m[1]); if (d5) return { date: d5, rest: s.slice(m[0].length), dayOnly: true }; }
    return null;
  }
  function dateOnlyLine(line, ctx) {
    var r = dateAtStart(line.replace(/[:\-–]+\s*$/, ''), ctx); if (r && !norm(r.rest).replace(/[:\-–,.]/g, '')) return r.date;
    var mm = new RegExp('^\\s*' + MON_RE + '\\s+(\\d{4})\\s*$', 'i').exec(line); if (mm) return 'MONTH';
    return null;
  }

  var INC_WORDS = /\b(salary|income|received|receive|credited|credit|refund(?:ed)?|cashback|interest|bonus|dividend|reimburse\w*|deposit(?:ed)?|earned|got|stipend|pension|gift received|sold)\b/i;
  var EXP_WORDS = /\b(paid|pay|spent|spend|expense|debited|debit|bought|buy|bill|rent|bhadu|emi|recharge|purchase|fees?|shopping|lunch|dinner|breakfast|fuel|petrol|grocer\w*|medicine|taxi|auto|bus|metro)\b/i;
  var SECTION_INC = /^\s*(incomes?|credits?|earnings?|received)\s*[:\-–]?\s*$/i;
  var SECTION_EXP = /^\s*(expenses?|expenditure|spending|spends?|debits?|payments?|paid|outgoing)\s*[:\-–]?\s*$/i;

  function typeFromWord(t) {
    t = String(t || '').trim().toLowerCase(); if (!t) return '';
    if (/^(inc|in\b|cr|credit|income|received|receipt|deposit|earn|\+)/.test(t)) return 'income';
    if (/^(exp|out\b|dr|debit|expense|paid|payment|spend|withdraw|-)/.test(t)) return 'expense';
    return '';
  }

  function mkEntry(o) {
    var amt = round2(Math.abs(o.amount));
    var e = { id: o.id || rid('n_'), date: o.date, type: o.type === 'income' ? 'income' : 'expense', amount: amt, desc: norm(o.desc).slice(0, 200), cat: norm(o.cat).slice(0, 30), mode: o.mode === 'cash' ? 'cash' : 'bank', st: 'draft', src: o.src || 'manual' };
    if (o.guess) e.guess = o.guess;           /* what the parser had to guess: 'type', 'date' */
    return e;
  }

  /* ---------- free text -> entries ---------- */
  function parseText(text, ctx) {
    ctx = ctx || {}; var month = ctx.month || '', year = ctx.year || (month ? +month.slice(0, 4) : new Date().getFullYear());
    var c = { year: year, month: month }, entries = [], issues = [];
    var curDate = '', secType = '', lines = String(text || '').split(/\r?\n/);
    lines.forEach(function (raw, i) {
      var line = norm(raw); if (!line) return;
      line = line.replace(/^[•·*>]+\s*/, '');
      if (/^[=_~\-]{3,}$/.test(line)) return;
      if (SECTION_INC.test(line)) { secType = 'income'; return; }
      if (SECTION_EXP.test(line)) { secType = 'expense'; return; }
      var dol = dateOnlyLine(line, c); if (dol) { if (dol !== 'MONTH') curDate = dol; return; }
      var dm = dateAtStart(line, c), date = curDate, guessDate = false, rest = line;
      if (dm) { date = dm.date; rest = norm(dm.rest); }
      /* find the amount */
      var cands = [], m; AMT_RE.lastIndex = 0;
      while ((m = AMT_RE.exec(rest))) {
        var v = toNum(m[3]); if (!isFinite(v) || v <= 0) continue;
        cands.push({ v: v, sign: m[2] || '', marked: !!(m[1] || m[4]), idx: m.index, end: m.index + m[0].length, text: m[0] });
      }
      if (!cands.length) { issues.push({ line: i + 1, text: raw.slice(0, 160), why: 'No amount found' }); return; }
      var pick = cands.filter(function (x) { return x.marked; })[0], warn = '';
      if (!pick) {
        var endsNum = cands[cands.length - 1].end >= rest.replace(/\s+$/, '').length - 1, startNum = cands[0].idx <= 1;
        pick = endsNum ? cands[cands.length - 1] : startNum ? cands[0] : cands[cands.length - 1];
        if (cands.length > 1 && !pick.marked) warn = 'More than one number on this line; used ' + pick.v;
      }
      var desc = norm((rest.slice(0, pick.idx) + ' ' + rest.slice(pick.end)).replace(/[|]+/g, ' ').replace(/^[\s:;,\-–.]+|[\s:;,\-–.]+$/g, ''));
      /* type */
      var type = '', guess = '';
      if (pick.sign === '+') type = 'income'; else if (pick.sign === '-' && !/^\s*$/.test(desc)) type = 'expense';
      if (!type) { var hasI = INC_WORDS.test(desc), hasE = EXP_WORDS.test(desc); if (hasI && !hasE) type = 'income'; else if (hasE && !hasI) type = 'expense'; }
      if (!type && secType) type = secType;
      if (!type) { type = ctx.defaultType === 'income' ? 'income' : 'expense'; guess = 'type'; }
      if (!date) { date = month ? month + '-01' : ''; guessDate = true; }
      if (!date) { issues.push({ line: i + 1, text: raw.slice(0, 160), why: 'No date and no month selected' }); return; }
      var e = mkEntry({ date: date, type: type, amount: pick.v, desc: desc, src: ctx.src || 'import', guess: guess });
      if (guessDate) e.guess = e.guess ? e.guess + '+date' : 'date';
      if (dm && dm.noYear) e.assumedYear = 1;
      if (SELF_WORDS.test(desc)) e.selfWords = 1;
      entries.push({ e: e, line: i + 1, warn: warn });
    });
    return { entries: entries, issues: issues };
  }

  /* ---------- CSV text -> rows ---------- */
  function splitCsv(text) {
    var L = String(text || '').split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 25), best = ',', bs = 0;
    [',', ';', '\t', '|'].forEach(function (d) {
      var n = L.map(function (l) { var q = false, k = 0; for (var i = 0; i < l.length; i++) { var ch = l[i]; if (ch === '"') q = !q; else if (!q && ch === d) k++; } return k; });
      var val = n.filter(function (x) { return x >= 1; }).length * 1000 + n.reduce(function (a, b) { return a + b; }, 0); if (val > bs) { bs = val; best = d; }
    });
    var D = best, rows = [], r = [], cur = '', q = false, t = String(text || '');
    for (var i = 0; i < t.length; i++) {
      var ch = t[i];
      if (q) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === D) { r.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; r.push(cur); rows.push(r); r = []; cur = ''; }
      else cur += ch;
    }
    if (cur || r.length) { r.push(cur); rows.push(r); }
    return { rows: rows.map(function (x) { return x.map(function (y) { return y.trim(); }); }), delim: D };
  }

  /* table (header row with date + amount-ish columns) -> entries; null when it does not look like a table */
  function parseTable(text, ctx) {
    var sp = splitCsv(text), rows = sp.rows.filter(function (r) { return r.some(function (c) { return c; }); });
    var hi = rows.findIndex(function (r) { return r.some(function (c) { return /date|day/i.test(c); }) && r.some(function (c) { return /amount|amt|income|expense|debit|credit|withdraw|deposit|paid|received/i.test(c); }); });
    if (hi < 0) return null;
    var h = rows[hi].map(function (x) { return x.toLowerCase(); }), f = function (re) { return h.findIndex(function (x) { return re.test(x); }); };
    var ix = { d: f(/date|day/), n: f(/desc|note|particular|narrat|detail|item|remark|name|purpose|memo/), am: f(/^amount|^amt|^value|^sum/), ty: f(/^type|dr\/cr|^kind|income\/expense/), inc: f(/^income|^credit|^received|^deposit|^in$/), exp: f(/^expense|^debit|^paid|^spent|^withdraw|^out$/), cat: f(/categor/), mode: f(/mode|payment|method|cash\/bank/) };
    if (ix.am < 0) ix.am = h.findIndex(function (x, i) { return i !== ix.inc && i !== ix.exp && /amount|amt/.test(x); });
    if (ix.am < 0 && ix.inc < 0 && ix.exp < 0) return null;
    var month = ctx.month || '', year = ctx.year || (month ? +month.slice(0, 4) : new Date().getFullYear()), out = [], issues = [];
    rows.slice(hi + 1).forEach(function (r, k) {
      var lineNo = hi + k + 2, ds = r[ix.d] || '', dmm = dateAtStart(ds + ' x', { year: year, month: month }) || dateAtStart(ds, { year: year, month: month });
      var date = dmm ? dmm.date : '';
      if (!date) { var m = /^(\d{1,2})$/.exec(ds); if (m && month) date = iso(+month.slice(0, 4), +month.slice(5, 7), +m[1]); }
      var amtI = ix.inc >= 0 ? toNum(String(r[ix.inc] || '').replace(/[₹\s]|rs\.?/gi, '')) : NaN, amtE = ix.exp >= 0 ? toNum(String(r[ix.exp] || '').replace(/[₹\s]|rs\.?/gi, '')) : NaN;
      var amt = NaN, type = '', guess = '';
      if (isFinite(amtI) && amtI > 0 && !(isFinite(amtE) && amtE > 0)) { amt = amtI; type = 'income'; }
      else if (isFinite(amtE) && amtE > 0 && !(isFinite(amtI) && amtI > 0)) { amt = amtE; type = 'expense'; }
      else if (ix.am >= 0) {
        var raw = String(r[ix.am] || ''), neg = /^\(.*\)$/.test(raw.trim()) || /^\s*-/.test(raw); amt = toNum(raw.replace(/[₹()\-+\s]|rs\.?/gi, ''));
        type = ix.ty >= 0 ? typeFromWord(r[ix.ty]) : '';
        if (!type) { if (/^\s*\+/.test(raw)) type = 'income'; else if (neg) type = 'expense'; }
        if (!type) { var dsc = r[ix.n] || ''; if (INC_WORDS.test(dsc) && !EXP_WORDS.test(dsc)) type = 'income'; else if (EXP_WORDS.test(dsc) && !INC_WORDS.test(dsc)) type = 'expense'; }
        if (!type) { type = ctx.defaultType === 'income' ? 'income' : 'expense'; guess = 'type'; }
      }
      if (!r.some(function (c) { return c; })) return;
      if (!isFinite(amt) || amt <= 0) { if (r.join('').trim()) issues.push({ line: lineNo, text: r.join(', ').slice(0, 160), why: 'No usable amount' }); return; }
      if (!date) { if (month) { date = month + '-01'; guess = guess ? guess + '+date' : 'date'; } else { issues.push({ line: lineNo, text: r.join(', ').slice(0, 160), why: 'Date not understood' }); return; } }
      var mdv = ix.mode >= 0 ? String(r[ix.mode] || '').toLowerCase() : '', desc = r[ix.n] || '';
      var e = mkEntry({ date: date, type: type, amount: amt, desc: desc, cat: ix.cat >= 0 ? r[ix.cat] : '', mode: /cash/.test(mdv) ? 'cash' : 'bank', src: ctx.src || 'import', guess: guess });
      if (SELF_WORDS.test(desc)) e.selfWords = 1;
      out.push({ e: e, line: lineNo, warn: '' });
    });
    return { entries: out, issues: issues };
  }

  function parseNotes(text, ctx) {
    ctx = ctx || {}; text = String(text || '');
    var res = null;
    if (/[,;\t|]/.test(text.split(/\r?\n/)[0] || '') || /date/i.test(text.slice(0, 400))) res = parseTable(text, ctx);
    if (!res) res = parseText(text, ctx);
    return res;
  }

  /* ---------- import de-duplication (exact duplicates against what is already saved) ---------- */
  function dupKey(e) { return [e.date, e.type, round2(e.amount).toFixed(2), norm(e.desc).toLowerCase().replace(/[^a-z0-9]/g, '')].join('|'); }
  function dedupeImport(existing, incoming) {
    var have = {}, add = [], skipped = [];
    (existing || []).forEach(function (e) { var k = dupKey(e); have[k] = (have[k] || 0) + 1; });
    incoming.forEach(function (x) {
      var k = dupKey(x.e);
      if (have[k] > 0) { have[k]--; skipped.push({ e: x.e, line: x.line, why: 'Already in your Notes (same date, type, amount and description)' }); }
      else add.push(x);
    });
    return { add: add, skipped: skipped };
  }

  /* ---------- rules: remembered, confirmed classifications ---------- */
  function ruleMatches(rule, entry, bank, o) {
    if (!rule || !entry) return false;
    var text = (entry.desc || '') + ' ' + (bank ? bank.desc || '' : '');
    if (rule.dir && ((rule.dir === 'out') !== (entry.type === 'expense'))) return false;
    if (rule.amt != null && !amtOk(rule.amt, entry.amount, o)) return false;
    if (rule.re) { try { if (!new RegExp(rule.re, 'i').test(entry.desc || '')) return false; } catch (e) { return false; } }
    else if (rule.key) { var k = String(rule.key).toLowerCase(); if (!tokens(entry.desc).some(function (t) { return t === k || t.indexOf(k) === 0; })) return false; }
    else return false;
    return true;
  }
  function findRule(rules, entry, bank, o) { for (var i = 0; i < (rules || []).length; i++) if (ruleMatches(rules[i], entry, bank, o)) return rules[i]; return null; }
  function seedRules() {
    return [{ id: 'r_bhadu_rent', name: 'Bhadu (Rent) ₹1,500: self-transfer in the bank, Rent expense in my Notes', re: 'bhadu|rent', amt: 1500, dir: 'out', cls: 'EXPENSE', cat: 'Rent', seeded: 1, src: 'confirmed by owner' }];
  }
  function ruleFromEntry(entry, cls, cat) {
    var t = tokens(entry.desc).sort(function (a, b) { return b.length - a.length; })[0]; if (!t) return null;
    return { id: rid('r_'), name: (entry.desc || t) + ' ₹' + round2(entry.amount) + ' → ' + (cls === 'TRANSFER' ? 'Self-transfer (not counted)' : cls === 'INCOME' ? 'Income' : (cat || 'Expense')), key: t, amt: round2(entry.amount), dir: entry.type === 'expense' ? 'out' : 'in', cls: cls, cat: cat || '', at: Date.now(), src: 'you confirmed' };
  }

  /* ---------- matching Notes against bank rows ---------- */
  /* bank row: {id, date, debit, credit, desc, ref, acc, self:{why, strong, pair}|null}
     entries: Notes entries of ONE month (not trashed). Returns a full, non-destructive verification report. */
  function reconcile(entries, bank, optIn, rules, extra) {
    var o = opts(optIn); extra = extra || {};
    var ignore = extra.ignore || {}, month = extra.month || (entries[0] ? monthOf(entries[0].date) : '');
    var byId = {}; bank.forEach(function (b) { byId[b.id] = b; });
    var used = {}, res = [], i, j;
    function bAmt(b, type) { return type === 'expense' ? b.debit : b.credit; }

    /* 1) links the owner already confirmed (or that were frozen when the month was approved) */
    var rows = entries.map(function (e) { return { e: e, st: 'none', tx: null, alts: [], why: [] }; });
    rows.forEach(function (r) {
      var l = r.e.link; if (!l || !l.tx) return;
      var b = byId[l.tx];
      if (b && !used[b.id]) { used[b.id] = r; r.st = 'matched'; r.tx = b; r.how = 'confirmed'; r.bankAmount = bAmt(b, r.e.type) || b.debit || b.credit; r.diff = round2(Math.abs(r.e.amount - r.bankAmount)); }
      else if (r.e.st === 'approved' && l.bank != null) { r.st = 'matched'; r.how = 'frozen'; r.frozen = l; r.bankAmount = l.bank; r.diff = round2(Math.abs(r.e.amount - l.bank)); }
      else r.why.push('Its confirmed bank row is no longer in your statements; the Notes entry is kept');
    });

    /* 2) candidates for the rest */
    var pairs = [];
    rows.forEach(function (r) {
      if (r.st !== 'none') return; var e = r.e, rej = e.no || [];
      bank.forEach(function (b) {
        if (used[b.id] || rej.indexOf(b.id) >= 0) return;
        var dd = Math.abs(dayDiff(e.date, b.date)); if (dd > o.days) return;
        var dirOk = e.type === 'expense' ? b.debit > 0 : b.credit > 0, amt = dirOk ? bAmt(b, e.type) : (b.debit || b.credit);
        if (!amtOk(e.amount, amt, o)) return;
        var diff = round2(Math.abs(e.amount - amt)), sim = similarity(e.desc, b.desc + ' ' + (b.ref || ''));
        var sc = (diff < 0.005 ? 50 : 40) + (dd === 0 ? 20 : dd === 1 ? 12 : dd === 2 ? 6 : 3) + Math.round(sim * 30) - (dirOk ? 0 : 45);
        pairs.push({ r: r, b: b, sc: sc, dd: dd, diff: diff, sim: sim, dirOk: dirOk, amt: amt });
      });
    });
    pairs.sort(function (x, y) { return y.sc - x.sc || x.dd - y.dd; });
    var taken = {}, chosen = [];
    pairs.forEach(function (p) { if (p.r.st !== 'none' || taken[p.b.id]) return; taken[p.b.id] = 1; p.r.st = 'auto'; p.r.pair = p; chosen.push(p); });
    /* ambiguity: a different bank row (or Note) that is almost as good, unless it is interchangeable */
    function sameBank(x, y) { return x.date === y.date && x.debit === y.debit && x.credit === y.credit && similarity(x.desc, y.desc) === similarity(y.desc, x.desc) && norm(x.desc).toLowerCase() === norm(y.desc).toLowerCase(); }
    function sameNote(x, y) { return dupKey(x) === dupKey(y); }
    chosen.forEach(function (p) {
      var alts = pairs.filter(function (q) { return q !== p && ((q.r === p.r && q.b.id !== p.b.id) || (q.b.id === p.b.id && q.r !== p.r)) && q.sc >= p.sc - 8; });
      var real = alts.filter(function (q) { return q.r === p.r ? !sameBank(q.b, p.b) : !sameNote(q.r.e, p.r.e); });
      p.alts = real; p.amb = real.length > 0;
    });
    chosen.forEach(function (p) {
      var r = p.r; r.tx = p.b; r.bankAmount = p.amt; r.diff = p.diff; r.dd = p.dd; r.sim = p.sim; used[p.b.id] = r;
      var weak = p.sc < 65, tc = !p.dirOk;
      if (tc) r.why.push('Type differs: your Notes say ' + r.e.type + ', the bank shows the opposite direction');
      if (p.amb) r.why.push('Several bank rows or Notes entries could fit; please pick the right one');
      if (weak && !tc && !p.amb) r.why.push('Weak match (' + (p.dd ? p.dd + ' day(s) apart' : 'same day') + ', little description overlap)');
      r.st = (tc || p.amb || weak) ? 'review' : 'matched'; r.how = 'auto';
      r.alts = p.alts.map(function (q) { return { b: q.b, r: q.r, sc: q.sc }; });
    });
    rows.forEach(function (r) { if (r.st === 'auto') r.st = 'none'; });
    /* review rows with no better ideas keep their candidates for manual linking */
    rows.forEach(function (r) { if (r.pair) { r.diffText = r.diff > 0 ? 'Bank amount differs by ' + r.diff.toFixed(2) : ''; } });

    /* 3) classification questions: self-transfers (never decided silently) */
    rows.forEach(function (r) {
      var e = r.e, b = r.tx, why = [];
      if (b && b.self) why.push(b.self.why);
      if (e.selfWords || SELF_WORDS.test(e.desc || '')) why.push('your Note\'s wording suggests a transfer between your own accounts');
      r.selfWhy = why;
      var rule = (e.cls ? null : findRule(rules, e, b, o));
      if (e.cls) { r.cls = e.cls; r.clsBy = 'you'; r.cat = e.cat || ''; }
      else if (rule) { r.cls = rule.cls; r.clsBy = 'rule'; r.rule = rule; r.cat = e.cat || rule.cat || ''; }
      r.needSelf = why.length > 0 && !r.cls;
    });

    /* 4) duplicates inside the Notes */
    var dups = [], seen = {};
    for (i = 0; i < rows.length; i++) for (j = i + 1; j < rows.length; j++) {
      var a = rows[i].e, c = rows[j].e;
      if (a.dupOk || c.dupOk || a.type !== c.type || a.date !== c.date) continue;
      var exact = dupKey(a) === dupKey(c), near = !exact && Math.abs(a.amount - c.amount) <= o.tol + 1e-9 && (similarity(a.desc, c.desc) >= 0.5 || (!tokens(a.desc).length && !tokens(c.desc).length));
      if (exact || near) { var k = [a.id, c.id].sort().join('|'); if (!seen[k]) { seen[k] = 1; dups.push({ a: a, b: c, exact: exact }); } }
    }
    /* two Notes entries that look like both legs of one transfer */
    var legs = [];
    rows.forEach(function (x) { rows.forEach(function (y) {
      if (x.e.id >= y.e.id || x.e.type === y.e.type || x.e.legOk || y.e.legOk) return;
      if (!amtOk(x.e.amount, y.e.amount, o) || Math.abs(dayDiff(x.e.date, y.e.date)) > o.days) return;
      if (!(x.selfWhy.length || y.selfWhy.length)) return;
      if ((x.cls || y.cls)) return;
      legs.push({ a: x.e, b: y.e });
    }); });

    /* 5) bank rows (this month) that no Note claims */
    var bankOnly = [], linked = [], dupBank = 0;
    bank.forEach(function (b) {
      if (used[b.id] || monthOf(b.date) !== month || ignore[b.id]) return;
      var partner = b.self && b.self.pair && used[b.self.pair];
      if (partner && partner.st !== 'none') linked.push(b); else bankOnly.push(b);
    });

    var sum = { matched: 0, review: 0, none: 0, selfAsk: 0, dups: dups.length + legs.length, bankOnly: bankOnly.length, linked: linked.length };
    rows.forEach(function (r) { sum[r.st]++; if (r.needSelf) sum.selfAsk++; });
    return { opts: o, rows: rows, bankOnly: bankOnly, linked: linked, dups: dups, legs: legs, sum: sum };
  }

  /* effective kind of an entry for totals: income | expense | transfer */
  function kindOf(e) { if (e.cls === 'TRANSFER') return 'transfer'; if (e.cls === 'INCOME') return 'income'; if (e.cls === 'EXPENSE') return 'expense'; return e.type === 'income' ? 'income' : 'expense'; }
  function catOf(e) { return norm(e.cat) || (kindOf(e) === 'income' ? 'Income' : 'Uncategorised'); }

  /* ---------- ledger over APPROVED entries only ---------- */
  function ledger(entries) {
    var L = { months: {}, cats: {}, total: { i: 0, e: 0, t: 0 }, n: 0 };
    entries.forEach(function (e) {
      if (e.st !== 'approved') return; var k = kindOf(e), m = monthOf(e.date), M = L.months[m] = L.months[m] || { i: 0, e: 0, t: 0, n: 0, cats: {}, days: {} };
      M.n++; L.n++;
      if (k === 'income') { M.i += e.amount; L.total.i += e.amount; }
      else if (k === 'expense') { M.e += e.amount; L.total.e += e.amount; var c = catOf(e); M.cats[c] = (M.cats[c] || 0) + e.amount; }
      else { M.t += e.amount; L.total.t += e.amount; }
      var D = M.days[e.date] = M.days[e.date] || { i: 0, e: 0, t: 0 }; D[k === 'income' ? 'i' : k === 'expense' ? 'e' : 't'] += e.amount;
    });
    Object.keys(L.months).forEach(function (m) { var M = L.months[m]; M.i = round2(M.i); M.e = round2(M.e); M.t = round2(M.t); M.s = round2(M.i - M.e); Object.keys(M.cats).forEach(function (c) { M.cats[c] = round2(M.cats[c]); }); });
    L.total.i = round2(L.total.i); L.total.e = round2(L.total.e); L.total.t = round2(L.total.t); L.total.s = round2(L.total.i - L.total.e);
    return L;
  }

  /* opening/closing balances by cash and bank for month `ym`, from the owner's opening balance and approved entries */
  function balances(entries, open, ym) {
    if (!open || !open.month || open.month > ym) return null;
    var o = { cash: +open.cash || 0, bank: +open.bank || 0 }, c = { cash: o.cash, bank: o.bank };
    entries.forEach(function (e) {
      if (e.st !== 'approved') return; var m = monthOf(e.date); if (m < open.month || m > ym) return;
      var k = kindOf(e); if (k === 'transfer') return; var d = (k === 'income' ? 1 : -1) * e.amount, mode = e.mode === 'cash' ? 'cash' : 'bank';
      if (m < ym) { o[mode] += d; } c[mode] += d;
    });
    function fin(x) { return { cash: round2(x.cash), bank: round2(x.bank), total: round2(x.cash + x.bank) }; }
    return { open: fin(o), close: fin(c) };
  }

  /* ---------- analytics for one month ---------- */
  function analytics(entries, ym) {
    var L = ledger(entries), M = L.months[ym] || { i: 0, e: 0, t: 0, s: 0, n: 0, cats: {}, days: {} }, prevYm = (function () { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1; if (m < 1) { m = 12; y--; } return y + '-' + pad(m); })();
    var P = L.months[prevYm], dim = lastDay(ym), top = Object.keys(M.cats).sort(function (a, b) { return M.cats[b] - M.cats[a]; })[0] || '';
    var big = null; entries.forEach(function (e) { if (e.st === 'approved' && monthOf(e.date) === ym && kindOf(e) === 'expense' && (!big || e.amount > big.amount)) big = e; });
    return { income: M.i, expense: M.e, savings: round2(M.i - M.e), rate: M.i > 0 ? round2((M.i - M.e) / M.i * 100) : null, avgDaily: round2(M.e / dim), topCat: top, topCatAmt: top ? M.cats[top] : 0, biggest: big, prevExpense: P ? P.e : null, expChange: P && P.e > 0 ? round2((M.e - P.e) / P.e * 100) : null, count: M.n };
  }


  /* ---------- validation of stored/restored Notes data (used by backup restore and cloud sync) ---------- */
  var SAFE = /^[A-Za-z0-9_\-]{1,60}$/;
  function sanitize(raw) {
    var er = [], bad = function (m) { if (er.length < 8) er.push(m); };
    var out = { v: 1, entries: [], trash: [], rules: [], seeded: 0, opts: opts(null), open: null, goal: 0, ignore: {}, log: [] };
    if (raw == null) return { notes: out, er: er };
    if (typeof raw !== 'object' || Array.isArray(raw)) return { notes: out, er: ['The Notes section is not valid.'] };
    var str = function (x, n) { return typeof x === 'string' ? x.slice(0, n) : ''; }, ids = {};
    function ent(x, where, isTrash) {
      if (!x || typeof x !== 'object' || Array.isArray(x)) { bad(where + ' is invalid.'); return null; }
      var id = String(x.id == null ? '' : x.id), dt = String(x.date), amt = +x.amount;
      if (!SAFE.test(id)) { bad(where + ': unsafe or missing id.'); return null; }
      if (ids[id]) { bad(where + ': repeated id.'); return null; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dt) || !validDate(+dt.slice(0, 4), +dt.slice(5, 7), +dt.slice(8, 10))) { bad(where + ': invalid date.'); return null; }
      if (!(isFinite(amt) && amt > 0 && amt < 1e11)) { bad(where + ': invalid amount.'); return null; }
      ids[id] = 1;
      var e = { id: id, date: dt, type: x.type === 'income' ? 'income' : 'expense', amount: round2(amt), desc: str(x.desc, 200), cat: str(x.cat, 30), mode: x.mode === 'cash' ? 'cash' : 'bank', st: x.st === 'approved' ? 'approved' : x.st === 'rejected' ? 'rejected' : 'draft', src: str(x.src, 12) || 'manual' };
      if (x.guess) e.guess = str(x.guess, 14);
      if (x.rejWhy) e.rejWhy = str(x.rejWhy, 140);
      if (Array.isArray(x.aud)) e.aud = x.aud.slice(-60).map(function (l) { return l && typeof l === 'object' ? { at: +l.at || 0, act: str(l.act, 16), msg: str(l.msg, 140) } : null; }).filter(Boolean); if (x.cls === 'EXPENSE' || x.cls === 'INCOME' || x.cls === 'TRANSFER') e.cls = x.cls;
      if (x.dupOk) e.dupOk = 1; if (x.legOk) e.legOk = 1; if (x.selfWords) e.selfWords = 1; if (x.assumedYear) e.assumedYear = 1;
      if (x.link && typeof x.link === 'object' && SAFE.test(String(x.link.tx || ''))) { e.link = { tx: String(x.link.tx) }; if (isFinite(+x.link.bank) && x.link.bank != null) e.link.bank = round2(+x.link.bank); if (x.link.date) e.link.date = str(x.link.date, 10); if (x.link.desc) e.link.desc = str(x.link.desc, 120); }
      if (Array.isArray(x.no)) e.no = x.no.slice(0, 30).map(String).filter(function (t) { return SAFE.test(t); });
      if (isTrash) e.deletedAt = +x.deletedAt || 0;
      return e;
    }
    (Array.isArray(raw.entries) ? raw.entries : []).slice(0, 50000).forEach(function (x, i) { var e = ent(x, 'Notes entry ' + (i + 1), false); if (e) out.entries.push(e); });
    (Array.isArray(raw.trash) ? raw.trash : []).slice(0, 5000).forEach(function (x, i) { var e = ent(x, 'Deleted Notes entry ' + (i + 1), true); if (e) out.trash.push(e); });
    (Array.isArray(raw.rules) ? raw.rules : []).slice(0, 500).forEach(function (r, i) {
      if (!r || typeof r !== 'object' || !SAFE.test(String(r.id || ''))) { bad('Rule ' + (i + 1) + ' is invalid.'); return; }
      var o = { id: String(r.id), name: str(r.name, 140), cls: r.cls === 'INCOME' || r.cls === 'TRANSFER' ? r.cls : 'EXPENSE', cat: str(r.cat, 30), src: str(r.src, 30) };
      if (r.re) { try { new RegExp(String(r.re), 'i'); o.re = str(r.re, 60); } catch (e) { bad('Rule ' + (i + 1) + ' has an invalid pattern.'); return; } } else if (r.key) o.key = str(r.key, 30).toLowerCase(); else { bad('Rule ' + (i + 1) + ' has no match text.'); return; }
      if (r.amt != null && isFinite(+r.amt) && +r.amt > 0) o.amt = round2(+r.amt); if (r.dir === 'in' || r.dir === 'out') o.dir = r.dir; if (r.seeded) o.seeded = 1; if (+r.at) o.at = +r.at;
      out.rules.push(o);
    });
    out.seeded = raw.seeded ? 1 : 0; out.opts = opts(raw.opts && typeof raw.opts === 'object' ? raw.opts : null); if (raw.opts && typeof raw.opts === 'object' && raw.opts.remind === false) out.opts.remind = false;
    if (raw.open && typeof raw.open === 'object' && /^\d{4}-(0[1-9]|1[0-2])$/.test(String(raw.open.month))) out.open = { month: String(raw.open.month), cash: isFinite(+raw.open.cash) ? round2(+raw.open.cash) : 0, bank: isFinite(+raw.open.bank) ? round2(+raw.open.bank) : 0 };
    if (raw.mig && typeof raw.mig === 'object' && !Array.isArray(raw.mig)) out.mig = { at: +raw.mig.at || 0, from: str(raw.mig.from, 10), entries: +raw.mig.entries || 0, approved: +raw.mig.approved || 0, backup: raw.mig.backup ? 1 : 0 };
    out.goal = isFinite(+raw.goal) && +raw.goal > 0 ? round2(+raw.goal) : 0;
    if (raw.ignore && typeof raw.ignore === 'object' && !Array.isArray(raw.ignore)) Object.keys(raw.ignore).slice(0, 20000).forEach(function (k) { if (SAFE.test(k) && raw.ignore[k]) out.ignore[k] = 1; });
    if (Array.isArray(raw.log)) out.log = raw.log.slice(0, 100).map(function (l) { return l && typeof l === 'object' ? { at: +l.at || 0, msg: str(l.msg, 140) } : null; }).filter(Boolean);
    return { notes: out, er: er };
  }

  /* ---------- tables -> text lines -> a small, dependency-free PDF (Courier, A4 landscape) ---------- */
  function cellText(v) { if (v && typeof v === 'object') return v.d ? v.d : (+v.n).toFixed(2); if (typeof v === 'number') return String(Math.round(v * 100) / 100); return String(v == null ? '' : v); }
  function ascii(s) { return String(s).replace(/₹/g, 'Rs.').replace(/[–—·•]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/→/g, '->').replace(/[^\x20-\x7E]/g, '?'); }
  function sheetsToLines(title, sheets, sub) {
    var L = ['##' + title]; if (sub) L.push(sub); L.push('');
    sheets.forEach(function (sh) {
      L.push('##' + sh.name);
      var rows = [sh.head].concat(sh.rows).map(function (r) { return r.map(function (c) { return ascii(cellText(c)); }); });
      var n = sh.head.length, w = [], tot = 0, i;
      for (i = 0; i < n; i++) { w[i] = Math.min(40, Math.max.apply(null, rows.map(function (r) { return (r[i] || '').length; }).concat([4]))); tot += w[i] + 2; }
      var max = 186;
      if (tot > max) {   /* short columns (dates, amounts) keep their width; only long text columns shrink */
        var fixed = 0, flex = 0; w.forEach(function (x) { if (x <= 14) fixed += x + 2; else flex += x; });
        var nflex = w.filter(function (x) { return x > 14; }).length, room = Math.max(nflex * 8, max - fixed - 2 * nflex), k = Math.min(1, room / Math.max(1, flex));
        w = w.map(function (x) { return x <= 14 ? x : Math.max(8, Math.floor(x * k)); });
      }
      rows.forEach(function (r, ri) {
        L.push(r.map(function (c, ci) { c = c || ''; if (c.length > w[ci]) c = c.slice(0, Math.max(1, w[ci] - 1)) + '~'; var num = /^-?[\d,]+(\.\d+)?$/.test(c) && ci > 0; return num ? c.padStart(w[ci]) : c.padEnd(w[ci]); }).join('  ').replace(/\s+$/, ''));
        if (ri === 0) L.push(w.map(function (x) { return new Array(x + 1).join('-'); }).join('  '));
      });
      if (!sh.rows.length) L.push('(none)'); L.push('');
    });
    return L;
  }
  function pdfDoc(lines) {
    var W = 842, H = 595, M = 30, lh = 9.5, per = Math.floor((H - 2 * M - 14) / lh), pages = [], cur = [], i;
    lines.forEach(function (l) { var bold = l.slice(0, 2) === '##'; if (bold) l = l.slice(2); l = ascii(l); while (l.length > 190) { cur.push([l.slice(0, 190), bold]); l = l.slice(190); } cur.push([l, bold]); });
    for (i = 0; i < cur.length; i += per) pages.push(cur.slice(i, i + per)); if (!pages.length) pages.push([['(empty)', false]]);
    var esc = function (s) { return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'); };
    var objs = [null, '<< /Type /Catalog /Pages 2 0 R >>', null, '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>'];
    var kids = [];
    pages.forEach(function (pg, pi) {
      var s = 'BT\n'; var y = H - M;
      pg.forEach(function (ln, k) { s += '/F' + (ln[1] ? 2 : 1) + ' 7 Tf 1 0 0 1 ' + M + ' ' + (y - k * lh) + ' Tm (' + esc(ln[0]) + ') Tj\n'; });
      s += '/F1 7 Tf 1 0 0 1 ' + M + ' ' + (M - 14) + ' Tm (Personal Finance Tracker   page ' + (pi + 1) + ' of ' + pages.length + ') Tj\nET';
      var cid = objs.length + 1, pid = objs.length;
      objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + cid + ' 0 R >>');
      objs.push('<< /Length ' + s.length + ' >>\nstream\n' + s + '\nendstream'); kids.push(pid + ' 0 R');
    });
    objs[2] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + pages.length + ' >>';
    var out = '%PDF-1.4\n', off = [0];
    for (i = 1; i < objs.length; i++) { off[i] = out.length; out += i + ' 0 obj\n' + objs[i] + '\nendobj\n'; }
    var xr = out.length; out += 'xref\n0 ' + objs.length + '\n0000000000 65535 f \n';
    for (i = 1; i < objs.length; i++) out += ('0000000000' + off[i]).slice(-10) + ' 00000 n \n';
    out += 'trailer\n<< /Size ' + objs.length + ' /Root 1 0 R >>\nstartxref\n' + xr + '\n%%EOF';
    var b = new Uint8Array(out.length); for (i = 0; i < out.length; i++) b[i] = out.charCodeAt(i) & 255; return b;
  }

  var api = { sanitize: sanitize, sheetsToLines: sheetsToLines, pdfDoc: pdfDoc, cellText: cellText, MON: MON, DEFAULT_OPTS: DEFAULT_OPTS, SELF_WORDS: SELF_WORDS, opts: opts, round2: round2, iso: iso, validDate: validDate, dayDiff: dayDiff, monthOf: monthOf, lastDay: lastDay, tokens: tokens, similarity: similarity, amtOk: amtOk,
    parseNotes: parseNotes, parseText: parseText, parseTable: parseTable, splitCsv: splitCsv, mkEntry: mkEntry, dupKey: dupKey, dedupeImport: dedupeImport,
    ruleMatches: ruleMatches, findRule: findRule, seedRules: seedRules, ruleFromEntry: ruleFromEntry, reconcile: reconcile, kindOf: kindOf, catOf: catOf, ledger: ledger, balances: balances, analytics: analytics };
  g.PFTNotesCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
