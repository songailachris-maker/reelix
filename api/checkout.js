// POST /api/checkout { item: "pro_yearly" | "business_1600_monthly" | "topup300" }
// Creates a Stripe Checkout page (Managed Payments: Stripe is the seller and handles tax).
const supa = require('./_lib/supa');
const logEvent = require('./_lib/events');
const { stripe, priceByLookup, configured } = require('./_lib/stripe');
const { PLANS, TOPUPS } = require('./_lib/plans');
const { send, readJson, sameOrigin, siteUrl } = require('./_lib/http');
const { currencyFor } = require('./_lib/currency');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  if (!sameOrigin(req)) return send(res, 403, { error: 'forbidden' });
  if (!configured() || !supa.configured()) return send(res, 503, { error: 'not_configured', message: 'Subscriptions open soon.' });
  const user = await supa.getUser(supa.bearer(req));
  if (!user) return send(res, 401, { error: 'login', message: 'Log in to choose a plan.' });
  const body = await readJson(req);
  const item = body && String(body.item || '');
  const plan = PLANS[item], topup = TOPUPS[item];
  if (!plan && !topup) return send(res, 400, { error: 'bad_request', message: 'Unknown plan.' });

  try {
    const p = await supa.ensureProfile(user);
    const subscribed = ['active', 'trialing', 'past_due'].includes(p.subscription_status);
    const base = siteUrl(req);

    // Already subscribed and picking a plan: change it in the billing portal instead of starting a second subscription
    if (plan && subscribed && p.stripe_customer_id) {
      const portal = await stripe('POST', 'billing_portal/sessions', { customer: p.stripe_customer_id, return_url: base + '/account' });
      return send(res, 200, { url: portal.url, portal: true });
    }
    if (topup && !subscribed) return send(res, 403, { error: 'needs_plan', message: 'Credit packs are for subscribers. Choose a plan first.' });

    // One Stripe customer per Reelix account
    let customer = p.stripe_customer_id;
    if (!customer) {
      const c = await stripe('POST', 'customers', { email: user.email, metadata: { user_id: user.id } });
      customer = c.id;
      await supa.updateProfile(user.id, { stripe_customer_id: customer });
    }
    const price = await priceByLookup(item);
    if (!price) return send(res, 503, { error: 'not_configured', message: 'This plan is not set up yet.' });

    const params = {
      mode: plan ? 'subscription' : 'payment',
      customer,
      client_reference_id: user.id,
      line_items: [{ price: price.id, quantity: 1 }],
      currency: currencyFor(req), // charge in euros in Europe, dollars elsewhere (each price has both)
      managed_payments: { enabled: true },
      success_url: base + '/account?checkout=success',
      cancel_url: base + '/pricing?checkout=cancelled',
      metadata: { user_id: user.id, item, kind: plan ? 'plan' : 'topup' },
    };
    if (plan) params.subscription_data = { metadata: { user_id: user.id, item } };
    else params.payment_intent_data = { metadata: { user_id: user.id, item } };
    let session;
    try { session = await stripe('POST', 'checkout/sessions', params); }
    catch (e) {
      // If Stripe refuses the currency choice, let Stripe pick the currency itself
      if (/currency/i.test(String(e.message))) { delete params.currency; session = await stripe('POST', 'checkout/sessions', params); }
      else throw e;
    }
    await logEvent('checkout', { user_id: user.id, path: item });
    send(res, 200, { url: session.url });
  } catch (e) {
    console.error('checkout failed', e.message);
    const where = /^supabase/.test(e.message) ? 'database' : 'stripe';
    const detail = (e.data && e.data.error && e.data.error.message) || (e.data && e.data.message) || String(e.message).slice(0, 200);
    send(res, 502, { error: where, message: "Couldn't open checkout. Try again in a moment.", detail: `${where}: ${detail}` });
  }
};
