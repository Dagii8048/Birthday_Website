/* ═══════════════════════════════════════════════════════════
   YORDANOS BIRTHDAY — script.js  (performance edition)

   Architecture:
   • ONE master RAF loop drives everything (aurora + fx + confetti)
   • Aurora throttled to 30fps (every 2 frames) — unnoticeable
   • Fireworks: no shadowBlur, particle cap 450, trail len 4
   • Confetti drawn inside same RAF — no separate loop
   • Cursor: transform only, no style.left/top per frame
   • Cursor trail: DOM pool (reuse 20 elements, no create/destroy)
   • Particle text: RAF only when section visible
   • Nebula: RAF only when section visible, 30fps
   • All CSS animations use transform/opacity only
═══════════════════════════════════════════════════════════ */
"use strict";

const $   = id => document.getElementById(id);
const rnd  = (a, b) => Math.random() * (b - a) + a;
const rndI = (a, b) => Math.floor(rnd(a, b + 1));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const PI2  = Math.PI * 2;

/* ═══════════════════════════════════════
   CUSTOM CURSOR  (transform only)
═══════════════════════════════════════ */
const cursorEl = document.createElement('div');
cursorEl.id = 'custom-cursor';
document.body.appendChild(cursorEl);
let curX = window.innerWidth / 2, curY = window.innerHeight / 2;
document.addEventListener('mousemove', e => { curX = e.clientX; curY = e.clientY; }, { passive: true });

/* ═══════════════════════════════════════
   CURSOR TRAIL — pooled DOM (no alloc in hot path)
═══════════════════════════════════════ */
const POOL_SIZE = 18;
const TRAIL_ICONS = ['✦','✦','✧','✦','✦','✧','❋','✦'];
const trailPool  = [];
let   trailHead  = 0;
let   lastTrailT = 0;

const trailStyle = document.createElement('style');
trailStyle.textContent = `
  .ct{position:fixed;pointer-events:none;z-index:9997;font-size:13px;
    will-change:transform,opacity;
    animation:ctFade 0.65s ease forwards;}
  @keyframes ctFade{
    0%  {opacity:0.85;transform:translateY(0) scale(1) rotate(0deg);}
    100%{opacity:0;  transform:translateY(-30px) scale(0.3) rotate(25deg);}
  }
`;
document.head.appendChild(trailStyle);

// Pre-create pool
for (let i = 0; i < POOL_SIZE; i++) {
  const el = document.createElement('span');
  el.className = 'ct';
  el.style.display = 'none';
  document.body.appendChild(el);
  trailPool.push(el);
}

document.addEventListener('mousemove', e => {
  const now = Date.now();
  if (now - lastTrailT < 80) return;   // 80ms throttle = ~12 per sec
  lastTrailT = now;
  const el  = trailPool[trailHead % POOL_SIZE];
  trailHead++;
  el.textContent  = TRAIL_ICONS[rndI(0, TRAIL_ICONS.length - 1)];
  el.style.display = '';
  el.style.cssText = `left:${e.clientX - 7}px;top:${e.clientY - 7}px;
    color:hsl(${rndI(300,360)},100%,75%);display:block;
    animation:none;`;
  // Force reflow then re-trigger animation (pool reuse trick)
  void el.offsetWidth;
  el.style.animation = 'ctFade 0.65s ease forwards';
}, { passive: true });

/* ═══════════════════════════════════════
   SCROLL PROGRESS
═══════════════════════════════════════ */
const scrollBar = $('scroll-bar');
window.addEventListener('scroll', () => {
  const pct = window.scrollY / (document.body.scrollHeight - window.innerHeight) * 100;
  scrollBar.style.width = pct + '%';
}, { passive: true });

/* ═══════════════════════════════════════
   CANVAS SETUP
═══════════════════════════════════════ */
const aCanvas = $('aurora-canvas');
const actx    = aCanvas.getContext('2d', { alpha: false }); // opaque — faster composite
const fCanvas = $('fx-canvas');
const fctx    = fCanvas.getContext('2d');
let W, H;

function resize() {
  W = aCanvas.width  = fCanvas.width  = window.innerWidth;
  H = aCanvas.height = fCanvas.height = window.innerHeight;
  // update cached star positions
  for (let i = 0; i < STAR_PX.length; i++) {
    STAR_PX[i].x = STARS[i].x * W;
    STAR_PX[i].y = STARS[i].y * H;
  }
}
window.addEventListener('resize', resize, { passive: true });

