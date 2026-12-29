// POST /api/stripe-webhook: Stripe tells us about payments, renewals and cancellations.
// In Stripe > Developers > Webhooks, send these events here:
//   checkout.session.completed, checkout.session.async_payment_succeeded,
//   invoice.paid, customer.subscription.updated, customer.subscription.deleted
const supa = require('./_lib/supa');
const { stripe, verifyWebhook } = require('./_lib/stripe');
const { PLANS, TOPUPS } = require('./_lib/plans');
const { send, readRaw } = require('./_lib/http');

const LIVE = ['active', 'trialing', 'past_due'];
const iso = s => s ? new Date(s * 1000).toISOString() : null;

async function userFor(obj, customerId) {
  const id = obj && obj.metadata && obj.metadata.user_id;
  if (id) return id;
  if (customerId) { const p = await supa.findProfile(`stripe_customer_id=eq.${encodeURIComponent(customerId)}`); if (p) return p.id; }
  return null;
}

// Copy a subscription's plan and status onto the user's profile
async function syncSubscription(sub) {
  const userId = await userFor(sub, sub.customer);
  if (!userId) { console.warn('no user for subscription', sub.id); return null; }
  const item = sub.items && sub.items.data && sub.items.data[0];
  const key = item && item.price && item.price.lookup_key;
  const plan = PLANS[key];
  const periodEnd = (item && item.current_period_end) || sub.current_period_end;
  if (!LIVE.includes(sub.status)) {
    await supa.updateProfile(userId, { subscription_status: sub.status, plan: null, plan_name: null, plan_interval: null, plan_credits: 0, credits: 0, next_grant_at: null, cancel_at_period_end: false, period_end: iso(periodEnd) });
    return { userId, plan: null };
  }
  await supa.updateProfile(userId, {
    stripe_customer_id: sub.customer, subscription_id: sub.id, subscription_status: sub.status,
    plan: plan ? key : null, plan_name: plan ? plan.name : null, plan_interval: plan ? plan.interval : null, plan_credits: plan ? plan.credits : 0,
    period_end: iso(periodEnd), cancel_at_period_end: !!sub.cancel_at_period_end,
  });
  return { userId, plan, key };
}

async function handle(event) {
  const o = event.data.object;
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      if (o.mode === 'payment' && o.metadata && o.metadata.kind === 'topup') {
        if (o.payment_status !== 'paid') return;
        const pack = TOPUPS[o.metadata.item];
        const userId = await userFor(o, o.customer) || o.client_reference_id;
        if (pack && userId) await supa.rpc('add_topup_credits', { p_user: userId, p_amount: pack.credits, p_ref: 'topup:' + o.id });
      } else if (o.mode === 'subscription' && o.subscription) {
        const userId = o.client_reference_id || await userFor(o, o.customer);
        if (userId && o.customer) await supa.updateProfile(userId, { stripe_customer_id: o.customer });
        await syncSubscription(await stripe('GET', 'subscriptions/' + o.subscription));
      }
      return;
    }
    case 'invoice.paid': {
      const subId = (o.parent && o.parent.subscription_details && o.parent.subscription_details.subscription) || o.subscription;
      if (!subId) return;
      const r = await syncSubscription(await stripe('GET', 'subscriptions/' + subId));
      if (!r || !r.plan) return;
      if (!['subscription_create', 'subscription_cycle', 'subscription_update'].includes(o.billing_reason)) return;
      const fresh = await supa.rpc('grant_plan_credits', { p_user: r.userId, p_amount: r.plan.credits, p_ref: 'invoice:' + o.id });
      if (fresh && r.plan.interval === 'year') await supa.updateProfile(r.userId, { next_grant_at: new Date(Date.now() + 30.44 * 864e5).toISOString() });
      return;
    }
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      await syncSubscription(o);
      return;
  }
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  const raw = await readRaw(req);
  const secret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  if (!verifyWebhook(raw, req.headers['stripe-signature'], secret)) {
    console.error('webhook signature check failed', { bodyLength: raw.length, hasSecret: !!secret, secretStart: secret.slice(0, 6) });
    return send(res, 400, { error: 'bad_signature', bodyLength: raw.length, hasSecret: !!secret });
  }
  let event; try { event = JSON.parse(raw); } catch { return send(res, 400, { error: 'bad_json' }); }
  try { await handle(event); send(res, 200, { received: true }); }
  catch (e) { console.error('webhook failed', event.type, e); send(res, 500, { error: 'retry' }); } // Stripe retries on 500
};
module.exports.config = { api: { bodyParser: false } };
