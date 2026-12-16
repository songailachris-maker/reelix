// Reelix site script, shared by every page
/*
  WAITLIST SETUP
  1. Create a free form at https://formspree.io
  2. Paste its endpoint below, e.g. "https://formspree.io/f/abcdwxyz"
*/
const FORM_ENDPOINT = "https://formspree.io/f/xqpbbjrv";

document.querySelectorAll("[data-waitlist]").forEach(form => {
  const note = form.nextElementSibling;
  const btn = form.querySelector("button");
  form.addEventListener("submit", async e => {
    e.preventDefault();
    note.className = "form-note";
    if (!FORM_ENDPOINT) {
      note.textContent = "Sign-ups aren't connected yet. Add a Formspree endpoint to the page.";
      note.classList.add("err");
      return;
    }
    btn.disabled = true;
    btn.textContent = "Joining…";
    try {
      const res = await fetch(FORM_ENDPOINT, {
        method: "POST",
        headers: { "Accept": "application/json" },
        body: new FormData(form)
      });
      if (!res.ok) throw new Error();
      form.reset();
      note.textContent = "You're on the waitlist. We'll email you when early access opens.";
      note.classList.add("ok");
      btn.textContent = "Joined";
    } catch {
      note.textContent = "Couldn't join the waitlist. Check your email address and try again.";
      note.classList.add("err");
      btn.disabled = false;
      btn.textContent = "Join the waitlist";
    }
  });
});


// ---------- Generator (placeholder until AI is connected) ----------
const $=id=>document.getElementById(id);
if ($('gen-form')) {
const kind=$('gen-form').dataset.kind||'image';
const tabs=[...document.querySelectorAll('.tab')];
let mode='text', ratio='9:16', extraLink='';
const err=$('gen-error');
const isUrl=v=>/^https?:\/\/\S+\.\S+/.test(v);

function setMode(m){
  mode=m;
  tabs.forEach(x=>x.setAttribute('aria-selected',x.dataset.mode===m));
  document.querySelectorAll('.field').forEach(f=>f.hidden=f.dataset.for!==m);
  $('add-url').hidden = m!=='text' || !!extraLink;
  $('url-chip').hidden = m!=='text' || !extraLink;
  if(m!=='text') $('url-inline').hidden=true;
  err.textContent='';
}
tabs.forEach(t=>t.addEventListener('click',()=>setMode(t.dataset.mode)));

// Add URL to a text prompt
$('add-url').addEventListener('click',()=>{ $('url-inline').hidden=false; $('gen-text-url').focus(); });
function saveLink(){
  const v=$('gen-text-url').value.trim();
  if(!v){ $('url-inline').hidden=true; return; }
  if(!isUrl(v)){ err.textContent='Enter a full link, starting with https://'; return; }
  err.textContent=''; extraLink=v;
  $('url-chip-text').textContent=v.replace(/^https?:\/\/(www\.)?/,'');
  $('url-inline').hidden=true; $('add-url').hidden=true; $('url-chip').hidden=false;
}
// Video options: duration + resolution, with credit cost
let duration=5, res='720p';
const PER_SEC={'720p':2.5,'1080p':5};
function updateCost(){
  if(kind!=='video') return;
  const c=Math.ceil(duration*PER_SEC[res]);
  $('cost-val').textContent=c+' credits';
  document.querySelectorAll('[data-cost]').forEach(el=>el.textContent=Math.ceil(+el.dataset.cost*PER_SEC[res])+' credits');
  $('gen-btn').textContent='Generate video';
}
// Length and quality dropdowns (same look as the aspect ratio picker)
const dds=[...document.querySelectorAll('.dd')];
function closeDd(dd){ dd.querySelector('.dd-pop').hidden=true; dd.querySelector('.dd-btn').setAttribute('aria-expanded','false'); }
dds.forEach(dd=>{
  const btn=dd.querySelector('.dd-btn'), pop=dd.querySelector('.dd-pop');
  btn.addEventListener('click',e=>{
    e.stopPropagation();
    const open=pop.hidden;
    dds.forEach(closeDd); if(!$('ratio-pop').hidden){ $('ratio-pop').hidden=true; $('ratio-btn').setAttribute('aria-expanded','false'); }
    pop.hidden=!open; btn.setAttribute('aria-expanded',open);
    if(open) pop.querySelector('[aria-selected="true"]').focus();
  });
  pop.querySelectorAll('.ratio-opt').forEach(o=>o.addEventListener('click',()=>{
    pop.querySelectorAll('.ratio-opt').forEach(x=>x.setAttribute('aria-selected',x===o));
    dd.querySelector('.dd-label').textContent=o.firstChild.textContent;
    if(dd.dataset.dd==='duration') duration=+o.dataset.v; else res=o.dataset.v;
    updateCost(); closeDd(dd); btn.focus();
  }));
});
document.addEventListener('click',e=>{ dds.forEach(dd=>{ if(!dd.contains(e.target)) closeDd(dd); }); });
document.addEventListener('keydown',e=>{ if(e.key==='Escape') dds.forEach(dd=>{ if(!dd.querySelector('.dd-pop').hidden){ closeDd(dd); dd.querySelector('.dd-btn').focus(); } }); });
updateCost();

$('url-save').addEventListener('click',saveLink);
$('gen-text-url').addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); saveLink(); } });
$('url-remove').addEventListener('click',()=>{ extraLink=''; $('gen-text-url').value=''; $('url-chip').hidden=true; $('add-url').hidden=false; });

