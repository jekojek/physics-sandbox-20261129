// Tumbleworks physics engine — a small verlet integrator written for this
// game. Bodies are points; shapes are points joined by constraints (sticks).
// A stick snaps when it stays stretched past its material's break strain,
// which is what makes towers tumble and bridges collapse instead of bending
// forever. Circles (balls, wheels, box corners) collide with the static
// ground segments and with each other. No library, no copy of another
// engine: the solver below is the whole of it.

export class Point {
  constructor(x, y, radius = 4, mass = 1, pinned = false) {
    this.x = x; this.y = y;
    this.px = x; this.py = y;      // previous position (verlet)
    this.radius = radius;
    this.mass = mass;
    this.invMass = pinned ? 0 : 1 / mass;
    this.pinned = pinned;
    this.fx = 0; this.fy = 0;      // accumulated external force this step
    this.group = -1;               // body id, for grab/delete of a whole shape
    this.dead = false;
    this.beamCollide = true;       // false for points that must never be
                                   // pushed by beam segments (box corners
                                   // beside a neighbour's edge, cart chassis)
    this.ghost = false;            // true: snap target only, never collides
                                   // (anchor pegs — a physical peg at the
                                   // pit edge would bollard-block the cart)
    this.collideRadius = radius;   // circle radius used by collideCircles;
                                   // a box corner's visual radius is 7 but
                                   // its collision radius is 1, so two
                                   // crates 2 px apart do not shove each
                                   // other 12 px apart 10 times a frame
  }
  velocity(dt) { return { x: (this.x - this.px) / dt, y: (this.y - this.py) / dt }; }
  addForce(fx, fy) { this.fx += fx; this.fy += fy; }
  kick(vx, vy, dt) { this.px = this.x - vx * dt; this.py = this.y - vy * dt; }
}

export class Constraint {
  constructor(a, b, material = 'wood', restLength = null) {
    this.a = a; this.b = b;
    this.material = material;
    this.rest = restLength ?? Math.hypot(b.x - a.x, b.y - a.y);
    this.strain = 0;               // |len - rest| / rest, updated each solve
    this.overFrames = 0;           // consecutive frames past break strain
    this.dead = false;
    this.group = -1;
  }
}

export class World {
  constructor(config) {
    this.config = config;
    this.points = [];
    this.constraints = [];
    this.particles = [];           // {x,y,vx,vy,life,color,size}
    this.bombs = [];               // pending explosions {x,y,t}
    this.time = 0;
    this.gravityScale = 1;
    this.wind = 0;                 // px/s^2 horizontal
    this.paused = false;
    this.onBreak = null;           // (constraint, x, y) => void
    this.onImpact = null;          // (x, y, strength) => void
    this.nextGroup = 1;
  }

  addPoint(p) { this.points.push(p); return p; }
  addConstraint(c) { this.constraints.push(c); return c; }
  newGroup() { return this.nextGroup++; }

  removeGroup(groupId) {
    for (const p of this.points) if (p.group === groupId) p.dead = true;
    for (const c of this.constraints) if (c.group === groupId) c.dead = true;
    this.compact();
  }
  removePoint(p) {
    p.dead = true;
    for (const c of this.constraints) if (c.a === p || c.b === p) c.dead = true;
    this.compact();
  }
  compact() {
    this.points = this.points.filter((p) => !p.dead);
    this.constraints = this.constraints.filter((c) => !c.dead);
  }

  explode(x, y) {
    const { radius, impulse, breakRadius } = this.config.bomb;
    for (const p of this.points) {
      const dx = p.x - x, dy = p.y - y;
      const d = Math.hypot(dx, dy);
      if (d < radius && d > 1 && p.invMass > 0) {
        const f = impulse * (1 - d / radius);
        p.kick((dx / d) * f, (dy / d) * f - f * 0.35, 1 / 60);
      }
    }
    for (const c of this.constraints) {
      const mx = (c.a.x + c.b.x) / 2, my = (c.a.y + c.b.y) / 2;
      if (Math.hypot(mx - x, my - y) < breakRadius) {
        c.dead = true;
        this.spawnDebris(mx, my, c.material, 4);
        if (this.onBreak) this.onBreak(c, mx, my);
      }
    }
    this.compact();
    this.spawnDebris(x, y, 'blast', 26);
  }

