import * as THREE from '../vendor/three.module.min.js';
import { createKyotoTextures } from './textures.js?v=3';
import { KyotoPostFX } from './postfx.js?v=3';
import { KyotoAudio } from './audio.js?v=3';
import { KyotoDiorama } from './diorama.js?v=3';
import { BLOCK_L, BLOCK_TYPES, KintsugiTower } from './tower.js?v=3';

const stageEl = document.getElementById('portrait-stage');
const glCanvas = document.getElementById('gl-canvas');
const fxCanvas = document.getElementById('fx-canvas');
const fxCtx = fxCanvas.getContext('2d');

const modeBtn = document.getElementById('mode-btn');
const modeLabel = document.getElementById('mode-label');
const scorePill = document.getElementById('score-pill');
const scoreVal = document.getElementById('score-val');
const heightVal = document.getElementById('height-val');
const streakTag = document.getElementById('streak-tag');
const soundBtn = document.getElementById('sound-btn');
const turnPill = document.getElementById('turn-pill');
const turnText = document.getElementById('turn-text');
const introHint = document.getElementById('intro-hint');
const rewardLayer = document.getElementById('reward-layer');
const calloutEl = document.getElementById('callout');
const rotLeftBtn = document.getElementById('rot-left');
const rotRightBtn = document.getElementById('rot-right');
const balanceState = document.getElementById('balance-state');
const balanceFill = document.getElementById('balance-fill');
const coachText = document.getElementById('coach-text');
const resultPanel = document.getElementById('result-panel');
const resultEmblem = document.getElementById('result-emblem');
const resultTitle = document.getElementById('result-title');
const resultSub = document.getElementById('result-sub');
const resScore = document.getElementById('res-score');
const resHeight = document.getElementById('res-height');
const resPulls = document.getElementById('res-pulls');
const replayBtn = document.getElementById('replay-btn');

// -------- THREE.JS SETUP --------
const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NoToneMapping; // Handled cleanly inside KyotoPostFX ACES pass
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#0c1222');
scene.fog = new THREE.FogExp2('#14192d', 0.032);

const camera = new THREE.PerspectiveCamera(42, 9 / 16, 0.1, 65);
const tex = createKyotoTextures(renderer);
const audio = new KyotoAudio();
const diorama = new KyotoDiorama(scene, tex);
const tower = new KintsugiTower(diorama.root, tex);
const postfx = new KyotoPostFX(renderer, 390, 694);
const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// -------- CAMERA & GAME STATE --------
const cam = {
  az: 0.62,
  targetAz: 0.62,
  radius: 9.4,
  targetRadius: 9.4,
  userZoom: 0,
  lookY: 1.92,
  targetLookY: 1.92,
  shake: 0,
};

const state = {
  mode: 'ai',          // 'ai' (VS MASTER KITSUNE) | '2p' (2P PASS & PLAY)
  turn: 0,             // 0 = YOU / P1, 1 = RIVAL AI / P2
  pullsRemaining: 1,   // becomes 2 when sabotaged by a Jade block!
  phase: 'play',       // 'play' | 'animating' | 'ai' | 'collapsing' | 'ended'
  score: 0,
  displayScore: 0,
  streak: 0,
  totalPulls: 0,
  hasInteracted: false,
  slowMo: 0,
  fx: { gold: 0, danger: 0, flash: 0 },
  ai: null,            // { stage, timer, block, dir, targetSlide, loadInfo }
};

const ptr = {
  down: false,
  id: null,
  mode: null,          // 'orbit' | 'pull'
  x0: 0, y0: 0,
  lastX: 0, lastY: 0,
  block: null,
  loadInfo: null,
  axisScreenX: 1,
  axisScreenY: 0,
  axisPixPerUnit: 120,
  slideSign: 1,
  committed: false,
};

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const tmpV = new THREE.Vector3();
const popups = [];
const flyingStars = [];

let stageW = 390;
let stageH = 694;

function computeIdealRadius() {
  const narrow = Math.max(0, 0.64 - camera.aspect);
  const growth = Math.max(0, (tower.layers.length - 12) * 0.28);
  return THREE.MathUtils.clamp(8.95 + narrow * 5.2 + growth + cam.userZoom, 7.6, 12.6);
}