/* ═══════════════════════════════════════
   CINEMATIC INTRO
═══════════════════════════════════════ */
(function() {
  const intro  = $('intro');
  const ic     = $('intro-canvas');
  const ictx   = ic.getContext('2d');
  ic.width = window.innerWidth; ic.height = window.innerHeight;

  // Minimal star field for intro only
  const iStars = Array.from({length:200}, () => ({
    x:rnd(0,ic.width), y:rnd(0,ic.height), r:rnd(0.3,1.6), vy:rnd(0.05,0.25), alpha:rnd(0.2,1)
  }));

  let iFrame, iT = 0;
  function drawIntro() {
    iT++;
    ictx.fillStyle = `rgba(0,0,0,${iT < 5 ? 1 : 0.22})`;
    ictx.fillRect(0,0,ic.width,ic.height);
    ictx.fillStyle = '#fff';
    for (const s of iStars) {
      s.y += s.vy;
      if (s.y > ic.height) s.y = 0;
      const a = s.alpha * (0.5 + 0.5*Math.sin(iT*0.04 + s.x));
      ictx.globalAlpha = a;
      ictx.fillRect(s.x, s.y, s.r, s.r);
    }
    ictx.globalAlpha = 1;
    iFrame = requestAnimationFrame(drawIntro);
  }
  drawIntro();

  // Progress bar
  let prog = 0;
  const pInterval = setInterval(() => {
    prog = Math.min(prog + rnd(1,4), 100);
    $('introFill').style.width = prog + '%';
    if (prog >= 100) clearInterval(pInterval);
  }, 40);

  setTimeout(() => {
    cancelAnimationFrame(iFrame);
    intro.classList.add('fade-out');
    setTimeout(() => { intro.style.display = 'none'; }, 1100);
    setTimeout(() => launchBurst(3), 500);
  }, 3400);
})();

/* ═══════════════════════════════════════
   AURORA DATA
═══════════════════════════════════════ */
const STARS = Array.from({length:130}, () => ({
  x:rnd(0,1), y:rnd(0,1), r:rnd(0.5,1.7), speed:rnd(0.4,1.3), phase:rnd(0,PI2)
}));
// Pre-compute pixel positions
const STAR_PX = STARS.map(s => ({ x: s.x * (window.innerWidth||800), y: s.y * (window.innerHeight||600), r: s.r, speed: s.speed, phase: s.phase }));

const BANDS = [
  {baseY:0.30,amp:0.10,freq:1.4,sp:1.0,ph:0.0, h:'280,100%,60%',al:0.13},
  {baseY:0.38,amp:0.12,freq:2.0,sp:0.7,ph:1.2, h:'320,100%,65%',al:0.11},
  {baseY:0.44,amp:0.09,freq:1.8,sp:1.3,ph:2.4, h:'180,100%,60%',al:0.10},
  {baseY:0.32,amp:0.14,freq:0.9,sp:0.5,ph:0.7, h:'200,100%,55%',al:0.09},
  {baseY:0.50,amp:0.07,freq:2.5,sp:1.6,ph:3.5, h:'350,100%,70%',al:0.08},
];

let aT = 0, mX = 0.5, mY = 0.5;
document.addEventListener('mousemove', e => {
  mX += (e.clientX/window.innerWidth  - mX) * 0.025;
  mY += (e.clientY/window.innerHeight - mY) * 0.025;
}, { passive: true });

// Pre-sorted star buckets (updated per aurora frame)
const sBuckets = [[],[],[],[]];
const sBriVals = [0.2, 0.42, 0.65, 0.88];

function drawAurora() {
  aT += 0.004;

  // Dark background (opaque context — no clearRect needed)
  actx.fillStyle = '#060012';
  actx.fillRect(0,0,W,H);

  // Stars — batched into 4 brightness buckets
  sBuckets[0].length = sBuckets[1].length = sBuckets[2].length = sBuckets[3].length = 0;
  for (const sp of STAR_PX) {
    const bri = 0.3 + 0.7 * Math.abs(Math.sin(aT * sp.speed + sp.phase));
    sBuckets[Math.min(3, bri * 4 | 0)].push(sp);
  }
  for (let b = 0; b < 4; b++) {
    if (!sBuckets[b].length) continue;
    actx.fillStyle = `rgba(255,255,255,${sBriVals[b]})`;
    actx.beginPath();
    for (const sp of sBuckets[b]) actx.rect(sp.x, sp.y, sp.r, sp.r);
    actx.fill();
  }

  // Aurora bands
  actx.save();
  actx.globalCompositeOperation = 'screen';
  const STEP = 22; // coarse path — visually same
  for (const b of BANDS) {
    const yBase = H * (b.baseY + (mY-0.5)*0.06 + Math.sin(aT*b.sp*0.3)*0.04);
    const bH    = H * (b.amp * (1 + 0.3*Math.sin(aT*b.sp)));
    const grad  = actx.createLinearGradient(0, yBase-bH*1.5, 0, yBase+bH*1.5);
    grad.addColorStop(0, `hsla(${b.h},0)`);
    grad.addColorStop(0.5, `hsla(${b.h},${b.al})`);
    grad.addColorStop(1, `hsla(${b.h},0)`);
    actx.beginPath();
    actx.moveTo(0, yBase - bH);
    for (let x = 0; x <= W; x += STEP) {
      const t = x/W, inf = (mX-0.5)*bH*0.55;
      const w1 = Math.sin(t*Math.PI*b.freq + aT*b.sp) * bH*0.52;
      const w2 = Math.sin(t*Math.PI*b.freq*2.1 + aT*b.sp*0.55 + b.ph) * bH*0.28;
      actx.lineTo(x, yBase + w1 + w2 + inf - bH*0.4);
    }
    actx.lineTo(W, yBase+bH*1.5); actx.lineTo(0, yBase+bH*1.5);
    actx.closePath(); actx.fillStyle = grad; actx.fill();
  }
  actx.restore();
}

