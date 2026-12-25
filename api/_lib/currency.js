// Euros for visitors in Europe, US dollars for everyone else.
const EUROPE = new Set(['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE',
  'IS','LI','NO','CH','GB','AD','MC','SM','VA','ME','AL','BA','MK','RS','MD','UA','XK']);
function country(req) { return String(req.headers['x-vercel-ip-country'] || '').toUpperCase(); }
function currencyFor(req) { return EUROPE.has(country(req)) ? 'eur' : 'usd'; }
module.exports = { currencyFor, country };
