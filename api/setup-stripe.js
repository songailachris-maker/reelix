// One-time setup: creates the Reelix products and prices in Stripe.
// Visit https://www.getreelix.ai/api/setup-stripe?secret=YOUR_ADMIN_SECRET once. Safe to run again.
const crypto = require('crypto');
const { stripe, priceByLookup, configured } = require('./_lib/stripe');
const { PLANS, TOPUPS, TAX_CODE } = require('./_lib/plans');
const { send } = require('./_lib/http');

const PRODUCTS = {
  starter: { name: 'Reelix Starter', description: '120 credits a month for AI images and videos', keys: ['starter_monthly', 'starter_yearly'] },
  pro: { name: 'Reelix Pro', description: '350 credits a month for AI images and videos', keys: ['pro_monthly', 'pro_yearly'] },
  business_800: { name: 'Reelix Business 800', description: '800 credits a month for AI images and videos', keys: ['business_800_monthly', 'business_800_yearly'] },
  business_1600: { name: 'Reelix Business 1,600', description: '1,600 credits a month for AI images and videos', keys: ['business_1600_monthly', 'business_1600_yearly'] },
  business_3200: { name: 'Reelix Business 3,200', description: '3,200 credits a month for AI images and videos', keys: ['business_3200_monthly', 'business_3200_yearly'] },
  topup100: { name: 'Reelix credits: 100', description: 'Extra credits for Reelix subscribers', keys: ['topup100'] },
  topup300: { name: 'Reelix credits: 300', description: 'Extra credits for Reelix subscribers', keys: ['topup300'] },
  topup600: { name: 'Reelix credits: 600', description: 'Extra credits for Reelix subscribers', keys: ['topup600'] },
};

module.exports = async (req, res) => {
  const given = String((req.query && req.query.secret) || new URL(req.url, 'http://x').searchParams.get('secret') || '');
  const secret = process.env.ADMIN_SECRET || '';
  if (!secret || given.length !== secret.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(secret))) return send(res, 401, { error: 'unauthorized' });
  if (!configured()) return send(res, 503, { error: 'STRIPE_SECRET_KEY is missing' });
  const log = [];
  try {
    for (const [pid, p] of Object.entries(PRODUCTS)) {
      let product = null;
      for (const key of p.keys) {
        if (await priceByLookup(key)) { log.push(`${key}: already exists`); continue; }
        if (!product) {
          const found = await stripe('GET', 'products/search', { query: `metadata['reelix_id']:'${pid}'` });
          product = found.data && found.data[0] || await stripe('POST', 'products', { name: p.name, description: p.description, tax_code: TAX_CODE, metadata: { reelix_id: pid } });
        }
        const def = PLANS[key] || TOPUPS[key];
        // Same number in both currencies: $19 for the US and the rest of the world, €19 in Europe
        const params = { product: product.id, currency: 'usd', unit_amount: def.amount, lookup_key: key, tax_behavior: 'exclusive',
          currency_options: { eur: { unit_amount: def.amount, tax_behavior: 'exclusive' } }, metadata: { credits: def.credits } };
        if (PLANS[key]) params.recurring = { interval: def.interval };
        await stripe('POST', 'prices', params);
        log.push(`${key}: created`);
      }
    }
    send(res, 200, { ok: true, log });
  } catch (e) { console.error(e); send(res, 500, { ok: false, log, error: String(e.message).slice(0, 400) }); }
};
