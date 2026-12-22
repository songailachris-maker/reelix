// Reelix image generator: POST /api/generate
// Calls fal.ai (Nano Banana), returns a watermarked preview, and gives each visitor 1 free image.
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

const FAL_BASE = process.env.FAL_BASE_URL || 'https://fal.run';
const RATIOS = ['21:9', '16:9', '3:2', '4:3', '5:4', '1:1', '4:5', '3:4', '2:3', '9:16'];
const COOKIE = 'rx_free';
const YEAR = 60 * 60 * 24 * 365;

// "reelix preview" drawn as a vector path, so the watermark needs no fonts on the server
const WM_PATH = 'M128 0H428V-636C428 -775 529 -870 667 -870C711 -870 770 -863 797 -855V-1123C770 -1129 731 -1133 700 -1133C574 -1133 471 -1061 430 -923H418V-1118H128ZM1467 22C1727 22 1905 -99 1960 -285L1688 -336C1656 -250 1577 -204 1472 -204C1321 -204 1219 -298 1212 -481H1977V-565C1977 -947 1744 -1132 1452 -1132C1125 -1132 915 -898 915 -553C915 -200 1125 22 1467 22ZM1214 -669C1226 -807 1312 -906 1455 -906C1594 -906 1673 -815 1688 -669ZM2687 22C2947 22 3125 -99 3180 -285L2908 -336C2876 -250 2797 -204 2692 -204C2541 -204 2439 -298 2432 -481H3197V-565C3197 -947 2964 -1132 2672 -1132C2345 -1132 2135 -898 2135 -553C2135 -200 2345 22 2687 22ZM2434 -669C2446 -807 2532 -906 2675 -906C2814 -906 2893 -815 2908 -669ZM3702 -1490H3402V0H3702ZM3957 0H4257V-1118H3957ZM4107 -1264C4197 -1264 4272 -1332 4272 -1418C4272 -1503 4197 -1572 4107 -1572C4016 -1572 3942 -1503 3942 -1418C3942 -1332 4016 -1264 4107 -1264ZM4426 0H4744L4868 -211C4909 -283 4942 -355 4974 -425C5007 -355 5042 -283 5084 -211L5208 0H5530L5169 -570L5514 -1118H5196L5091 -942C5049 -868 5014 -795 4981 -724C4948 -795 4914 -868 4873 -942L4772 -1118H4448L4786 -574ZM6185 418H6485V-179H6494C6536 -89 6628 19 6811 19C7069 19 7266 -185 7266 -557C7266 -939 7061 -1132 6813 -1132C6623 -1132 6535 -1019 6494 -930H6480V-1118H6185ZM6719 -222C6566 -222 6478 -356 6478 -558C6478 -761 6565 -892 6719 -892C6876 -892 6959 -754 6959 -558C6959 -361 6875 -222 6719 -222ZM7476 0H7776V-636C7776 -775 7877 -870 8015 -870C8059 -870 8118 -863 8145 -855V-1123C8118 -1129 8079 -1133 8048 -1133C7922 -1133 7819 -1061 7778 -923H7766V-1118H7476ZM8815 22C9075 22 9253 -99 9308 -285L9036 -336C9004 -250 8925 -204 8820 -204C8669 -204 8567 -298 8560 -481H9325V-565C9325 -947 9092 -1132 8800 -1132C8473 -1132 8263 -898 8263 -553C8263 -200 8473 22 8815 22ZM8562 -669C8574 -807 8660 -906 8803 -906C8942 -906 9021 -815 9036 -669ZM9845 0H10186L10599 -1118H10284L10098 -538C10067 -437 10043 -337 10020 -233C9996 -337 9971 -438 9940 -538L9752 -1118H9433ZM10758 0H11058V-1118H10758ZM10908 -1264C10998 -1264 11073 -1332 11073 -1418C11073 -1503 10998 -1572 10908 -1572C10817 -1572 10743 -1503 10743 -1418C10743 -1332 10817 -1264 10908 -1264ZM11818 22C12078 22 12256 -99 12311 -285L12039 -336C12007 -250 11928 -204 11823 -204C11672 -204 11570 -298 11563 -481H12328V-565C12328 -947 12095 -1132 11803 -1132C11476 -1132 11266 -898 11266 -553C11266 -200 11476 22 11818 22ZM11565 -669C11577 -807 11663 -906 11806 -906C11945 -906 12024 -815 12039 -669ZM12766 0H13071L13195 -431C13222 -525 13248 -653 13274 -771C13300 -654 13326 -526 13354 -431L13478 0H13783L14115 -1118H13796L13699 -705C13670 -578 13639 -437 13610 -272C13578 -438 13542 -579 13514 -705L13414 -1118H13138L13036 -705C13006 -578 12970 -436 12939 -273C12909 -439 12875 -580 12848 -705L12751 -1118H12436Z';
const WM_W = 14146;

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
  for await (const ch of req) { size += ch.length; if (size > 20000) return null; chunks.push(ch); }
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
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ReelixBot/1.0; +https://getreelix.xyz)', Accept: 'text/html,application/xhtml+xml' },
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

