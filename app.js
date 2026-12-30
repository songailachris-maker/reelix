// Visit counter for the owner dashboard (no cookies, nothing personal stored)
(function(){
  try{
    if(location.pathname.startsWith('/admin') || /^(localhost|127\.)/.test(location.hostname) && !window.REELIX_TRACK_LOCAL) return;
    const utm=new URLSearchParams(location.search).get('utm_source')||'';
    const body=JSON.stringify({path:location.pathname, ref:document.referrer, utm});
    if(navigator.sendBeacon) navigator.sendBeacon('/api/track', new Blob([body],{type:'text/plain'}));
    else fetch('/api/track',{method:'POST',body,keepalive:true});
  }catch(e){}
})();
// ---------- Currency: euros in Europe, dollars everywhere else ----------
// Prices in the page are written as <span class="cur">$</span>19; the symbol switches to € for European visitors.
window.REELIX_CFG = window.REELIX_CFG || fetch('/api/config').then(r => r.ok ? r.json() : null).catch(() => null);
let CUR = (() => { try { return localStorage.getItem('rx_cur') === 'eur' ? '€' : '$'; } catch { return '$'; } })();
function money(str){ return CUR === '€' ? String(str).replace(/\$/g, '€') : String(str); }
window.REELIX_MONEY = s => money(s);
function applyCurrency(){ document.querySelectorAll('.cur').forEach(e => { e.textContent = CUR; }); document.dispatchEvent(new Event('reelix:currency')); }
applyCurrency();
window.REELIX_CFG.then(cfg => {
  if (!cfg || !cfg.currency) return;
  const next = cfg.currency === 'eur' ? '€' : '$';
  try { localStorage.setItem('rx_cur', cfg.currency); } catch {}
  if (next !== CUR) { CUR = next; applyCurrency(); }
});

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
  document.querySelectorAll('.field').forEach(f=>f.hidden=!f.dataset.for.split(' ').includes(m));
  const withText = m==='text' || m==='image';
  $('add-url').hidden = !withText || !!extraLink;
  $('url-chip').hidden = !withText || !extraLink;
  if(!withText) $('url-inline').hidden=true;
  const ta=$('gen-text');
  if(!ta.dataset.ph) ta.dataset.ph=ta.placeholder;
  ta.placeholder = m!=='image' ? ta.dataset.ph : kind==='video' ? 'Describe how your image should come to life, e.g. slow push-in, the serum drips onto a fingertip, soft morning light. Add your product link for better results.' : 'Describe what to make with your image, e.g. put this bottle on a sunny beach towel, summer ad style. Add your product link for better results.';
  err.textContent='';
}
tabs.forEach(t=>t.addEventListener('click',()=>setMode(t.dataset.mode)));

