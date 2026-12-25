// GET /api/me: the logged-in user's plan, credits and recent images
const supa = require('./_lib/supa');
const { send } = require('./_lib/http');
module.exports = async (req, res) => {
  const user = await supa.getUser(supa.bearer(req));
  if (!user) return send(res, 401, { error: 'login', message: 'Please log in.' });
  try {
    const p = await supa.ensureProfile(user);
    const gens = await supa.select(`generations?user_id=eq.${user.id}&select=id,prompt,mode,ratio,width,height,created_at&order=created_at.desc&limit=30`);
    const active = ['active', 'trialing', 'past_due'].includes(p.subscription_status);
    send(res, 200, {
      email: user.email,
      plan: active ? { key: p.plan, name: p.plan_name, interval: p.plan_interval, credits: p.plan_credits, status: p.subscription_status, periodEnd: p.period_end, cancelAtPeriodEnd: p.cancel_at_period_end, nextCredits: p.plan_interval === 'year' ? p.next_grant_at : p.period_end } : null,
      credits: p.credits + p.topup_credits,
      planCredits: p.credits,
      topupCredits: p.topup_credits,
      hasBilling: !!p.stripe_customer_id,
      generations: gens || [],
    });
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'server', message: "Couldn't load your account. Try again in a moment." });
  }
};
