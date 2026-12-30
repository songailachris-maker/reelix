// Reelix video generator
//   POST /api/video          start a video (logged in, on a plan, with enough credits)
//   GET  /api/video?id=...   check progress; when fal is done, saves the video to the account
// Videos take 1 to 5 minutes, so they run on fal's queue and the page checks back every few seconds.
// Credits are taken when the video starts and given back automatically if it fails.
//
// Env: FAL_KEY (required), SUPABASE_* (required). FAL_QUEUE_BASE only for local tests.

const crypto = require('crypto');
const sharp = require('sharp');
const supa = require('./_lib/supa');
const { send, readJson } = require('./_lib/http');
const { VIDEO_MODELS, videoAccess, videoCost } = require('./_lib/plans');
const { productFromUrl, readUpload, fetchImage } = require('./_lib/product');

const QUEUE = () => (process.env.FAL_QUEUE_BASE || 'https://queue.fal.run').replace(/\/$/, '');
const RATIOS = ['9:16', '16:9', '1:1', '3:4', '4:3'];
const GIVE_UP_MIN = 60; // a video still not done after this is marked failed and refunded

const MESSAGES = {
  bad_url: "That link doesn't look like a public product page. Check it and try again.",
  page_unreachable: "Couldn't open that page. Check the link, or try another product page.",
  no_product_image: "Couldn't find a product photo on that page. Try the product's own page, not a category or home page.",
  blocked: "That request can't be generated. Try describing it differently. Your credits were given back.",
  generation_failed: "Couldn't generate the video this time. Your credits were given back, so try again.",
  timeout: "This video took too long and was stopped. Your credits were given back, so try again.",
};

function fail(res, status, error, message, extra = {}) { send(res, status, { error, message, ...extra }); }
const falHeaders = () => ({ Authorization: `Key ${process.env.FAL_KEY}`, 'Content-Type': 'application/json' });

// First frame for image-to-video, shaped to the chosen aspect ratio.
// Uploads are cropped to fill the frame; product photos are fitted on white so nothing is cut off.
async function frame(buf, ratio, resolution, fit) {
  const [w, h] = ratio.split(':').map(Number);
  const short = resolution === '1080p' ? 1080 : 720;
  const W = w >= h ? Math.round(short * w / h) : short, H = w >= h ? short : Math.round(short * h / w);
  const out = await sharp(buf, { limitInputPixels: 40_000_000 }).rotate()
    .resize({ width: W, height: H, fit, background: '#ffffff', position: 'centre' })
    .flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer();
  return 'data:image/jpeg;base64,' + out.toString('base64');
}
const fromDataUrl = d => Buffer.from(d.split(',')[1], 'base64');

const STYLE = 'Realistic UGC-style social media video, filmed on a smartphone, natural light and natural movement. No on-screen text, captions, logos or watermarks.';

