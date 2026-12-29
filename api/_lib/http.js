function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
async function readJson(req, limit = 20000) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return null; } }
  const chunks = []; let size = 0;
  for await (const ch of req) { size += ch.length; if (size > limit) return null; chunks.push(ch); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return null; }
}
// Raw request body exactly as sent (needed to check Stripe's signature).
// Reads the stream first and never touches req.body before that, because Vercel's req.body
// getter would parse the JSON and use up the stream.
async function readRaw(req) {
  const chunks = [];
  try {
    if (!req.readableEnded) for await (const ch of req) chunks.push(typeof ch === 'string' ? Buffer.from(ch) : ch);
  } catch {}
  if (chunks.length) return Buffer.concat(chunks).toString('utf8');
  if (req.rawBody) return Buffer.isBuffer(req.rawBody) ? req.rawBody.toString('utf8') : String(req.rawBody);
  const b = req.body;
  if (Buffer.isBuffer(b)) return b.toString('utf8');
  if (typeof b === 'string') return b;
  return '';
}
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}
function siteUrl(req) {
  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0];
  return process.env.SITE_URL || `${proto}://${req.headers.host}`;
}
module.exports = { send, readJson, readRaw, sameOrigin, siteUrl };
