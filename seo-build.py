#!/usr/bin/env python3
"""
Reelix SEO build. Run it from the site folder:  python3 seo-build.py https://getreelix.ai
It sets the domain everywhere (canonical links, share previews, sitemap, robots.txt),
page titles and descriptions, structured data, and clean internal links.
Safe to run again whenever the domain or pages change.
"""
import re, sys, json, glob, html, os, datetime
SITE = (sys.argv[1] if len(sys.argv) > 1 else 'https://getreelix.ai').rstrip('/')
ROOT = os.path.dirname(os.path.abspath(__file__))
TODAY = datetime.date.today().isoformat()

PAGES = {  # file: (path, title, description, sitemap priority)
 'index.html': ('/', 'Reelix – AI UGC Video & Ad Generator for DTC Brands',
   'Turn a product link into UGC-style video ads and product images for TikTok, Instagram and Meta. No creators, no filming. Try one image free.', '1.0'),
 'text-to-video.html': ('/text-to-video', 'AI Text to Video Generator for Product Ads – Reelix',
   'Describe a scene or paste a product link and get a UGC-style video ad in minutes. 9:16, 16:9, 1:1 and 4:5, from 5 to 30 seconds.', '0.9'),
 'text-to-image.html': ('/text-to-image', 'AI Product Photo & Text to Image Generator – Reelix',
   'Create lifestyle and studio product photos from a description or product link. 11 formats for ads and stores, under $0.10 per image.', '0.9'),
 'facebook-ads-maker.html': ('/facebook-ads-maker', 'Facebook Ads Maker – AI Video & Image Ads | Reelix',
   'Make Facebook ads from your product link: UGC-style videos and product images sized for Feed, Stories and Reels. Ready in minutes.', '0.8'),
 'instagram-ads-maker.html': ('/instagram-ads-maker', 'Instagram Ads Maker – AI Reels & Story Ads | Reelix',
   'Create Instagram Reels, Stories and feed ads with AI. Creator-style videos and lifestyle product shots in your brand\'s look.', '0.8'),
 'tiktok-video-generator.html': ('/tiktok-video-generator', 'TikTok Video Generator – AI UGC Videos for Ads | Reelix',
   'Generate native-looking TikTok videos for your products: unboxings, reviews and demos in 9:16, from 5 to 30 seconds.', '0.8'),
 'youtube-ad-generator.html': ('/youtube-ad-generator', 'YouTube Ad Generator – AI Shorts & Video Ads | Reelix',
   'Create YouTube Shorts ads and short in-stream videos from your product page with AI. 9:16 and 16:9, no production crew.', '0.8'),
 'influencer-generator.html': ('/influencer-generator', 'AI Influencer Generator – Influencer-Style Product Videos | Reelix',
   'Create influencer-style product reviews, unboxings and demos with AI presenters. No creators to hire, labelled for platform rules.', '0.8'),
 'features.html': ('/features', 'Features – How Reelix Makes Product Ads | Reelix',
   'AI product videos and images for DTC, e-commerce and B2B brands. Reelix learns your brand as you use it, from your store, edits and best ads.', '0.7'),
 'pricing.html': ('/pricing', 'Pricing – Plans from $15/month | Reelix',
   'Simple credit plans for AI product videos and images. Starter, Pro, Business and Enterprise, monthly or yearly with 20% off.', '0.8'),
 'faq.html': ('/faq', 'FAQ – Credits, Plans and AI Videos | Reelix',
   'Answers about Reelix credits, plans, cancelling, AI-generated presenters and using videos in paid ads.', '0.6'),
 'privacy.html': ('/privacy', 'Privacy Policy – Reelix', 'How Reelix collects, uses and protects your personal data.', '0.2'),
 'terms.html': ('/terms', 'Terms of Service – Reelix', 'The terms for using Reelix.', '0.2'),
 'reelix-vs-creatify.html': ('/reelix-vs-creatify', 'Reelix vs Creatify (2027): Pricing, Features and Which to Choose',
   'An honest Reelix vs Creatify comparison: plans, cost per video and image, AI actors, formats and who each tool suits best.', '0.7'),
 'arcads-alternative.html': ('/arcads-alternative', 'Arcads Alternative (2027): Short UGC Ads and Product Images | Reelix',
   'Looking for an Arcads alternative? Compare Reelix and Arcads on pricing, trials, video length and images. Checked December 2026.', '0.7'),
 'makeugc-alternative.html': ('/makeugc-alternative', 'MakeUGC Alternative (2027): Lower Starting Price, Free Image | Reelix',
   'Compare Reelix and MakeUGC: plans, cost per 10-second video, export quality, trials and images. Checked December 2026.', '0.7'),
 'skincare-ugc-ads.html': ('/skincare-ugc-ads', 'AI UGC Ads for Skincare and Beauty Brands | Reelix',
   'Create UGC-style skincare and beauty ads with AI: routine videos, texture shots and lifestyle product photos for TikTok, Reels and Meta.', '0.7'),
 'supplement-ugc-ads.html': ('/supplement-ugc-ads', 'AI UGC Ads for Supplement Brands | Reelix',
   'Make UGC-style supplement ads with AI: daily-ritual videos, gym-bag shots and product photos, with claims kept compliant.', '0.7'),
 'fashion-ugc-ads.html': ('/fashion-ugc-ads', 'AI UGC Ads for Fashion and Apparel Brands | Reelix',
   'Create fashion and apparel ads with AI: outfit videos, unboxings, lifestyle and studio product photos in every social format.', '0.7'),
 'food-beverage-ugc-ads.html': ('/food-beverage-ugc-ads', 'AI UGC Ads for Food and Beverage Brands | Reelix',
   'Make food and drink ads with AI: pour shots, taste-test clips, café scenes and product photos for TikTok, Reels and Meta.', '0.7'),
 'blog/index.html': ('/blog', 'Reelix Blog – UGC Ads, AI Video and Ad Specs',
   'Guides for DTC and e-commerce brands on UGC ads, AI video, ad specs and creative testing.', '0.6'),
 'blog/how-much-does-ugc-cost.html': ('/blog/how-much-does-ugc-cost', 'How Much Does UGC Cost in 2027? Creator Rates vs AI | Reelix',
   'What UGC creators charge per video in 2026, what pushes the price up, and how AI UGC compares. With real rate data and a budget example.', '0.6'),
 'blog/tiktok-ad-specs.html': ('/blog/tiktok-ad-specs', 'TikTok Ad Specs (2027): Sizes, Length and File Rules | Reelix',
   'Every spec for TikTok in-feed video ads: aspect ratios, minimum resolution, file types, length, file size and safe zones.', '0.6'),
 'blog/ugc-ads-without-creators.html': ('/blog/ugc-ads-without-creators', 'How to Make UGC Ads Without Hiring Creators | Reelix',
   'A step-by-step way to make UGC-style ads with AI: angles, hooks, generating, checking and testing, plus the rules to stay compliant.', '0.6'),
}

