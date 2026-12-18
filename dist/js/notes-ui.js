/* Personal Finance Tracker - Monthly Notes tab (UI).
 * Loaded BEFORE app.js; it only uses app globals (S, ui, esc, fmt, render, save, ask, accById, ic, xlsx, csvText, dl ...) at call time.
 * Rule of this tab: Notes are the source of truth. Bank statements verify. Nothing is added, changed or removed from the
 * owner's Notes because of a bank row unless the owner taps a button that says so. */
(function () {
  'use strict';
  var C = window.PFTNotesCore;
  var MONN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var KIND = { income: 'INCOME', expense: 'EXPENSE', transfer: 'SELF' };
  var $id = function (i) { return document.getElementById(i); };
  var val = function (i) { var el = $id(i); return el ? String(el.value).trim() : ''; };
  var mlabel = function (ym) { return MONN[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4); };
  var shift = function (ym, d) { var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + d; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + (m + 1 < 10 ? '0' : '') + (m + 1); };
  var today = function () { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
  var thisMonth = function () { return today().slice(0, 7); };
  var st = function () { if (!ui.nt) ui.nt = { sub: 'daily', m: '', led: 'month', y: '', q: '', ft: 'all', fc: '', fm: '', edit: null, imp: null, dt: 'expense', lim: 120, tr: false }; if (!ui.nt.m) ui.nt.m = thisMonth(); if (!ui.nt.y) ui.nt.y = ui.nt.m.slice(0, 4); return ui.nt; };
  var NT = function () { return S.notes; };
  var money = function (n) { return fmt(n); };

  /* ---------- state shape (called on load, restore and cloud apply) ---------- */
  function fix() {
    var raw = S.notes && typeof S.notes === 'object' ? S.notes : null, pm = null;
    try { pm = window.PFTDaily && raw ? PFTDaily.preMigrate(raw) : null; } catch (e) { pm = null; }
    var r = C.sanitize(raw), n = r.notes;
    if (pm) {   /* 1.3.4 -> 1.3.5: nothing is rewritten; a safety copy of the original Notes is kept first, then a marker is written once */
      var at = Date.now(), kept = false;
      try { kept = !!LS.set('pft_pre135_' + at, pm.json); } catch (e) { kept = false; }
      n.mig = { at: at, from: '<=1.3.4', entries: pm.entries, approved: pm.approved, backup: kept ? 1 : 0 };
      ui.msg = 'Updated to 1.3.5. Your ' + pm.entries + ' existing Notes entr' + (pm.entries === 1 ? 'y was' : 'ies were') + ' not changed' + (kept ? '; a safety copy was saved on this device.' : '. A safety copy could not be saved here, so please download a backup (Settings).');
    }
    if (!n.seeded) { var have = {}; n.rules.forEach(function (x) { have[x.id] = 1; }); C.seedRules().forEach(function (x) { if (!have[x.id]) n.rules.push(x); }); n.seeded = 1; }
    S.notes = n;
  }
  function log(msg) { var n = NT(); n.log.unshift({ at: Date.now(), msg: String(msg).slice(0, 140) }); n.log = n.log.slice(0, 100); }
  function cats() { var set = {}, out = []; ['Rent', 'Food & Dining', 'Groceries', 'Shopping', 'Travel & Fuel', 'Bills & Utilities', 'EMI & Loans', 'Investments', 'Health', 'Entertainment', 'Salary', 'Other'].concat(typeof allCats === 'function' ? allCats() : []).concat(NT().entries.map(function (e) { return e.cat; })).forEach(function (c) { c = String(c || '').trim(); if (c && !set[c.toLowerCase()]) { set[c.toLowerCase()] = 1; out.push(c); } }); return out; }
  function mAll(ym) { return NT().entries.filter(function (e) { return C.monthOf(e.date) === ym; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1; }); }
  /* mEntries = entries that take part in approval and bank matching (rejected ones never do); mAll also lists the rejected ones */
  function mEntries(ym) { return NT().entries.filter(function (e) { return C.monthOf(e.date) === ym && e.st !== 'rejected'; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1; }); }
  function monthState(ym) { var L = mEntries(ym), a = L.filter(function (e) { return e.st === 'approved'; }).length; return !L.length ? 'empty' : a === L.length ? 'approved' : a ? 'partial' : 'draft'; }
  var STL = { empty: 'No entries', approved: 'Approved', partial: 'Partly approved', draft: 'Draft' };

  /* bank statement rows, with self-transfer hints taken from the app's existing transfer engine */
  function bankRows(E) {
    var info = {}, own = function (id) { var a = accById(id); return a ? a.nick : 'another account'; };
    var mark = function (id, o) { if (!info[id] || (o.strong && !info[id].strong)) info[id] = o; };
    E.b.conf.forEach(function (p) { mark(p.d.id, { why: 'bank statements show a confirmed transfer to ' + own(p.c.acc), strong: 1, pair: p.c.id }); mark(p.c.id, { why: 'bank statements show a confirmed transfer from ' + own(p.d.acc), strong: 1, pair: p.d.id }); });
    E.b.poss.concat(E.b.rev).forEach(function (p) { mark(p.d.id, { why: 'looks like a transfer to ' + own(p.c.acc) + ' (not yet confirmed in Reports)', strong: 0, pair: p.c.id }); mark(p.c.id, { why: 'looks like a transfer from ' + own(p.d.acc) + ' (not yet confirmed in Reports)', strong: 0, pair: p.d.id }); });
    E.un.forEach(function (u) { mark(u.t.id, { why: u.to ? 'its description names your account ' + u.to.nick : 'its description says self / own account', strong: 0 }); });
    return E.T.map(function (t) {
      var s = info[t.id] || null, d = S.dec.tx[t.id];
      if (d === 'SELF') s = s || { why: 'you marked it as a self-transfer', strong: 1 }; else if (d === 'INCOME' || d === 'EXPENSE') s = null;
      return { id: t.id, date: t.date, debit: t.debit, credit: t.credit, desc: String(t.desc || ''), ref: t.ref || '', acc: t.acc, accNick: own(t.acc), self: s };
    });
  }
  function recon(E, ym) {
    var n = NT(), all = bankRows(E);
    var R = C.reconcile(mEntries(ym), all, n.opts, n.rules, { ignore: n.ignore, month: ym });
    R.bank = all; R.byId = {}; all.forEach(function (b) { R.byId[b.id] = b; }); R.ym = ym; return R;
  }

  /* ---------- small view helpers ---------- */
  var tag = function (t, c) { return '<span class="tag ' + (c || '') + '">' + esc(t) + '</span>'; };
  var amtCls = function (e) { return KIND[C.kindOf(e)]; };
  var sign = function (e) { var k = C.kindOf(e); return k === 'income' ? '+' : k === 'expense' ? '−' : ''; };
  function badges(e, row) {
    var h = '';
    if (e.st === 'approved') h += tag('Approved', 'INCOME'); else if (e.st === 'rejected') h += tag('Rejected', 'EXPENSE'); else h += tag('Pending', 'warn');
    if (row) {
      if (row.st === 'matched') h += tag(row.diff > 0 ? 'In bank (±' + row.diff.toFixed(2) + ')' : 'In bank', 'INCOME');
      else if (row.st === 'review') h += tag('Check bank match', 'warn');
      else h += tag('Not in bank statement', '');
      if (row.needSelf) h += tag('Self-transfer? Confirm', 'warn');
      if (row.cls) h += tag(row.cls === 'TRANSFER' ? 'Self-transfer (not counted)' : row.cls === 'INCOME' ? 'Income' : (row.cat || e.cat || 'Expense') + ' expense' + (row.clsBy === 'rule' ? ' (your rule)' : ''), row.cls === 'TRANSFER' ? '' : row.cls === 'INCOME' ? 'INCOME' : 'EXPENSE');
    }
    if (e.guess) h += tag((/type/.test(e.guess) ? 'Type guessed' : '') + (/type/.test(e.guess) && /date/.test(e.guess) ? ' + ' : '') + (/date/.test(e.guess) ? 'Date guessed' : ''), 'warn');
    if (e.assumedYear) h += tag('Year assumed', 'warn');
    return h;
  }
  function entryCard(e, row, E) {
    var locked = e.st !== 'draft', cl = amtCls(e), k = C.kindOf(e);
    var bankLine = row && (row.st === 'matched' || row.st === 'review') && row.bankAmount != null ? '<div class="mu">Bank shows ' + money(row.bankAmount) + (row.tx ? ' on ' + esc(row.tx.date) + ' · ' + esc(row.tx.accNick) : '') + (row.diff > 0 ? ' — your Notes amount ' + money(e.amount) + ' is kept' : '') + '</div>' : '';
    return '<div class="tc nt"><span class="ci ' + cl + '">' + ic(k === 'income' ? 'in' : k === 'expense' ? 'out' : 'swap') + '</span><div class="g"><b class="ds1">' + esc(e.desc || '(no description)') + '</b><div class="mu">' + esc(e.date) + (e.cat ? ' · ' + esc(e.cat) : '') + ' · ' + (e.mode === 'cash' ? 'Cash' : 'Bank') + '</div>' + bankLine + '<div>' + badges(e, row) + '</div></div><div class="am ' + cl + '">' + sign(e) + money(e.amount) + '</div>' +
      (locked ? '' : '<div class="bt" style="flex-basis:100%;margin:0"><button data-n="edit" data-k="' + esc(e.id) + '">Edit</button><button class="dg" data-n="del" data-k="' + esc(e.id) + '">Delete</button></div>') + '</div>';
  }
  function editCard(e) {
    var cl = cats().map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');
    return '<div class="card"><h2>' + (e ? 'Edit Notes entry' : 'Add a Notes entry') + '</h2><div class="fg">' +
      '<label>Date<input id="ne-date" type="date" value="' + esc(e ? e.date : defaultDate()) + '"></label>' +
      '<label>Type<select id="ne-type"><option value="expense"' + (e && e.type === 'income' ? '' : ' selected') + '>Expense</option><option value="income"' + (e && e.type === 'income' ? ' selected' : '') + '>Income</option></select></label>' +
      '<label>Amount (₹)<input id="ne-amt" type="number" min="0" step="any" inputmode="decimal" value="' + (e ? e.amount : '') + '" placeholder="e.g. 320"></label>' +
      '<label>Paid / received by<select id="ne-mode"><option value="bank"' + (e && e.mode === 'cash' ? '' : ' selected') + '>Bank / UPI</option><option value="cash"' + (e && e.mode === 'cash' ? ' selected' : '') + '>Cash</option></select></label></div>' +
      '<label class="fl" style="margin-top:10px">Description<input id="ne-desc" maxlength="200" value="' + esc(e ? e.desc : '') + '" placeholder="e.g. Swiggy dinner"></label>' +
      '<label class="fl" style="margin-top:10px">Category (optional)<input id="ne-cat" maxlength="30" list="ne-cats" value="' + esc(e ? e.cat : '') + '" placeholder="e.g. Rent"></label><datalist id="ne-cats">' + cl + '</datalist>' +
      '<div class="bt"><button class="pri" data-n="' + (e ? 'savee' : 'adde') + '"' + (e ? ' data-k="' + esc(e.id) + '"' : '') + '>' + (e ? 'Save changes' : 'Add entry') + '</button>' + (e ? '<button data-n="cancele">Cancel</button>' : '') + '</div></div>';
  }
  function defaultDate() { var s = st(); return s.m === thisMonth() ? today() : s.m + '-01'; }

  /* ---------- month bar and tabs ---------- */
  function monthBar() {
    var s = st(), y0 = +s.m.slice(0, 4), yrs = {}; yrs[y0] = 1; yrs[+thisMonth().slice(0, 4)] = 1; NT().entries.forEach(function (e) { yrs[+e.date.slice(0, 4)] = 1; });
    var ys = Object.keys(yrs).map(Number).sort(), ms = monthState(s.m);
    return '<div class="card mbar"><div class="row" style="border:0;padding:0;flex-wrap:nowrap"><button data-n="pm" aria-label="Previous month">‹</button><div class="g" style="text-align:center"><b>' + esc(mlabel(s.m)) + '</b><div class="mu">' + STL[ms] + ' · ' + mEntries(s.m).length + ' entries</div></div><button data-n="nm" aria-label="Next month">›</button></div>' +
      '<div class="fg" style="margin-top:10px"><label>Month<select data-n="msel">' + MONN.map(function (n, i) { return '<option value="' + (i + 1) + '"' + (i + 1 === +s.m.slice(5, 7) ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label>' +
      '<label>Year<select data-n="ysel">' + ys.map(function (y) { return '<option' + (y === y0 ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select></label></div></div>';
  }
  function subSeg() {
    var s = st(), T = [['daily', 'Daily'], ['review', 'Review'], ['entries', 'Month'], ['rec', 'Reconcile'], ['led', 'Ledger'], ['rep', 'Reports'], ['set', 'Rules']];
    return '<div class="seg" role="tablist">' + T.map(function (t) { return '<button role="tab" class="' + (s.sub === t[0] ? 'on' : '') + '" data-n="sub" data-k="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
  }

  /* ---------- Entries tab ---------- */
  function listFilter(L) {
    var s = st(), q = s.q.toLowerCase();
    return L.filter(function (e) { return (s.ft === 'all' || C.kindOf(e) === s.ft) && (!s.fc || (e.cat || '') === s.fc) && (!s.fm || e.mode === s.fm) && (!q || (e.desc + ' ' + e.cat + ' ' + e.amount).toLowerCase().indexOf(q) >= 0); });
  }
  function entriesList(R) {
    var s = st(), L = listFilter(mAll(s.m)), by = {}; R.rows.forEach(function (r) { by[r.e.id] = r; });
    if (!mAll(s.m).length) return '<p class="mu">No Notes entries for ' + esc(mlabel(s.m)) + ' yet. Add one above, or paste / import your Notes.</p>';
    if (!L.length) return '<p class="mu">No entries match these filters.</p>';
    return L.slice(0, s.lim).map(function (e) { return s.edit === e.id ? editCard(e) : entryCard(e, by[e.id], ui.E); }).join('') + (L.length > s.lim ? '<button data-n="more">Show more (' + (L.length - s.lim) + ')</button>' : '');
  }
  function filterBar(withMode) {
    var s = st(), cl = {}; NT().entries.forEach(function (e) { if (e.cat) cl[e.cat] = 1; });
    return '<div class="fg" style="margin:0 0 10px"><label>Search<input id="nt-q" type="search" value="' + esc(s.q) + '" placeholder="Description, category or amount"></label>' +
      '<label>Type<select data-n="ft"><option value="all">All</option><option value="income"' + (s.ft === 'income' ? ' selected' : '') + '>Income</option><option value="expense"' + (s.ft === 'expense' ? ' selected' : '') + '>Expense</option><option value="transfer"' + (s.ft === 'transfer' ? ' selected' : '') + '>Self-transfer</option></select></label>' +
      '<label>Category<select data-n="fc"><option value="">All</option>' + Object.keys(cl).sort().map(function (c) { return '<option' + (s.fc === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
      '<label>Paid by<select data-n="fm"><option value="">All</option><option value="bank"' + (s.fm === 'bank' ? ' selected' : '') + '>Bank / UPI</option><option value="cash"' + (s.fm === 'cash' ? ' selected' : '') + '>Cash</option></select></label></div>';
  }
  function impCard() {
    var s = st(), p = s.imp, h = '<div class="card"><h2>Import or paste your Notes</h2><p class="mu">Paste text (one entry per line, e.g. “3 Nov Swiggy 320”, “Rent 1500”, “Salary +85000”), or choose a text, CSV or Excel file. You review everything before it is added. Nothing is added from your bank statement.</p>' +
      '<textarea id="nt-txt" rows="5" style="width:100%;border:1px solid var(--ln);border-radius:10px;padding:10px;background:var(--sf);color:var(--ink);font:inherit" placeholder="Paste your monthly Notes here"></textarea>' +
      '<div class="fg" style="margin-top:10px"><label>If income/expense is unclear, treat as<select id="nt-dt"><option value="expense"' + (s.dt === 'income' ? '' : ' selected') + '>Expense</option><option value="income"' + (s.dt === 'income' ? ' selected' : '') + '>Income</option></select></label><label>Or choose a file<input id="nt-file" type="file" accept=".txt,.csv,.tsv,.xlsx,text/plain,text/csv"></label></div>' +
      '<div class="bt"><button class="pri" data-n="prev">Preview</button></div>';
    if (p) {
      h += '<div class="card" style="box-shadow:none"><h2>Preview' + (p.name ? ': ' + esc(p.name) : '') + '</h2><p class="mu">' + p.add.length + ' new entr' + (p.add.length === 1 ? 'y' : 'ies') + ' to add' + (p.skipped.length ? ', ' + p.skipped.length + ' skipped as exact duplicates of entries you already have' : '') + (p.issues.length ? ', ' + p.issues.length + ' line' + (p.issues.length === 1 ? '' : 's') + ' could not be read' : '') + '.</p>';
      var by = {}; p.add.forEach(function (x) { var m = C.monthOf(x.e.date); by[m] = (by[m] || 0) + 1; });
      h += '<p class="mu">By month: ' + Object.keys(by).sort().map(function (m) { return esc(mlabel(m)) + ' (' + by[m] + ')'; }).join(', ') + '</p>';
      h += p.add.slice(0, 60).map(function (x) { var e = x.e; return '<div class="row"><div class="g"><b class="ds1">' + esc(e.desc || '(no description)') + '</b><div class="mu">' + esc(e.date) + '</div>' + badges(e, null) + (x.warn ? tag(x.warn, 'warn') : '') + '</div><div class="am ' + amtCls(e) + '">' + sign(e) + money(e.amount) + '</div></div>'; }).join('') + (p.add.length > 60 ? '<p class="mu">…and ' + (p.add.length - 60) + ' more.</p>' : '');
      if (p.skipped.length) h += '<details><summary class="mu">Skipped duplicates (' + p.skipped.length + ')</summary>' + p.skipped.slice(0, 40).map(function (x) { return '<div class="ds">' + esc(x.e.date + ' ' + x.e.desc + ' ' + money(x.e.amount)) + '</div>'; }).join('') + '</details>';
      if (p.issues.length) h += '<details open><summary class="mu"><b>Lines not read (nothing was dropped silently)</b></summary>' + p.issues.slice(0, 40).map(function (x) { return '<div class="ds">Line ' + x.line + ': ' + esc(x.text) + ' — ' + esc(x.why) + '</div>'; }).join('') + '</details>';
      h += '<div class="bt"><button class="pri" data-n="impgo"' + (p.add.length ? '' : ' disabled') + '>Add ' + p.add.length + ' to my Notes</button><button data-n="impno">Cancel</button></div></div>';
    }
    return h + '</div>';
  }
  function trashCard() {
    var T = NT().trash; if (!T.length) return '';
    return '<details class="card"' + (st().tr ? ' open' : '') + '><summary data-n="trtoggle"><h2>Deleted entries</h2><span class="n">' + T.length + '</span></summary><p class="mu">Deleted entries are kept here until you remove them for good, so nothing is lost by accident.</p>' + T.slice(0, 60).map(function (e) { return '<div class="row"><div class="g"><b class="ds1">' + esc(e.desc || '(no description)') + '</b><div class="mu">' + esc(e.date) + ' · ' + money(e.amount) + '</div></div><button data-n="restore" data-k="' + esc(e.id) + '">Restore</button><button class="dg" data-n="purge" data-k="' + esc(e.id) + '">Remove for good</button></div>'; }).join('') + '</details>';
  }
  function vEntries(R) {
    var s = st(), locked = monthState(s.m) === 'approved';
    var hdr = locked ? '<div class="msg">This month is approved and locked. Tap “Reopen month” in Reconcile to change entries.</div>' : '';
    return hdr + (locked ? '' : (s.edit === 'new' || !s.edit ? editCard(null) : '') + impCard()) + '<div class="card"><h2>' + esc(mlabel(s.m)) + ' entries</h2>' + filterBar() + '<div id="ntres">' + entriesList(R) + '</div></div>' + trashCard();
  }

  /* ---------- Reconcile tab ---------- */
  var cmp = function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; };
  function bankSide(b, amtShown) { return '<div class="sd"><small>Bank statement</small><b>' + money(amtShown != null ? amtShown : (b.debit || b.credit)) + '</b><div>' + esc(b.accNick) + ', ' + esc(b.date) + '</div><div class="ds">' + esc(b.desc) + '</div></div>'; }
  function noteSide(e) { return '<div class="sd"><small>Your Notes' + (e.type === 'income' ? ' (income)' : ' (expense)') + '</small><b>' + money(e.amount) + '</b><div>' + esc(e.date) + (e.cat ? ' · ' + esc(e.cat) : '') + '</div><div class="ds">' + esc(e.desc || '(no description)') + '</div></div>'; }
  function selfForm(row) {
    var e = row.e, why = row.selfWhy.join('; '), rule = '';
    return '<div class="pr">' + noteSide(e) + '<span class="ar">↔</span>' + (row.tx ? bankSide(row.tx, row.bankAmount) : '<div class="sd"><small>Bank statement</small><div class="ds">No matching bank row found</div></div>') +
      '<div class="why"><b>Possible transfer between your own accounts:</b> ' + esc(why) + '. It is not counted as income or expense until you decide.' +
      '<div class="fg" style="margin-top:8px"><label>Treat as<select id="sc-' + esc(e.id) + '"><option value="">Choose…</option><option value="EXPENSE">Expense</option><option value="INCOME">Income</option><option value="TRANSFER">Self-transfer (not counted)</option></select></label><label>Category (if expense or income)<input id="sk-' + esc(e.id) + '" maxlength="30" list="ne-cats" value="' + esc(e.cat || '') + '" placeholder="e.g. Rent"></label></div>' +
      '<label style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="sr-' + esc(e.id) + '" checked style="min-height:auto"> Remember this choice for similar entries</label>' +
      '<div class="bt"><button class="pri" data-n="selfapply" data-k="' + esc(e.id) + '">Apply</button></div></div></div>';
  }
  function reviewRow(row) {
    var e = row.e, h = '<div class="pr">' + noteSide(e) + '<span class="ar">→</span>';
    if (row.tx) h += bankSide(row.tx, row.bankAmount); else h += '<div class="sd"><small>Bank statement</small><div class="ds">—</div></div>';
    h += '<div class="why">' + esc(row.why.join('. ') || 'Please confirm') + '.<div class="bt">' + (row.tx ? '<button class="pri" data-n="cf" data-k="' + esc(e.id) + '" data-t="' + esc(row.tx.id) + '">Yes, same transaction</button><button data-n="rj" data-k="' + esc(e.id) + '" data-t="' + esc(row.tx.id) + '">Not this one</button>' : '') + '</div>';
    (row.alts || []).slice(0, 4).forEach(function (a) { var b = a.b; h += '<div class="row" style="padding:8px 0"><div class="g ds">Other possibility: ' + esc(b.date) + ' · ' + money(b.debit || b.credit) + ' · ' + esc(b.desc.slice(0, 50)) + '</div><button data-n="cf" data-k="' + esc(e.id) + '" data-t="' + esc(b.id) + '">Use this</button></div>'; });
    return h + '</div></div>';
  }
  function section(title, n, inner, empty, open) { return '<details ' + (open ? 'open ' : '') + 'class="card"><summary><h2>' + title + '</h2><span class="n">' + n + '</span></summary>' + (inner || '<p class="mu">' + empty + '</p>') + '</details>'; }
  function vRec(R) {
    var s = st(), n = NT(), o = R.opts, S0 = R.sum, ms = monthState(s.m), rows = R.rows;
    if (!rows.length) return '<div class="card"><p class="mu">There are no Notes entries for ' + esc(mlabel(s.m)) + ' yet. Add or import your Notes first, then come back to compare them with your bank statements.</p><button class="pri" data-n="sub" data-k="entries">Go to Entries</button></div>';
    var noBank = !R.bank.length ? '<div class="msg warn">No bank statement transactions are loaded yet, so nothing can be verified. Your Notes are not affected. Upload a statement in the Statements tab (PDF, Excel or CSV; password-protected PDFs are supported).</div>' : '';
    var tiles = '<div class="kp"><div class="c"><b>' + S0.matched + '</b><span>Matched with bank</span></div><div class="w"><b>' + (S0.review + S0.selfAsk + R.dups.length + R.legs.length) + '</b><span>Need your confirmation</span></div><div><b>' + S0.none + '</b><span>In Notes, not in bank</span></div><div><b>' + S0.bankOnly + '</b><span>In bank, not in Notes</span></div></div>';
    var info = '<p class="mu">Matching allows an amount difference up to ±' + money(o.tol) + (o.pct ? ' or ' + o.pct + '%' : '') + ' and a date difference up to ±' + o.days + ' day' + (o.days === 1 ? '' : 's') + '. Change this under Rules. Your Notes amounts are never changed; the bank amount is shown beside them.</p>';
    var need = rows.filter(function (r) { return r.st === 'review' && !r.needSelf; }), selfs = rows.filter(function (r) { return r.needSelf; });
    var needH = need.map(reviewRow).join('') + selfs.map(selfForm).join('') +
      R.dups.map(function (d) { return '<div class="pr">' + noteSide(d.a) + '<span class="ar">≈</span>' + noteSide(d.b) + '<div class="why">' + (d.exact ? 'These two Notes entries are identical' : 'These two Notes entries are very similar') + '. Is it a duplicate?<div class="bt"><button data-n="dupkeep" data-k="' + esc(d.a.id) + '" data-t="' + esc(d.b.id) + '">Keep both</button><button class="dg" data-n="dupdel" data-k="' + esc(d.b.id) + '">Move the second to Deleted</button></div></div></div>'; }).join('') +
      R.legs.map(function (l) { return '<div class="pr">' + noteSide(l.a) + '<span class="ar">⇄</span>' + noteSide(l.b) + '<div class="why">These look like both sides of one transfer between your own accounts. Counting both would count the money twice.<div class="bt"><button data-n="legkeep" data-k="' + esc(l.a.id) + '" data-t="' + esc(l.b.id) + '">They are separate</button><button data-n="legfix" data-k="' + esc(l.a.id) + '" data-t="' + esc(l.b.id) + '">Mark both as self-transfer (not counted)</button></div></div></div>'; }).join('');
    var nneed = need.length + selfs.length + R.dups.length + R.legs.length;
    var matched = rows.filter(function (r) { return r.st === 'matched'; }).map(function (r) { return '<div class="pr">' + noteSide(r.e) + '<span class="ar">✓</span>' + (r.tx ? bankSide(r.tx, r.bankAmount) : '<div class="sd"><small>Bank statement (saved at approval)</small><b>' + money(r.frozen.bank) + '</b><div>' + esc(r.frozen.date || '') + '</div><div class="ds">' + esc(r.frozen.desc || '') + '</div></div>') + '<div class="why">' + (r.diff > 0 ? 'Bank amount differs by ' + r.diff.toFixed(2) + '; within your tolerance. ' : '') + (r.cls ? (r.cls === 'TRANSFER' ? 'Classified as self-transfer (not counted)' : 'Classified as ' + (r.cls === 'INCOME' ? 'income' : (r.cat || 'expense') + ' expense')) + (r.clsBy === 'rule' ? ' by your rule “' + esc(r.rule.name) + '”' : ' by you') + '. ' : '') + (r.e.st === 'approved' ? '' : '<div class="bt"><button data-n="unlink" data-k="' + esc(r.e.id) + '">Not the same</button></div>') + '</div></div>'; }).join('');
    var none = rows.filter(function (r) { return r.st === 'none'; }).map(function (r) {
      var cand = R.bankOnly.filter(function (b) { return r.e.type === 'expense' ? b.debit > 0 : b.credit > 0; }).sort(function (a, b) { return Math.abs(C.dayDiff(a.date, r.e.date)) - Math.abs(C.dayDiff(b.date, r.e.date)); }).slice(0, 12);
      return '<div class="pr">' + noteSide(r.e) + '<span class="ar"></span><div class="sd"><small>Bank statement</small><div class="ds">Nothing found within the tolerance. The entry is kept: your Notes are the source of truth.</div></div>' + (r.why.length ? '<div class="why">' + esc(r.why.join('. ')) + '.</div>' : '') + (cand.length && r.e.st !== 'approved' ? '<div class="why"><label class="fl">Link to a bank row yourself<select id="ln-' + esc(r.e.id) + '"><option value="">Choose a bank row…</option>' + cand.map(function (b) { return '<option value="' + esc(b.id) + '">' + esc(b.date + ' · ' + money(b.debit || b.credit) + ' · ' + b.desc.slice(0, 40)) + '</option>'; }).join('') + '</select></label><div class="bt"><button data-n="manlink" data-k="' + esc(r.e.id) + '">Link</button></div></div>' : '') + '</div>';
    }).join('');
    var bonly = R.bankOnly.slice().sort(cmp).map(function (b) { return '<div class="row"><div class="g">' + bankSide(b) + (b.self ? tag('Possible self-transfer', 'warn') : '') + '</div><div class="bt" style="margin:0"><button data-n="addbank" data-k="' + esc(b.id) + '">Add to my Notes</button><button data-n="ignbank" data-k="' + esc(b.id) + '">Ignore</button></div></div>'; }).join('');
    var linked = R.linked.map(function (b) { return '<div class="row"><div class="g">' + bankSide(b) + '<span class="mu">The other side of a self-transfer already covered by a Notes entry. Not counted again.</span></div></div>'; }).join('');
    var dupBank = SPC && SPC.dups ? SPC.dups.length : 0;
    var act = ms === 'approved' ? '<div class="card"><h2>' + esc(mlabel(s.m)) + ' is approved</h2><p class="mu">Approved entries feed the Ledger and are locked.</p><div class="bt"><button data-n="reopen">Reopen month…</button></div></div>' : approveCard(R, nneed);
    return noBank + tiles + info + act + section('Needs your confirmation', nneed, needH, 'Nothing needs confirming.', nneed > 0) + section('Matched with your bank statement', S0.matched, matched, 'No matches yet.', false) + section('In your Notes, not found in the bank', S0.none, none, 'Every Notes entry has a bank match.', false) + section('In the bank statement, not in your Notes', S0.bankOnly, bonly, 'No unclaimed bank rows this month.', false) + (linked ? section('Other side of transfers (not counted)', R.linked.length, linked, '', false) : '') +
      '<div class="card"><h2>Duplicates</h2><p class="mu">Notes duplicates found: ' + R.dups.length + '. Bank rows ignored as duplicates because statements overlapped: ' + dupBank + (dupBank ? ' (see Transactions → Duplicates).' : '.') + ' Importing Notes never adds an exact duplicate.</p></div>' + exportCard('rec');
  }
  function approveCard(R, nneed) {
    var s = st(), n = mEntries(s.m).filter(function (e) { return e.st !== 'approved'; }).length;
    if (!n) return '';
    return '<div class="card"><h2>Approve ' + esc(mlabel(s.m)) + '</h2><p class="mu">Approving makes these ' + n + ' Notes entries final: they feed the Ledger, reports and balances. Nothing is added from the bank statement. Entries missing from the bank statement are kept as they are.</p>' + (nneed ? '<div class="msg warn">' + nneed + ' item' + (nneed === 1 ? '' : 's') + ' above still need your confirmation before you can approve.</div>' : '') + '<div class="bt"><button class="pri" data-n="approve"' + (nneed ? ' disabled' : '') + '>Approve month…</button></div></div>';
  }

  /* ---------- exports ---------- */
  function exportCard(kind) {
    return '<div class="card"><h2>Download</h2><div class="bt"><button data-n="exp" data-k="' + kind + ':xlsx">Excel</button><button data-n="exp" data-k="' + kind + ':csv">CSV</button><button data-n="exp" data-k="' + kind + ':pdf">PDF</button></div></div>';
  }
  var N2 = function (v) { return { n: C.round2(v) }; };
  function exportRec(R) {
    var s = st(), rows = R.rows, ph = ['Notes date', 'Notes description', 'Type', 'Notes amount (kept)', 'Bank date', 'Bank description', 'Bank amount', 'Difference', 'Bank account', 'Classification', 'Status', 'Why'];
    var cl = function (r) { return r.cls === 'TRANSFER' ? 'Self-transfer (not counted)' : r.cls === 'INCOME' ? 'Income' : r.cls === 'EXPENSE' ? (r.cat || 'Expense') + ' expense' : (r.needSelf ? 'Awaiting your confirmation' : ''); };
    var line = function (r, status) { var b = r.tx, bank = r.bankAmount; return [{ d: r.e.date }, r.e.desc, r.e.type, N2(r.e.amount), b ? { d: b.date } : (r.frozen && r.frozen.date ? { d: r.frozen.date } : ''), b ? b.desc : (r.frozen ? r.frozen.desc || '' : ''), bank != null ? N2(bank) : '', bank != null ? N2(bank - r.e.amount) : '', b ? b.accNick : '', cl(r), status, r.why.join('; ')]; };
    var matched = rows.filter(function (r) { return r.st === 'matched'; }).map(function (r) { return line(r, 'Matched'); });
    var review = rows.filter(function (r) { return r.st === 'review' || r.needSelf; }).map(function (r) { return line(r, r.needSelf ? 'Self-transfer question' : 'Check match'); });
    var none = rows.filter(function (r) { return r.st === 'none' && !r.needSelf; }).map(function (r) { return line(r, 'Not in bank statement'); });
    var bo = R.bankOnly.slice().sort(cmp).map(function (b) { return [{ d: b.date }, b.desc, b.debit ? 'debit' : 'credit', N2(b.debit || b.credit), b.accNick, b.self ? 'Possible self-transfer: ' + b.self.why : '', 'Not in your Notes (nothing added)']; });
    var dup = R.dups.map(function (d) { return [{ d: d.a.date }, d.a.desc, N2(d.a.amount), d.b.desc, N2(d.b.amount), d.exact ? 'Identical' : 'Similar']; }).concat(R.legs.map(function (l) { return [{ d: l.a.date }, l.a.desc, N2(l.a.amount), l.b.desc, N2(l.b.amount), 'Possible both sides of one transfer']; }));
    var S0 = R.sum, o = R.opts;
    var summary = [['Month', mlabel(s.m)], ['Status', STL[monthState(s.m)]], ['Notes entries', rows.length], ['Matched with bank', S0.matched], ['Need confirmation', S0.review + S0.selfAsk + R.dups.length + R.legs.length], ['In Notes, not in bank', S0.none], ['In bank, not in Notes', S0.bankOnly], ['Amount tolerance (₹)', N2(o.tol)], ['Date window (days)', o.days], ['Rule', 'Notes are the source of truth. Bank rows only verify. Nothing was added or removed.']];
    var sheets = [{ name: 'Summary', head: ['Item', 'Value'], rows: summary, w: [30, 60] }, { name: 'Matched', head: ph, rows: matched, w: [12, 28, 10, 14, 12, 34, 14, 12, 16, 22, 14, 30] }, { name: 'Needs confirmation', head: ph, rows: review, w: [12, 28, 10, 14, 12, 34, 14, 12, 16, 22, 18, 40] }, { name: 'In Notes only', head: ph, rows: none, w: [12, 28, 10, 14, 12, 34, 14, 12, 16, 22, 22, 30] }, { name: 'In bank only', head: ['Bank date', 'Bank description', 'Direction', 'Amount', 'Account', 'Flag', 'Status'], rows: bo, w: [12, 40, 10, 14, 16, 40, 30] }, { name: 'Duplicates', head: ['Date', 'First description', 'First amount', 'Second description', 'Second amount', 'Kind'], rows: dup, w: [12, 28, 14, 28, 14, 30] }];
    var csvSheet = { name: 'Reconciliation', head: ['Section'].concat(ph), rows: matched.map(function (r) { return ['Matched'].concat(r); }).concat(review.map(function (r) { return ['Needs confirmation'].concat(r); }), none.map(function (r) { return ['In Notes only'].concat(r); }), bo.map(function (r) { return ['In bank only', '', '', r[2], '', r[0], r[1], r[3], '', r[4], r[5], r[6], '']; })), w: [] };
    return { name: 'Notes-reconciliation-' + s.m, sheets: sheets.concat([csvSheet]), csv: sheets.length, pdf: sheets, title: 'Notes vs bank statement - ' + mlabel(s.m) };
  }
  function ledgerSheets(ym, allY) {
    var E = NT().entries.filter(function (e) { return e.st === 'approved' && (allY ? e.date.slice(0, 4) === allY : C.monthOf(e.date) === ym); }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var ent = { name: 'Entries', head: ['Date', 'Type', 'Category', 'Description', 'Paid by', 'Amount (Notes)', 'Bank amount', 'Bank date'], rows: E.map(function (e) { var k = C.kindOf(e); return [{ d: e.date }, k === 'income' ? 'Income' : k === 'expense' ? 'Expense' : 'Self-transfer', C.catOf(e), e.desc, e.mode === 'cash' ? 'Cash' : 'Bank', N2(e.amount), e.link && e.link.bank != null ? N2(e.link.bank) : '', e.link && e.link.date ? { d: e.link.date } : '']; }), w: [12, 14, 20, 40, 10, 16, 14, 12] };
    var L = C.ledger(NT().entries), sheets = [];
    if (allY) {
      var ms = Object.keys(L.months).filter(function (m) { return m.slice(0, 4) === allY; }).sort(), cat = {};
      ms.forEach(function (m) { Object.keys(L.months[m].cats).forEach(function (c) { cat[c] = (cat[c] || 0) + L.months[m].cats[c]; }); });
      sheets.push({ name: 'Monthly summary', head: ['Month', 'Income', 'Expenses', 'Savings', 'Self-transfers (not counted)'], rows: ms.map(function (m) { var M = L.months[m]; return [mlabel(m), N2(M.i), N2(M.e), N2(M.s), N2(M.t)]; }), w: [18, 16, 16, 16, 26] });
      sheets.push({ name: 'Category totals', head: ['Category', 'Expenses'], rows: Object.keys(cat).sort(function (a, b) { return cat[b] - cat[a]; }).map(function (c) { return [c, N2(cat[c])]; }), w: [26, 16] });
    } else {
      var M = L.months[ym] || { i: 0, e: 0, t: 0, s: 0, cats: {}, days: {} };
      sheets.push({ name: 'Summary', head: ['Item', 'Amount'], rows: [['Income', N2(M.i)], ['Expenses', N2(M.e)], ['Savings', N2(M.i - M.e)], ['Self-transfers (not counted)', N2(M.t)]], w: [30, 16] });
      sheets.push({ name: 'Category summary', head: ['Category', 'Expenses', 'Share %'], rows: Object.keys(M.cats).sort(function (a, b) { return M.cats[b] - M.cats[a]; }).map(function (c) { return [c, N2(M.cats[c]), N2(M.e ? M.cats[c] / M.e * 100 : 0)]; }), w: [26, 16, 12] });
      sheets.push({ name: 'Daily summary', head: ['Date', 'Income', 'Expenses'], rows: Object.keys(M.days).sort().map(function (d) { return [{ d: d }, N2(M.days[d].i), N2(M.days[d].e)]; }), w: [14, 16, 16] });
    }
    sheets.push(ent);
    return { name: (allY ? 'Notes-ledger-' + allY : 'Notes-ledger-' + ym), sheets: sheets, csv: sheets.length - 1, title: 'Notes ledger - ' + (allY || mlabel(ym)) };
  }
  function exportAll() {
    var E = NT().entries.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    var sh = { name: 'All Notes entries', head: ['Date', 'Type', 'Category', 'Description', 'Paid by', 'Amount (Notes)', 'Status', 'Bank amount', 'Classification'], rows: E.map(function (e) { var k = C.kindOf(e); return [{ d: e.date }, e.type, e.cat, e.desc, e.mode, N2(e.amount), e.st === 'approved' ? 'Approved' : 'Draft', e.link && e.link.bank != null ? N2(e.link.bank) : '', k === 'transfer' ? 'Self-transfer' : e.cls ? e.cls : '']; }), w: [12, 10, 20, 40, 8, 16, 10, 14, 16] };
    return { name: 'Notes-all-entries-' + today(), sheets: [sh], csv: 0, title: 'All Notes entries' };
  }
  function runExport(kind, ext) {
    var s = st(), d = kind === 'rec' ? exportRec(ui.R) : kind === 'month' ? ledgerSheets(s.m) : kind === 'year' ? ledgerSheets(null, s.y) : exportAll(), ok;
    if (ext === 'csv') ok = dl(d.name + '.csv', 'text/csv;charset=utf-8', csvText(d.sheets[d.csv]));
    else if (ext === 'pdf') ok = dl(d.name + '.pdf', 'application/pdf', C.pdfDoc(C.sheetsToLines(d.title, d.pdf || d.sheets, 'Generated ' + today() + ' · amounts in rupees (Rs.)')));
    else ok = dl(d.name + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xlsx(d.sheets));
    ui.msg = ok ? 'Exported ' + d.name + '.' + ext + '. If nothing downloaded, your browser or app may block downloads. Open the app in Chrome.' : 'Export failed: this browser blocked the download. Open the app in Chrome and try again.';
  }

  /* ---------- Ledger tab (approved entries only) ---------- */
  var PAL = ['#1A5FE0', '#1E8E5A', '#B26A00', '#C0392B', '#7B4FD6', '#0A8FA3', '#8A8F98'];
  function donut(items, total) {
    if (!items.length || !(total > 0)) return '<p class="mu">No expenses yet.</p>';
    var r = 52, c = 2 * Math.PI * r, off = 0, h = '<svg viewBox="0 0 140 140" class="donut" role="img" aria-label="Spending by category"><g transform="rotate(-90 70 70)">';
    items.forEach(function (it, i) { var len = it[1] / total * c; h += '<circle cx="70" cy="70" r="' + r + '" fill="none" stroke="' + PAL[i % PAL.length] + '" stroke-width="22" stroke-dasharray="' + len.toFixed(2) + ' ' + (c - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '"/>'; off += len; });
    return h + '</g><text x="70" y="66" text-anchor="middle" font-size="9" fill="var(--mu)">Expenses</text><text x="70" y="82" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)">' + esc(C.round2(total).toLocaleString('en-IN', { maximumFractionDigits: 0 })) + '</text></svg>';
  }
  function dailyBars(M, ym) {
    var dim = C.lastDay(ym), W = 320, H = 90, g = W / dim, mx = Math.max(1, Math.max.apply(null, Object.keys(M.days).map(function (d) { return M.days[d].e; }).concat([0]))), h = '<svg viewBox="0 0 ' + W + ' ' + (H + 18) + '" class="chart" role="img" aria-label="Daily spending">';
    for (var d = 1; d <= dim; d++) { var key = ym + '-' + (d < 10 ? '0' : '') + d, v = M.days[key] ? M.days[key].e : 0, bh = v / mx * H; h += '<rect x="' + (((d - 1) * g) + 1).toFixed(1) + '" y="' + (H - bh).toFixed(1) + '" width="' + Math.max(1, g - 2).toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="2" fill="var(--ac)"><title>' + d + ': ' + money(v) + '</title></rect>'; if (d === 1 || d % 5 === 0) h += '<text x="' + (((d - 1) * g) + g / 2).toFixed(1) + '" y="' + (H + 13) + '" text-anchor="middle" font-size="9" fill="var(--mu)">' + d + '</text>'; }
    return h + '</svg>';
  }
  function monthBars(L, y) {
    var ms = []; for (var i = 1; i <= 12; i++) ms.push(y + '-' + (i < 10 ? '0' : '') + i);
    var mx = Math.max(1, Math.max.apply(null, ms.map(function (m) { var M = L.months[m]; return M ? Math.max(M.i, M.e) : 0; }))), W = 320, H = 110, g = W / 12, bw = g / 2 - 3, h = '<svg viewBox="0 0 ' + W + ' ' + (H + 18) + '" class="chart" role="img" aria-label="Income and expenses by month">';
    ms.forEach(function (m, i) { var M = L.months[m] || { i: 0, e: 0 }, x = i * g + g / 2, hi = M.i / mx * H, he = M.e / mx * H; h += '<rect x="' + (x - bw - 1) + '" y="' + (H - hi) + '" width="' + bw + '" height="' + hi + '" rx="2" fill="var(--ok)"/><rect x="' + (x + 1) + '" y="' + (H - he) + '" width="' + bw + '" height="' + he + '" rx="2" fill="var(--ac)"/><text x="' + x + '" y="' + (H + 13) + '" text-anchor="middle" font-size="9" fill="var(--mu)">' + MONN[i].slice(0, 1) + '</text>'; });
    return h + '</svg><div class="lg"><span><i style="background:var(--ok)"></i>Income</span><span><i style="background:var(--ac)"></i>Expenses</span></div>';
  }
  function ledgerList() {
    var s = st(), L = listFilter(mEntries(s.m).filter(function (e) { return e.st === 'approved'; })), days = {};
    if (!L.length) return '<p class="mu">No approved entries match.</p>';
    L.forEach(function (e) { (days[e.date] = days[e.date] || []).push(e); });
    return Object.keys(days).sort().reverse().map(function (d) {
      var tot = days[d].reduce(function (a, e) { var k = C.kindOf(e); return a + (k === 'income' ? e.amount : k === 'expense' ? -e.amount : 0); }, 0);
      return '<div class="dayh"><b>' + esc(d) + '</b><span class="mu">' + (tot >= 0 ? '+' : '−') + money(Math.abs(tot)) + '</span></div>' + days[d].map(function (e) { return entryCard(e, null, null); }).join('');
    }).join('');
  }
  function vLedger() {
    var s = st(), n = NT(), L = C.ledger(n.entries), seg = '<div class="seg"><button class="' + (s.led === 'month' ? 'on' : '') + '" data-n="led" data-k="month">Monthly</button><button class="' + (s.led === 'year' ? 'on' : '') + '" data-n="led" data-k="year">Yearly</button></div>';
    var pend = n.entries.filter(function (e) { return e.st !== 'approved'; }).length, note = pend ? '<p class="mu">' + pend + ' draft entr' + (pend === 1 ? 'y is' : 'ies are') + ' not counted until you approve the month in Reconcile.</p>' : '';
    if (s.led === 'year') {
      var y = s.y, ms = Object.keys(L.months).filter(function (m) { return m.slice(0, 4) === y; }).sort(), ti = 0, te = 0, tt = 0, cat = {};
      ms.forEach(function (m) { var M = L.months[m]; ti += M.i; te += M.e; tt += M.t; Object.keys(M.cats).forEach(function (c) { cat[c] = (cat[c] || 0) + M.cats[c]; }); });
      var ys = {}; ys[y] = 1; Object.keys(L.months).forEach(function (m) { ys[m.slice(0, 4)] = 1; });
      var ce = Object.keys(cat).sort(function (a, b) { return cat[b] - cat[a]; }), mx = ce.length ? cat[ce[0]] : 1;
      return seg + '<div class="card"><div class="row" style="border:0;padding:0"><h2 class="g" style="margin:0">Year</h2><select data-n="yy">' + Object.keys(ys).sort().map(function (x) { return '<option' + (x === y ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></div>' + note +
        '<div class="kp" style="margin-top:12px"><div class="c"><b>' + money(ti) + '</b><span>Income</span></div><div><b>' + money(te) + '</b><span>Expenses</span></div><div><b>' + money(ti - te) + '</b><span>Savings</span></div><div><b>' + (ti > 0 ? Math.round((ti - te) / ti * 100) + '%' : '—') + '</b><span>Savings rate</span></div></div>' + monthBars(L, y) + '</div>' +
        '<div class="card"><h2>Month by month</h2><div class="tw"><table><tr><th>Month</th><th class="r">Income</th><th class="r">Expenses</th><th class="r">Savings</th></tr>' + (ms.length ? ms.map(function (m) { var M = L.months[m]; return '<tr><td>' + esc(mlabel(m)) + '</td><td class="r">' + money(M.i) + '</td><td class="r">' + money(M.e) + '</td><td class="r">' + money(M.s) + '</td></tr>'; }).join('') : '<tr><td colspan="4" class="mu">No approved months in ' + esc(y) + ' yet.</td></tr>') + '</table></div></div>' +
        '<div class="card"><h2>Expenses by category</h2>' + (ce.length ? ce.map(function (c) { return '<div style="margin:10px 0"><div class="row" style="border:0;padding:0"><span class="g">' + esc(c) + '</span><b>' + money(cat[c]) + '</b></div><div class="bar"><i style="width:' + cat[c] / mx * 100 + '%"></i></div></div>'; }).join('') : '<p class="mu">No approved expenses yet.</p>') + '</div>' + exportCard('year');
    }
    var ym = s.m, M = L.months[ym] || { i: 0, e: 0, t: 0, s: 0, cats: {}, days: {}, n: 0 }, A = C.analytics(n.entries, ym), B = C.balances(n.entries, n.open, ym);
    var items = Object.keys(M.cats).sort(function (a, b) { return M.cats[b] - M.cats[a]; }).map(function (c) { return [c, M.cats[c]]; }), top = items.slice(0, 6), rest = items.slice(6).reduce(function (a, x) { return a + x[1]; }, 0); if (rest > 0) top.push(['Other categories', rest]);
    var hero = '<div class="hero"><small>' + esc(mlabel(ym)) + (monthState(ym) === 'approved' ? ' · approved' : ' · ' + STL[monthState(ym)].toLowerCase()) + '</small><b>' + money(M.i - M.e) + '</b><span>Savings this month (income − expenses)' + (A.rate != null ? ' · ' + A.rate + '% of income' : '') + '</span></div>';
    var kp = '<div class="g3"><div class="card"><span class="gr">' + ic('in') + '</span><small>Income</small><b class="gr">' + money(M.i) + '</b></div><div class="card"><span style="color:var(--dg)">' + ic('out') + '</span><small>Expenses</small><b>' + money(M.e) + '</b></div><div class="card"><span class="bl">' + ic('swap') + '</span><small>Transfers (not counted)</small><b class="bl">' + money(M.t) + '</b></div></div>';
    var bal = B ? '<div class="card"><h2>Opening and closing balance</h2><div class="tw"><table><tr><th></th><th class="r">Cash</th><th class="r">Bank</th><th class="r">Total</th></tr><tr><td>Opening</td><td class="r">' + money(B.open.cash) + '</td><td class="r">' + money(B.open.bank) + '</td><td class="r">' + money(B.open.total) + '</td></tr><tr><td><b>Closing</b></td><td class="r"><b>' + money(B.close.cash) + '</b></td><td class="r"><b>' + money(B.close.bank) + '</b></td><td class="r"><b>' + money(B.close.total) + '</b></td></tr></table></div><p class="mu">From your opening balance plus approved Notes entries.</p></div>' : '<div class="card"><h2>Opening and closing balance</h2><p class="mu">' + (n.open && n.open.month > ym ? 'Your opening balance starts in ' + esc(mlabel(n.open.month)) + '.' : 'Set your opening cash and bank balance under Rules to see opening and closing balances.') + '</p></div>';
    var goal = n.goal > 0 ? (function () { var tot = 0; Object.keys(L.months).sort().forEach(function (m) { tot += L.months[m].s; }); var p = Math.max(0, Math.min(100, tot / n.goal * 100)); return '<div class="card"><h2>Savings goal</h2><div class="row" style="border:0;padding:0"><span class="g">Saved from approved Notes</span><b>' + money(tot) + ' of ' + money(n.goal) + '</b></div><div class="bar"><i style="width:' + p + '%;background:var(--ok)"></i></div></div>'; })() : '';
    var an = A.count ? '<div class="card"><h2>Analytics</h2><div class="kp"><div><b>' + money(A.avgDaily) + '</b><span>Average spend per day</span></div><div><b>' + esc(A.topCat || '—') + '</b><span>Top category' + (A.topCat ? ' (' + money(A.topCatAmt) + ')' : '') + '</span></div><div><b>' + (A.biggest ? money(A.biggest.amount) : '—') + '</b><span>Biggest expense' + (A.biggest ? ': ' + esc((A.biggest.desc || '').slice(0, 24)) : '') + '</span></div><div><b>' + (A.expChange == null ? '—' : (A.expChange > 0 ? '+' : '') + A.expChange + '%') + '</b><span>Expenses vs last month</span></div></div></div>' : '';
    var dcard = '<div class="card"><h2>Spending by category</h2><div class="dn">' + donut(top, M.e) + '<div class="g">' + (top.length ? top.map(function (it, i) { return '<div class="row" style="border:0;padding:4px 0;flex-wrap:nowrap"><i class="dot" style="background:' + PAL[i % PAL.length] + '"></i><span class="g ds1">' + esc(it[0]) + '</span><b>' + money(it[1]) + '</b></div>'; }).join('') : '') + '</div></div></div><div class="card"><h2>Daily spending</h2>' + dailyBars(M, ym) + '</div>';
    return seg + hero + note + kp + bal + goal + an + dcard + '<div class="card"><h2>Daily transactions</h2>' + filterBar() + '<div id="ntres">' + ledgerList() + '</div></div>' + exportCard('month');
  }

  /* ---------- Rules and settings ---------- */
  function vSettings() {
    var n = NT(), o = n.opts, op = n.open || { month: st().m, cash: '', bank: '' };
    return '<div class="card"><h2>Matching tolerance</h2><p class="mu">How closely a Notes entry has to agree with a bank row to be treated as the same transaction. Example: with ₹0.50, ₹320 in your Notes matches ₹320.40 in the bank. Your Notes amount is always the one kept.</p><div class="fg"><label>Amount difference allowed (₹)<input id="so-tol" type="number" min="0" max="500" step="0.01" inputmode="decimal" value="' + o.tol + '"></label><label>Or percent of amount<input id="so-pct" type="number" min="0" max="10" step="0.1" inputmode="decimal" value="' + o.pct + '"></label><label>Date difference allowed (days)<input id="so-days" type="number" min="0" max="15" step="1" inputmode="numeric" value="' + o.days + '"></label><label>Month-end reminder<select id="so-rem"><option value="1"' + (o.remind ? ' selected' : '') + '>On</option><option value="0"' + (o.remind ? '' : ' selected') + '>Off</option></select></label></div><div class="bt"><button class="pri" data-n="saveopts">Save</button></div></div>' +
      '<div class="card"><h2>My classification rules</h2><p class="mu">Self-transfers are never classified automatically. When you confirm one, the choice is remembered here and applied next time. You can delete any rule.</p>' + (n.rules.length ? n.rules.map(function (r) { return '<div class="row"><div class="g"><b>' + esc(r.name) + '</b><div class="mu">' + (r.re ? 'Description matches “' + esc(r.re) + '”' : 'Description contains “' + esc(r.key) + '”') + (r.amt ? ' · about ' + money(r.amt) : '') + ' · ' + (r.cls === 'TRANSFER' ? 'self-transfer, not counted' : r.cls === 'INCOME' ? 'income' : 'expense') + (r.cat ? ' · ' + esc(r.cat) : '') + (r.src ? ' · ' + esc(r.src) : '') + '</div></div><button class="dg" data-n="delrule" data-k="' + esc(r.id) + '">Delete</button></div>'; }).join('') : '<p class="mu">No rules yet.</p>') + '</div>' +
      '<div class="card"><h2>Opening balance and savings goal</h2><p class="mu">Enter what you had in cash and in the bank at the start of the first month you track. Later months roll forward from approved entries.</p><div class="fg"><label>Starting month<input id="so-om" type="month" value="' + esc(op.month) + '"></label><label>Cash in hand (₹)<input id="so-oc" type="number" step="any" inputmode="decimal" value="' + (n.open ? n.open.cash : '') + '"></label><label>Bank balance (₹)<input id="so-ob" type="number" step="any" inputmode="decimal" value="' + (n.open ? n.open.bank : '') + '"></label><label>Savings goal (₹, optional)<input id="so-goal" type="number" min="0" step="any" inputmode="decimal" value="' + (n.goal || '') + '"></label></div><div class="bt"><button class="pri" data-n="saveopen">Save</button>' + (n.open ? '<button data-n="clearopen">Clear opening balance</button>' : '') + '</div></div>' +
      exportCard('all').replace('<h2>Download</h2>', '<h2>Download all Notes</h2>') +
      (n.log.length ? '<details class="card"><summary><h2>Recent activity</h2><span class="n">' + Math.min(n.log.length, 30) + '</span></summary>' + n.log.slice(0, 30).map(function (l) { return '<div class="ds">' + esc(new Date(l.at).toLocaleString()) + ' — ' + esc(l.msg) + '</div>'; }).join('') + '</details>' : '');
  }

  /* ---------- main view ---------- */
  function view(E) {
    var s = st(), R = recon(E, s.m); ui.R = R;
    var body = s.sub === 'rec' ? vRec(R) : s.sub === 'led' ? vLedger() : s.sub === 'set' ? vSettings() : s.sub === 'daily' ? PFTDailyUI.vDaily(HH) : s.sub === 'review' ? PFTDailyUI.vReview(HH, R) : s.sub === 'rep' ? PFTDailyUI.vReports(HH) : vEntries(R);
    return monthBarOrNot(s) + subSeg() + body + '<datalist id="ne-cats">' + cats().map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist>';
  }
  function monthBarOrNot(s) { return s.sub === 'set' || s.sub === 'daily' || s.sub === 'rep' || (s.sub === 'led' && s.led === 'year') ? '' : monthBar(); }

  function homeCard() {
    var n = NT(), ym = thisMonth(), L = C.ledger(n.entries), M = L.months[ym] || { i: 0, e: 0, s: 0, n: 0 }, pend = mEntries(ym).filter(function (e) { return e.st !== 'approved'; }).length;
    if (!n.entries.length) return '<div class="card"><h2>Monthly Notes</h2><p class="mu">Keep your own monthly Notes as the final record and use your bank statements only to check them.</p><button class="pri" data-a="tab" data-k="notes">Open Notes</button></div>';
    return '<div class="card"><div class="row" style="border:0;padding:0"><h2 class="g" style="margin:0">Notes ledger · ' + esc(mlabel(ym)) + '</h2><button data-a="tab" data-k="notes">Open</button></div><div class="kp" style="margin-top:10px"><div class="c"><b>' + money(M.i) + '</b><span>Income (approved)</span></div><div><b>' + money(M.e) + '</b><span>Expenses (approved)</span></div></div><p class="mu" style="margin:0">' + (pend ? pend + ' entr' + (pend === 1 ? 'y' : 'ies') + ' waiting for approval.' : M.n ? 'All entries this month are approved.' : 'No entries for this month yet.') + '</p></div>';
  }
  function reminder() {
    var n = NT(); if (!n.opts.remind || !n.entries.length) return null;
    var t = today(), ym = t.slice(0, 7), day = +t.slice(8), prev = shift(ym, -1), ps = monthState(prev), cs = monthState(ym);
    if ((ps === 'draft' || ps === 'partial') && day >= 2) return { key: 'pft_nt_' + prev, title: 'Approve last month’s Notes', body: mlabel(prev) + ' has Notes that are not approved yet. Compare them with your bank statement and approve.' };
    if ((cs === 'draft' || cs === 'partial') && day >= 25) return { key: 'pft_nt_' + ym, title: 'Month-end: check your Notes', body: 'Compare ' + mlabel(ym) + ' Notes with your bank statement and approve the month.' };
    return null;
  }
  function banner() { var r = reminder(); return r ? '<div class="msg warn"><b>' + esc(r.title) + '.</b> ' + esc(r.body) + ' <button data-a="tab" data-k="notes" style="margin-left:6px">Open Notes</button></div>' : ''; }
  function notify() { var r = reminder(); if (r && typeof once === 'function' && 'Notification' in window && Notification.permission === 'granted' && once(r.key)) window.notify(r.title, r.body, 'notes'); }

  /* ---------- actions ---------- */
  function findE(id) { return NT().entries.find(function (e) { return e.id === id; }); }
  function validateForm() {
    var d = val('ne-date'), a = parseFloat(val('ne-amt'));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !C.validDate(+d.slice(0, 4), +d.slice(5, 7), +d.slice(8, 10))) return { er: 'Enter a valid date.' };
    if (!(a > 0) || !isFinite(a) || a >= 1e11) return { er: 'Enter an amount greater than zero.' };
    return { e: { date: d, type: val('ne-type') === 'income' ? 'income' : 'expense', amount: a, desc: val('ne-desc'), cat: val('ne-cat'), mode: val('ne-mode') === 'cash' ? 'cash' : 'bank' } };
  }
  function persistNow() { if (!save()) { ui.msg = 'Browser storage is full. Download a backup now.'; } }
  function toTrash(id, why) { var n = NT(), i = n.entries.findIndex(function (e) { return e.id === id; }); if (i < 0) return; var e = n.entries.splice(i, 1)[0]; e.deletedAt = Date.now(); delete e.link; n.trash.unshift(e); n.trash = n.trash.slice(0, 2000); log(why + ': ' + (e.desc || 'entry') + ' ' + e.amount); }

  function act(a, k, el) {
    var s = st(), n = NT(), e, i;
    ui.msg = '';
    switch (a) {
      case 'sub': s.sub = k; break;
      case 'pm': s.m = shift(s.m, -1); s.y = s.m.slice(0, 4); s.edit = null; s.imp = null; break;
      case 'nm': s.m = shift(s.m, 1); s.y = s.m.slice(0, 4); s.edit = null; s.imp = null; break;
      case 'led': s.led = k; break;
      case 'more': s.lim += 120; break;
      case 'trtoggle': s.tr = !s.tr; return;
      case 'adde': { var f = validateForm(); if (f.er) { ui.msg = f.er; break; } e = C.mkEntry(Object.assign({ src: 'manual' }, f.e)); var dup = n.entries.some(function (x) { return C.dupKey(x) === C.dupKey(e); });
        if (dup) { ui.pendAdd = e; ask('An identical entry already exists (same date, type, amount and description). Add it again anyway?', 'n:addanyway', '', 'Add anyway', false); break; }
        n.entries.push(e); s.m = C.monthOf(e.date); log('Added: ' + e.desc + ' ' + e.amount); ui.msg = 'Entry added to ' + mlabel(s.m) + '.'; break; }
      case 'edit': s.edit = k; break;
      case 'cancele': s.edit = null; break;
      case 'savee': { var f2 = validateForm(); if (f2.er) { ui.msg = f2.er; break; } e = findE(k); if (!e || e.st === 'approved') break; Object.assign(e, f2.e); e.amount = C.round2(e.amount); delete e.guess; delete e.assumedYear; delete e.link; delete e.no; s.edit = null; log('Edited: ' + e.desc + ' ' + e.amount); s.m = C.monthOf(e.date); break; }
      case 'del': e = findE(k); if (e) ask('Move “' + (e.desc || 'this entry') + '” (' + money(e.amount) + ') to Deleted entries? You can restore it later.', 'n:del', k, 'Delete', true); break;
      case 'restore': { i = n.trash.findIndex(function (x) { return x.id === k; }); if (i >= 0) { e = n.trash.splice(i, 1)[0]; delete e.deletedAt; e.st = 'draft'; if (n.entries.some(function (x) { return x.id === e.id; })) e.id = 'n_' + Math.random().toString(36).slice(2, 9); n.entries.push(e); log('Restored: ' + e.desc); ui.msg = 'Entry restored as a draft.'; } break; }
      case 'purge': ask('Remove this deleted entry for good? This cannot be undone.', 'n:purge', k, 'Remove', true); break;
      case 'prev': return preview();
      case 'impno': s.imp = null; break;
      case 'impgo': return importGo();
      case 'cf': e = findE(k); if (e && e.st !== 'approved') { e.link = { tx: el.dataset.t }; e.no = (e.no || []).filter(function (t) { return t !== el.dataset.t; }); log('Confirmed bank match for ' + (e.desc || 'entry')); } break;
      case 'rj': e = findE(k); if (e && e.st !== 'approved') { e.no = (e.no || []).concat(el.dataset.t).slice(-30); if (e.link && e.link.tx === el.dataset.t) delete e.link; } break;
      case 'unlink': e = findE(k); if (e && e.st !== 'approved') { var row = ui.R.rows.find(function (r) { return r.e.id === k; }); if (row && row.tx) e.no = (e.no || []).concat(row.tx.id).slice(-30); delete e.link; log('Unlinked ' + (e.desc || 'entry')); } break;
      case 'manlink': { e = findE(k); var sel = $id('ln-' + k); if (e && sel && sel.value) { e.link = { tx: sel.value }; log('Linked ' + (e.desc || 'entry') + ' to a bank row'); } else ui.msg = 'Choose a bank row first.'; break; }
      case 'selfapply': { e = findE(k); var cls = val('sc-' + k), cat = val('sk-' + k); if (!e) break; if (!cls) { ui.msg = 'Choose how to treat it first: Expense, Income or Self-transfer.'; break; }
        e.cls = cls; if (cls !== 'TRANSFER' && cat) e.cat = cat.slice(0, 30);
        if ($id('sr-' + k) && $id('sr-' + k).checked) { var rule = C.ruleFromEntry(e, cls, cls === 'TRANSFER' ? '' : cat); if (rule && !n.rules.some(function (r) { return !r.re && r.key === rule.key && r.amt === rule.amt && r.dir === rule.dir; })) { n.rules.push(rule); ui.msg = 'Saved. Remembered as a rule (see Rules).'; } }
        log('Classified ' + (e.desc || 'entry') + ' as ' + cls); break; }
      case 'dupkeep': ['k', 't'].forEach(function (x) { var q = findE(x === 'k' ? k : el.dataset.t); if (q) q.dupOk = 1; }); break;
      case 'dupdel': e = findE(k); if (e) ask('Move this duplicate Notes entry to Deleted entries? You can restore it later.', 'n:del', k, 'Move to Deleted', true); break;
      case 'legkeep': ['k', 't'].forEach(function (x) { var q = findE(x === 'k' ? k : el.dataset.t); if (q) q.legOk = 1; }); break;
      case 'legfix': ['k', 't'].forEach(function (x) { var q = findE(x === 'k' ? k : el.dataset.t); if (q) q.cls = 'TRANSFER'; }); log('Marked two Notes entries as a self-transfer'); break;
      case 'addbank': { var b = ui.R.byId[k]; if (b) { e = C.mkEntry({ date: b.date, type: b.debit > 0 ? 'expense' : 'income', amount: b.debit || b.credit, desc: b.desc.slice(0, 120), src: 'bank' }); e.link = { tx: b.id }; n.entries.push(e); log('Added from bank row (you chose): ' + e.desc); ui.msg = 'Added to your Notes as a draft because you chose to. It is linked to that bank row.'; } break; }
      case 'ignbank': n.ignore[k] = 1; break;
      case 'approve': { var cnt = mEntries(s.m).filter(function (x) { return x.st !== 'approved'; }).length, S0 = ui.R.sum; ask('Approve ' + cnt + ' Notes entries for ' + mlabel(s.m) + '? ' + S0.matched + ' match the bank; ' + S0.none + ' are not in the bank statement and will be kept as you wrote them. Nothing is added from the bank.', 'n:approve', '', 'Approve', false); break; }
      case 'reopen': ask('Reopen ' + mlabel(s.m) + '? Entries become drafts again and stop counting in the Ledger until you approve the month again. Nothing is deleted.', 'n:reopen', '', 'Reopen', false); break;
      case 'ft': s.ft = el.value; s.lim = 120; break; case 'fc': s.fc = el.value; s.lim = 120; break; case 'fm': s.fm = el.value; s.lim = 120; break;
      case 'msel': s.m = s.m.slice(0, 4) + '-' + ('0' + el.value).slice(-2); s.y = s.m.slice(0, 4); s.edit = null; s.imp = null; break;
      case 'ysel': s.m = el.value + s.m.slice(4); s.y = el.value; s.edit = null; s.imp = null; break;
      case 'yy': s.y = el.value; break;
      case 'saveopts': { var tol = parseFloat(val('so-tol')), pct = parseFloat(val('so-pct') || '0'), dd = parseInt(val('so-days'), 10);
        if (!(tol >= 0 && tol <= 500) || !(pct >= 0 && pct <= 10) || !(dd >= 0 && dd <= 15)) { ui.msg = 'Use an amount difference of 0–500, a percent of 0–10 and 0–15 days.'; break; }
        n.opts = { tol: C.round2(tol), pct: pct, days: dd, remind: val('so-rem') !== '0' }; ui.msg = 'Matching settings saved.'; log('Changed matching settings'); break; }
      case 'delrule': i = n.rules.findIndex(function (r) { return r.id === k; }); if (i >= 0) ask('Delete the rule “' + n.rules[i].name + '”? Matching entries will ask you again.', 'n:delrule', k, 'Delete', true); break;
      case 'saveopen': { var om = val('so-om'), oc = parseFloat(val('so-oc') || '0'), ob = parseFloat(val('so-ob') || '0'), goal = parseFloat(val('so-goal') || '0');
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(om)) { ui.msg = 'Choose the starting month.'; break; } if (!isFinite(oc) || !isFinite(ob) || !(goal >= 0)) { ui.msg = 'Enter valid numbers.'; break; }
        n.open = { month: om, cash: C.round2(oc), bank: C.round2(ob) }; n.goal = goal > 0 ? C.round2(goal) : 0; ui.msg = 'Saved.'; log('Saved opening balance'); break; }
      case 'clearopen': ask('Clear the opening balance and savings goal?', 'n:clearopen', '', 'Clear', true); break;
      case 'exp': { var p = k.split(':'); runExport(p[0], p[1]); break; }
      default: if (a.slice(0, 2) === 'd_' && window.PFTDailyUI) PFTDailyUI.act(a.slice(2), k, el, HH);
    }
    persistNow(); render();
  }
  function confirm(a, k) {
    var s = st(), n = NT(), e;
    switch (a) {
      case 'addanyway': if (ui.pendAdd) { n.entries.push(ui.pendAdd); log('Added (duplicate confirmed): ' + ui.pendAdd.desc); s.m = C.monthOf(ui.pendAdd.date); ui.msg = 'Entry added.'; ui.pendAdd = null; } break;
      case 'del': toTrash(k, 'Deleted'); ui.msg = 'Moved to Deleted entries. You can restore it there.'; break;
      case 'purge': n.trash = n.trash.filter(function (x) { return x.id !== k; }); log('Removed a deleted entry for good'); break;
      case 'delrule': n.rules = n.rules.filter(function (r) { return r.id !== k; }); break;
      case 'clearopen': n.open = null; n.goal = 0; break;
      case 'd_reopen1': case 'd_approveall': PFTDailyUI.confirm(a, k, HH); break;
      case 'reopen': mEntries(s.m).forEach(function (x) { if (x.st === 'approved') { x.st = 'draft'; if (x.link) delete x.link.bank; PFTDaily.audit(x, 'reopened', 'Month reopened', Date.now()); } }); log('Reopened ' + s.m); ui.msg = 'Month reopened.'; break;
      case 'approve': {
        var R = recon(ui.E, s.m), block = R.sum.review + R.sum.selfAsk + R.dups.length + R.legs.length; if (block) { ui.msg = 'Some items still need your confirmation.'; break; }
        var c = 0; R.rows.forEach(function (r) { e = r.e; if (e.st === 'approved') return;
          if (r.cls && !e.cls) { e.cls = r.cls; if (r.cat && !e.cat) e.cat = r.cat; } else if (r.cls && e.cls && r.cat && !e.cat) e.cat = r.cat;
          if (r.st === 'matched' && r.tx) e.link = { tx: r.tx.id, bank: C.round2(r.bankAmount), date: r.tx.date, desc: r.tx.desc.slice(0, 120) };
          e.st = 'approved'; delete e.guess; PFTDaily.audit(e, 'approved', 'Approved with the month', Date.now()); c++; });
        log('Approved ' + s.m + ' (' + c + ' entries)'); ui.msg = mlabel(s.m) + ' approved: ' + c + ' entries are now in your Ledger.'; s.sub = 'led'; s.led = 'month'; break; }
    }
    persistNow(); render();
  }

  async function preview() {
    var s = st(), text = val('nt-txt'), f = $id('nt-file') && $id('nt-file').files[0], name = '';
    s.dt = val('nt-dt') === 'income' ? 'income' : 'expense';
    try {
      if (f) { name = f.name; if (/\.xlsx$/i.test(f.name)) text = await xlsxToCsv(await f.arrayBuffer()); else if (/\.xls$/i.test(f.name)) { ui.msg = 'Old .xls files are not supported. Save it as .xlsx or CSV first.'; return render(); } else if (/\.(txt|csv|tsv)$/i.test(f.name) || /^text\//.test(f.type)) text = await f.text(); else { ui.msg = 'Choose a .txt, .csv, .tsv or .xlsx file.'; return render(); } }
    } catch (er) { ui.msg = 'Could not read ' + (name || 'the file') + ': ' + String(er && er.message || er).slice(0, 120); return render(); }
    if (!text) { ui.msg = 'Paste your Notes or choose a file first.'; return render(); }
    if (text.length > 2e6) { ui.msg = 'That is too large for Notes import.'; return render(); }
    var r = C.parseNotes(text, { month: s.m, defaultType: s.dt, src: 'import' }), d = C.dedupeImport(NT().entries.concat(NT().trash.filter(function () { return false; })), r.entries);
    s.imp = { name: name, add: d.add, skipped: d.skipped, issues: r.issues };
    if (!r.entries.length && !r.issues.length) ui.msg = 'Nothing readable was found in that text.';
    render();
  }
  function importGo() {
    var s = st(), p = s.imp; if (!p) return;
    var n = NT(), have = {}, c = 0, last = ''; n.entries.forEach(function (e) { have[e.id] = 1; });
    p.add.forEach(function (x) { var e = x.e; while (have[e.id]) e.id = 'n_' + Math.random().toString(36).slice(2, 9); have[e.id] = 1; n.entries.push(e); c++; last = e.date; });
    log('Imported ' + c + ' Notes entries' + (p.name ? ' from ' + p.name : '') + (p.skipped.length ? ' (' + p.skipped.length + ' duplicates skipped)' : ''));
    ui.msg = c + ' entr' + (c === 1 ? 'y' : 'ies') + ' added as drafts' + (p.skipped.length ? '; ' + p.skipped.length + ' exact duplicates skipped' : '') + '. Next: Reconcile with your bank statement.'; s.imp = null;
    persistNow(); render();
  }

  /* ---------- wiring ---------- */
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-n]'); if (!b || b.tagName === 'SELECT' || b.tagName === 'INPUT') return;
    if (b.dataset.n === 'trtoggle') { st().tr = !st().tr; return; }
    ev.preventDefault(); act(b.dataset.n, b.dataset.k, b);
  });
  document.addEventListener('change', function (ev) { var t = ev.target; if (t.dataset && t.dataset.n && (t.tagName === 'SELECT' || t.tagName === 'INPUT')) act(t.dataset.n, t.dataset.k, t); });
  document.addEventListener('input', function (ev) { var t = ev.target; if (t.id === 'nt-q') { st().q = t.value; st().lim = 120; var box = $id('ntres'); if (box) box.innerHTML = st().sub === 'led' ? ledgerList() : entriesList(ui.R); } });

  var HH = { NT: NT, today: today, money: money, st: st, mAll: mAll, mEntries: mEntries, recon: recon, log: log, findE: findE, mlabel: mlabel };
  function todayCard() { return PFTDailyUI.todayCard(HH); }

  window.PFTNotesUI = { _H: function () { return HH; }, todayCard: todayCard, fix: fix, view: view, homeCard: homeCard, banner: banner, notify: notify, confirm: confirm, _recon: recon, _bankRows: bankRows, _exportRec: exportRec, _ledgerSheets: ledgerSheets };
})();
