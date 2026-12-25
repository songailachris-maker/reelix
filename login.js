// Login page: Google or an email login link
(async function () {
  const $ = id => document.getElementById(id);
  const msg = t => { $('auth-msg').textContent = t || ''; };
  const params = new URLSearchParams(location.search);
  let next = params.get('next') || '/account';
  if (!/^\/(?!\/)/.test(next)) next = '/account'; // only same-site paths
  const back = location.origin + next;

  const client = await window.Reelix.ready;
  if (!client) { msg('Logins open soon. Join the waitlist on the home page and we\'ll email you.'); $('auth-forms').hidden = true; return; }
  if (await window.Reelix.token()) { location.replace(next); return; }
  document.addEventListener('reelix:auth', e => { if (e.detail) location.replace(next); });

  $('google-btn').addEventListener('click', async () => {
    msg('');
    const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back } });
    if (error) msg("Couldn't start Google sign-in. Try the email link instead.");
  });

  $('email-form').addEventListener('submit', async e => {
    e.preventDefault(); msg('');
    const email = $('login-email').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg('Enter a valid email address.'); return; }
    const btn = $('email-btn'); btn.disabled = true; btn.textContent = 'Sending…';
    const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: back, shouldCreateUser: true } });
    btn.disabled = false; btn.textContent = 'Email me a login link';
    if (error) { msg(/rate|seconds/i.test(error.message) ? 'Please wait a minute before asking for another link.' : "Couldn't send the link. Check the address and try again."); return; }
    $('sent-to').textContent = email; $('auth-forms').hidden = true; $('auth-sent').hidden = false;
  });
  $('auth-again').addEventListener('click', () => { $('auth-sent').hidden = true; $('auth-forms').hidden = false; $('login-email').focus(); });
})();
