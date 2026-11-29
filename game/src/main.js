// Tumbleworks main — wires the engine, the renderer, the input and the DOM
// UI together and runs the game loop. The state object is the one place the
// whole game reads from; the screenshot script reaches it through
// window.__tumble.

import { CONFIG } from './config.js';
import { World, Point } from './engine.js';
import { spawnCart, spawnTargetTower } from './materials.js';
import { createChallenges, updateChallenges } from './challenges.js';
import { createRenderer } from './render.js';
import { createAudio } from './audio.js';
import { createInput, TOOLS } from './input.js';
import { SCENES } from './scenes.js';

const canvas = document.getElementById('game');
const toolbar = document.getElementById('toolbar');
const challengeList = document.getElementById('challenges');
const starsEl = document.getElementById('stars');
const hintEl = document.getElementById('hint');
const bannerState = { banner: null };

const world = new World(CONFIG);
const audio = createAudio();
const renderer = createRenderer(canvas);

const state = {
  config: CONFIG,
  world,
  audio,
  shapes: new Map(),          // group id -> shape (box/ball/wheel/beam/...)
  tool: 'beam',
  preview: null,
  banner: null,
  cart: null,
  cartTesting: false,
  cartTimer: 0,
  targetTower: null,
  targetGroups: new Set(), // groups of the knockdown target's crates
  towerHold: 0,
  bombs: [],
  challenges: createChallenges(CONFIG),
  paused: false,
  gravityMode: 0,             // 0 normal, 1 low, 2 zero, 3 reverse
  wind: 0,
  ...bannerState,
};

world.onBreak = (c, x, y) => audio.snap(Math.min(1.4, 0.5 + c.strain));
world.onImpact = (x, y, strength) => {
  audio.thud(strength / 500);
  if (strength > 420) world.spawnDebris(x, y, 'dust', 3);
};

// The cart's drive runs inside every physics substep, with that
// substep's own duration — never once per rendered frame after the step,
// where its force would land in the next frame's first substep only.
world.onSubstep = (h) => {
  if (state.cartTesting && state.cart) {
    state.cart.driveStep(h, CONFIG.cart.driveForce, CONFIG.cart.maxSpeed);
  }
};

// ---- the yard's permanent furniture: the knockdown target on the right ----
function placeTargetTower() {
  state.targetTower = spawnTargetTower(world, 1330, 760);
  state.targetGroups = new Set(state.targetTower.boxes.map((b) => b.group));
  for (const b of state.targetTower.boxes) state.shapes.set(b.group, b);
}
placeTargetTower();

// ---- anchor pegs at the pit edges: pinned points a beam endpoint snaps
// to, so a player-built bridge can hang from the yards. Two per side: one
// at ground level, one on a post top (the truss's top chord ends there).
function placeAnchors() {
  state.anchors = [];
  for (const [x, y] of [[620, 770], [612, 700], [980, 770], [988, 700]]) {
    const p = new Point(x, y, 6, 1, true);
    p.ghost = true;
    p.permanent = true; // erase can never take a peg (and with it, the
                         // other three that used to share its group)
    world.addPoint(p);
    state.anchors.push(p);
  }
}
placeAnchors();

// ---- toolbar ----
function buildToolbar() {
  for (const tool of TOOLS) {
    const btn = document.createElement('button');
    btn.className = 'tool';
    btn.dataset.tool = tool.id;
    btn.innerHTML = `<b>${tool.label}</b><span>${tool.key}</span>`;
    btn.title = `${tool.label} — ${tool.hint}`;
    btn.addEventListener('click', () => setTool(tool.id));
    toolbar.appendChild(btn);
  }
  setTool('beam');
}

function setTool(id) {
  state.tool = id;
  for (const btn of toolbar.querySelectorAll('.tool')) {
    btn.classList.toggle('active', btn.dataset.tool === id);
  }
  const tool = TOOLS.find((t) => t.id === id);
  hintEl.textContent = tool ? tool.hint : '';
}
state.setTool = setTool;

