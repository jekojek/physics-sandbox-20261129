// Tumbleworks part factory — every buildable piece is made of engine points
// and constraints, so everything the player builds obeys the same physics
// and can break the same way. A "group" id ties one shape's points together
// so grab/delete move the whole shape.

import { Point, Constraint } from './engine.js';

export function link(world, a, b, material, group, rest = null) {
  const c = new Constraint(a, b, material, rest);
  c.group = group;
  world.addConstraint(c);
  return c;
}

function pin(world, x, y, radius, mass, group) {
  const p = new Point(x, y, radius, mass);
  p.group = group;
  world.addPoint(p);
  return p;
}

// Find an existing joint point near (x, y) — beams snap to joints, so two
// beams placed end to end share one point and form a real structure
// instead of 25 loose sticks that fall apart (the first bridge did).
export function nearestJoint(world, x, y, maxDist = 28) {
  let best = null, bestD = maxDist;
  for (const p of world.points) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function endpoint(world, x, y, radius, mass, group) {
  return nearestJoint(world, x, y) ?? pin(world, x, y, radius, mass, group);
}

// A wooden crate: 4 corners + edge sticks + both diagonals (rigid-ish).
// There is deliberately NO centre point: an earlier centre point (radius
// 18-26) acted as a pendulum inside the box and tore stacked towers apart
// within seconds. The corners alone hold a stack up, and a ball or wheel
// rests on a crate through its edge sticks (see collideBeams).
export function spawnBox(world, cx, cy, size = 52, material = 'wood') {
  const g = world.newGroup();
  const h = size / 2;
  const corners = [
    pin(world, cx - h, cy - h, 6, 1.2, g),
    pin(world, cx + h, cy - h, 6, 1.2, g),
    pin(world, cx + h, cy + h, 6, 1.2, g),
    pin(world, cx - h, cy + h, 6, 1.2, g),
  ];
  // Corners collide with beams (so a crate rests on a bridge deck) but
  // never with another crate's edges: a corner 2 px from a neighbour's
  // edge would otherwise be shoved sideways every pass. Their circle
  // radius is 1, so stacked crates touch without shoving each other.
  // Top/bottom flags are for the stacking contact (see collideCircles):
  // a stack is always a bottom corner resting on a top corner, and the
  // two corners coincide, so "which is above" cannot be read off y.
  for (let i = 0; i < corners.length; i++) {
    const p = corners[i];
    p.beamCollide = true;
    p.collideRadius = 1;
    p.crateCorner = true;
    p.isTopCorner = i < 2;
    p.isBottomCorner = i >= 2;
  }
  const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
  for (const [i, j] of edges) {
    const c = link(world, corners[i], corners[j], material, g);
    c.isCrateEdge = true;
  }
  return { group: g, points: corners, kind: 'box', size, material };
}

// A heavy ball: one big circle point.
export function spawnBall(world, x, y, radius = 16) {
  const g = world.newGroup();
  const p = pin(world, x, y, radius, radius * 0.09, g);
  return { group: g, points: [p], kind: 'ball', radius };
}

// A wheel: one circle point; render draws spokes from its spin.
export function spawnWheel(world, x, y, radius = 22) {
  const g = world.newGroup();
  const p = pin(world, x, y, radius, radius * 0.07, g);
  p.isWheel = true;
  return { group: g, points: [p], kind: 'wheel', radius };
}

// A plank/beam between two dragged endpoints. Endpoints snap to a nearby
// joint (within 28 px), so beams join into structures.
export function spawnBeam(world, x1, y1, x2, y2, material = 'wood') {
  const g = world.newGroup();
  const a = endpoint(world, x1, y1, 5, 0.8, g);
  const b = endpoint(world, x2, y2, 5, 0.8, g);
  if (a === b) return { group: g, points: [a, b], kind: 'beam', material, degenerate: true };
  link(world, a, b, material, g);
  return { group: g, points: [a, b], kind: 'beam', material };
}

// A rope: a chain of small points, floppy (only pulls, never pushes).
// Its ends snap to nearby joints, so a rope can hang from a beam.
export function spawnRope(world, x1, y1, x2, y2, segments = 8) {
  const g = world.newGroup();
  const pts = [];
  const first = endpoint(world, x1, y1, 3, 0.25, g);
  const last = endpoint(world, x2, y2, 3, 0.25, g);
  pts.push(first);
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    pts.push(pin(world, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 3, 0.25, g));
  }
  pts.push(last);
  for (let i = 0; i < segments; i++) link(world, pts[i], pts[i + 1], 'rope', g);
  return { group: g, points: pts, kind: 'rope' };
}

