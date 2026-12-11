// 100 SECONDS TO VEGA - pure simulation. No DOM, Date, Math.random or storage.
export const VERSION = 'v1.02 dic11';
export const DT = 1 / 60;
export const FOV_DEG = 60;
export const WAKE_S = 10;
export const MANUAL_S = 100;
export const TOTAL_S = 110;
export const KM_PER_S = 10000;
export const MAX_RANGE_M = 1500;
export const DIRECT_HIT = 35;
export const CELL_MAX = 20; // laser cell capacity, in shots
export const CELL_DRAIN = 1; // cell units consumed per shot (a miss costs the same)
export const RELOAD_S = 3;
export const SHIELD_RESET_S = 5;
export const SHIELD_RANGE_M = 200; // a missile is shield-eligible only at or inside this current range
export const SHOT_INTERVAL_S = 0.1; // minimum time between two laser shots (also the beam flash length)
export const LASER_SHOT_DAMAGE = 1; // whole hit points removed by one shot that lands
export const LASER_DPS = LASER_SHOT_DAMAGE / SHOT_INTERVAL_S; // legacy export: maximum sustained damage per second
export const CONE_DEG = 5.5;
export const SKIP_FROM_S = 2;
export const TOP_N = 10;
export const RANK_THRESHOLDS = { S: 6000, A: 4000, B: 2000 };
const EPS = 1e-9;
const RAD = Math.PI / 180;

