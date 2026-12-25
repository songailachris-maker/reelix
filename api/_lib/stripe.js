// Minimal Stripe client using fetch (no extra packages). Env: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET
const crypto = require('crypto');
const API = process.env.STRIPE_API_BASE || 'https://api.stripe.com';
const VERSION = '2025-03-31.basil';
const configured = () => !!process.env.STRIPE_SECRET_KEY;

function encode(obj, prefix, out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((item, i) => typeof item === 'object' ? encode(item, `${key}[${i}]`, out) : out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(item)}`));
    else if (typeof v === 'object') encode(v, key, out);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(v)}`);
  }
  return out;
}
async function stripe(method, path, params) {
  const isGet = method === 'GET';
  const qs = params ? encode(params).join('&') : '';
  const r = await fetch(API + '/v1/' + path + (isGet && qs ? '?' + qs : ''), {
    method,
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, 'Stripe-Version': VERSION, ...(isGet ? {} : { 'Content-Type': 'application/x-www-form-urlencoded' }) },
    body: isGet ? undefined : qs,
    signal: AbortSignal.timeout(20000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error('stripe ' + r.status + ' ' + JSON.stringify(data).slice(0, 400)); e.status = r.status; e.data = data; throw e; }
  return data;
}
async function priceByLookup(key) {
  const d = await stripe('GET', 'prices', { lookup_keys: [key], active: 'true', limit: 1 });
  return d.data && d.data[0] || null;
}
// Checks the Stripe-Signature header against the raw request body
function verifyWebhook(raw, header, secret, tolerance = 300) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map(p => p.split('=')).filter(p => p.length === 2).map(([k, v]) => [k, v]));
  const sigs = header.split(',').filter(p => p.startsWith('v1=')).map(p => p.slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > tolerance) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
  return sigs.some(s => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}
module.exports = { stripe, priceByLookup, verifyWebhook, configured };
