// BLOOM GUARD — original garden lane-defense game.
// Defend 4 garden beds (lanes) x 7 columns from aphids, beetles and slugs.
// Plant sunflowers for sun, bloom-shooters to fire pollen, wall-nuts to block.
// Water crops with the watering can so they grow: seed -> sprout -> bloom -> mature.
// Harvest mature crops into the harvest inventory. Survive waves; a Giant Beetle
// boss arrives every 5th wave. Season calendar advances Spring -> Summer -> Autumn.
'use strict';
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 960, H = 540;
const COLS = 7, ROWS = 4;
const GRID_X = 118, GRID_Y = 108, CELL_W = 96, CELL_H = 76;
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot') || '';
const seedParam = parseInt(params.get('seed') || '1', 10) || 1;
let rngState = seedParam * 2654435761 % 2147483647;
function seededRandom() { rngState = (rngState * 48271) % 2147483647; return rngState / 2147483647; }
function rand(a, b) { return a + seededRandom() * (b - a); }

// ---------- Audio: synthesized WebAudio, no files ----------
let audioCtx = null;
function ensureAudio() { if (!audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audioCtx = null; } } }
function playTone(freq, dur, type, vol, slide) {
  if (!audioCtx) return;
  const t = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(vol || 0.08, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + dur);
}
function soundPlant() { playTone(320, 0.12, 'triangle', 0.09, 520); }
function soundWater() { playTone(700, 0.18, 'sine', 0.06, 240); }
function soundShoot() { playTone(880, 0.07, 'square', 0.03, 660); }
function soundHit() { playTone(180, 0.08, 'sawtooth', 0.05, 90); }
function soundHarvest() { playTone(523, 0.1, 'triangle', 0.09); setTimeout(() => playTone(784, 0.14, 'triangle', 0.09), 70); }
function soundSun() { playTone(1046, 0.12, 'sine', 0.07, 1318); }
function soundBoss() { playTone(98, 0.5, 'sawtooth', 0.12, 65); }
function soundPowerup() { playTone(659, 0.1, 'triangle', 0.1); setTimeout(() => playTone(988, 0.16, 'triangle', 0.1), 80); }
// Power-ups: Golden Can waters a whole row, Compost boosts growth, Sun Drop gives sun.
function spawnPowerup(x, y) {
  const kinds = ['golden-can', 'compost', 'sun-drop'];
  state.powerups.push({ x, y, kind: kinds[Math.floor(seededRandom() * kinds.length)], t: 0, life: 9 });
}
function applyPowerup(power) {
  soundPowerup();
  if (power.kind === 'sun-drop') { state.sun += 50; addFloater(power.x, power.y - 20, 'POWER-UP +50 SUN', '#ffdf4d'); }
  if (power.kind === 'compost') { state.compost += 3; for (const p of state.plants) { p.growth = Math.min(100, p.growth + 22); p.water = Math.min(100, p.water + 20); updateCropStage(p); } addFloater(power.x, power.y - 20, 'COMPOST! ALL CROPS GROW', '#b6ff7a'); }
  if (power.kind === 'golden-can') { state.goldenCanT = 12; addFloater(power.x, power.y - 20, 'GOLDEN CAN! WATER x2 GROWTH', '#ffe45e'); }
}
function drawPowerup(power) {
  const bob = Math.sin(state.time * 4 + power.x) * 4;
  ctx.fillStyle = power.kind === 'sun-drop' ? '#ffdf4d' : power.kind === 'compost' ? '#7a5230' : '#ffd700';
  ctx.beginPath(); ctx.arc(power.x, power.y + bob, 15, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#17351f'; ctx.font = 'bold 11px Verdana'; ctx.textAlign = 'center';
  ctx.fillText(power.kind === 'sun-drop' ? 'SUN' : power.kind === 'compost' ? 'COM' : 'GOLD', power.x, power.y + bob + 4);
}
function soundGameOver() { playTone(392, 0.25, 'triangle', 0.1); setTimeout(() => playTone(262, 0.4, 'triangle', 0.1), 180); }

// ---------- Game state ----------
const PLANT_TYPES = {
  sunflower: { name: 'Sunflower', cost: 50, hp: 90, color: '#f7c948', role: 'Makes +25 sun' },
  shooter: { name: 'Bloom Shooter', cost: 100, hp: 110, color: '#e85d9e', role: 'Fires pollen peas' },
  wallnut: { name: 'Wall-Nut', cost: 50, hp: 340, color: '#a9743f', role: 'Tough blocker' },
  tomato: { name: 'Tomato Crop', cost: 75, hp: 100, color: '#e23b2e', role: 'Harvest for +40' }
};
const PEST_TYPES = {
  aphid: { name: 'Aphid', hp: 55, speed: 26, dmg: 9, score: 10, color: '#5aa832', size: 15 },
  beetle: { name: 'Beetle', hp: 150, speed: 17, dmg: 14, score: 25, color: '#4a2f6b', size: 20 },
  slug: { name: 'Slug', hp: 230, speed: 11, dmg: 11, score: 35, color: '#c9a227', size: 22 },
  boss: { name: 'GIANT BEETLE BOSS', hp: 1500, speed: 7, dmg: 30, score: 300, color: '#2b153f', size: 52 }
};
let state = null;
function createGameState() {
  return {
    screen: 'title', sun: 175, score: 0, lives: 10, wave: 1, day: 1,
    season: 'SPRING', seasonDay: 1, time: 0, spawnTimer: 2.5, sunTimer: 3,
    waveKills: 0, waveTarget: 6, selected: 'shooter', tool: 'plant',
    plants: [], pests: [], shots: [], suns: [], particles: [], floaters: [],
    harvest: { tomato: 0, sunflowerSeeds: 0, pollenPods: 0 }, seedsUsed: 0,
    bossActive: false, bossRef: null, shake: 0, message: '', messageT: 0,
    powerups: [], goldenCanT: 0, compost: 0, bossPhase: 1
  };
}
function seasonForWave(wave) { return wave <= 4 ? 'SPRING' : wave <= 9 ? 'SUMMER' : 'AUTUMN'; }
function cellCenter(col, row) { return { x: GRID_X + col * CELL_W + CELL_W / 2, y: GRID_Y + row * CELL_H + CELL_H / 2 }; }
function plantAt(col, row) { return state.plants.find(p => p.col === col && p.row === row); }
function addParticles(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) state.particles.push({ x, y, vx: rand(-speed, speed), vy: rand(-speed, speed * 0.6), life: rand(0.3, 0.8), t: 0, color, r: rand(2, 5) });
}
function addFloater(x, y, text, color) { state.floaters.push({ x, y, text, color, t: 0, life: 1.1 }); }