/* ═══════════════════════════════════════
   FIREWORKS ENGINE
═══════════════════════════════════════ */
const rockets = [], fwParts = [], confParts = [], flashes = [];
const MAX_FW = 450; // hard cap

class Rocket {
  constructor() {
    this.x  = rnd(W*0.1, W*0.9);
    this.y  = H;
    this.tx = rnd(W*0.1, W*0.9);
    this.ty = rnd(H*0.1, H*0.52);
    const ang = Math.atan2(this.ty-this.y, this.tx-this.x);
    const sp  = rnd(13,19);
    this.vx = Math.cos(ang)*sp; this.vy = Math.sin(ang)*sp;
    this.trail = []; this.done = false;
    this.hue   = rndI(0,360);
  }
  update() {
    this.trail.push({x:this.x,y:this.y});
    if (this.trail.length > 14) this.trail.shift();
    this.x += this.vx; this.y += this.vy; this.vy += 0.13;
    if (this.vy > 0 || Math.abs(this.y - this.ty) < 12) { this.done = true; this.explode(); }
  }
  explode() {
    const budget = Math.max(0, MAX_FW - fwParts.length);
    const count  = Math.min(rndI(50,70), budget);
    const type   = rndI(0,2);
    for (let i = 0; i < count; i++) {
      const ang = (i/count)*PI2 + rnd(-0.08,0.08);
      let sp = rnd(2,7);
      if (type===1) sp = rnd(1,9) * (Math.random()<0.3?0.28:1);
      if (type===2) sp = Math.random()<0.5 ? rnd(5,8) : rnd(0,1.5);
      fwParts.push({
        x:this.x, y:this.y,
        vx:Math.cos(ang)*sp, vy:Math.sin(ang)*sp,
        color:`hsl(${this.hue+rnd(-22,22)},100%,${rndI(55,78)}%)`,
        alpha:1, decay:type===1?0.009:rnd(0.013,0.023),
        g:0.08+Math.random()*0.05, drag:0.962+Math.random()*0.018,
        size:rnd(1.5,3), trail:[]
      });
    }
    // halo (capped)
    const halo = Math.min(10, MAX_FW - fwParts.length);
    for (let i = 0; i < halo; i++) {
      const ang = rnd(0,PI2), sp = rnd(0.5,3.5);
      fwParts.push({x:this.x,y:this.y,vx:Math.cos(ang)*sp,vy:Math.sin(ang)*sp,
        color:'hsl(48,100%,80%)',alpha:1,decay:0.022,g:0.07,drag:0.97,size:1.8,trail:[]});
    }
    flashes.push({x:this.x,y:this.y,r:4,maxR:rnd(55,110),alpha:0.55,color:`hsl(${this.hue},100%,88%)`});
  }
  draw() {
    if (this.trail.length < 2) return;
    fctx.save();
    // Single path for whole trail
    fctx.strokeStyle = `hsla(${this.hue},100%,80%,0.6)`;
    fctx.lineWidth = 2;
    fctx.beginPath();
    fctx.moveTo(this.trail[0].x, this.trail[0].y);
    for (let i = 1; i < this.trail.length; i++) fctx.lineTo(this.trail[i].x, this.trail[i].y);
    fctx.stroke();
    // Head
    fctx.fillStyle = '#fff';
    fctx.beginPath(); fctx.arc(this.x,this.y,2.5,0,PI2); fctx.fill();
    fctx.restore();
  }
}

function drawFWPart(p) {
  // Cheap glow: one oversized low-opacity circle (no shadowBlur ever)
  fctx.globalAlpha = p.alpha * 0.15;
  fctx.fillStyle   = p.color;
  fctx.beginPath(); fctx.arc(p.x, p.y, p.size*2.8, 0, PI2); fctx.fill();
  // Core dot
  fctx.globalAlpha = p.alpha;
  fctx.beginPath(); fctx.arc(p.x, p.y, p.size, 0, PI2); fctx.fill();
}