// ---- challenges panel ----
function renderChallenges() {
  challengeList.innerHTML = '';
  for (const c of state.challenges.list) {
    const div = document.createElement('div');
    div.className = 'challenge' + (c.done ? ' done' : '');
    div.innerHTML = `
      <div class="challenge-title">${c.done ? '★ ' : ''}${c.title}</div>
      <div class="challenge-hint">${c.hint}</div>
      <div class="progress"><i style="width:${Math.round(c.progress * 100)}%"></i></div>`;
    challengeList.appendChild(div);
  }
  starsEl.textContent = `★ ${state.challenges.stars}`;
}

// ---- buttons ----
function wireButtons() {
  const $ = (id) => document.getElementById(id);
  $('btn-test').addEventListener('click', () => state.testCart());
  $('btn-pause').addEventListener('click', () => state.togglePause());
  $('btn-clear').addEventListener('click', () => state.clearPlayerBuilds());
  $('btn-gravity').addEventListener('click', () => state.cycleGravity());
  $('btn-sound').addEventListener('click', (ev) => {
    const on = audio.toggle();
    ev.currentTarget.textContent = on ? '🔊 Sound' : '🔇 Muted';
  });
  $('btn-help').addEventListener('click', () => {
    document.getElementById('help').classList.toggle('open');
  });
  document.querySelectorAll('.wind-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.wind = Number(btn.dataset.wind);
      // The buttons used to update only state.wind while the engine
      // reads world.wind, so wind never moved anything. One value,
      // written to the world at the same time.
      world.wind = state.wind;
      document.querySelectorAll('.wind-btn').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });
}

state.togglePause = () => {
  state.paused = !state.paused;
  world.paused = state.paused;
  document.getElementById('btn-pause').textContent = state.paused ? '▶ Resume' : '⏸ Pause';
};

state.cycleGravity = () => {
  const modes = [
    { scale: 1, label: 'Gravity: Normal' },
    { scale: 0.35, label: 'Gravity: Low' },
    { scale: 0, label: 'Gravity: Zero-G' },
    { scale: -1, label: 'Gravity: Reverse!' },
  ];
  state.gravityMode = (state.gravityMode + 1) % modes.length;
  const m = modes[state.gravityMode];
  world.gravityScale = m.scale;
  document.getElementById('btn-gravity').textContent = '🌍 ' + m.label;
  state.banner = { text: m.label, at: world.time };
  audio.click();
};

state.clearPlayerBuilds = () => {
  // everything the player built, plus balls and the cart — the target tower stays
  const keep = new Set();
  for (const b of state.targetTower.boxes) keep.add(b.group);
  for (const [g, shape] of [...state.shapes]) {
    if (!keep.has(g)) {
      world.removeGroup(g);
      state.shapes.delete(g);
    }
  }
  if (state.cart) { world.removeGroup(state.cart.group); state.shapes.delete(state.cart.group); state.cart = null; }
  state.cartTesting = false;
  state.cartTimer = 0;
  state.bombs = [];
  // Progress is part of the run being cleared: a bridge bar left over
  // from a cart that no longer exists, or a tower hold from a tower
  // that was just erased, would otherwise greet the next attempt.
  // Finished challenges stay finished — only unfinished progress resets.
  state.towerHold = 0;
  for (const c of state.challenges.list) if (!c.done) c.progress = 0;
  audio.click();
};

state.testCart = () => {
  if (state.cart) {
    world.removeGroup(state.cart.group);
    state.shapes.delete(state.cart.group);
  }
  const cart = spawnCart(world, 150, 700);
  state.shapes.set(cart.group, cart);
  state.cart = cart;
  state.cartTesting = true;
  state.cartTimer = 0;
  audio.pop();
};

// ---- bombs ----
function updateBombs(dt) {
  for (const b of state.bombs) b.t -= dt;
  const due = state.bombs.filter((b) => b.t <= 0);
  state.bombs = state.bombs.filter((b) => b.t > 0);
  for (const b of due) {
    world.explode(b.x, b.y, dt / CONFIG.substeps);
    audio.boom();
    state.banner = { text: '💥 BOOM!', at: world.time };
  }
}

