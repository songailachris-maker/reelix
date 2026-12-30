// POST /api/track: counts a page view for the owner dashboard.
// No cookies and no IP addresses are stored. "visitor" is a one-way code from the IP address,
// browser and today's date, so the same person can't be recognised from one day to the next.
const crypto = require('crypto');
const supa = require('./_lib/supa');

const BOTS = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|headless|lighthouse|monitor|curl|wget|python|node-fetch/i;

module.exports = async function handler(req, res) {
  res.statusCode = 204; res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' || !supa.configured()) return res.end();
  try {
    const ua = String(req.headers['user-agent'] || '');
    if (!ua || BOTS.test(ua)) return res.end();
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 4000) return res.end(); chunks.push(c); }
    const b = JSON.parse(Buffer.concat(chunks).toString() || '{}');
    const path = String(b.path || '/').split('?')[0].slice(0, 200);
    if (!path.startsWith('/') || path.startsWith('/admin')) return res.end();
    let ref = '';
    try { const h = new URL(String(b.ref || '')).hostname.replace(/^www\./, ''); if (h && !/getreelix\./.test(h) && h !== req.headers.host) ref = h.slice(0, 100); } catch {}
    const utm = String(b.utm || '').slice(0, 60);
    if (utm) ref = utm.toLowerCase();
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const salt = (process.env.FREE_SECRET || 'reelix') + new Date().toISOString().slice(0, 10);
    const visitor = crypto.createHash('sha256').update(salt + ip + ua).digest('hex').slice(0, 16);
    await supa.insert('site_events', {
      name: 'view', path, ref, visitor,
      country: String(req.headers['x-vercel-ip-country'] || '').slice(0, 2),
      device: /mobile|android|iphone|ipad/i.test(ua) ? 'mobile' : 'desktop',
    });
  } catch (e) { console.error('track', e.message); }
  res.end();
};
module.exports.config = { api: { bodyParser: false } };