function launchRocket() { rockets.push(new Rocket()); }
function launchBurst(n=3) { for (let i=0;i<n;i++) setTimeout(launchRocket, i*280); }
let autoFWId = null;
function startAutoFW() {
  if (autoFWId) return;
  launchBurst(2);
  autoFWId = setInterval(() => launchBurst(2), 2800);
}
$('fwBtn').addEventListener('click', () => launchBurst(4));

/* ═══════════════════════════════════════
   CONFETTI (same canvas as FX)
═══════════════════════════════════════ */
const CONF_COLORS = ['#ff3ca0','#ffb3c6','#c9b8ff','#9ef0d8','#ffd166','#a8d8ff','#ff63a1','#00f5ff'];

function spawnConfetti(x, y, n=100) {
  for (let i=0;i<n;i++) confParts.push({
    x, y, vx:rnd(-9,9), vy:rnd(-16,-5),
    r:rnd(5,11), rot:rnd(0,360), rv:rnd(-7,7),
    color:CONF_COLORS[rndI(0,CONF_COLORS.length-1)],
    sq:Math.random()>0.5, alpha:1, decay:rnd(0.009,0.018)
  });
}

function drawConfPart(p) {
  fctx.save();
  fctx.globalAlpha = p.alpha;
  fctx.fillStyle   = p.color;
  fctx.translate(p.x, p.y);
  fctx.rotate(p.rot * Math.PI / 180);
  if (p.sq) fctx.fillRect(-p.r/2, -p.r/3, p.r, p.r*0.55);
  else { fctx.beginPath(); fctx.arc(0,0,p.r/2,0,PI2); fctx.fill(); }
  fctx.restore();
}

/* ═══════════════════════════════════════
   MASTER RAF LOOP
═══════════════════════════════════════ */
let masterFrame = 0;
let ptActive    = false;   // particle text section visible
let nebulaActive = false;  // finale visible
let nebulaT     = 0;

function masterLoop() {
  masterFrame++;

  /* ── Cursor (transform = compositor only, zero layout) ── */
  cursorEl.style.transform = `translate(${curX - 8}px, ${curY - 8}px)`;

  /* ── Aurora — throttled to 30fps (every 2 frames) ── */
  if (masterFrame % 2 === 0) drawAurora();

  /* ── FX canvas ── */
  fctx.clearRect(0,0,W,H);
  fctx.globalAlpha = 1;

  // Flashes
  for (let i = flashes.length-1; i>=0; i--) {
    const f = flashes[i];
    fctx.save();
    fctx.globalAlpha = f.alpha;
    const g = fctx.createRadialGradient(f.x,f.y,0,f.x,f.y,f.r);
    g.addColorStop(0,f.color); g.addColorStop(1,'transparent');
    fctx.fillStyle = g;
    fctx.beginPath(); fctx.arc(f.x,f.y,f.r,0,PI2); fctx.fill();
    fctx.restore();
    f.r     += (f.maxR-f.r)*0.22;
    f.alpha -= 0.038;
    if (f.alpha<=0) flashes.splice(i,1);
  }

  // Rockets
  for (let i=rockets.length-1;i>=0;i--) {
    rockets[i].update(); rockets[i].draw();
    if (rockets[i].done) rockets.splice(i,1);
  }

  // FW particles — update + draw in one pass
  fctx.fillStyle = '#fff'; // will be overridden per particle
  for (let i=fwParts.length-1;i>=0;i--) {
    const p = fwParts[i];
    p.vx*=p.drag; p.vy*=p.drag; p.vy+=p.g; p.x+=p.vx; p.y+=p.vy; p.alpha-=p.decay;
    if (p.alpha<=0) { fwParts.splice(i,1); continue; }
    drawFWPart(p);
  }

  // Confetti
  for (let i=confParts.length-1;i>=0;i--) {
    const p = confParts[i];
    p.vy+=0.38; p.vx*=0.97; p.vy*=0.97;
    p.x+=p.vx; p.y+=p.vy; p.rot+=p.rv; p.alpha-=p.decay;
    if (p.alpha<=0 || p.y>H+50) { confParts.splice(i,1); continue; }
    drawConfPart(p);
  }

  fctx.globalAlpha = 1;

  /* ── Particle text canvas (only if visible) ── */
  if (ptActive) tickParticles();

  /* ── Nebula canvas (only if visible, throttled 30fps) ── */
  if (nebulaActive && masterFrame % 2 === 0) drawNebula();

  requestAnimationFrame(masterLoop);
}