// ---------- fal.ai ----------
async function falGenerate({ prompt, ratio, imageUrl }) {
  const endpoint = imageUrl ? 'fal-ai/nano-banana/edit' : 'fal-ai/nano-banana';
  const body = { prompt, num_images: 1, output_format: 'jpeg' };
  if (imageUrl) { body.image_urls = [imageUrl]; body.aspect_ratio = ratio === 'Auto' ? 'auto' : ratio; }
  else body.aspect_ratio = RATIOS.includes(ratio) ? ratio : '1:1';
  const r = await fetch(`${FAL_BASE}/${endpoint}`, {
    method: 'POST', signal: AbortSignal.timeout(55000),
    headers: { Authorization: `Key ${process.env.FAL_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const detail = JSON.stringify(j).toLowerCase();
    const code = /safety|nsfw|content.?policy|moderation/.test(detail) ? 'blocked' : 'generation_failed';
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

// ---------- watermark ----------
async function watermark(buf) {
  const resized = await sharp(buf).rotate().resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = resized.info;
  const s = 20 / 1500;                 // text about 20px tall
  const tw = WM_W * s, tileW = tw + 70, tileH = 96;
  const text = (x, y) => `<path d="${WM_PATH}" transform="translate(${x} ${y}) scale(${s})" fill="#fff" fill-opacity="0.42" stroke="#000" stroke-opacity="0.18" stroke-width="${1.2 / s}"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs><pattern id="p" width="${tileW}" height="${tileH}" patternUnits="userSpaceOnUse" patternTransform="rotate(-28)">
      ${text(10, 30)}${text(10 + tileW / 2, 30 + tileH / 2)}${text(10 - tileW / 2, 30 + tileH / 2)}
    </pattern></defs>
    <rect width="100%" height="100%" fill="url(#p)"/>
  </svg>`;
  return sharp(resized.data).composite([{ input: Buffer.from(svg), top: 0, left: 0 }]).jpeg({ quality: 78 }).toBuffer({ resolveWithObject: true });
}

// ---------- the endpoint ----------
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', 'Use POST.');
  // Only accept calls from this site's own pages
  const origin = req.headers.origin;
  if (origin) { try { if (new URL(origin).host !== req.headers.host) return fail(res, 403, 'forbidden', 'Not allowed.'); } catch { return fail(res, 403, 'forbidden', 'Not allowed.'); } }
  if (req.headers['x-requested-with'] !== 'reelix') return fail(res, 403, 'forbidden', 'Not allowed.');
  if (!process.env.FAL_KEY) return fail(res, 503, 'not_configured', 'Image generation is not switched on yet.');

  const body = await readBody(req);
  if (!body) return fail(res, 400, 'bad_request', 'Something was wrong with the request. Refresh the page and try again.');
  const mode = body.mode === 'url' ? 'url' : 'text';
  const prompt = String(body.prompt || '').trim().slice(0, 1000);
  const link = String(body.link || '').trim().slice(0, 2000);
  const ratio = String(body.ratio || '1:1');
  if (mode === 'text' && prompt.length < 3) return fail(res, 400, 'bad_request', 'Describe the image you want to generate.');
  if (mode === 'url' && !/^https?:\/\//i.test(link)) return fail(res, 400, 'bad_request', 'Enter a full link, starting with https://');

  // 1 free image per visitor
  if (freeUsedByCookie(req)) return fail(res, 402, 'free_used', "You've used your free image. Choose a plan to keep creating.");
  const ipKey = 'rx:free:ip:' + crypto.createHmac('sha256', secret()).update(clientIp(req)).digest('hex').slice(0, 24);
  if (await redis(['GET', ipKey])) return fail(res, 402, 'free_used', "You've used your free image. Choose a plan to keep creating.");
  const dayKey = 'rx:free:day:' + new Date().toISOString().slice(0, 10);
  const count = await redis(['INCR', dayKey]);
  if (count === 1) await redis(['EXPIRE', dayKey, 60 * 60 * 48]);
  const cap = Number(process.env.FREE_DAILY_CAP || 300);
  if (typeof count === 'number' && count > cap) {
    await redis(['DECR', dayKey]);
    return fail(res, 429, 'busy', "Today's free previews are all used up. Try again tomorrow, or join the waitlist.");
  }

  try {
    let imageUrl = null, title = '';
    const productLink = mode === 'url' ? link : (/^https?:\/\//i.test(link) ? link : '');
    if (productLink) ({ image: imageUrl, title } = await productFromUrl(productLink));

    const style = 'Realistic commercial product photography for a social media ad, natural light, sharp focus. Do not add any text, logos or watermarks.';
    const fullPrompt = imageUrl
      ? `Using the product shown in the reference image${title ? ` (${title})` : ''}, create a new advertising image. Scene: ${prompt || 'a clean, bright lifestyle setting that suits the product'}. Keep the product exactly as it looks: same shape, colours, label and proportions. ${style}`
      : `${prompt}. ${style}`;

    const outUrl = await falGenerate({ prompt: fullPrompt, ratio, imageUrl });
    const original = await download(outUrl);
    const { data, info } = await watermark(original);

    await redis(['SET', ipKey, '1', 'EX', YEAR]);
    return send(res, 200, { image: 'data:image/jpeg;base64,' + data.toString('base64'), width: info.width, height: info.height, free: true }, { 'Set-Cookie': freeCookie() });
  } catch (e) {
    await redis(['DECR', dayKey]);
    const code = e.code || 'generation_failed';
    if (!e.code) console.error(e);
    const messages = {
      bad_url: "That link doesn't look like a public product page. Check it and try again.",
      page_unreachable: "Couldn't open that page. Check the link, or try another product page.",
      no_product_image: "Couldn't find a product photo on that page. Try the product's own page, not a category or home page.",
      blocked: "That request can't be generated. Try describing it differently.",
      generation_failed: "Couldn't generate the image this time. Your free image wasn't used, so try again.",
    };
    return fail(res, code === 'generation_failed' ? 502 : 422, code, messages[code] || messages.generation_failed);
  }
};