function resize() {
  const rect = stageEl.getBoundingClientRect();
  stageW = Math.max(260, Math.round(rect.width));
  stageH = Math.max(380, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setSize(stageW, stageH, false);
  postfx.resize(Math.round(stageW * dpr), Math.round(stageH * dpr));

  fxCanvas.width = Math.round(stageW * dpr);
  fxCanvas.height = Math.round(stageH * dpr);
  fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  camera.aspect = stageW / stageH;
  cam.targetRadius = computeIdealRadius();
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// -------- UI & JUICE HELPERS --------
function worldToScreen(wx, wy, wz) {
  tmpV.set(wx, wy, wz).project(camera);
  return {
    x: (tmpV.x * 0.5 + 0.5) * stageW,
    y: (-tmpV.y * 0.5 + 0.5) * stageH,
  };
}

function addPopup(wx, wy, wz, text, color = '#ffe58a', scale = 1) {
  const p = worldToScreen(wx, wy, wz);
  const padX = Math.min(stageW * 0.34, Math.max(76, text.length * 6.2 * scale));
  popups.push({
    x: Math.max(padX, Math.min(stageW - padX, p.x)),
    y: Math.max(122, Math.min(stageH - 128, p.y)),
    vy: -42,
    text,
    color,
    scale,
    life: 0,
    ttl: 1.05,
  });
}

function spawnFlyingStars(wx, wy, wz, count = 8) {
  const start = worldToScreen(wx, wy, wz);
  const sRect = scorePill.getBoundingClientRect();
  const stRect = stageEl.getBoundingClientRect();
  const tx = sRect.left - stRect.left + sRect.width * 0.32;
  const ty = sRect.top - stRect.top + sRect.height * 0.5;
  for (let i = 0; i < count; i++) {
    flyingStars.push({
      x0: start.x + (Math.random() - 0.5) * 32,
      y0: start.y + (Math.random() - 0.5) * 20,
      cx: start.x + (Math.random() - 0.5) * 140,
      cy: Math.min(start.y, ty) - 36 - Math.random() * 60,
      tx,
      ty,
      t: -i * 0.048,
      dur: 0.54 + Math.random() * 0.14,
      idx: i,
    });
  }
}

function showRewardBanner(text, cls = 'gold') {
  const el = document.createElement('div');
  el.className = `reward-banner ${cls}`;
  el.textContent = text;
  rewardLayer.appendChild(el);
  while (rewardLayer.children.length > 2) rewardLayer.removeChild(rewardLayer.firstChild);
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 1650);
}

let calloutTimer = null;
function showCallout(text, cls = 'gold') {
  calloutEl.textContent = text;
  calloutEl.className = cls;
  void calloutEl.offsetWidth;
  if (calloutTimer) clearTimeout(calloutTimer);
  calloutTimer = setTimeout(() => calloutEl.classList.add('hidden'), 1080);
}

function setCoach(msg) {
  if (coachText.textContent !== msg) coachText.textContent = msg;
}

function dismissIntroHint() {
  if (!state.hasInteracted) {
    state.hasInteracted = true;
    if (introHint) introHint.classList.add('hidden');
  }
}

function updateTurnUI() {
  const isRival = state.turn === 1;
  const who = state.mode === 'ai'
    ? (isRival ? 'MASTER KITSUNE' : 'YOUR TURN')
    : (isRival ? 'PLAYER 2' : 'PLAYER 1');
  const pullWord = state.pullsRemaining > 1 ? `PULL ${state.pullsRemaining} BLOCKS!` : 'PULL 1 BLOCK';
  turnText.textContent = state.mode === 'ai' && isRival
    ? `MASTER KITSUNE · ${state.pullsRemaining > 1 ? `PULLING ${state.pullsRemaining}!` : 'INSPECTING...'}`
    : `${who} · ${pullWord}`;

  turnPill.classList.toggle('rival', isRival);
  turnPill.classList.toggle('sabotage', state.pullsRemaining > 1);
  heightVal.textContent = `${tower.layers.length}F`;

  if (state.streak >= 2) {
    streakTag.textContent = `×${Math.min(4, state.streak)}`;
    streakTag.classList.remove('hidden');
  } else {
    streakTag.classList.add('hidden');
  }
}

function updateBalanceUI(danger) {
  const pct = Math.max(8, Math.min(100, Math.round(danger * 100)));
  balanceFill.style.width = `${pct}%`;
  if (danger < 0.42) {
    balanceState.textContent = 'SERENE';
    balanceState.className = 'balance-v calm';
  } else if (danger < 0.74) {
    balanceState.textContent = 'SHAKY';
    balanceState.className = 'balance-v tense';
  } else {
    balanceState.textContent = 'CRITICAL!';
    balanceState.className = 'balance-v critical';
  }
}

// -------- MATCH LIFECYCLE --------
function resetMatch() {
  tower.reset();
  popups.length = 0;
  flyingStars.length = 0;
  rewardLayer.innerHTML = '';
  calloutEl.classList.add('hidden');
  resultPanel.classList.add('hidden');

  state.turn = 0;
  state.pullsRemaining = 1;
  state.phase = 'play';
  state.score = 0;
  state.displayScore = 0;
  state.streak = 0;
  state.totalPulls = 0;
  state.hasInteracted = false;
  state.slowMo = 0;
  state.ai = null;
  state.fx.gold = 0;
  state.fx.danger = 0;
  state.fx.flash = 0;
  ptr.down = false;
  ptr.block = null;

  cam.targetAz = 0.62;
  cam.az = 0.62;
  cam.userZoom = 0;
  cam.targetRadius = computeIdealRadius();
  cam.radius = cam.targetRadius;
  cam.targetLookY = 1.92;
  cam.lookY = 1.92;
  cam.shake = 0;

  if (introHint) introHint.classList.remove('hidden');
  scoreVal.textContent = '0';
  setCoach('SLIDE THE GLOWING BLOCK OUT · DRAG SKY TO ORBIT');
  updateTurnUI();
  updateBalanceUI(0.1);
}

// -------- BLOCK EXTRACTION & TURN RESOLUTION --------
function handleBlockExtracted(block, slideSign) {
  const isHumanTurn = state.mode === '2p' || state.turn === 0;
  const info = BLOCK_TYPES[block.kind];
  const worldPos = new THREE.Vector3();
  block.mesh.getWorldPosition(worldPos);

  audio.blockPop(block.kind);
  diorama.spawnWoodDust(worldPos, 14, info.color);

  const outcome = tower.completeExtraction(block, slideSign, (landedBlock) => {
    const landPos = new THREE.Vector3();
    landedBlock.mesh.getWorldPosition(landPos);
    audio.blockStack();
    diorama.spawnWoodDust(landPos, 12, '#f4d498');
    cam.shake = Math.max(cam.shake, 0.14);

    // Check if stacking pushed instability past the breaking edge!
    if (tower.instability >= 1.06) {
      triggerTowerCollapse(Math.sin(cam.az + 0.5), Math.cos(cam.az + 0.5));
      return;
    }

    // Smoothly elevate & step back camera as the tower grows taller!
    cam.targetLookY = Math.max(1.92, tower.getTowerHeight() * 0.50);
    cam.targetRadius = computeIdealRadius();
    advanceAfterPull(landedBlock.kind);
  });

  if (outcome.fatal) {
    triggerTowerCollapse(outcome.dx, outcome.dz);
    return;
  }

  state.phase = 'animating';
  state.totalPulls++;

  // Instant tactile rewards for the pull!
  if (isHumanTurn) {
    state.streak++;
    const mult = Math.min(4, Math.max(1, state.streak));
    const earned = info.pts * mult;
    state.score += earned;
    spawnFlyingStars(worldPos.x, worldPos.y, worldPos.z, block.kind === 'hinoki' || block.kind === 'walnut' ? 6 : 11);
    addPopup(worldPos.x, worldPos.y + 0.35, worldPos.z, `${info.label} +${earned}`, info.color, block.kind === 'gold' || block.kind === 'crimson' ? 1.18 : 1.0);
  } else {
    addPopup(worldPos.x, worldPos.y + 0.35, worldPos.z, `KITSUNE: ${info.label}`, info.color, 0.96);
  }

  if (block.kind === 'gold') {
    diorama.ringChime();
    diorama.spawnGoldBurst(worldPos, 28, '#ffe078');
    audio.templeChime();
    state.fx.gold = 0.85;
    showCallout('24K KINTSUGI!!', 'gold');
    showRewardBanner('✦ 24K GOLD BLOCK! BONUS SCORE & CHIME!', 'gold');
  } else if (block.kind === 'jade') {
    tower.stabilizeBoost(0.36);
    diorama.ringChime();
    diorama.spawnGoldBurst(worldPos, 24, '#62f2c8');
    state.fx.gold = 0.45;
    showCallout('JADE SABOTAGE!', 'jade');
    showRewardBanner('❖ BALANCED! NEXT PLAYER PULLS 2 BLOCKS!', 'jade');
  } else if (block.kind === 'crimson') {
    diorama.ringChime();
    diorama.spawnGoldBurst(worldPos, 26, '#ff7888');
    state.fx.gold = 0.65;
    showCallout('NERVE OF STEEL!', 'danger');
    showRewardBanner('🏮 CRIMSON URUSHI CLEARED! +600 PRESTIGE!', 'crimson');
  }
}

function advanceAfterPull(pulledKind) {
  state.pullsRemaining--;
  const sabotageNext = pulledKind === 'jade';

  if (state.pullsRemaining > 0) {
    // Still owes another pull on the same turn!
    updateTurnUI();
    if (state.mode === 'ai' && state.turn === 1) {
      startAITurn();
    } else {
      state.phase = 'play';
      setCoach('SABOTAGED! PULL 1 MORE BLOCK TO SURVIVE!');
    }
    return;
  }

  // Hand over turn to opponent!
  state.turn = 1 - state.turn;
  state.pullsRemaining = sabotageNext ? 2 : 1;
  updateTurnUI();

  if (state.mode === 'ai' && state.turn === 1) {
    startAITurn();
  } else {
    state.phase = 'play';
    const nextWho = state.mode === '2p' ? (state.turn === 0 ? 'PLAYER 1' : 'PLAYER 2') : 'YOUR TURN';
    setCoach(sabotageNext ? `${nextWho}: JADE SABOTAGE — PULL 2 BLOCKS!` : `${nextWho}: SLIDE A LOWER BLOCK OUT!`);
  }
}

function triggerTowerCollapse(dirX, dirZ) {
  if (state.phase === 'collapsing' || state.phase === 'ended') return;
  state.phase = 'collapsing';
  state.ai = null;
  ptr.down = false;
  ptr.block = null;

  state.slowMo = 0.34;
  cam.shake = 0.55;
  state.fx.flash = 0.72;
  state.fx.danger = 0.9;
  showCallout('TIMBER!!', 'danger');
  tower.triggerCollapse(dirX, dirZ, diorama, audio);

  const loserTurn = state.turn;
  const playerWon = state.mode === 'ai' ? loserTurn === 1 : true;
  audio.collapseFanfare(playerWon);

  setTimeout(() => {
    if (state.phase !== 'collapsing') return;
    state.phase = 'ended';
    if (state.mode === 'ai') {
      if (playerWon) {
        state.score += 1000;
        resultEmblem.textContent = '👑';
        resultTitle.textContent = 'VICTORY!';
        resultSub.textContent = 'MASTER KITSUNE TOPPLED THE TOWER · +1000 WIN BONUS';
      } else {
        resultEmblem.textContent = '🏮';
        resultTitle.textContent = 'TOWER FELL!';
        resultSub.textContent = 'THE BALANCE BROKE — TRY A LIGHTER TOUCH!';
      }
    } else {
      const winnerLabel = loserTurn === 0 ? 'PLAYER 2 WINS!' : 'PLAYER 1 WINS!';
      resultEmblem.textContent = '🏆';
      resultTitle.textContent = winnerLabel;
      resultSub.textContent = `PLAYER ${loserTurn + 1} TOPPLED THE KINTSUGI TOWER`;
    }
    resScore.textContent = String(state.score);
    resHeight.textContent = `${tower.layers.length}F`;
    resPulls.textContent = String(state.totalPulls);
    resultPanel.classList.remove('hidden');
  }, 1550);
}

// -------- EXPRESSIVE MASTER KITSUNE AI --------
function startAITurn() {
  state.phase = 'ai';
  setCoach('MASTER KITSUNE IS TESTING THE TOWER...');

  const candidates = tower.getPullableBlocks();
  if (!candidates.length) {
    triggerTowerCollapse(1, 0.4);
    return;
  }

  // Score candidate blocks (AI prefers safe/loose blocks, occasionally gambles on Gold or slips when instability is high!)
  const scored = candidates.map((b) => {
    const load = tower.getBlockLoadInfo(b);
    let score = load.willBreak ? -100 : (1 - load.friction) * 10;
    if (b.kind === 'gold') score += 2.2;
    if (b.kind === 'jade') score += 2.8;
    // Slight chance AI takes a risky pull once tower grows tall & tense so player can genuinely win!
    score += Math.random() * (2.4 + tower.instability * 4.5);
    return { b, load, score };
  });
  scored.sort((a, b) => b.score - a.score);

  // If tower is already super precarious (> 0.78) and AI has only tight blocks, it may slip!
  const pick = scored[0];
  const dir = Math.random() < 0.5 ? 1 : -1;
  // Gently orbit camera to give player a cinematic view of the rival's extraction!
  const idealAz = pick.b.alongX ? (dir > 0 ? 0.58 : -2.52) : (dir > 0 ? 1.02 : -1.02);
  let diff = idealAz - cam.targetAz;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  cam.targetAz += diff * 0.45;

  state.ai = {
    stage: 'inspect', // 'inspect' | 'slide'
    timer: 0.65,
    block: pick.b,
    load: pick.load,
    dir,
  };
}

function updateAI(dt) {
  const ai = state.ai;
  if (!ai || state.phase !== 'ai') return;

  if (ai.stage === 'inspect') {
    ai.timer -= dt;
    tower.setHighlight(ai.block, ai.dir);
    if (ai.timer <= 0) {
      ai.stage = 'slide';
      ai.block.state = 'sliding';
      audio.woodTap(0.92);
    }
    return;
  }

  // Visibly slide the block out smoothly with realistic friction & occasional creak!
  const speed = (0.95 - ai.load.friction * 0.32) * (BLOCK_L * 0.78);
  const delta = speed * dt * ai.dir;
  ai.block.slide += delta;
  tower._syncBlockRestPositions();
  tower.setHighlight(ai.block, ai.dir);
  tower.applySlideDisturbance(ai.block, delta, 0.14 + tower.instability * 0.2, ai.load);
  audio.woodSlide(0.5);
  if (ai.load.friction > 0.62) audio.woodCreak(ai.load.friction);

  if (Math.abs(ai.block.slide) >= BLOCK_L * 0.92) {
    const b = ai.block;
    const d = ai.dir;
    state.ai = null;
    handleBlockExtracted(b, d);
  }
}

// -------- TACTILE POINTER & ORBIT INTERACTION --------
function raycastBlock(clientX, clientY) {
  const rect = stageEl.getBoundingClientRect();
  ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
  const meshes = tower.getPullableBlocks().map((b) => b.mesh);
  const hits = raycaster.intersectObjects(meshes, false);
  return hits.length ? hits[0].object.userData.block : null;
}

function projectBlockAxis(block) {
  const p0 = new THREE.Vector3();
  block.mesh.getWorldPosition(p0);
  const axis = tower.getBlockAxisWorld(block);
  const p1 = p0.clone().add(axis);
  const s0 = worldToScreen(p0.x, p0.y, p0.z);
  const s1 = worldToScreen(p1.x, p1.y, p1.z);
  const dx = s1.x - s0.x;
  const dy = s1.y - s0.y;
  const len = Math.hypot(dx, dy);
  if (len < 12) {
    // Axis pointing nearly straight into/out of camera: map vertical drag cleanly!
    return { ax: 0, ay: 1, pixPerUnit: 115 };
  }
  return { ax: dx / len, ay: dy / len, pixPerUnit: Math.max(70, len) };
}

stageEl.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button') || state.phase === 'ended') return;
  audio.ensure();
  audio.startMusic();

  ptr.down = true;
  ptr.id = e.pointerId;
  ptr.x0 = e.clientX;
  ptr.y0 = e.clientY;
  ptr.lastX = e.clientX;
  ptr.lastY = e.clientY;
  ptr.committed = false;
  stageEl.setPointerCapture?.(e.pointerId);

  if (state.phase === 'play') {
    const hit = raycastBlock(e.clientX, e.clientY);
    if (hit) {
      dismissIntroHint();
      ptr.mode = 'pull';
      ptr.block = hit;
      ptr.loadInfo = tower.getBlockLoadInfo(hit);
      hit.state = 'sliding';
      const proj = projectBlockAxis(hit);
      ptr.axisScreenX = proj.ax;
      ptr.axisScreenY = proj.ay;
      ptr.axisPixPerUnit = proj.pixPerUnit;
      // Pick intuitive camera-facing extraction side for arrow display
      const camDir = camera.position.clone().normalize();
      const axis = tower.getBlockAxisWorld(hit);
      ptr.slideSign = axis.dot(camDir) >= 0 ? 1 : -1;
      tower.setHighlight(hit, ptr.slideSign);
      audio.woodTap(hit.kind === 'jade' ? 1.35 : hit.kind === 'gold' ? 1.2 : 1.0);

      const bInfo = BLOCK_TYPES[hit.kind];
      const tag = ptr.loadInfo.willBreak
        ? `⚠️ ${ptr.loadInfo.label} LOAD — SLIDE WITH EXTREME CARE!`
        : `${bInfo.label} · ${ptr.loadInfo.label} — SLIDE OUT TO EXTRACT!`;
      setCoach(tag);
      return;
    }
  }

  // Dragging background/sky smoothly orbits 360° around the tower!
  ptr.mode = 'orbit';
  ptr.block = null;
});

