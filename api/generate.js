// Reelix image generator: POST /api/generate
// Text to image, Image to image and URL to image.
// Calls fal.ai (Seedream 4.5, 2K), returns a high-quality on-screen preview, and gives each visitor 1 free image.
// The full 2K original is never sent to the browser; only a preview up to 1600px.
//
// Environment variables (Vercel > Project > Settings > Environment Variables):
//   FAL_KEY        required. Your fal.ai API key.
//   FREE_SECRET    recommended. Any long random text; signs the "free image used" cookie.
//   FREE_DAILY_CAP optional. Max free images per day across all visitors (default 300).
//   UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL + KV_REST_API_TOKEN)
//                  optional but recommended. Adds the 1-per-visitor check by IP and the daily cap.

const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');
const sharp = require('sharp');
const supa = require('./_lib/supa');
const { IMAGE_COST } = require('./_lib/plans');

const FAL_BASE = process.env.FAL_BASE_URL || 'https://fal.run';
const COOKIE = 'rx_free';
const YEAR = 60 * 60 * 24 * 365;

// Seedream 4.5 sizes: about 4 MP per image (its minimum is 2560x1440 worth of pixels)
const SIZES = { '21:9': [3136, 1344], '16:9': [2736, 1536], '3:2': [2512, 1680], '4:3': [2368, 1776], '5:4': [2288, 1824], '1:1': [2048, 2048], '4:5': [1824, 2288], '3:4': [1776, 2368], '2:3': [1680, 2512], '9:16': [1536, 2736] };
const PREVIEW_MAX = 1600; // longest side of the preview shown on the page

// ---------- small helpers ----------
function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(body));
}
function fail(res, status, error, message) { send(res, status, { error, message }); }

function secret() {
  return process.env.FREE_SECRET || crypto.createHash('sha256').update('reelix:' + (process.env.FAL_KEY || '')).digest('hex');
}
function sign(v) { return crypto.createHmac('sha256', secret()).update(v).digest('hex').slice(0, 32); }
function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
function freeUsedByCookie(req) {
  const c = readCookie(req, COOKIE);
  if (!c) return false;
  const [v, ts, mac] = c.split('.');
  return v === '1' && !!ts && mac === sign(v + '.' + ts);
}
function freeCookie() {
  const ts = Date.now().toString(36);
  const val = '1.' + ts + '.' + sign('1.' + ts);
  return `${COOKIE}=${val}; Max-Age=${YEAR}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}
function clientIp(req) {
  const xf = (req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xf || req.headers['x-real-ip'] || (req.socket && req.socket.remoteAddress) || 'unknown';
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return null; } }
  const chunks = []; let size = 0;
  for await (const ch of req) { size += ch.length; if (size > 6_000_000) return null; chunks.push(ch); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return null; }
}

// ---------- optional Redis (Upstash) for IP limits and a daily cap ----------
function redisConf() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url, token } : null;
}
async function redis(cmd) {
  const conf = redisConf();
  if (!conf) return null;
  try {
    const r = await fetch(conf.url, { method: 'POST', headers: { Authorization: `Bearer ${conf.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(3000) });
    const j = await r.json();
    return j.result;
  } catch { return null; } // never block generation because the limiter is down
}