// Init canvas sizes then start loop
resize();
requestAnimationFrame(masterLoop);

/* ═══════════════════════════════════════
   BALLOONS
═══════════════════════════════════════ */
(function() {
  const layer  = $('balloons-layer');
  const emojis = ['🎈','🎈','🎀','🎊','🎉','💜','💖','💛','💚','💙','🌸','⭐'];
  for (let i=0;i<14;i++) {
    const el = document.createElement('div');
    el.className = 'balloon';
    el.textContent = emojis[rndI(0,emojis.length-1)];
    el.style.left     = rnd(2,95)  + '%';
    el.style.fontSize = rnd(1.3,2.6) + 'rem';
    el.style.setProperty('--dur',  rnd(8,15)   + 's');
    el.style.setProperty('--del', -rnd(0,13)   + 's');
    el.style.setProperty('--tilt', rnd(-12,12) + 'deg');
    el.style.setProperty('--dx',   rnd(-55,55) + 'px');
    layer.appendChild(el);
  }
})();

/* ═══════════════════════════════════════
   SURPRISE BUTTON
═══════════════════════════════════════ */
let surpriseRevealed = false;
$('surpriseBtn').addEventListener('click', function() {
  const r = this.getBoundingClientRect();
  spawnConfetti(r.left + r.width/2, r.top + r.height/2, 120);
  setTimeout(()=>spawnConfetti(W*0.15,H*0.3,60), 280);
  setTimeout(()=>spawnConfetti(W*0.85,H*0.3,60), 500);
  launchBurst(2);
  if (!surpriseRevealed) {
    surpriseRevealed = true;
    const sec = $('surprise');
    sec.style.opacity = '0'; sec.style.transform = 'translateY(60px)';
    setTimeout(() => {
      sec.scrollIntoView({behavior:'smooth',block:'start'});
      setTimeout(() => { sec.style.transition='opacity 0.85s ease,transform 0.85s ease'; sec.style.opacity='1'; sec.style.transform='none'; }, 250);
    }, 180);
  } else { $('surprise').scrollIntoView({behavior:'smooth'}); }
});

/* ═══════════════════════════════════════
   3D TILT CARDS
═══════════════════════════════════════ */
document.querySelectorAll('.tcard').forEach(card => {
  const hue   = parseInt(card.dataset.hue) || 320;
  const glow  = card.querySelector('.tcard-glow');
  const shine = card.querySelector('.tcard-shine');
  glow.style.background  = `radial-gradient(circle at 50% 50%,hsla(${hue},100%,60%,0.22) 0%,transparent 70%)`;

  let lastMM = 0;
  card.addEventListener('mousemove', e => {
    const now = Date.now();
    if (now - lastMM < 16) return; // cap at ~60fps
    lastMM = now;
    const rect = card.getBoundingClientRect();
    const dx = (e.clientX - rect.left - rect.width/2)  / (rect.width/2);
    const dy = (e.clientY - rect.top  - rect.height/2) / (rect.height/2);
    card.style.transform  = `perspective(900px) rotateX(${clamp(dy*-17,-17,17)}deg) rotateY(${clamp(dx*17,-17,17)}deg) scale(1.05)`;
    card.style.boxShadow  = `0 18px 55px hsla(${hue},80%,50%,0.42)`;
    card.style.borderColor = `hsla(${hue},100%,70%,0.32)`;
    const sx = (e.clientX-rect.left)/rect.width*100;
    const sy = (e.clientY-rect.top) /rect.height*100;
    shine.style.background = `radial-gradient(circle at ${sx}% ${sy}%,rgba(255,255,255,0.16) 0%,transparent 55%)`;
    shine.style.opacity = '1';
  });
  card.addEventListener('mouseleave', () => {
    card.style.transform = card.style.boxShadow = card.style.borderColor = '';
    shine.style.opacity = '0';
  });
});

/* ═══════════════════════════════════════
   PARTICLE TEXT  (driven by masterLoop via tickParticles)
═══════════════════════════════════════ */
let ptParticles = [], ptW = 0, ptH = 0;
let ptMouseX = -9999, ptMouseY = -9999;
let ptT = 0;

let ptCanvas_ctx = null;