// Image to image: read the upload, shrink it in the browser (max 1536px) and keep it as a JPEG data URL
let upload='';
if($('gen-file')){
  const MAX_MB=10, MAX_SIDE=1536;
  function clearUpload(){ upload=''; $('gen-file').value=''; $('thumb').hidden=true; $('drop').hidden=false; }
  function handleFile(file){
    err.textContent='';
    if(!file) return;
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)){ err.textContent='Upload a JPG, PNG or WebP image.'; return; }
    if(file.size>MAX_MB*1024*1024){ err.textContent='That image is over 10 MB. Try a smaller one.'; return; }
    const url=URL.createObjectURL(file), img=new Image();
    img.onload=()=>{
      const s=Math.min(1, MAX_SIDE/Math.max(img.naturalWidth,img.naturalHeight));
      const c=document.createElement('canvas'); c.width=Math.round(img.naturalWidth*s); c.height=Math.round(img.naturalHeight*s);
      const ctx=c.getContext('2d'); ctx.fillStyle='#fff'; ctx.fillRect(0,0,c.width,c.height); ctx.drawImage(img,0,0,c.width,c.height);
      upload=c.toDataURL('image/jpeg',0.9); URL.revokeObjectURL(url);
      $('thumb-img').src=upload; $('thumb-name').textContent=file.name; $('thumb').hidden=false; $('drop').hidden=true;
    };
    img.onerror=()=>{ URL.revokeObjectURL(url); err.textContent="Couldn't read that image. Try another file."; };
    img.src=url;
  }
  $('gen-file').addEventListener('change',e=>handleFile(e.target.files[0]));
  $('thumb-remove').addEventListener('click',clearUpload);
  const drop=$('drop');
  ['dragenter','dragover'].forEach(ev=>drop.addEventListener(ev,e=>{ e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave','drop'].forEach(ev=>drop.addEventListener(ev,e=>{ e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop',e=>handleFile(e.dataTransfer.files[0]));
}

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
// Video options: length + quality, with credit cost
let duration=5, vmodel='standard', vAllowed=null, vCredits=null, vLogged=false;
const PER_SEC={standard:2.5, fullhd:5, premium:6, ultra:10};
const MAX_SEC={standard:30, fullhd:30, premium:15, ultra:30};
const NEEDS={fullhd:'the Business plan', premium:'the Pro or Business plan', ultra:'Business 3,200'};
const vcost=(m,d)=>Math.ceil(d*PER_SEC[m]);
function updateCost(){
  if(kind!=='video') return;
  const c=vcost(vmodel,duration);
  $('cost-val').textContent=c+' credits';
  document.querySelectorAll('[data-cost]').forEach(el=>{
    const d=+el.dataset.cost, ok=d<=MAX_SEC[vmodel], b=el.closest('.ratio-opt');
    el.textContent= ok ? vcost(vmodel,d)+' credits' : 'Not on this quality';
    b.disabled=!ok;
  });
  document.querySelectorAll('[data-dd="model"] .ratio-opt').forEach(o=>o.classList.toggle('locked', !!vAllowed && !vAllowed.includes(o.dataset.v)));
  const extra=$('cost-extra');
  if(extra){
    if(!vLogged) extra.textContent='Videos come with every plan. Log in to start.';
    else if(!vAllowed || !vAllowed.length) extra.textContent='Videos come with every plan. Choose a plan to start.';
    else if(!vAllowed.includes(vmodel)) extra.textContent='This quality needs '+NEEDS[vmodel]+'.';
    else extra.textContent= vCredits!=null ? 'You have '+vCredits.toLocaleString('en-US')+' credits.' : '';
  }
  $('gen-btn').textContent='Generate video';
}
// Know the visitor's plan, so the picker can show what's included
// (auth.js loads after this file, so wait for the page to finish loading)
if(kind==='video') window.addEventListener('load',()=>{
  if(!window.Reelix) return;
  window.Reelix.token().then(async t=>{
    if(!t){ updateCost(); return; }
    vLogged=true;
    const r=await window.Reelix.api('/api/me');
    if(r.ok){ vAllowed=r.data.videoModels||[]; vCredits=r.data.credits; }
    updateCost();
  }).catch(()=>{});
});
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
    dd.querySelector('.dd-label').textContent=o.dataset.label||o.firstChild.textContent;
    if(dd.dataset.dd==='duration') duration=+o.dataset.v;
    else { vmodel=o.dataset.v;
      if(duration>MAX_SEC[vmodel]){ duration=MAX_SEC[vmodel]; const dsel=document.querySelector('[data-dd="duration"]');
        dsel.querySelectorAll('.ratio-opt').forEach(x=>x.setAttribute('aria-selected',+x.dataset.v===duration)); dsel.querySelector('.dd-label').textContent=duration+'s'; } }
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
function showResult(state){
  const r=$('gen-result');
  r.classList.toggle('loading',state==='loading');
  r.hidden=false;
}
function setResult({title,msg,image,video,actions,waitlist,download,plans,login,dlLabel}){
  $('gen-title').textContent=title; $('gen-msg').textContent=msg||'';
  let dl=$('gen-download');
  if(!dl){ dl=document.createElement('button'); dl.type='button'; dl.className='btn gen-dl'; dl.id='gen-download'; dl.textContent='Download full resolution'; ($('gen-video')||$('gen-preview')).after(dl);
    dl.addEventListener('click',async()=>{ const id=dl.dataset.id; dl.dataset.label=dl.textContent; dl.disabled=true; dl.textContent='Preparing…';
      const r=await window.Reelix.api('/api/download?id='+encodeURIComponent(id));
      dl.disabled=false; dl.textContent=dl.dataset.label||'Download full resolution';
      if(r.ok && r.data.url) location.href=r.data.url; else $('gen-msg').textContent=r.data.message||"Couldn't prepare the download. Try again."; }); }
  dl.hidden=!download; if(download) dl.dataset.id=download;
  dl.textContent = dlLabel || 'Download full resolution';
  if($('gen-video')){ const v=$('gen-video-el'); $('gen-video').hidden=!video; if(video){ if(v.src!==video) v.src=video; } else { v.removeAttribute('src'); v.load(); } }
  let lg=$('gen-login');
  if(!lg && $('gen-actions')){ lg=document.createElement('a'); lg.className='btn ghost-dark'; lg.id='gen-login'; lg.textContent='Log in'; lg.href='/login?next='+encodeURIComponent(location.pathname+'#generator'); $('gen-plans-btn') ? $('gen-plans-btn').after(lg) : $('gen-actions').prepend(lg); }
  if(lg) lg.hidden=!login;
  const note=document.querySelector('#gen-actions .gen-actions-note');
  if(note) note.textContent = kind==='video' ? (login ? 'Videos come with every plan, from '+money('$15')+' a month.' : plans ? 'Top up credits or upgrade your plan on the pricing page.' : '') : plans ? 'Top up credits or upgrade your plan on the pricing page.' : (window.REELIX_PAYMENTS ? 'Subscribe to download in full resolution and keep creating.' : 'Plans open soon. Join the waitlist to get the full-quality version first.');
  $('gen-msg').hidden=!msg;
  $('gen-preview').hidden=!image;
  if(image){ $('gen-img').src=image.src; $('gen-img').width=image.w; $('gen-img').height=image.h; }
  $('gen-actions').hidden=!actions;
  $('gen-wait').hidden=!waitlist;
  document.querySelectorAll('#gen-result .form-note, #gen-result .consent').forEach(n=>n.hidden=!waitlist);
}
const OPENS_SOON={title: kind==='video'?'Video generation opens soon':'Generation opens soon', msg:"Reelix is in early access. Leave your email and we'll let you know when you can create this.", waitlist:true};
if($('gen-preview')){ ['contextmenu','dragstart','copy'].forEach(ev=>$('gen-preview').addEventListener(ev,e=>e.preventDefault())); }

// Videos: start on the server, then check every few seconds until it's ready (1 to 5 minutes)
let polling=null;
async function makeVideo(val){
  const btn=$('gen-btn');
  if(!vLogged){ setResult({title:'Log in to make videos', msg:'Videos come with every plan. Log in, or choose a plan to get started.', actions:true, login:true}); showResult(); $('gen-result').scrollIntoView({behavior:'smooth',block:'nearest'}); return; }
  if(polling){ clearTimeout(polling); polling=null; }
  btn.disabled=true; btn.textContent='Starting…';
  setResult({title:'Starting your video…', msg:'Checking your product and preparing the scene.'});
  showResult('loading'); $('gen-result').scrollIntoView({behavior:'smooth',block:'nearest'});
  const r=await window.Reelix.api('/api/video',{method:'POST', headers:{'X-Requested-With':'reelix'},
    body:{mode, prompt: mode==='url'?'':val, link: mode==='url'?val:extraLink, ratio, duration, model:vmodel, image: mode==='image'?upload:undefined}}).catch(()=>({ok:false,status:0,data:{}}));
  btn.disabled=false; btn.textContent='Generate video';
  const d=r.data||{};
  if(!r.ok){
    if(r.status===401){ vLogged=false; setResult({title:'Log in to make videos', msg:d.message, actions:true, login:true}); }
    else if(d.error==='needs_plan'||d.error==='needs_upgrade'){ setResult({title: d.error==='needs_plan'?'Choose a plan to make videos':'Upgrade for this quality', msg:d.message, actions:true, plans:true}); }
    else if(d.error==='no_credits'){ setResult({title:'Not enough credits', msg:d.message, actions:true, plans:true}); }
    else setResult({title:"Couldn't start the video", msg:d.message||'Something went wrong. Try again in a moment.'});
    showResult(); return;
  }
  if(typeof d.credits==='number'){ vCredits=d.credits; updateCost(); }
  const started=Date.now();
  const tick=async()=>{
    const secs=Math.round((Date.now()-started)/1000);
    const x=await window.Reelix.api('/api/video?id='+d.id).catch(()=>({ok:false,data:{}}));
    const s=x.data||{};
    if(x.ok && s.status==='done'){
      setResult({title:'Your video is ready', msg:'Saved to your account. '+(vCredits!=null?vCredits.toLocaleString('en-US')+' credits left.':''), video:s.url, download:d.id, dlLabel:'Download video'});
      showResult(); polling=null; return;
    }
    if(x.ok && s.status==='failed'){
      setResult({title:"Couldn't create the video", msg:s.message});
      showResult(); polling=null;
      const m=await window.Reelix.api('/api/me'); if(m.ok){ vCredits=m.data.credits; updateCost(); }
      return;
    }
    const mins=Math.floor(secs/60), rest=secs%60;
    setResult({title:'Creating your video…', msg:`Videos take 1 to 5 minutes. You can leave this page: it will be saved to your account. (${mins?mins+' min ':''}${rest}s)`});
    showResult('loading');
    polling=setTimeout(tick, secs<60?5000:8000);
  };
  polling=setTimeout(tick, 4000);
}

$('gen-form').addEventListener('submit',async e=>{
  e.preventDefault();
  const val=(mode==='url'?$('gen-url'):$('gen-text')).value.trim();
  if(mode==='image' && !upload){ err.textContent= kind==='video'?'Upload an image to turn into a video.':'Upload an image to start from.'; return; }
  if(!val && mode!=='image'){ err.textContent= mode==='url'?(kind==='video'?'Paste a product page link to generate a video.':'Paste a product page link to generate an image.'):(kind==='video'?'Describe the video you want to generate.':'Describe the image you want to generate.'); return; }
  if(mode==='url'&&!isUrl(val)){ err.textContent='Enter a full link, starting with https://'; return; }
  err.textContent='';
  $('w-mode').value= kind==='video'?(mode==='url'?'URL to video':mode==='image'?'Image to video':'Text to video'):(mode==='url'?'URL to image':mode==='image'?'Image to image':'Text to image');
  if(kind==='video'){ $('w-video').value=duration+'s, '+vmodel+', '+vcost(vmodel,duration)+' credits'; }
  $('w-request').value=val;
  $('w-link').value= mode==='url'?val:extraLink;
  $('w-ratio').value=ratio;

  if(kind==='video'){ return makeVideo(val); }

  // Images: generate for real
  const btn=$('gen-btn'), label=btn.textContent;
  btn.disabled=true; btn.textContent='Generating…';
  setResult({title:'Creating your image…', msg:'This usually takes 10 to 20 seconds.'});
  showResult('loading');
  $('gen-result').scrollIntoView({behavior:'smooth',block:'nearest'});
  try{
    const tok = window.Reelix ? await window.Reelix.token().catch(()=>null) : null;
    const r=await fetch('/api/generate',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'reelix', ...(tok?{Authorization:'Bearer '+tok}:{})},
      body:JSON.stringify({mode, prompt: mode==='url'?'':val, link: mode==='url'?val:extraLink, ratio, image: mode==='image'?upload:undefined})});
    let data={}; try{ data=await r.json(); }catch{}
    if(r.ok && data.image && data.paid){
      setResult({title:'Your image is ready', msg:`Saved to your account. ${data.credits} credit${data.credits===1?'':'s'} left.`, image:{src:data.image,w:data.width,h:data.height}, download:data.id});
    } else if(r.status===402 && data.error==='no_credits'){
      setResult({title:"You're out of credits", msg:data.message, actions:true, plans:true});
    } else if(r.ok && data.image){
      setResult({title:"Here's your free preview", msg:'Choose a plan to download it in full resolution and keep creating.', image:{src:data.image,w:data.width,h:data.height}, actions:true, waitlist:true});
    } else if(r.status===402){
      setResult({title:"You've used your free image", msg:'Choose a plan to keep creating images and videos.', actions:true, waitlist:true});
    } else if(r.status===503 || r.status===404 || r.status===405){
      setResult(OPENS_SOON);
    } else if(r.status===429){
      setResult({title:'Free previews are paused for today', msg:data.message, waitlist:true});
    } else {
      setResult({title:"Couldn't create the image", msg:data.message||'Something went wrong. Try again in a moment.'});
    }
  }catch{
    setResult(OPENS_SOON);
  }finally{
    showResult(); btn.disabled=false; btn.textContent=label;
  }
});
}