stageEl.addEventListener('pointermove', (e) => {
  if (!ptr.down || e.pointerId !== ptr.id) {
    // Desktop subtle hover preview
    if (state.phase === 'play' && e.pointerType === 'mouse') {
      const h = raycastBlock(e.clientX, e.clientY);
      if (h) {
        const camDir = camera.position.clone().normalize();
        const sign = tower.getBlockAxisWorld(h).dot(camDir) >= 0 ? 1 : -1;
        tower.setHighlight(h, sign);
      } else {
        tower.setHighlight(null);
      }
    }
    return;
  }

  const dx = e.clientX - ptr.lastX;
  const dy = e.clientY - ptr.lastY;
  ptr.lastX = e.clientX;
  ptr.lastY = e.clientY;

  if (ptr.mode === 'orbit') {
    dismissIntroHint();
    cam.targetAz -= dx * 0.0085;
    return;
  }

  if (ptr.mode === 'pull' && ptr.block && state.phase === 'play') {
    // Project 2D screen drag onto block's 3D screen-projected axis (1.45x crisp mobile sensitivity!)
    const alongPx = dx * ptr.axisScreenX + dy * ptr.axisScreenY;
    const perpPx = Math.abs(-dx * ptr.axisScreenY + dy * ptr.axisScreenX);
    const deltaSlide = (alongPx / ptr.axisPixPerUnit) * 1.45;

    if (Math.abs(deltaSlide) > 0.001) {
      ptr.block.slide = THREE.MathUtils.clamp(ptr.block.slide + deltaSlide, -BLOCK_L * 1.05, BLOCK_L * 1.05);
      ptr.slideSign = ptr.block.slide >= 0 ? 1 : -1;
      tower._syncBlockRestPositions();
      tower.setHighlight(ptr.block, ptr.slideSign);

      const jerk = Math.min(1.5, perpPx / 28);
      tower.applySlideDisturbance(ptr.block, deltaSlide, jerk, ptr.loadInfo);
      audio.woodSlide(Math.min(1, Math.abs(alongPx) / 14));
      if (ptr.loadInfo.friction > 0.6 || jerk > 0.45) {
        audio.woodCreak(ptr.loadInfo.friction);
      }

      const ratio = Math.abs(ptr.block.slide) / BLOCK_L;
      if (ratio > 0.30) ptr.committed = true;

      // Wild yanking on an already critical tower can tip it mid-pull!
      if (tower.instability >= 1.12 && ratio > 0.45) {
        triggerTowerCollapse(ptr.slideSign * 0.8, 0.5);
        return;
      }

      // Extracted cleanly!
      if (ratio >= 0.78) {
        const extracted = ptr.block;
        const sign = ptr.slideSign;
        ptr.down = false;
        ptr.block = null;
        ptr.mode = null;
        handleBlockExtracted(extracted, sign);
      }
    }
  }
});

