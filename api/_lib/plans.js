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

// Video models. perSec = credits per second of video. Cost = ceil(seconds x perSec).
// fal cost per second (Dec 2026): Wan 3.0 $0.10 (720p) / $0.20 (1080p), Seedance 2.0 $0.30, Seedance 2.5 $0.47 (720p).
const VIDEO_MODELS = {
  standard: { name: 'Standard 720p', model: 'Wan 3.0', perSec: 2.5, resolution: '720p', durations: [5, 10, 15, 30],
              t2v: 'alibaba/wan-3.0/text-to-video', i2v: 'alibaba/wan-3.0/image-to-video', family: 'wan' },
  fullhd:   { name: 'Full HD 1080p', model: 'Wan 3.0', perSec: 5, resolution: '1080p', durations: [5, 10, 15, 30],
              t2v: 'alibaba/wan-3.0/text-to-video', i2v: 'alibaba/wan-3.0/image-to-video', family: 'wan' },
  premium:  { name: 'Premium 720p', model: 'Seedance 2.0', perSec: 6, resolution: '720p', durations: [5, 10, 15],
              t2v: 'bytedance/seedance-2.0/text-to-video', i2v: 'bytedance/seedance-2.0/image-to-video', family: 'seedance' },
  ultra:    { name: 'Ultra 720p', model: 'Seedance 2.5', perSec: 10, resolution: '720p', durations: [5, 10, 15, 30],
              t2v: 'bytedance/seedance-2.5/text-to-video', i2v: 'bytedance/seedance-2.5/image-to-video', family: 'seedance' },
};
// Which video models each plan can use (by the start of the plan key)
function videoAccess(planKey) {
  const k = String(planKey || '');
  if (k.startsWith('business_3200')) return ['standard', 'fullhd', 'premium', 'ultra'];
  if (k.startsWith('business_')) return ['standard', 'fullhd', 'premium'];
  if (k.startsWith('pro_')) return ['standard', 'premium'];
  if (k.startsWith('starter_')) return ['standard'];
  return [];
}
const videoCost = (model, seconds) => Math.ceil(seconds * VIDEO_MODELS[model].perSec);
module.exports = { PLANS, TOPUPS, TAX_CODE, IMAGE_COST, VIDEO_MODELS, videoAccess, videoCost };
