// Shared helpers: safe fetching of public product pages, and checking uploaded images.
const dns = require('dns').promises;
const net = require('net');
const sharp = require('sharp');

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


// Downloads a public image (used as a video's first frame). Max 15 MB.
async function fetchImage(u) {
  let url = await assertPublicUrl(u);
  for (let hop = 0; hop < 4; hop++) {
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ReelixBot/1.0; +https://getreelix.ai)' } });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = await assertPublicUrl(new URL(r.headers.get('location'), url).href); continue; }
    if (!r.ok) throw Object.assign(new Error('img'), { code: 'no_product_image' });
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 15_000_000) throw Object.assign(new Error('img'), { code: 'no_product_image' });
    return buf;
  }
  throw Object.assign(new Error('img'), { code: 'no_product_image' });
}

module.exports = { assertPublicUrl, fetchPage, productFromUrl, readUpload, fetchImage };