(function initParticleText() {
  const canvas  = $('name-canvas');
  const section = $('particle-sec');
  const ctx     = canvas.getContext('2d');

  ptW = Math.min(window.innerWidth * 0.94, 800);
  ptH = 150;
  canvas.width = ptW; canvas.height = ptH;
  canvas.style.width = ptW+'px'; canvas.style.height = ptH+'px';

  // Sample text pixels
  const off = document.createElement('canvas');
  off.width = ptW; off.height = ptH;
  const octx = off.getContext('2d');
  const fs   = Math.min(ptW/5, 105);
  octx.font  = `bold ${fs}px 'Abril Fatface',serif`;
  octx.fillStyle = '#fff'; octx.textAlign = 'center'; octx.textBaseline = 'middle';
  octx.fillText('BUCHUCHU', ptW/2, ptH/2);

  const px  = octx.getImageData(0,0,ptW,ptH).data;
  const gap = Math.max(3, Math.floor(ptW/175));
  const PCOL = ['#ff3ca0','#c9b8ff','#ffd700','#00f5ff','#ff85c0','#9ef0d8'];
  for (let y=0;y<ptH;y+=gap) for (let x=0;x<ptW;x+=gap) {
    if (px[(y*ptW+x)*4+3] > 120) {
      ptParticles.push({ x:rnd(0,ptW), y:rnd(0,ptH), tx:x, ty:y, vx:0, vy:0, hue:rndI(0,360), size:rnd(1.4,2.7), color:PCOL[rndI(0,PCOL.length-1)] });
    }
  }

  // Mouse tracking relative to canvas
  canvas.addEventListener('mousemove', e => {
    const r = canvas.getBoundingClientRect();
    ptMouseX = (e.clientX-r.left)*(ptW/r.width);
    ptMouseY = (e.clientY-r.top) *(ptH/r.height);
  }, {passive:true});
  canvas.addEventListener('mouseleave', () => { ptMouseX=-9999; ptMouseY=-9999; });

  const io = new IntersectionObserver(e => { if(e[0].isIntersecting) ptActive=true; },{threshold:0.25});
  io.observe(section);

  // store context reference for tick function
  ptCanvas_ctx = ctx;
})();

function tickParticles() {
  if (!ptCanvas_ctx) return;
  ptT++;
  ptCanvas_ctx.clearRect(0,0,ptW,ptH);
  for (const p of ptParticles) {
    const dx = p.tx - p.x, dy = p.ty - p.y;
    p.vx += dx*0.072; p.vy += dy*0.072;
    const mdx = p.x-ptMouseX, mdy = p.y-ptMouseY;
    const md2 = mdx*mdx + mdy*mdy;
    if (md2 < 6400) { // 80^2
      const md = Math.sqrt(md2), f = (80-md)/80*11;
      p.vx += (mdx/md)*f; p.vy += (mdy/md)*f;
    }
    p.vx*=0.79; p.vy*=0.79; p.x+=p.vx; p.y+=p.vy;
    p.hue = (p.hue+0.45) % 360;
    ptCanvas_ctx.globalAlpha = 0.82 + 0.18*Math.sin(ptT*0.05+p.tx*0.01);
    ptCanvas_ctx.fillStyle   = `hsl(${p.hue},100%,70%)`;
    ptCanvas_ctx.beginPath();
    ptCanvas_ctx.arc(p.x, p.y, p.size, 0, PI2);
    ptCanvas_ctx.fill();
  }
  ptCanvas_ctx.globalAlpha = 1;
}

/* ═══════════════════════════════════════
   NEBULA CANVAS  (driven by masterLoop)
═══════════════════════════════════════ */
const nCanvas = $('nebula-canvas');
const nctx    = nCanvas.getContext('2d');
const nStars  = Array.from({length:160},()=>({x:rnd(0,1),y:rnd(0,1),r:rnd(0.3,1.4),ph:rnd(0,PI2),sp:rnd(0.01,0.04)}));
const nBlobs  = [{x:0.2,y:0.3,r:0.4,h:'280,100%,35%',a:0.07},{x:0.8,y:0.6,r:0.35,h:'320,100%,38%',a:0.06},{x:0.5,y:0.5,r:0.5,h:'200,100%,32%',a:0.05}];

function resizeNebula() {
  const sec = $('finale');
  nCanvas.width  = sec.offsetWidth  || window.innerWidth;
  nCanvas.height = sec.offsetHeight || window.innerHeight;
}
window.addEventListener('resize', resizeNebula, {passive:true});

function drawNebula() {
  nebulaT += 0.005;
  const nw = nCanvas.width, nh = nCanvas.height;
  nctx.fillStyle = 'rgba(6,0,18,0.55)';
  nctx.fillRect(0,0,nw,nh);
  nctx.save();
  nctx.globalCompositeOperation = 'screen';
  for (const b of nBlobs) {
    const gx = (b.x + Math.sin(nebulaT)*0.05)*nw;
    const gy = (b.y + Math.cos(nebulaT*0.7)*0.04)*nh;
    const gr = nctx.createRadialGradient(gx,gy,0,gx,gy,b.r*Math.min(nw,nh));
    gr.addColorStop(0,`hsla(${b.h},${b.a})`); gr.addColorStop(1,`hsla(${b.h},0)`);
    nctx.fillStyle = gr; nctx.fillRect(0,0,nw,nh);
  }
  nctx.restore();
  // Stars
  nctx.fillStyle = '#fff';
  for (const s of nStars) {
    const bri = 0.25 + 0.75*Math.abs(Math.sin(nebulaT*s.sp/0.005+s.ph));
    nctx.globalAlpha = bri*0.7;
    nctx.fillRect(s.x*nw, s.y*nh, s.r, s.r);
  }
  nctx.globalAlpha = 1;
}

