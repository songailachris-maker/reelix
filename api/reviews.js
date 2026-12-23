// GET /api/reviews: reads the published Google Sheet (CSV) and returns the rating summary
// and the latest reviews for the website.
// Set REVIEWS_CSV_URL in Vercel to the "Publish to web" CSV link of the Reviews tab.

const CACHE_SECONDS = 600;

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

function col(headers, ...names) {
  const h = headers.map(x => x.trim().toLowerCase());
  for (const n of names) { const i = h.findIndex(x => x.startsWith(n)); if (i > -1) return i; }
  return -1;
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const url = process.env.REVIEWS_CSV_URL;
  if (!url) { res.statusCode = 200; res.setHeader('Cache-Control', 'public, s-maxage=60'); return res.end(JSON.stringify({ count: 0, rating: null, reviews: [] })); }
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: 'follow' });
    if (!r.ok) throw new Error('sheet ' + r.status);
    const rows = parseCsv(await r.text());
    const [headers, ...data] = rows;
    const c = {
      date: col(headers, 'date'), name: col(headers, 'name'), company: col(headers, 'store', 'company'),
      rating: col(headers, 'rating'), text: col(headers, 'review'), source: col(headers, 'where'),
      type: col(headers, 'customer type', 'type'), permission: col(headers, 'permission'), show: col(headers, 'show'),
    };
    const yes = v => String(v || '').trim().toLowerCase() === 'yes';
    const published = data.map(d => ({
      date: (d[c.date] || '').trim(), name: (d[c.name] || '').trim(), company: (d[c.company] || '').trim(),
      rating: Math.round(Number(d[c.rating])), text: (d[c.text] || '').trim(), source: (d[c.source] || '').trim(),
      type: (d[c.type] || '').trim().toLowerCase(), permission: d[c.permission], show: d[c.show],
    })).filter(x => yes(x.permission) && yes(x.show) && x.rating >= 1 && x.rating <= 5 && x.text);

    const insider = x => /friend|family|employee/.test(x.type);
    const counted = published.filter(x => !insider(x));          // insiders never count toward the rating
    const rating = counted.length ? Math.round(counted.reduce((s, x) => s + x.rating, 0) / counted.length * 10) / 10 : null;

    const label = x => insider(x) ? 'Friend, family or employee of Reelix' : /pilot/.test(x.type) ? 'Pilot user, received free credits' : 'Customer';
    const latest = published.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 9)
      .map(x => ({ name: x.name, company: x.company, rating: x.rating, text: x.text.slice(0, 600), date: x.date, label: label(x), source: x.source }));

    res.statusCode = 200;
    res.setHeader('Cache-Control', `public, s-maxage=${CACHE_SECONDS}, stale-while-revalidate=3600`);
    return res.end(JSON.stringify({ count: counted.length, rating, reviews: latest }));
  } catch (e) {
    console.error('reviews', e.message);
    res.statusCode = 200;
    res.setHeader('Cache-Control', 'public, s-maxage=60');
    return res.end(JSON.stringify({ count: 0, rating: null, reviews: [] }));
  }
};
