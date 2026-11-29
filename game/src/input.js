// Tumbleworks input — mouse-first controls, keyboard only as shortcuts.
// Left mouse is the whole game: drag to place a beam/rope/spring, click to
// drop a ball/box/wheel, drag a body to grab it, click a bomb to blow it.
// Right mouse drags erase. Orientation check (2026-11-29): the yard's left
// platform is where the player builds, the pit is in the middle, the target
// tower and finish flag are on the RIGHT — verified in the playtest log.

import { spawnBeam, spawnBox, spawnBall, spawnWheel, spawnRope, spawnSpring } from './materials.js';

export const TOOLS = [
  { id: 'beam',   label: 'Beam',   key: '1', hint: 'Drag to place a wooden beam' },
  { id: 'plank',  label: 'Plank',  key: '2', hint: 'Drag to place a metal plank' },
  { id: 'box',    label: 'Crate',  key: '3', hint: 'Click to drop a wooden crate' },
  { id: 'ball',   label: 'Ball',   key: '4', hint: 'Click to drop a heavy ball' },
  { id: 'wheel',  label: 'Wheel',  key: '5', hint: 'Click to drop a rolling wheel' },
  { id: 'rope',   label: 'Rope',   key: '6', hint: 'Drag to hang a rope' },
  { id: 'spring', label: 'Spring', key: '7', hint: 'Drag to place a bouncy spring' },
  { id: 'bomb',   label: 'Bomb',   key: '8', hint: 'Click to plant a bomb (explodes in 1s)' },
  { id: 'grab',   label: 'Grab',   key: '9', hint: 'Drag any body to move it' },
  { id: 'erase',  label: 'Erase',  key: '0', hint: 'Click a body to remove it' },
];

const DRAG_TOOLS = new Set(['beam', 'plank', 'rope', 'spring']);

export function createInput(state, canvas) {
  let mouse = { x: 0, y: 0, down: false, button: 0 };
  let dragStart = null;      // world coords where a drag began
  let grabbed = null;        // {point, group} while grabbing
  let grabOffset = { x: 0, y: 0 };

  function toWorld(ev) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = 1600 / rect.width;
    const scaleY = 900 / rect.height;
    return {
      x: (ev.clientX - rect.left) * scaleX,
      y: (ev.clientY - rect.top) * scaleY,
    };
  }

  function nearestPoint(w, maxDist = 34) {
    let best = null, bestD = maxDist;
    for (const p of state.world.points) {
      const d = Math.hypot(p.x - w.x, p.y - w.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  function placeAt(tool, w) {
    const world = state.world;
    if (tool === 'box') {
      const s = spawnBox(world, w.x, w.y, 52, 'wood');
      state.shapes.set(s.group, s);
      state.audio.place();
    } else if (tool === 'ball') {
      const s = spawnBall(world, w.x, w.y, 16);
      state.shapes.set(s.group, s);
      state.audio.place();
    } else if (tool === 'wheel') {
      const s = spawnWheel(world, w.x, w.y, 22);
      state.shapes.set(s.group, s);
      state.audio.place();
    } else if (tool === 'bomb') {
      state.bombs.push({ x: w.x, y: w.y, t: 1.0 });
      state.audio.pop();
    }
  }

  function finishDrag(tool, from, to) {
    const world = state.world;
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    if (len < 12) { placeAt(tool === 'plank' ? 'box' : tool, to); return; }
    if (tool === 'beam' || tool === 'plank') {
      const mat = tool === 'plank' ? 'metal' : 'wood';
      const s = spawnBeam(world, from.x, from.y, to.x, to.y, mat);
      if (!s.degenerate) state.shapes.set(s.group, s);
    } else if (tool === 'rope') {
      const segs = Math.max(4, Math.min(14, Math.round(len / 26)));
      const s = spawnRope(world, from.x, from.y, to.x, to.y, segs);
      state.shapes.set(s.group, s);
    } else if (tool === 'spring') {
      const s = spawnSpring(world, from.x, from.y, to.x, to.y);
      if (!s.degenerate) state.shapes.set(s.group, s);
    }
    state.audio.place();
  }

  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

  canvas.addEventListener('mousedown', (ev) => {
    state.audio.unlock();
    const w = toWorld(ev);
    mouse = { ...w, down: true, button: ev.button };
    if (ev.button === 2) { // right mouse always erases
      const p = nearestPoint(w, 40);
      if (p) eraseGroup(p);
      dragStart = { ...w, erase: true };
      return;
    }
    const tool = state.tool;
    if (tool === 'grab') {
      const p = nearestPoint(w, 44);
      if (p && p.invMass > 0) {
        grabbed = p;
        grabOffset = { x: p.x - w.x, y: p.y - w.y };
      }
      return;
    }
    if (tool === 'erase') {
      const p = nearestPoint(w, 40);
      if (p) eraseGroup(p);
      return;
    }
    if (DRAG_TOOLS.has(tool)) {
      dragStart = { ...w };
      state.preview = { kind: tool, x1: w.x, y1: w.y, x2: w.x, y2: w.y };
    } else {
      placeAt(tool, w);
    }
  });

  canvas.addEventListener('mousemove', (ev) => {
    const w = toWorld(ev);
    mouse.x = w.x; mouse.y = w.y;
    if (dragStart?.erase) {
      const p = nearestPoint(w, 40);
      if (p) eraseGroup(p);
      return;
    }
    if (dragStart && state.preview) {
      state.preview.x2 = w.x; state.preview.y2 = w.y;
    }
    if (grabbed) {
      // pull the grabbed point toward the cursor (springy, so it feels heavy)
      const tx = w.x + grabOffset.x, ty = w.y + grabOffset.y;
      const k = 0.35;
      grabbed.x += (tx - grabbed.x) * k;
      grabbed.y += (ty - grabbed.y) * k;
      grabbed.px = grabbed.x - (tx - grabbed.px) * 0.1;
      grabbed.py = grabbed.y - (ty - grabbed.py) * 0.1;
    }
  });

  window.addEventListener('mouseup', (ev) => {
    mouse.down = false;
    if (dragStart && !dragStart.erase && state.preview) {
      const w = toWorld(ev);
      finishDrag(state.tool, { x: state.preview.x1, y: state.preview.y1 }, w);
    }
    dragStart = null;
    state.preview = null;
    grabbed = null;
  });

  window.addEventListener('keydown', (ev) => {
    if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
    const tool = TOOLS.find((t) => t.key === ev.key);
    if (tool) { state.setTool(tool.id); return; }
    if (ev.key === ' ' ) { ev.preventDefault(); state.togglePause(); }
    if (ev.key === 'c' || ev.key === 'C') state.clearPlayerBuilds();
    if (ev.key === 't' || ev.key === 'T') state.testCart();
  });

  function eraseGroup(p) {
    const shape = state.shapes.get(p.group);
    if (shape && shape.kind === 'cart') return; // the cart is not erasable
    if (shape && shape.kind === 'targetTower') return;
    state.world.removeGroup(p.group);
    state.shapes.delete(p.group);
    state.audio.click();
  }

  return { get mouse() { return mouse; } };
}
