/* Store (v1.3.3): the split IndexedDB database ("pft-db" v3) + durable small settings.
   Everything here is defensive: a blocked or full browser store must never stop the app from rendering, and a failed
   write must never be silent (the caller gets {ok:false, quota:true|false, message}).

   Storage tiers, detected at start-up (P.mode):
     'idb'  IndexedDB works                      -> all data + small settings saved there (settings are also mirrored to LocalStorage when allowed)
     'ls'   IndexedDB unusable, LocalStorage ok  -> whole state in LocalStorage (about 5 MB), small settings there too
     'none' the browser gives this page NO storage (for example a file opened from a file manager or an in-app viewer,
            which Android Chrome treats as an opaque origin). Nothing can be kept in the browser; the app says so and relies on
            backup files / cloud backup. It never claims "saved". */
(function (g) {
  'use strict';
  var SC = g.PFTStoreCore, mem = {};
  var VERSION = 3, SKEY = 'ls:';   /* small settings live in kv under "ls:<name>": ONE record per setting, so no duplicates */

  var P = { db: null, ready: false, known: {}, sizes: {}, last: 0, est: null, persisted: false, schemaOk: false, error: '', quota: false, mode: 'unknown', reopened: 0, setErr: '' };

  /* ---- small settings: memory cache -> LocalStorage (if allowed) -> IndexedDB mirror. Never throws. ---- */
  var wq = Promise.resolve();
  function idbSet(k, v) {   /* serialised, best-effort, never throws; failures are recorded for Diagnostics */
    wq = wq.then(function () {
      if (!P.db) return;
      return (v === null ? kvDel(SKEY + k) : kvPut(SKEY + k, { v: v, t: Date.now() }));
    }).catch(function (e) { P.setErr = String(e && e.message || e).slice(0, 80); });
    return wq;
  }
  var ls = {
    ok: true,
    get: function (k) {
      if (k in mem) return mem[k];
      try { var v = localStorage.getItem(k); return v === undefined ? null : v; } catch (e) { ls.ok = false; return null; }
    },
    set: function (k, v) {
      v = String(v); mem[k] = v; var done = false;
      try { localStorage.setItem(k, v); done = true; } catch (e) { if (!(e && e.name === 'QuotaExceededError')) ls.ok = false; }
      if (P.db) { idbSet(k, v); done = true; }
      return done;
    },
    del: function (k) {
      delete mem[k]; mem['\u0000del:' + k] = 1;
      try { localStorage.removeItem(k); } catch (e) {}
      if (P.db) idbSet(k, null);
      return true;
    },
    keys: function () { try { var o = []; for (var i = 0; i < localStorage.length; i++) o.push(localStorage.key(i)); return o; } catch (e) { return []; } },
    size: function (k) { try { var v = localStorage.getItem(k); return v ? v.length * 2 : 0; } catch (e) { return 0; } },
    /* can small settings survive closing the app? (IndexedDB mirror or real LocalStorage) */
    durable: function () { return !!P.db || probeLS(); }
  };
  var lsProbe = null;
  function probeLS() {
    if (lsProbe !== null) return lsProbe;
    try { var k = '__pft_probe'; localStorage.setItem(k, '1'); var ok = localStorage.getItem(k) === '1'; localStorage.removeItem(k); lsProbe = ok; } catch (e) { lsProbe = false; }
    return lsProbe;
  }
  /* once the database is open: bring IndexedDB-held settings into memory (IndexedDB wins) and copy LocalStorage-only
     settings into IndexedDB (one-time migration, no duplicates: same key => same record) */
  async function hydrate() {
    if (!P.db) return 0;
    var n = 0, keys = [];
    try { keys = await kvKeys(); } catch (e) { return 0; }
    for (var i = 0; i < keys.length; i++) {
      var k = String(keys[i]); if (k.indexOf(SKEY) !== 0) continue;
      try { var rec = await kvGet(k); if (rec && typeof rec.v === 'string') { mem[k.slice(SKEY.length)] = rec.v; n++; } } catch (e) {}
    }
    var all = ls.keys();
    for (var j = 0; j < all.length; j++) {
      var name = all[j];
      if (name === 'stx' || name === '__pft_probe' || name.indexOf('pft') !== 0) continue;   /* the big legacy copy is never duplicated */
      if (mem['\u0000del:' + name]) continue;
      var have = false; for (var q = 0; q < keys.length; q++) if (keys[q] === SKEY + name) { have = true; break; }
      if (!have) { var v = null; try { v = localStorage.getItem(name); } catch (e) {} if (v !== null && v.length < 20000) { mem[name] = v; await idbSet(name, v); n++; } }
    }
    return n;
  }
  async function settingsInfo() {   /* for Diagnostics */
    var out = { idb: 0, ls: 0, names: [] };
    try { var ks = P.db ? await kvKeys() : []; ks.forEach(function (k) { if (String(k).indexOf(SKEY) === 0) { out.idb++; out.names.push(String(k).slice(SKEY.length)); } }); } catch (e) {}
    ls.keys().forEach(function (k) { if (k.indexOf('pft') === 0) out.ls++; });
    return out;
  }

  /* ---- database ---- */
  var memKv = {};   /* used only while no database is open, so callers never see an exception */
  function open() {
    return new Promise(function (ok, no) {
      if (!g.indexedDB) return no(new Error('IndexedDB is not available in this browser'));
      var r; try { r = indexedDB.open('pft-db', VERSION); } catch (e) { return no(e); }
      r.onupgradeneeded = function () { var d = r.result; if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); SC.STORES.forEach(function (s) { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); }); };
      r.onsuccess = function () {
        P.db = r.result;
        P.db.onversionchange = function () { try { P.db.close(); } catch (e) {} P.db = null; };
        P.db.onclose = function () { P.db = null; };   /* the browser can drop the connection: save() reopens it */
        ok(P.db);
      };
      r.onerror = function () { no(r.error || new Error('Could not open the database')); };
      r.onblocked = function () { no(new Error('Database is blocked by another tab')); };
    });
  }
  async function reopen() { try { if (P.db) P.db.close(); } catch (e) {} P.db = null; await open(); P.reopened++; return true; }
  function reqP(q) { return new Promise(function (ok, no) { q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); }; }); }
  function kvGet(k) { if (!P.db) return Promise.resolve(memKv[k]); return reqP(P.db.transaction('kv').objectStore('kv').get(k)); }
  function kvPut(k, v) { if (!P.db) { memKv[k] = v; return Promise.resolve(); } return new Promise(function (ok, no) { var t = P.db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = function () { ok(); }; t.onerror = function () { no(t.error); }; t.onabort = function () { no(t.error || new Error('cancelled')); }; }); }
  function kvDel(k) { if (!P.db) { delete memKv[k]; return Promise.resolve(); } return new Promise(function (ok, no) { var t = P.db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = function () { ok(); }; t.onerror = function () { no(t.error); }; t.onabort = function () { no(t.error || new Error('cancelled')); }; }); }
  function kvKeys() { if (!P.db) return Promise.resolve(Object.keys(memKv)); return reqP(P.db.transaction('kv').objectStore('kv').getAllKeys()); }

  async function readAll() {
    var R = {};
    for (var i = 0; i < SC.STORES.length; i++) {
      var s = SC.STORES[i], st = P.db.transaction(s).objectStore(s), keys = await reqP(st.getAllKeys()), vals = await reqP(st.getAll());
      R[s] = {}; keys.forEach(function (k, j) { R[s][k] = vals[j]; });
    }
    return R;
  }

  function classify(e) {
    var n = e && e.name || '', m = String(e && e.message || e || '');
    var q = n === 'QuotaExceededError' || /quota|storage is full|disk full|no space/i.test(m);
    var lost = /InvalidStateError|UnknownError|connection is closing|database is not open|not open|backing store/i.test(n + ' ' + m);
    return { quota: q, lost: lost, message: q ? 'Browser storage is full.' : 'Saving failed (' + (n ? n + ': ' : '') + m.slice(0, 80) + ').' };
  }

  async function writeOnce(d) {
    await new Promise(function (ok, no) {
      var names = {}; d.put.forEach(function (p) { names[p[0]] = 1; }); d.del.forEach(function (p) { names[p[0]] = 1; });
      var t; try { t = P.db.transaction(Object.keys(names), 'readwrite'); } catch (e) { return no(e); }
      t.oncomplete = function () { ok(); }; t.onerror = function () { no(t.error); }; t.onabort = function () { no(t.error || new Error('Write was cancelled')); };
      try {
        d.put.forEach(function (p) { t.objectStore(p[0]).put(p[2], p[1]); });
        d.del.forEach(function (p) { t.objectStore(p[0]).delete(p[1]); });
      } catch (e) { try { t.abort(); } catch (x) {} no(e); }
    });
  }
  /* write only the records that changed, in ONE transaction (all or nothing). The transaction's "complete" event is the
     commit confirmation. verify=true additionally reads every written record back and compares it. If the connection was
     lost (the browser closed it, another tab upgraded it...) it is reopened and the write is retried once. */
  async function save(S, verify) {
    var rec = SC.split(S), d = SC.diff(rec, P.known);
    if (!P.db) { try { await open(); } catch (e) { var c0 = classify(e); P.error = c0.message; return { ok: false, quota: false, nostore: true, message: 'The browser has no database available (' + String(e && e.message || e).slice(0, 80) + ').' }; } }
    if (!d.put.length && !d.del.length) { P.sizes = sizesOf(d.next); return { ok: true, wrote: 0, bytes: d.bytes }; }
    var tries = 0;
    for (;;) {
      try {
        await writeOnce(d);
        if (verify) {
          for (var i = 0; i < d.put.length; i++) {
            var p = d.put[i], back = await reqP(P.db.transaction(p[0]).objectStore(p[0]).get(p[1]));
            if (SC.hash(JSON.stringify(back)) !== p[3]) throw new Error('the stored copy did not match');
          }
        }
        P.known = d.next; P.sizes = sizesOf(d.next); P.last = Date.now(); P.error = ''; P.quota = false;
        return { ok: true, wrote: d.put.length, removed: d.del.length, bytes: d.bytes, verified: !!verify };
      } catch (e) {
        var c = classify(e);
        if (c.lost && !c.quota && tries++ < 1) { try { await reopen(); continue; } catch (e2) { c = classify(e2); } }
        if (!c.quota && /AbortError|TransactionInactiveError|TimeoutError/.test(e && e.name || '') && tries++ < 2) { await new Promise(function (r) { setTimeout(r, 200 * tries); }); continue; }
        P.error = c.message; P.quota = c.quota; return { ok: false, quota: c.quota, message: c.message };
      }
    }
  }
  function sizesOf(next) { var o = {}; Object.keys(next).forEach(function (s) { var n = 0; Object.keys(next[s]).forEach(function (k) { n += +String(next[s][k]).split(':')[1] || 0; }); o[s] = n; }); return o; }

  /* load. Returns {S, source:'v3'|'v2'|'legacy-idb'|null, legacy:{json}|null}. A 1.3.2 (schema 2) database is readable as is; its next save
     rewrites it in the 1.3.3 layout (known = {} forces a full, atomic rewrite). */
  async function load() {
    var R = await readAll();
    if (R.meta && (R.meta.schema === 2 || R.meta.schema === 3) && R.meta.hasNotes !== undefined) {
      var S = SC.join(R), was = R.meta.schema;
      P.known = was === SC.SCHEMA ? SC.diff(SC.split(S), {}).next : {}; P.sizes = sizesOf(SC.diff(SC.split(S), {}).next); P.schemaOk = true;
      return { S: S, source: was === SC.SCHEMA ? 'v3' : 'v2' };
    }
    var old = null; try { old = await kvGet('state'); } catch (e) {}
    return { S: null, source: old && old.json ? 'legacy-idb' : null, legacy: old || null };
  }

  async function estimate() {
    try { if (navigator.storage && navigator.storage.estimate) { var e = await navigator.storage.estimate(); P.est = { usage: e.usage || 0, quota: e.quota || 0, details: e.usageDetails || null }; } } catch (e) {}
    try { if (navigator.storage && navigator.storage.persisted) P.persisted = await navigator.storage.persisted(); } catch (e) {}
    return P.est;
  }
  async function cacheInfo() {
    var out = [];
    try { if (g.caches) { var ks = await caches.keys(); for (var i = 0; i < ks.length; i++) { var c = await caches.open(ks[i]), r = await c.keys(); out.push({ name: ks[i], files: r.length }); } } } catch (e) {}
    return out;
  }

  g.PFTStore = { ls: ls, P: P, open: open, reopen: reopen, load: load, save: save, estimate: estimate, cacheInfo: cacheInfo, kvGet: kvGet, kvPut: kvPut, kvDel: kvDel, kvKeys: kvKeys, classify: classify, readAll: readAll, hydrate: hydrate, settingsInfo: settingsInfo, probeLS: probeLS };
})(typeof window !== 'undefined' ? window : globalThis);