def clean_href(m):
    href = m.group(1)
    if re.match(r'^(https?:|mailto:|#|/)', href): return m.group(0)
    mm = re.match(r'^([a-z0-9\-]+)\.html(#.*)?$', href)
    if not mm: return m.group(0)
    name, frag = mm.group(1), mm.group(2) or ''
    return f'href="{"/" if name == "index" else "/" + name}{frag}"'

def faq_ld(s):
    qa = re.findall(r'<details><summary>(.*?)</summary>\s*<p>(.*?)</p></details>', s, re.S)
    if not qa:
        qa = re.findall(r'<summary>(.*?)</summary>\s*<p>(.*?)</p>', s, re.S)
    if not qa: return None
    strip = lambda t: html.unescape(re.sub(r'<[^>]+>', '', t)).strip()
    return {"@context": "https://schema.org", "@type": "FAQPage",
            "mainEntity": [{"@type": "Question", "name": strip(q), "acceptedAnswer": {"@type": "Answer", "text": strip(a)}} for q, a in qa]}

ORG = {"@context": "https://schema.org", "@graph": [
  {"@type": "Organization", "@id": SITE + "/#org", "name": "Reelix", "url": SITE + "/", "logo": SITE + "/apple-touch-icon.png",
   "email": "hello@" + SITE.split('//')[1].replace('www.', '')},
  {"@type": "WebSite", "@id": SITE + "/#website", "name": "Reelix", "url": SITE + "/", "publisher": {"@id": SITE + "/#org"}},
  {"@type": "SoftwareApplication", "name": "Reelix", "applicationCategory": "MultimediaApplication", "operatingSystem": "Web",
   "url": SITE + "/", "description": PAGES['index.html'][2],
   "offers": {"@type": "AggregateOffer", "priceCurrency": "USD", "lowPrice": "15", "highPrice": "359", "offerCount": "4"}}]}

