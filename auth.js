// Reelix logins (Supabase): email login link + Google. Loaded on every page after app.js.
(function () {
  let client = null, session = null;
  const SDK = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
  const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = no; document.head.appendChild(s); });

  const ready = (async () => {
    try {
      const cfg = await (window.REELIX_CFG || fetch('/api/config').then(r => r.ok ? r.json() : null));
      if (!cfg || !cfg.supabaseUrl || !cfg.supabaseKey) return null;
      window.REELIX_PAYMENTS = !!cfg.payments;
      await loadScript(SDK);
      client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
        auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      });
      const { data } = await client.auth.getSession();
      session = data.session;
      client.auth.onAuthStateChange((_e, s) => { session = s; updateNav(); document.dispatchEvent(new CustomEvent('reelix:auth', { detail: s })); });
      updateNav();
      return client;
    } catch (e) { console.warn('Login unavailable', e); return null; }
  })();

  function updateNav() {
    const on = !!session;
    const btn = document.getElementById('login-btn'), m = document.querySelector('.menu-login');
    if (btn) btn.textContent = on ? 'Account' : 'Log in';
    if (m) { m.textContent = on ? 'Account' : 'Log in'; m.setAttribute('href', on ? '/account' : '/login'); }
  }

  window.Reelix = {
    ready,
    async token() { await ready; if (!client) return null; const { data } = await client.auth.getSession(); session = data.session; return session ? session.access_token : null; },
    async user() { await ready; return session ? session.user : null; },
    client: () => client,
    async api(path, opts = {}) {
      const t = await this.token();
      const headers = { ...(opts.headers || {}), ...(t ? { Authorization: 'Bearer ' + t } : {}) };
      if (opts.body && typeof opts.body !== 'string') { headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(opts.body); }
      const r = await fetch(path, { ...opts, headers });
      let data = {}; try { data = await r.json(); } catch {}
      return { ok: r.ok, status: r.status, data };
    },
    async logout() { await ready; if (client) await client.auth.signOut(); location.href = '/'; },
  };

  // Nav buttons: go to login, or to the account page when logged in
  const go = e => { e.preventDefault(); location.href = session ? '/account' : '/login?next=' + encodeURIComponent(location.pathname + location.search); };
  const btn = document.getElementById('login-btn'), m = document.querySelector('.menu-login');
  if (btn) btn.addEventListener('click', go);
  if (m) m.addEventListener('click', go);
})();
