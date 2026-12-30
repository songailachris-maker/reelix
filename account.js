// Account page: plan, credits, billing and saved images
(async function () {
  const $ = id => document.getElementById(id);
  const fmtDate = s => s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const n = x => Number(x || 0).toLocaleString('en-US');

  await window.Reelix.ready;
  if (!(await window.Reelix.token())) { location.replace('/login?next=/account'); return; }
  $('logout-btn').addEventListener('click', () => window.Reelix.logout());

  const params = new URLSearchParams(location.search);
  const banner = t => { $('acct-banner').textContent = t; $('acct-banner').hidden = !t; };
  if (params.get('checkout') === 'success') banner('Thank you! Your payment went through. Your credits appear here within a few seconds.');

  async function load() {
    const r = await window.Reelix.api('/api/me');
    if (r.status === 401) { location.replace('/login?next=/account'); return null; }
    if (!r.ok) { banner(r.data.message || "Couldn't load your account."); return null; }
    const d = r.data;
    $('acct-email').textContent = d.email;
    $('acct-credits').textContent = n(d.credits);
    $('acct-credit-detail').textContent = d.plan
      ? `${n(d.planCredits)} from your plan${d.topupCredits ? `, ${n(d.topupCredits)} bought` : ''}. ${d.plan.nextCredits ? 'Plan credits refresh on ' + fmtDate(d.plan.nextCredits) + '.' : ''}`
      : (d.credits ? `${n(d.topupCredits)} bought credits.` : 'Choose a plan to get monthly credits.');
    if (d.plan) {
      $('acct-plan').textContent = d.plan.name;
      const billed = d.plan.interval === 'year' ? 'Billed yearly' : 'Billed monthly';
      const when = d.plan.cancelAtPeriodEnd ? `Ends on ${fmtDate(d.plan.periodEnd)}` : `Renews on ${fmtDate(d.plan.periodEnd)}`;
      $('acct-plan-detail').textContent = `${n(d.plan.credits)} credits a month. ${billed}. ${d.plan.status === 'past_due' ? 'Payment failed: update your card.' : when}.`;
      $('portal-btn').hidden = false; $('choose-plan').hidden = true; $('buy-credits').hidden = false;
    } else {
      $('acct-plan').textContent = 'No plan';
      $('acct-plan-detail').textContent = (window.REELIX_MONEY || (x => x))('Plans start at $15 a month, billed yearly.');
      $('portal-btn').hidden = !d.hasBilling; $('portal-btn').textContent = 'Billing history';
      $('choose-plan').hidden = false; $('buy-credits').hidden = true;
    }
    const list = $('gens'); list.innerHTML = ''; pending = [];
    $('gens-empty').hidden = d.generations.length > 0;
    d.generations.forEach(g => {
      const li = document.createElement('li');
      const isVideo = g.kind === 'video';
      const p = document.createElement('p'); p.className = 'gen-prompt';
      if (isVideo) {
        const tag = document.createElement('span');
        const st = g.status || 'done';
        tag.className = 'vid-tag' + (st === 'failed' ? ' bad' : st === 'done' ? '' : ' wip');
        tag.textContent = st === 'failed' ? 'Video failed, credits returned' : st === 'done' ? 'Video' : 'Video in progress';
        p.append(tag);
        if (st === 'processing' || st === 'saving') pending.push(g.id);
      }
      p.append(document.createTextNode(g.prompt || (g.mode === 'url' ? 'From a product link' : isVideo ? 'Video' : 'Image')));
      const meta = document.createElement('p'); meta.className = 'gen-meta'; meta.textContent = [fmtDate(g.created_at), g.ratio, isVideo && g.duration ? g.duration + 's' : '', g.width ? g.width + '×' + g.height : ''].filter(Boolean).join(', ');
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost-dark'; b.textContent = 'Download';
      if (isVideo && g.status && g.status !== 'done') b.hidden = true;
      b.addEventListener('click', async () => {
        b.disabled = true; b.textContent = 'Preparing…';
        const x = await window.Reelix.api('/api/download?id=' + g.id);
        b.disabled = false; b.textContent = 'Download';
        if (x.ok && x.data.url) location.href = x.data.url; else banner(x.data.message || "Couldn't prepare the download.");
      });
      const txt = document.createElement('div'); txt.append(p, meta);
      li.append(txt, b); list.append(li);
    });
    if (pending.length) watch();
    return d;
  }
  // Videos still being made: check on them, then refresh the list when one finishes
  let pending = [], watching = false;
  async function watch() {
    if (watching) return; watching = true;
    while (pending.length) {
      await new Promise(r => setTimeout(r, 8000));
      let changed = false;
      for (const id of pending) {
        const x = await window.Reelix.api('/api/video?id=' + id);
        if (x.ok && (x.data.status === 'done' || x.data.status === 'failed')) changed = true;
      }
      if (changed) { watching = false; await load(); return; }
    }
    watching = false;
  }

  $('portal-btn').addEventListener('click', async () => {
    const b = $('portal-btn'); b.disabled = true;
    const r = await window.Reelix.api('/api/portal', { method: 'POST' });
    b.disabled = false;
    if (r.ok && r.data.url) location.href = r.data.url; else banner(r.data.message || "Couldn't open billing.");
  });

  let d = await load();
  // Right after checkout, the payment confirmation can take a few seconds to arrive
  if (params.get('checkout') === 'success') {
    for (let i = 0; i < 6 && d && !d.plan && !d.credits; i++) { await new Promise(r => setTimeout(r, 2500)); d = await load(); }
    history.replaceState(null, '', '/account');
  }
})();
