/* Personal Finance Tracker 1.3.5 - Daily Entry, monthly Review and period Reports screens (UI).
 * Loaded after notes-ui.js, which hands over a small helper object H (see PFTNotesUI). Uses app globals (ui, esc, ic, ask) at call time.
 * Rules kept from earlier versions: entries stay Pending until approved; only Approved entries count anywhere; bank statements are never read here. */
(function () {
  'use strict';
  var C = window.PFTNotesCore, D = window.PFTDaily;
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dl(d, withDow) { var t = new Date(Date.parse(d + 'T00:00:00Z')); return (withDow === false ? '' : DOW[t.getUTCDay()] + ', ') + t.getUTCDate() + ' ' + MON[t.getUTCMonth()] + ' ' + t.getUTCFullYear(); }
  function S2(H) { if (!ui.dl) ui.dl = { d: '', rd: '', rk: 'day', q: '', from: '', to: '', stat: '', typ: '', cat: '', lim: 15, edit: null, type: 'expense' }; if (!ui.dl.d) ui.dl.d = H.today(); if (!ui.dl.rd) ui.dl.rd = H.today(); return ui.dl; }
  var KIND = { income: 'INCOME', expense: 'EXPENSE', transfer: 'SELF' };
  var $id = function (i) { return document.getElementById(i); }, val = function (i) { var el = $id(i); return el ? String(el.value).trim() : ''; };
  function stag(e) { var s = D.statusOf(e); return s === 'approved' ? '<span class="tag INCOME">Approved</span>' : s === 'rejected' ? '<span class="tag EXPENSE">Rejected</span>' : '<span class="tag warn">Pending</span>'; }

  /* ---------- shared pieces ---------- */
  function tiles(T, H, labels) {
    return '<div class="g3"><div class="card"><span class="gr">' + ic('in') + '</span><small>' + labels[0] + '</small><b class="gr" data-t="inc">' + H.money(T.i) + '</b></div>' +
      '<div class="card"><span style="color:var(--dg)">' + ic('out') + '</span><small>' + labels[1] + '</small><b data-t="exp">' + H.money(T.e) + '</b></div>' +
      '<div class="card"><span class="bl">' + ic('bank') + '</span><small>' + labels[2] + '</small><b class="bl" data-t="bal">' + H.money(T.bal) + '</b></div></div>';
  }
  function dcard(e, H, s) {
    var k = C.kindOf(e), cl = KIND[k], st = D.statusOf(e), sg = k === 'income' ? '+' : k === 'expense' ? '−' : '';
    if (s.edit === e.id) return editForm(e, H);
    var btn = st === 'pending' ? '<button data-n="d_edit" data-k="' + esc(e.id) + '">Edit</button><button class="dg" data-n="del" data-k="' + esc(e.id) + '">Delete</button>'
      : st === 'approved' ? '<button data-n="d_reopen1" data-k="' + esc(e.id) + '">Reopen to correct</button>'
      : '<button data-n="d_reopen1" data-k="' + esc(e.id) + '">Reopen</button><button class="dg" data-n="del" data-k="' + esc(e.id) + '">Delete</button>';
    return '<div class="tc nt" data-e="' + esc(e.id) + '"><span class="ci ' + cl + '">' + ic(k === 'income' ? 'in' : k === 'expense' ? 'out' : 'swap') + '</span><div class="g"><b class="ds1">' + esc(e.desc || '(no description)') + '</b><div class="mu">' + esc(e.cat || (k === 'income' ? 'Income' : 'No category')) + ' · ' + (e.mode === 'cash' ? 'Cash' : 'Bank / UPI') + '</div>' + stag(e) + (e.rejWhy ? '<span class="mu"> ' + esc(e.rejWhy) + '</span>' : '') + '</div><div class="am ' + cl + '">' + sg + H.money(e.amount) + '</div><div class="bt" style="flex-basis:100%;margin:0">' + btn + '</div>' + auditHtml(e) + '</div>';
  }
  function auditHtml(e) {
    if (!e.aud || !e.aud.length) return '';
    return '<details style="flex-basis:100%"><summary class="mu">History (' + e.aud.length + ')</summary>' + e.aud.slice().reverse().map(function (a) { return '<div class="ds">' + esc(new Date(a.at).toLocaleString()) + ' — ' + esc(a.msg) + '</div>'; }).join('') + '</details>';
  }
  function editForm(e, H) {
    return '<div class="card"><h2>Edit entry</h2><div class="fg"><label>Date<input id="de-e-date" type="date" value="' + esc(e.date) + '"></label>' +
      '<label>Type<select id="de-e-type"><option value="expense"' + (e.type === 'income' ? '' : ' selected') + '>Expense</option><option value="income"' + (e.type === 'income' ? ' selected' : '') + '>Income</option></select></label>' +
      '<label>Amount (₹)<input id="de-e-amt" type="number" min="0" step="any" inputmode="decimal" value="' + e.amount + '"></label>' +
      '<label>Paid / received by<select id="de-e-mode"><option value="bank"' + (e.mode === 'cash' ? '' : ' selected') + '>Bank / UPI</option><option value="cash"' + (e.mode === 'cash' ? ' selected' : '') + '>Cash</option></select></label></div>' +
      '<label class="fl" style="margin-top:10px">Description<input id="de-e-desc" maxlength="200" value="' + esc(e.desc) + '"></label>' +
      '<label class="fl" style="margin-top:10px">Category (optional)<input id="de-e-cat" maxlength="30" list="ne-cats" value="' + esc(e.cat) + '"></label>' +
      '<div class="bt"><button class="pri" data-n="d_save" data-k="' + esc(e.id) + '">Save changes</button><button data-n="d_cancel">Cancel</button></div></div>';
  }
  function list(entries, H, s, empty) {
    if (!entries.length) return '<p class="mu">' + empty + '</p>';
    return entries.slice().sort(function (a, b) { return a.id < b.id ? -1 : 1; }).map(function (e) { return dcard(e, H, s); }).join('');
  }

  /* ---------- Daily tab ---------- */
  function addForm(H, s) {
    var inc = s.type === 'income';
    return '<div class="card"><h2>Add to ' + esc(dl(s.d)) + '</h2><div class="seg" role="group" aria-label="Entry type"><button class="' + (inc ? '' : 'on') + '" data-n="d_type" data-k="expense">Expense</button><button class="' + (inc ? 'on' : '') + '" data-n="d_type" data-k="income">Income</button></div>' +
      '<div class="fg"><label>Amount (₹)<input id="de-amt" type="number" min="0" step="any" inputmode="decimal" placeholder="e.g. 320"></label>' +
      '<label>Paid / received by<select id="de-mode"><option value="bank">Bank / UPI</option><option value="cash">Cash</option></select></label></div>' +
      '<label class="fl" style="margin-top:10px">Description<input id="de-desc" maxlength="200" placeholder="' + (inc ? 'e.g. Salary' : 'e.g. Swiggy dinner') + '"></label>' +
      '<label class="fl" style="margin-top:10px">Category (optional)<input id="de-cat" maxlength="30" list="ne-cats" placeholder="e.g. ' + (inc ? 'Salary' : 'Food & Dining') + '"></label>' +
      '<div class="bt"><button class="pri" data-n="d_add">Add ' + (inc ? 'income' : 'expense') + '</button></div><p class="mu" style="margin:8px 0 0">New entries stay Pending until you approve the month. Only approved entries count in Home, Ledger and Reports.</p></div>';
  }
  function daySection(title, date, H, s) {
    var n = H.NT(), all = n.entries.filter(function (e) { return e.date === date; }), T = D.dayTotals(n.entries, date, 'entered'), A = D.dayTotals(n.entries, date, 'approved'), c = D.counts(all);
    return '<div class="card" data-day="' + esc(date) + '"><h2>' + esc(title) + '</h2>' + tiles(T, H, ['Daily income', 'Daily expense', 'Daily balance']) +
      '<p class="mu" style="margin:0 0 10px">' + c.pending + ' pending · ' + c.approved + ' approved' + (c.rejected ? ' · ' + c.rejected + ' rejected' : '') + '. Totals include pending entries; counted so far (approved): in ' + H.money(A.i) + ', out ' + H.money(A.e) + '.</p>' +
      list(all, H, s, 'No entries for this day yet.') + '</div>';
  }
  function histFilters(H, s) {
    var cl = {}; H.NT().entries.forEach(function (e) { if (e.cat) cl[e.cat] = 1; });
    var opt = function (v, l, cur) { return '<option value="' + v + '"' + (cur === v ? ' selected' : '') + '>' + l + '</option>'; };
    return '<div class="fg" style="margin:0 0 10px"><label>From<input type="date" data-n="d_from" value="' + esc(s.from) + '"></label><label>To<input type="date" data-n="d_to" value="' + esc(s.to) + '"></label>' +
      '<label>Search<input id="dl-q" type="search" value="' + esc(s.q) + '" placeholder="Description, category, amount"></label>' +
      '<label>Status<select data-n="d_stat">' + opt('', 'All', s.stat) + opt('pending', 'Pending', s.stat) + opt('approved', 'Approved', s.stat) + opt('rejected', 'Rejected', s.stat) + '</select></label>' +
      '<label>Type<select data-n="d_typ">' + opt('', 'All', s.typ) + opt('income', 'Income', s.typ) + opt('expense', 'Expense', s.typ) + '</select></label>' +
      '<label>Category<select data-n="d_cat"><option value="">All</option>' + Object.keys(cl).sort().map(function (c) { return '<option' + (s.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label></div>';
  }
  function histBody(H, s) {
    var f = { from: s.from, to: s.to, q: s.q, status: s.stat, type: s.typ, cat: s.cat }, L = D.search(H.NT().entries, f), G = D.history(L);
    if (!G.length) return '<p class="mu">No entries match these filters.</p>';
    return G.slice(0, s.lim).map(function (g) {
      return '<div class="row" style="align-items:flex-start"><div class="g"><b>' + esc(dl(g.date)) + '</b><div class="mu">In ' + H.money(g.totals.i) + ' · Out ' + H.money(g.totals.e) + ' · Balance ' + H.money(g.totals.bal) + ' · ' + g.entries.length + ' entr' + (g.entries.length === 1 ? 'y' : 'ies') + '</div>' +
        g.entries.slice().sort(function (a, b) { return a.id < b.id ? -1 : 1; }).map(function (e) { var k = C.kindOf(e); return '<div class="ds">' + (k === 'income' ? '+' : k === 'expense' ? '−' : '') + H.money(e.amount) + ' ' + esc(e.desc || e.cat || '') + ' ' + stag(e) + '</div>'; }).join('') + '</div><button data-n="d_open" data-k="' + esc(g.date) + '">Open day</button></div>';
    }).join('') + (G.length > s.lim ? '<button data-n="d_more">Show more days (' + (G.length - s.lim) + ')</button>' : '');
  }
  function vDaily(H) {
    var s = S2(H), t = H.today(), isT = s.d === t;
    var bar = '<div class="card mbar"><div class="row" style="border:0;padding:0;flex-wrap:nowrap"><button data-n="d_prev" aria-label="Previous day">‹</button><div class="g" style="text-align:center"><b>' + esc(dl(s.d)) + '</b><div class="mu">' + (isT ? 'Today' : 'Not today') + '</div></div><button data-n="d_next" aria-label="Next day">›</button></div>' +
      '<div class="fg" style="margin-top:10px"><label>Pick a date<input id="dl-date" type="date" data-n="d_pick" value="' + esc(s.d) + '"></label><div style="align-self:end"><button data-n="d_today"' + (isT ? ' disabled' : '') + ' style="width:100%">Go to today</button></div></div></div>';
    var pend = D.pendingCount(H.NT().entries);
    var rev = pend ? '<div class="msg warn">' + pend + ' entr' + (pend === 1 ? 'y is' : 'ies are') + ' waiting for approval. <button data-n="d_go" data-k="review" style="margin-left:6px">Open Review</button></div>' : '';
    return rev + bar + addForm(H, s) + daySection(isT ? 'Today · ' + dl(t, false) : 'Today · ' + dl(t, false), t, H, s) + (isT ? '' : daySection(dl(s.d), s.d, H, s)) +
      '<div class="card"><h2>History by date</h2>' + histFilters(H, s) + '<div id="dl-hist">' + histBody(H, s) + '</div></div>';
  }

  /* ---------- Review tab (monthly approval) ---------- */
  function holdMap(R) {
    var hold = {}, why = {};
    R.rows.forEach(function (r) { if (r.needSelf) { hold[r.e.id] = 1; why[r.e.id] = 'Possible self-transfer: confirm it in Reconcile'; } });
    R.dups.forEach(function (d) { [d.a, d.b].forEach(function (e) { hold[e.id] = 1; why[e.id] = 'Possible duplicate: decide in Reconcile'; }); });
    R.legs.forEach(function (l) { [l.a, l.b].forEach(function (e) { hold[e.id] = 1; why[e.id] = 'Looks like both sides of a transfer: decide in Reconcile'; }); });
    return { hold: hold, why: why };
  }
  function vReview(H, R) {
    var s = H.st(), ds = S2(H), ym = s.m, all = H.mAll(ym), c = D.counts(all), hm = holdMap(R);
    var pend = all.filter(function (e) { return D.statusOf(e) === 'pending'; }), rej = all.filter(function (e) { return D.statusOf(e) === 'rejected'; }), app = all.filter(function (e) { return D.statusOf(e) === 'approved'; });
    var ok = pend.filter(function (e) { return D.isValid(e) && !hm.hold[e.id]; }), held = pend.filter(function (e) { return hm.hold[e.id]; }), bad = pend.filter(function (e) { return !D.isValid(e); });
    var sm = function (L) { return D.sums(L.filter(function (e) { return D.statusOf(e) !== 'rejected' || true; })); };
    var tl = function (n, label, L, cl) { var T = D.sums(L); return '<div class="card"><small>' + label + '</small><b class="' + cl + '" data-t="' + label.toLowerCase() + '">' + n + '</b><div class="mu">In ' + H.money(T.i) + ' · Out ' + H.money(T.e) + '</div></div>'; };
    var h = '<div class="g3 rv">' + tl(c.pending, 'Pending', pend, '') + tl(c.approved, 'Approved', app, 'gr') + tl(c.rejected, 'Rejected', rej, '') + '</div>';
    var chk = D.integrity(H.NT().entries, ym);
    h += '<div class="msg ' + (chk.ok ? '' : 'bad') + '" data-chk="' + (chk.ok ? 'ok' : 'bad') + '">' + (chk.ok ? 'Month check passed: the ledger for ' + esc(H.mlabel(ym)) + ' equals the sum of its approved daily entries (income ' + H.money(chk.ledger.i) + ', expenses ' + H.money(chk.ledger.e) + ').' : 'Month check FAILED: ledger income ' + H.money(chk.ledger.i) + ' / expenses ' + H.money(chk.ledger.e) + ' but approved daily entries give ' + H.money(chk.daily.i) + ' / ' + H.money(chk.daily.e) + '. Nothing was changed; please send this screen with your backup.') + '</div>';
    if (!all.length) return h + '<p class="mu">No entries for ' + esc(H.mlabel(ym)) + ' yet. Add some on the Daily tab.</p>';
    h += '<div class="card"><h2>Approve ' + esc(H.mlabel(ym)) + '</h2>';
    if (ok.length) h += '<p class="mu">' + ok.length + ' valid pending entr' + (ok.length === 1 ? 'y is' : 'ies are') + ' ready. Approving counts them in Home, the Ledger and Reports. Entries that are already approved are never counted twice.</p>';
    else h += '<p class="mu">' + (c.pending ? 'Nothing is ready to approve yet.' : 'Everything for this month is approved or rejected.') + '</p>';
    if (held.length) h += '<div class="msg warn">' + held.length + ' entr' + (held.length === 1 ? 'y needs' : 'ies need') + ' your confirmation first (possible self-transfers or duplicates). <button data-n="sub" data-k="rec" style="margin-left:6px">Open Reconcile</button></div>';
    if (bad.length) h += '<div class="msg bad">' + bad.length + ' entr' + (bad.length === 1 ? 'y has' : 'ies have') + ' an invalid date or amount and cannot be approved. Edit or delete ' + (bad.length === 1 ? 'it' : 'them') + '.</div>';
    h += '<div class="bt"><button class="pri" data-n="d_approveall"' + (ok.length ? '' : ' disabled') + '>Approve all valid entries (' + ok.length + ')</button></div></div>';
    h += '<div class="card"><h2>Pending (' + pend.length + ')</h2>' + (pend.length ? pend.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).map(function (e) {
      var k = C.kindOf(e), cl = KIND[k];
      return '<div class="tc nt" data-e="' + esc(e.id) + '"><span class="ci ' + cl + '">' + ic(k === 'income' ? 'in' : k === 'expense' ? 'out' : 'swap') + '</span><div class="g"><b class="ds1">' + esc(e.desc || '(no description)') + '</b><div class="mu">' + esc(dl(e.date, false)) + ' · ' + esc(e.cat || '') + '</div>' + stag(e) + (hm.why[e.id] ? '<span class="tag warn">' + esc(hm.why[e.id]) + '</span>' : '') + '</div><div class="am ' + cl + '">' + (k === 'income' ? '+' : k === 'expense' ? '−' : '') + H.money(e.amount) + '</div><div class="bt" style="flex-basis:100%;margin:0"><button class="pri" data-n="d_approve1" data-k="' + esc(e.id) + '"' + (hm.hold[e.id] || !D.isValid(e) ? ' disabled' : '') + '>Approve</button><button data-n="d_reject1" data-k="' + esc(e.id) + '">Reject</button></div>' + auditHtml(e) + '</div>';
    }).join('') : '<p class="mu">No pending entries.</p>') + '</div>';
    if (rej.length) h += '<details class="card" open><summary><h2>Rejected (' + rej.length + ')</h2></summary><p class="mu">Rejected entries never count. Reopen one to put it back to Pending.</p>' + rej.map(function (e) { return dcard(e, H, ds); }).join('') + '</details>';
    if (app.length) h += '<details class="card"><summary><h2>Approved (' + app.length + ')</h2></summary><p class="mu">To correct an approved entry, reopen it: it stops counting immediately, you edit it, and you approve it again. Every step is logged in its history.</p>' + app.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }).map(function (e) { return dcard(e, H, ds); }).join('') + '</details>';
    return h;
  }

  /* ---------- Reports tab (day / week / month, approved entries only) ---------- */
  function vReports(H) {
    var s = S2(H), kind = s.rk, B = D.bounds(kind, s.rd), R = D.report(H.NT().entries, kind, s.rd);
    var label = kind === 'day' ? dl(s.rd) : kind === 'week' ? dl(B.from, false) + ' – ' + dl(B.to, false) : H.mlabel(s.rd.slice(0, 7));
    var seg = '<div class="seg">' + [['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']].map(function (x) { return '<button class="' + (kind === x[0] ? 'on' : '') + '" data-n="d_rk" data-k="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>';
    var nav = '<div class="card mbar"><div class="row" style="border:0;padding:0;flex-wrap:nowrap"><button data-n="d_rprev" aria-label="Previous">‹</button><div class="g" style="text-align:center"><b data-rl>' + esc(label) + '</b></div><button data-n="d_rnext" aria-label="Next">›</button></div><div class="fg" style="margin-top:10px"><label>Jump to date<input type="date" data-n="d_rpick" value="' + esc(s.rd) + '"></label></div></div>';
    var days = Object.keys(R.days).sort(), mx = Math.max(1, Math.max.apply(null, days.map(function (d) { return R.days[d].e; }).concat([1])));
    var tbl = days.length ? '<div class="tw"><table><tr><th>Date</th><th class="r">Income</th><th class="r">Expense</th><th class="r">Balance</th></tr>' + days.map(function (d) { var x = R.days[d]; return '<tr><td>' + esc(dl(d, false)) + '</td><td class="r">' + H.money(x.i) + '</td><td class="r">' + H.money(x.e) + '</td><td class="r">' + H.money(x.bal) + '</td></tr>'; }).join('') + '<tr><td><b>Total</b></td><td class="r"><b>' + H.money(R.income) + '</b></td><td class="r"><b>' + H.money(R.expense) + '</b></td><td class="r"><b>' + H.money(R.balance) + '</b></td></tr></table></div>' : '<p class="mu">No approved entries in this period.</p>';
    var cats = Object.keys(R.cats).sort(function (a, b) { return R.cats[b] - R.cats[a]; }), cm = cats.length ? R.cats[cats[0]] : 1;
    var cbox = cats.length ? '<div class="card"><h2>Expenses by category</h2>' + cats.map(function (c) { return '<div style="margin:10px 0"><div class="row" style="border:0;padding:0"><span class="g">' + esc(c) + '</span><b>' + H.money(R.cats[c]) + '</b></div><div class="bar"><i style="width:' + (R.cats[c] / cm * 100) + '%"></i></div></div>'; }).join('') + '</div>' : '';
    var pend = R.pending.n ? '<p class="mu">Not counted yet (pending approval): ' + R.pending.n + ' entr' + (R.pending.n === 1 ? 'y' : 'ies') + ', in ' + H.money(R.pending.i) + ', out ' + H.money(R.pending.e) + '.</p>' : '';
    return seg + nav + '<div class="card"><h2>' + (kind === 'day' ? 'Daily' : kind === 'week' ? 'Weekly' : 'Monthly') + ' report</h2>' + tiles({ i: R.income, e: R.expense, bal: R.balance }, H, ['Income', 'Expense', 'Balance']) +
      '<p class="mu" style="margin:0">Approved entries only' + (R.transfer ? '. Self-transfers not counted: ' + H.money(R.transfer) : '') + '.</p>' + pend + '</div><div class="card"><h2>By day</h2>' + tbl + '</div>' + cbox;
  }

  /* ---------- Home: today's figures and the pending count ---------- */
  function todayCard(H) {
    var n = H.NT(), t = H.today(), A = D.dayTotals(n.entries, t, 'approved'), E = D.dayTotals(n.entries, t, 'entered'), pend = D.pendingCount(n.entries);
    var pI = C.round2(E.i - A.i), pE = C.round2(E.e - A.e);
    return '<div class="card" id="home-today"><div class="row" style="border:0;padding:0"><h2 class="g" style="margin:0">Today · ' + esc(dl(t, false)) + '</h2><button data-n="d_go" data-k="daily">Add entry</button></div>' +
      '<div class="kp" style="margin-top:10px"><div class="c"><b data-h="ti">' + H.money(A.i) + '</b><span>Income today (approved)</span></div><div><b data-h="te">' + H.money(A.e) + '</b><span>Expense today (approved)</span></div><div><b data-h="tb">' + H.money(A.bal) + '</b><span>Daily balance (approved)</span></div></div>' +
      ((pI || pE) ? '<p class="mu" style="margin:8px 0 0">Entered today, not approved yet: in ' + H.money(pI) + ', out ' + H.money(pE) + '. These count after approval.</p>' : '') +
      '<div class="row" style="border:0;padding:8px 0 0"><div class="g"><b data-h="pend">' + pend + '</b> <span class="mu">pending approval</span></div>' + (pend ? '<button data-n="d_go" data-k="review">Review</button>' : '') + '</div></div>';
  }

  /* ---------- actions (called by notes-ui with the "d_" prefix removed) ---------- */
  function addDay(d, n) { return D.addDays(d, n); }
  function validDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d) && C.validDate(+d.slice(0, 4), +d.slice(5, 7), +d.slice(8, 10)); }
  function applyFreeze(H, ids) {
    var R = H.recon(ui.E, H.st().m);
    R.rows.forEach(function (r) {
      var e = r.e; if (!ids[e.id]) return;
      if (r.cls && !e.cls) { e.cls = r.cls; if (r.cat && !e.cat) e.cat = r.cat; } else if (r.cls && e.cls && r.cat && !e.cat) e.cat = r.cat;
      if (r.st === 'matched' && r.tx) e.link = { tx: r.tx.id, bank: C.round2(r.bankAmount), date: r.tx.date, desc: r.tx.desc.slice(0, 120) };
    });
    return R;
  }
  function act(a, k, el, H) {
    var s = S2(H), st = H.st(), n = H.NT(), e, now = Date.now();
    switch (a) {
      case 'prev': s.d = addDay(s.d, -1); s.edit = null; return true;
      case 'next': s.d = addDay(s.d, 1); s.edit = null; return true;
      case 'today': s.d = H.today(); s.edit = null; return true;
      case 'pick': if (validDate(el.value)) { s.d = el.value; s.edit = null; } else ui.msg = 'Choose a valid date.'; return true;
      case 'open': s.d = k; s.edit = null; window.scrollTo(0, 0); return true;
      case 'type': s.type = k === 'income' ? 'income' : 'expense'; return true;
      case 'add': {
        var amt = parseFloat(val('de-amt'));
        if (!(amt > 0) || !isFinite(amt) || amt >= 1e11) { ui.msg = 'Enter an amount greater than zero.'; return true; }
        if (!validDate(s.d)) { ui.msg = 'Choose a valid date first.'; return true; }
        e = C.mkEntry({ src: 'daily', date: s.d, type: s.type, amount: amt, desc: val('de-desc'), cat: val('de-cat'), mode: val('de-mode') === 'cash' ? 'cash' : 'bank' });
        D.audit(e, 'created', 'Added on the Daily tab', now);
        var dup = n.entries.some(function (x) { return C.dupKey(x) === C.dupKey(e); });
        if (dup) { ui.pendAdd = e; ask('An identical entry already exists (same date, type, amount and description). Add it again anyway?', 'n:addanyway', '', 'Add anyway', false); return true; }
        n.entries.push(e); st.m = C.monthOf(e.date); H.log('Added (daily): ' + e.desc + ' ' + e.amount);
        ui.msg = (e.type === 'income' ? 'Income' : 'Expense') + ' of ' + H.money(e.amount) + ' added to ' + dl(e.date, false) + '. It is Pending until approved.'; return true; }
      case 'edit': s.edit = k; return true;
      case 'cancel': s.edit = null; return true;
      case 'save': {
        e = H.findE(k); var a2 = parseFloat(val('de-e-amt')), d2 = val('de-e-date');
        if (!e) return true; if (D.statusOf(e) !== 'pending') { ui.msg = 'Reopen the entry before editing it.'; s.edit = null; return true; }
        if (!(a2 > 0) || !isFinite(a2) || a2 >= 1e11) { ui.msg = 'Enter an amount greater than zero.'; return true; }
        if (!validDate(d2)) { ui.msg = 'Enter a valid date.'; return true; }
        D.edit(e, { date: d2, type: val('de-e-type') === 'income' ? 'income' : 'expense', amount: a2, desc: val('de-e-desc'), cat: val('de-e-cat'), mode: val('de-e-mode') === 'cash' ? 'cash' : 'bank' }, now);
        s.edit = null; s.d = e.date; st.m = C.monthOf(e.date); H.log('Edited (daily): ' + e.desc + ' ' + e.amount); ui.msg = 'Changes saved.'; return true; }
      case 'reopen1': e = H.findE(k); if (e) ask((D.statusOf(e) === 'approved' ? 'Reopen “' + (e.desc || 'this entry') + '” (' + H.money(e.amount) + ')? It stops counting in Home, the Ledger and Reports until you approve it again. Nothing is deleted and the change is logged.' : 'Reopen this rejected entry as Pending?'), 'n:d_reopen1', k, 'Reopen', false); return true;
      case 'approve1': {
        e = H.findE(k); if (!e) return true; var R = H.recon(ui.E, st.m), hm = holdMap(R); if (hm.hold[e.id]) { ui.msg = hm.why[e.id]; return true; }
        var r1 = D.approve([e], now); if (r1.approved.length) { var ids = {}; ids[e.id] = 1; applyFreeze(H, ids); H.log('Approved 1 entry (' + e.date + ')'); ui.msg = 'Approved: ' + (e.desc || 'entry') + ' now counts in your Ledger.'; } else ui.msg = r1.already ? 'That entry is already approved.' : 'That entry could not be approved.'; return true; }
      case 'reject1': e = H.findE(k); if (e && D.reject(e, '', now)) { H.log('Rejected: ' + e.desc); ui.msg = 'Rejected. It will not count. You can reopen it any time.'; } return true;
      case 'approveall': {
        var R2 = H.recon(ui.E, st.m), hm2 = holdMap(R2), cand = H.mAll(st.m).filter(function (x) { return D.statusOf(x) === 'pending' && D.isValid(x) && !hm2.hold[x.id]; });
        if (!cand.length) { ui.msg = 'Nothing is ready to approve.'; return true; }
        ask('Approve ' + cand.length + ' valid pending entr' + (cand.length === 1 ? 'y' : 'ies') + ' for ' + H.mlabel(st.m) + '? They will count in Home, the Ledger and Reports. Entries already approved are not counted again, and nothing is added from your bank statement.', 'n:d_approveall', '', 'Approve', false); return true; }
      case 'go': ui.tab = 'notes'; st.sub = k; if (k === 'review') { var pm = H.NT().entries.filter(function (x) { return D.statusOf(x) === 'pending'; }).map(function (x) { return C.monthOf(x.date); }).sort(); if (pm.length) st.m = pm[pm.length - 1]; } return true;
      case 'from': s.from = validDate(el.value) ? el.value : ''; s.lim = 15; return true;
      case 'to': s.to = validDate(el.value) ? el.value : ''; s.lim = 15; return true;
      case 'stat': s.stat = el.value; s.lim = 15; return true;
      case 'typ': s.typ = el.value; s.lim = 15; return true;
      case 'cat': s.cat = el.value; s.lim = 15; return true;
      case 'more': s.lim += 15; return true;
      case 'rk': s.rk = k; return true;
      case 'rprev': s.rd = s.rk === 'day' ? addDay(s.rd, -1) : s.rk === 'week' ? addDay(s.rd, -7) : addDay(s.rd.slice(0, 7) + '-01', -1); return true;
      case 'rnext': s.rd = s.rk === 'day' ? addDay(s.rd, 1) : s.rk === 'week' ? addDay(s.rd, 7) : addDay(D.bounds('month', s.rd).to, 1); return true;
      case 'rpick': if (validDate(el.value)) s.rd = el.value; return true;
    }
    return false;
  }
  function confirm(a, k, H) {
    var st = H.st(), now = Date.now(), e;
    if (a === 'd_reopen1') { e = H.findE(k); if (e && D.reopen(e, '', now)) { H.log('Reopened: ' + e.desc); ui.msg = 'Reopened. It is Pending again and no longer counted. Edit it if needed, then approve it again.'; st.m = C.monthOf(e.date); } return true; }
    if (a === 'd_approveall') {
      var R = H.recon(ui.E, st.m), hm = holdMap(R), r = D.approve(H.mAll(st.m), now, hm.hold), ids = {}; r.approved.forEach(function (id) { ids[id] = 1; });
      applyFreeze(H, ids);
      H.log('Approved ' + st.m + ' (' + r.approved.length + ' entries)');
      ui.msg = H.mlabel(st.m) + ': ' + r.approved.length + ' entr' + (r.approved.length === 1 ? 'y' : 'ies') + ' approved' + (r.held.length ? '; ' + r.held.length + ' still need your confirmation' : '') + (r.already ? '; ' + r.already + ' were already approved and were not counted again' : '') + '.'; return true;
    }
    return false;
  }
  /* typing in the history search box updates only the list, so the keyboard stays open */
  document.addEventListener('input', function (ev) {
    var t = ev.target; if (!t || t.id !== 'dl-q' || !ui.dl) return; ui.dl.q = t.value; ui.dl.lim = 15;
    var box = $id('dl-hist'); if (box && window.PFTNotesUI && PFTNotesUI._H) box.innerHTML = histBody(PFTNotesUI._H(), ui.dl);
  });
  window.PFTDailyUI = { vDaily: vDaily, vReview: vReview, vReports: vReports, todayCard: todayCard, act: act, confirm: confirm, _holdMap: holdMap };
})();
