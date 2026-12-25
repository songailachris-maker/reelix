// Runs daily (see vercel.json): gives yearly subscribers their next month of credits.
const supa = require('./_lib/supa');
const { send } = require('./_lib/http');
module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return send(res, 401, { error: 'unauthorized' });
  try { const n = await supa.rpc('grant_due_yearly_credits', {}); send(res, 200, { granted: n }); }
  catch (e) { console.error(e); send(res, 500, { error: 'server' }); }
};
