// Reelix plans and credit packs. Prices in cents: the same number in US dollars and euros. Keys match the Stripe price "lookup keys".
const PLANS = {
  starter_monthly:       { name: 'Starter', interval: 'month', amount: 1900,   credits: 120 },
  starter_yearly:        { name: 'Starter', interval: 'year',  amount: 18000,  credits: 120 },
  pro_monthly:           { name: 'Pro', interval: 'month', amount: 4900,   credits: 350 },
  pro_yearly:            { name: 'Pro', interval: 'year',  amount: 46800,  credits: 350 },
  business_800_monthly:  { name: 'Business 800', interval: 'month', amount: 9900,   credits: 800 },
  business_800_yearly:   { name: 'Business 800', interval: 'year',  amount: 94800,  credits: 800 },
  business_1600_monthly: { name: 'Business 1,600', interval: 'month', amount: 18900,  credits: 1600 },
  business_1600_yearly:  { name: 'Business 1,600', interval: 'year',  amount: 178800, credits: 1600 },
  business_3200_monthly: { name: 'Business 3,200', interval: 'month', amount: 35900,  credits: 3200 },
  business_3200_yearly:  { name: 'Business 3,200', interval: 'year',  amount: 346800, credits: 3200 },
};
const TOPUPS = {
  topup100: { name: '100 credits', amount: 1500, credits: 100 },
  topup300: { name: '300 credits', amount: 3900, credits: 300 },
  topup600: { name: '600 credits', amount: 6900, credits: 600 },
};
// Stripe tax code: AI as a service, cloud based, business use (eligible for Managed Payments)
const TAX_CODE = 'txcd_10105002';
const IMAGE_COST = 1; // credits per standard image
module.exports = { PLANS, TOPUPS, TAX_CODE, IMAGE_COST };
