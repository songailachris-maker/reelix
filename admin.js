// Reelix owner dashboard: sales, visitors, sign-ups and AI costs in one place.
(function () {
  const $ = id => document.getElementById(id);
  const usd = n => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const num = n => Number(n || 0).toLocaleString('en-US');
  const money = (o) => {
    const parts = Object.entries(o || {}).filter(([, v]) => v).map(([c, v]) => (c === 'eur' ? '€' : c === 'usd' ? '$' : c.toUpperCase() + ' ') + Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }));
    return parts.length ? parts.join(' + ') : '$0';
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtDay = d => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const fmtWhen = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  let days = 30;
  const pl = (n, one, many) => `${num(n)} ${n === 1 ? one : (many || one + 's')}`;
  let countryName = c => c;
  try { const dn = new Intl.DisplayNames(['en'], { type: 'region' }); countryName = c => (c && c !== '??' ? dn.of(c) : 'Unknown'); } catch (e) {}
  const pageName = p => p === '/' ? 'Home' : p;

  function banner(msg) { const b = $('dash-banner'); b.textContent = msg; b.hidden = !msg; }

  function kpi(label, value, sub) {
    return `<div class="dash-kpi"><p class="k-label">${esc(label)}</p><p class="k-value">${value}</p>${sub ? `<p class="k-sub">${sub}</p>` : ''}</div>`;
  }

  function table(rows, cols, empty) {
    if (!rows || !rows.length) return `<p class="dash-empty">${esc(empty)}</p>`;
    return `<table class="dash-table"><tbody>${rows.map(r => `<tr>${cols.map((c, i) => `<td${i ? ' class="r"' : ''}>${c(r)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }

  // Single-series bar chart with a hover/focus tooltip
  function chart(title, data, key, fmt) {
    const W = 560, H = 160, P = { l: 36, r: 8, t: 10, b: 22 };
    const max = Math.max(1, ...data.map(d => d[key] || 0));
    const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); const m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; })();
    const bw = (W - P.l - P.r) / data.length, gap = Math.min(2, bw * 0.25);
    const y = v => P.t + (H - P.t - P.b) * (1 - v / nice);
    const total = data.reduce((a, d) => a + (d[key] || 0), 0);
    const bars = data.map((d, i) => {
      const v = d[key] || 0, x = P.l + i * bw + gap / 2, w = Math.max(1, bw - gap), top = y(v), h = (H - P.b) - top;
      const r = Math.min(4, w / 2, h);
      const path = h > 0 ? `M${x},${H - P.b}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${H - P.b}Z` : '';
      return `<g class="bar" tabindex="0" data-tip="${esc(fmtDay(d.d))}: ${esc(fmt(v))}"><rect class="hit" x="${P.l + i * bw}" y="${P.t}" width="${bw}" height="${H - P.t - P.b}"/>${path ? `<path d="${path}"/>` : ''}</g>`;
    }).join('');
    const grid = [0, 0.5, 1].map(f => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(nice * f)}" y2="${y(nice * f)}"/><text x="${P.l - 6}" y="${y(nice * f) + 4}" text-anchor="end">${esc(fmt(nice * f).replace('.00', ''))}</text>`).join('');
    const ticks = data.map((d, i) => (i === 0 || i === data.length - 1 || (data.length > 10 && i === Math.floor(data.length / 2))) ? `<text x="${P.l + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(fmtDay(d.d))}</text>` : '').join('');
    return `<figure class="dash-chart"><figcaption><span>${esc(title)}</span><strong>${esc(fmt(total))}</strong></figcaption>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)} per day, total ${esc(fmt(total))}"><g class="grid">${grid}</g><g class="bars">${bars}</g><g class="ticks">${ticks}</g></svg>
      <div class="dash-tip" hidden></div></figure>`;
  }

  function wireTips() {
    document.querySelectorAll('.dash-chart').forEach(fig => {
      const tip = fig.querySelector('.dash-tip');
      const show = g => { tip.textContent = g.dataset.tip; tip.hidden = false; const fr = fig.getBoundingClientRect(), br = g.getBoundingClientRect(); tip.style.left = Math.min(fr.width - 10, Math.max(10, br.left - fr.left + br.width / 2)) + 'px'; };
      fig.querySelectorAll('.bar').forEach(g => { g.addEventListener('mouseenter', () => show(g)); g.addEventListener('focus', () => show(g)); });
      fig.addEventListener('mouseleave', () => tip.hidden = true);
      fig.addEventListener('focusout', () => tip.hidden = true);
    });
  }

  function render(d) {
    const db = d.db || {}, st = d.stripe || {}, sm = d.summary, t = db.totals || {};
    $('dash-sub').textContent = `Last ${d.days} days · updated ${fmtWhen(d.generatedAt)}`;
    const errs = [];
    if (db.error) errs.push('Database: ' + (/admin_stats|site_events/.test(db.error) ? 'run dashboard-setup.sql in Supabase first.' : db.error));
    if (st.error) errs.push('Stripe: ' + st.error);
    banner(errs.join(' '));

    $('kpis').innerHTML = [
      kpi('Revenue', st.error ? '—' : money(st.revenue), st.error ? '' : `${pl(st.payments, 'payment')}${st.refunds ? `, ${num(st.refunds)} refunded` : ''}`),
      kpi('Estimated profit', sm ? usd(sm.profit) : '—', sm ? `after ~${usd(sm.fees)} fees and ${usd(sm.ai)} AI costs` : ''),
      kpi('Monthly recurring', st.error ? '—' : money(st.mrr), st.error ? '' : `${pl(st.subscribers, 'paying subscriber')}${st.pastDue ? `, ${num(st.pastDue)} overdue` : ''}`),
      kpi('Visitors', db.error ? '—' : num(t.visitors), db.error ? '' : `${num(t.views)} page views`),
      kpi('Sign-ups', db.error ? '—' : num(t.signups), db.error ? '' : `${num(t.users_all_time)} accounts in total`),
      kpi('Made', db.error ? '—' : `${pl(t.images + t.free_images, 'image')}, ${pl(t.videos, 'video')}`, db.error ? '' : `${pl(t.free_images, 'free image')}${t.videos_failed ? `, ${pl(t.videos_failed, 'video')} failed` : ''}`),
    ].join('');

    // Funnel
    if (!db.error) {
      const steps = [['Visitors', t.visitors], ['Made a free image', t.free_images], ['Signed up', t.signups], ['Opened checkout', t.checkouts], ['Payments', st.error ? null : st.payments]];
      const top = Math.max(1, t.visitors || 0);
      $('funnel').innerHTML = steps.map(([label, n], i) => {
        const rate = !i ? 'people who visited' : n == null ? '' : t.visitors ? (Math.round((n || 0) / t.visitors * 1000) / 10) + '% of visitors' : '';
        return `<div class="f-step"><div class="f-bar" style="--w:${n == null ? 0 : Math.max(2, Math.round((n || 0) / top * 100))}%"></div><p><strong>${n == null ? '—' : num(n)}</strong> ${esc(label)}</p><p class="f-rate">${esc(rate)}</p></div>`;
      }).join('');
    } else $('funnel').innerHTML = '';

    // Charts
    if (db.daily) {
      $('charts').innerHTML = [
        sm ? chart('Revenue (USD)', db.daily, 'revenue', v => usd(v)) : '',
        chart('Visitors', db.daily, 'visitors', num),
        chart('Sign-ups', db.daily, 'signups', num),
        chart('AI costs (USD)', db.daily, 'ai_cost', v => usd(v)),
      ].join('');
      wireTips();
    } else $('charts').innerHTML = '';

    $('t-plans').innerHTML = table(db.plans, [r => esc(r.plan), r => num(r.count)], 'No paying subscribers yet.');
    $('t-payments').innerHTML = table(st.recent, [r => `${esc(r.email || 'Customer')}<br><small>${esc(fmtWhen(r.at))}</small>`, r => `${money({ [r.currency]: r.amount })}${r.refunded ? `<br><small>refunded ${money({ [r.currency]: r.refunded })}</small>` : ''}`], 'No payments in this period.');
    $('t-sources').innerHTML = table(db.sources, [r => esc(r.k), r => num(r.n)], 'No visits counted yet.');
    $('t-pages').innerHTML = table(db.pages, [r => esc(pageName(r.k)), r => num(r.n)], 'No visits counted yet.');
    $('t-countries').innerHTML = table(db.countries, [r => esc(countryName(r.k)), r => num(r.n)], 'No visits counted yet.');
    $('t-signups').innerHTML = table(db.recent_signups, [r => `${esc(r.email)}<br><small>${esc(fmtWhen(r.at))}</small>`, r => esc(r.plan || 'No plan')], 'No sign-ups yet.');
    $('dash-note').textContent = `Profit is an estimate: revenue minus about 11% + $0.30 per payment in Stripe fees, minus AI costs at fal's prices. Euros are counted at ${d.eurUsd} dollars. Hosting, Supabase and Google Workspace aren't included. Visitors are counted without cookies, so people with blockers may be missed.`;
  }

  async function load() {
    $('dash-sub').textContent = 'Loading…';
    const r = await window.Reelix.api('/api/admin-stats?days=' + days);
    if (r.status === 401) { location.href = '/login?next=/admin'; return; }
    if (!r.ok) { banner(r.data.message || "Couldn't load the dashboard. Try again in a moment."); $('dash-sub').textContent = ''; return; }
    render(r.data);
  }

  document.querySelectorAll('.dash-range button').forEach(b => b.addEventListener('click', () => {
    days = +b.dataset.days;
    document.querySelectorAll('.dash-range button').forEach(x => x.setAttribute('aria-pressed', x === b));
    load();
  }));

  window.addEventListener('load', async () => {
    if (!window.Reelix) { banner("Couldn't start. Refresh the page."); return; }
    await window.Reelix.ready;
    if (!(await window.Reelix.token())) { location.href = '/login?next=/admin'; return; }
    load();
  });
})();