// ---------- Planting, watering, harvesting ----------
function plantCrop(col, row, type) {
  const def = PLANT_TYPES[type]; if (!def || plantAt(col, row) || state.sun < def.cost) return false;
  state.sun -= def.cost; state.seedsUsed++;
  state.plants.push({ col, row, type, hp: def.hp, maxHp: def.hp, stage: 0, growth: 0, water: 40, fireT: rand(0.2, 0.9), sunT: rand(4, 7), age: 0 });
  const c = cellCenter(col, row); addParticles(c.x, c.y + 20, '#7a5230', 8, 60); soundPlant(); return true;
}
function waterPlantWithCan(plant) {
  plant.water = 100; plant.growth += state.goldenCanT > 0 ? 68 : 34; soundWater();
  const c = cellCenter(plant.col, plant.row);
  for (let i = 0; i < 10; i++) state.particles.push({ x: c.x + rand(-16, 16), y: c.y - 26, vx: rand(-12, 12), vy: rand(30, 70), life: 0.5, t: 0, color: '#3fa7e0', r: rand(2, 4) });
  updateCropStage(plant); addFloater(c.x, c.y - 34, 'WATERED +GROWTH', '#bfe8ff');
}
function updateCropStage(plant) {
  const next = plant.growth >= 100 ? 3 : plant.growth >= 62 ? 2 : plant.growth >= 28 ? 1 : 0;
  if (next > plant.stage) { plant.stage = next; const c = cellCenter(plant.col, plant.row); addParticles(c.x, c.y - 10, '#ffe45e', 10, 50); addFloater(c.x, c.y - 36, ['SEED', 'SPROUT!', 'BLOOM!', 'MATURE!'][next], '#fff27a'); }
}
function harvestMatureCrop(plant) {
  if (plant.stage < 3) { addFloater(cellCenter(plant.col, plant.row).x, cellCenter(plant.col, plant.row).y - 30, 'NOT RIPE — WATER IT', '#ffffff'); return; }
  state.plants = state.plants.filter(p => p !== plant);
  if (plant.type === 'tomato') { state.harvest.tomato++; state.sun += 40; state.score += 30; }
  else if (plant.type === 'sunflower') { state.harvest.sunflowerSeeds += 2; state.sun += 25; state.score += 15; }
  else { state.harvest.pollenPods++; state.score += 20; state.sun += 15; }
  const c = cellCenter(plant.col, plant.row); addParticles(c.x, c.y, '#ffdf4d', 14, 80); soundHarvest(); addFloater(c.x, c.y - 30, 'HARVESTED!', '#ffdf4d');
}
function spawnSunFromSky() { state.suns.push({ x: rand(GRID_X + 20, 920), y: -16, targetY: rand(130, 480), vy: 34, value: 25, fromSky: true, t: 0 }); }
function spawnPest(kind, row) {
  const def = PEST_TYPES[kind]; const r = row !== undefined ? row : Math.floor(rand(0, ROWS));
  const pest = { kind, row, x: 985, y: GRID_Y + r * CELL_H + CELL_H / 2, hp: def.hp, maxHp: def.hp, biteT: 0, wob: rand(0, 6) };
  state.pests.push(pest); return pest;
}
function startNextWave() {
  state.wave++; state.waveKills = 0; state.waveTarget = 6 + state.wave * 2;
  state.day++; state.seasonDay = ((state.day - 1) % 7) + 1; state.season = seasonForWave(state.wave);
  state.message = state.wave % 5 === 0 ? 'WAVE ' + state.wave + ' — BOSS WAVE!' : 'WAVE ' + state.wave + ' — ' + state.season + ' DAY ' + state.seasonDay;
  state.messageT = 2.6;
  if (state.wave % 5 === 0) { const b = spawnPest('boss', 1); b.y = GRID_Y + 1 * CELL_H + CELL_H; state.bossActive = true; state.bossRef = b; soundBoss(); }
}
function updateGame(dt) {
  if (state.screen !== 'play') return;
  state.time += dt; if (state.messageT > 0) state.messageT -= dt; if (state.shake > 0) state.shake -= dt * 3;
  state.sunTimer -= dt; if (state.sunTimer <= 0) { spawnSunFromSky(); state.sunTimer = rand(5, 8); }
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0 && state.waveKills + state.pests.length < state.waveTarget + 4) {
    const roll = seededRandom(); spawnPest(roll < 0.5 ? 'aphid' : roll < 0.8 ? 'beetle' : 'slug');
    state.spawnTimer = Math.max(0.9, 2.6 - state.wave * 0.14);
  }
  if (state.waveKills >= state.waveTarget && state.pests.length === 0 && !state.bossActive) startNextWave();
  if (state.goldenCanT > 0) state.goldenCanT -= dt;
  for (const pw of state.powerups) pw.t += dt;
  state.powerups = state.powerups.filter(pw => pw.t < pw.life);
  // Boss phases: at 66% and 33% HP the Giant Beetle speeds up and spawns aphid guards.
  if (state.bossActive && state.bossRef) {
    const frac = state.bossRef.hp / PEST_TYPES.boss.hp;
    const phase = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
    if (phase > state.bossPhase) { state.bossPhase = phase; state.bossRef.speed = 7 + phase * 2; spawnPest('aphid', 0); spawnPest('aphid', 3); state.message = 'BOSS PHASE ' + phase + ' — IT IS ANGRY!'; state.messageT = 1.8; soundBoss(); }
  }
  for (const s of state.suns) { s.t += dt; if (s.fromSky && s.y < s.targetY) s.y += s.vy * dt; }
  state.suns = state.suns.filter(s => s.t < 14);
  for (const p of state.plants) {
    p.age += dt; p.water = Math.max(0, p.water - dt * 1.6); p.growth = Math.min(100, p.growth + dt * (p.water > 25 ? 2.2 : 0.5)); updateCropStage(p);
    if (p.type === 'sunflower') { p.sunT -= dt; if (p.sunT <= 0) { p.sunT = 7; const c = cellCenter(p.col, p.row); state.suns.push({ x: c.x + 14, y: c.y - 18, targetY: c.y - 18, vy: 0, value: 25, fromSky: false, t: 0 }); } }
    if (p.type === 'shooter') {
      p.fireT -= dt;
      const target = state.pests.some(e => e.row === p.row && e.x > cellCenter(p.col, p.row).x);
      if (p.fireT <= 0 && target) { p.fireT = p.stage >= 2 ? 0.85 : 1.25; const c = cellCenter(p.col, p.row); state.shots.push({ x: c.x + 22, y: c.y - 8, row: p.row, vx: 330, dmg: p.stage >= 3 ? 30 : 20 }); soundShoot(); }
    }
  }
  for (const s of state.shots) s.x += s.vx * dt;
  for (const e of state.pests) {
    const def = PEST_TYPES[e.kind]; const blocker = state.plants.find(p => p.row === e.row && Math.abs(cellCenter(p.col, p.row).x - (e.x - def.size - 8)) < 26 && e.x - def.size < cellCenter(p.col, p.row).x + 30);
    if (blocker) { e.biteT -= dt; if (e.biteT <= 0) { e.biteT = 0.7; blocker.hp -= def.dmg; soundHit(); addParticles(cellCenter(blocker.col, blocker.row).x, e.y, '#8bc34a', 3, 40); if (blocker.hp <= 0) state.plants = state.plants.filter(p => p !== blocker); } }
    else e.x -= def.speed * dt;
    if (e.x < 92) { state.lives--; state.pests = state.pests.filter(p => p !== e); state.shake = 1; addFloater(70, e.y, '-1 GARDEN LIFE', '#ff6b5e'); if (state.lives <= 0) { state.screen = 'over'; soundGameOver(); } }
  }
  for (const s of state.shots) {
    const hit = state.pests.find(e => e.row === s.row && Math.abs(e.x - s.x) < PEST_TYPES[e.kind].size + 6 && s.x < e.x);
    if (hit) { hit.hp -= s.dmg; s.dead = true; addParticles(hit.x - 10, hit.y, '#ffd1e8', 4, 50); if (hit.hp <= 0) { state.score += PEST_TYPES[hit.kind].score; state.waveKills++; if (seededRandom() < 0.14) spawnPowerup(hit.x, hit.y); addParticles(hit.x, hit.y, PEST_TYPES[hit.kind].color, 14, 90); if (hit.kind === 'boss') { state.bossActive = false; state.bossRef = null; state.bossPhase = 1; state.sun += 100; addFloater(hit.x - 40, hit.y - 60, 'BOSS DOWN! +100 SUN', '#ffdf4d'); } state.pests = state.pests.filter(p => p !== hit); } }
  }
  state.shots = state.shots.filter(s => !s.dead && s.x < 975);
  for (const pt of state.particles) { pt.t += dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 60 * dt; }
  state.particles = state.particles.filter(p => p.t < p.life);
  for (const f of state.floaters) { f.t += dt; f.y -= 26 * dt; }
  state.floaters = state.floaters.filter(f => f.t < f.life);
}

