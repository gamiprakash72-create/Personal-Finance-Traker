/* Cloud module (1.3.2): Supabase login (GoTrue), owner-only data via Postgres Row Level Security, end-to-end encrypted sync,
   automatic retry, cloud backups and restore on a new phone. Talks to Supabase over HTTPS with fetch (no third-party library).
   Loaded BEFORE app.js; it only touches app globals (S, ui, render, persist, norm, checkBackup, ...) when called.
   The app is ALWAYS usable offline and signed out: nothing here can block rendering, saving or Settings.
   Config: PUBLIC project URL + anon/publishable key only (from config.js at build time, or entered in Settings). A service_role/secret key is refused. */
(function (g) {
  'use strict';
  var K = g.PFTCore, PS = g.PFTStore;
  var URL_ = '', ANON = '', ON = false, SRC = '';
  var st = { fp: '', sess: null, key: null, keyinfo: null, step: 'login', busy: false, err: '', info: '', sync: 'idle', syncMsg: '', last: 0, fails: 0, lockUntil: 0, backups: null, timer: 0, retryT: 0, retries: 0, pend: 0, again: false, guard: null, allowDel: false, noMod: false, ss: null, lost: 0, cfgErr: '' };
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function ls(k, v) { if (!PS) return null; if (v === undefined) return PS.ls.get(k); if (v === null) PS.ls.del(k); else PS.ls.set(k, v); return null; }
  function rerender() { try { render(); } catch (e) {} }

  /* ---------- configuration (public values only) ---------- */
  function checkCfg(u, a) {
    u = String(u || '').trim().replace(/\/+$/, ''); a = String(a || '').trim();
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(u)) return 'The project URL must look like https://abcdxyz.supabase.co';
    if (/^sb_secret_/i.test(a)) return 'That is a SECRET key. Never put it in an app. Use the public anon / publishable key.';
    if (a.split('.').length === 3) { try { var c = JSON.parse(atob(a.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); if (c && /service_role/i.test(String(c.role))) return 'That is a service_role key. Never put it in an app. Use the public anon key.'; } catch (e) {} }
    if (a.length < 20) return 'The anon / publishable key looks too short.';
    return '';
  }
  function applyCfg() {
    var C = g.PFT_CONFIG || {}, u = C.supabaseUrl || '', a = C.supabaseAnonKey || '', src = 'build';
    if (!(u && a)) { try { var o = JSON.parse(ls('pft_cfg') || 'null'); if (o && o.url) { u = o.url; a = o.anon; src = 'app'; } } catch (e) {} }
    u = String(u).replace(/\/+$/, '');
    ON = !!(u && a) && !checkCfg(u, a); URL_ = ON ? u : ''; ANON = ON ? a : ''; SRC = ON ? src : '';
    if (g.PFTCloud) g.PFTCloud.on = ON;
  }
  applyCfg();

  /* ---------- session ---------- */
  function loadSess() { try { var s = JSON.parse(ls('pft_sess') || 'null'); if (s && s.refresh && s.uid) st.sess = s; } catch (e) {} }
  function saveSess(j) {
    st.sess = { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, uid: j.user && j.user.id || (st.sess && st.sess.uid), email: j.user && j.user.email || (st.sess && st.sess.email) };
    ls('pft_sess', JSON.stringify(st.sess));
  }
  async function raw(path, opt, token) {
    var h = Object.assign({ apikey: ANON, 'Content-Type': 'application/json' }, opt.headers || {});
    h.Authorization = 'Bearer ' + (token || ANON);
    var r = await fetch(URL_ + path, { method: opt.method || 'GET', headers: h, body: opt.body, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    return r;
  }
  async function token() {
    if (!st.sess) throw new Error('Not signed in');
    if (st.sess.exp - Date.now() > 60000) return st.sess.access;
    var r = await raw('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: st.sess.refresh }) });
    if (r.status === 400 || r.status === 401 || r.status === 403) { await dropSession(); throw new Error('Your session expired. Please sign in again.'); }
    if (!r.ok) throw new Error('Could not refresh the session (' + r.status + ')');
    saveSess(await r.json()); return st.sess.access;
  }
  async function dropSession() { st.sess = null; st.key = null; st.keyinfo = null; st.step = 'login'; ls('pft_sess', null); try { await kvDel('ckey'); } catch (e) {} }

  /* non-extractable CryptoKey is kept in IndexedDB so the passphrase is not asked on every launch */
  function kvOpen() { return new Promise(function (ok, no) { var r = indexedDB.open('pft-cloud', 1); r.onupgradeneeded = function () { r.result.createObjectStore('kv'); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; }); }
  async function kvGet(k) { var db = await kvOpen(); return new Promise(function (ok, no) { var q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); }; }); }
  async function kvPut(k, v) { var db = await kvOpen(); return new Promise(function (ok, no) { var t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = function () { no(t.error); }; }); }
  async function kvDel(k) { var db = await kvOpen(); return new Promise(function (ok, no) { var t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = ok; t.onerror = function () { no(t.error); }; }); }

  /* ---------- auth ---------- */
  async function signIn(email, pw) {
    var wait = st.lockUntil - Date.now();
    if (wait > 0) throw new Error('Too many attempts. Try again in ' + Math.ceil(wait / 1000) + ' seconds.');
    if (!/^[^\s@]+@[^\s@]+$/.test(email) || !pw) throw new Error('Enter your email and password.');
    var r = await raw('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: email, password: pw }) });
    if (!r.ok) {
      st.fails++; if (st.fails >= 3) st.lockUntil = Date.now() + Math.min(300000, 5000 * Math.pow(2, st.fails - 3));
      throw new Error(r.status === 400 || r.status === 401 ? 'Email or password is incorrect.' : r.status === 429 ? 'Too many attempts. Wait a few minutes.' : 'Sign-in failed (' + r.status + ').');
    }
    st.fails = 0; saveSess(await r.json());
  }
  async function signOut() {
    try { if (st.sess) await raw('/auth/v1/logout', { method: 'POST' }, st.sess.access); } catch (e) {}   /* offline: local sign-out still happens */
    await dropSession();
  }

  /* ---------- REST helpers ---------- */
  async function api(path, opt) {
    var r = await raw('/rest/v1/' + path, opt || {}, await token());
    if (r.status === 401) { await dropSession(); throw new Error('Your session expired. Please sign in again.'); }
    if (r.status === 403) throw new Error('This account is not the registered owner of this database (permission denied).');
    if (!r.ok) { var t = ''; try { t = (await r.json()).message || ''; } catch (e) {} var er = new Error('Server error ' + r.status + (t ? ': ' + t : '')); er.status = r.status; er.detail = t; throw er; }
    return r;
  }
  async function pullAll() {
    var out = [], off = 0;
    for (;;) {
      var r = await api('pft_records?select=kind,rec_id,payload,deleted,updated_at&kind=neq.backup&kind=neq.keyinfo&order=updated_at.asc,rec_id.asc', { headers: { Range: off + '-' + (off + 499), 'Range-Unit': 'items' } });
      var rows = await r.json(); out = out.concat(rows); if (rows.length < 500) break; off += 500; if (off > 200000) throw new Error('Too many records');
    }
    return out;
  }
  /* Returns the list of "kind/rec_id" the SERVER ACCEPTED. A row the stale-write guard skipped (an older copy must never overwrite a newer one)
     is simply absent from the response, so the caller can tell and re-sync instead of wrongly believing it was saved. */
  async function push(rows) {
    var seen = {}, uniq = [], accepted = {};   /* duplicate prevention: one row per (kind, rec_id) per request */
    rows.forEach(function (r) { var k = r.kind + '/' + r.rec_id; if (seen[k] !== undefined) uniq[seen[k]] = r; else { seen[k] = uniq.length; uniq.push(r); } });
    for (var i = 0; i < uniq.length;) {
      var batch = [], size = 0;
      while (i < uniq.length && batch.length < 25 && (size + uniq[i].payload.length < 4e6 || !batch.length)) { size += uniq[i].payload.length; batch.push(uniq[i++]); }
      var body = batch.map(function (r) { var o = { kind: r.kind, rec_id: r.rec_id, payload: r.payload, deleted: !!r.deleted }; if (r.client_mod && !st.noMod) o.client_mod = r.client_mod; return o; });
      try {
        var res = await api('pft_records?on_conflict=user_id,kind,rec_id&select=kind,rec_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify(body) });
        var got = []; try { got = await res.json(); } catch (e) { got = null; }
        if (Array.isArray(got)) got.forEach(function (g) { accepted[g.kind + '/' + g.rec_id] = 1; }); else batch.forEach(function (r) { accepted[r.kind + '/' + r.rec_id] = 1; });
      } catch (e) {
        if (!st.noMod && e.status === 400 && /client_mod/i.test(e.detail || '')) { st.noMod = true; i -= batch.length; continue; }   /* database not migrated yet: still works, without the server-side stale-write guard */
        throw e;
      }
    }
    return accepted;
  }

  /* Optimistic concurrency (the real "never overwrite newer cloud data" guarantee):
       - a record that is NEW to the cloud is inserted only if nobody inserted it meanwhile (ignore-duplicates; a clash is reported back)
       - a record that already exists is updated ONLY IF its version (updated_at) is still the one we pulled (PATCH ... &updated_at=eq.<version>)
     Anything the server refuses is returned as not accepted; the caller keeps the record unsynced and the next pass pulls and merges it. */
  async function pushChecked(rows, vers) {
    var accepted = {}, news = [], upd = [];
    rows.forEach(function (r) { (vers[r.kind + '/' + r.rec_id] ? upd : news).push(r); });
    for (var i = 0; i < news.length;) {
      var batch = [], size = 0;
      while (i < news.length && batch.length < 25 && (size + news[i].payload.length < 4e6 || !batch.length)) { size += news[i].payload.length; batch.push(news[i++]); }
      var body = batch.map(function (r) { var o = { kind: r.kind, rec_id: r.rec_id, payload: r.payload, deleted: !!r.deleted }; if (r.client_mod && !st.noMod) o.client_mod = r.client_mod; return o; });
      try {
        var res = await api('pft_records?on_conflict=user_id,kind,rec_id&select=kind,rec_id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify(body) });
        (await res.json()).forEach(function (g) { accepted[g.kind + '/' + g.rec_id] = 1; });
      } catch (e) { if (!st.noMod && e.status === 400 && /client_mod/i.test(e.detail || '')) { st.noMod = true; i -= batch.length; continue; } throw e; }
    }
    for (var j = 0; j < upd.length; j++) {
      var r2 = upd[j], key = r2.kind + '/' + r2.rec_id, b2 = { payload: r2.payload, deleted: !!r2.deleted };
      if (r2.client_mod && !st.noMod) b2.client_mod = r2.client_mod;
      var path = 'pft_records?kind=eq.' + encodeURIComponent(r2.kind) + '&rec_id=eq.' + encodeURIComponent(r2.rec_id) + '&updated_at=eq.' + encodeURIComponent(vers[key]) + '&select=kind,rec_id';
      try {
        var r3 = await api(path, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(b2) }), got = await r3.json();
        if (Array.isArray(got) && got.length) accepted[key] = 1;
      } catch (e) { if (!st.noMod && e.status === 400 && /client_mod/i.test(e.detail || '')) { st.noMod = true; delete b2.client_mod; j--; continue; } throw e; }
    }
    return accepted;
  }

  /* ---------- encryption key ---------- */
  async function loadKey() {
    if (st.key) return true;
    try { var k = await kvGet('ckey'); if (k) { st.key = k; return true; } } catch (e) {}
    return false;
  }
  async function fetchKeyinfo() {
    var r = await api('pft_records?select=payload&kind=eq.keyinfo&rec_id=eq.k');
    var rows = await r.json(); return rows.length ? JSON.parse(rows[0].payload) : null;
  }
  async function unlockWith(pass, create) {
    var info = st.keyinfo || await fetchKeyinfo();
    if (create) {
      if (info) throw new Error('An encryption passphrase already exists for this account. Enter it instead.');
      if (pass.length < 10) throw new Error('Use at least 10 characters for the encryption passphrase.');
      var salt = K.randomSalt(), key = await K.deriveKey(pass, salt);
      info = { salt: salt, iter: K.PBKDF2_ITER, verifier: await K.encrypt(key, 'pft-ok', 'keyinfo/k') };
      await push([{ kind: 'keyinfo', rec_id: 'k', payload: JSON.stringify(info), deleted: false }]);
      st.keyinfo = info; st.key = key; try { await kvPut('ckey', key); } catch (e) {} return;
    }
    if (!info) throw new Error('No encryption passphrase exists yet. Create one.');
    var k2 = await K.deriveKey(pass, info.salt, info.iter);
    var ok = false; try { ok = (await K.decrypt(k2, info.verifier, 'keyinfo/k')) === 'pft-ok'; } catch (e) {}
    if (!ok) throw new Error('Wrong encryption passphrase.');
    st.keyinfo = info; st.key = k2; try { await kvPut('ckey', k2); } catch (e) {}
  }

  /* ---------- sync state (what both sides agreed on). Kept in IndexedDB (not LocalStorage) so it can never fill the small settings store. ---------- */
  var ssKey = function () { return 'syncstate:' + (st.sess && st.sess.uid); };
  async function getSS() {
    if (st.ss && st.ss._k === ssKey()) return st.ss;
    var o = null;
    try { if (PS && PS.P.db) o = await PS.kvGet(ssKey()); } catch (e) {}
    if (!o) { try { o = JSON.parse(ls(ssKey()) || 'null'); } catch (e) {} }
    st.ss = Object.assign({ at: 0, synced: {}, mods: {}, seen: {} }, o || {}); st.ss._k = ssKey(); return st.ss;
  }
  async function putSS(o) {
    st.ss = o; o._k = ssKey();
    try { if (PS && PS.P.db) { await PS.kvPut(ssKey(), o); return; } } catch (e) {}
    ls(ssKey(), JSON.stringify(o));
  }
  /* note when each local record last changed on THIS device (used only to settle a true clash on one record) */
  function stamp(local, ss) {
    var now = Date.now(), firstObs = !ss.at && !Object.keys(ss.seen || {}).length, seen = {};
    ss.mods = ss.mods || {}; ss.seen = ss.seen || {};
    local.forEach(function (r) { seen[r.key] = r.hash; if (ss.seen[r.key] !== r.hash) ss.mods[r.key] = firstObs ? 0 : now; });
    ss.seen = seen; return ss;
  }
  function countPending(local, ss) {
    var sy = ss.synced || {}, n = 0, L = {};
    local.forEach(function (r) { L[r.key] = 1; if (!sy[r.key] || sy[r.key].hash !== r.hash) n++; });
    Object.keys(sy).forEach(function (k) { if (!L[k]) n++; });
    return n;
  }
  function fp(local) { try { return K.chash((local || K.buildRecords(S)).map(function (r) { return r.key + r.hash; }).join('|')); } catch (e) { return ''; } }
  function ok_() { return ON && st.sess && st.key; }

  /* ---------- retry with back-off ---------- */
  function scheduleRetry() {
    clearTimeout(st.retryT); if (!ok_()) return;
    var wait = Math.min(15 * 60000, 30000 * Math.pow(2, Math.min(st.retries, 5)));
    st.retryT = setTimeout(function () { syncNow(false); }, wait);
  }

  async function syncNow(manual) {
    if (!ok_()) { if (ON && st.sess && !st.key) { st.sync = 'locked'; if (manual) rerender(); } return; }
    if (st.busy) { st.again = true; return; }
    if (!navigator.onLine) { st.sync = 'offline'; st.syncMsg = 'You are offline. Changes are saved on this device and will sync automatically when the internet is back.'; rerender(); return; }
    st.busy = true; st.sync = 'syncing'; st.syncMsg = 'Syncing...'; st.guard = null; rerender();
    var startFp = '';
    try {
      var ss = await getSS(), now = Date.now(), local = K.buildRecords(S), synced = ss.synced || {};
      startFp = fp(local);
      var first = !ss.at, pristine = first && K.isPristine(S), degraded = !(typeof IDB !== 'undefined' && IDB.ready);
      stamp(local, ss);
      var rows = await pullAll(), remote = [], bad = 0, vers = {};
      for (var i = 0; i < rows.length; i++) {
        var w = rows[i], key = w.kind + '/' + w.rec_id;
        if (!K.ID_RE.test(w.rec_id) || K.KINDS.indexOf(w.kind) < 0) { bad++; continue; }
        vers[key] = w.updated_at;
        if (w.deleted) { remote.push({ key: key, kind: w.kind, rec_id: w.rec_id, deleted: true, hash: 'del', mod: Date.parse(w.updated_at) || 0 }); vers[key] = w.updated_at; continue; }
        try { var env = await K.decrypt(st.key, w.payload, key); remote.push({ key: key, kind: w.kind, rec_id: w.rec_id, data: env.d, hash: K.hashOf(env.d), mod: env.m || 0 }); vers[key] = w.updated_at; }
        catch (e) { bad++; }   /* tampered or wrong-key record: never applied */
      }
      if (bad && !remote.length && rows.length) throw new Error('None of the cloud records could be decrypted. Is the encryption passphrase the one you created?');
      var p = K.plan(local, remote, synced, first, ss.mods, { pristine: pristine });
      if (degraded) p.tomb = [];   /* database not trusted this session: never propagate deletions */
      /* mass-delete guard: a restore, a failed load or a bug must never wipe the cloud copy */
      var nSynced = Object.keys(synced).length;
      if (p.tomb.length > 3 && p.tomb.length > nSynced * 0.25 && !st.allowDel) {
        st.guard = { keys: p.tomb.slice(), n: p.tomb.length };
        throw Object.assign(new Error('Sync paused: ' + p.tomb.length + ' records that exist in the cloud are missing on this device and would be deleted from the cloud. Choose below whether to keep the cloud copy or allow the deletion.'), { guard: true });
      }
      st.allowDel = false;
      var toApply = p.pull.concat(p.merge.map(function (m) { return { kind: m.kind, key: m.key, rec_id: m.rec_id, data: m.data, hash: m.hash, deleted: false }; }));
      if (toApply.length) {
        var cand = JSON.parse(JSON.stringify(S)); K.applyPull(cand, toApply);
        var data = { accounts: cand.accounts, stmts: cand.stmts, dec: cand.dec, ed: cand.ed, del: cand.del, cats: cand.cats, va: cand.va, keep: cand.keep, budget: cand.budget, theme: cand.theme, imps: cand.imps, undo: cand.undo, notes: cand.notes };
        var chk = checkBackup(JSON.stringify({ app: 'pft', v: 3, created: new Date().toISOString(), sum: fnv(JSON.stringify(data)), data: data }));
        if (chk.er) throw new Error('Cloud data failed validation and was NOT applied: ' + chk.er[0]);
        var theme = S.theme; S = Object.assign(DEF(), chk.N); S.theme = theme; norm();
        if (!(await persist(true))) throw new Error('The received data could not be stored on this device (' + (IDB.why || 'storage problem') + '). Free up space (Settings > Storage) and sync again. Nothing was lost.');
      }
      if (p.conflicts.length) {
        var cf = []; try { cf = JSON.parse(ls('pft_conflicts') || '[]'); } catch (e) {}
        for (var c = 0; c < p.conflicts.length; c++) { var cc = p.conflicts[c]; cf.unshift({ at: now, key: cc.key, kept: cc.kept }); if (cc.lost != null && PS && PS.P.db) { try { await PS.kvPut('lost:' + cc.key, { at: now, data: cc.lost }); } catch (e) {} } }
        ls('pft_conflicts', JSON.stringify(cf.slice(0, 30)));
      }
      var up = [];
      for (var j = 0; j < p.push.length; j++) { var r = p.push[j], mo = ss.mods[r.key] || now; up.push({ kind: r.kind, rec_id: r.rec_id, payload: await K.encrypt(st.key, { d: r.data, m: mo }, r.key), deleted: false, client_mod: mo }); }
      for (var m = 0; m < p.merge.length; m++) { var mg = p.merge[m]; up.push({ kind: mg.kind, rec_id: mg.rec_id, payload: await K.encrypt(st.key, { d: mg.data, m: now }, mg.key), deleted: false, client_mod: now }); }
      for (var t = 0; t < p.tomb.length; t++) { var kk = p.tomb[t].split('/'); up.push({ kind: kk[0], rec_id: kk.slice(1).join('/'), payload: await K.encrypt(st.key, { d: null, m: now }, p.tomb[t]), deleted: true, client_mod: now }); }
      var acc = up.length ? await pushChecked(up, vers) : {}, rejected = [];
      up.forEach(function (u) { var k = u.kind + '/' + u.rec_id; if (!acc[k]) rejected.push(k); });

      /* record exactly what both sides now agree on (what was pushed/pulled), not whatever the state is at this instant */
      var ns = {};
      p.same.forEach(function (k) { var l = local.filter(function (x) { return x.key === k; })[0]; if (l) ns[k] = { hash: l.hash }; });
      p.push.forEach(function (r) { ns[r.key] = { hash: r.hash }; });
      p.merge.forEach(function (r) { ns[r.key] = { hash: r.hash }; });
      p.pull.forEach(function (r) { if (!r.deleted) ns[r.key] = { hash: r.hash }; });
      rejected.forEach(function (k) { if (synced[k]) ns[k] = synced[k]; else delete ns[k]; });   /* the server kept a NEWER copy: not synced yet, the next pass pulls and merges it */
      var after = K.buildRecords(S), seen = {}; after.forEach(function (r) { seen[r.key] = r.hash; });
      ss.synced = ns; ss.at = now; ss.seen = seen;
      var changed = {}; after.forEach(function (r) { if (!ns[r.key] || ns[r.key].hash !== r.hash) changed[r.key] = 1; });
      await putSS(ss);
      st.pend = countPending(after, ss);
      st.last = now; st.fails = 0; st.retries = 0; clearTimeout(st.retryT);
      st.sync = 'synced'; st.fp = '';
      st.syncMsg = 'Synced. ' + toApply.length + ' received, ' + (p.push.length + p.merge.length + p.tomb.length) + ' sent' + (p.conflicts.length ? ', ' + p.conflicts.length + ' clash(es) resolved without losing data' : '') + (bad ? '. ' + bad + ' cloud record(s) skipped (could not be verified)' : '') + '.';
      if (pristine && toApply.length) { var n = S.notes && S.notes.entries ? S.notes.entries.length : 0; try { ui.msg = 'Your cloud data was restored on this device: ' + S.accounts.length + ' accounts, ' + S.stmts.length + ' statements, ' + n + ' Notes entries, categories, settings and balances.'; } catch (e) {} }
      if (toApply.length) { try { ui.my = null; } catch (e) {} }
      st.rej = rejected.length ? (st.rej || 0) + 1 : 0;
      if (rejected.length && st.rej > 4) { st.sync = 'failed'; st.syncMsg = 'Sync could not finish: ' + rejected.length + ' record(s) keep clashing with the cloud copy. Your data on this device is unchanged. Tap Retry, or check the other device.'; st.again = false; scheduleRetry(); }
      else if (rejected.length) { st.again = true; st.syncMsg += ' ' + rejected.length + ' record(s) were changed elsewhere meanwhile; merging them now.'; }
      await maybeAutoBackup();
    } catch (e) {
      var offline = !navigator.onLine || (e && e.name === 'TypeError' && /fetch|network|load/i.test(String(e.message)));
      st.fails++; st.retries++;
      st.sync = e && e.guard ? 'failed' : offline ? 'offline' : 'failed';
      st.syncMsg = e && e.guard ? e.message : offline ? 'No connection. Your changes are saved on this device and will sync automatically when you are online.' : 'Sync failed: ' + (e && e.message || e) + ' Your data on this device is unchanged. Retrying automatically.';
      if (!(e && e.guard)) scheduleRetry();
      if (!st.sess) rerender();
    } finally { st.busy = false; rerender(); if (st.again) { st.again = false; st.fp = ''; schedule(); } }
  }
  function schedule() {
    if (!ON || !st.sess) return;
    var local; try { local = K.buildRecords(S); } catch (e) { return; }
    var f = fp(local); if (f === st.fp) return;      /* nothing changed since the last check: do not loop on re-renders */
    st.fp = f;
    var ssn = st.ss; if (ssn) { st.pend = countPending(local, ssn); } else { getSS().then(function (x) { st.pend = countPending(K.buildRecords(S), x); rerender(); }); }
    if (!st.key) return;
    if (st.sync !== 'syncing' && st.sync !== 'failed' && st.sync !== 'offline') st.sync = st.pend ? 'pending' : st.sync;
    clearTimeout(st.timer); st.timer = setTimeout(function () { syncNow(false); }, 3000);
  }
  function isSynced() { return !!(ON && st.sess && st.key && st.sync === 'synced' && st.pend === 0 && !st.busy); }

  /* After a manual restore: older data must NEVER overwrite newer cloud data, and records missing from the backup must NEVER be deleted from the cloud. */
  async function afterRestore(createdMs) {
    if (!ON || !st.sess) return;
    var ss = await getSS(), local = K.buildRecords(S), mods = {}, seen = {};
    local.forEach(function (r) { mods[r.key] = createdMs || 0; seen[r.key] = r.hash; });
    await putSS({ at: 0, synced: {}, mods: mods, seen: seen }); st.fp = ''; st.pend = local.length; schedule();
  }

  /* ---------- cloud backups ---------- */
  async function backupNow(label) {
    var o = backupObj(), id = 'b_' + Date.now();
    var payload = await K.encrypt(st.key, { label: label || 'manual', counts: o.counts, backup: o }, 'backup/' + id);
    await push([{ kind: 'backup', rec_id: id, payload: payload, deleted: false }]);
    ls('pft_cbak', String(Date.now()));
    await pruneBackups(); st.backups = null;
  }
  async function maybeAutoBackup() {
    var last = +ls('pft_cbak') || 0;
    if (Date.now() - last > 864e5 && S.accounts.length + S.stmts.length + ((S.notes && S.notes.entries) || []).length > 0) { try { await backupNow('auto'); } catch (e) {} }
  }
  async function listBackups() {
    var r = await api('pft_records?select=rec_id,updated_at&kind=eq.backup&order=updated_at.desc&limit=60');
    st.backups = await r.json();
  }
  async function pruneBackups() {
    var r = await api('pft_records?select=rec_id&kind=eq.backup&order=updated_at.desc&offset=14&limit=200'), old = await r.json();
    for (var i = 0; i < old.length; i++) await api('pft_records?kind=eq.backup&rec_id=eq.' + encodeURIComponent(old[i].rec_id), { method: 'DELETE' });
  }
  async function previewBackup(id) {
    if (!K.ID_RE.test(id)) throw new Error('Invalid backup id.');
    var r = await api('pft_records?select=payload&kind=eq.backup&rec_id=eq.' + encodeURIComponent(id)), rows = await r.json();
    if (!rows.length) throw new Error('That backup no longer exists.');
    var env = await K.decrypt(st.key, rows[0].payload, 'backup/' + id);
    var res = checkBackup(JSON.stringify(env.backup));          /* same strict validation as a file restore */
    ui.rst = Object.assign({ name: 'Cloud backup ' + new Date(+id.slice(2)).toLocaleString(), createdMs: +id.slice(2) }, res);
    ui.tab = 'set';
  }

  /* ---------- UI ---------- */
  var STL = { synced: ['Synced', 'ok'], syncing: ['Syncing…', 'wn'], pending: ['Pending', 'wn'], failed: ['Sync failed', 'dg'], offline: ['Offline', 'wn'], locked: ['Cloud locked', 'wn'], idle: ['Not synced yet', 'wn'] };
  function status() {
    if (!ON) return { k: 'local', label: 'Local only', cls: 'mu' };
    if (!st.sess) return { k: 'local', label: 'Cloud: signed out', cls: 'mu' };
    if (!st.key) return { k: 'locked', label: 'Cloud locked', cls: 'wn' };
    var k = st.busy ? 'syncing' : st.sync === 'synced' && st.pend ? 'pending' : st.sync;
    var x = STL[k] || STL.idle, l = x[0];
    if ((k === 'pending' || k === 'offline' || k === 'failed') && st.pend) l += ' · ' + st.pend;
    return { k: k, label: l, cls: x[1] };
  }
  function chip() {
    var s = status(), tab = typeof ui !== 'undefined' && ui.tab;
    return '<button type="button" class="chip ' + s.cls + '" id="cloud-chip" data-c="' + (s.k === 'failed' || s.k === 'offline' || s.k === 'pending' ? 'sync' : 'chipgo') + '" data-s="' + s.k + '" aria-label="Cloud backup status: ' + esc(s.label) + '"><i></i>' + esc(s.label) + '</button>';
  }
  function welcomeNeeded() { try { return ON && !ls('pft_welcome_done') && K.isPristine(S) && (!st.sess || st.step !== 'ready' || st.sync === 'syncing' || st.sync === 'idle'); } catch (e) { return false; } }
  function lockHtml() {
    var h = '<div class="card" style="margin-top:8vh"><h2>Welcome to Personal Finance Tracker</h2>';
    if (st.err) h += '<div class="msg bad">' + esc(st.err) + '</div>';
    if (st.info) h += '<div class="msg">' + esc(st.info) + '</div>';
    if (!st.sess) {
      h += '<p class="mu"><b>New phone or first time?</b> Sign in with your owner account to restore your synced finances, or continue on this device only.</p><label class="fl">Email<input id="c-email" type="email" autocomplete="username" inputmode="email"></label><label class="fl">Password<input id="c-pw" type="password" autocomplete="current-password"></label><div class="bt" style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="pri" data-c="login"' + (st.busy ? ' disabled' : '') + '>' + (st.busy ? 'Signing in...' : 'Sign in and restore') + '</button><button data-c="skip">Continue without cloud</button></div>';
    } else if (st.step !== 'ready') {
      var make = st.step === 'create';
      h += '<p class="mu">' + (make ? 'Create an encryption passphrase. Your data is encrypted on this device before it is sent to the cloud. <b>If you lose this passphrase nobody can recover the cloud data.</b>' : 'Enter your encryption passphrase to unlock and restore your cloud data.') + '</p><label class="fl">Encryption passphrase<input id="c-pass" type="password" autocomplete="off"></label>' + (make ? '<label class="fl">Repeat passphrase<input id="c-pass2" type="password" autocomplete="off"></label>' : '') + '<div class="bt" style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="pri" data-c="unlock"' + (st.busy ? ' disabled' : '') + '>' + (make ? 'Create and continue' : 'Unlock and restore') + '</button><button data-c="logout">Sign out</button><button data-c="skip">Continue without cloud</button></div>';
    } else {
      h += '<p class="mu">' + esc(st.syncMsg || 'Restoring your data...') + '</p><div class="bt" style="margin-top:12px"><button data-c="skip">Continue</button></div>';
    }
    return h + '</div>';
  }
  /* shown on every tab: things the owner must see even outside Settings */
  function banner() {
    if (st.guard) return '<div class="msg bad" role="alert"><b>Cloud sync paused.</b> ' + st.guard.n + ' cloud records are missing on this device and would be deleted from the cloud. Nothing has been deleted.<div class="bt" style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button class="pri" data-c="keepcloud">Keep the cloud copy (bring them back)</button><button data-c="allowdel">Delete them from the cloud too</button></div></div>';
    if (ON && st.sess && !st.key) return '<div class="msg warn">Cloud backup is signed in but locked. <button data-a="tab" data-k="set">Enter your passphrase</button></div>';
    try { if (ON && !st.sess && !ls('pft_welcome_done') && K.isPristine(S)) return ''; if (!ON && !ls('pft_welcome_done') && K.isPristine(S)) return '<div class="msg"><b>New phone?</b> Restore your data from your cloud backup (Settings &gt; Cloud backup) or from a backup file (Settings &gt; Restore). <button data-a="tab" data-k="set">Open Settings</button> <button data-c="skip">Hide</button></div>'; } catch (e) {}
    return '';
  }
  function ago(t) { if (!t) return 'never'; var m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : new Date(t).toLocaleDateString(); }
  function cfgForm() {
    return '<p class="mu" style="margin:8px 0">Optional cloud backup with your own free Supabase project. Enter only the <b>public</b> Project URL and the <b>anon / publishable</b> key (Supabase &gt; Project settings &gt; API). The <b>service_role / secret</b> key must never be entered. Your data is encrypted on this device before it is uploaded.</p><label class="fl">Project URL<input id="c-url" type="url" inputmode="url" autocomplete="off" placeholder="https://abcdxyz.supabase.co"></label><label class="fl">Anon / publishable key<input id="c-anon" type="password" autocomplete="off" placeholder="eyJ... or sb_publishable_..."></label>' + (st.cfgErr ? '<div class="msg bad" style="margin-top:8px">' + esc(st.cfgErr) + '</div>' : '') + '<div class="bt" style="margin-top:10px"><button class="pri" data-c="cfgsave">Connect</button></div>';
  }
  function card() {
    var nocrypto = !(window.crypto && window.crypto.subtle) ? '<div class="msg bad" role="alert"><b>Cloud backup cannot run on this page.</b> The browser does not offer encryption (Web Crypto) here, which happens when a page is not served over https or localhost. Open the app from your https address instead. Your data is not sent anywhere.</div>' : '';
    if (!ON) return '<div class="card"><h2>Cloud backup and sync</h2>' + nocrypto + '<div class="row" style="border:0;padding:0"><div class="g"><b>' + (PS && PS.P.mode === 'none' ? 'Not stored on this device' : 'Local only') + '</b><div class="mu">' + (PS && PS.P.mode === 'none' ? 'This browser gives the app no storage, so nothing stays on this phone. Cloud backup is the way to keep your data: sign in whenever you open the app and it is restored.' : 'Your data is saved on this device (IndexedDB) and works fully offline.') + '</div></div></div><div class="msg warn" style="margin-top:10px"><b>Cloud backup: NOT CONFIGURED.</b> No Supabase project is connected, so nothing is uploaded and there is no cloud copy. Your data exists only on this device: download a backup regularly.</div>' + cfgForm() + '</div>';
    var cf = []; try { cf = JSON.parse(ls('pft_conflicts') || '[]'); } catch (e) {}
    var s = status(), h = '<div class="card" id="cloud-card"><h2>Cloud backup and sync</h2>';
    if (!st.sess) {
      h += '<p class="mu">Sign in with your owner account to back up automatically and to restore on a new phone.</p>';
      if (st.err) h += '<div class="msg bad">' + esc(st.err) + '</div>';
      h += '<label class="fl">Email<input id="c-email" type="email" autocomplete="username" inputmode="email"></label><label class="fl">Password<input id="c-pw" type="password" autocomplete="current-password"></label><div class="bt" style="margin-top:12px"><button class="pri" data-c="login"' + (st.busy ? ' disabled' : '') + '>' + (st.busy ? 'Signing in...' : 'Sign in') + '</button></div>';
      return h + (SRC === 'app' ? '<div class="bt" style="margin-top:10px"><button data-c="cfgclear">Disconnect this project</button></div>' : '') + '</div>';
    }
    if (!st.key) {
      var make = st.step === 'create';
      h += '<p class="mu"><b>' + esc(st.sess.email || '') + '</b> is signed in. ' + (make ? 'Create an encryption passphrase. <b>If you lose it nobody can recover the cloud data.</b>' : 'Enter your encryption passphrase to unlock your cloud data on this device.') + '</p>' + (st.err ? '<div class="msg bad">' + esc(st.err) + '</div>' : '') + '<label class="fl">Encryption passphrase<input id="c-pass" type="password" autocomplete="off"></label>' + (make ? '<label class="fl">Repeat passphrase<input id="c-pass2" type="password" autocomplete="off"></label>' : '') + '<div class="bt" style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="pri" data-c="unlock"' + (st.busy ? ' disabled' : '') + '>' + (make ? 'Create and continue' : 'Unlock') + '</button><button data-c="logout">Sign out</button></div></div>';
      return h;
    }
    h += '<div class="row" style="border:0;padding:0"><div class="g"><b>' + esc(st.sess.email || '') + '</b><div class="mu"><span class="chip ' + s.cls + '" style="pointer-events:none"><i></i>' + esc(s.label) + '</span> ' + (st.last ? 'Last synced ' + ago(st.last) : 'Not synced yet') + '</div></div><button class="pri" data-c="sync"' + (st.busy ? ' disabled' : '') + '>' + (s.k === 'failed' ? 'Retry now' : 'Sync now') + '</button></div>';
    if (st.syncMsg) h += '<p class="mu" style="margin:8px 0 0">' + esc(st.syncMsg) + '</p>';
    if (st.guard) h += '<div class="msg bad" style="margin-top:10px"><b>Review needed.</b> ' + st.guard.n + ' cloud records are not on this device.<div class="bt" style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button class="pri" data-c="keepcloud">Keep the cloud copy (bring them back)</button><button class="dg" data-c="allowdel">Delete them from the cloud too</button></div></div>';
    h += '<p class="mu" style="margin:8px 0 0">Everything is encrypted in this browser before upload; the server only stores ciphertext. Changes are saved on this device first, then synced automatically a few seconds later. Offline changes are kept as Pending and sent when you are back online.</p>';
    h += '<div class="bt" style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button data-c="bak">Back up to cloud now</button><button data-c="baklist">Backup history</button><button data-c="logout">Sign out</button></div>';
    if (st.backups) h += '<div style="margin-top:10px">' + (st.backups.length ? st.backups.map(function (b) { return '<div class="row"><div class="g">' + esc(new Date(+String(b.rec_id).slice(2)).toLocaleString()) + '</div><button data-c="prev" data-k="' + esc(b.rec_id) + '">Review and restore</button></div>'; }).join('') : '<p class="mu">No cloud backups yet.</p>') + '</div>';
    if (cf.length) h += '<p class="mu" style="margin:10px 0 0">' + cf.length + ' sync clash(es) were settled without losing data (settings are merged; for a record edited on two devices the newer edit is kept and the older version is saved on this device). <button data-c="lostdl">Download replaced versions</button></p>';
    return h + '</div>';
  }

  async function act(a, k) {
    try {
      if (a === 'login') {
        var em = (($('#c-email') || {}).value || '').trim(), pw = ($('#c-pw') || {}).value || '';   /* read BEFORE re-rendering */
        st.err = ''; st.busy = true; rerender();
        try { await signIn(em, pw); await afterLogin(); } finally { st.busy = false; }
      } else if (a === 'unlock') {
        var p1 = ($('#c-pass') || {}).value || '', p2 = $('#c-pass2'), p2v = p2 ? p2.value : null;   /* read BEFORE re-rendering */
        st.err = ''; st.busy = true; rerender();
        try {
          if (st.step === 'create' && p2v !== p1) throw new Error('The two passphrases do not match.');
          await unlockWith(p1, st.step === 'create'); st.step = 'ready'; st.busy = false; syncNow(true);
        } finally { st.busy = false; }
      } else if (a === 'logout') { await signOut(); st.err = ''; st.sync = 'idle'; st.ss = null; st.info = 'Signed out. Your data stays on this device. Sign in again any time to resume cloud backup.'; try { ls('pft_welcome_done', '1'); } catch (e) {} }
      else if (a === 'skip') { ls('pft_welcome_done', '1'); }
      else if (a === 'chipgo') { try { ui.tab = 'set'; } catch (e) {} }
      else if (a === 'cfgsave') {
        var u = (($('#c-url') || {}).value || '').trim(), an = (($('#c-anon') || {}).value || '').trim(), er = checkCfg(u, an);
        if (er) { st.cfgErr = er; } else { st.cfgErr = ''; ls('pft_cfg', JSON.stringify({ url: u.replace(/\/+$/, ''), anon: an })); applyCfg(); st.info = 'Connected to your Supabase project. Sign in below.'; }
      } else if (a === 'cfgclear') { await signOut(); ls('pft_cfg', null); applyCfg(); st.sync = 'idle'; }
      else if (a === 'sync') { st.retries = 0; await syncNow(true); return; }
      else if (a === 'allowdel') { st.allowDel = true; await syncNow(true); return; }
      else if (a === 'keepcloud') { var ss = await getSS(); (st.guard && st.guard.keys || []).forEach(function (kk) { delete ss.synced[kk]; }); await putSS(ss); st.guard = null; await syncNow(true); return; }
      else if (a === 'lostdl') {
        var out = {}; try { var keys = await PS.kvKeys(); for (var i = 0; i < keys.length; i++) if (String(keys[i]).indexOf('lost:') === 0) out[keys[i]] = await PS.kvGet(keys[i]); } catch (e) {}
        dl('Finance-Tracker-replaced-versions-' + new Date().toISOString().slice(0, 10) + '.json', 'application/json', JSON.stringify(out, null, 1));
      }
      else if (a === 'bak') { await backupNow('manual'); st.syncMsg = 'Backup saved to the cloud.'; await listBackups(); }
      else if (a === 'baklist') { await listBackups(); }
      else if (a === 'prev') { await previewBackup(k); }
    } catch (e) { st.err = String(e && e.message || e); if (st.sess && st.key) { st.syncMsg = st.err; st.err = ''; } }
    rerender();
  }
  async function afterLogin() {
    if (await loadKey()) { st.step = 'ready'; syncNow(true); return; }
    st.keyinfo = await fetchKeyinfo(); st.step = st.keyinfo ? 'unlock' : 'create';
  }

  document.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-c]'); if (b && !b.disabled) act(b.dataset.c, b.dataset.k); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.closest && e.target.closest('.card') && (e.target.id === 'c-pw' || e.target.id === 'c-pass' || e.target.id === 'c-pass2')) act(!st.sess ? 'login' : 'unlock'); });
  g.addEventListener('online', function () { st.retries = 0; st.fp = ''; clearTimeout(st.retryT); if (ok_()) syncNow(false); });
  g.addEventListener('offline', function () { if (ok_()) { st.sync = 'offline'; rerender(); } });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { st.fp = ''; schedule(); } });

  loadSess();
  g.PFTCloud = {
    on: ON,
    gate: function () { return welcomeNeeded(); },
    lockHtml: lockHtml, banner: banner, card: function () { return card(); }, chip: chip, schedule: schedule, isSynced: isSynced, afterRestore: afterRestore, status: status, syncNow: syncNow, applyCfg: applyCfg,
    _state: function () { return { sync: st.sync, pend: st.pend, step: st.step, last: st.last, retries: st.retries, msg: st.syncMsg, guard: !!st.guard, key: !!st.key, sess: !!st.sess }; },
    init: async function () { if (!ON) return; loadSess(); if (st.sess) { try { await afterLogin(); } catch (e) { st.step = 'unlock'; st.err = navigator.onLine ? String(e.message || e) : ''; if (!navigator.onLine) st.sync = 'offline'; } } rerender(); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