  spawnDebris(x, y, kind, n) {
    const colors = {
      wood: ['#b07a3e', '#8a5f2c', '#d9a55f'],
      metal: ['#8fa3b5', '#6b7f92', '#c3d2de'],
      rope: ['#d8c690', '#a89468'],
      blast: ['#ffcf5c', '#ff8a3c', '#5c5c5c', '#ff5c5c'],
      dust: ['#cbb98f', '#b3a37e'],
    }[kind] ?? ['#ffffff'];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 260;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
        life: 0.5 + Math.random() * 0.7, age: 0,
        color: colors[(Math.random() * colors.length) | 0],
        size: 2 + Math.random() * 4,
      });
    }
  }

  step(dt) {
    if (this.paused) return;
    const cfg = this.config;
    const sub = cfg.substeps;
    const h = dt / sub;
    for (let s = 0; s < sub; s++) this.substep(h);
    this.time += dt;
    // particles
    for (const pt of this.particles) {
      pt.age += dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vy += cfg.gravity * 0.6 * dt;
      pt.vx *= 0.98;
    }
    this.particles = this.particles.filter((pt) => pt.age < pt.life);
  }

  substep(h) {
    const cfg = this.config;
    const g = cfg.gravity * this.gravityScale;
    // integrate
    for (const p of this.points) {
      if (p.invMass === 0) continue;
      const vx = (p.x - p.px) * cfg.airDrag;
      const vy = (p.y - p.py) * cfg.airDrag;
      p.px = p.x; p.py = p.y;
      p.x += vx + (p.fx * p.invMass + this.wind) * h * h;
      p.y += vy + (p.fy * p.invMass + g) * h * h;
      p.fx = 0; p.fy = 0;
    }
    // relax constraints (only the sticks: iterating collisions here too
    // pushed resting corners out 10 times a frame, each push inventing
    // velocity, until stacked crates scattered across the yard)
    for (let it = 0; it < cfg.iterations; it++) {
      for (const c of this.constraints) this.solveConstraint(c);
    }
    // collisions, once per substep, after the sticks have settled
    this.collideGround();
    this.collideCircles();
    this.collideBeams();
    this.applyGroundFriction();
    // breakage: a stick stretched past its material limit for 2 frames snaps
    for (const c of this.constraints) {
      const mat = cfg.materials[c.material] ?? cfg.materials.wood;
      const lim = mat.breakStrain;
      if (c.strain > lim) {
        c.overFrames++;
        if (c.overFrames >= 2) {
          c.dead = true;
          const mx = (c.a.x + c.b.x) / 2, my = (c.a.y + c.b.y) / 2;
          this.spawnDebris(mx, my, c.material, 6);
          if (this.onBreak) this.onBreak(c, mx, my);
        }
      } else c.overFrames = 0;
    }
    if (this.constraints.some((c) => c.dead)) this.compact();
    // world bounds: keep things inside the yard, floor at the pit bottom
    for (const p of this.points) {
      if (p.x < p.radius) { p.x = p.radius; }
      if (p.x > cfg.worldWidth - p.radius) { p.x = cfg.worldWidth - p.radius; }
      if (p.y > cfg.worldHeight - p.radius) {
        p.y = cfg.worldHeight - p.radius;
        p.py = p.y; // kill downward velocity on the floor
      }
      if (p.y < -400) { p.y = -400; p.py = p.y; }
    }
  }

  solveConstraint(c) {
    const { a, b } = c;
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 0.0001;
    const mat = this.config.materials[c.material] ?? this.config.materials.wood;
    c.strain = Math.abs(d - c.rest) / c.rest;
    const diff = (d - c.rest) / d;
    const stiff = mat.stiffness;
    const w = a.invMass + b.invMass;
    if (w === 0) return;
    const off = diff * stiff;
    a.x += dx * off * (a.invMass / w);
    a.y += dy * off * (a.invMass / w);
    b.x -= dx * off * (b.invMass / w);
    b.y -= dy * off * (b.invMass / w);
  }

  collideGround() {
    for (const p of this.points) {
      if (p.invMass === 0) continue;
      for (const s of this.config.ground) {
        // Rolling off an edge: a point whose closest ground point is a
        // segment endpoint, and which sits above that endpoint, is leaving
        // the ground — a wheel rolling off the pit edge onto the bridge, a
        // ball rolling into the pit. Catching it would balance it on the
        // endpoint forever (the swept push holds it at exactly one radius
        // from the corner, and the drive can never move it). Let it go;
        // the bridge deck or the pit floor catches it next.
        const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
        const len2 = dx * dx + dy * dy || 1;
        const t = ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
        const tc = Math.max(0, Math.min(1, t));
        if ((tc === 0 || tc === 1) && p.y < s.y1 + dy * tc - 1) continue;
        const r = sweptCircleSegment(p, p.radius, s);
        if (r) {
          // impact speed before the correction, for the thud sound
          const impact = Math.abs(p.y - p.py);
          p.x = r.x; p.y = r.y;
          // damp the bounce: keep a third of the vertical speed, nearly
          // all of the horizontal (friction below handles the rest)
          p.py = p.y - (p.y - p.py) * 0.35;
          p.px = p.x - (p.x - p.px) * 0.95;
          if (impact > 260 && this.onImpact) this.onImpact(p.x, p.y, impact);
        }
      }
    }
  }

  // Ground friction, once per substep (not per relaxation pass — doing it in
  // the pass damped velocity 10x a frame and froze the cart). A point
  // resting on a ground segment loses a little horizontal speed.
  applyGroundFriction() {
    for (const p of this.points) {
      if (p.invMass === 0) continue;
      for (const s of this.config.ground) {
        const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
        const len2 = dx * dx + dy * dy || 1;
        let t = ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        const nx = s.x1 + dx * t, ny = s.y1 + dy * t;
        if (Math.hypot(p.x - nx, p.y - ny) < p.radius + 1.5) {
          const vx = p.x - p.px;
          p.px = p.x - vx * 0.985;
          break;
        }
      }
    }
  }

  collideCircles() {
    const pts = this.points;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      if (a.radius < 6 || a.ghost) continue;
      for (let j = i + 1; j < pts.length; j++) {
        const b = pts[j];
        if (b.radius < 6 || b.ghost) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const min = a.collideRadius + b.collideRadius;
        const d2 = dx * dx + dy * dy;
        // Contact slop (Box2D's trick): ignore the first 0.5 px of overlap.
        // Without it, two resting crates whose corners touch get pushed
        // apart a fraction of a pixel every substep, and with nothing ever
        // pushing them back together the whole tower creeps apart and
        // collapses within seconds.
        // Crate corners stack vertically, not by repulsion: the pyramid
        // geometry puts an upper corner exactly on a lower one, and a
        // push along the line between coincident points has no defined
        // direction — it fires along numerical noise and shoves the whole
        // stack sideways. So two crate corners that are mostly above one
        // another are pushed apart straight up/down (the upper one up, the
        // lower one down), which is exactly how a crate rests on the crate
        // below it. Corners side by side (same height) just touch; pushing
        // them apart horizontally would spread the row.
        if (a.crateCorner && b.crateCorner) {
          if (Math.abs(dy) <= Math.abs(dx) || d2 >= 144) continue;
          const d = Math.sqrt(d2);
          const overlap = 12 - d;
          if (overlap <= 0.5) continue;
          const push = (overlap - 0.5) / 2;
          const w = a.invMass + b.invMass;
          if (w === 0) continue;
          // The higher point goes up, the lower one goes down. The two
          // corners coincide, so y alone cannot say which is which — a
          // falling corner is a tenth of a pixel below the one under it
          // and would be pushed down instead of up. A stack is always a
          // bottom corner on a top corner, so read it off the flags.
          let up, down;
          if (a.isBottomCorner && b.isTopCorner) { up = a; down = b; }
          else if (b.isBottomCorner && a.isTopCorner) { up = b; down = a; }
          else if (a.y < b.y) { up = a; down = b; }
          else { up = b; down = a; }
          let vu = up.y - up.py;
          if (vu < 0) vu = 0; // never launch the upper crate
          up.y -= push * (up.invMass / w) * 2;
          down.y += push * (down.invMass / w) * 2;
          up.py = up.y - vu;
          down.py = down.y;
          continue;
        }
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const overlap = min - d;
        if (overlap <= 0.5) continue;
        const push = (overlap - 0.5) / d;
        const w = a.invMass + b.invMass;
        if (w === 0) continue;
        const ax = dx * push * (a.invMass / w);
        const ay = dy * push * (a.invMass / w);
        const bx = dx * push * (b.invMass / w);
        const by = dy * push * (b.invMass / w);
        // Velocity BEFORE the push: a positional push must not invent
        // velocity (stacked crates would launch), and must not preserve
        // velocity into the other body either (a ball would tunnel through
        // a crate). So remove the part of each velocity that drives the
        // two points together, keep the rest (tangential slide, bounce).
        const nl = d || 1;
        const nx = dx / nl, ny = dy / nl; // from a toward b
        let vax = a.x - a.px, vay = a.y - a.py;
        const van = vax * nx + vay * ny;
        if (van > 0) { vax -= van * nx; vay -= van * ny; }
        let vbx = b.x - b.px, vby = b.y - b.py;
        const vbn = vbx * nx + vby * ny;
        if (vbn < 0) { vbx -= vbn * nx; vby -= vbn * ny; }
        a.x -= ax; a.y -= ay;
        b.x += bx; b.y += by;
        a.px = a.x - vax; a.py = a.y - vay;
        b.px = b.x - vbx; b.py = b.y - vby;
      }
    }
  }

  // Balls, wheels and box corners rest on beams: a circle point collides
  // with every constraint segment (except its own) as a capsule of half
  // the beam's drawn width. Without this the cart falls straight through
  // its own bridge.
  collideBeams() {
    const beamRadius = 5;
    for (const p of this.points) {
      if (p.invMass === 0 || p.radius < 6 || p.beamCollide === false) continue;
      for (const c of this.constraints) {
        if (c.a === p || c.b === p || c.group === p.group) continue;
        // A crate corner never collides with a crate edge — except the
        // case that actually matters: a corner resting on the TOP face of
        // the crate below it. Stacked crates sit 2 px apart, so a corner
        // beside a neighbour's vertical edge would be shoved sideways
        // every pass; a corner above a horizontal edge is a stack, and
        // without it the upper crate falls straight through the lower one.
        if (c.isCrateEdge && p.crateCorner) {
          const edx = c.b.x - c.a.x, edy = c.b.y - c.a.y;
          const midY = (c.a.y + c.b.y) / 2;
          // Strictly horizontal: a diagonal is 52x52, so |dx| > |dy|
          // would let a corner resting on a neighbour's diagonal endpoint
          // be shoved sideways every pass (the push runs from the
          // endpoint to the point, and the point is never exactly above
          // it). A top face is 52x0, so 2x still passes a tilted face.
          // Only a BOTTOM corner rests on a top face: a top corner under
          // an upper box's bottom edge must not collide, or the lower box
          // gets lifted. The corner spawns exactly on the edge and falls
          // a hair below it, so allow up to the catch radius below the
          // midpoint — the swept test still puts it back on the side it
          // came from (above).
          if (!(p.isBottomCorner && Math.abs(edx) > 2 * Math.abs(edy) && p.y < midY + 11)) continue;
        }
        // Rolling over a joint: a point whose closest beam point is a
        // constraint endpoint, and which sits above that endpoint, is
        // rolling over the joint — a wheel crossing the deck's first
        // vertical, a ball rolling off a beam's end. Catching it would pin
        // the point at exactly one radius from the joint forever (the same
        // trap as the pit edge in collideGround). The beam's interior
        // still catches it. Crate edges are exempt: a crate corner resting
        // on the crate below sits right above the lower crate's top
        // corners (the edge endpoints), and skipping those would drop the
        // whole stack.
        const sdx = c.b.x - c.a.x, sdy = c.b.y - c.a.y;
        const slen2 = sdx * sdx + sdy * sdy || 1;
        const st = ((p.x - c.a.x) * sdx + (p.y - c.a.y) * sdy) / slen2;
        const stc = Math.max(0, Math.min(1, st));
        if (!c.isCrateEdge && (stc === 0 || stc === 1) && p.y < c.a.y + sdy * stc - 1) continue;
        const r = sweptCircleSegment(p, p.radius + beamRadius, {
          x1: c.a.x, y1: c.a.y, x2: c.b.x, y2: c.b.y,
        });
        if (r) {
          // Kill the velocity into the beam (see collideCircles): a ball
          // that keeps its downward speed tunnels straight through a deck,
          // and a wheel that gains speed from the push bounces forever.
          const pdx = r.x - p.x, pdy = r.y - p.y;
          const pl = Math.hypot(pdx, pdy) || 1;
          const nx = pdx / pl, ny = pdy / pl; // outward normal
          let vx = p.x - p.px, vy = p.y - p.py;
          const vn = vx * nx + vy * ny;
          if (vn < 0) { vx -= vn * nx; vy -= vn * ny; }
          // Friction along the beam: without it a crate resting on a
          // bridge deck (or on the crate below it) slides sideways on a
          // frictionless contact until the whole stack spreads apart.
          // Wheels are exempt: they must roll, and 5% per substep would
          // glue the cart to the deck the moment it got on the bridge.
          if (!p.isWheel) {
            const tx = -ny, ty = nx;
            const vt = vx * tx + vy * ty;
            vx -= vt * tx * 0.05;
            vy -= vt * ty * 0.05;
          }
          p.x = r.x; p.y = r.y;
          p.px = p.x - vx; p.py = p.y - vy;
        }
      }
    }
  }
}