// ---------- Drawing ----------
function drawBackground() {
  ctx.fillStyle = '#79c25f'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#8fd06f'; for (let i = 0; i < 8; i++) ctx.fillRect(i * 128, 104, 64, 436);
  ctx.fillStyle = '#5b3a22'; ctx.fillRect(0, 96, W, 10);
  ctx.fillStyle = '#87ceeb'; ctx.fillRect(0, 0, W, 0);
}
function drawGardenBeds() {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x = GRID_X + c * CELL_W, y = GRID_Y + r * CELL_H;
    ctx.fillStyle = (r + c) % 2 ? '#6d4a2a' : '#7a5533'; ctx.fillRect(x + 3, y + 5, CELL_W - 6, CELL_H - 8);
    ctx.fillStyle = '#59391f'; for (let i = 0; i < 3; i++) ctx.fillRect(x + 10, y + 16 + i * 22, CELL_W - 20, 5);
    ctx.strokeStyle = 'rgba(46,28,12,.55)'; ctx.lineWidth = 2; ctx.strokeRect(x + 3, y + 5, CELL_W - 6, CELL_H - 8);
  }
  ctx.fillStyle = '#c98d4e'; ctx.fillRect(28, GRID_Y, 76, ROWS * CELL_H);
  ctx.fillStyle = '#8a5a28'; ctx.fillRect(28, GRID_Y, 76, 8);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px Verdana'; ctx.textAlign = 'center';
  ctx.fillText('HOME', 66, GRID_Y + 30); ctx.fillText('FLOWER', 66, GRID_Y + 50); ctx.fillText('FENCE', 66, GRID_Y + 70);
}
function drawCropAtStage(plant) {
  const c = cellCenter(plant.col, plant.row), x = c.x, y = c.y + 22, st = plant.stage;
  ctx.strokeStyle = '#2e7d32'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 12 - st * 7); ctx.stroke();
  ctx.fillStyle = '#43a047'; ctx.beginPath(); ctx.ellipse(x - 9, y - 12, 9, 4, -0.6, 0, 7); ctx.ellipse(x + 9, y - 16, 9, 4, 0.6, 0, 7); ctx.fill();
  const hy = y - 18 - st * 7;
  if (plant.type === 'sunflower') {
    if (st === 0) { ctx.fillStyle = '#8d6e63'; ctx.beginPath(); ctx.ellipse(x, y - 2, 7, 5, 0, 0, 7); ctx.fill(); }
    else { for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; ctx.fillStyle = '#f7c948'; ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * (7 + st * 2), hy + Math.sin(a) * (7 + st * 2), 5 + st, 3 + st, a, 0, 7); ctx.fill(); } ctx.fillStyle = '#6d4c1f'; ctx.beginPath(); ctx.arc(x, hy, 6 + st * 1.6, 0, 7); ctx.fill(); }
  } else if (plant.type === 'shooter') {
    ctx.fillStyle = st === 0 ? '#8d6e63' : '#e85d9e'; ctx.beginPath(); ctx.arc(x, hy, st === 0 ? 5 : 9 + st * 2.4, 0, 7); ctx.fill();
    if (st >= 1) { ctx.fillStyle = '#c2185b'; ctx.beginPath(); ctx.arc(x + 10 + st * 2, hy - 2, 5 + st, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x - 3, hy - 3, 2, 0, 7); ctx.fill(); }
  } else if (plant.type === 'wallnut') {
    ctx.fillStyle = '#a9743f'; ctx.beginPath(); ctx.ellipse(x, hy + 6, 13 + st * 2, 15 + st * 2, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#5d3a17'; ctx.beginPath(); ctx.arc(x - 4, hy + 2, 2.4, 0, 7); ctx.arc(x + 5, hy + 2, 2.4, 0, 7); ctx.fill();
    ctx.strokeStyle = '#5d3a17'; ctx.beginPath(); ctx.arc(x, hy + 9, 5, 0.3, 2.8); ctx.stroke();
  } else {
    if (st < 2) { ctx.fillStyle = '#66bb6a'; ctx.beginPath(); ctx.arc(x, hy, 5 + st * 3, 0, 7); ctx.fill(); }
    else { ctx.fillStyle = '#e23b2e'; ctx.beginPath(); ctx.arc(x - 6, hy, 7 + st * 1.6, 0, 7); ctx.arc(x + 7, hy + 3, 6 + st * 1.4, 0, 7); ctx.fill(); ctx.fillStyle = '#2e7d32'; ctx.fillRect(x - 2, hy - 12 - st, 4, 6); }
  }
  // water + health + stage label
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(x - 22, y + 26, 44, 5);
  ctx.fillStyle = plant.hp / plant.maxHp > 0.35 ? '#69f06e' : '#ff5f4d'; ctx.fillRect(x - 22, y + 26, 44 * Math.max(0, plant.hp / plant.maxHp), 5);
  ctx.fillStyle = '#bfe8ff'; ctx.fillRect(x - 22, y + 33, 44 * plant.water / 100, 3);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 9px Verdana'; ctx.textAlign = 'center';
  ctx.fillText(['STAGE 1 SEED', 'STAGE 2 SPROUT', 'STAGE 3 BLOOM', 'STAGE 4 MATURE'][st], x, y - 44);
}
function drawPest(e) {
  const def = PEST_TYPES[e.kind], s = def.size, bob = Math.sin(state.time * 6 + e.wob) * 2;
  ctx.fillStyle = def.color; ctx.beginPath(); ctx.ellipse(e.x, e.y + bob, s, s * 0.78, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.beginPath(); ctx.ellipse(e.x - s * 0.3, e.y - s * 0.3 + bob, s * 0.4, s * 0.22, -0.5, 0, 7); ctx.fill();
  ctx.strokeStyle = '#1d1026'; ctx.lineWidth = 2.4;
  for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(e.x + i * s * 0.4, e.y + s * 0.6 + bob); ctx.lineTo(e.x + i * s * 0.5, e.y + s + bob); ctx.stroke(); }
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(e.x - s * 0.42, e.y - 2 + bob, s * 0.2, 0, 7); ctx.fill();
  ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(e.x - s * 0.46, e.y - 2 + bob, s * 0.1, 0, 7); ctx.fill();
  if (e.kind === 'beetle' || e.kind === 'boss') { ctx.strokeStyle = '#ffd54f'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(e.x - s * 0.5, e.y - s * 0.6 + bob); ctx.lineTo(e.x - s * 0.85, e.y - s * 1.05 + bob); ctx.moveTo(e.x - s * 0.2, e.y - s * 0.7 + bob); ctx.lineTo(e.x - s * 0.4, e.y - s * 1.1 + bob); ctx.stroke(); }
  if (e.kind === 'boss') { ctx.fillStyle = '#ffd54f'; ctx.font = 'bold 15px Verdana'; ctx.textAlign = 'center'; ctx.fillText('GIANT BEETLE BOSS', e.x, e.y - s - 26); }
  ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(e.x - s, e.y - s - 16, s * 2, 6);
  ctx.fillStyle = e.hp / e.maxHp > 0.35 ? '#ffdf4d' : '#ff5f4d'; ctx.fillRect(e.x - s, e.y - s - 16, s * 2 * Math.max(0, e.hp / e.maxHp), 6);
}
function drawSunToken(s) {
  ctx.fillStyle = '#ffdf4d'; ctx.beginPath(); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + state.time; const r = i % 2 ? 13 : 18; const px = s.x + Math.cos(a) * r, py = s.y + Math.sin(a) * r; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffb300'; ctx.beginPath(); ctx.arc(s.x, s.y, 11, 0, 7); ctx.fill();
  ctx.fillStyle = '#6d4c1f'; ctx.font = 'bold 10px Verdana'; ctx.textAlign = 'center'; ctx.fillText('25', s.x, s.y + 3);
}
function drawWateringCanInHand(x, y, scale) {
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
  ctx.fillStyle = '#2f8fd0'; ctx.fillRect(-16, -10, 32, 22);
  ctx.fillStyle = '#1f6da3'; ctx.fillRect(-16, -16, 20, 7);
  ctx.strokeStyle = '#1f6da3'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(14, -4); ctx.lineTo(30, -14); ctx.stroke();
  ctx.fillStyle = '#1f6da3'; ctx.beginPath(); ctx.ellipse(33, -15, 7, 5, 0.6, 0, 7); ctx.fill();
  ctx.strokeStyle = '#2f8fd0'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(-20, 0, 9, 1.2, 4.6); ctx.stroke();
  ctx.fillStyle = '#bfe8ff'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(36 + i * 4, -4 + i * 6, 2, 0, 7); ctx.fill(); }
  ctx.restore();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 10px Verdana'; ctx.textAlign = 'center'; ctx.fillText('WATERING CAN', x, y + 30 * scale);
}
function drawTopHud() {
  ctx.fillStyle = '#214d2a'; ctx.fillRect(0, 0, W, 104);
  ctx.fillStyle = '#ffdf4d'; ctx.beginPath(); ctx.arc(30, 26, 13, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 20px Verdana'; ctx.textAlign = 'left'; ctx.fillText(String(state.sun), 50, 33);
  ctx.font = 'bold 11px Verdana'; ctx.fillStyle = '#cfe8cf'; ctx.fillText('SUN', 50, 48);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 16px Verdana'; ctx.fillText('SCORE ' + state.score, 128, 30);
  ctx.font = 'bold 12px Verdana'; ctx.fillStyle = '#ffb3ab'; ctx.fillText('GARDEN LIVES ' + state.lives, 128, 50);
  ctx.fillStyle = '#ffd54f'; ctx.font = 'bold 15px Verdana'; ctx.fillText('WAVE ' + state.wave + '  KILLS ' + state.waveKills + '/' + state.waveTarget, 330, 30);
  ctx.font = 'bold 11px Verdana'; ctx.fillStyle = '#cfe8cf'; ctx.fillText(state.goldenCanT > 0 ? 'GOLDEN CAN ACTIVE!' : 'Defend the flower fence!', 330, 50);
  drawSeasonCalendar(610, 8);
  drawSeedInventory(8, 60); drawHarvestInventory(486, 60);
  drawWateringCanInHand(918, 72, 0.72);
}
function drawSeasonCalendar(x, y) {
  ctx.fillStyle = '#fff8dc'; ctx.fillRect(x, y, 196, 50); ctx.strokeStyle = '#8a6d1f'; ctx.strokeRect(x, y, 196, 50);
  ctx.fillStyle = '#8a2f1f'; ctx.font = 'bold 11px Verdana'; ctx.textAlign = 'center'; ctx.fillText('SEASON CALENDAR', x + 98, y + 15);
  ctx.fillStyle = '#214d2a'; ctx.font = 'bold 15px Verdana'; ctx.fillText(state.season + ' — DAY ' + state.seasonDay + ' / 7', x + 98, y + 34);
  ctx.font = 'bold 9px Verdana'; ctx.fillStyle = '#555'; ctx.fillText('SPRING > SUMMER > AUTUMN', x + 98, y + 46);
}
function drawSeedInventory(x, y) {
  ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(x, y, 470, 38);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 10px Verdana'; ctx.textAlign = 'left'; ctx.fillText('SEED INVENTORY:', x + 6, y + 14);
  ctx.font = 'bold 11px Verdana';
  ctx.fillText('Sunflower x' + (9 - state.seedsUsed > 0 ? 9 : 3) + '   Shooter x6   Wall-Nut x5   Tomato x4', x + 6, y + 31);
}
function drawHarvestInventory(x, y) {
  ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(x, y, 300, 38);
  ctx.fillStyle = '#ffdf4d'; ctx.font = 'bold 10px Verdana'; ctx.textAlign = 'left'; ctx.fillText('HARVEST INVENTORY:', x + 6, y + 14);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 11px Verdana';
  ctx.fillText('Tomato ' + state.harvest.tomato + '  Seeds ' + state.harvest.sunflowerSeeds + '  Pods ' + state.harvest.pollenPods, x + 6, y + 31);
}
function drawCardBar() {
  const cards = [['sunflower', 'SUNFLWR 50'], ['shooter', 'SHOOTER 100'], ['wallnut', 'WALL-NUT 50'], ['tomato', 'TOMATO 75']];
  cards.forEach((c, i) => {
    const x = 118 + i * 128, y = 420;
    ctx.fillStyle = state.selected === c[0] && state.tool === 'plant' ? '#fff3a0' : '#eef7e6'; ctx.fillRect(x, y, 120, 48);
    ctx.strokeStyle = '#214d2a'; ctx.lineWidth = state.selected === c[0] && state.tool === 'plant' ? 4 : 2; ctx.strokeRect(x, y, 120, 48);
    ctx.fillStyle = PLANT_TYPES[c[0]].color; ctx.beginPath(); ctx.arc(x + 20, y + 24, 13, 0, 7); ctx.fill();
    ctx.fillStyle = '#17351f'; ctx.font = 'bold 11px Verdana'; ctx.textAlign = 'left'; ctx.fillText(c[1], x + 38, y + 21); ctx.font = '10px Verdana'; ctx.fillText(PLANT_TYPES[c[0]].role, x + 38, y + 37);
  });
  const tools = [['water', 'WATER CAN [W]'], ['harvest', 'HARVEST [H]'], ['plant', 'PLANT [P]']];
  tools.forEach((t, i) => {
    const x = 638 + i * 104, y = 516 - 54; // aligned row right side is drawn below in footer instead
  });
  ctx.fillStyle = state.tool === 'water' ? '#bfe8ff' : '#e8f4ff'; ctx.fillRect(638, 420, 148, 48);
  ctx.strokeStyle = '#1f6da3'; ctx.lineWidth = state.tool === 'water' ? 4 : 2; ctx.strokeRect(638, 420, 148, 48);
  ctx.fillStyle = '#17351f'; ctx.font = 'bold 12px Verdana'; ctx.fillText(state.tool === 'water' ? '> WATERING CAN' : 'WATER CAN [W]', 648, 449);
  ctx.fillStyle = state.tool === 'harvest' ? '#ffe9a0' : '#fff7d6'; ctx.fillRect(794, 420, 148, 48);
  ctx.strokeStyle = '#8a6d1f'; ctx.lineWidth = state.tool === 'harvest' ? 4 : 2; ctx.strokeRect(794, 420, 148, 48);
  ctx.fillStyle = '#17351f'; ctx.fillText(state.tool === 'harvest' ? '> HARVEST BASKET' : 'HARVEST [H]', 804, 449);
  ctx.fillStyle = '#17351f'; ctx.font = 'bold 11px Verdana'; ctx.fillText('Click a card, then a bed. W = watering can, H = harvest ripe crops, click sun to collect.', 118, 486);
}
function drawBossHealthBar() {
  if (!state.bossActive || !state.bossRef) return;
  ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(230, 108, 500, 22);
  ctx.fillStyle = '#e53935'; ctx.fillRect(234, 112, 492 * Math.max(0, state.bossRef.hp / PEST_TYPES.boss.hp), 14);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 12px Verdana'; ctx.textAlign = 'center'; ctx.fillText('GIANT BEETLE BOSS HP ' + Math.max(0, Math.ceil(state.bossRef.hp)) + ' / 1500', 480, 123);
}
function drawScene() {
  ctx.save(); if (state.shake > 0) ctx.translate(rand(-4, 4) * state.shake, rand(-3, 3) * state.shake);
  drawBackground(); drawGardenBeds();
  for (const p of state.plants) drawCropAtStage(p);
  for (const s of state.shots) { ctx.fillStyle = '#ff8ac2'; ctx.beginPath(); ctx.arc(s.x, s.y, 6, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x - 2, s.y - 2, 2, 0, 7); ctx.fill(); }
  for (const e of state.pests) drawPest(e);
  for (const pw of state.powerups) drawPowerup(pw);
  for (const s of state.suns) drawSunToken(s);
  for (const p of state.particles) { ctx.globalAlpha = 1 - p.t / p.life; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
  drawTopHud(); drawCardBar(); drawBossHealthBar();
  for (const f of state.floaters) { ctx.globalAlpha = 1 - f.t / f.life; ctx.fillStyle = f.color; ctx.font = 'bold 13px Verdana'; ctx.textAlign = 'center'; ctx.fillText(f.text, f.x, f.y); ctx.globalAlpha = 1; }
  if (state.messageT > 0) { ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(230, 250, 500, 44); ctx.fillStyle = '#ffdf4d'; ctx.font = 'bold 22px Verdana'; ctx.textAlign = 'center'; ctx.fillText(state.message, 480, 279); }
  ctx.restore();
}
function drawTitleScreen() {
  drawScene();
  ctx.fillStyle = 'rgba(10,35,16,.78)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffdf4d'; ctx.font = 'bold 64px Verdana'; ctx.textAlign = 'center'; ctx.fillText('BLOOM GUARD', 480, 150);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 21px Verdana'; ctx.fillText('Garden Lane Defense — plant, water, harvest, defend!', 480, 190);
  ctx.font = '16px Verdana'; ctx.fillStyle = '#d9f2d0';
  ctx.fillText('4 beds x 7 plots. Sunflowers make sun. Bloom Shooters fire pollen peas.', 480, 232);
  ctx.fillText('Water crops through 4 growth stages: SEED > SPROUT > BLOOM > MATURE.', 480, 260);
  ctx.fillText('Harvest ripe tomatoes. Stop aphids, beetles and slugs. Boss every 5th wave!', 480, 288);
  drawWateringCanInHand(480, 330, 1.1);
  ctx.fillStyle = '#ffdf4d'; ctx.fillRect(330, 392, 300, 58); ctx.fillStyle = '#17351f'; ctx.font = 'bold 24px Verdana'; ctx.fillText('CLICK TO START', 480, 428);
  ctx.fillStyle = '#fff'; ctx.font = '13px Verdana'; ctx.fillText('Mouse: plant / water / harvest / collect sun    Keys: 1-4 cards, W water, H harvest, P plant', 480, 486);
}
function drawGameOverScreen() {
  drawScene();
  ctx.fillStyle = 'rgba(40,8,8,.8)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ff6b5e'; ctx.font = 'bold 58px Verdana'; ctx.textAlign = 'center'; ctx.fillText('GARDEN OVERRUN!', 480, 170);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 22px Verdana';
  ctx.fillText('FINAL SCORE ' + state.score, 480, 226); ctx.fillText('You reached WAVE ' + state.wave + ' in ' + state.season, 480, 262);
  ctx.font = '16px Verdana'; ctx.fillText('Harvest collected: Tomato ' + state.harvest.tomato + '  Sunflower Seeds ' + state.harvest.sunflowerSeeds + '  Pollen Pods ' + state.harvest.pollenPods, 480, 300);
  ctx.fillStyle = '#ffdf4d'; ctx.fillRect(330, 340, 300, 58); ctx.fillStyle = '#17351f'; ctx.font = 'bold 24px Verdana'; ctx.fillText('CLICK TO RESTART', 480, 376);
}
function renderFrame() {
  if (state.screen === 'title') drawTitleScreen();
  else if (state.screen === 'over') drawGameOverScreen();
  else drawScene();
}

// ---------- Input ----------
canvas.addEventListener('pointerdown', (ev) => {
  ensureAudio(); if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  const rect = canvas.getBoundingClientRect();
  const mx = (ev.clientX - rect.left) * (W / rect.width), my = (ev.clientY - rect.top) * (H / rect.height);
  if (state.screen === 'title') { state.screen = 'play'; state.message = 'WAVE 1 — SPRING DAY 1'; state.messageT = 2.4; return; }
  if (state.screen === 'over') { const keepScore = 0; state = createGameState(); state.screen = 'play'; return; }
  for (const pw of state.powerups) if (Math.hypot(mx - pw.x, my - pw.y) < 24) { applyPowerup(pw); state.powerups = state.powerups.filter(q => q !== pw); return; }
  for (const s of state.suns) if (Math.hypot(mx - s.x, my - s.y) < 26) { state.sun += s.value; state.suns = state.suns.filter(q => q !== s); soundSun(); addFloater(mx, my - 14, '+25 SUN', '#ffdf4d'); return; }
  const cards = ['sunflower', 'shooter', 'wallnut', 'tomato'];
  cards.forEach((c, i) => { if (mx >= 118 + i * 128 && mx <= 238 + i * 128 && my >= 420 && my <= 468) { state.selected = c; state.tool = 'plant'; } });
  if (mx >= 638 && mx <= 786 && my >= 420 && my <= 468) state.tool = 'water';
  if (mx >= 794 && mx <= 942 && my >= 420 && my <= 468) state.tool = 'harvest';
  const col = Math.floor((mx - GRID_X) / CELL_W), row = Math.floor((my - GRID_Y) / CELL_H);
  if (col >= 0 && col < COLS && row >= 0 && row < ROWS) {
    const existing = plantAt(col, row);
    if (state.tool === 'water' && existing) waterPlantWithCan(existing);
    else if (state.tool === 'harvest' && existing) harvestMatureCrop(existing);
    else if (!existing) plantCrop(col, row, state.selected);
  }
});
window.addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase();
  if (k === 'w') state.tool = 'water'; if (k === 'h') state.tool = 'harvest'; if (k === 'p') state.tool = 'plant';
  const cards = ['sunflower', 'shooter', 'wallnut', 'tomato'];
  if (['1', '2', '3', '4'].includes(k)) { state.selected = cards[Number(k) - 1]; state.tool = 'plant'; }
  if ((k === ' ' || k === 'enter') && state.screen !== 'play') { state = createGameState(); state.screen = 'play'; }
});