// ---------- Menu ----------
const burger=document.getElementById('burger'), menu=document.getElementById('menu');
burger.addEventListener('click',()=>{ const o=menu.classList.toggle('open'); burger.setAttribute('aria-expanded',o); burger.setAttribute('aria-label',o?'Close menu':'Open menu'); });
menu.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{ menu.classList.remove('open'); burger.setAttribute('aria-expanded','false'); }));
// Log in / Account buttons are handled in auth.js

// ---------- Checkout (Stripe) ----------
// Buttons carry data-checkout="pro_yearly", "business_1600_monthly", "topup300" ...
function applyCheckout(){} // kept for the Business slider below
async function startCheckout(item, el){
  const note=document.getElementById('pay-note');
  const show=html=>{ if(!note) return; note.innerHTML=html; note.hidden=false; note.scrollIntoView({behavior:'smooth',block:'center'}); };
  if(!window.Reelix){ show('Subscriptions open soon. <a href="#join">Join the waitlist</a> and we\'ll email you when you can subscribe.'); return; }
  const token=await window.Reelix.token();
  if(!token){
    await window.Reelix.ready;
    if(!window.Reelix.client()){ show('Subscriptions open soon. <a href="#join">Join the waitlist</a> and we\'ll email you when you can subscribe.'); return; }
    location.href='/login?next='+encodeURIComponent('/pricing?buy='+item); return;
  }
  if(el){ el.dataset.label=el.dataset.label||el.textContent; el.textContent='Opening checkout…'; }
  const r=await window.Reelix.api('/api/checkout',{method:'POST',body:{item}});
  if(el) el.textContent=el.dataset.label;
  if(r.ok && r.data.url){ location.href=r.data.url; return; }
  if(r.status===503) show('Subscriptions open soon. <a href="#join">Join the waitlist</a> and we\'ll email you when you can subscribe.');
  else show(((r.data.message||'Something went wrong. Try again in a moment.')+(r.data.detail?' ('+r.data.detail+')':'')).replace(/</g,'&lt;'));
}
document.querySelectorAll('[data-checkout]').forEach(el=>{
  el.addEventListener('click',e=>{ e.preventDefault(); startCheckout(el.dataset.checkout, el); });
});
window.addEventListener('load',()=>{ // coming back from login with ?buy=...
  const buy=new URLSearchParams(location.search).get('buy');
  if(buy && /^[a-z0-9_]+$/.test(buy) && window.Reelix) window.Reelix.token().then(t=>{ if(t) startCheckout(buy); });
});

