// GET /api/admin-stats?days=30: everything for the owner dashboard, in one call.
// Only the owner's login can use it. Env: ADMIN_EMAILS (comma separated; defaults to the owner's email),
// EUR_USD (optional, used only to add euro and dollar amounts together; default 1.15).
const supa = require('./_lib/supa');
const { stripe, configured: stripeOn } = require('./_lib/stripe');
const { send } = require('./_lib/http');

const admins = () => String(process.env.ADMIN_EMAILS || 'songaila.chris@gmail.com').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
const FEE_RATE = 0.11, FEE_FIXED = 0.30; // rough Stripe + Managed Payments + card/currency fees

async function listAll(path, params, max = 1000) {
  const out = []; let starting_after;
  while (out.length < max) {
    const page = await stripe('GET', path, { limit: 100, ...params, starting_after });
    out.push(...page.data);
    if (!page.has_more || !page.data.length) break;
    starting_after = page.data[page.data.length - 1].id;
  }
  return out;
}

async function stripeStats(days) {
  if (!stripeOn()) return { error: 'Stripe is not connected.' };
  const since = Math.floor(Date.now() / 1000) - days * 86400;
  const [charges, subsActive, subsPastDue] = await Promise.all([
    listAll('charges', { 'created[gte]': since }),
    listAll('subscriptions', { status: 'active', 'expand[0]': 'data.customer' }),
    listAll('subscriptions', { status: 'past_due' }),
  ]);
  const paid = charges.filter(c => c.status === 'succeeded' && c.paid);
  const byCur = {}, daily = {};
  let payments = 0, refunds = 0;
  for (const c of paid) {
    const cur = c.currency, amt = (c.amount - (c.amount_refunded || 0)) / 100;
    byCur[cur] = (byCur[cur] || 0) + amt;
    if (c.amount_refunded) refunds++;
    if (amt > 0) payments++;
    const d = new Date(c.created * 1000).toISOString().slice(0, 10);
    daily[d] = daily[d] || {}; daily[d][cur] = (daily[d][cur] || 0) + amt;
  }
  const mrr = {};
  for (const s of [...subsActive, ...subsPastDue]) {
    for (const it of s.items.data) {
      const p = it.price, months = p.recurring && p.recurring.interval === 'year' ? 12 * (p.recurring.interval_count || 1) : (p.recurring ? p.recurring.interval_count || 1 : 1);
      mrr[s.currency] = (mrr[s.currency] || 0) + (p.unit_amount * (it.quantity || 1)) / 100 / months;
    }
  }
  const recent = paid.slice(0, 10).map(c => ({
    at: c.created * 1000, amount: c.amount / 100, refunded: (c.amount_refunded || 0) / 100, currency: c.currency,
    email: (c.billing_details && c.billing_details.email) || c.receipt_email || '', what: c.description || '',
  }));
  return { revenue: byCur, daily, payments, refunds, mrr, subscribers: subsActive.length + subsPastDue.length, pastDue: subsPastDue.length, recent };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!supa.configured()) return send(res, 503, { error: 'not_configured', message: 'The database is not connected.' });
  const user = await supa.getUser(supa.bearer(req));
  if (!user) return send(res, 401, { error: 'login', message: 'Log in to see the dashboard.' });
  if (!admins().includes(String(user.email || '').toLowerCase())) return send(res, 403, { error: 'forbidden', message: 'This page is only for the Reelix owner.' });

  const days = [7, 30, 90].includes(Number(new URL(req.url, 'http://x').searchParams.get('days'))) ? Number(new URL(req.url, 'http://x').searchParams.get('days')) : 30;
  const eurUsd = Number(process.env.EUR_USD || 1.15);
  const [db, st] = await Promise.all([
    supa.rpc('admin_stats', { p_days: days }).catch(e => ({ error: String(e.message).slice(0, 300) })),
    stripeStats(days).catch(e => ({ error: String(e.message).slice(0, 300) })),
  ]);

  // Money in US dollars (euros converted at EUR_USD) so it can be added up
  const toUsd = o => Object.entries(o || {}).reduce((a, [c, v]) => a + (c === 'eur' ? v * eurUsd : v), 0);
  let summary = null;
  if (!st.error && !db.error) {
    const gross = toUsd(st.revenue);
    const fees = gross * FEE_RATE + st.payments * FEE_FIXED;
    const ai = Number(db.totals.ai_cost || 0);
    summary = { gross: +gross.toFixed(2), fees: +fees.toFixed(2), ai: +ai.toFixed(2), profit: +(gross - fees - ai).toFixed(2), mrr: +toUsd(st.mrr).toFixed(2) };
    for (const day of db.daily) day.revenue = +toUsd(st.daily[day.d]).toFixed(2);
  }
  send(res, 200, { days, eurUsd, db, stripe: st, summary, generatedAt: new Date().toISOString() });
};
