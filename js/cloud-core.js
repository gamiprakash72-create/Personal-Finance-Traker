/* Cloud core: end-to-end encryption helpers and the sync merge planner. No network, no DOM, no app globals,
   so it runs identically in the browser and in Node (tests/unit.test.js).

   ENCRYPTION: records are encrypted in the browser with AES-256-GCM before they are sent. The key comes from a
   passphrase that only the owner knows (PBKDF2-SHA256, 310,000 iterations, random salt). The server (and anyone
   who reads the database) only ever sees ciphertext. A lost passphrase cannot be recovered by anyone.
   This is real cryptographic confidentiality + integrity (GCM tag, record id bound as associated data); it is
   not the old FNV checksum, which is only an accidental-corruption check. */
(function (g) {
  'use strict';
  var subtle = (g.crypto && g.crypto.subtle) || null;
  var PBKDF2_ITER = 310000;
  var ID_RE = /^[A-Za-z0-9_:\-]{1,80}$/;

  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function need() { if (!subtle) throw new Error('This browser has no Web Crypto support (needs HTTPS).'); }

  function randomSalt() { return b64(g.crypto.getRandomValues(new Uint8Array(16))); }

  async function deriveKey(pass, saltB64, iter) {
    need();
    var base = await subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    /* extractable=false: the raw key bytes can never be read back out of the CryptoKey object */
    return subtle.deriveKey({ name: 'PBKDF2', salt: unb64(saltB64), iterations: iter || PBKDF2_ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function encrypt(key, obj, aad) {
    need();
    var iv = g.crypto.getRandomValues(new Uint8Array(12));
    var ct = await subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: new TextEncoder().encode(aad) }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return 'v1.' + b64(iv) + '.' + b64(new Uint8Array(ct));
  }

  async function decrypt(key, payload, aad) {
    need();
    var p = String(payload).split('.');
    if (p.length !== 3 || p[0] !== 'v1') throw new Error('Unknown record format');
    var pt = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(p[1]), additionalData: new TextEncoder().encode(aad) }, key, unb64(p[2]));
    return JSON.parse(new TextDecoder().decode(pt));
  }

  /* cheap non-cryptographic hash, ONLY used to notice that a record changed (never for security) */
  function chash(str) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) { var c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }

  function safeId(prefix, id) {
    var s = String(id).replace(/[^A-Za-z0-9_\-]/g, function (c) { return '_x' + c.charCodeAt(0).toString(16) + '_'; });
    return (prefix + s).slice(0, 80);
  }

  /* 1.3.2: Notes are NOT one big record any more. Every Notes entry is its own record ('note'), every deleted-bin entry too ('ntrash'),
     and the Notes rules/options/opening balance/reconciliation log are one small record ('m_notesmeta'). Two devices can therefore
     add different Notes entries without one overwriting the other. */
  var META = ['dec', 'ed', 'del', 'cats', 'va', 'keep', 'budget', 'imps', 'undo'];
  var KINDS = ['account', 'stmt', 'meta', 'note', 'ntrash'];

  function notesMeta(n) { if (!n || typeof n !== 'object') return null; var m = {}; Object.keys(n).forEach(function (k) { if (k !== 'entries' && k !== 'trash') m[k] = n[k]; }); return m; }

  /* canonical (key-order independent) hash: the same data always hashes the same, whatever order a device stored its fields in */
  function stable(v) { if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']'; if (v && typeof v === 'object') return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; }).map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}'; return JSON.stringify(v === undefined ? null : v); }
  function hashOf(d) { return chash(stable(d)); }

  /* Turn the app state into independent sync records. */
  function buildRecords(S) {
    var out = [];
    (S.accounts || []).forEach(function (a) { out.push(rec('account', safeId('a_', a.id), a)); });
    (S.stmts || []).forEach(function (s) { out.push(rec('stmt', safeId('s_', s.id), s)); });
    META.forEach(function (k) { out.push(rec('meta', 'm_' + k, S[k] === undefined ? null : S[k])); });   /* a field this device has not created yet syncs as null, never undefined */
    var n = S.notes && typeof S.notes === 'object' ? S.notes : null;
    if (n) {
      (n.entries || []).forEach(function (e) { out.push(rec('note', safeId('n_', e.id), e)); });
      (n.trash || []).forEach(function (e) { out.push(rec('ntrash', safeId('t_', e.id), e)); });
    }
    out.push(rec('meta', 'm_notesmeta', notesMeta(n)));
    return out;
    function rec(kind, id, data) { return { key: kind + '/' + id, kind: kind, rec_id: id, data: data, hash: hashOf(data) }; }
  }

  /* ---- never-lose merge for the small "settings-like" records (maps, lists, rules) ----
     Used when BOTH devices changed the same settings record. Nothing is dropped: maps are unioned key by key, lists are unioned
     (by id when items have one), and only a true clash on the same scalar/key is settled by `prefA` (the newer side). */
  function isObj(x) { return x && typeof x === 'object' && !Array.isArray(x); }
  function mergeVal(a, b, prefA) {
    if (a === undefined || a === null) return b === undefined ? a : b;
    if (b === undefined || b === null) return a;
    if (Array.isArray(a) && Array.isArray(b)) {
      var seen = {}, out = [], first = prefA ? a : b, second = prefA ? b : a;
      first.concat(second).forEach(function (x) { var k = isObj(x) && x.id != null ? 'id:' + x.id : JSON.stringify(x); if (!seen[k]) { seen[k] = 1; out.push(x); } });
      if (out.length && isObj(out[0]) && out.every(function (x) { return isObj(x) && typeof x.at === 'number'; })) {
        /* time-ordered lists keep their original order: undo oldest->newest, imports/log newest->oldest */
        var desc = a.length > 1 ? (a[0].at >= a[a.length - 1].at) : (b.length > 1 ? b[0].at >= b[b.length - 1].at : true);
        out.sort(function (x, y) { return desc ? y.at - x.at : x.at - y.at; });
      }
      return out;
    }
    if (isObj(a) && isObj(b)) { var o = {}; Object.keys(a).concat(Object.keys(b)).forEach(function (k) { if (!(k in o)) o[k] = mergeVal(a[k], b[k], prefA); }); return o; }
    return prefA ? a : b;
  }

    /* Decide what to do. Pure function.
     local:  buildRecords(S) result
     remote: [{key, deleted, data, hash, mod}]   (already decrypted)
     synced: {key: {hash}}  what both sides agreed on at the last successful sync
     first:  true when this device has never synced (then NOTHING local is ever deleted)
     Returns {pull:[remote recs to apply], push:[local recs to upload], tomb:[keys to tombstone],
              conflicts:[{key, kept:'local'|'remote', lost:data}], same:[keys now in agreement]} */
  function plan(local, remote, synced, first, mods, opts) {
    opts = opts || {};
    var L = {}, R = {}, keys = {}, res = { pull: [], push: [], tomb: [], conflicts: [], same: [], merge: [] };
    local.forEach(function (r) { L[r.key] = r; keys[r.key] = 1; });
    remote.forEach(function (r) { R[r.key] = r; keys[r.key] = 1; });
    Object.keys(synced || {}).forEach(function (k) { keys[k] = 1; });
    Object.keys(keys).forEach(function (k) {
      var l = L[k], r = R[k], sy = synced && synced[k], lc, rc;
      if (l && !r) { if (opts.pristine) return; res.push.push(l); return; }   /* a brand-new empty device never uploads its empty defaults */   /* new or changed locally, or missing on the server: (re)upload, never delete locally */
      if (!l && r) {
        if (r.deleted) { res.same.push(k); return; }
        if (sy && !first) {                                            /* we deleted it locally after the last sync */
          if (r.hash === sy.hash) { res.tomb.push(k); return; }        /* remote untouched: propagate our delete */
          res.pull.push(r); res.conflicts.push({ key: k, kept: 'remote', lost: null }); return;   /* remote edited: keep the data */
        }
        res.pull.push(r); return;
      }
      if (!l && !r) return;
      /* both exist */
      if (opts.pristine && !r.deleted) { if (l.hash === r.hash) res.same.push(k); else res.pull.push(r); return; }   /* new phone: the cloud copy always wins, defaults never overwrite it */
      lc = !sy || sy.hash !== l.hash;
      if (r.deleted) {
        if (first || lc) { res.push.push(l); if (lc && !first) res.conflicts.push({ key: k, kept: 'local', lost: null }); }
        else res.pull.push(r);                                         /* other device deleted it, we did not touch it */
        return;
      }
      if (l.hash === r.hash) { res.same.push(k); return; }
      rc = !sy || sy.hash !== r.hash;
      if (!lc) { res.pull.push(r); return; }
      if (!rc) { res.push.push(l); return; }
      var lm = (mods && mods[k]) || 0, rm = r.mod || 0;
      if (l.kind === 'meta') {   /* settings-like record changed on both sides: merge, lose nothing */
        var mg = mergeVal(l.data, r.data, lm > rm), mh = hashOf(mg);
        if (mh === r.hash) res.pull.push(r); else if (mh === l.hash) res.push.push(l); else res.merge.push({ key: k, kind: l.kind, rec_id: l.rec_id, data: mg, hash: mh });
        res.conflicts.push({ key: k, kept: 'merged', lost: null }); return;
      }
      if (lm > rm) { res.push.push(l); res.conflicts.push({ key: k, kept: 'local', lost: r.data }); }
      else { res.pull.push(r); res.conflicts.push({ key: k, kept: 'remote', lost: l.data }); }
    });
    return res;
  }

  /* Apply pulled records to a state object (mutates S). Remote tombstones remove the record. */
  function blankNotes() { return { v: 1, entries: [], trash: [], rules: [], seeded: 0, open: null, goal: 0, ignore: {}, log: [] }; }
  function applyPull(S, pulls) {
    pulls.forEach(function (r) {
      var kind = r.kind;
      if (kind === 'meta') {
        var f = r.rec_id.slice(2);
        if (r.deleted) return;
        if (f === 'notesmeta') { if (r.data && typeof r.data === 'object') { var cur = S.notes && typeof S.notes === 'object' ? S.notes : blankNotes(); S.notes = Object.assign({}, r.data, { entries: cur.entries || [], trash: cur.trash || [] }); } return; }
        if (f === 'notes') {   /* legacy 1.3.0 record: one blob. Merge it in by id, never replace the per-entry records */
          if (r.data && typeof r.data === 'object') { var n0 = S.notes && typeof S.notes === 'object' ? S.notes : blankNotes(), have = {}; (n0.entries || []).concat(n0.trash || []).forEach(function (e) { have[e.id] = 1; });
            (r.data.entries || []).forEach(function (e) { if (e && !have[e.id]) { n0.entries.push(e); have[e.id] = 1; } }); S.notes = n0; }
          return;
        }
        S[f] = r.data; return;
      }
      if (kind === 'note' || kind === 'ntrash') {
        var N = S.notes && typeof S.notes === 'object' ? S.notes : (S.notes = blankNotes());
        if (!Array.isArray(N.entries)) N.entries = []; if (!Array.isArray(N.trash)) N.trash = [];
        var mine = kind === 'note' ? 'entries' : 'trash', other = kind === 'note' ? 'trash' : 'entries', pre = kind === 'note' ? 'n_' : 't_', opre = kind === 'note' ? 't_' : 'n_';
        var idx = N[mine].findIndex(function (x) { return safeId(pre, x.id) === r.rec_id; });
        if (r.deleted) { if (idx >= 0) N[mine].splice(idx, 1); return; }
        if (!r.data || r.data.id == null) return;
        var oi = N[other].findIndex(function (x) { return String(x.id) === String(r.data.id); }); if (oi >= 0) N[other].splice(oi, 1);   /* an entry is either live or in the bin, never both */
        if (idx >= 0) N[mine][idx] = r.data; else N[mine].push(r.data);
        return;
      }
      var list = kind === 'account' ? 'accounts' : 'stmts';
      if (!Array.isArray(S[list])) S[list] = [];
      var key = r.key;
      var i = S[list].findIndex(function (x) { return kind + '/' + safeId(kind === 'account' ? 'a_' : 's_', x.id) === key; });
      if (r.deleted) { if (i >= 0) S[list].splice(i, 1); return; }
      if (i >= 0) S[list][i] = r.data; else S[list].push(r.data);
    });
    return S;
  }

  /* a device that has nothing of its own yet (fresh install on a new phone). Used so empty defaults never overwrite the cloud. */
  function isPristine(S) {
    var n = S.notes && typeof S.notes === 'object' ? S.notes : null;
    var emptyObj = function (o) { return !o || (typeof o === 'object' && !Object.keys(o).length); };
    var rules = n && n.rules ? n.rules.filter(function (r) { return !r.seeded; }) : [];
    return !(S.accounts && S.accounts.length) && !(S.stmts && S.stmts.length) && !(n && ((n.entries && n.entries.length) || (n.trash && n.trash.length) || rules.length || n.open || n.goal))
      && !(S.cats && S.cats.length) && !(S.budget > 0) && emptyObj(S.ed) && emptyObj(S.del) && emptyObj(S.va) && emptyObj(S.keep)
      && !(S.dec && ((S.dec.pairs && Object.keys(S.dec.pairs).length) || (S.dec.tx && Object.keys(S.dec.tx).length))) && !(S.imps && S.imps.length) && !(S.undo && S.undo.length);
  }

  var api = { PBKDF2_ITER: PBKDF2_ITER, ID_RE: ID_RE, b64: b64, unb64: unb64, randomSalt: randomSalt, deriveKey: deriveKey, encrypt: encrypt, decrypt: decrypt, chash: chash, safeId: safeId, buildRecords: buildRecords, plan: plan, applyPull: applyPull, META: META, KINDS: KINDS, mergeVal: mergeVal, hashOf: hashOf, isPristine: isPristine };
  g.PFTCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