// ---------- safe page fetching for "URL to image" ----------
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}
async function assertPublicUrl(u) {
  let url;
  try { url = new URL(u); } catch { throw Object.assign(new Error('bad_url'), { code: 'bad_url' }); }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw Object.assign(new Error('bad_url'), { code: 'bad_url' });
  if (process.env.ALLOW_LOCAL_URLS === '1') return url; // local testing only
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw Object.assign(new Error('bad_url'), { code: 'bad_url' });
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }).catch(() => []);
  if (!addrs.length || addrs.some(a => isPrivateIp(a.address))) throw Object.assign(new Error('bad_url'), { code: 'bad_url' });
  return url;
}
async function fetchPage(u) {
  let url = await assertPublicUrl(u);
  for (let hop = 0; hop < 4; hop++) {
    const r = await fetch(url, {
      redirect: 'manual', signal: AbortSignal.timeout(8000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ReelixBot/1.0; +https://getreelix.ai)', Accept: 'text/html,application/xhtml+xml' },
    });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      url = await assertPublicUrl(new URL(r.headers.get('location'), url).href);
      continue;
    }
    if (!r.ok) throw Object.assign(new Error('page'), { code: 'page_unreachable' });
    const reader = r.body.getReader(); const parts = []; let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length; parts.push(value);
      if (size > 1_500_000) { reader.cancel().catch(() => {}); break; }
    }
    return { html: Buffer.concat(parts.map(p => Buffer.from(p))).toString('utf8'), base: url.href };
  }
  throw Object.assign(new Error('page'), { code: 'page_unreachable' });
}
function decodeEntities(s) {
  return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}
