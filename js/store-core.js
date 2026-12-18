/* Store core (v1.3.2): pure logic for the split IndexedDB layout. No DOM, no IndexedDB, no app globals, so it is
   unit-tested in Node (tests/store-core.test.js).

   WHY: up to 1.3.0 the whole app state was one big JSON text ("state") that was rewritten on every save, plus an untouched
   LocalStorage copy ("stx"), plus a "presync" copy. That is 2-3 full copies of the same data and a full rewrite per save,
   which is what ends in "Browser storage is full".
   NOW: the state is split into small records in separate object stores. A save only writes the records that changed.
   Notes entries, accounts, statements (header + transactions), import history, undo and settings each live in their own store. */
(function (g) {
  'use strict';
  var STORES = ['meta', 'accounts', 'stmts', 'stmtTx', 'raw', 'imps', 'undo', 'nEntries', 'nTrash', 'nMeta'];
  var SCHEMA = 3;   /* 3 = original statement rows live in their own store (raw), apart from the essential transaction records */
  var SETTINGS = ['dec', 'ed', 'del', 'cats', 'va', 'keep', 'budget', 'theme', 'win'];
  var LISTS = { accounts: 'accounts', imps: 'imps', undo: 'undo' };

  function hash(str) {   /* change detector only (not security) */
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) { var c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + ':' + str.length;
  }
  var idOf = function (x, i) { return x && x.id != null ? String(x.id) : '#' + i; };

  /* S -> { store: { key: value } } */
  function split(S) {
    var R = {}; STORES.forEach(function (s) { R[s] = {}; });
    SETTINGS.forEach(function (k) { if (S[k] !== undefined) R.meta[k] = S[k]; });
    ['accounts', 'imps', 'undo'].forEach(function (k) {
      var arr = Array.isArray(S[k]) ? S[k] : [], ord = [];
      arr.forEach(function (x, i) { var id = idOf(x, i); ord.push(id); R[k][id] = x; });
      R.meta['ord_' + k] = ord;
    });
    var st = Array.isArray(S.stmts) ? S.stmts : [], so = [];
    st.forEach(function (s, i) { var id = idOf(s, i), o = {}; Object.keys(s).forEach(function (k) { if (k !== 'txns') o[k] = s[k]; }); so.push(id); R.stmts[id] = o;
      var tx = Array.isArray(s.txns) ? s.txns : [], raws = [], any = false;
      R.stmtTx[id] = tx.map(function (t) { if (t && t.raw !== undefined && t.raw !== null) { any = true; raws.push(t.raw); var c = Object.assign({}, t); delete c.raw; return c; } raws.push(null); return t; });
      if (any) R.raw[id] = raws; });
    R.meta.ord_stmts = so;
    var n = S.notes;
    if (n && typeof n === 'object') {
      var eo = [], to = [];
      (n.entries || []).forEach(function (e, i) { var id = idOf(e, i); eo.push(id); R.nEntries[id] = e; });
      (n.trash || []).forEach(function (e, i) { var id = idOf(e, i); to.push(id); R.nTrash[id] = e; });
      var m = {}; Object.keys(n).forEach(function (k) { if (k !== 'entries' && k !== 'trash') m[k] = n[k]; });
      R.nMeta.m = m; R.meta.ord_entries = eo; R.meta.ord_trash = to; R.meta.hasNotes = true;
    } else R.meta.hasNotes = false;
    R.meta.schema = SCHEMA;
    return R;
  }

  /* { store: { key: value } } -> S */
  function join(R) {
    var M = R.meta || {}, S = {};
    SETTINGS.forEach(function (k) { if (M[k] !== undefined) S[k] = M[k]; });
    var pick = function (store, ord) { var out = [], seen = {}; (ord || []).forEach(function (id) { if (R[store][id] !== undefined) { out.push(R[store][id]); seen[id] = 1; } });
      Object.keys(R[store] || {}).forEach(function (id) { if (!seen[id]) out.push(R[store][id]); });   /* a record missing from the order list is still kept, never dropped */
      return out; };
    ['accounts', 'imps', 'undo'].forEach(function (k) { S[k] = pick(k, M['ord_' + k]); });
    var ids = (M.ord_stmts || []).slice(); Object.keys(R.stmts || {}).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    S.stmts = ids.filter(function (id) { return R.stmts[id] !== undefined; }).map(function (id) { var s = Object.assign({}, R.stmts[id]); var rw = (R.raw && R.raw[id]) || null; s.txns = (R.stmtTx[id] || []).map(function (t, i) { if (rw && rw[i] !== undefined && rw[i] !== null && t && t.raw === undefined) { t = Object.assign({}, t); t.raw = rw[i]; } return t; }); return s; });
    if (M.hasNotes === false) S.notes = null;
    else { var m = (R.nMeta && R.nMeta.m) || {}, n = Object.assign({}, m); n.entries = pick('nEntries', M.ord_entries); n.trash = pick('nTrash', M.ord_trash); S.notes = n; }
    return S;
  }

  /* diff against what is already stored. known: {store:{key:hash}} -> {put:[[store,key,value,hash]], del:[[store,key]], bytes} */
  function diff(rec, known) {
    var put = [], del = [], bytes = 0, next = {};
    STORES.forEach(function (s) {
      var cur = rec[s] || {}, old = (known && known[s]) || {}; next[s] = {};
      Object.keys(cur).forEach(function (k) { var j = JSON.stringify(cur[k]), h = hash(j); next[s][k] = h; bytes += j.length; if (old[k] !== h) put.push([s, k, cur[k], h]); });
      Object.keys(old).forEach(function (k) { if (!(k in cur)) del.push([s, k]); });
    });
    return { put: put, del: del, bytes: bytes, next: next };
  }

  /* storage warning level: warn from 80 %, critical from 95 % */
  function level(used, quota) { if (!quota) return 'unknown'; var p = used / quota * 100; return p >= 95 ? 'crit' : p >= 80 ? 'warn' : 'ok'; }

  /* what could be tidied (read-only analysis, never deletes). Counts are rough sizes in characters. */
  function analyze(S) {
    var raw = 0, rawRows = 0;
    (S.stmts || []).forEach(function (s) { (s.txns || []).forEach(function (t) { if (t.raw && t.raw.length) { rawRows++; raw += JSON.stringify(t.raw).length; } }); });
    var impsN = (S.imps || []).length, undoN = (S.undo || []).length;
    return { rawRows: rawRows, rawBytes: raw, imps: impsN, impsOver: Math.max(0, impsN - 200), undo: undoN, undoOver: Math.max(0, undoN - 50) };
  }
  /* remove the duplicated "original statement row" text from every transaction; date, description, reference and amounts stay */
  function compactRaw(S) { var n = 0; (S.stmts || []).forEach(function (s) { (s.txns || []).forEach(function (t) { if (t.raw) { delete t.raw; n++; } }); }); return n; }

  /* a count + checksum signature used to prove two copies of the data are the same before anything redundant is removed */
  function signature(S) {
    var n = S.notes && S.notes.entries ? S.notes.entries : [], tx = 0, sum = 0;
    (S.stmts || []).forEach(function (s) { (s.txns || []).forEach(function (t) { tx++; sum += (+t.debit || 0) + (+t.credit || 0); }); });
    var na = 0, ns = 0; n.forEach(function (e) { if (e.st === 'approved') { na++; ns += +e.amount || 0; } });
    return { accounts: (S.accounts || []).length, stmts: (S.stmts || []).length, tx: tx, txSum: Math.round(sum * 100) / 100, notes: n.length, approved: na, approvedSum: Math.round(ns * 100) / 100, trash: S.notes && S.notes.trash ? S.notes.trash.length : 0, rules: S.notes && S.notes.rules ? S.notes.rules.length : 0 };
  }
  var sameSig = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };

  var api = { STORES: STORES, SCHEMA: SCHEMA, hash: hash, split: split, join: join, diff: diff, level: level, analyze: analyze, compactRaw: compactRaw, signature: signature, sameSig: sameSig };
  g.PFTStoreCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