// Push a circle out of a line segment; returns the corrected centre or null.
export function collideCircleSegment(cx, cy, r, seg) {
  const dx = seg.x2 - seg.x1, dy = seg.y2 - seg.y1;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((cx - seg.x1) * dx + (cy - seg.y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const nx = seg.x1 + dx * t, ny = seg.y1 + dy * t;
  const ox = cx - nx, oy = cy - ny;
  const d = Math.hypot(ox, oy);
  if (d >= r || d === 0) return d === 0 ? { x: cx, y: cy - r } : null;
  return { x: cx + (ox / d) * (r - d), y: cy + (oy / d) * (r - d) };
}

// Swept version: a point moving faster than its own radius in one substep
// would tunnel straight through a thin segment (a box corner is radius 1
// and a stack presses it down hard), because the plain test only catches
// points already within one radius. Catch anything the point could have
// crossed this substep, and still rest it exactly one radius out.
export function sweptCircleSegment(p, r, seg) {
  const moved = Math.hypot(p.x - p.px, p.y - p.py);
  const dx = seg.x2 - seg.x1, dy = seg.y2 - seg.y1;
  const len2 = dx * dx + dy * dy || 1;
  const closest = (x, y) => {
    let t = ((x - seg.x1) * dx + (y - seg.y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    return { x: seg.x1 + dx * t, y: seg.y1 + dy * t };
  };
  const n = closest(p.x, p.y);
  const ox = p.x - n.x, oy = p.y - n.y;
  const d = Math.hypot(ox, oy);
  if (d >= r + moved + 1) return null;
  // Push back to the side the point came from (its previous position):
  // a point that tunnelled under the ground must come back up, not be
  // pressed further down to one radius below the segment.
  const pn = closest(p.px, p.py);
  let sx = p.px - pn.x, sy = p.py - pn.y;
  const sd = Math.hypot(sx, sy);
  if (sd < 0.001) {
    // The previous position sits on the segment itself (a crate spawned
    // resting on the ground, or a ball sitting on a beam): the side is
    // ambiguous, so take it from the velocity — the point came from the
    // direction opposite to where it is moving. If it is barely moving,
    // default to up: things rest on top of the ground and of beams.
    const vx = p.x - p.px, vy = p.y - p.py;
    const vd = Math.hypot(vx, vy);
    if (vd < 0.001) { sx = 0; sy = -1; }
    else { sx = -vx / vd; sy = -vy / vd; }
  } else { sx /= sd; sy /= sd; }
  return { x: n.x + sx * r, y: n.y + sy * r };
}