// Aspect ratio picker
const ratios=(document.querySelector('.ratio-grid').dataset.ratios||'Auto,1:1,3:4,4:3,2:3,3:2,9:16,16:9,5:4,4:5,21:9').split(',');
const grid=document.querySelector('.ratio-grid'), pop=$('ratio-pop'), rbtn=$('ratio-btn');
const iconFor=r=>{ if(r==='Auto') return '<i class="ri auto"></i>'; const [w,h]=r.split(':'); return `<i class="ri" style="--w:${w};--h:${h}"></i>`; };
ratios.forEach(r=>{
  const b=document.createElement('button');
  b.type='button'; b.className='ratio-opt'; b.setAttribute('role','option');
  b.setAttribute('aria-selected',r===ratio); b.innerHTML=iconFor(r)+r;
  b.addEventListener('click',()=>{
    ratio=r; $('ratio-label').textContent=r;
    $('ratio-icon').outerHTML=iconFor(r).replace('<i ','<i id="ratio-icon" ');
    grid.querySelectorAll('.ratio-opt').forEach(o=>o.setAttribute('aria-selected',o===b));
    closePop(); rbtn.focus();
  });
  grid.appendChild(b);
});
function closePop(){ pop.hidden=true; rbtn.setAttribute('aria-expanded','false'); }
rbtn.addEventListener('click',e=>{ e.stopPropagation(); document.querySelectorAll('.dd').forEach(dd=>{ dd.querySelector('.dd-pop').hidden=true; dd.querySelector('.dd-btn').setAttribute('aria-expanded','false'); }); const open=pop.hidden; pop.hidden=!open; rbtn.setAttribute('aria-expanded',open); if(open) grid.querySelector('[aria-selected="true"]').focus(); });
document.addEventListener('click',e=>{ if(!pop.hidden && !pop.contains(e.target)) closePop(); });
document.addEventListener('keydown',e=>{ if(e.key==='Escape' && !pop.hidden){ closePop(); rbtn.focus(); } });

// Generate
$('gen-form').addEventListener('submit',e=>{
  e.preventDefault();
  const val=(mode==='url'?$('gen-url'):$('gen-text')).value.trim();
  if(!val){ err.textContent= mode==='url'?'Paste a product page link to generate an image.':(kind==='video'?'Describe the video you want to generate.':'Describe the image you want to generate.'); return; }
  if(mode==='url'&&!isUrl(val)){ err.textContent='Enter a full link, starting with https://'; return; }
  err.textContent='';
  $('w-mode').value= kind==='video'?'Text to video':(mode==='url'?'URL to image':'Text to image');
  if(kind==='video'){ $('w-video').value=duration+'s, '+res+', '+Math.ceil(duration*PER_SEC[res])+' credits'; }
  $('w-request').value=val;
  $('w-link').value= mode==='text'?extraLink:val;
  $('w-ratio').value=ratio;
  const r=$('gen-result'); r.hidden=true; void r.offsetWidth; r.hidden=false;
  $('email0').focus({preventScroll:true});
});
}


// ---------- Menu ----------
const burger=document.getElementById('burger'), menu=document.getElementById('menu');
burger.addEventListener('click',()=>{ const o=menu.classList.toggle('open'); burger.setAttribute('aria-expanded',o); burger.setAttribute('aria-label',o?'Close menu':'Open menu'); });
if (menu.querySelector('.menu-login')) menu.querySelector('.menu-login').addEventListener('click',()=>{ document.getElementById('nav-note').hidden=false; });
menu.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{ menu.classList.remove('open'); burger.setAttribute('aria-expanded','false'); }));
document.getElementById('login-btn').addEventListener('click',()=>{ const n=document.getElementById('nav-note'); n.hidden=!n.hidden; });

// ---------- Checkout links ----------
/*
  PAYMENTS SETUP
  Paste each Lemon Squeezy checkout link between the quotes.
  Until a link is added, its button shows "Subscriptions open soon".
*/
const CHECKOUT = {
  starter_monthly:  "",
  starter_yearly:   "",
  pro_monthly:      "",
  pro_yearly:       "",
  business_800_monthly:  "",
  business_800_yearly:   "",
  business_1600_monthly: "",
  business_1600_yearly:  "",
  business_3200_monthly: "",
  business_3200_yearly:  "",
  topup100: "",
  topup300: "",
  topup600: ""
};
function applyCheckout(el){
  const url=CHECKOUT[el.dataset.checkout];
  el.href= url || '#';
}
document.querySelectorAll('[data-checkout]').forEach(el=>{
  applyCheckout(el);
  el.addEventListener('click',e=>{
    if(CHECKOUT[el.dataset.checkout]) return;
    e.preventDefault(); const n=document.getElementById('pay-note'); if(!n) return; n.hidden=false; n.scrollIntoView({behavior:'smooth',block:'center'});
  });
});