function drawBombs(ctx) {
  // drawn on top of the canvas by the renderer's transform: reuse it here
  const dpr = window.devicePixelRatio || 1;
  const scale = canvas.width / 1600 / dpr;
  ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
  for (const b of state.bombs) {
    const r = 14 + (1 - b.t) * 10;
    ctx.fillStyle = '#222';
    ctx.beginPath(); ctx.arc(b.x, b.y, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff5c5c';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.t.toFixed(1), b.x, b.y - 20);
    ctx.strokeStyle = 'rgba(255,92,92,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, Math.PI * 2); ctx.stroke();
  }
}

// ---- game loop ----
// Physics runs on a FIXED timestep. The verlet solver's implicit velocity
// is one substep's displacement, so a substep of 16.6 ms and one of
// 16.8 ms mean different velocities for the same motion — and real frame
// times jitter by that much every frame. The knockdown tower, a stack
// resting on 11 px contact snaps, amplifies the jitter until a crate
// walks off: measured in Node, ±0.5% frame jitter self-collapses the
// tower 4 times in 10 runs, ±0.1% still 2 in 10, while exact 1/60 s
// steps never collapse. The accumulator below steps the world in exact
// 1/60 s quanta, so the browser follows the same trajectory the fixed-dt
// harness verified; wall-clock timers (bombs, cart timer, challenge
// ticks) still use real elapsed time. At most 3 steps per frame, and a
// long hitch drops its backlog instead of queuing a catch-up spiral.
const STEP = 1 / 60;
let acc = 0;
let last = performance.now();
let challengeTick = 0;

function frame(now) {
  const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
  last = now;
  if (!state.paused) {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 3) {
      world.step(STEP);
      acc -= STEP;
      n++;
    }
    if (n === 3) acc = 0;
    updateBombs(dt);
    // drive the cart while it is testing
    if (state.cartTesting && state.cart) {
      state.cartTimer += dt;
      // Parked in the pit: both wheels over the pit span and down on its
      // floor (wheel centres ~860 there, vs ~740 rolling on a yard).
      // The old check on the chassis centre (y > 850) never fired — a
      // cart resting on the pit floor sits at centre y ≈ 826.
      const inPit = state.cart.wheels.every((w) => w.x > CONFIG.pit.x1 && w.x < CONFIG.pit.x2 && w.y > CONFIG.pit.floorY - 40);
      if (inPit || state.cartTimer > 14) {
        // fell in the pit or ran out of time: park it, player can retest
        state.cartTesting = false;
      }
    }
    challengeTick += dt;
    if (challengeTick > 0.25) {
      // Pass the time that actually elapsed, not a fixed 0.25: the tick
      // overshoots, and the tower hold was undercounting every sample.
      const elapsed = challengeTick;
      challengeTick = 0;
      const won = updateChallenges(state.challenges, state, elapsed);
      for (const id of won) {
        const c = state.challenges.byId(id);
        state.banner = { text: `★ ${c.title} — complete! +3 stars`, at: world.time };
        audio.win();
      }
      renderChallenges();
    }
  }
  renderer.draw(state);
  drawBombs(canvas.getContext('2d'));
  requestAnimationFrame(frame);
}

// ---- boot ----
buildToolbar();
wireButtons();
renderChallenges();
createInput(state, canvas);
renderer.resizeToFit();
window.addEventListener('resize', renderer.resizeToFit);

// Demo scenes for screenshots (?shot=cover|bridge|tower|yard). The scene is
// built from the same factory functions the player uses, then the physics
// runs; the shot script waits for scene.waitSeconds (or its `until` test).
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
let sceneInfo = null;
if (shot && SCENES[shot]) {
  sceneInfo = SCENES[shot](state);
  renderChallenges();
}

// Exposed for the screenshot/playtest script only.
window.__tumble = {
  state,
  scene: sceneInfo,
  cartX: () => (state.cart ? state.cart.centre().x : null),
  counts: () => ({ points: world.points.length, constraints: world.constraints.length }),
  ready: true,
};

requestAnimationFrame(frame);