function releasePointer(e) {
  if (!ptr.down || (e && ptr.id !== null && e.pointerId !== ptr.id)) return;
  const b = ptr.block;
  const sign = ptr.slideSign;
  ptr.down = false;
  ptr.id = null;
  ptr.block = null;
  ptr.mode = null;

  if (b && b.state === 'sliding' && state.phase === 'play') {
    const ratio = Math.abs(b.slide) / BLOCK_L;
    if (ratio >= 0.50) {
      // Smooth assist snap-out once pulled halfway out!
      handleBlockExtracted(b, sign);
    } else {
      // Gentle "test-nudge" release -> slides softly back into slot so player can inspect another block!
      b.slide = 0;
      b.state = 'stacked';
      tower._syncBlockRestPositions();
      tower.setHighlight(null);
      audio.woodTap(0.82);
      setCoach('TESTED! SLIDE PAST HALFWAY TO EXTRACT — OR TRY ANOTHER!');
    }
  }
}

stageEl.addEventListener('pointerup', releasePointer);
stageEl.addEventListener('pointercancel', releasePointer);
stageEl.addEventListener('wheel', (e) => {
  e.preventDefault();
  cam.userZoom = THREE.MathUtils.clamp(cam.userZoom + Math.sign(e.deltaY) * 0.45, -1.6, 2.2);
  cam.targetRadius = computeIdealRadius();
}, { passive: false });

