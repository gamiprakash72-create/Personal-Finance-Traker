/* Personal Finance Tracker 1.3.5 - Daily entries, approval states, audit trail and period reports (pure logic, no DOM).
 *
 * Money rules are NOT changed here. This module only adds:
 *   - a status for every Notes entry: pending (stored as 'draft', so 1.3.4 data needs no rewrite), approved, rejected
 *   - approval that can never count an entry twice, and an audit trail on every status change or edit
 *   - daily, weekly and monthly totals computed from the SAME ledger() the dashboard uses (approved entries only)
 * It never reads bank statements, so it can never add a bank row to Income or Expense.
 * Works in the browser (window.PFTDaily) and in Node (module.exports) so it can be unit-tested. */
(function (g) {
  'use strict';
  var C = g.PFTNotesCore || (typeof require === 'function' ? require('./notes-core.js') : null);
  var round2 = C.round2;

  function statusOf(e) { return e && e.st === 'approved' ? 'approved' : e && e.st === 'rejected' ? 'rejected' : 'pending'; }
  function audit(e, act, msg, now) {
    e.aud = Array.isArray(e.aud) ? e.aud : [];
    e.aud.push({ at: now || Date.now(), act: String(act).slice(0, 16), msg: String(msg || '').slice(0, 140) });
    if (e.aud.length > 60) e.aud = e.aud.slice(-60);
  }
  function isValid(e) {
    return !!e && /^[A-Za-z0-9_\-]{1,60}$/.test(String(e.id || '')) && /^\d{4}-\d{2}-\d{2}$/.test(String(e.date)) &&
      C.validDate(+e.date.slice(0, 4), +e.date.slice(5, 7), +e.date.slice(8, 10)) && isFinite(+e.amount) && +e.amount > 0 && +e.amount < 1e11;
  }
  function inMonth(e, ym) { return C.monthOf(e.date) === ym; }

  /* ---------- status changes (each one leaves an audit line) ---------- */
  /* Approves every PENDING, valid entry in `list` except ids in `hold`. Approved entries are skipped, so approving twice changes nothing. */
  function approve(list, now, hold) {
    var r = { approved: [], already: 0, rejected: 0, invalid: [], held: [] }; hold = hold || {};
    list.forEach(function (e) {
      var s = statusOf(e);
      if (s === 'approved') { r.already++; return; }
      if (s === 'rejected') { r.rejected++; return; }
      if (!isValid(e)) { r.invalid.push(e.id); return; }
      if (hold[e.id]) { r.held.push(e.id); return; }
      e.st = 'approved'; delete e.guess; delete e.rejWhy; audit(e, 'approved', 'Approved', now); r.approved.push(e.id);
    });
    return r;
  }
  function reject(e, why, now) {
    if (statusOf(e) !== 'pending') return false;
    e.st = 'rejected'; e.rejWhy = String(why || '').slice(0, 140); audit(e, 'rejected', e.rejWhy ? 'Rejected: ' + e.rejWhy : 'Rejected', now); return true;
  }
  /* Safe correction path: an approved or rejected entry goes back to pending (it stops counting at once) and the change is logged. */
  function reopen(e, why, now) {
    var s = statusOf(e); if (s === 'pending') return false;
    e.st = 'draft'; delete e.rejWhy; if (e.link) delete e.link.bank;
    audit(e, 'reopened', (s === 'approved' ? 'Reopened from approved' : 'Reopened from rejected') + (why ? ': ' + String(why).slice(0, 100) : ''), now); return true;
  }
  var FIELDS = ['date', 'type', 'amount', 'desc', 'cat', 'mode'];
  function edit(e, patch, now) {
    if (statusOf(e) !== 'pending') return false;
    var ch = [];
    FIELDS.forEach(function (k) {
      if (patch[k] === undefined) return;
      var nv = k === 'amount' ? round2(patch[k]) : patch[k], ov = e[k];
      if (String(ov) !== String(nv)) { ch.push(k + ' ' + (ov === '' || ov == null ? '(empty)' : ov) + ' → ' + (nv === '' ? '(empty)' : nv)); e[k] = nv; }
    });
    if (ch.length) { delete e.guess; delete e.assumedYear; delete e.link; delete e.no; audit(e, 'edited', ch.join('; '), now); }
    return true;
  }

  /* ---------- totals ---------- */
  function sums(list) {
    var t = { i: 0, e: 0, t: 0, n: 0 };
    list.forEach(function (e) { var k = C.kindOf(e); t.n++; if (k === 'income') t.i += e.amount; else if (k === 'expense') t.e += e.amount; else t.t += e.amount; });
    t.i = round2(t.i); t.e = round2(t.e); t.t = round2(t.t); t.bal = round2(t.i - t.e); return t;
  }
  /* mode 'approved' = what the dashboard counts; 'entered' = approved + pending (rejected never counts) */
  function dayTotals(entries, date, mode) {
    return sums(entries.filter(function (e) { return e.date === date && (mode === 'approved' ? e.st === 'approved' : statusOf(e) !== 'rejected'); }));
  }
  function counts(list) { var c = { pending: 0, approved: 0, rejected: 0 }; list.forEach(function (e) { c[statusOf(e)]++; }); return c; }
  function pendingCount(entries) { return entries.filter(function (e) { return statusOf(e) === 'pending'; }).length; }

  /* ---------- search / date history ---------- */
  function search(entries, f) {
    f = f || {}; var q = String(f.q || '').toLowerCase().trim();
    return entries.filter(function (e) {
      if (f.from && e.date < f.from) return false; if (f.to && e.date > f.to) return false;
      if (f.status && statusOf(e) !== f.status) return false;
      if (f.type && C.kindOf(e) !== f.type) return false;
      if (f.cat && (e.cat || '') !== f.cat) return false;
      if (q && (e.desc + ' ' + e.cat + ' ' + e.amount + ' ' + e.date).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  /* newest date first; each group has its entries and day totals (entered = approved + pending) */
  function history(entries) {
    var by = {}; entries.forEach(function (e) { (by[e.date] = by[e.date] || []).push(e); });
    return Object.keys(by).sort().reverse().map(function (d) { var L = by[d].filter(function (e) { return statusOf(e) !== 'rejected'; }); return { date: d, entries: by[d], totals: sums(L), counts: counts(by[d]) }; });
  }

  /* ---------- reports (approved entries only, same rule as the dashboard) ---------- */
  function addDays(date, n) { return new Date(Date.parse(date + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); }
  function weekBounds(date) { var dow = new Date(Date.parse(date + 'T00:00:00Z')).getUTCDay(), back = (dow + 6) % 7; var from = addDays(date, -back); return { from: from, to: addDays(from, 6) }; }
  function bounds(kind, date) {
    if (kind === 'day') return { from: date, to: date };
    if (kind === 'week') return weekBounds(date);
    var ym = date.slice(0, 7); return { from: ym + '-01', to: ym + '-' + (C.lastDay(ym) < 10 ? '0' : '') + C.lastDay(ym) };
  }
  function report(entries, kind, date) {
    var b = bounds(kind, date), app = [], pend = [];
    entries.forEach(function (e) { if (e.date < b.from || e.date > b.to) return; if (e.st === 'approved') app.push(e); else if (statusOf(e) === 'pending') pend.push(e); });
    var T = sums(app), days = {}, cats = {};
    app.forEach(function (e) { var k = C.kindOf(e), D = days[e.date] = days[e.date] || { i: 0, e: 0, t: 0 }; D[k === 'income' ? 'i' : k === 'expense' ? 'e' : 't'] += e.amount; if (k === 'expense') { var c = C.catOf(e); cats[c] = (cats[c] || 0) + e.amount; } });
    Object.keys(days).forEach(function (d) { var D = days[d]; D.i = round2(D.i); D.e = round2(D.e); D.t = round2(D.t); D.bal = round2(D.i - D.e); });
    Object.keys(cats).forEach(function (c) { cats[c] = round2(cats[c]); });
    return { kind: kind, from: b.from, to: b.to, income: T.i, expense: T.e, transfer: T.t, balance: T.bal, count: T.n, days: days, cats: cats, pending: sums(pend) };
  }
  /* The monthly ledger must equal the sum of its approved daily entries. Returns ok:false with both sets of numbers if it ever does not. */
  function integrity(entries, ym) {
    var L = C.ledger(entries), M = L.months[ym] || { i: 0, e: 0, t: 0 }, d = { i: 0, e: 0, t: 0 };
    entries.forEach(function (e) { if (e.st !== 'approved' || !inMonth(e, ym)) return; var k = C.kindOf(e); d[k === 'income' ? 'i' : k === 'expense' ? 'e' : 't'] += e.amount; });
    d.i = round2(d.i); d.e = round2(d.e); d.t = round2(d.t);
    return { ok: Math.abs(M.i - d.i) < 0.005 && Math.abs(M.e - d.e) < 0.005 && Math.abs(M.t - d.t) < 0.005, ledger: { i: M.i, e: M.e, t: M.t }, daily: d };
  }

  /* ---------- 1.3.4 -> 1.3.5 migration ---------- */
  /* Nothing is rewritten: 'draft' already means pending. The migration only (1) takes a safe copy of the raw 1.3.4 Notes
     before anything touches them and (2) writes a marker so it runs once. Returns null when there is nothing to do. */
  function preMigrate(raw) {
    if (!raw || typeof raw !== 'object' || raw.mig || !Array.isArray(raw.entries) && !Array.isArray(raw.trash)) return null;
    var es = Array.isArray(raw.entries) ? raw.entries : [];
    return { json: JSON.stringify(raw), entries: es.length, approved: es.filter(function (e) { return e && e.st === 'approved'; }).length };
  }

  var api = { statusOf: statusOf, audit: audit, isValid: isValid, approve: approve, reject: reject, reopen: reopen, edit: edit, sums: sums, dayTotals: dayTotals, counts: counts, pendingCount: pendingCount,
    search: search, history: history, addDays: addDays, weekBounds: weekBounds, bounds: bounds, report: report, integrity: integrity, preMigrate: preMigrate };
  g.PFTDaily = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