// ---------- Monthly / yearly toggle + Business credit slider ----------
if (document.getElementById('biz-tier')) {
let period='yearly';
const BIZ=[ {c:800,m:99,y:79}, {c:1600,m:189,y:149}, {c:3200,m:359,y:289} ];
const fmt=n=>n.toLocaleString('en-US');
const DIV=[1,13,25,30,50]; // credits per item, same order as chart rows
function updateBusiness(){
  const t=BIZ[+document.getElementById('biz-tier').value], k= period==='monthly'?'m':'y';
  document.getElementById('biz-price').textContent=money('$'+t[k]);
  document.getElementById('biz-billed').textContent= period==='monthly'?'Billed monthly':money('$'+fmt(t.y*12)+' billed yearly');
  document.getElementById('biz-credits').textContent=fmt(t.c)+' credits / month';
  document.getElementById('biz-li').textContent=fmt(t.c)+' images, or '+Math.floor(t.c/13)+' short videos';
  document.getElementById('biz-tier').setAttribute('aria-valuetext',fmt(t.c)+' credits per month');
  document.querySelectorAll('.tier-labels span').forEach(sp=>sp.classList.toggle('on',+sp.dataset.i===+document.getElementById('biz-tier').value));
  const btn=document.getElementById('biz-btn'); btn.dataset.checkout='business_'+t.c+'_'+period; applyCheckout(btn);
  document.querySelector('#chart-table thead .p-business span').textContent=fmt(t.c)+' credits';
  document.querySelectorAll('#chart-table tbody tr').forEach((tr,i)=>{ const td=tr.querySelector('.p-business');
    if(tr.dataset.only) td.textContent= t.c===+tr.dataset.only ? fmt(Math.floor(t.c/DIV[i])) : '3,200 only';
    else if(td.textContent!=='—') td.textContent=fmt(Math.floor(t.c/DIV[i])); });
  const pct=document.getElementById('biz-tier').value*50; document.getElementById('biz-tier').style.setProperty('--p',pct+'%');
}
document.getElementById('biz-tier').addEventListener('input',updateBusiness);
document.querySelectorAll('.tier-labels span').forEach(sp=>sp.addEventListener('click',()=>{ document.getElementById('biz-tier').value=sp.dataset.i; updateBusiness(); }));

const periodBtns=[...document.querySelectorAll('.billing button')];
periodBtns.forEach(b=>b.addEventListener('click',()=>{
  period=b.dataset.period; const k= period==='monthly'?'m':'y';
  periodBtns.forEach(x=>x.setAttribute('aria-checked',x===b));
  document.querySelectorAll('.plan .price strong[data-m]').forEach(el=>el.textContent=money('$'+el.dataset[k]));
  document.querySelectorAll('.plan .billed[data-m]').forEach(el=>el.textContent=money(el.dataset[k]));
  document.querySelectorAll('[data-plan]').forEach(el=>{ el.dataset.checkout=el.dataset.plan+'_'+period; applyCheckout(el); });
  updateBusiness();
}));
updateBusiness();
document.addEventListener('reelix:currency',()=>{ const on=document.querySelector('.billing button[aria-checked="true"]'); if(on) on.click(); else updateBusiness(); });
}