// Quick 45° Orbit Buttons + Mode + Sound + Replay
rotLeftBtn.addEventListener('click', () => {
  audio.ensure();
  dismissIntroHint();
  cam.targetAz -= Math.PI / 4;
});
rotRightBtn.addEventListener('click', () => {
  audio.ensure();
  dismissIntroHint();
  cam.targetAz += Math.PI / 4;
});
modeBtn.addEventListener('click', () => {
  audio.ensure();
  state.mode = state.mode === 'ai' ? '2p' : 'ai';
  modeLabel.textContent = state.mode === 'ai' ? 'VS AI' : '2P PARTY';
  modeBtn.classList.toggle('p2', state.mode === '2p');
  resetMatch();
  showRewardBanner(state.mode === '2p' ? '🎎 2P PASS & PLAY MODE ACTIVE!' : '🦊 VS MASTER KITSUNE AI!', 'gold');
});
soundBtn.addEventListener('click', () => {
  audio.ensure();
  const muted = audio.toggleMute();
  soundBtn.textContent = muted ? '🔇' : '🔊';
  soundBtn.setAttribute('aria-pressed', String(!muted));
});
replayBtn.addEventListener('click', () => {
  audio.ensure();
  resetMatch();
});

// -------- 2D FX OVERLAY --------
function draw2DOverlay(dt) {
  fxCtx.clearRect(0, 0, stageW, stageH);

  // Flying golden origami stars arcing into top Score Pill
  for (let i = flyingStars.length - 1; i >= 0; i--) {
    const s = flyingStars[i];
    s.t += dt / s.dur;
    if (s.t < 0) continue;
    if (s.t >= 1) {
      flyingStars.splice(i, 1);
      audio.coinTick(s.idx);
      scorePill.classList.remove('bump');
      void scorePill.offsetWidth;
      scorePill.classList.add('bump');
      continue;
    }
    const u = 1 - s.t;
    const x = u * u * s.x0 + 2 * u * s.t * s.cx + s.t * s.t * s.tx;
    const y = u * u * s.y0 + 2 * u * s.t * s.cy + s.t * s.t * s.ty;
    fxCtx.save();
    fxCtx.translate(x, y);
    fxCtx.rotate(s.t * 5.5);
    fxCtx.fillStyle = '#ffe278';
    fxCtx.strokeStyle = '#5c320c';
    fxCtx.lineWidth = 2;
    fxCtx.beginPath();
    for (let k = 0; k < 8; k++) {
      const r = k % 2 === 0 ? 8 : 3.2;
      const a = (k / 8) * Math.PI * 2;
      if (k === 0) fxCtx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else fxCtx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    fxCtx.closePath();
    fxCtx.fill();
    fxCtx.stroke();
    fxCtx.restore();
  }

  // Crisp gold-lacquer floating popups
  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];
    p.life += dt;
    if (p.life >= p.ttl) { popups.splice(i, 1); continue; }
    const k = p.life / p.ttl;
    p.y += p.vy * dt * (1 - k * 0.55);
    const alpha = k > 0.72 ? (1 - k) / 0.28 : 1;
    const pop = k < 0.16 ? 0.72 + (k / 0.16) * 0.36 : 1.0;

    fxCtx.save();
    fxCtx.globalAlpha = Math.max(0, alpha);
    fxCtx.font = `900 ${Math.round(16 * p.scale * pop)}px "Segoe UI", system-ui, sans-serif`;
    fxCtx.textAlign = 'center';
    fxCtx.lineJoin = 'round';
    fxCtx.lineWidth = 5;
    fxCtx.strokeStyle = 'rgba(14, 10, 18, 0.94)';
    fxCtx.strokeText(p.text, p.x, p.y);
    fxCtx.fillStyle = p.color;
    fxCtx.fillText(p.text, p.x, p.y);
    fxCtx.restore();
  }
}