// A spring: two ends joined by a soft, stretchy constraint.
export function spawnSpring(world, x1, y1, x2, y2) {
  const g = world.newGroup();
  const a = endpoint(world, x1, y1, 6, 0.9, g);
  const b = endpoint(world, x2, y2, 6, 0.9, g);
  if (a === b) return { group: g, points: [a, b], kind: 'spring', degenerate: true };
  link(world, a, b, 'spring', g);
  return { group: g, points: [a, b], kind: 'spring' };
}

// The test cart: a chassis box on two driven wheels. drive() pushes the
// wheels forward while the cart is on the ground; the wheels spin visually.
export function spawnCart(world, x, y) {
  const g = world.newGroup();
  const r = 20;
  const wheelL = pin(world, x - 34, y, r, 1.4, g);
  const wheelR = pin(world, x + 34, y, r, 1.4, g);
  // Wheels roll on beams; the beam friction in collideBeams (which stops
  // a resting crate sliding off) would glue them to the deck. They are
  // exempt from it.
  wheelL.isWheel = true;
  wheelR.isWheel = true;
  const topL = pin(world, x - 34, y - 34, 6, 0.8, g);
  const topR = pin(world, x + 34, y - 34, 6, 0.8, g);
  const mid = pin(world, x, y - 34, 6, 0.8, g);
  for (const p of [topL, topR, mid]) p.beamCollide = false; // chassis points
  // must never be pushed by the cart's own beams (the mid point sits on
  // the top chord: distance 0 shoved it straight up every pass)
  const pts = [wheelL, wheelR, topL, topR, mid];
  const pairs = [[0, 1], [0, 2], [1, 3], [2, 3], [2, 4], [3, 4], [0, 4], [1, 4], [0, 3], [1, 2]];
  for (const [i, j] of pairs) link(world, pts[i], pts[j], 'metal', g);
  return {
    group: g, points: pts, kind: 'cart',
    wheels: [wheelL, wheelR], spin: 0,
    drive(world, dt, force, maxSpeed) {
      // dt-scaled: drive() runs once per rendered frame, and headless
      // browsers can run frames far faster than 60 fps, so an unscaled
      // force would make the cart 5x faster there than on a real screen.
      const scale = dt * 60;
      for (const w of this.wheels) {
        const v = w.velocity(dt);
        if (v.x < maxSpeed) w.addForce(force * scale, 0);
      }
    },
    centre() {
      return { x: (wheelL.x + wheelR.x) / 2, y: (topL.y + topR.y) / 2 };
    },
  };
}

// The knockdown target: a pre-built tower of crates with a star on top.
// Boxes are spaced EXACTLY one box apart (52 px): an upper box's bottom
// corners then sit exactly on the lower boxes' top corners, which is what
// holds the pyramid up — with a 2 px gap the corners hover 25 px from any
// support and the whole tower sinks and spreads across the yard.
export function spawnTargetTower(world, baseX, baseY) {
  const boxes = [];
  const s = 52;
  // 3-2-1 pyramid, each crate its own group so it can tumble apart.
  const rows = [[0, 1, 2], [0, 1], [0]];
  rows.forEach((row, r) => {
    row.forEach((_, i) => {
      const cx = baseX + (i - (row.length - 1) / 2) * s;
      const cy = baseY - s / 2 - r * s;
      boxes.push(spawnBox(world, cx, cy, s, 'wood'));
    });
  });
  // The bottom row is the foundation: pinned to the ground. A free
  // pyramid sinks — every level's weight presses the one below through
  // its own contact, and the stack settles into a flat pile. Pinning the
  // foundation lets the upper rows rest on it (the vertical corner
  // contact holds them) while a bomb or a hard shove still breaks the
  // upper rows loose. The star sits on top, so knocking the top off
  // still counts.
  for (let i = 0; i < 3; i++) {
    for (const p of boxes[i].points) p.invMass = 0;
  }
  return { kind: 'targetTower', boxes, baseX, baseY, topY: baseY - 3 * s };
}