// Finale hearts + nebula activation
(function() {
  const sec  = $('finale');
  const hc   = $('finale-hearts');
  const icons = ['💖','💕','❤️','💗','💞','🩷','✨','💫','🌸'];
  for (let i=0;i<26;i++) {
    const el = document.createElement('div');
    el.className = 'fin-heart';
    el.textContent = icons[rndI(0,icons.length-1)];
    el.style.left = rnd(2,97)+'%'; el.style.top = rnd(5,94)+'%';
    el.style.fontSize = rnd(0.9,2.1)+'rem';
    el.style.setProperty('--d',  rnd(4,10)+'s');
    el.style.setProperty('--del',-rnd(0,9)+'s');
    el.style.setProperty('--r',  rnd(-20,20)+'deg');
    hc.appendChild(el);
  }
  resizeNebula();
  new IntersectionObserver(e => {
    if (e[0].isIntersecting) { nebulaActive=true; startAutoFW(); }
  },{threshold:0.2}).observe(sec);
})();

/* ═══════════════════════════════════════
   HAPPINESS GENERATOR
═══════════════════════════════════════ */
// Inject SVG gradient
(function(){
  const svg = document.querySelector('.hg-ring-svg');
  const defs = document.createElementNS('http://www.w3.org/2000/svg','defs');
  defs.innerHTML = `<linearGradient id="rg" x1="0%" y1="0%" x2="100%" y2="0%">
    <stop offset="0%"   stop-color="#ff3ca0"/>
    <stop offset="50%"  stop-color="#b57fff"/>
    <stop offset="100%" stop-color="#00f5ff"/>
  </linearGradient>`;
  svg.prepend(defs);
  document.querySelector('.ring-prog').setAttribute('stroke','url(#rg)');
})();

const CIRC = 364.4;
let   happiness = 0;
const HAPPY_MSGS = [
  "Just like Yordanos makes us feel! 🌸",
  "Buchuchu certified this happiness! 🐰",
  "Overflowing with cuteness! 💖",
  "Scientists have no explanation for this joy! 🔬✨",
  "Warning: Happiness levels CRITICAL 🚨💕",
  "This is 100% the Buchuchu Effect! 🌟",
  "Cuteness overload detected! 🎀",
  "Your heart just got bigger ❤️‍🔥",
  "Side effects: uncontrollable smiling 😊",
  "Powered by Yordanos's existence! ☀️",
  "Little bunny approved! 🐰💜",
  "Joy levels: IMMEASURABLE 📊💫",
  "Even the stars are jealous ⭐🌙",
  "Unit overflow. Happiness too great 💥",
  "The universe felt that one 🌌",
];
const HEART_EM  = ['💖','💗','💕','💞','❤️','🩷','💝','💓'];
const RING_ICONS = ['💖','✨','🌟','💫','🎉','🐰','👑','💕'];

$('hgBtn').addEventListener('click', function() {
  happiness = Math.min(happiness + rndI(1,5), 99999);
  const numEl = $('hgNum');
  numEl.textContent = happiness.toLocaleString();
  numEl.classList.add('bump');
  setTimeout(()=>numEl.classList.remove('bump'), 150);
  const pct = (happiness%100)/100;
  $('ringProg').style.strokeDashoffset = CIRC*(1-pct);
  $('ringIcon').textContent = RING_ICONS[rndI(0,RING_ICONS.length-1)];
  const msg = $('hgMsg');
  msg.textContent = HAPPY_MSGS[rndI(0,HAPPY_MSGS.length-1)];
  msg.style.color = `hsl(${rndI(280,360)},80%,70%)`;
  // Hearts
  const hc = $('hgHearts');
  for (let i=0;i<rndI(4,6);i++) {
    const h = document.createElement('div');
    h.className = 'float-h'; h.textContent = HEART_EM[rndI(0,HEART_EM.length-1)];
    h.style.left = rnd(10,88)+'%'; h.style.fontSize = rnd(1,1.6)+'rem';
    h.style.setProperty('--r',rnd(-22,22)+'deg');
    hc.appendChild(h);
    setTimeout(()=>h.remove(),1800);
  }
  // Small confetti
  const r = this.getBoundingClientRect();
  spawnConfetti(r.left+r.width/2, r.top, 40);
});

