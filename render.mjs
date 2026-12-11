import { VERSION, DT, STR, FOV_DEG, MAX_RANGE_M, TOP_N, CELL_MAX, RELOAD_S, SHIELD_RANGE_M, KM_PER_S, createGame, step, projectAzimuth, projectEl, focalPx, laserColor, insertScore, mulberry32, clamp } from './game.mjs';

/** Shorthand for getElementById. */
const $ = (id) => document.getElementById(id);
/** Version string shown on screen (index.html #version). Single source for the test hook and the Top 10 tags so they never disagree with what the player sees. */
const shownVersion = () => ($('version') ? $('version').textContent.trim() : VERSION);
const Q = new URLSearchParams(location.search);
const TEST = Q.get('test') === '1';
const SPEED = clamp(Number(Q.get('speed')) || 1, 1, 8);
const KEY_TOP = 'vega.top10.v1', KEY_LANG = 'vega.lang';
const IDLE_MS = 20000;
const RAD = Math.PI / 180;
const C = { cy: '#4df3ff', amb: '#ffb347', green: '#5dff9a', yellow: '#ffe14d', red: '#ff4a55', txt: '#d8f6ff', pale: '#bff8ff' };
const ZONE = { green: C.green, yellow: C.yellow, red: C.red };
const ZONE_RGB = { green: '93,255,154', yellow: '255,225,77', red: '255,60,60' };
const MONO = 'ui-monospace, SFMono-Regular, Consolas, Menlo, monospace';
const LAYER_K = [0.15, 0.35, 0.6];

// ---------- storage ----------
const mem = new Map();
/** localStorage wrapper that falls back to memory when storage is blocked. */
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return mem.has(k) ? mem.get(k) : null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { mem.set(k, v); } }
};
/** Load the validated Top 10 list (empty on any error). */
function loadTop() {
  try { const a = JSON.parse(store.get(KEY_TOP) || '[]'); return Array.isArray(a) ? a.filter((e) => e && typeof e.score === 'number').slice(0, TOP_N) : []; } catch { return []; }
}
/** Persist the Top 10 list. */
const saveTop = (l) => store.set(KEY_TOP, JSON.stringify(l));

// ---------- app (UI singletons; round state lives in round objects) ----------
const app = { lang: 'en', screen: 'title', round: null, last: null, audio: null, idleRaf: 0, resultsTimer: 0, showTimer: 0, listeners: 0, pending: null, perf: [], hud: null };
const uiAbort = new AbortController();
/** Add a listener bound to an AbortSignal and count it so tests can verify cleanup on restart. */
function on(target, type, fn, signal, opts) {
  target.addEventListener(type, fn, { ...opts, signal });
  app.listeners++;
  signal.addEventListener('abort', () => { app.listeners--; }, { once: true });
}
/** Translate a UI string key in the current language. */
const T_ = (k) => STR[app.lang][k];

// ---------- canvas ----------
const canvas = $('view');
const ctx = canvas.getContext('2d', { alpha: false });
const view = { w: 1, h: 1, dpr: 1, u: 1 };
/** Size the canvas to the window (device-pixel aware) and compute the HUD scale unit. */
function resize() {
  const w = Math.max(320, window.innerWidth), h = Math.max(240, window.innerHeight), dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  view.w = w; view.h = h; view.dpr = dpr; view.u = clamp(Math.min(w / 1000, h / 650), 0.55, 1.3);
}
/** Pixels per degree at the screen centre. */
const ppd = (w) => focalPx(w) * RAD;
/** Horizontal parallax offset of each star layer for a heading. */
const layerOffsets = (heading, w) => LAYER_K.map((k) => -heading * k * ppd(w));