/** Clamp v into [a, b]. */
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Advance the seeded mulberry32 generator stored in s.rng and return a float in [0,1). Keeps the simulation deterministic. */
function rand(s) {
  s.rng = (s.rng + 0x6D2B79F5) | 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
/** Standalone seeded RNG closure, used by the renderer for procedural art. */
export function mulberry32(seed) { const o = { rng: seed | 0 }; return () => rand(o); }

export const STR = {
  en: {
    title: '100 SECONDS TO VEGA', tagline: 'Hold the line until Faro Vega.', start: 'START', record: 'RECORD #1', noRecord: 'No record yet',
    controls: 'Mouse: aim and turn (90°-270°) · Left click: LASER shot (20 per cell) · Right click: SHIELD (missiles within 200 m)',
    radio0: 'Wake up! The gunner is down. The AI has ten seconds left... watch how it fires!',
    radio10: 'Your turn! Hold 100 seconds to Faro Vega! Laser far, shield in red!',
    radio90: 'Faro Vega in sight! Twenty more seconds until the allied field!',
    radio: 'RADIO', stability: 'STABILITY', shieldAbs: 'SHIELD ABS', cell: 'LASER CELL', reload: 'RELOAD', hostiles: 'HOSTILES', time: 'TIME', distance: 'DISTANCE',
    rear: 'REAR VISOR', vega: 'FARO VEGA', field: 'ALLIED FIELD', hdg: 'HDG', radar: 'REAR RADAR', laser: 'LASER', shield: 'SHIELD', critical: 'STABILITY CRITICAL',
    demoLeft: 'LEFT CLICK: LASER', demoRight: 'RIGHT CLICK: SHIELD', ai: 'AI GUNNER FIRING', skip: 'SKIP', skipHint: 'SPACE / ENTER: skip',
    phases: { wake: 'WAKE-UP', adapt: 'ADAPTATION', pressure: 'PRESSURE', chase: 'FINAL CHASE', vega: 'VEGA' },
    win: 'VEGA REACHED', lose: 'BLACK BOX', rank: 'RANK', base: 'Combat score', stabBonus: 'Stability x10', clearBonus: 'Clear sweep (seconds x25)', total: 'TOTAL',
    lastDamage: 'Last damage', tip: 'Advice', damageAmount: 'Damage', atTime: 'at', initials: 'ENTER YOUR INITIALS', playAgain: 'PLAY AGAIN', top10: 'TOP 10', language: 'Language',
    src: { directHit: 'Missile direct hit', laserRed: 'Missile detonated by your laser at close range', shieldRed: 'Shield burst leak' },
    tips: {
      directHit: 'Missiles that reach you hit for 35. Watch the edge arrows and the radar, and shoot early.',
      laserRed: 'Never laser a missile at 200 m or less: it detonates on you. Laser it beyond 200 m or use the shield inside 200 m.',
      shieldRed: 'After two shields the absorption drops. Wait 5 s between shields to recover it.'
    }
  },
  es: {
    title: '100 SEGUNDOS A VEGA', tagline: 'Aguanta hasta Faro Vega.', start: 'INICIAR', record: 'RÉCORD #1', noRecord: 'Sin récord',
    controls: 'Ratón: apuntar y girar (90°-270°) · Clic izquierdo: disparo LÁSER (20 por celda) · Clic derecho: ESCUDO (misiles a 200 m o menos)',
    radio0: '¡Despierta! El artillero cayó. La IA aguanta 10 segundos... ¡mira cómo dispara!',
    radio10: '¡Es toda tuya! ¡Aguanta 100 segundos hasta Faro Vega! Láser de lejos, escudo en rojo.',
    radio90: '¡Faro Vega a la vista! ¡20 segundos más y entramos en su campo aliado!',
    radio: 'RADIO', stability: 'ESTABILIDAD', shieldAbs: 'ABS. ESCUDO', cell: 'CELDA LÁSER', reload: 'RECARGA', hostiles: 'HOSTILES', time: 'TIEMPO', distance: 'DISTANCIA',
    rear: 'VISOR TRASERO', vega: 'FARO VEGA', field: 'CAMPO ALIADO', hdg: 'RUM', radar: 'RADAR TRASERO', laser: 'LÁSER', shield: 'ESCUDO', critical: 'ESTABILIDAD CRÍTICA',
    demoLeft: 'CLIC IZQ: LÁSER', demoRight: 'CLIC DER: ESCUDO', ai: 'LA IA DISPARA', skip: 'SALTAR', skipHint: 'ESPACIO / ENTER: saltar',
    phases: { wake: 'DESPERTAR', adapt: 'ADAPTACIÓN', pressure: 'PRESIÓN', chase: 'PERSECUCIÓN', vega: 'VEGA' },
    win: 'VEGA ALCANZADA', lose: 'CAJA NEGRA', rank: 'RANGO', base: 'Puntos de combate', stabBonus: 'Estabilidad x10', clearBonus: 'Barrido total (segundos x25)', total: 'TOTAL',
    lastDamage: 'Último daño', tip: 'Consejo', damageAmount: 'Daño', atTime: 'en', initials: 'INTRODUCE TUS INICIALES', playAgain: 'JUGAR OTRA VEZ', top10: 'TOP 10', language: 'Idioma',
    src: { directHit: 'Impacto directo de misil', laserRed: 'Misil detonado por tu láser a corta distancia', shieldRed: 'Fuga de explosión del escudo' },
    tips: {
      directHit: 'Los misiles que llegan hacen 35 de daño. Vigila las flechas de borde y el radar, y dispara pronto.',
      laserRed: 'Nunca dispares el láser a un misil a 200 m o menos: te explota encima. Láser a más de 200 m o escudo dentro de 200 m.',
      shieldRed: 'Tras dos escudos baja la absorción. Espera 5 s entre escudos para recuperarla.'
    }
  }
};

export const RADIO = [
  { key: 'radio0', t: 0 },
  { key: 'radio10', t: 10 },
  { key: 'radio90', t: 90 }
];

/** Wave table row: spawn time, spawn subtype, azimuth, starting range and closing speed. */
const W = (t, kind, az, rangeM, speed) => ({ t, kind, az, rangeM, speed });
export const WAVES = [
  // adaptation 10-40
  W(13, 'safe', 185, 900, 120), W(17, 'safe', 150, 950, 120), W(21, 'red', 210, 1000, 130), W(25, 'safe', 235, 950, 125),
  W(28, 'safe', 130, 900, 130), W(32, 'red', 170, 1050, 135), W(36, 'safe', 200, 950, 140), W(38.5, 'safe', 160, 950, 140),
  // pressure 40-80
  W(41, 'red', 140, 1050, 155), W(44, 'safe', 230, 950, 150), W(45, 'safe', 190, 950, 155), W(49, 'fighter', 215, 1400, 90),
  W(52, 'red', 165, 1000, 165), W(56, 'safe', 120, 950, 165), W(58, 'safe', 250, 950, 165), W(62, 'red', 195, 1100, 170),
  W(65, 'fighter', 145, 1400, 90), W(68, 'safe', 180, 950, 175), W(70, 'red', 240, 1050, 175), W(73, 'safe', 110, 950, 175),
  W(76, 'safe', 205, 950, 180), W(78, 'red', 155, 1100, 180),
  // final chase 80-110
  W(81, 'safe', 175, 950, 190), W(83, 'red', 225, 1050, 195), W(85, 'safe', 135, 950, 195), W(86, 'safe', 255, 950, 200),
  W(89, 'red', 190, 1100, 200), W(91, 'fighter', 185, 1400, 100), W(93, 'safe', 150, 950, 210), W(95, 'red', 130, 1100, 210),
  W(97, 'safe', 230, 950, 210), W(99, 'safe', 170, 950, 220), W(101, 'red', 205, 1100, 220)
];

// ---------- pure helpers ----------
/** Map normalised mouse X to a heading clamped to 90..270 (centre 180): the 180-degree rear camera. */
export function headingFromMouse(mx, w = 1) { return clamp(180 + (mx / w - 0.5) * 180, 90, 270); }
/** Shield absorption (%) for the n-th use inside the reset window: pairs of uses, -5 per pair, floor 50. */
export function absorptionFor(uses) { const n = Math.max(1, Math.floor(uses)); return Math.min(100, Math.max(50, 100 - 5 * Math.floor((n - 1) / 2))); }
/** Damage leaked by a missile explosion at distM given shield absorption; falls off linearly and is 0 from 250 m. */
export function redExplosionDamage(absorption, distM) { return Math.max(0, (100 - absorption) * (1 - 0.004 * distM)); }
/** Distance zone shared by HUD, radar and arrows: green > 350 m, yellow (200, 350], red <= 200 m. */
export function laserColor(distM) { return distM > 350 ? 'green' : distM > 200 ? 'yellow' : 'red'; }
/** Shield kill score: base 150 plus up to 150 for closeness inside 200 m. */
export function shieldScore(distM) { return 150 + Math.min(150, Math.max(0, 200 - distM)); }
/**
 * Laser kill score of a missile, classified by its distance at the kill and independent of spawn subtype.
 * At 200 m or less (the red zone) the brief awards 0 points; beyond 200 m a missile is safe and awards 100.
 */
export function laserScore(distM) { return distM <= SHIELD_RANGE_M ? 0 : 100; }
/** True for live missiles (any spawn subtype except fighters). */
export function isMissile(e) { return e.kind === 'safe' || e.kind === 'red'; }
/** Shield eligibility: a live, non-demo missile at current range <= SHIELD_RANGE_M, whatever its spawn subtype. */
export function shieldEligible(e) { return isMissile(e) && !e.demo && !e.dead && e.rangeM <= SHIELD_RANGE_M; }
/** Letter rank for a final score. */
export function rankFor(score) { return score >= RANK_THRESHOLDS.S ? 'S' : score >= RANK_THRESHOLDS.A ? 'A' : score >= RANK_THRESHOLDS.B ? 'B' : 'C'; }
/** Remaining distance to Faro Vega in km from remaining seconds. */
export function distanceKm(remainingSec) { return Math.max(0, Math.round(remainingSec * KM_PER_S)); }
/** Match phase for total time T. */
export function phaseAt(T) { return T >= TOTAL_S - EPS ? 'vega' : T >= 80 - EPS ? 'chase' : T >= 40 - EPS ? 'pressure' : T >= WAKE_S - EPS ? 'adapt' : 'wake'; }
/** Focal length in pixels for a viewport width and the 60 degree horizontal FOV. */
export function focalPx(width) { return (width / 2) / Math.tan(FOV_DEG / 2 * RAD); }
/** Project an azimuth to screen X for the given heading; visible when inside the FOV. */
export function projectAzimuth(az, heading, width) {
  const d = az - heading;
  return { x: width / 2 + Math.tan(d * RAD) * focalPx(width), visible: Math.abs(d) < FOV_DEG / 2, delta: d };
}
/** Project an elevation angle to screen Y. */
export function projectEl(el, height, width) { return height / 2 - Math.tan(el * RAD) * focalPx(width); }
/** Insert an entry in a descending Top-N list without mutating the input. */
export function insertScore(list, entry) {
  const out = (list || []).slice();
  let i = out.findIndex((e) => entry.score > e.score);
  if (i < 0) i = out.length;
  out.splice(i, 0, entry);
  return out.slice(0, TOP_N);
}

// ---------- state ----------
/** Create a fresh round state (all timers, score, cell and shield reset). */
export function createGame({ seed = 1, lang = 'en', rematch = false } = {}) {
  return {
    version: VERSION, seed, lang, rematch: !!rematch, rng: (seed | 0) ^ 0x5bd1e995,
    tick: 0, T: 0, phase: 'wake', status: 'playing',
    stability: 100, score: 0, kills: { safe: 0, red: 0, fighter: 0 },
    baseHeading: 180, heading: 180, elAim: 0, focus: 0,
    remaining: MANUAL_S, distanceKm: MANUAL_S * KM_PER_S,
    entities: [], nextId: 1, spawnIdx: 0, hostiles: 0,
    cell: CELL_MAX, reload: 0, shotCd: 0, beam: null,
    laser: { on: false, targetId: null, color: null, dist: null },
    aim: { targetId: null, dist: null },
    shield: { uses: 0, lastUse: null, targetId: null, next: 100, activeUntil: 0, hit: null, resetIn: 0 },
    fx: { hit: 0, severity: 0, drift: 0, shake: 0, blur: 0 },
    demo: { stage: 0, click: null, clickUntil: 0, aId: null, bId: null },
    radioFired: { radio0: false, radio10: false, radio90: false }, skipped: false,
    lastDamage: null, result: null, events: []
  };
}

/** Spawn an entity (missile or fighter) and emit its spawn event. Fighters get a hold range, sway and launch schedule. */
function addEntity(s, ev, o) {
  const e = {
    id: s.nextId++, kind: o.kind, az: o.az, az0: o.az, el: o.el, rangeM: o.rangeM, speed: o.speed,
    hp: o.kind === 'fighter' ? 4 : 1, born: s.T, demo: !!o.demo, dead: false,
    tti: o.kind === 'fighter' ? null : o.rangeM / o.speed
  };
  if (o.kind === 'fighter') {
    e.hold = 750; e.amp = (8 + rand(s) * 8) * (rand(s) < 0.5 ? -1 : 1); e.t0 = s.T;
    e.nextLaunch = s.T + 2.5; e.launches = 8; e.launchN = 0;
  }
  s.entities.push(e);
  ev.push({ type: 'spawn', id: e.id, kind: e.kind, az: e.az, el: e.el, rangeM: e.rangeM, speed: e.speed, demo: e.demo });
  return e;
}
/** Random launch elevation in degrees. */
const randEl = (s) => -5 + rand(s) * 13;

/** Apply stability damage, record it for the Black Box and add the screen-hit effect. */
function applyDamage(s, amount, source, ev) {
  if (!(amount > 0)) return;
  s.stability = Math.max(0, s.stability - amount);
  s.lastDamage = { source, amount, T: s.T };
  s.fx.hit = Math.min(1, s.fx.hit + amount / DIRECT_HIT);
  ev.push({ type: 'damage', source, amount, stability: s.stability });
}

/** Emit an explosion event with who caused it, the absorption and the damage leaked. */
function explodeEvent(s, ev, e, by, absorption, damage) {
  ev.push({ type: 'explode', id: e.id, kind: e.kind, az: e.az, el: e.el, rangeM: e.rangeM, by, absorption, damage, demo: e.demo });
}

/** Closest live non-demo entity inside the laser cone around the aim point, or null. */
function pickTarget(s) {
  let best = null, bd = CONE_DEG;
  for (const e of s.entities) {
    if (e.demo || e.dead) continue;
    const d = Math.hypot(e.az - s.heading, e.el - s.elAim);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

/**
 * Resolve a laser kill. Fighters give +500. A missile is classified by its actual range at the kill,
 * not by its spawn subtype: at SHIELD_RANGE_M (200 m) or less it gives 0 points and its explosion leaks
 * redExplosionDamage(0, range) to the player; beyond 200 m it gives laserScore() (100) and the explosion
 * does no damage to the player.
 */
function killByLaser(s, e, ev) {
  e.dead = true;
  if (e.kind === 'fighter') { s.score += 500; s.kills.fighter++; explodeEvent(s, ev, e, 'laser', 100, 0); return; }
  const dist = Math.max(0, e.rangeM);
  const close = dist <= SHIELD_RANGE_M;
  const dmg = close ? redExplosionDamage(0, dist) : 0;
  s.score += laserScore(dist);
  s.kills[e.kind]++;
  explodeEvent(s, ev, e, 'laser', dmg > 0 ? 0 : 100, dmg);
  applyDamage(s, dmg, 'laserRed', ev);
}

/**
 * Fire one discrete laser shot: costs one cell unit even on a miss, starts the shot cooldown,
 * deals LASER_SHOT_DAMAGE to the aimed target and, when the cell empties, arms the automatic reload
 * at exactly RELOAD_S at the instant of the shot. The 3 s therefore start at the last shot of the cell:
 * step() counts the reload down from the next tick, in parallel with the 0.1 s cooldown.
 */
function fireShot(s, aimT, ev) {
  s.cell = Math.max(0, s.cell - CELL_DRAIN);
  s.shotCd = SHOT_INTERVAL_S;
  const beam = { T: s.T, targetId: aimT ? aimT.id : null, color: aimT ? laserColor(aimT.rangeM) : null, dist: aimT ? aimT.rangeM : null };
  s.beam = beam;
  s.laser = { on: true, targetId: beam.targetId, color: beam.color, dist: beam.dist };
  ev.push({ type: 'laserShot', hit: !!aimT, id: beam.targetId, cell: s.cell });
  if (aimT) {
    aimT.hp -= LASER_SHOT_DAMAGE;
    const kill = aimT.hp <= 0;
    ev.push({ type: 'laserHit', id: aimT.id, kind: aimT.kind, rangeM: aimT.rangeM, az: aimT.az, el: aimT.el, kill });
    if (kill) killByLaser(s, aimT, ev);
  }
  if (s.cell <= EPS) { s.cell = 0; s.reload = RELOAD_S; }
}

/** Scripted AI-gunner demo during the wake-up phase: shows both clicks without any damage to the player. */
function demoScript(s, ev) {
  const d = s.demo, T = s.T;
  d.click = T < d.clickUntil ? d.click : null;
  if (d.stage === 0 && T >= 2.5) { d.aId = addEntity(s, ev, { kind: 'safe', az: 170, el: 2, rangeM: 700, speed: 110, demo: true }).id; d.stage = 1; }
  else if (d.stage === 1 && T >= 3.7) { d.click = 'left'; d.clickUntil = 4.6; d.stage = 2; }
  else if (d.stage === 2) {
    const a = s.entities.find((e) => e.id === d.aId);
    if (a && !a.dead) { s.laser = { on: true, targetId: a.id, color: laserColor(a.rangeM), dist: a.rangeM, demo: true }; }
    if (T >= 4.4 && a) { a.dead = true; explodeEvent(s, ev, a, 'demo', 100, 0); ev.push({ type: 'laserHit', id: a.id, kind: a.kind, rangeM: a.rangeM, az: a.az, el: a.el, kill: true, demo: true }); d.stage = 3; }
  } else if (d.stage === 3 && T >= 5.4) { d.bId = addEntity(s, ev, { kind: 'red', az: 195, el: 3, rangeM: 420, speed: 120, demo: true }).id; d.stage = 4; }
  else if (d.stage === 4 && T >= 7.4) {
    const b = s.entities.find((e) => e.id === d.bId);
    d.click = 'right'; d.clickUntil = 8.3; d.stage = 5;
    if (b) {
      b.dead = true; s.shield.activeUntil = T + 0.5; s.shield.hit = { az: b.az, el: b.el, rangeM: b.rangeM };
      ev.push({ type: 'shieldBlock', id: b.id, az: b.az, el: b.el, rangeM: b.rangeM, absorption: 100, damage: 0, score: 0, uses: 0, demo: true });
      explodeEvent(s, ev, b, 'demo', 100, 0);
    }
  }
}

/** End the round as a win: adds stability and clear-sweep bonuses and computes the rank. */
function finish(s, ev, cleared) {
  const remaining = Math.max(0, TOTAL_S - s.T);
  const base = s.score;
  const stabilityBonus = Math.round(s.stability * 10);
  const clearBonus = cleared ? Math.floor(remaining + EPS) * 25 : 0;
  const total = base + stabilityBonus + clearBonus;
  s.score = total;
  s.status = 'won';
  s.result = { base, stabilityBonus, clearBonus, total, rank: rankFor(total), cleared, remaining };
  ev.push({ type: 'win', result: s.result });
}

/**
 * Advance the simulation one fixed tick. Input: mx/my (0..1 pointer), fire (button held),
 * firePress (a click edge, so a tap shorter than one frame still fires), shieldPress, skip, aspect.
 * Order: camera and fx, phases and radio, spawns, movement, laser, shield, direct hits, win/loss.
 * Laser timing: the shot cooldown and the reload countdown run in parallel. The 20th shot arms the
 * reload at RELOAD_S; every following tick decrements both timers. When the reload reaches 0 the cell
 * is refilled and a held button may fire in that same tick, so the 21st shot comes exactly RELOAD_S
 * (180 ticks at DT) after the 20th. No shot can fire while the reload is running.
 * Returns the events produced by this tick.
 */
export function step(s, input = {}, dt = DT) {
  const ev = (s.events = []);
  if (s.status !== 'playing') return ev;
  s.tick++; s.T += dt;
  if (s.phase === 'wake' && s.rematch && input.skip && s.T >= SKIP_FROM_S - EPS) { s.T = WAKE_S; s.skipped = true; }
  const T = s.T;
  const fx = s.fx;
  fx.hit *= Math.exp(-dt / 2.2); if (fx.hit < 0.003) fx.hit = 0;
  fx.severity = (100 - s.stability) / 100;
  fx.drift = fx.hit > 0 ? Math.sin(T * 2.1) * (2 + 8 * fx.severity) * fx.hit : 0;
  fx.shake = fx.hit * (2 + 14 * fx.severity);
  fx.blur = fx.hit * (0.5 + 5 * fx.severity);
  const base = typeof input.heading === 'number' ? clamp(input.heading, 90, 270) : headingFromMouse(input.mx ?? 0.5, input.w || 1);
  s.baseHeading = base;
  s.heading = clamp(base + fx.drift, 90, 270);
  const aspect = input.aspect || 16 / 9;
  s.elAim = Math.atan((0.5 - (input.my ?? 0.5)) * 2 * Math.tan(FOV_DEG / 2 * RAD) / aspect) / RAD;
  const f = clamp(T / WAKE_S, 0, 1);
  s.focus = T >= WAKE_S - EPS ? 1 : f * f * (3 - 2 * f);
  s.remaining = Math.max(0, TOTAL_S - Math.max(T, WAKE_S));
  s.distanceKm = distanceKm(s.remaining);

  const ph = phaseAt(T);
  if (ph !== s.phase) {
    if (s.phase === 'wake') { s.entities = s.entities.filter((e) => !e.demo); s.demo.click = null; }
    s.phase = ph; ev.push({ type: 'phase', name: ph, T });
  }
  for (const r of RADIO) {
    if (!s.radioFired[r.key] && T >= r.t - EPS) { s.radioFired[r.key] = true; ev.push({ type: 'radio', key: r.key, at: r.t, T, text: STR[s.lang][r.key] }); }
  }
  s.laser = { on: false, targetId: null, color: null, dist: null };
  // A shot keeps its beam visible for one shot interval so a held button shows a continuous beam.
  if (s.beam && T - s.beam.T < SHOT_INTERVAL_S - EPS) s.laser = { on: true, targetId: s.beam.targetId, color: s.beam.color, dist: s.beam.dist };
  const live = s.phase !== 'wake';
  if (!live) demoScript(s, ev);

  while (live && s.spawnIdx < WAVES.length && WAVES[s.spawnIdx].t <= T + EPS) {
    const w = WAVES[s.spawnIdx++];
    addEntity(s, ev, { kind: w.kind, az: w.az, el: randEl(s), rangeM: w.rangeM, speed: w.speed });
  }

  const n = s.entities.length;
  for (let i = 0; i < n; i++) {
    const e = s.entities[i];
    if (e.dead) continue;
    if (e.kind === 'fighter') {
      if (e.rangeM > e.hold) e.rangeM = Math.max(e.hold, e.rangeM - e.speed * dt);
      e.az = clamp(e.az0 + e.amp * Math.sin((T - e.t0) * 0.45), 95, 265);
      if (T >= e.nextLaunch && e.launches > 0) {
        e.launches--; e.nextLaunch += 5;
        const kind = e.launchN++ % 2 ? 'red' : 'safe';
        addEntity(s, ev, { kind, az: clamp(e.az + (rand(s) - 0.5) * 6, 92, 268), el: e.el, rangeM: Math.min(e.rangeM, 800), speed: 150 + (s.phase === 'chase' ? 25 : 0) });
      }
    } else {
      e.rangeM -= e.speed * dt;
      e.tti = Math.max(0, e.rangeM) / e.speed;
    }
  }

  if (live) {
    const aimT = pickTarget(s);
    s.aim = { targetId: aimT ? aimT.id : null, dist: aimT ? aimT.rangeM : null };
    // laser: discrete shots; the shot cooldown and the 3 s reload both count down every tick
    s.shotCd = Math.max(0, s.shotCd - dt);
    if (s.reload > 0) {
      s.reload -= dt;
      if (s.reload <= EPS) { s.reload = 0; s.cell = CELL_MAX; }
    }
    // independent check: a held button fires on the same tick the reload ends and the cell refills
    if (s.reload <= 0 && (input.fire || input.firePress) && s.cell >= CELL_DRAIN - EPS && s.shotCd <= EPS) {
      fireShot(s, aimT, ev);
    }
    // shield: the eligible missile (range <= SHIELD_RANGE_M, any subtype) with the lowest time to impact
    const sh = s.shield;
    if (sh.uses > 0 && sh.lastUse !== null && T - sh.lastUse >= SHIELD_RESET_S - EPS) sh.uses = 0;
    let cand = null;
    for (const e of s.entities) { if (shieldEligible(e) && (!cand || e.tti < cand.tti)) cand = e; }
    sh.targetId = cand ? cand.id : null;
    // with no eligible missile the press is ignored: no charge is used and no fatigue is added
    if (input.shieldPress && cand) {
      sh.uses++; sh.lastUse = T;
      const abs = absorptionFor(sh.uses);
      const dmg = redExplosionDamage(abs, cand.rangeM);
      const pts = shieldScore(cand.rangeM);
      s.score += pts; s.kills[cand.kind]++; cand.dead = true;
      sh.activeUntil = T + 0.5; sh.hit = { az: cand.az, el: cand.el, rangeM: cand.rangeM };
      ev.push({ type: 'shieldBlock', id: cand.id, az: cand.az, el: cand.el, rangeM: cand.rangeM, absorption: abs, damage: dmg, score: pts, uses: sh.uses });
      explodeEvent(s, ev, cand, 'shield', abs, dmg);
      applyDamage(s, dmg, 'shieldRed', ev);
    }
    sh.next = absorptionFor(sh.uses + 1);
    sh.resetIn = sh.uses > 0 && sh.lastUse !== null ? Math.max(0, SHIELD_RESET_S - (T - sh.lastUse)) : 0;
    // direct hits
    for (const e of s.entities) {
      if (e.dead || e.demo || e.kind === 'fighter') continue;
      if (e.rangeM <= 0) {
        e.dead = true;
        ev.push({ type: 'directHit', id: e.id, kind: e.kind, az: e.az, el: e.el, amount: DIRECT_HIT });
        applyDamage(s, DIRECT_HIT, 'directHit', ev);
      }
    }
  } else {
    s.shield.next = 100;
  }

  s.entities = s.entities.filter((e) => !e.dead);
  s.hostiles = s.entities.reduce((a, e) => a + (e.demo ? 0 : 1), 0);

  if (s.stability <= 0) {
    s.status = 'lost';
    ev.push({ type: 'loss', lastDamage: s.lastDamage, tip: STR[s.lang].tips[s.lastDamage ? s.lastDamage.source : 'directHit'] });
    return ev;
  }
  const arrived = T >= TOTAL_S - EPS;
  const cleared = live && s.spawnIdx >= WAVES.length && s.hostiles === 0;
  if (arrived || cleared) finish(s, ev, cleared);
  return ev;
}