/* ═══════════════════════════════════════
   SCROLL INTERSECTION OBSERVER
═══════════════════════════════════════ */
new IntersectionObserver(entries => {
  entries.forEach(e => { if(e.isIntersecting) e.target.classList.add('visible'); });
},{threshold:0.1}).observe;

document.querySelectorAll('.fade-in-section').forEach(el => {
  new IntersectionObserver(e => { if(e[0].isIntersecting) el.classList.add('visible'); },{threshold:0.1}).observe(el);
});

/* ═══════════════════════════════════════
   REPLAY
═══════════════════════════════════════ */
$('replayBtn').addEventListener('click', () => {
  launchBurst(5);
  setTimeout(()=>spawnConfetti(W/2,H/2,160),300);
  setTimeout(()=>window.scrollTo({top:0,behavior:'smooth'}),500);
});

/* ═══════════════════════════════════════
   HERO TITLE EASTER EGG
═══════════════════════════════════════ */
document.querySelector('.hero-h1').addEventListener('click', () => {
  launchBurst(2);
  spawnConfetti(W/2, H/3, 100);
});

/* ═══════════════════════════════════════
   CLICK RIPPLE
═══════════════════════════════════════ */
const ripSt = document.createElement('style');
ripSt.textContent=`
  .rip{position:fixed;pointer-events:none;z-index:9996;border-radius:50%;
    will-change:transform,opacity;transform:translate(-50%,-50%) scale(0);
    animation:ripA 0.55s ease-out forwards;}
  @keyframes ripA{to{transform:translate(-50%,-50%) scale(1);opacity:0;}}
`;
document.head.appendChild(ripSt);
document.addEventListener('click', e => {
  const el = document.createElement('div'); el.className='rip';
  el.style.cssText=`left:${e.clientX}px;top:${e.clientY}px;width:70px;height:70px;background:radial-gradient(circle,rgba(255,60,160,0.35) 0%,transparent 70%);`;
  document.body.appendChild(el);
  setTimeout(()=>el.remove(),600);
});

/* ═══════════════════════════════════════
   MUSIC PLAYER — REAL SONG VERSION
═══════════════════════════════════════ */

const bgMusic = document.getElementById("bgMusic");

let musicPlaying = false;
let fadeInterval = null;

function fadeInMusic() {
  bgMusic.volume = 0;
  bgMusic.play();

  fadeInterval = setInterval(() => {
    if (bgMusic.volume < 0.95) {
      bgMusic.volume += 0.03;
    } else {
      bgMusic.volume = 1;
      clearInterval(fadeInterval);
    }
  }, 120);
}

function fadeOutMusic() {
  fadeInterval = setInterval(() => {
    if (bgMusic.volume > 0.05) {
      bgMusic.volume -= 0.05;
    } else {
      bgMusic.pause();
      clearInterval(fadeInterval);
    }
  }, 90);
}

$('music-btn').addEventListener('click', function() {

  musicPlaying = !musicPlaying;

  const hint = $('music-hint');
  if (hint) {
    hint.style.animation = 'musicHintOut 0.35s ease forwards';
    setTimeout(()=>hint.remove(),400);
  }

  if (musicPlaying) {
    this.textContent = '🔊';
    this.classList.add('playing');
    fadeInMusic();
  } 
  else {
    this.textContent = '🎵';
    this.classList.remove('playing');
    fadeOutMusic();
  }

});

/* subtle hint */
setTimeout(()=>{
  const hint=document.createElement('div');
  hint.id='music-hint';
  hint.innerHTML='🎵 tap for music';

  hint.style.cssText=`
  position:fixed;
  bottom:5.1rem;
  right:1.7rem;
  background:rgba(20,8,40,0.88);
  border:1px solid rgba(255,255,255,0.12);
  border-radius:2rem;
  padding:0.38rem 0.85rem;
  font-family:'Raleway',sans-serif;
  font-size:0.7rem;
  font-weight:700;
  letter-spacing:0.06em;
  color:rgba(255,255,255,0.5);
  pointer-events:none;
  z-index:9998;
  animation:musicHintIn 0.65s ease forwards;
  `;

  document.body.appendChild(hint);

  setTimeout(()=>{
    if($('music-hint')){
      hint.style.animation='musicHintOut 1.1s ease forwards';
      setTimeout(()=>hint.remove(),1200);
    }
  },7000);

},2600);

const hintKF=document.createElement('style');
hintKF.textContent=`
@keyframes musicHintIn{
from{opacity:0;transform:translateY(7px)}
to{opacity:1;transform:none}
}

@keyframes musicHintOut{
from{opacity:1;transform:none}
to{opacity:0;transform:translateY(-9px)}
}
`;

document.head.appendChild(hintKF);