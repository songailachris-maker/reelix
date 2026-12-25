// Accepts "abcd.supabase.co", "https://abcd.supabase.co/" or ".../rest/v1/" and returns "https://abcd.supabase.co"
module.exports = function supabaseUrl() {
  let u = String(process.env.SUPABASE_URL || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  return u.replace(/\/(rest|auth|storage)\/v1\/?.*$/i, '').replace(/\/+$/, '');
};