// ---------- Monthly / yearly toggle + Business credit slider ----------
if (document.getElementById('biz-tier')) {
let period='yearly';
const BIZ=[ {c:800,m:99,y:79}, {c:1600,m:189,y:149}, {c:3200,m:359,y:289} ];
const fmt=n=>n.toLocaleString('en-US');
const DIV=[1,2,4,13,25,30]; // credits per item, same order as chart rows
function updateBusiness(){
  const t=BIZ[+document.getElementById('biz-tier').value], k= period==='monthly'?'m':'y';
  document.getElementById('biz-price').textContent='€'+t[k];
  document.getElementById('biz-billed').textContent= period==='monthly'?'Billed monthly':'€'+fmt(t.y*12)+' billed yearly';
  document.getElementById('biz-credits').textContent=fmt(t.c)+' credits / month';
  document.getElementById('biz-li').textContent=fmt(t.c)+' standard images, or '+Math.floor(t.c/13)+' short videos';
  document.getElementById('biz-tier').setAttribute('aria-valuetext',fmt(t.c)+' credits per month');
  document.querySelectorAll('.tier-labels span').forEach(sp=>sp.classList.toggle('on',+sp.dataset.i===+document.getElementById('biz-tier').value));
  const btn=document.getElementById('biz-btn'); btn.dataset.checkout='business_'+t.c+'_'+period; applyCheckout(btn);
  document.querySelector('#chart-table thead .p-business span').textContent=fmt(t.c)+' credits';
  document.querySelectorAll('#chart-table tbody tr').forEach((tr,i)=>{ const td=tr.querySelector('.p-business'); if(td.textContent!=='—') td.textContent=fmt(Math.floor(t.c/DIV[i])); });
  const pct=document.getElementById('biz-tier').value*50; document.getElementById('biz-tier').style.setProperty('--p',pct+'%');
}
document.getElementById('biz-tier').addEventListener('input',updateBusiness);
document.querySelectorAll('.tier-labels span').forEach(sp=>sp.addEventListener('click',()=>{ document.getElementById('biz-tier').value=sp.dataset.i; updateBusiness(); }));

const periodBtns=[...document.querySelectorAll('.billing button')];
periodBtns.forEach(b=>b.addEventListener('click',()=>{
  period=b.dataset.period; const k= period==='monthly'?'m':'y';
  periodBtns.forEach(x=>x.setAttribute('aria-checked',x===b));
  document.querySelectorAll('.plan .price strong[data-m]').forEach(el=>el.textContent='€'+el.dataset[k]);
  document.querySelectorAll('.plan .billed[data-m]').forEach(el=>el.textContent=el.dataset[k]);
  document.querySelectorAll('[data-plan]').forEach(el=>{ el.dataset.checkout=el.dataset.plan+'_'+period; applyCheckout(el); });
  updateBusiness();
}));
updateBusiness();
}

// ---------- Credits chart plan switcher (mobile) ----------
const ctabs=[...document.querySelectorAll('.chart-tabs button')], ctable=document.getElementById('chart-table');
if (ctable) ctabs.forEach(t=>t.addEventListener('click',()=>{ ctable.dataset.show=t.dataset.show; ctabs.forEach(x=>x.setAttribute('aria-selected',x===t)); }));

// Example reels: repeat the set once so the carousel loops seamlessly
document.querySelectorAll('.reels-track').forEach(track=>{
  [...track.children].forEach(card=>{ const c=card.cloneNode(true); c.setAttribute('aria-hidden','true'); track.appendChild(c); });
});

// Put real videos or images into the phones.
// Each phone has data-video="videos/reelN.mp4". Upload a file with that name and it appears.
// Images work too: change the name to e.g. videos/reel3.jpg. Missing files keep the drawing.
document.querySelectorAll('.phone[data-video]').forEach(phone => {
  const src = phone.dataset.video;
  if (!src) return;
  const screen = phone.querySelector('.screen');
  const isImage = /\.(jpe?g|png|webp|avif)$/i.test(src);
  const el = document.createElement(isImage ? 'img' : 'video');
  if (isImage) { el.alt = ''; el.loading = 'lazy'; el.className = 'media'; }
  else {
    Object.assign(el, { muted: true, loop: true, autoplay: true, playsInline: true, preload: 'metadata' });
    el.setAttribute('muted', ''); el.setAttribute('playsinline', ''); el.className = 'media';
  }
  el.addEventListener(isImage ? 'load' : 'loadeddata', () => phone.classList.add('has-video'));
  el.addEventListener('error', () => el.remove());
  el.src = src;
  screen.prepend(el);
});