// ---------- procedural art (built once) ----------
let art = null;
/** Create an offscreen canvas. */
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
/** Build a seamless star tile with n stars of radius r0..r1 (one parallax layer). */
function starTile(seed, n, r0, r1) {
  const c = mk(1024, 1024), g = c.getContext('2d'), rnd = mulberry32(seed);
  for (let i = 0; i < n; i++) {
    const x = 6 + rnd() * 1012, y = 6 + rnd() * 1012, rad = r0 + rnd() * rnd() * (r1 - r0), tint = rnd();
    const col = tint < 0.12 ? '255,214,160' : tint < 0.3 ? '170,200,255' : tint < 0.36 ? '255,170,190' : '235,242,255';
    const a = 0.35 + rnd() * 0.65;
    if (rad > 1.1) {
      const gr = g.createRadialGradient(x, y, 0, x, y, rad * 5);
      gr.addColorStop(0, `rgba(${col},${0.35 * a})`); gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr; g.fillRect(x - rad * 5, y - rad * 5, rad * 10, rad * 10);
    }
    g.fillStyle = `rgba(${col},${a})`; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  return c;
}
/** Build the slow background nebula image. */
function nebulaCanvas() {
  const W = 1600, H = 900, c = mk(W, H), g = c.getContext('2d'), rnd = mulberry32(77);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#03040c'); bg.addColorStop(0.55, '#070a1c'); bg.addColorStop(1, '#0a0618');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  const pal = [[110, 60, 220], [30, 150, 190], [200, 60, 140], [50, 80, 210], [90, 40, 140]];
  for (let i = 0; i < 46; i++) {
    const p = pal[(rnd() * pal.length) | 0], x = rnd() * W, y = rnd() * H, rad = 140 + rnd() * 360, a = 0.04 + rnd() * 0.09;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(${p},${a})`); gr.addColorStop(0.5, `rgba(${p},${a * 0.4})`); gr.addColorStop(1, `rgba(${p},0)`);
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let k = 0; k < 12; k++) {
    let x = rnd() * W, y = rnd() * H, ang = rnd() * 6.28; const p = pal[(rnd() * pal.length) | 0];
    for (let i = 0; i < 120; i++) {
      ang += (rnd() - 0.5) * 0.5; x += Math.cos(ang) * 9; y += Math.sin(ang) * 6;
      const rad = 8 + rnd() * 34, gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(${p},.035)`); gr.addColorStop(1, `rgba(${p},0)`);
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 14; i++) {
    const x = rnd() * W, y = rnd() * H, rad = 120 + rnd() * 200, gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(0,0,6,.28)'); gr.addColorStop(1, 'rgba(0,0,6,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return c;
}
/** Build the ringed planet sprite. */
function planetCanvas() {
  const S = 420, c = mk(S, S), g = c.getContext('2d'), R = 150, cx = S / 2, cy = S / 2;
  let gr = g.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.35);
  gr.addColorStop(0, 'rgba(90,170,255,.35)'); gr.addColorStop(1, 'rgba(90,170,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip();
  const sp = g.createRadialGradient(cx - R * 0.45, cy - R * 0.4, R * 0.1, cx, cy, R * 1.05);
  sp.addColorStop(0, '#7fb4d8'); sp.addColorStop(0.5, '#2d5d8e'); sp.addColorStop(1, '#07142b');
  g.fillStyle = sp; g.fillRect(0, 0, S, S);
  const rnd = mulberry32(5);
  for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '200,230,255' : '20,50,100'},${0.05 + rnd() * 0.1})`; g.fillRect(cx - R, cy - R + rnd() * R * 2, R * 2, 6 + rnd() * 18); }
  const sh = g.createLinearGradient(cx - R * 0.2, cy - R * 0.3, cx + R, cy + R * 0.5);
  sh.addColorStop(0, 'rgba(0,0,10,0)'); sh.addColorStop(1, 'rgba(0,0,10,.85)');
  g.fillStyle = sh; g.fillRect(0, 0, S, S); g.restore();
  g.save(); g.translate(cx, cy); g.rotate(-0.35); g.scale(1, 0.22);
  g.strokeStyle = 'rgba(190,215,255,.4)'; g.lineWidth = 18; g.beginPath(); g.arc(0, 0, R * 1.55, 0, 7); g.stroke();
  g.strokeStyle = 'rgba(160,190,255,.3)'; g.lineWidth = 6; g.beginPath(); g.arc(0, 0, R * 1.75, 0, 7); g.stroke(); g.restore();
  return c;
}
/** Build a ship sprite: 'safe' (cyan missile), 'red' (red missile) or 'fighter'. */
function shipSprite(kind) {
  const c = mk(160, 160), g = c.getContext('2d');
  g.translate(80, 80);
  /** Draw a soft engine flame ellipse at (x, y) with radii rx, ry and a core colour; gives each sprite a thrust glow. */
  const flame = (x, y, rx, ry, col) => {
    const f = g.createRadialGradient(x, y, 1, x, y + ry * 0.3, ry);
    f.addColorStop(0, 'rgba(255,255,255,.95)'); f.addColorStop(0.3, col); f.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = f; g.beginPath(); g.ellipse(x, y + ry * 0.3, rx, ry, 0, 0, 7); g.fill();
  };
  if (kind === 'fighter') {
    flame(-18, 44, 8, 28, 'rgba(255,150,60,.6)'); flame(18, 44, 8, 28, 'rgba(255,150,60,.6)');
    g.fillStyle = '#2b3550'; g.beginPath(); g.moveTo(0, -60); g.lineTo(54, 38); g.lineTo(22, 30); g.lineTo(0, 44); g.lineTo(-22, 30); g.lineTo(-54, 38); g.closePath(); g.fill();
    g.strokeStyle = '#ff5a4a'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(30, 24); g.lineTo(50, 36); g.moveTo(-30, 24); g.lineTo(-50, 36); g.stroke();
    const hg = g.createLinearGradient(-30, 0, 30, 0); hg.addColorStop(0, '#4a5a7c'); hg.addColorStop(0.5, '#b4c3dc'); hg.addColorStop(1, '#3c4a6a');
    g.fillStyle = hg; g.beginPath(); g.moveTo(0, -56); g.lineTo(16, 10); g.lineTo(12, 40); g.lineTo(-12, 40); g.lineTo(-16, 10); g.closePath(); g.fill();
    g.fillStyle = '#ff7a3a'; g.beginPath(); g.ellipse(0, -14, 5, 12, 0, 0, 7); g.fill();
    g.fillStyle = '#1a2236'; g.fillRect(-22, 38, 8, 6); g.fillRect(14, 38, 8, 6);
  } else {
    const red = kind === 'red';
    flame(0, 50, 11, 34, red ? 'rgba(255,90,60,.6)' : 'rgba(60,200,255,.6)');
    g.fillStyle = red ? '#4a1620' : '#1d3d52';
    g.beginPath(); g.moveTo(-10, 18); g.lineTo(-32, 52); g.lineTo(-10, 44); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(10, 18); g.lineTo(32, 52); g.lineTo(10, 44); g.closePath(); g.fill();
    const bg = g.createLinearGradient(-12, 0, 12, 0);
    if (red) { bg.addColorStop(0, '#5a1a24'); bg.addColorStop(0.5, '#e07070'); bg.addColorStop(1, '#4a1018'); } else { bg.addColorStop(0, '#2a5b72'); bg.addColorStop(0.5, '#cfeffa'); bg.addColorStop(1, '#1d4358'); }
    g.fillStyle = bg; g.beginPath(); g.moveTo(0, -64); g.quadraticCurveTo(14, -34, 12, 0); g.lineTo(12, 48); g.lineTo(-12, 48); g.lineTo(-12, 0); g.quadraticCurveTo(-14, -34, 0, -64); g.fill();
    g.fillStyle = red ? '#ffcc33' : '#2b3c48'; g.fillRect(-12, 14, 24, 6); g.fillRect(-12, 28, 24, 4);
    g.fillStyle = red ? '#ff3030' : '#4df3ff'; g.beginPath(); g.arc(0, -46, 5, 0, 7); g.fill();
  }
  return c;
}
/** Lazily build and cache all procedural art (star patterns, nebula, planet, sprites). */
function getArt() {
  if (art) return art;
  const tiles = [starTile(11, 520, 0.4, 0.9), starTile(23, 210, 0.6, 1.4), starTile(37, 70, 0.9, 2.2)];
  art = { pat: tiles.map((t) => ctx.createPattern(t, 'repeat')), nebula: nebulaCanvas(), planet: planetCanvas(), safe: shipSprite('safe'), red: shipSprite('red'), fighter: shipSprite('fighter') };
  return art;
}

// ---------- drawing helpers ----------
/** Draw text with font size, colour and alignment. */
function txt(c, s, x, y, px, col, al = 'left', wt = '600') { c.font = `${wt} ${px}px ${MONO}`; c.textAlign = al; c.fillStyle = col; c.fillText(s, x, y); }
/** Stroke the current path twice: a wide faint halo then the crisp line. */
function glowStroke(c, col, lw) { c.save(); c.strokeStyle = col; c.globalAlpha = 0.2; c.lineWidth = lw * 3.5; c.stroke(); c.globalAlpha = 1; c.lineWidth = lw; c.stroke(); c.restore(); }
/** Build a hexagon path (shield cells, shield target ring). */
function hexPath(c, x, y, r, rot = 0) { c.beginPath(); for (let i = 0; i < 6; i++) { const a = rot + i * Math.PI / 3, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (i) c.lineTo(px, py); else c.moveTo(px, py); } c.closePath(); }
/** Format seconds as m:ss, rounding up. */
const mmss = (sec) => { const s = Math.max(0, Math.ceil(sec - 1e-9)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
/** Format a kilometre count with a thousands separator chosen by language (dot in ES, comma in EN). Hand-rolled so the output does not depend on the browser locale data. */
const fmtKm = (km, lang) => String(Math.round(km)).replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'es' ? '.' : ',');
const hasFilter = 'filter' in CanvasRenderingContext2D.prototype;

/** Draw nebula, planet and three parallax star layers; offsets follow the heading so distant layers move less. */
function drawBackdrop(c, heading, now) {
  const { w, h } = view, A = getArt(), p = ppd(w);
  const dw = Math.max(w * 1.5, h * 1.5 * 16 / 9), dh = dw * 900 / 1600;
  c.drawImage(A.nebula, (w - dw) / 2 - (heading - 180) * 0.08 * p, (h - dh) / 2, dw, dh);
  const ps = Math.min(w, h) * 0.62;
  c.globalAlpha = 0.9; c.drawImage(A.planet, w * 0.74 - (heading - 180) * 0.05 * p - ps / 2, h * 0.3 - ps / 2, ps, ps); c.globalAlpha = 1;
  const offs = layerOffsets(heading, w);
  for (let i = 0; i < 3; i++) {
    c.save(); c.globalAlpha = 0.85 + 0.15 * Math.sin(now * 0.0015 * (i + 1) + i);
    c.translate(offs[i], i * 137); c.fillStyle = A.pat[i]; c.fillRect(-offs[i], -i * 137, w, h); c.restore();
  }
}

/** Screen position and FOV visibility of an entity for the current heading. This is the one projection shared by the exterior view, the radar model and the edge arrows. */
function entityScreen(e, g) {
  const { w, h } = view, p = projectAzimuth(e.az, g.heading, w);
  return { x: p.x, y: projectEl(e.el, h, w), visible: p.visible, delta: p.delta };
}
/** On-screen size of an entity, growing as it approaches. */
function entitySize(e) { const u = view.u; return clamp((e.kind === 'fighter' ? 46000 : 20000) * u / Math.max(e.rangeM, 60), 14 * u, 480 * u); }

/** Draw entities far to near. Missile glow, sprite and warning ring follow the distance zone (green/yellow/red), not the spawn subtype. */
function drawEntities(c, r, now) {
  const g = r.game, A = getArt(), { w, h } = view;
  const list = g.entities.slice().sort((a, b) => b.rangeM - a.rangeM);
  for (const e of list) {
    const p = entityScreen(e, g); if (!p.visible) continue;
    const size = entitySize(e);
    if (p.y < -size || p.y > h + size) continue;
    const fade = clamp((g.T - e.born) / 0.6, 0, 1);
    const ang = Math.atan2(h / 2 - p.y, w / 2 - p.x) + Math.PI / 2;
    const fighter = e.kind === 'fighter', z = fighter ? null : laserColor(e.rangeM);
    const col = fighter ? '255,150,60' : ZONE_RGB[z];
    const sprite = fighter ? 'fighter' : z === 'red' ? 'red' : 'safe';
    const pulse = z === 'red' ? 0.5 + 0.5 * Math.sin(now * 0.012) : 0.6;
    c.save(); c.globalAlpha = fade; c.globalCompositeOperation = 'lighter';
    const gr = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, size * 1.1);
    gr.addColorStop(0, `rgba(${col},${0.35 * pulse})`); gr.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = gr; c.fillRect(p.x - size * 1.1, p.y - size * 1.1, size * 2.2, size * 2.2);
    c.restore();
    c.save(); c.globalAlpha = fade; c.translate(p.x, p.y); c.rotate(ang); c.drawImage(A[sprite], -size / 2, -size / 2, size, size); c.restore();
    if (!fighter && e.tti < 2 && !e.demo) { c.strokeStyle = ZONE[z]; c.lineWidth = 1.5; c.beginPath(); c.arc(p.x, p.y, size * (0.8 + 0.3 * Math.sin(now * 0.02)), 0, 7); c.stroke(); }
  }
}

/** Draw explosion blasts and spark particles (additive). Particles are advanced here with real frame time. */
function drawEffects(c, r, rdt) {
  const g = r.game;
  c.save(); c.globalCompositeOperation = 'lighter';
  r.blasts = r.blasts.filter((b) => g.T - b.t0 < 0.7);
  for (const b of r.blasts) {
    const k = (g.T - b.t0) / 0.7, p = entityScreen(b, g); if (!p.visible) continue;
    const rad = b.size * (0.3 + k * 1.6);
    const gr = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
    gr.addColorStop(0, `rgba(${b.col},${0.9 * (1 - k)})`); gr.addColorStop(0.5, `rgba(${b.col},${0.3 * (1 - k)})`); gr.addColorStop(1, `rgba(${b.col},0)`);
    c.fillStyle = gr; c.fillRect(p.x - rad, p.y - rad, rad * 2, rad * 2);
    c.strokeStyle = `rgba(255,255,255,${0.6 * (1 - k)})`; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, rad * 0.8, 0, 7); c.stroke();
  }
  r.particles = r.particles.filter((q) => q.life > 0);
  for (const q of r.particles) {
    q.life -= rdt; q.az += q.vaz * rdt; q.el += q.vel * rdt;
    const p = entityScreen(q, g); if (!p.visible) continue;
    c.fillStyle = `rgba(${q.col},${clamp(q.life / q.max, 0, 1)})`; c.beginPath(); c.arc(p.x, p.y, q.s * view.u, 0, 7); c.fill();
  }
  c.restore();
}

/** Draw the twin laser beams while a shot flash is active, coloured by the target's distance zone. */
function drawBeam(c, g) {
  if (!g.laser.on) return;
  const { w, h, u } = view, my = h * (0.5 - Math.tan(g.elAim * RAD) * focalPx(w) / h);
  let tx = w / 2, ty = my;
  const t = g.entities.find((e) => e.id === g.laser.targetId);
  if (t) { const p = entityScreen(t, g); tx = p.x; ty = p.y; }
  const col = ZONE[g.laser.color || 'yellow'] || C.yellow;
  c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  for (const sx of [w * 0.2, w * 0.8]) {
    c.beginPath(); c.moveTo(sx, h); c.lineTo(tx, ty);
    c.strokeStyle = col; c.globalAlpha = 0.22; c.lineWidth = 12 * u; c.stroke();
    c.globalAlpha = 0.95; c.lineWidth = 2.5 * u; c.strokeStyle = '#fff'; c.stroke();
  }
  c.restore();
}

/** Draw the hexagonal shield dome flash centred on the last blocked missile. */
function drawShieldDome(c, g) {
  const sh = g.shield, a = (sh.activeUntil - g.T) / 0.5;
  if (a <= 0) return;
  const { w, h, u } = view;
  let hx = w / 2, hy = h / 2;
  if (sh.hit) { const p = entityScreen(sh.hit, g); hx = clamp(p.x, 0, w); hy = clamp(p.y, 0, h); }
  c.save(); c.globalCompositeOperation = 'lighter';
  const gr = c.createRadialGradient(hx, hy, 0, hx, hy, Math.max(w, h) * 0.6);
  gr.addColorStop(0, `rgba(77,243,255,${0.25 * a})`); gr.addColorStop(1, 'rgba(77,243,255,0)');
  c.fillStyle = gr; c.fillRect(0, 0, w, h);
  const s = 38 * u, dx = s * 1.5, dy = s * Math.sqrt(3) / 2;
  c.lineWidth = 1.2;
  for (let col = -1; col * dx < w + s; col++) {
    for (let row = -1; row * dy * 2 < h + s; row++) {
      const x = col * dx, y = row * dy * 2 + (col & 1 ? dy : 0), d = Math.hypot(x - hx, y - hy);
      const al = a * (0.12 + 0.88 * Math.exp(-(d * d) / (2 * 220 * u * 220 * u)));
      if (al < 0.03) continue;
      c.strokeStyle = `rgba(77,243,255,${al})`; hexPath(c, x, y, s * 0.95); c.stroke();
    }
  }
  c.restore();
}

// ---------- HUD model ----------
/** Range in metres where the yellow zone starts. Mirrors laserColor() in game.mjs, which exports no constant for it. */
const WARN_RANGE_M = 350;
/** Radar scale as [range in m, radius fraction] stops. Every distance zone gets a fixed radial band (red 0-200 m to 30%, yellow to 55%, green beyond) so the zones that matter in combat stay readable instead of shrinking on a linear 1500 m scale. */
const RADAR_STOPS = [[0, 0], [SHIELD_RANGE_M, 0.3], [WARN_RANGE_M, 0.55], [MAX_RANGE_M, 1]];
/** Shape per distance zone. Shape, not only colour, tells the zones apart: circle green, triangle yellow, diamond red. */
const ZONE_SHAPE = { green: 'circle', yellow: 'triangle', red: 'alert' };

/** Radar radius fraction (0..1) for a range in metres, piecewise linear over RADAR_STOPS. Blips and rings both call it so they share one scale. */
function radarFrac(rangeM) {
  const m = clamp(rangeM, 0, MAX_RANGE_M);
  for (let i = 1; i < RADAR_STOPS.length; i++) {
    const [m1, f1] = RADAR_STOPS[i];
    if (m <= m1) { const [m0, f0] = RADAR_STOPS[i - 1]; return f0 + (f1 - f0) * (m - m0) / (m1 - m0); }
  }
  return 1;
}
/** Radar pivot and radius in canvas pixels. One definition so the radar, its legend and the subtitle box agree on the layout. */
function radarGeom() { const { w, h, u } = view; return { R: Math.min(w * 0.26, 170 * u), cx: w / 2, cy: h - 18 * u }; }
/** Radar angle (radians, 0 = right, PI = left) for an azimuth. 90 maps to the left end of the semicircle, 180 to straight up and 270 to the right end, so radar left/right matches camera left/right. Clamped to the semicircle so the 60 degree wedge is cut at 90 and 270. */
const blipAngle = (az) => clamp(Math.PI * (1 - (az - 90) / 180), 0, Math.PI);

/** Zone name and shape of an entity. Missiles use the zone shape; fighters keep their own silhouette but share the zone colours. Zones depend only on current range, never on spawn subtype. */
function zoneOf(e) { const zone = laserColor(e.rangeM); return { zone, shape: e.kind === 'fighter' ? 'fighter' : ZONE_SHAPE[zone] }; }

/** Clock shown on the HUD. Time and distance come from the same whole-second count of g.remaining, so they always agree: 42 s pairs with 420,000 km (KM_PER_S = 10,000). */
function hudClock(g) {
  const secs = Math.max(0, Math.ceil(g.remaining - 1e-9));
  return { secs, text: mmss(secs), km: secs * KM_PER_S, warn: g.remaining <= 20 && g.phase !== 'wake' };
}

/**
 * Place edge arrows on screen. Left and right arrows keep the nearest hostiles first (a cap that fits the free height),
 * sit at the screen height of the threat and are pushed apart so labels never overlap. Arrows for hostiles that are
 * off canvas vertically sit at the top or bottom limit. It exists so layout lives in the model and the test hook can read it.
 */
function layoutArrows(list) {
  const { w, h, u } = view, f = focalPx(w);
  const yMin = 124 * u, yMax = Math.max(yMin + 40 * u, h - 170 * u), gap = 40 * u;
  const cap = clamp(Math.floor((yMax - yMin) / gap) + 1, 2, 6);
  const placed = [];
  for (const side of ['left', 'right']) {
    const col = list.filter((a) => a.side === side).sort((a, b) => a.rangeM - b.rangeM).slice(0, cap);
    for (const a of col) a.want = clamp(h / 2 - Math.tan(a.el * RAD) * f, yMin, yMax);
    col.sort((a, b) => a.want - b.want);
    let prev = -Infinity;
    for (const a of col) { a.y = Math.max(a.want, prev + gap); prev = a.y; }
    let next = Infinity;
    for (let i = col.length - 1; i >= 0; i--) { col[i].y = Math.min(col[i].y, next, yMax); next = col[i].y - gap; }
    for (const a of col) { a.x = side === 'left' ? 26 * u : w - 26 * u; placed.push(a); }
  }
  for (const a of list) {
    if (a.side !== 'top' && a.side !== 'bottom') continue;
    a.x = clamp(a.sx, 40 * u, w - 40 * u); a.y = a.side === 'top' ? yMin : yMax; placed.push(a);
  }
  return placed;
}

/**
 * Build the HUD model of one frame from the simulation state. The compass, radar, edge arrows and gauges all draw from
 * this object, and the ?test=1 hook returns it, so what QA reads is what the player sees. A hostile is off view when it
 * projects outside the 60 degree FOV (or off canvas vertically); the arrow disappears on the frame it projects inside.
 */
function hudModel(g) {
  const { h } = view, half = FOV_DEG / 2, blips = [], arrows = [];
  for (const e of g.entities) {
    if (e.dead) continue;
    const p = entityScreen(e, g), z = zoneOf(e), offX = !p.visible, offY = p.y < 0 || p.y > h, shieldTarget = e.id === g.shield.targetId;
    blips.push({ id: e.id, kind: e.kind, az: e.az, rangeM: e.rangeM, zone: z.zone, shape: z.shape, frac: radarFrac(e.rangeM), inView: !offX, demo: e.demo, shieldTarget });
    if (e.demo || (!offX && !offY)) continue;
    arrows.push({
      id: e.id, kind: e.kind, el: e.el, rangeM: e.rangeM, metres: Math.round(e.rangeM), zone: z.zone, shape: z.shape,
      side: offX ? (p.delta < 0 ? 'left' : 'right') : (p.y < 0 ? 'top' : 'bottom'), deltaDeg: Math.round(Math.abs(p.delta)), sx: p.x, shieldTarget, x: 0, y: 0
    });
  }
  const sh = g.shield;
  return {
    heading: g.heading,
    compass: { heading: g.heading, label: Math.round(g.heading) },
    radar: { loAz: g.heading - half, hiAz: g.heading + half, blips },
    arrows: layoutArrows(arrows),
    zones: { redMaxM: SHIELD_RANGE_M, yellowMaxM: WARN_RANGE_M },
    gauges: { stability: g.stability, shieldAbs: sh.next, shieldResetIn: sh.resetIn, cellShots: Math.ceil(g.cell - 1e-9), reload: g.reload, reloading: g.reload > 0, hostiles: g.hostiles },
    clock: hudClock(g)
  };
}

// ---------- HUD ----------
/** Draw a translucent plate under a HUD cluster so text stays readable over bright explosions and nebula without hiding the exterior view. */
function plate(c, x, y, w, h) {
  c.save(); c.fillStyle = 'rgba(4,12,24,.42)'; c.strokeStyle = 'rgba(77,243,255,.22)'; c.lineWidth = 1;
  c.beginPath(); c.roundRect(x, y, w, h, 8 * view.u); c.fill(); c.stroke(); c.restore();
}

/** Draw the top compass tape for the effective camera heading (the same g.heading and projectAzimuth as the exterior view, so it follows hit drift too). Red edge marks at 90 and 270. */
function drawCompass(c, g) {
  // y0 leaves room for the mission clock above the tape; half stops short of the rear visor on narrow screens.
  const { w, u } = view, half = Math.max(40 * u, Math.min(w * 0.28, w / 2 - 194 * u)), y0 = 24 * u, hh = 40 * u, cx = w / 2;
  c.save(); c.beginPath(); c.rect(cx - half, y0, half * 2, hh + 6 * u); c.clip();
  c.fillStyle = 'rgba(10,30,45,.4)'; c.fillRect(cx - half, y0, half * 2, hh);
  c.lineWidth = 1.2;
  for (let d = Math.ceil((g.heading - 29) / 5) * 5; d <= g.heading + 29; d += 5) {
    if (d < 90 || d > 270) continue;
    const p = projectAzimuth(d, g.heading, w), major = d % 10 === 0, edge = d === 90 || d === 270;
    c.strokeStyle = edge ? C.red : C.cy; c.beginPath(); c.moveTo(p.x, y0 + hh); c.lineTo(p.x, y0 + hh - (major ? 14 : 7) * u); c.stroke();
    if (major) txt(c, edge ? d + '!' : String(d), p.x, y0 + hh - 18 * u, 10 * u, edge ? C.red : C.txt, 'center', '500');
  }
  c.restore();
  c.strokeStyle = C.cy; c.beginPath(); c.moveTo(cx - half, y0 + hh); c.lineTo(cx + half, y0 + hh); glowStroke(c, C.cy, 1.2);
  c.fillStyle = C.amb; c.beginPath(); c.moveTo(cx, y0 + hh + 2 * u); c.lineTo(cx - 5 * u, y0 + hh + 10 * u); c.lineTo(cx + 5 * u, y0 + hh + 10 * u); c.fill();
  txt(c, T_('hdg') + ' ' + Math.round(g.heading) + '°', cx, y0 + hh + 24 * u, 12 * u, C.cy, 'center');
}

/** Draw a blip or alert badge. Shapes: circle (green zone), triangle (yellow zone), alert diamond (red zone), fighter silhouette. Shared by radar and edge arrows so both read the same. */
function drawBlip(c, shape, x, y, s, col) {
  c.beginPath();
  if (shape === 'circle') { c.arc(x, y, s, 0, Math.PI * 2); }
  else if (shape === 'triangle') { c.moveTo(x, y - s); c.lineTo(x + s, y + s * 0.8); c.lineTo(x - s, y + s * 0.8); c.closePath(); }
  else if (shape === 'alert') { const k = s * 1.25; c.moveTo(x, y - k * 1.1); c.lineTo(x + k, y); c.lineTo(x, y + k * 1.1); c.lineTo(x - k, y); c.closePath(); }
  else { c.moveTo(x - s * 1.3, y + s * 0.2); c.lineTo(x, y - s); c.lineTo(x + s * 1.3, y + s * 0.2); c.lineTo(x + s * 1.3, y + s * 0.9); c.lineTo(x, y - s * 0.2); c.lineTo(x - s * 1.3, y + s * 0.9); c.closePath(); }
  c.fillStyle = col; c.fill();
}
/** Draw the rear semicircular radar with distance rings (200, 350 m), the 60 degree view wedge and zone-shaped blips. The shield target gets a hexagon. */
function drawRadar(c, g, now, m) { // m: this frame's hudModel, so blips and rings use the shared zone scale
  const { u } = view, { R, cx, cy } = radarGeom();
  c.save(); c.beginPath(); c.rect(cx - R - 12, cy - R - 12, R * 2 + 24, R + 12 + 18 * u); c.clip();
  const bg = c.createRadialGradient(cx, cy, 0, cx, cy, R); bg.addColorStop(0, 'rgba(10,50,70,.55)'); bg.addColorStop(1, 'rgba(6,20,34,.5)');
  c.fillStyle = bg; c.beginPath(); c.arc(cx, cy, R, Math.PI, 0); c.closePath(); c.fill();
  c.lineWidth = 1;
  for (const [rng, col] of [[SHIELD_RANGE_M, C.red], [WARN_RANGE_M, C.yellow], [MAX_RANGE_M, C.cy]]) {
    c.strokeStyle = col; c.globalAlpha = rng === MAX_RANGE_M ? 0.9 : 0.45; c.beginPath(); c.arc(cx, cy, R * radarFrac(rng), Math.PI, 0); c.stroke();
  }
  c.globalAlpha = 0.25; c.strokeStyle = C.cy;
  for (let az = 90; az <= 270; az += 45) { const a = blipAngle(az); c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * R, cy - Math.sin(a) * R); c.stroke(); }
  c.globalAlpha = 1;
  const a1 = blipAngle(g.heading - 30), a2 = blipAngle(g.heading + 30);
  c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, -a1, -a2, false); c.closePath();
  c.fillStyle = 'rgba(77,243,255,.16)'; c.fill(); c.strokeStyle = C.cy; c.stroke();
  const sw = Math.PI * (0.5 + 0.5 * Math.sin(now * 0.0013));
  c.strokeStyle = 'rgba(93,255,154,.5)'; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(sw) * R, cy - Math.sin(sw) * R); c.stroke();
  for (const b of m.radar.blips) {
    const a = blipAngle(b.az), x = cx + Math.cos(a) * b.frac * R, y = cy - Math.sin(a) * b.frac * R;
    drawBlip(c, b.shape, x, y, (b.kind === 'fighter' ? 5.5 : 4.2) * u, ZONE[b.zone]);
    if (b.shieldTarget) { c.strokeStyle = C.red; hexPath(c, x, y, 8 * u); c.stroke(); }
  }
  c.fillStyle = C.amb; c.beginPath(); c.arc(cx, cy, 3 * u, 0, 7); c.fill();
  c.restore();
  txt(c, T_('radar'), cx, cy - R - 6 * u, 10 * u, C.cy, 'center', '500');
  txt(c, String(m.zones.redMaxM), cx + R * radarFrac(m.zones.redMaxM) + 2, cy - 3, 9 * u, C.red, 'left', '500');
  txt(c, String(m.zones.yellowMaxM), cx + R * radarFrac(m.zones.yellowMaxM) + 2, cy - 3, 9 * u, C.yellow, 'left', '500');
}

/** Draw the edge arrows that hudModel placed for hostiles outside the 60 degree view: arrow on the side of the threat, range in metres and degrees off view, coloured by the shared distance zone (red pulses). It draws only model arrows, so an arrow disappears on the frame its threat projects back into view. Labels get a dark shadow to stay legible on any backdrop. */
function drawEdgeArrows(c, m, now) {
  const u = view.u;
  for (const a of m.arrows) {
    const col = ZONE[a.zone], horiz = a.side === 'left' || a.side === 'right', dir = a.side === 'left' ? -1 : 1;
    const pulse = a.zone === 'red' && a.kind !== 'fighter' ? 0.5 + 0.5 * Math.sin(now * 0.02) : 1;
    c.save(); c.translate(a.x, a.y); c.globalAlpha = 0.55 + 0.45 * pulse;
    c.rotate(horiz ? dir * Math.PI / 2 : (a.side === 'top' ? 0 : Math.PI));
    c.fillStyle = col; c.beginPath(); c.moveTo(0, -12 * u); c.lineTo(10 * u, 6 * u); c.lineTo(0, 1 * u); c.lineTo(-10 * u, 6 * u); c.closePath(); c.fill();
    c.restore();
    if (a.shieldTarget) { c.strokeStyle = C.red; c.lineWidth = 1.6; hexPath(c, a.x, a.y, 17 * u); c.stroke(); }
    const tx = horiz ? a.x - dir * 18 * u : a.x, ty = horiz ? a.y + 4 * u : (a.side === 'top' ? a.y + 26 * u : a.y - 16 * u);
    c.save(); c.shadowColor = '#000'; c.shadowBlur = 4 * u;
    txt(c, `${a.metres} m`, tx, ty, 12 * u, col, horiz ? (dir < 0 ? 'left' : 'right') : 'center', '700');
    if (horiz) txt(c, (dir < 0 ? '◀ ' : '') + a.deltaDeg + '°' + (dir < 0 ? '' : ' ▶'), tx, ty + 13 * u, 9 * u, C.txt, dir < 0 ? 'left' : 'right', '500');
    c.restore();
  }
}

/**
 * Draw the instrument clusters from this frame's hudModel (m), so gauges, radar and arrows show one state and the
 * ?test=1 snapshot matches the screen. Left, cyan: STABILITY bar and SHIELD absorption ring. Right, amber: HOSTILES
 * and LASER CELL (shots left, or reload countdown). Top centre: compact mission time and km (hudClock) above the
 * compass. The left cluster shrinks to the free width beside the radar so small screens keep the radar readable.
 */
function drawGauges(c, g, now, m) {
  const { w, h, u } = view, L = T_, G = m.gauges, K = m.clock, R = radarGeom().R;
  // stability: 10 cyan segments sized to the space left of the radar
  const x0 = 22 * u, y0 = h - 54 * u, sh = 16 * u, free = Math.max(48 * u, w / 2 - R - 12 * u - x0);
  const gap = Math.min(4 * u, free / 30), sw = (Math.min(260 * u, free) - 9 * gap) / 10;
  for (let i = 0; i < 10; i++) {
    const fill = clamp(G.stability / 10 - i, 0, 1), x = x0 + i * (sw + gap);
    c.strokeStyle = 'rgba(77,243,255,.5)'; c.lineWidth = 1; c.strokeRect(x, y0, sw, sh);
    if (fill > 0) { c.fillStyle = C.cy; c.globalAlpha = 0.85; c.fillRect(x + 1, y0 + 1, (sw - 2) * fill, sh - 2); c.globalAlpha = 1; }
  }
  const low = G.stability < 30;
  txt(c, `${L('stability')} ${Math.round(G.stability)}`, x0, y0 - 6 * u, 12 * u, low && Math.sin(now * 0.02) > 0 ? C.red : C.cy);
  if (low) txt(c, L('critical'), x0, y0 + sh + 14 * u, 10 * u, C.red);
  // shield absorption ring above the bar, label centred above the ring
  const gr = Math.min(28 * u, free / 2 - 3 * u), gx = x0 + gr, gy = y0 - 26 * u - gr, abs = G.shieldAbs;
  c.lineWidth = 5 * u; c.strokeStyle = 'rgba(77,243,255,.18)'; c.beginPath(); c.arc(gx, gy, gr, 0, 7); c.stroke();
  c.strokeStyle = abs < 80 ? C.red : C.cy; c.beginPath(); c.arc(gx, gy, gr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * abs / 100); c.stroke();
  if (G.shieldResetIn > 0) { c.lineWidth = 2 * u; c.strokeStyle = C.amb; c.beginPath(); c.arc(gx, gy, gr - 6 * u, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * G.shieldResetIn / 5); c.stroke(); }
  txt(c, abs + '%', gx, gy + 4 * u, 12 * u, C.txt, 'center', '700');
  txt(c, L('shieldAbs'), gx, gy - gr - 8 * u, 10 * u, C.cy, 'center', '500');
  // laser cell (amber): shots left, or reload countdown; hostiles count sits above it
  const cx2 = w - 56 * u, cy2 = h - 66 * u, cr = 30 * u;
  c.lineWidth = 6 * u; c.strokeStyle = 'rgba(255,179,71,.18)'; c.beginPath(); c.arc(cx2, cy2, cr, 0, 7); c.stroke();
  const fr = G.reloading ? 1 - G.reload / RELOAD_S : G.cellShots / CELL_MAX;
  c.strokeStyle = C.amb; c.globalAlpha = G.reloading ? 0.5 + 0.3 * Math.sin(now * 0.02) : 1;
  c.beginPath(); c.arc(cx2, cy2, cr, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fr); c.stroke(); c.globalAlpha = 1;
  txt(c, G.reloading ? G.reload.toFixed(1) : String(G.cellShots), cx2, cy2 + 4 * u, 13 * u, C.amb, 'center', '700');
  txt(c, G.reloading ? L('reload') : L('cell'), cx2, cy2 + cr + 16 * u, 10 * u, C.amb, 'center', '500');
  txt(c, `${L('hostiles')} ${G.hostiles}`, w - 22 * u, cy2 - cr - 12 * u, 15 * u, C.amb, 'right', '700');
  // phase name (top-left)
  txt(c, L('phases')[g.phase] || '', 22 * u, 30 * u, 11 * u, C.cy, 'left', '500');
  // mission clock: one compact line above the compass; time and km come from the same whole-second count
  txt(c, `${K.text} · ${fmtKm(K.km, app.lang)} km`, w / 2, 17 * u, 14 * u, K.warn ? C.amb : C.txt, 'center', '700');
}

/** Draw the rear visor with the approaching Faro Vega beacon. */
function drawRearVisor(c, g, now) {
  const { w, u } = view, pw = 168 * u, ph = 98 * u, x = w - pw - 20 * u, y = 14 * u, A = getArt();
  c.save(); c.beginPath(); c.rect(x, y, pw, ph); c.clip();
  c.fillStyle = '#03060e'; c.fillRect(x, y, pw, ph);
  c.globalAlpha = 0.9; c.fillStyle = A.pat[1]; c.translate(x - 200, y); c.fillRect(200, 0, pw, ph); c.translate(200 - x, -y); c.globalAlpha = 1;
  const prog = clamp(1 - g.remaining / 100, 0, 1), bx = x + pw / 2, by = y + ph * 0.52;
  const rad = (3 + Math.pow(prog, 2.2) * 30) * u, win = g.status === 'won';
  c.globalCompositeOperation = 'lighter';
  const gr = c.createRadialGradient(bx, by, 0, bx, by, rad * 3.2);
  gr.addColorStop(0, `rgba(190,240,255,${0.9})`); gr.addColorStop(0.3, 'rgba(77,243,255,.4)'); gr.addColorStop(1, 'rgba(77,243,255,0)');
  c.fillStyle = gr; c.fillRect(bx - rad * 3.2, by - rad * 3.2, rad * 6.4, rad * 6.4);
  if (g.remaining <= 20 && g.phase !== 'wake') { c.strokeStyle = C.green; c.lineWidth = 1.5; c.beginPath(); c.arc(bx, by, rad * 2.2 + 3 * u * Math.sin(now * 0.004), 0, 7); c.stroke(); }
  if (win) { c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(x, y, pw, ph); }
  c.restore();
  c.strokeStyle = C.cy; c.lineWidth = 1.2; c.strokeRect(x, y, pw, ph); glowStroke(c, C.cy, 1);
  txt(c, T_('rear'), x + 5 * u, y + 12 * u, 9 * u, C.cy, 'left', '500');
  txt(c, g.remaining <= 20 && g.phase !== 'wake' ? T_('field') : T_('vega'), x + pw - 5 * u, y + ph - 6 * u, 9 * u, g.remaining <= 20 ? C.green : C.txt, 'right', '600');
}

/** Draw the aim reticle with the aimed target's range (zone coloured) and the hexagon on the shield target (eligible missile within 200 m). */
function drawReticles(c, g, now) {
  const { w, h, u } = view, cx = w / 2, cy = h / 2 - Math.tan(g.elAim * RAD) * focalPx(w);
  const aimE = g.entities.find((e) => e.id === g.aim.targetId);
  const zc = aimE ? ZONE[laserColor(aimE.rangeM)] : C.yellow;
  c.lineWidth = 1.6; c.beginPath(); c.arc(cx, cy, 24 * u, 0, 7); c.strokeStyle = C.yellow; glowStroke(c, C.yellow, 1.6);
  c.beginPath(); for (const a of [0, 1, 2, 3]) { const an = a * Math.PI / 2; c.moveTo(cx + Math.cos(an) * 24 * u, cy + Math.sin(an) * 24 * u); c.lineTo(cx + Math.cos(an) * 33 * u, cy + Math.sin(an) * 33 * u); }
  c.strokeStyle = C.yellow; c.stroke();
  c.fillStyle = C.yellow; c.beginPath(); c.arc(cx, cy, 2 * u, 0, 7); c.fill();
  txt(c, aimE ? `${T_('laser')} ${Math.round(aimE.rangeM)} m` : T_('laser'), cx, cy + 48 * u, 12 * u, aimE ? zc : C.yellow, 'center', '700');
  const se = g.entities.find((e) => e.id === g.shield.targetId);
  if (se) {
    const p = entityScreen(se, g);
    if (p.visible) {
      const rr = Math.max(24 * u, entitySize(se) * 0.65);
      hexPath(c, p.x, p.y, rr, now * 0.001); c.strokeStyle = C.red; glowStroke(c, C.red, 2);
      txt(c, `${T_('shield')} ${Math.round(se.rangeM)} m`, p.x, p.y + rr + 14 * u, 12 * u, C.red, 'center', '700');
      txt(c, 'T-' + se.tti.toFixed(1) + 's', p.x, p.y - rr - 6 * u, 10 * u, C.red, 'center', '500');
    }
  }
}

/** Word-wrap text to a maximum pixel width using the current canvas font. */
function wrapText(c, s, maxW) {
  const words = s.split(' '), lines = []; let cur = '';
  for (const wd of words) { const t = cur ? cur + ' ' + wd : wd; if (c.measureText(t).width > maxW && cur) { lines.push(cur); cur = wd; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}
/** Draw the current radio subtitle above the radar. */
function drawSubtitle(c, r) {
  const g = r.game, s = r.sub; if (!s || g.T - s.t0 > s.dur) return;
  const { w, h, u } = view, R = Math.min(w * 0.26, 170 * u), px = 15 * u;
  c.font = `600 ${px}px ${MONO}`; const maxW = Math.min(w * 0.8, 760 * u), lines = wrapText(c, STR[app.lang][s.key], maxW);
  const bh = lines.length * (px + 4) + 16 * u, by = h - R - 30 * u - bh;
  c.fillStyle = 'rgba(4,14,26,.72)'; c.fillRect(w / 2 - maxW / 2 - 12, by, maxW + 24, bh);
  c.strokeStyle = 'rgba(77,243,255,.5)'; c.lineWidth = 1; c.strokeRect(w / 2 - maxW / 2 - 12, by, maxW + 24, bh);
  txt(c, T_('radio') + ' ▸', w / 2 - maxW / 2 - 4, by + 12 * u, 9 * u, C.cy, 'left', '500');
  lines.forEach((l, i) => txt(c, l, w / 2, by + 14 * u + (i + 1) * (px + 2), px, C.txt, 'center'));
}
/** Draw the wake-up overlay: AI gunner label, mouse icon showing the demo clicks and the skip hint on rematch. */
function drawWake(c, g, now) {
  const { w, h, u } = view; if (g.phase !== 'wake') return;
  const mx = w - 90 * u, my = h * 0.5 - 40 * u;
  txt(c, T_('ai'), w / 2, 150 * u, 15 * u, C.amb, 'center', '700');
  c.strokeStyle = C.cy; c.lineWidth = 1.5; c.beginPath(); c.roundRect(mx - 22 * u, my - 34 * u, 44 * u, 68 * u, 20 * u); glowStroke(c, C.cy, 1.5);
  for (const [k, sx, lab] of [['left', -1, T_('demoLeft')], ['right', 1, T_('demoRight')]]) {
    const act = g.demo.click === k;
    c.fillStyle = act ? (k === 'left' ? C.yellow : C.red) : 'rgba(77,243,255,.2)';
    c.fillRect(mx + (sx < 0 ? -21 * u : 1 * u), my - 33 * u, 20 * u, 30 * u);
    txt(c, lab, mx, my + 50 * u + (sx < 0 ? 0 : 16 * u), 11 * u, act ? C.amb : C.txt, 'center', act ? '700' : '500');
  }
  if (g.rematch && g.T >= 2) txt(c, T_('skipHint'), w / 2, 170 * u, 12 * u, C.cy, 'center', '500');
}

/** Render one full frame: shaken and blurred world layers first, then overlays and the HUD. */
function drawFrame(c, r, rdt, now) {
  const g = r.game, { w, h, dpr } = view;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sx = (Math.random() - 0.5) * 2 * g.fx.shake, sy = (Math.random() - 0.5) * 2 * g.fx.shake;
  c.save(); c.translate(sx, sy);
  const blur = Math.max(g.fx.blur, Math.pow(1 - g.focus, 1.5) * 12);
  if (hasFilter && blur > 0.3) c.filter = `blur(${blur.toFixed(1)}px)`;
  drawBackdrop(c, g.heading, now); drawEntities(c, r, now); drawEffects(c, r, rdt);
  c.filter = 'none';
  drawBeam(c, g); drawShieldDome(c, g);
  c.restore();
  if (g.focus < 1) { c.fillStyle = `rgba(0,0,0,${0.7 * Math.pow(1 - g.focus, 2)})`; c.fillRect(0, 0, w, h); }
  if (r.flash > 0) { c.fillStyle = `rgba(255,40,40,${0.35 * r.flash})`; c.fillRect(0, 0, w, h); r.flash = Math.max(0, r.flash - rdt * 2.2); }
  const vg = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.max(w, h) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); c.fillStyle = vg; c.fillRect(0, 0, w, h);
  c.save(); c.translate(sx * 0.5, sy * 0.5);
  const hud = hudModel(g); // one model per frame: radar, arrows and gauges read the same zones and layout
  app.hud = hud; // recorded for the read-only ?test=1 snapshot (__vega.hud)
  drawCompass(c, g); drawRadar(c, g, now, hud); drawEdgeArrows(c, hud, now); drawGauges(c, g, now, hud); drawRearVisor(c, g, now);
  drawReticles(c, g, now); drawWake(c, g, now); drawSubtitle(c, r);
  if (r.banner && g.T - r.banner.t0 < 2.5) { c.globalAlpha = clamp(2.5 - (g.T - r.banner.t0), 0, 1); txt(c, T_('phases')[r.banner.name] || '', w / 2, h * 0.3, 26 * view.u, C.cy, 'center', '700'); c.globalAlpha = 1; }
  c.restore();
}

/** Draw the slowly drifting backdrop shown on title and result screens. */
function drawIdle(now) {
  const { dpr } = view; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawBackdrop(ctx, 180 + Math.sin(now * 0.00012) * 14, now);
}
/** Start the idle backdrop animation loop. */
function startIdle() { stopIdle(); const loop = (now) => { app.idleRaf = requestAnimationFrame(loop); drawIdle(now); }; app.idleRaf = requestAnimationFrame(loop); }
/** Stop the idle backdrop animation loop. */
function stopIdle() { if (app.idleRaf) cancelAnimationFrame(app.idleRaf); app.idleRaf = 0; }

// ---------- audio ----------
/** Create (once) or resume the WebAudio context, with noise buffer and per-effect gain buses. Returns null when unsupported. */
function ensureAudio() {
  if (app.audio) { if (app.audio.ctx.state === 'suspended') app.audio.ctx.resume().catch(() => {}); return app.audio; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  try {
    const ctxA = new AC(), master = ctxA.createGain(); master.gain.value = 0.55; master.connect(ctxA.destination);
    const bus = (v) => { const gn = ctxA.createGain(); gn.gain.value = v; gn.connect(master); return gn; };
    const len = (ctxA.sampleRate * 1.5) | 0, buf = ctxA.createBuffer(1, len, ctxA.sampleRate), d = buf.getChannelData(0); let sd = 12345;
    for (let i = 0; i < len; i++) { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; d[i] = sd / 2147483648 - 1; }
    app.audio = { ctx: ctxA, master, noise: buf, buses: { laser: bus(0.2), shield: bus(0.35), explosion: bus(0.7), alarm: bus(0.14), radio: bus(0.22) } };
    if (ctxA.state === 'suspended') ctxA.resume().catch(() => {});
  } catch { app.audio = null; }
  return app.audio;
}
/** Disconnect and forget one tracked audio source. */
function release(r, e) { if (!r.sources.delete(e)) return; try { e.node.disconnect(); } catch {} for (const n of e.extra) { try { n.disconnect(); } catch {} } }
/** Track an audio source on the round so it can be stopped on restart; auto-release when it ends. */
function track(r, node, extra = []) { const e = { node, extra }; r.sources.add(e); node.onended = () => release(r, e); return e; }
/** Stop and release every audio source of a round (clean restart). */
function stopAllSources(r) { for (const e of [...r.sources]) { try { e.node.stop(); } catch {} release(r, e); } r.sources.clear(); r.loops.laser = null; r.loops.alarm = null; }
/** Start the laser tone while the beam is on. */
function laserOn(r) {
  const a = app.audio; if (!a || r.loops.laser) return; const x = a.ctx, t = x.currentTime;
  const o = x.createOscillator(), o2 = x.createOscillator(), f = x.createBiquadFilter(), gn = x.createGain();
  o.type = 'sawtooth'; o.frequency.value = 140; o2.type = 'square'; o2.frequency.value = 70; f.type = 'lowpass'; f.frequency.value = 1400; f.Q.value = 6;
  gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(1, t + 0.03);
  o.connect(f); o2.connect(f); f.connect(gn); gn.connect(a.buses.laser); o.start(); o2.start();
  track(r, o, [f, gn]); track(r, o2); r.loops.laser = { o, o2, gn };
}
/** Fade out and stop the laser tone. */
function laserOff(r) {
  const L = r.loops.laser; if (!L) return; const t = app.audio.ctx.currentTime;
  try { L.gn.gain.cancelScheduledValues(t); L.gn.gain.linearRampToValueAtTime(0, t + 0.05); L.o.stop(t + 0.06); L.o2.stop(t + 0.06); } catch {}
  r.loops.laser = null;
}
/** Start the low-stability alarm loop. */
function alarmOn(r) {
  const a = app.audio; if (!a || r.loops.alarm) return; const x = a.ctx;
  const o = x.createOscillator(), lfo = x.createOscillator(), lg = x.createGain(), gn = x.createGain();
  o.type = 'square'; o.frequency.value = 520; lfo.frequency.value = 2.5; lg.gain.value = 0.5; gn.gain.value = 0.5;
  lfo.connect(lg); lg.connect(gn.gain); o.connect(gn); gn.connect(a.buses.alarm); o.start(); lfo.start();
  track(r, o, [gn, lg]); track(r, lfo); r.loops.alarm = { o, lfo };
}
/** Stop the alarm loop. */
function alarmOff(r) { const L = r.loops.alarm; if (!L) return; try { L.o.stop(); L.lfo.stop(); } catch {} r.loops.alarm = null; }
/** Play a noise-plus-sub explosion scaled by size (0..1). */
function sfxExplosion(r, size) {
  const a = app.audio; if (!a) return; const x = a.ctx, t = x.currentTime, dur = 0.5 + 0.6 * size;
  const s = x.createBufferSource(), f = x.createBiquadFilter(), gn = x.createGain(), sub = x.createOscillator(), sg = x.createGain();
  s.buffer = a.noise; f.type = 'lowpass'; f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(120, t + dur);
  gn.gain.setValueAtTime(0.9 * (0.4 + 0.6 * size), t); gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(gn); gn.connect(a.buses.explosion);
  sub.frequency.setValueAtTime(90, t); sub.frequency.exponentialRampToValueAtTime(30, t + dur); sg.gain.setValueAtTime(0.7, t); sg.gain.exponentialRampToValueAtTime(0.001, t + dur);
  sub.connect(sg); sg.connect(a.buses.explosion);
  s.start(t); s.stop(t + dur + 0.05); sub.start(t); sub.stop(t + dur + 0.05);
  track(r, s, [f, gn]); track(r, sub, [sg]);
}
/** Play the rising shield sweep. */
function sfxShield(r) {
  const a = app.audio; if (!a) return; const x = a.ctx, t = x.currentTime;
  const o = x.createOscillator(), m = x.createOscillator(), mg = x.createGain(), gn = x.createGain();
  o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.35); m.frequency.value = 90; mg.gain.value = 200; m.connect(mg); mg.connect(o.frequency);
  gn.gain.setValueAtTime(0.8, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.45); o.connect(gn); gn.connect(a.buses.shield);
  o.start(t); m.start(t); o.stop(t + 0.5); m.stop(t + 0.5); track(r, o, [gn]); track(r, m, [mg]);
}
/** Play the short radio blip when a subtitle starts. */
function sfxRadio(r) {
  const a = app.audio; if (!a) return; const x = a.ctx, t = x.currentTime, o = x.createOscillator(), gn = x.createGain();
  o.type = 'triangle'; for (const [i, f] of [1200, 900, 1500].entries()) o.frequency.setValueAtTime(f, t + i * 0.07);
  gn.gain.setValueAtTime(0.7, t); gn.gain.exponentialRampToValueAtTime(0.001, t + 0.28); o.connect(gn); gn.connect(a.buses.radio); o.start(t); o.stop(t + 0.3); track(r, o, [gn]);
}

// ---------- round lifecycle ----------
/**
 * Start a round: tear down any previous round, create a fresh game and input state, bind every
 * listener to a per-round AbortController (so restart leaves no stale listeners) and run the
 * fixed-step loop (accumulator, 1/60 s steps, speed multiplier only in test mode).
 */
function startRound({ rematch }) {
  stopIdle(); clearTimeout(app.resultsTimer); clearTimeout(app.showTimer);
  if (app.round) endRound(app.round, true);
  ensureAudio();
  const ac = new AbortController(), sig = ac.signal;
  const seedQ = Q.get('seed');
  const seed = seedQ !== null && seedQ !== '' ? Number(seedQ) | 0 : (Date.now() ^ ((Math.random() * 1e9) | 0)) | 0;
  const r = {
    ac, game: createGame({ seed, lang: app.lang, rematch }), input: { mx: 0.5, my: 0.5, fire: false, firePress: false, shieldPress: false, skip: false, aspect: view.w / view.h },
    acc: 0, last: 0, raf: 0, timers: new Set(), sources: new Set(), loops: { laser: null, alarm: null }, particles: [], blasts: [], sub: null, banner: null, flash: 0, ended: false
  };
  app.round = r; app.pending = null;
  setScreen('play');
  const skipBtn = $('skip');
  const pos = (e) => { r.input.mx = clamp(e.clientX / window.innerWidth, 0, 1); r.input.my = clamp(e.clientY / window.innerHeight, 0, 1); };
  on(window, 'mousemove', pos, sig);
  // firePress latches the click edge so a tap shorter than one frame still produces a shot
  on(window, 'mousedown', (e) => { pos(e); if (e.button === 0) { r.input.fire = true; r.input.firePress = true; } else if (e.button === 2) r.input.shieldPress = true; }, sig);
  on(window, 'mouseup', (e) => { if (e.button === 0) r.input.fire = false; }, sig);
  on(window, 'blur', () => { r.input.fire = false; }, sig);
  on(canvas, 'contextmenu', (e) => e.preventDefault(), sig);
  on(window, 'keydown', (e) => { if (e.code === 'Space' || e.code === 'Enter') { r.input.skip = true; e.preventDefault(); } }, sig);
  on(skipBtn, 'click', () => { r.input.skip = true; }, sig);
  on(window, 'resize', () => { resize(); r.input.aspect = view.w / view.h; }, sig);

  /** Run one simulation tick, consume one-shot inputs, dispatch events and sync the audio loops. */
  const sim = () => {
    const g = r.game, inp = r.input;
    const ev = step(g, { mx: inp.mx, my: inp.my, fire: inp.fire, firePress: inp.firePress, shieldPress: inp.shieldPress, skip: inp.skip, aspect: inp.aspect }, DT);
    inp.shieldPress = false; inp.firePress = false; inp.skip = false;
    for (const e of ev) handleEvent(r, e);
    if (g.laser.on && !r.loops.laser) laserOn(r); else if (!g.laser.on && r.loops.laser) laserOff(r);
    if (g.stability < 30 && g.status === 'playing') alarmOn(r); else alarmOff(r);
  };
  /** requestAnimationFrame callback: accumulate real time, run fixed steps (capped), draw, end the round when done. */
  const frame = (ts) => {
    if (r.ended) return;
    r.raf = requestAnimationFrame(frame);
    const real = r.last ? Math.min(0.1, (ts - r.last) / 1000) : DT;
    if (r.last) { app.perf.push(ts - r.last); if (app.perf.length > 3000) app.perf.shift(); }
    r.last = ts; r.acc += real * SPEED;
    let n = 0;
    while (r.acc >= DT && n < 60 && r.game.status === 'playing') { sim(); r.acc -= DT; n++; }
    if (n >= 60) r.acc = 0;
    skipBtn.hidden = !(r.game.rematch && r.game.phase === 'wake' && r.game.T >= 2 && r.game.status === 'playing');
    drawFrame(ctx, r, real, ts);
    if (r.game.status !== 'playing') endRound(r, false);
  };
  r.raf = requestAnimationFrame(frame);
}

/** Turn simulation events into presentation: subtitles, banners, particles, blasts, flashes and sound effects. */
function handleEvent(r, e) {
  const g = r.game;
  switch (e.type) {
    case 'radio': r.sub = { key: e.key, t0: g.T, dur: e.key === 'radio0' ? 9 : 7 }; sfxRadio(r); break;
    case 'phase': r.banner = { name: e.name, t0: g.T }; break;
    case 'laserHit': if (!e.kill) r.particles.push({ az: e.az, el: e.el, vaz: (Math.random() - 0.5) * 8, vel: (Math.random() - 0.5) * 8, life: 0.3, max: 0.3, s: 2, col: '255,255,200' }); break;
    case 'explode': {
      const big = e.kind === 'fighter' ? 1 : e.kind === 'red' ? 0.7 : 0.45;
      const col = e.kind === 'safe' ? '90,230,255' : e.kind === 'fighter' ? '255,170,70' : '255,90,60';
      r.blasts.push({ az: e.az, el: e.el, t0: g.T, size: (60 + 120 * big) * view.u, col });
      for (let i = 0; i < 24; i++) r.particles.push({ az: e.az, el: e.el, vaz: (Math.random() - 0.5) * 40, vel: (Math.random() - 0.5) * 30, life: 0.8, max: 0.8, s: 1.5 + Math.random() * 2.5, col });
      if (!e.demo || e.by === 'demo') sfxExplosion(r, big);
      break;
    }
    case 'shieldBlock': sfxShield(r); break;
    case 'directHit': r.flash = 1; sfxExplosion(r, 1); break;
    case 'damage': r.flash = Math.max(r.flash, clamp(e.amount / 35, 0.3, 1)); break;
    default: break;
  }
}

/** Finish a round: stop the loop, abort its listeners, silence audio, then show results after a short delay (unless silent). */
function endRound(r, silent) {
  if (r.ended) return;
  r.ended = true; cancelAnimationFrame(r.raf);
  r.timers.forEach(clearTimeout); r.timers.clear();
  r.ac.abort(); stopAllSources(r); r.input.fire = false;
  $('skip').hidden = true;
  app.last = r; if (app.round === r) app.round = null;
  if (silent) return;
  startIdle();
  app.showTimer = setTimeout(() => showResults(r), 700);
}

// ---------- screens ----------
/** Switch the visible screen (title, play, win, lost) and sync panel visibility. */
function setScreen(name) {
  app.screen = name; document.body.dataset.screen = name;
  $('title').hidden = name !== 'title';
  $('results').hidden = !(name === 'win' || name === 'lost');
  $('blackbox').hidden = name !== 'lost';
  $('win').hidden = name !== 'win';
}
/** (Re)arm the 20 s idle timer on result screens; on expiry save pending initials and return to the title. */
function armResultsTimer() {
  clearTimeout(app.resultsTimer);
  if (app.screen === 'win' || app.screen === 'lost') app.resultsTimer = setTimeout(() => { if (app.pending && !app.pending.saved) submitInitials(); toTitle(); }, IDLE_MS);
}
/** Return to the title screen and clear result timers and pending state. */
function toTitle() { clearTimeout(app.resultsTimer); clearTimeout(app.showTimer); app.pending = null; setScreen('title'); updateRecord(); }
/** Refresh the record line on the title screen. */
function updateRecord() {
  const top = loadTop()[0];
  $('record').textContent = top ? `${T_('record')}: ${top.name} ${top.score}` : `${T_('record')}: ${T_('noRecord')}`;
}
/** Fill the Black Box or the win breakdown from the last round. */
function fillResults() {
  const L = STR[app.lang], g = app.last && app.last.game; if (!g) return;
  if (app.screen === 'lost') {
    const d = g.lastDamage || { source: 'directHit', amount: 0, T: g.T };
    $('bb-source').textContent = L.src[d.source]; $('bb-amount').textContent = d.amount.toFixed(0); $('bb-time').textContent = mmss(d.T); $('bb-tip').textContent = L.tips[d.source];
  } else if (app.screen === 'win' && g.result) {
    const res = g.result; $('rank').textContent = res.rank;
    const tb = $('breakdown').tBodies[0]; tb.textContent = '';
    for (const [lab, val, cls] of [[L.base, res.base], [L.stabBonus, res.stabilityBonus], [L.clearBonus, res.clearBonus], [L.total, res.total, 'total']]) {
      const tr = document.createElement('tr'); if (cls) tr.className = cls;
      const a = document.createElement('td'), b = document.createElement('td'); a.textContent = lab; b.textContent = String(val); tr.append(a, b); tb.append(tr);
    }
    renderTop10(loadTop(), null);
  }
}
/** Render the Top 10 list, highlighting the entry just saved. */
function renderTop10(list, hl) {
  const ol = $('top10'); ol.textContent = '';
  list.forEach((e) => { const li = document.createElement('li'); li.textContent = `${e.name} ${e.score} ${e.rank || ''}`; if (hl && e === hl) li.className = 'me'; ol.append(li); });
}
/** Show the win or Black Box screen; on a win, offer initials entry only when the score qualifies for the Top 10. */
function showResults(r) {
  const g = r.game;
  if (g.status === 'lost') { setScreen('lost'); fillResults(); }
  else {
    const list = loadTop(), total = g.result.total;
    app.pending = { total, rank: g.result.rank, saved: false, letters: [0, 0, 0] };
    setScreen('win'); fillResults();
    const qualifies = total > 0 && (list.length < TOP_N || total > list[list.length - 1].score);
    $('initials').hidden = !qualifies; if (!qualifies) app.pending.saved = true;
    refreshLetters();
  }
  armResultsTimer();
}
/** Sync the three initials wheels with the pending letters. */
function refreshLetters() {
  const p = app.pending; if (!p) return;
  document.querySelectorAll('#initials .wheel').forEach((w) => { w.querySelector('.letter').textContent = String.fromCharCode(65 + p.letters[Number(w.dataset.i)]); });
}
/** Save the pending score with the chosen initials into the Top 10 (once). */
function submitInitials() {
  const p = app.pending; if (!p || p.saved) return;
  p.saved = true;
  const entry = { name: p.letters.map((i) => String.fromCharCode(65 + i)).join(''), score: p.total, rank: p.rank, v: VERSION };
  const list = insertScore(loadTop(), entry); saveTop(list);
  $('initials').hidden = true; renderTop10(list, entry);
}
/** Apply the current language to all data-i18n elements, the record line and the results. */
function applyLang() {
  document.documentElement.lang = app.lang; $('lang').value = app.lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => { const v = STR[app.lang][el.dataset.i18n]; if (v) el.textContent = v; });
  updateRecord(); fillResults();
}

// ---------- init ----------
/** One-time setup: language, canvas, UI listeners, idle loop and the test hooks (only with ?test=1). */
function init() {
  const sig = uiAbort.signal;
  app.lang = store.get(KEY_LANG) === 'es' ? 'es' : 'en';
  resize(); applyLang(); setScreen('title');
  on(window, 'resize', resize, sig);
  on($('lang'), 'change', (e) => { app.lang = e.target.value === 'es' ? 'es' : 'en'; store.set(KEY_LANG, app.lang); applyLang(); }, sig);
  on($('start'), 'click', () => startRound({ rematch: false }), sig);
  on($('play-again'), 'click', () => startRound({ rematch: true }), sig);
  on($('initials'), 'click', (e) => {
    const p = app.pending; if (!p || p.saved) return;
    const wheel = e.target.closest('.wheel');
    if (wheel) {
      const i = Number(wheel.dataset.i);
      if (e.target.closest('.up')) p.letters[i] = (p.letters[i] + 1) % 26;
      else if (e.target.closest('.down')) p.letters[i] = (p.letters[i] + 25) % 26;
      else if (e.target.closest('.letter')) p.letters[i] = (p.letters[i] + 1) % 26;
      refreshLetters();
    }
  }, sig);
  on($('initials-ok'), 'click', submitInitials, sig);
  on($('initials'), 'wheel', (e) => {
    const p = app.pending, wheel = e.target.closest('.wheel'); if (!p || p.saved || !wheel) return;
    e.preventDefault(); const i = Number(wheel.dataset.i); p.letters[i] = (p.letters[i] + (e.deltaY > 0 ? 25 : 1)) % 26; refreshLetters();
  }, sig, { passive: false });
  for (const t of ['mousemove', 'mousedown', 'keydown', 'wheel']) on(document, t, armResultsTimer, sig, { passive: true });
  startIdle();
  if (TEST) {
    window.__vega = {
      version: shownVersion(), // the version the player sees, so QA compares it with CHANGELOG.md
      perf: app.perf,
      get listeners() { return app.listeners; },
      get audio() { const r = app.round || app.last; return { state: app.audio ? app.audio.ctx.state : 'none', active: r ? r.sources.size : 0 }; },
      p95() { const a = app.perf.slice().sort((x, y) => x - y); return a.length ? a[Math.floor(a.length * 0.95)] : 0; },
      state() {
        const r = app.round || app.last, g = r ? r.game : {};
        return JSON.parse(JSON.stringify({ ...g, screen: app.screen, lang: app.lang, layers: layerOffsets(g.heading ?? 180, view.w), nebula: -((g.heading ?? 180) - 180) * 0.08 * ppd(view.w), view: { w: view.w, h: view.h } }));
      },
      /** Read-only deep copy of the HUD model recorded for the last drawn frame (null before the first round), so QA validates what was actually drawn. */
      hud() { return app.hud ? JSON.parse(JSON.stringify(app.hud)) : null; },
      project(id) {
        const r = app.round; if (!r) return null;
        const g = r.game, e = g.entities.find((o) => o.id === id); if (!e) return null;
        const rect = canvas.getBoundingClientRect(), p = entityScreen(e, g);
        const mxN = clamp((e.az - g.fx.drift - 180) / 180 + 0.5, 0, 1), yPx = clamp(projectEl(e.el, view.h, view.w), 0, view.h);
        return { id, kind: e.kind, az: e.az, el: e.el, rangeM: e.rangeM, tti: e.tti, x: rect.left + mxN * rect.width, y: rect.top + yPx * rect.height / view.h, sx: p.x, sy: p.y, visible: p.visible };
      }
    };
  }
}
init();