// Works out the prompt and the first frame (if any) for fal
async function buildInput({ mode, prompt, link, ratio, upload, m }) {
  let image = null, title = '';
  const productLink = mode === 'url' ? link : (/^https?:\/\//i.test(link) ? link : '');
  if (productLink) {
    const p = await productFromUrl(productLink);
    title = p.title;
    if (!upload) image = await frame(await fetchImage(p.image), ratio, m.resolution, 'contain');
  }
  if (upload) image = await frame(fromDataUrl(upload), ratio, m.resolution, 'cover');
  const about = title ? ` The product is ${title}.` : '';
  const said = prompt ? prompt.replace(/[.!?]*\s*$/, '.') : '';
  let text;
  if (mode === 'image') text = `Bring this image to life. ${said || 'Gentle, natural camera movement that shows off the product.'}${about} Keep any product exactly as it looks: same shape, colours, label and proportions. ${STYLE}`;
  else if (image) text = `This product photo shows the product.${about} Create a short ad video with it: ${said || 'a person shows the product to camera and uses it in a natural home setting.'} Keep the product exactly as it looks: same shape, colours, label and proportions. ${STYLE}`;
  else text = `${said} ${STYLE}`;
  return { text: text.slice(0, 4000), image };
}

function falBody(m, { text, image }, ratio, seconds) {
  if (m.family === 'wan') {
    const b = { prompt: text, resolution: m.resolution, aspect_ratio: image ? 'adaptive' : ratio, duration: seconds, audio: true, enable_prompt_expansion: true };
    if (image) b.start_image_url = image;
    return b;
  }
  const b = { prompt: text, resolution: m.resolution, duration: String(seconds), aspect_ratio: image ? 'auto' : ratio, generate_audio: true };
  if (image) b.image_url = image;
  return b;
}

async function falSubmit(endpoint, body) {
  const r = await fetch(`${QUEUE()}/${endpoint}`, { method: 'POST', headers: falHeaders(), body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.request_id) {
    console.error('fal submit error', r.status, JSON.stringify(j).slice(0, 500));
    const code = /safety|nsfw|content.?policy|moderation|sensitive/i.test(JSON.stringify(j)) ? 'blocked' : 'generation_failed';
    throw Object.assign(new Error('fal'), { code });
  }
  const app = endpoint.split('/').slice(0, 2).join('/');
  return {
    status_url: j.status_url || `${QUEUE()}/${app}/requests/${j.request_id}/status`,
    response_url: j.response_url || `${QUEUE()}/${app}/requests/${j.request_id}`,
  };
}
// Only ever call fal's own queue URLs
const safeFalUrl = u => typeof u === 'string' && u.startsWith(QUEUE() + '/');

async function refund(row, code) {
  const done = await supa.patch(`generations?id=eq.${row.id}&status=in.(processing,saving)`, { status: 'failed', error: code, updated_at: new Date().toISOString() });
  if (done && done.length) {
    await supa.rpc('refund_credits', { p_user: row.user_id, p_amount: row.credits, p_ref: 'refund:' + row.id }).catch(e => console.error('refund failed', e));
  }
}

async function playable(row) {
  if (row.path) return supa.signedUrl(row.path, 3600);
  return row.external_url || null;
}

// ---------- POST: start a video ----------
async function start(req, res, user) {
  const body = await readJson(req, 6_000_000);
  if (!body) return fail(res, 400, 'bad_request', 'Something was wrong with the request. Refresh the page and try again.');
  const mode = ['url', 'image'].includes(body.mode) ? body.mode : 'text';
  const prompt = String(body.prompt || '').trim().slice(0, 1500);
  const link = String(body.link || '').trim().slice(0, 2000);
  const ratio = RATIOS.includes(body.ratio) ? body.ratio : '9:16';
  const model = VIDEO_MODELS[body.model] ? body.model : 'standard';
  const m = VIDEO_MODELS[model];
  const seconds = m.durations.includes(Number(body.duration)) ? Number(body.duration) : 5;
  if (mode === 'text' && prompt.length < 3) return fail(res, 400, 'bad_request', 'Describe the video you want to generate.');
  if (mode === 'url' && !/^https?:\/\//i.test(link)) return fail(res, 400, 'bad_request', 'Enter a full link, starting with https://');
  let upload = null;
  if (mode === 'image') {
    upload = await readUpload(body.image);
    if (!upload) return fail(res, 400, 'bad_request', 'Upload a JPG, PNG or WebP image to turn into a video.');
  }

  const p = await supa.ensureProfile(user);
  const active = ['active', 'trialing', 'past_due'].includes(p.subscription_status);
  const allowed = active ? videoAccess(p.plan) : [];
  if (!allowed.length) return fail(res, 403, 'needs_plan', 'Videos are part of every plan. Choose a plan to start making videos.');
  if (!allowed.includes(model)) return fail(res, 403, 'needs_upgrade', `${m.name} isn't on your plan. Upgrade to use it, or pick another quality.`, { allowed });
  const cost = videoCost(model, seconds);
  if (p.credits + p.topup_credits < cost) return fail(res, 402, 'no_credits', `This video needs ${cost} credits and you have ${p.credits + p.topup_credits}. Top up or pick a shorter video.`);

  const id = crypto.randomUUID();
  let left;
  try { left = await supa.rpc('spend_credits', { p_user: user.id, p_amount: cost, p_reason: 'video', p_ref: 'gen:' + id }); }
  catch { return fail(res, 402, 'no_credits', "You don't have enough credits for this video. Top up or pick a shorter video."); }

  const row = { id, user_id: user.id, credits: cost };
  try {
    const input = await buildInput({ mode, prompt, link, ratio, upload, m });
    const endpoint = input.image ? m.i2v : m.t2v;
    const q = await falSubmit(endpoint, falBody(m, input, ratio, seconds));
    await supa.insert('generations', {
      id, user_id: user.id, kind: 'video', mode, prompt: (prompt || (mode === 'url' ? link : '')).slice(0, 500), ratio, credits: cost,
      status: 'processing', model, duration: seconds, fal_status_url: q.status_url, fal_response_url: q.response_url,
    });
    return send(res, 200, { id, status: 'processing', credits: left, cost });
  } catch (e) {
    await supa.rpc('refund_credits', { p_user: user.id, p_amount: cost, p_ref: 'refund:' + id }).catch(err => console.error('refund failed', err));
    const code = e.code && MESSAGES[e.code] ? e.code : 'generation_failed';
    if (!e.code) console.error(e);
    const msg = code === 'generation_failed' || code === 'blocked' ? MESSAGES[code] : MESSAGES[code] + ' Your credits were given back.';
    return fail(res, code === 'generation_failed' ? 502 : 422, code, msg);
  }
}

// ---------- GET: check a video ----------
async function check(req, res, user) {
  const id = String(new URL(req.url, 'http://x').searchParams.get('id') || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(res, 400, 'bad_request', 'Unknown video.');
  const rows = await supa.select(`generations?id=eq.${id}&user_id=eq.${user.id}&select=*`);
  let row = rows && rows[0];
  if (!row || row.kind !== 'video') return fail(res, 404, 'not_found', 'Video not found.');

  const reply = async r => {
    if (r.status === 'done' || !r.status) return send(res, 200, { id: r.id, status: 'done', url: await playable(r), width: r.width, height: r.height, duration: r.duration });
    if (r.status === 'failed') return send(res, 200, { id: r.id, status: 'failed', error: r.error, message: MESSAGES[r.error] || MESSAGES.generation_failed });
    return send(res, 200, { id: r.id, status: 'processing', queue: r._queue });
  };
  if (row.status === 'done' || row.status === 'failed') return reply(row);

  const ageMin = (Date.now() - new Date(row.created_at).getTime()) / 60000;
  // Another check is already saving this video. If it got stuck (over 3 minutes), take over.
  if (row.status === 'saving') {
    const stale = row.claimed_at && Date.now() - new Date(row.claimed_at).getTime() > 3 * 60000;
    if (!stale) return reply(row);
  }
  if (!safeFalUrl(row.fal_status_url) || !safeFalUrl(row.fal_response_url)) { await refund(row, 'generation_failed'); return reply({ ...row, status: 'failed', error: 'generation_failed' }); }

  let st;
  try {
    const r = await fetch(row.fal_status_url, { headers: falHeaders(), signal: AbortSignal.timeout(10000) });
    st = await r.json().catch(() => ({}));
    if (!r.ok) st = { status: 'UNKNOWN' };
  } catch { st = { status: 'UNKNOWN' }; }

  if (st.status !== 'COMPLETED') {
    if (ageMin > GIVE_UP_MIN) {
      fetch(row.fal_response_url + '/cancel', { method: 'PUT', headers: falHeaders() }).catch(() => {});
      await refund(row, 'timeout');
      return reply({ ...row, status: 'failed', error: 'timeout' });
    }
    return reply({ ...row, status: 'processing', _queue: st.queue_position });
  }

  // Done at fal: claim it so only one check saves it
  const now = new Date().toISOString();
  const filter = row.status === 'saving' ? `status=eq.saving&claimed_at=eq.${encodeURIComponent(row.claimed_at)}` : 'status=eq.processing';
  const claimed = await supa.patch(`generations?id=eq.${row.id}&${filter}`, { status: 'saving', claimed_at: now, updated_at: now });
  if (!claimed || !claimed.length) return reply({ ...row, status: 'processing' });

  let out;
  try {
    const r = await fetch(row.fal_response_url, { headers: falHeaders(), signal: AbortSignal.timeout(15000) });
    out = await r.json().catch(() => ({}));
    if (!r.ok || !out.video || !out.video.url) {
      console.error('fal result error', r.status, JSON.stringify(out).slice(0, 500));
      const code = /safety|nsfw|content.?policy|moderation|sensitive/i.test(JSON.stringify(out)) ? 'blocked' : 'generation_failed';
      await refund(row, code);
      return reply({ ...row, status: 'failed', error: code });
    }
  } catch (e) {
    console.error(e);
    await supa.patch(`generations?id=eq.${row.id}&status=eq.saving`, { status: 'processing' }).catch(() => {});
    return reply({ ...row, status: 'processing' });
  }

  // Save a copy to the account's storage (fal's links don't last forever). If that fails, keep fal's link.
  const v = out.video;
  const patch = { status: 'done', width: v.width || null, height: v.height || null, updated_at: new Date().toISOString() };
  try {
    const dl = await fetch(v.url, { signal: AbortSignal.timeout(30000) });
    if (!dl.ok) throw new Error('download ' + dl.status);
    const buf = Buffer.from(await dl.arrayBuffer());
    const path = `${row.user_id}/${row.id}.mp4`;
    await supa.upload(path, buf, 'video/mp4');
    patch.path = path;
  } catch (e) {
    console.error('video copy failed, keeping fal link', e.message);
    patch.external_url = v.url;
  }
  await supa.patch(`generations?id=eq.${row.id}`, patch);
  return reply({ ...row, ...patch });
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') return fail(res, 405, 'method', 'Use POST or GET.');
  if (req.method === 'POST') {
    const origin = req.headers.origin;
    if (origin) { try { if (new URL(origin).host !== req.headers.host) return fail(res, 403, 'forbidden', 'Not allowed.'); } catch { return fail(res, 403, 'forbidden', 'Not allowed.'); } }
    if (req.headers['x-requested-with'] !== 'reelix') return fail(res, 403, 'forbidden', 'Not allowed.');
  }
  if (!process.env.FAL_KEY || !supa.configured()) return fail(res, 503, 'not_configured', 'Video generation is not switched on yet.');
  const user = await supa.getUser(supa.bearer(req));
  if (!user) return fail(res, 401, 'login', 'Log in to make videos.');
  try {
    return req.method === 'POST' ? await start(req, res, user) : await check(req, res, user);
  } catch (e) {
    console.error(e);
    return fail(res, 500, 'server', 'Something went wrong. Try again in a moment.');
  }
};