// ---------- Credits chart plan switcher (mobile) ----------
const ctabs=[...document.querySelectorAll('.chart-tabs button')], ctable=document.getElementById('chart-table');
if (ctable) ctabs.forEach(t=>t.addEventListener('click',()=>{ ctable.dataset.show=t.dataset.show; ctabs.forEach(x=>x.setAttribute('aria-selected',x===t)); }));

// Example reels: repeat the set once so the carousel loops seamlessly
document.querySelectorAll('.reels-track').forEach(track=>{
  [...track.children].forEach(card=>{ const c=card.cloneNode(true); c.setAttribute('aria-hidden','true'); track.appendChild(c); });
});

// ---------- Speed: videos only download and play when they are on screen ----------
const lazyIO = ('IntersectionObserver' in window) ? new IntersectionObserver(entries => {
  entries.forEach(({ target: v, isIntersecting }) => {
    if (isIntersecting) {
      if (!v.src && v.dataset.src) { v.src = v.dataset.src; v.preload = 'auto'; }
      v.play().catch(() => {});
    } else if (!v.paused) v.pause();
  });
}, { rootMargin: '200px 0px' }) : null;
function lazyVideo(v) {
  if (lazyIO) lazyIO.observe(v);
  else if (v.dataset.src) { v.src = v.dataset.src; v.autoplay = true; }
}
document.querySelectorAll('video[data-src]').forEach(lazyVideo);

