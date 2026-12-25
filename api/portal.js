// POST /api/portal: opens Stripe's billing page (change plan, cancel, update card, invoices)
const supa = require('./_lib/supa');
const { stripe, configured } = require('./_lib/stripe');
const { send, sameOrigin, siteUrl } = require('./_lib/http');
module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  if (!sameOrigin(req)) return send(res, 403, { error: 'forbidden' });
  if (!configured()) return send(res, 503, { error: 'not_configured' });
  const user = await supa.getUser(supa.bearer(req));
  if (!user) return send(res, 401, { error: 'login' });
  try {
    const p = await supa.getProfile(user.id);
    if (!p || !p.stripe_customer_id) return send(res, 404, { error: 'no_billing', message: 'No billing account yet. Choose a plan first.' });
    const s = await stripe('POST', 'billing_portal/sessions', { customer: p.stripe_customer_id, return_url: siteUrl(req) + '/account' });
    send(res, 200, { url: s.url });
  } catch (e) { console.error(e); send(res, 502, { error: 'stripe', message: "Couldn't open billing. Try again in a moment." }); }
};