// ---------- Deterministic screenshot scenes ----------
function buildScreenshotScene(mode) {
  state = createGameState(); state.screen = 'play'; state.sun = 260; state.score = 420; state.time = 2;
  const layout = [
    [0, 0, 'sunflower', 3, 88], [1, 0, 'shooter', 3, 70], [2, 0, 'tomato', 2, 55], [4, 0, 'shooter', 1, 30],
    [0, 1, 'sunflower', 2, 60], [1, 1, 'shooter', 2, 48], [2, 1, 'wallnut', 3, 92], [3, 1, 'tomato', 3, 96],
    [0, 2, 'sunflower', 1, 26], [1, 2, 'shooter', 3, 82], [3, 2, 'tomato', 0, 8], [5, 2, 'shooter', 0, 12],
    [0, 3, 'sunflower', 3, 90], [1, 3, 'wallnut', 2, 64], [2, 3, 'shooter', 1, 34], [4, 3, 'tomato', 1, 28]
  ];
  for (const [col, row, type, stage, growth] of layout) {
    const def = PLANT_TYPES[type];
    state.plants.push({ col, row, type, hp: def.hp, maxHp: def.hp, stage, growth, water: 55 + stage * 12, fireT: 1, sunT: 5, age: 9 });
  }
  state.harvest = { tomato: 3, sunflowerSeeds: 6, pollenPods: 2 }; state.seedsUsed = 5;
  if (mode === 'title') { state.screen = 'title'; state.score = 0; }
  if (mode === 'play' || mode === 'boss' || mode === 'over') {
    state.wave = mode === 'boss' ? 5 : 3; state.season = mode === 'boss' ? 'SUMMER' : 'SPRING'; state.seasonDay = mode === 'boss' ? 2 : 5; state.day = mode === 'boss' ? 9 : 5;
    const a = spawnPest('aphid', 0); a.x = 790; const b = spawnPest('beetle', 1); b.x = 700; b.hp = 95;
    const c = spawnPest('slug', 2); c.x = 835; const d = spawnPest('aphid', 3); d.x = 640;
    state.shots.push({ x: 430, y: GRID_Y + 0 * CELL_H + 33, row: 0, vx: 330, dmg: 20 }, { x: 520, y: GRID_Y + 1 * CELL_H + 33, row: 1, vx: 330, dmg: 20 }, { x: 360, y: GRID_Y + 3 * CELL_H + 33, row: 3, vx: 330, dmg: 20 });
    state.suns.push({ x: 560, y: 210, targetY: 210, vy: 0, value: 25, fromSky: false, t: 0 }, { x: 250, y: 150, targetY: 300, vy: 0, value: 25, fromSky: true, t: 0 });
    state.tool = 'water'; state.waveKills = 4; state.waveTarget = 12;
    addParticles(700, 200, '#ffd1e8', 8, 50);
  }
  if (mode === 'boss') {
    const boss = spawnPest('boss', 1); boss.x = 800; boss.y = GRID_Y + 1 * CELL_H + CELL_H; boss.hp = 940;
    state.bossActive = true; state.bossRef = boss; state.score = 860; state.message = 'WAVE 5 — BOSS WAVE!'; state.messageT = 0;
    state.powerups.push({ x: 610, y: 392, kind: 'golden-can', t: 0, life: 99 }, { x: 330, y: 300, kind: 'compost', t: 0, life: 99 });
    state.goldenCanT = 8;
  }
  if (mode === 'play') state.powerups.push({ x: 610, y: 392, kind: 'sun-drop', t: 0, life: 99 });
  if (mode === 'over') { state.screen = 'over'; state.score = 1240; state.wave = 6; state.season = 'SUMMER'; state.lives = 0; state.harvest = { tomato: 7, sunflowerSeeds: 12, pollenPods: 5 }; }
  renderFrame();
}

// ---------- Main loop ----------
state = createGameState();
if (shotMode) { buildScreenshotScene(shotMode); }
else {
  let last = performance.now();
  function loop(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; updateGame(dt); renderFrame(); requestAnimationFrame(loop); }
  requestAnimationFrame(loop);
}