// -------- MAIN 60 FPS LOOP --------
let lastTime = performance.now();

function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  let simDt = rawDt;
  if (state.slowMo > 0) {
    state.slowMo = Math.max(0, state.slowMo - rawDt);
    simDt = rawDt * 0.25;
  }

  state.fx.gold = Math.max(0, state.fx.gold - rawDt * 1.15);
  state.fx.flash = Math.max(0, state.fx.flash - rawDt * 2.4);
  cam.shake = Math.max(0, cam.shake - rawDt * 1.35);

  if (state.displayScore < state.score) {
    state.displayScore = Math.min(state.score, state.displayScore + Math.max(10, Math.ceil((state.score - state.displayScore) * rawDt * 10)));
    scoreVal.textContent = String(state.displayScore);
  }

  if (state.phase === 'ai') updateAI(simDt);

  const res = tower.update(simDt, diorama, audio);
  if (!tower.collapsed) {
    updateBalanceUI(res.danger);
    state.fx.danger = res.danger > 0.65 ? (res.danger - 0.65) * 1.8 : 0;
  }
  diorama.update(simDt);

  // Smooth inertial 360° cinematic camera
  cam.az += (cam.targetAz - cam.az) * Math.min(1, rawDt * 7.5);
  cam.radius += (cam.targetRadius - cam.radius) * Math.min(1, rawDt * 5.0);
  cam.lookY += (cam.targetLookY - cam.lookY) * Math.min(1, rawDt * 3.5);
  if (state.phase === 'ended') cam.targetAz += rawDt * 0.16;

  const sx = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake * 0.35 : 0;
  const sy = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake * 0.28 : 0;
  const camY = cam.lookY + 1.85;
  camera.position.set(
    Math.sin(cam.az) * cam.radius + sx,
    camY + sy,
    Math.cos(cam.az) * cam.radius
  );
  camera.lookAt(0, cam.lookY, 0);

  postfx.render(scene, camera, state.fx, reducedMotion);
  draw2DOverlay(rawDt);
}

resetMatch();
requestAnimationFrame(tick);