// Put real videos or images into the phones.
// Each phone has data-video="videos/reelN.mp4". Upload a file with that name and it appears.
// Images work too: change the name to e.g. videos/reel3.jpg. Missing files keep the drawing.
document.querySelectorAll('.phone[data-video]').forEach(phone => {
  const src = phone.dataset.video;
  if (!src) return;
  const screen = phone.querySelector('.screen');
  const isImage = /\.(jpe?g|png|webp|avif)$/i.test(src);
  const el = document.createElement(isImage ? 'img' : 'video');
  if (isImage) { const cap = phone.querySelector('.shot-cap'); el.alt = cap ? 'Example ad made with Reelix: ' + cap.textContent.trim() : 'Example ad made with Reelix'; el.loading = 'lazy'; el.className = 'media'; }
  else {
    Object.assign(el, { muted: true, loop: true, playsInline: true, preload: 'none' });
    el.setAttribute('muted', ''); el.setAttribute('playsinline', ''); el.className = 'media';
  }
  el.addEventListener(isImage ? 'load' : 'loadeddata', () => phone.classList.add('has-video'));
  el.addEventListener('error', () => el.remove());
  if (isImage) el.src = src; else el.dataset.src = src;
  screen.prepend(el);
  if (!isImage) lazyVideo(el);
});

