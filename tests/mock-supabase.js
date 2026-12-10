// In-memory stand-in for a Supabase project (GoTrue + PostgREST subset) used by tests/sync.js.
// It mirrors supabase/schema.sql: LWW on updated_at, counters only via the append-only ledger (idempotent),
// owner-only record_secrets, owner-write collections, owner-only deletes of protected rows, audit role stamping.
const http = require('http');
const { URL } = require('url');

const OWNER_WRITE = new Set(['formulas', 'expensesList', 'factoryExpenses', 'kpiTargets', 'users', 'employees', 'settings',
  'pos', 'suppliers', 'supplierReceipts', 'supplierPayments', 'purchaseReturns', 'packProfiles', 'ownerDraws', 'reps', 'repPayouts']);
const PROTECTED = new Set(['invoices', 'sales', 'customerReceipts', 'customerPayouts', 'creditNotes', 'deposits',
  'supplierReceipts', 'supplierPayments', 'purchaseReturns', 'pos', 'batches', 'ownerDraws', 'quotes', 'vanLoads', 'repPayouts']);
const COUNTERS = { materials: ['stock'], packaging: ['stock'], batches: ['sold', 'custody'] };

function createMockSupabase() {
  const st = {
    users: new Map(),            // email -> {id,email,password}
    workspaces: new Map(),       // id -> {id,name}
    members: [],                 // {workspace_id,user_id,role,display_name}
    invites: new Map(),          // code -> {workspace_id,role,used}
    records: new Map(),          // ws|c|id -> row
    secrets: new Map(),
    ledger: new Map(),           // ws|id -> row
    audit: new Map(),
    log: [],                     // {method,path,uid,table,rows}
    faults: [],                  // queued: {table, mode:'after'|'before', status}
    lastAt: 0
  };
  let seq = 0;
  const id = (p) => p + '-' + (++seq).toString(36) + Math.random().toString(36).slice(2, 6);
  const now = () => { let t = Date.now(); if (t <= st.lastAt) t = st.lastAt + 1; st.lastAt = t; return new Date(t).toISOString(); };
  const role = (ws, uid) => { const m = st.members.find((x) => x.workspace_id === ws && x.user_id === uid); return m ? m.role : null; };
  const tms = (x) => Date.parse(x);
  class HttpErr extends Error { constructor(status, msg, code) { super(msg); this.status = status; this.code = code; } }

  function addUser(email, password) { const u = { id: id('user'), email, password }; st.users.set(email, u); return u; }
  function token(u) { return { access_token: 'tok-' + u.id, refresh_token: 'ref-' + u.id, expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: u.id, email: u.email } }; }

  function upsert(table, rows, uid) {
    const map = table === 'records' ? st.records : st.secrets;
    // validate every row first (a statement is all-or-nothing, like Postgres)
    const plan = [];
    for (const r of rows) {
      const rl = role(r.workspace_id, uid);
      if (!rl) throw new HttpErr(403, 'new row violates row-level security policy for table "' + table + '"', '42501');
      if (table === 'record_secrets' && rl !== 'owner') throw new HttpErr(403, 'new row violates row-level security policy for table "record_secrets"', '42501');
      if (table === 'records' && rl !== 'owner' && OWNER_WRITE.has(r.collection)) throw new HttpErr(403, 'new row violates row-level security policy for table "records"', '42501');
      const key = r.workspace_id + '|' + r.collection + '|' + r.id;
      const old = map.get(key);
      let nu = { workspace_id: r.workspace_id, collection: r.collection, id: String(r.id), data: JSON.parse(JSON.stringify(r.data || {})), deleted: !!r.deleted, updated_at: r.updated_at, device_id: r.device_id || null };
      if (tms(nu.updated_at) > Date.now() + 300000) nu.updated_at = new Date().toISOString();
      if (old) {
        if (tms(nu.updated_at) < tms(old.updated_at) || (tms(nu.updated_at) === tms(old.updated_at) && String(nu.device_id || '') < String(old.device_id || ''))) { plan.push(null); continue; }
        if (table === 'records') for (const f of COUNTERS[nu.collection] || []) if (f in old.data) nu.data[f] = old.data[f];
        if (nu.deleted && !old.deleted && PROTECTED.has(nu.collection) && rl !== 'owner') throw new HttpErr(403, 'only the owner can delete ' + nu.collection + ' records', '42501');
        if (old.deleted && !nu.deleted && rl !== 'owner') { plan.push(null); continue; }
      }
      plan.push([key, nu]);
    }
    for (const x of plan) if (x) { x[1].updated_by = uid; x[1].server_at = now(); map.set(x[0], x[1]); }
  }
  function ledgerInsert(rows, uid) {
    for (const r of rows) if (!role(r.workspace_id, uid)) throw new HttpErr(403, 'new row violates row-level security policy for table "ledger"', '42501');
    for (const r of rows) {
      const key = r.workspace_id + '|' + r.id;
      if (st.ledger.has(key)) continue; // ON CONFLICT DO NOTHING
      st.ledger.set(key, Object.assign({}, r, { created_by: uid, role: role(r.workspace_id, uid), server_at: now() }));
      const rk = r.workspace_id + '|' + r.collection + '|' + r.record_id, rec = st.records.get(rk);
      if (rec) { const cur = Number(rec.data[r.field]) || 0; rec.data[r.field] = Math.round((cur + Number(r.delta)) * 1e9) / 1e9; rec.server_at = now(); }
    }
  }
  function auditInsert(rows, uid) {
    for (const r of rows) if (!role(r.workspace_id, uid)) throw new HttpErr(403, 'rls audit_log', '42501');
    for (const r of rows) { const key = r.workspace_id + '|' + r.id; if (st.audit.has(key)) continue; const rl = role(r.workspace_id, uid); st.audit.set(key, Object.assign({}, r, { role: rl === 'employee' ? 'employee' : r.role, auth_user: uid, server_at: now() })); }
  }
  function pull(args, uid) {
    const ws = args.p_ws, rl = role(ws, uid); if (!rl) return [];
    const since = args.p_since ? tms(args.p_since) : -Infinity, after = args.p_after || '', lim = Math.min(Math.max(args.p_limit || 1000, 1), 5000);
    const rows = [];
    for (const r of st.records.values()) if (r.workspace_id === ws) rows.push(Object.assign({ src: 'records', k: 'r|' + r.collection + '|' + r.id }, r));
    if (rl === 'owner') for (const r of st.secrets.values()) if (r.workspace_id === ws) rows.push(Object.assign({ src: 'secrets', k: 's|' + r.collection + '|' + r.id }, r));
    return rows.filter((r) => tms(r.server_at) > since || (tms(r.server_at) === since && r.k > after))
      .sort((a, b) => tms(a.server_at) - tms(b.server_at) || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0)).slice(0, lim)
      .map((r) => ({ src: r.src, collection: r.collection, id: r.id, data: JSON.parse(JSON.stringify(r.data)), deleted: r.deleted, updated_at: r.updated_at, server_at: r.server_at, k: r.k }));
  }
  function rpc(fn, a, uid) {
    const email = ([...st.users.values()].find((x) => x.id === uid) || {}).email || null;
    if (fn === 'create_workspace') { const ws = id('ws'); st.workspaces.set(ws, { id: ws, name: a.p_name }); st.members.push({ workspace_id: ws, user_id: uid, role: 'owner', display_name: a.p_display_name, email, created_at: now() }); return ws; }
    if (fn === 'remove_member' || fn === 'set_member_role') {
      if (role(a.p_ws, uid) !== 'owner') throw new HttpErr(403, 'owner only', '42501');
      if (a.p_user === uid) throw new HttpErr(400, 'you cannot change yourself');
      const i = st.members.findIndex((x) => x.workspace_id === a.p_ws && x.user_id === a.p_user); if (i < 0) throw new HttpErr(400, 'not a member');
      if (fn === 'remove_member') st.members.splice(i, 1); else { if (!['owner', 'employee'].includes(a.p_role)) throw new HttpErr(400, 'invalid role'); st.members[i].role = a.p_role; }
      return null;
    }
    if (fn === 'revoke_invite') { const i = st.invites.get(a.p_code); if (!i || role(i.workspace_id, uid) !== 'owner') throw new HttpErr(403, 'owner only', '42501'); if (!i.used) st.invites.delete(a.p_code); return null; }
    if (fn === 'create_invite') { if (role(a.p_ws, uid) !== 'owner') throw new HttpErr(403, 'owner only'); const c = id('inv'); st.invites.set(c, { workspace_id: a.p_ws, role: a.p_role || 'employee', used: false, expires_at: new Date(Date.now() + 7 * 864e5).toISOString() }); return c; }
    if (fn === 'join_workspace') { const i = st.invites.get(a.p_code); if (!i || i.used) throw new HttpErr(400, 'invalid or expired invite'); i.used = true; if (!role(i.workspace_id, uid)) st.members.push({ workspace_id: i.workspace_id, user_id: uid, role: i.role, display_name: a.p_display_name, email, created_at: now() }); return i.workspace_id; }
    if (fn === 'pull_changes') return pull(a, uid);
    throw new HttpErr(404, 'no function ' + fn);
  }

  const server = http.createServer((req, res) => {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const send = (status, obj) => { res.writeHead(status, Object.assign({ 'Content-Type': 'application/json' }, cors)); res.end(obj === undefined ? '' : JSON.stringify(obj)); };
      try {
        const u = new URL(req.url, 'http://x'), j = body ? JSON.parse(body) : null;
        if (!req.headers.apikey) throw new HttpErr(401, 'no apikey');
        if (u.pathname === '/auth/v1/token') {
          if (u.searchParams.get('grant_type') === 'password') { const usr = st.users.get(j.email); if (!usr || usr.password !== j.password) throw new HttpErr(400, 'Invalid login credentials'); return send(200, token(usr)); }
          const usr = [...st.users.values()].find((x) => 'ref-' + x.id === j.refresh_token); if (!usr) throw new HttpErr(400, 'bad refresh'); return send(200, token(usr));
        }
        if (u.pathname === '/auth/v1/signup') { if (st.users.has(j.email)) throw new HttpErr(400, 'User already registered'); return send(200, token(addUser(j.email, j.password))); }
        const m = /^Bearer tok-(.+)$/.exec(req.headers.authorization || ''); if (!m) throw new HttpErr(401, 'JWT missing');
        const uid = m[1], path = u.pathname.replace('/rest/v1/', '');
        const fault = st.faults.length && st.faults[0].table === path ? st.faults.shift() : null;
        if (fault && fault.mode === 'before') throw new HttpErr(fault.status || 500, 'injected failure');
        st.log.push({ method: req.method, path, uid, rows: Array.isArray(j) ? j.length : 0 });
        let out;
        if (path.startsWith('rpc/')) out = rpc(path.slice(4), j || {}, uid);
        else if (path === 'records' || path === 'record_secrets') { upsert(path, j, uid); out = undefined; }
        else if (path === 'ledger') { ledgerInsert(j, uid); out = undefined; }
        else if (path === 'audit_log') { auditInsert(j, uid); out = undefined; }
        else if (path === 'workspace_members' && req.method === 'GET') {
          // RLS: own membership rows, or every row of a workspace the caller owns
          const eq = (k) => { const v = u.searchParams.get(k); return v ? v.replace(/^eq\./, '') : null; };
          const userId = eq('user_id'), wsId = eq('workspace_id');
          out = st.members.filter((x) => (x.user_id === uid || role(x.workspace_id, uid) === 'owner') && (!userId || x.user_id === userId) && (!wsId || x.workspace_id === wsId))
            .map((x) => ({ workspace_id: x.workspace_id, user_id: x.user_id, role: x.role, display_name: x.display_name, email: x.email, created_at: x.created_at, workspaces: { name: (st.workspaces.get(x.workspace_id) || {}).name } }));
        } else if (path === 'workspace_invites' && req.method === 'GET') {
          const wsId = (u.searchParams.get('workspace_id') || '').replace(/^eq\./, '');
          out = role(wsId, uid) === 'owner' ? [...st.invites.entries()].filter(([, i]) => i.workspace_id === wsId && !i.used).map(([code, i]) => ({ code, role: i.role, expires_at: i.expires_at })) : [];
        } else throw new HttpErr(404, 'unknown ' + path);
        if (fault && fault.mode === 'after') throw new HttpErr(fault.status || 500, 'injected failure after commit');
        return send(out === undefined ? 201 : 200, out);
      } catch (e) { return send(e.status || 500, { message: e.message, code: e.code || null }); }
    });
  });
  return {
    st, addUser,
    listen: () => new Promise((r) => server.listen(0, '127.0.0.1', () => r('http://127.0.0.1:' + server.address().port))),
    close: () => new Promise((r) => server.close(() => r())),
    rec: (c, rid) => [...st.records.values()].find((x) => x.collection === c && x.id === rid),
    sec: (c, rid) => [...st.secrets.values()].find((x) => x.collection === c && x.id === rid),
    all: (c) => [...st.records.values()].filter((x) => x.collection === c),
    allSec: (c) => [...st.secrets.values()].filter((x) => x.collection === c)
  };
}
module.exports = { createMockSupabase };
