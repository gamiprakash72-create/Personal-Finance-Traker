/* LOCAL MOCK of the parts of Supabase the app uses (GoTrue password login + PostgREST table `pft_records`).
   It lets the browser tests exercise real network sync, retry, and a "second device" WITHOUT a Supabase account.
   !!  This is NOT Supabase.  Passing tests against it prove the app's client logic only; they do NOT prove that your
   !!  Supabase project, its RLS policies, or its network path work. See REPORT-1.3.2.md "What is NOT verified".
   It models: owner-only access (non-owner => 403), upsert on (user_id,kind,rec_id), server-side updated_at, the optional
   client_mod stale-write guard (schema/002 trigger), the kind CHECK list, payload size limit, Range paging, fault injection. */
const KINDS = ['account', 'stmt', 'meta', 'keyinfo', 'backup', 'note', 'ntrash'];
function createMock(opts) {
  opts = opts || {};
  const M = { users: {}, tokens: {}, owners: new Set(), rows: new Map(), log: [], fail: null, down: false, legacySchema: !!opts.legacySchema, clock: 1000, n: 0 };
  M.addUser = (email, password, owner = true) => { const id = 'u-' + (++M.n) + '-' + email.split('@')[0]; M.users[email] = { id, email, password }; if (owner) M.owners.add(id); return id; };
  M.rowsOf = uid => [...M.rows.values()].filter(r => r.user_id === uid);
  const tok = (u) => { const t = 'tok-' + u.id + '-' + (++M.n); M.tokens[t] = u.id; return t; };
  const authUser = h => { const a = (h.authorization || h.Authorization || '').replace(/^Bearer /, ''); return M.tokens[a] || null; };
  const J = (status, body, extra) => ({ status, headers: Object.assign({ 'content-type': 'application/json', 'access-control-allow-origin': '*' }, extra || {}), body: JSON.stringify(body) });
  M.handle = function (method, urlStr, headers, bodyText) {
    const u = new URL(urlStr), p = u.pathname; headers = Object.fromEntries(Object.entries(headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    M.log.push(method + ' ' + p + u.search.slice(0, 60));
    if (method === 'OPTIONS') return { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: '' };
    if (M.down) return { status: 0, abort: true };
    if (M.fail && M.fail.times > 0 && p.startsWith('/rest/')) { M.fail.times--; return M.fail.kind === 'abort' ? { status: 0, abort: true } : J(M.fail.status || 500, { message: 'injected failure' }); }
    let body = {}; try { body = bodyText ? JSON.parse(bodyText) : {}; } catch (e) {}
    if (p === '/auth/v1/token') {
      const gt = u.searchParams.get('grant_type');
      if (gt === 'password') { const x = M.users[body.email]; if (!x || x.password !== body.password) return J(400, { error: 'invalid_grant', message: 'Invalid login credentials' }); return J(200, { access_token: tok(x), refresh_token: 'r-' + x.id, expires_in: 3600, user: { id: x.id, email: x.email } }); }
      if (gt === 'refresh_token') { const x = Object.values(M.users).find(z => 'r-' + z.id === body.refresh_token); if (!x) return J(400, { message: 'bad refresh' }); return J(200, { access_token: tok(x), refresh_token: 'r-' + x.id, expires_in: 3600, user: { id: x.id, email: x.email } }); }
    }
    if (p === '/auth/v1/logout') return { status: 204, headers: { 'access-control-allow-origin': '*' }, body: '' };
    if (p === '/rest/v1/pft_records') {
      const uid = authUser(headers); if (!uid) return J(401, { message: 'JWT expired or missing' });
      if (!M.owners.has(uid)) return J(403, { message: 'permission denied (RLS: not the owner)' });   /* pft_is_owner() */
      if (method === 'GET') {
        let rows = M.rowsOf(uid);
        for (const [k, v] of u.searchParams) { const m = /^(eq|neq)\.(.*)$/.exec(v); if (!m || !['kind', 'rec_id'].includes(k)) continue; rows = rows.filter(r => m[1] === 'eq' ? String(r[k]) === m[2] : String(r[k]) !== m[2]); }
        const ord = u.searchParams.get('order') || ''; if (ord.startsWith('updated_at.desc')) rows.sort((a, b) => b.updated_at - a.updated_at); else rows.sort((a, b) => a.updated_at - b.updated_at || (a.rec_id < b.rec_id ? -1 : 1));
        const off = +u.searchParams.get('offset') || 0, lim = u.searchParams.get('limit') ? +u.searchParams.get('limit') : Infinity;
        const rg = /^(\d+)-(\d+)$/.exec(headers.range || ''); let a = off, b = off + lim;
        if (rg) { a = +rg[1]; b = +rg[2] + 1; }
        const sel = (u.searchParams.get('select') || '*').split(',');
        return J(200, rows.slice(a, b).map(r => sel[0] === '*' ? r : Object.fromEntries(sel.map(c => [c, c === 'updated_at' ? new Date(r.updated_at).toISOString() : r[c]]))));
      }
      if (method === 'POST') {
        const list = Array.isArray(body) ? body : [body];
        for (const r of list) {
          if (!KINDS.includes(r.kind)) return J(400, { message: 'new row violates check constraint "pft_records_kind_check"' });
          if (!/^[A-Za-z0-9_:\-]{1,80}$/.test(r.rec_id || '')) return J(400, { message: 'new row violates check constraint (rec_id)' });
          if (String(r.payload || '').length > 12000000) return J(400, { message: 'payload too large' });
          if (M.legacySchema && 'client_mod' in r) return J(400, { code: 'PGRST204', message: "Could not find the 'client_mod' column of 'pft_records' in the schema cache" });
        }
        const accepted = [];
        for (const r of list) {
          const key = uid + '|' + r.kind + '|' + r.rec_id, old = M.rows.get(key);
          if (old && /ignore-duplicates/.test(headers.prefer || '')) { M.log.push('DUP-IGNORED ' + r.kind + '/' + r.rec_id); continue; }
          if (old && !M.legacySchema && r.client_mod != null && old.client_mod != null && r.client_mod < old.client_mod) { M.log.push('STALE-IGNORED ' + r.kind + '/' + r.rec_id); continue; }   /* trigger pft_guard_stale */
          M.rows.set(key, { user_id: uid, kind: r.kind, rec_id: r.rec_id, payload: r.payload, deleted: !!r.deleted, client_mod: r.client_mod == null ? (old ? old.client_mod : null) : r.client_mod, updated_at: ++M.clock }); accepted.push({ kind: r.kind, rec_id: r.rec_id });
        }
        const wantRep = /return=representation/.test(headers.prefer || '');   /* PostgREST: RETURNING omits rows the stale-guard trigger skipped */
        return { status: 201, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' }, body: wantRep ? JSON.stringify(accepted) : '' };
      }
      if (method === 'PATCH') {   /* conditional update: filters kind, rec_id, updated_at (optimistic concurrency) */
        let rows = M.rowsOf(uid);
        for (const [k, v] of u.searchParams) { const mm = /^eq\.(.*)$/.exec(v); if (!mm) continue; if (k === 'updated_at') rows = rows.filter(r => new Date(r.updated_at).toISOString() === mm[1]); else if (['kind', 'rec_id'].includes(k)) rows = rows.filter(r => String(r[k]) === mm[1]); }
        if (M.legacySchema && 'client_mod' in body) return J(400, { code: 'PGRST204', message: "Could not find the 'client_mod' column of 'pft_records' in the schema cache" });
        const out = [];
        rows.forEach(old => { if (body.client_mod != null && old.client_mod != null && body.client_mod < old.client_mod) { M.log.push('STALE-IGNORED ' + old.kind + '/' + old.rec_id); return; } Object.assign(old, { payload: body.payload, deleted: !!body.deleted, client_mod: body.client_mod == null ? old.client_mod : body.client_mod, updated_at: ++M.clock }); out.push({ kind: old.kind, rec_id: old.rec_id }); });
        return J(200, out);
      }
      if (method === 'DELETE') {
        let rows = M.rowsOf(uid);
        for (const [k, v] of u.searchParams) { const m = /^eq\.(.*)$/.exec(v); if (m && ['kind', 'rec_id'].includes(k)) rows = rows.filter(r => String(r[k]) === m[1]); }
        rows.forEach(r => M.rows.delete(r.user_id + '|' + r.kind + '|' + r.rec_id)); return { status: 204, headers: { 'access-control-allow-origin': '*' }, body: '' };
      }
    }
    return J(404, { message: 'not found: ' + p });
  };
  /* attach to a Playwright BrowserContext so https://<project>.supabase.co/* is answered by this mock */
  M.attach = async function (ctx, host) {
    await ctx.route('https://' + host + '/**', async route => {
      const rq = route.request(), r = M.handle(rq.method(), rq.url(), rq.headers(), rq.postData());
      if (r.abort) return route.abort('internetdisconnected');
      return route.fulfill({ status: r.status, headers: r.headers, body: r.body });
    });
  };
  return M;
}
module.exports = { createMock };
