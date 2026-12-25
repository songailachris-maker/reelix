// Public settings the browser needs: login keys (safe to share) and the visitor's currency.
const { currencyFor, country } = require('./_lib/currency');
const supabaseUrl = require('./_lib/sburl');
module.exports = (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'private, no-store'); // currency depends on the visitor's country
  res.end(JSON.stringify({
    supabaseUrl: supabaseUrl() || null,
    supabaseKey: process.env.SUPABASE_ANON_KEY || null,
    payments: !!process.env.STRIPE_SECRET_KEY,
    currency: currencyFor(req),
    country: country(req) || null,
  }));
};