for fn, (path, title, desc, prio) in PAGES.items():
    p = os.path.join(ROOT, fn)
    if not os.path.exists(p): continue
    s = open(p, encoding='utf-8').read()
    url = SITE + path
    s = re.sub(r'<title>.*?</title>', f'<title>{html.escape(title)}</title>', s, count=1, flags=re.S)
    s = re.sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{html.escape(desc)}">', s, count=1)
    s = re.sub(r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{html.escape(title)}">', s, count=1)
    s = re.sub(r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{html.escape(desc)}">', s, count=1)
    s = re.sub(r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{SITE}/og.png">', s, count=1)
    # canonical + og:url (replace if present)
    s = re.sub(r'\n<link rel="canonical"[^>]*>|\n<meta property="og:url"[^>]*>', '', s)
    s = s.replace('<meta property="og:type"', f'<link rel="canonical" href="{url}">\n<meta property="og:url" content="{url}">\n<meta property="og:type"', 1)
    # structured data (rebuilt each run)
    s = re.sub(r'\n<script type="application/ld\+json">.*?</script>', '', s, flags=re.S)
    blocks = []
    if fn == 'index.html': blocks.append(ORG)
    f = faq_ld(s)
    if f and fn not in ('privacy.html', 'terms.html'): blocks.append(f)
    if fn not in ('index.html',):
        crumbs = [{"@type": "ListItem", "position": 1, "name": "Reelix", "item": SITE + "/"}]
        if path.startswith('/blog/'):
            crumbs.append({"@type": "ListItem", "position": 2, "name": "Blog", "item": SITE + "/blog"})
        crumbs.append({"@type": "ListItem", "position": len(crumbs) + 1, "name": title.split(' – ')[0].split(' | ')[0], "item": url})
        blocks.append({"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": crumbs})
    if path.startswith('/blog/'):
        blocks.append({"@context": "https://schema.org", "@type": "Article", "headline": title.split(' | ')[0], "description": desc,
            "datePublished": "2026-12-24", "dateModified": "2026-12-24", "image": SITE + "/og.png", "mainEntityOfPage": url,
            "author": {"@type": "Organization", "name": "Reelix", "url": SITE + "/"},
            "publisher": {"@type": "Organization", "name": "Reelix", "logo": {"@type": "ImageObject", "url": SITE + "/apple-touch-icon.png"}}})
    ld = ''.join('\n<script type="application/ld+json">' + json.dumps(b, ensure_ascii=False) + '</script>' for b in blocks)
    s = s.replace('</head>', ld + '\n</head>', 1)
    # one H1 per page: promote the first H2 on pages without an H1
    if '<h1' not in s:
        s = re.sub(r'<h2([^>]*)>(.*?)</h2>', r'<h1 class="h2-as-h1"\1>\2</h1>', s, count=1, flags=re.S)
    # clean internal links (matches vercel.json cleanUrls)
    s = re.sub(r'href="([^"]+)"', clean_href, s)
    open(p, 'w', encoding='utf-8').write(s)

# sitemap + robots
urls = ''.join(f'  <url><loc>{SITE}{v[0]}</loc><lastmod>{TODAY}</lastmod><priority>{v[3]}</priority></url>\n'
               for k, v in PAGES.items() if os.path.exists(os.path.join(ROOT, k)))
open(os.path.join(ROOT, 'sitemap.xml'), 'w').write(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}</urlset>\n')
open(os.path.join(ROOT, 'robots.txt'), 'w').write(f'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /account\nDisallow: /admin\n\nSitemap: {SITE}/sitemap.xml\n')
print('SEO build done for', SITE)