// ---------- Home: use case tabs ----------
(function(){
  const tabs=[...document.querySelectorAll('.uc-tabs [role=tab]')];
  if(!tabs.length) return;
  function show(t,focus){
    tabs.forEach(x=>{ const on=x===t; x.setAttribute('aria-selected',on); x.tabIndex=on?0:-1;
      const p=document.getElementById(x.getAttribute('aria-controls')); p.hidden=!on;
      const v=p.querySelector('video'); if(v){ if(on){ v.preload='auto'; v.play().catch(()=>{}); } else v.pause(); } });
    if(focus) t.focus();
  }
  tabs.forEach((t,i)=>{
    t.addEventListener('click',()=>show(t));
    t.addEventListener('keydown',e=>{
      if(e.key==='ArrowRight'||e.key==='ArrowLeft'){ e.preventDefault(); show(tabs[(i+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length],true); }
    });
  });
  // start the first video when the section comes into view
  const first=document.querySelector('.uc-panel:not([hidden]) video');
  if(first && 'IntersectionObserver' in window){
    new IntersectionObserver((es,o)=>{ if(es[0].isIntersecting){ first.preload='auto'; first.play().catch(()=>{}); o.disconnect(); } }).observe(first);
  }
})();

// ---------- Social proof + results ----------
/*
  REAL DATA GOES HERE. While a value is null, that part stays hidden on the live site.
  To review the design with sample numbers, open the site with ?design=1 at the end,
  e.g. https://getreelix.ai/?design=1  (sample data is clearly labelled there).
*/
const SOCIAL_PROOF = {
  rating: null,        // e.g. 4.6
  reviews: null,       // e.g. 312
  reviewsUrl: null,    // e.g. "https://www.trustpilot.com/review/getreelix.ai" (leave null to keep the bar unclickable)
  // Normally leave rating/reviews null: they come from your Google Sheet through /api/reviews.
  results: null,       // real charts: same shape as SAMPLE.results below
  showIllustration: true // until real results exist, show the sample charts publicly, labelled as an illustration
};
const SAMPLE = {
  rating: 4.5, reviews: 5394, reviewsUrl: null,
  results: [
    { title:'Purchases from ads', unit:'', kind:'bars', stats:[['892','purchases'],[money('$38.40'),'per purchase']],
      labels:['W1','W2','W3','W4','W5','W6','W7','W8','W9','W10','W11','W12'],
      values:[38,41,44,52,58,66,71,79,84,93,101,112], marker:3, markerLabel:'More creative' },
    { title:'Cost per purchase', unit:money('$'), kind:'line', stats:[['−34%','in 12 weeks']], better:'lower',
      labels:['W1','W2','W3','W4','W5','W6','W7','W8','W9','W10','W11','W12'],
      values:[58,57,59,52,49,47,45,44,42,40,39,38.4], marker:3, markerLabel:'More creative' },
    { title:'New ads launched per month', unit:'', kind:'bars', stats:[['6×','more creative tested']],
      labels:['Jul','Aug','Sep','Oct','Nov','Dec'], values:[4,5,4,18,26,31], marker:3, markerLabel:'More creative' }
  ]
};
(function(){
  const design = /[?&]design=1\b/.test(location.search);
  const data = {
    rating: SOCIAL_PROOF.rating ?? (design ? SAMPLE.rating : null),
    reviews: SOCIAL_PROOF.reviews ?? (design ? SAMPLE.reviews : null),
    reviewsUrl: SOCIAL_PROOF.reviewsUrl,
    results: SOCIAL_PROOF.results ?? ((design || SOCIAL_PROOF.showIllustration) ? SAMPLE.results : null)
  };
  const illustrative = SOCIAL_PROOF.results == null && !design && SOCIAL_PROOF.showIllustration;
  const usingSample = k => SOCIAL_PROOF[k] == null && design;

  // Review bar
  const rv=document.getElementById('reviews');
  function renderBar(rating,count,isSample){
    if(!rv) return;
    rv.querySelector('.rv-stars').hidden=false;
    document.getElementById('rv-link').hidden=false;
    document.getElementById('rv-empty').hidden=true;
    document.getElementById('rv-score').textContent=rating.toFixed(1)+'/5';
    document.getElementById('rv-count').textContent=count.toLocaleString('en-US');
    document.getElementById('rv-word').textContent= count===1?'review':'reviews';
    rv.querySelector('.rv-fill').style.width=(rating/5*100)+'%';
    rv.setAttribute('aria-label',`Rated ${rating} out of 5 from ${count} reviews`);
    if(data.reviewsUrl){ const a=document.getElementById('rv-link'); a.href=data.reviewsUrl; a.target='_blank'; a.rel='noopener'; }
    document.getElementById('rv-sample').hidden=!isSample;
    rv.hidden=false;
  }
  function renderEmpty(){
    if(!rv) return;
    rv.querySelector('.rv-stars').hidden=true;
    document.getElementById('rv-link').hidden=true;
    document.getElementById('rv-empty').hidden=false;
    rv.hidden=false;
  }
  function renderCards(list){
    const sec=document.getElementById('testimonials'), grid=document.getElementById('tm-grid');
    if(!sec || !list.length) return;
    const esc=s=>String(s||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    grid.innerHTML=list.map(r=>`<figure class="tm">
      <div class="tm-stars" aria-label="${r.rating} out of 5 stars">${'★'.repeat(r.rating)}<span>${'★'.repeat(5-r.rating)}</span></div>
      <blockquote>${esc(r.text)}</blockquote>
      <figcaption><strong>${esc(r.name)}</strong>${r.company?`<span>${esc(r.company)}</span>`:''}${r.label!=='Customer'?`<em>${esc(r.label)}</em>`:''}</figcaption>
    </figure>`).join('');
    sec.hidden=false;
  }
  if(SOCIAL_PROOF.rating && SOCIAL_PROOF.reviews){ renderBar(SOCIAL_PROOF.rating,SOCIAL_PROOF.reviews,false); }
  else if(design){ renderBar(SAMPLE.rating,SAMPLE.reviews,true); }
  else {
    renderEmpty();
    // Real reviews from the Google Sheet (via /api/reviews)
    if((rv || document.getElementById('testimonials')) && location.protocol.startsWith('http')){
      fetch('/api/reviews').then(r=>r.ok?r.json():null).then(d=>{
        if(!d) return;
        if(d.count>0 && d.rating) renderBar(d.rating,d.count,false);
        if(d.reviews && d.reviews.length) renderCards(d.reviews);
      }).catch(()=>{});
    }
  }

  // Results charts
  const sec=document.getElementById('results'), grid=document.getElementById('res-grid');
  if(!sec || !data.results) return;
  document.getElementById('results-sample').hidden=!usingSample('results');
  document.getElementById('res-note').hidden=!illustrative;
  const W=520,H=200,P={l:8,r:8,t:16,b:26};
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  data.results.forEach(c=>{
    const max=Math.max(...c.values)*1.12, n=c.values.length, iw=W-P.l-P.r, ih=H-P.t-P.b;
    const x=i=>P.l+(c.kind==='bars'? (i+0.5)*iw/n : i*iw/(n-1)), y=v=>P.t+ih-(v/max)*ih;
    let marks='';
    const mx = c.marker!=null ? (c.kind==='bars'? P.l+c.marker*iw/n : x(c.marker)) : null;
    const grid3=[0.25,0.5,0.75,1].map(f=>`<line x1="${P.l}" x2="${W-P.r}" y1="${P.t+ih-f*ih}" y2="${P.t+ih-f*ih}" class="gl"/>`).join('');
    if(c.kind==='bars'){
      const bw=Math.min(28,iw/n-6);
      c.values.forEach((v,i)=>{ const h=(v/max)*ih, after=c.marker==null||i>=c.marker;
        marks+=`<g class="pt" tabindex="0" data-tip="${esc(c.labels[i])}: ${c.unit}${v}"><rect class="hit" x="${x(i)-iw/n/2}" y="${P.t}" width="${iw/n}" height="${ih}"/><path class="bar${after?'':' pre'}" d="M${x(i)-bw/2},${P.t+ih} v${-(h-4)} q0,-4 4,-4 h${bw-8} q4,0 4,4 v${h-4}z"/></g>`; });
    } else {
      const pts=c.values.map((v,i)=>[x(i),y(v)]);
      const line=pts.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ');
      marks+=`<path class="area" d="${line} L${pts[n-1][0]},${P.t+ih} L${pts[0][0]},${P.t+ih}z"/><path class="ln" d="${line}"/>`;
      pts.forEach((p,i)=>{ marks+=`<g class="pt" tabindex="0" data-tip="${esc(c.labels[i])}: ${c.unit}${c.values[i]}"><rect class="hit" x="${p[0]-iw/n/2}" y="${P.t}" width="${iw/n}" height="${ih}"/><circle class="dot" cx="${p[0]}" cy="${p[1]}" r="4.5"/></g>`; });
    }
    const labels=c.labels.map((l,i)=> (n<=6||i%2===0)?`<text x="${x(i)}" y="${H-6}" class="ax">${esc(l)}</text>`:'').join('');
    const marker = mx!=null ? `<line x1="${mx}" x2="${mx}" y1="${P.t-6}" y2="${P.t+ih}" class="mk"/><text x="${mx+6}" y="${P.t+4}" class="mkt">${esc(c.markerLabel||'')}</text>` : '';
    const card=document.createElement('figure'); card.className='res-card';
    card.innerHTML=`<figcaption><span class="res-title">${esc(c.title)}</span>${usingSample('results')?'<span class="sample-tag">Sample data</span>':''}</figcaption>
      <div class="res-stats">${c.stats.map(s=>`<p><strong>${esc(s[0])}</strong><span>${esc(s[1])}</span></p>`).join('')}</div>
      <div class="res-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.title)}: ${c.labels.map((l,i)=>l+' '+c.unit+c.values[i]).join(', ')}">${grid3}${marker}${marks}${labels}</svg><div class="tip" hidden></div></div>`;
    grid.appendChild(card);
    const tip=card.querySelector('.tip'), box=card.querySelector('.res-chart');
    card.querySelectorAll('.pt').forEach(g=>{
      const show=()=>{ const r=g.getBoundingClientRect(), b=box.getBoundingClientRect(); tip.textContent=g.dataset.tip; tip.hidden=false;
        tip.style.left=Math.min(Math.max(r.left-b.left+r.width/2,40),b.width-40)+'px'; g.classList.add('on'); };
      const hide=()=>{ tip.hidden=true; g.classList.remove('on'); };
      g.addEventListener('mouseenter',show); g.addEventListener('focus',show); g.addEventListener('mouseleave',hide); g.addEventListener('blur',hide);
    });
  });
  sec.hidden=false;
})();

// ---------- Use cases dropdown ----------
document.querySelectorAll('.ucm').forEach(ucm=>{
  const btn=ucm.querySelector('.ucm-btn'), panel=ucm.querySelector('.ucm-panel');
  const desktop=()=>window.matchMedia('(min-width:1121px)').matches;
  let t;
  const open=()=>{ clearTimeout(t); panel.hidden=false; ucm.classList.add('open'); btn.setAttribute('aria-expanded','true'); };
  const close=()=>{ panel.hidden=true; ucm.classList.remove('open'); btn.setAttribute('aria-expanded','false'); };
  btn.addEventListener('click',e=>{ e.stopPropagation(); panel.hidden?open():close(); });
  ucm.addEventListener('mouseenter',()=>{ if(desktop()) open(); });
  ucm.addEventListener('mouseleave',()=>{ if(desktop()) t=setTimeout(close,150); });
  document.addEventListener('click',e=>{ if(!ucm.contains(e.target)) close(); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape' && !panel.hidden){ close(); btn.focus(); } });
});