function metaContent(html, names) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const name of names) {
    for (const t of tags) {
      const key = (t.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i) || [])[1];
      if (key && key.toLowerCase() === name) {
        const c = (t.match(/\bcontent\s*=\s*["']([^"']*)["']/i) || [])[1];
        if (c) return decodeEntities(c.trim());
      }
    }
  }
  return null;
}
function jsonLdImage(html) {
  const blocks = html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const b of blocks) {
    try {
      const data = JSON.parse(b.replace(/^<script[^>]*>|<\/script>$/gi, ''));
      const items = [].concat(data['@graph'] || data);
      for (const it of items) {
        const img = it && it.image;
        const val = Array.isArray(img) ? img[0] : img;
        const src = val && (typeof val === 'string' ? val : val.url);
        if (src) return src;
      }
    } catch { /* ignore bad JSON-LD */ }
  }
  return null;
}
async function productFromUrl(u) {
  const { html, base } = await fetchPage(u);
  const raw = metaContent(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src']) || jsonLdImage(html) ||
    ((html.match(/<link[^>]+rel=["']image_src["'][^>]*href=["']([^"']+)["']/i) || [])[1]);
  if (!raw) throw Object.assign(new Error('noimg'), { code: 'no_product_image' });
  const image = new URL(raw, base).href;
  if (!/^https?:/.test(image)) throw Object.assign(new Error('noimg'), { code: 'no_product_image' });
  const title = (metaContent(html, ['og:title', 'twitter:title']) || ((html.match(/<title[^>]*>([^<]{1,200})<\/title>/i) || [])[1] || '')).trim();
  return { image, title: decodeEntities(title).slice(0, 120) };
}

// ---------- uploaded image for "Image to image" ----------
// Accepts a data URL from the browser, checks it really is an image, strips metadata and re-encodes it.
async function readUpload(dataUrl) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 100 || buf.length > 4_000_000) return null;
  try {
    const out = await sharp(buf, { limitInputPixels: 40_000_000 }).rotate()
      .resize({ width: 2048, height: 2048, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer();
    return 'data:image/jpeg;base64,' + out.toString('base64');
  } catch { return null; }
}

// ---------- fal.ai ----------
async function falGenerate({ prompt, ratio, images }) {
  const endpoint = images.length ? 'fal-ai/bytedance/seedream/v4.5/edit' : 'fal-ai/bytedance/seedream/v4.5/text-to-image';
  const size = SIZES[ratio];
  const body = { prompt, num_images: 1, max_images: 1, sync_mode: true, image_size: size ? { width: size[0], height: size[1] } : 'auto_2K' };
  if (images.length) body.image_urls = images;
  const r = await fetch(`${FAL_BASE}/${endpoint}`, {
    method: 'POST', signal: AbortSignal.timeout(55000),
    headers: { Authorization: `Key ${process.env.FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const detail = JSON.stringify(j).toLowerCase();
    const code = /safety|nsfw|content.?policy|moderation|sensitive/.test(detail) ? 'blocked' : 'generation_failed';
    console.error('fal error', r.status, JSON.stringify(j).slice(0, 500));
    throw Object.assign(new Error('fal'), { code });
  }
  const url = j.images && j.images[0] && j.images[0].url;
  if (!url) throw Object.assign(new Error('fal'), { code: 'generation_failed' });
  return url;
}
async function download(url) {
  if (url.startsWith('data:')) return Buffer.from(url.split(',')[1], 'base64');
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw Object.assign(new Error('dl'), { code: 'generation_failed' });
  return Buffer.from(await r.arrayBuffer());
}

// ---------- preview (no watermark; the 2K original stays on the server) ----------
async function preview(buf) {
  return sharp(buf).rotate()
    .resize({ width: PREVIEW_MAX, height: PREVIEW_MAX, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 88 })
    .toBuffer({ resolveWithObject: true });
}

// ---------- the endpoint ----------
// Builds the prompt, calls fal and returns the original image bytes
async function produce({ mode, prompt, link, ratio, upload }) {
  let imageUrl = null, title = '';
  const productLink = mode === 'url' ? link : (/^https?:\/\//i.test(link) ? link : '');
  if (productLink) ({ image: imageUrl, title } = await productFromUrl(productLink));
  const style = 'Realistic commercial product photography for a social media ad, natural light, sharp focus. Do not add any text, logos or watermarks.';
  let fullPrompt;
  if (upload) {
    fullPrompt = `Use the first image as the starting point. ${prompt || 'Turn it into a polished, high-quality advertising image.'}` +
      (imageUrl ? ` The second image shows the product${title ? ` (${title})` : ''}: keep that product exactly as it looks, with the same shape, colours, label and proportions.` : ' Keep any product in the image exactly as it looks: same shape, colours, label and proportions.') +
      ` ${style}`;
  } else if (imageUrl) {
    fullPrompt = `Using the product shown in the reference image${title ? ` (${title})` : ''}, create a new advertising image. Scene: ${prompt || 'a clean, bright lifestyle setting that suits the product'}. Keep the product exactly as it looks: same shape, colours, label and proportions. ${style}`;
  } else {
    fullPrompt = `${prompt}. ${style}`;
  }
  const outUrl = await falGenerate({ prompt: fullPrompt, ratio, images: [upload, imageUrl].filter(Boolean) });
  return download(outUrl);
}
function errorReply(res, e) {
  const code = e.code || 'generation_failed';
  if (!e.code) console.error(e);
    const messages = {
      bad_url: "That link doesn't look like a public product page. Check it and try again.",
      page_unreachable: "Couldn't open that page. Check the link, or try another product page.",
      no_product_image: "Couldn't find a product photo on that page. Try the product's own page, not a category or home page.",
      blocked: "That request can't be generated. Try describing it differently.",
      generation_failed: "Couldn't generate the image this time. Nothing was used up, so try again.",
    };
  return fail(res, code === 'generation_failed' ? 502 : 422, code, messages[code] || messages.generation_failed);
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', 'Use POST.');
  // Only accept calls from this site's own pages
  const origin = req.headers.origin;
  if (origin) { try { if (new URL(origin).host !== req.headers.host) return fail(res, 403, 'forbidden', 'Not allowed.'); } catch { return fail(res, 403, 'forbidden', 'Not allowed.'); } }
  if (req.headers['x-requested-with'] !== 'reelix') return fail(res, 403, 'forbidden', 'Not allowed.');
  if (!process.env.FAL_KEY) return fail(res, 503, 'not_configured', 'Image generation is not switched on yet.');

  const body = await readBody(req);
  if (!body) return fail(res, 400, 'bad_request', 'Something was wrong with the request. Refresh the page and try again.');
  const mode = ['url', 'image'].includes(body.mode) ? body.mode : 'text';
  const prompt = String(body.prompt || '').trim().slice(0, 1000);
  const link = String(body.link || '').trim().slice(0, 2000);
  const ratio = String(body.ratio || '1:1');
  if (mode === 'text' && prompt.length < 3) return fail(res, 400, 'bad_request', 'Describe the image you want to generate.');
  if (mode === 'url' && !/^https?:\/\//i.test(link)) return fail(res, 400, 'bad_request', 'Enter a full link, starting with https://');
  let upload = null;
  if (mode === 'image') {
    upload = await readUpload(body.image);
    if (!upload) return fail(res, 400, 'bad_request', 'Upload a JPG, PNG or WebP image to start from.');
  }

  // Logged-in users with credits: a paid generation, saved in full resolution to their account
  const user = supa.configured() ? await supa.getUser(supa.bearer(req)) : null;
  let profile = null;
  if (user) { try { profile = await supa.ensureProfile(user); } catch (e) { console.error(e); } }
  if (profile && profile.credits + profile.topup_credits >= IMAGE_COST) {
    const id = crypto.randomUUID();
    let left;
    try { left = await supa.rpc('spend_credits', { p_user: user.id, p_amount: IMAGE_COST, p_reason: 'image', p_ref: 'gen:' + id }); }
    catch (e) { return fail(res, 402, 'no_credits', "You're out of credits. Top up or upgrade your plan to keep creating."); }
    try {
      const original = await produce({ mode, prompt, link, ratio, upload });
      const meta = await sharp(original).metadata();
      const ext = meta.format === 'png' ? 'png' : meta.format === 'webp' ? 'webp' : 'jpg';
      const path = `${user.id}/${id}.${ext}`;
      await supa.upload(path, original, ext === 'jpg' ? 'image/jpeg' : 'image/' + ext);
      await supa.insert('generations', { id, user_id: user.id, kind: 'image', mode, prompt: prompt.slice(0, 500), ratio, credits: IMAGE_COST, path, width: meta.width, height: meta.height });
      const { data, info } = await preview(original);
      return send(res, 200, { image: 'data:image/webp;base64,' + data.toString('base64'), width: info.width, height: info.height, paid: true, id, credits: left });
    } catch (e) {
      await supa.rpc('refund_credits', { p_user: user.id, p_amount: IMAGE_COST, p_ref: 'refund:' + id }).catch(err => console.error('refund failed', err));
      return errorReply(res, e);
    }
  }

  // Everyone else: 1 free preview per visitor
  const usedMsg = user ? "You're out of credits. Choose a plan or top up to keep creating." : "You've used your free image. Choose a plan to keep creating.";
  if (freeUsedByCookie(req)) return fail(res, 402, user ? 'no_credits' : 'free_used', usedMsg);
  const ipKey = 'rx:free:ip:' + crypto.createHmac('sha256', secret()).update(clientIp(req)).digest('hex').slice(0, 24);
  if (await redis(['GET', ipKey])) return fail(res, 402, user ? 'no_credits' : 'free_used', usedMsg);
  const dayKey = 'rx:free:day:' + new Date().toISOString().slice(0, 10);
  const count = await redis(['INCR', dayKey]);
  if (count === 1) await redis(['EXPIRE', dayKey, 60 * 60 * 48]);
  const cap = Number(process.env.FREE_DAILY_CAP || 300);
  if (typeof count === 'number' && count > cap) {
    await redis(['DECR', dayKey]);
    return fail(res, 429, 'busy', "Today's free previews are all used up. Try again tomorrow, or join the waitlist.");
  }
  try {
    const original = await produce({ mode, prompt, link, ratio, upload });
    const { data, info } = await preview(original);
    await redis(['SET', ipKey, '1', 'EX', YEAR]);
    return send(res, 200, { image: 'data:image/webp;base64,' + data.toString('base64'), width: info.width, height: info.height, free: true }, { 'Set-Cookie': freeCookie() });
  } catch (e) {
    await redis(['DECR', dayKey]);
    return errorReply(res, e);
  }
};
