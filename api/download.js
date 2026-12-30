// GET /api/download?id=...: a short-lived link to the full-resolution image or video (owner only)
const supa = require('./_lib/supa');
const { send } = require('./_lib/http');
module.exports = async (req, res) => {
  const user = await supa.getUser(supa.bearer(req));
  if (!user) return send(res, 401, { error: 'login', message: 'Log in to download.' });
  const id = String((req.query && req.query.id) || new URL(req.url, 'http://x').searchParams.get('id') || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return send(res, 400, { error: 'bad_request' });
  try {
    const rows = await supa.select(`generations?id=eq.${id}&user_id=eq.${user.id}&select=path,external_url,kind`);
    const g = rows && rows[0];
    if (g && !g.path && g.external_url) return send(res, 200, { url: g.external_url });
    if (!g || !g.path) return send(res, 404, { error: 'not_found', message: 'File not found. If it is a video, it may still be in progress.' });
    const ext = rows[0].path.split('.').pop();
    send(res, 200, { url: await supa.signedUrl(rows[0].path, 300, `reelix-${id.slice(0, 8)}.${ext}`) });
  } catch (e) { console.error(e); send(res, 500, { error: 'server', message: "Couldn't prepare the download." }); }
};
