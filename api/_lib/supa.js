// Small Supabase helpers for the server (no extra packages).
// Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (the secret key, sb_secret_...), SUPABASE_ANON_KEY (the publishable key, sb_publishable_...)
// New sb_ keys go only in the apikey header (they aren't JWTs); legacy eyJ... keys also work.
const URL_ = require('./sburl');
const KEY = () => process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const configured = () => !!(URL_() && KEY());

async function call(path, { method = 'GET', body, headers = {}, raw, timeout = 15000 } = {}) {
  const r = await fetch(URL_() + path, {
    method,
    headers: { apikey: KEY(), ...(KEY().startsWith('sb_') ? {} : { Authorization: `Bearer ${KEY()}` }), ...(raw ? {} : { 'Content-Type': 'application/json' }), ...headers },
    body: raw ? body : body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  const text = await r.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) { const e = new Error('supabase ' + r.status + ' ' + text.slice(0, 300)); e.status = r.status; e.data = data; throw e; }
  return data;
}

// Returns { id, email } for a valid login token, or null
async function getUser(token) {
  if (!token || !configured()) return null;
  try {
    const r = await fetch(URL_() + '/auth/v1/user', {
      headers: { apikey: process.env.SUPABASE_ANON_KEY || KEY(), Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return null;
    const u = await r.json();
    return u && u.id ? { id: u.id, email: u.email } : null;
  } catch { return null; }
}
function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : null;
}

async function getProfile(id) {
  const rows = await call(`/rest/v1/profiles?id=eq.${encodeURIComponent(id)}&select=*`);
  return rows && rows[0] || null;
}
async function ensureProfile(user) {
  let p = await getProfile(user.id);
  if (!p) {
    await call('/rest/v1/profiles', { method: 'POST', body: { id: user.id, email: user.email }, headers: { Prefer: 'resolution=ignore-duplicates' } });
    p = await getProfile(user.id);
  }
  return p;
}
async function findProfile(filter) {
  const rows = await call(`/rest/v1/profiles?${filter}&select=*&limit=1`);
  return rows && rows[0] || null;
}
async function updateProfile(id, patch) {
  return call(`/rest/v1/profiles?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: { ...patch, updated_at: new Date().toISOString() }, headers: { Prefer: 'return=minimal' } });
}
async function rpc(fn, args) { return call(`/rest/v1/rpc/${fn}`, { method: 'POST', body: args }); }
async function insert(table, row) { return call(`/rest/v1/${table}`, { method: 'POST', body: row, headers: { Prefer: 'return=minimal' } }); }
async function select(path) { return call(`/rest/v1/${path}`); }
// PATCH rows matching a filter; returns the rows that changed (empty if none matched)
async function patch(pathWithFilter, body) { return call(`/rest/v1/${pathWithFilter}`, { method: 'PATCH', body, headers: { Prefer: 'return=representation' } }); }

// Private storage bucket "generations"
async function upload(path, buf, contentType) {
  return call(`/storage/v1/object/generations/${path}`, { method: 'POST', body: buf, raw: true, timeout: 45000, headers: { 'Content-Type': contentType, 'x-upsert': 'true' } });
}
async function signedUrl(path, seconds = 300, downloadName) {
  const d = await call(`/storage/v1/object/sign/generations/${path}`, { method: 'POST', body: { expiresIn: seconds } });
  const u = URL_() + '/storage/v1' + (d.signedURL || d.signedUrl);
  return downloadName ? u + (u.includes('?') ? '&' : '?') + 'download=' + encodeURIComponent(downloadName) : u;
}

module.exports = { configured, getUser, bearer, getProfile, ensureProfile, findProfile, updateProfile, rpc, insert, select, patch, upload, signedUrl };
