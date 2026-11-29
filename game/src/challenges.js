// Tumbleworks challenges — goals beyond free play. Each challenge is a small
// state machine the HUD reads: title, hint, progress, done. A win awards
// stars shown in the header; the player can keep playing after winning.

export function createChallenges(config) {
  return {
    list: [
      {
        id: 'bridge',
        title: 'Bridge the Gap',
        hint: 'Span the pit with beams, then press TEST CART. The cart must reach the flag on the far yard.',
        progress: 0, // 0..1, cart position across the pit
        done: false, stars: 0,
      },
      {
        id: 'tower',
        title: 'Tower High',
        hint: 'Stack crates and beams above the red flag line and hold them there for 5 seconds.',
        progress: 0,
        done: false, stars: 0,
      },
      {
        id: 'knockdown',
        title: 'Knockdown!',
        hint: 'Topple the crate tower on the far yard — balls, wheels and bombs all count. Bring the star down.',
        progress: 0,
        done: false, stars: 0,
      },
    ],
    stars: 0,
    byId(id) { return this.list.find((c) => c.id === id); },
  };
}

// Called every frame with the live game state; returns ids of challenges
// that just completed this frame.
export function updateChallenges(challenges, state, dt) {
  const won = [];
  const cfg = state.config;
  const world = state.world;

  // --- Bridge: cart progress across the pit ---
  const bridge = challenges.byId('bridge');
  if (state.cart && !bridge.done) {
    const c = state.cart.centre();
    const span = cfg.bridgeGoalX - 620;
    bridge.progress = Math.max(0, Math.min(1, (c.x - 620) / span));
    if (c.x >= cfg.bridgeGoalX && c.y < cfg.ground[1].y1 - 10) {
      bridge.done = true; bridge.stars = 3; challenges.stars += 3; won.push('bridge');
    }
  }

  // --- Tower: a player-built structure held above the flag line, 5 s ---
  // Only structural pieces count (crates, beams, planks, springs) that
  // sit in the left build yard and are really held up: connected, through
  // a shared joint or resting contact, to the ground or an anchor peg. A
  // loose ball drifting in Zero-G, a wheel, the cart and the knockdown
  // target are not a tower, however high they float.
  const tower = challenges.byId('tower');
  if (!tower.done) {
    const memo = new Map(); // group -> supported, memoised per call
    const consByGroup = new Map();
    for (const c of world.constraints) {
      if (!consByGroup.has(c.group)) consByGroup.set(c.group, []);
      consByGroup.get(c.group).push(c);
    }
    let qualifies = false;
    for (const shape of state.shapes.values()) {
      if (shape.kind !== 'box' && shape.kind !== 'beam' && shape.kind !== 'plank' && shape.kind !== 'spring') continue;
      if (state.targetGroups && state.targetGroups.has(shape.group)) continue;
      if (!shapeSupported(state, shape, memo, new Set(), consByGroup)) continue;
      for (const p of shape.points) {
        if (p.x >= 40 && p.x <= 620 && p.y < cfg.towerFlagY) { qualifies = true; break; }
      }
      if (qualifies) break;
    }
    if (qualifies) {
      state.towerHold += dt;
      tower.progress = Math.min(1, state.towerHold / cfg.towerHoldSeconds);
      if (state.towerHold >= cfg.towerHoldSeconds) {
        tower.done = true; tower.stars = 3; challenges.stars += 3; won.push('tower');
      }
    } else {
      state.towerHold = 0;
      tower.progress = 0;
    }
  }

  // --- Knockdown: the target tower's star (its top crate) falls low ---
  const knock = challenges.byId('knockdown');
  if (state.targetTower && !knock.done) {
    const topBox = state.targetTower.boxes[state.targetTower.boxes.length - 1];
    const cy = topBox.points.reduce((s, p) => s + p.y, 0) / topBox.points.length;
    const baseY = state.targetTower.baseY;
    // Progress from where the top crate actually settles: it spawns at
    // baseY - 130 and sinks ~16 px as the staggered rows find their
    // seats, so the settled centre is baseY - 146. The old baseline
    // (baseY - 162) already showed progress on a tower nobody touched,
    // and settling upward only shrank the bar further.
    knock.progress = Math.max(0, Math.min(1, (cy - (baseY - 146)) / 120));
    if (cy > baseY - 40) {
      knock.done = true; knock.stars = 3; challenges.stars += 3; won.push('knockdown');
    }
  }
  return won;
}

// Is this player-built shape held up right now? True when any of its
// points is pinned to an anchor peg, rests on the left yard's ground, or
// is carried by another structural shape — sharing a joint point with it,
// or resting on one of its edge sticks. `memo` caches the answer per
// group for one update; `visiting` stops a cycle of shapes holding each
// other up from counting as support.
function shapeSupported(state, shape, memo, visiting, consByGroup) {
  if (memo.has(shape.group)) return memo.get(shape.group);
  if (visiting.has(shape.group)) return false;
  visiting.add(shape.group);
  const cfg = state.config;
  const leftGround = cfg.ground[0]; // the left yard: x 0..620 at y 760
  let ok = false;
  for (const p of shape.points) {
    if (p.pinned) { ok = true; break; } // snapped to an anchor peg
    const dx = leftGround.x2 - leftGround.x1, dy = leftGround.y2 - leftGround.y1;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((p.x - leftGround.x1) * dx + (p.y - leftGround.y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const nx = leftGround.x1 + dx * t, ny = leftGround.y1 + dy * t;
    if (Math.hypot(p.x - nx, p.y - ny) <= p.radius + 2) { ok = true; break; }
  }
  if (!ok) {
    for (const other of state.shapes.values()) {
      if (other.group === shape.group) continue;
      if (other.kind !== 'box' && other.kind !== 'beam' && other.kind !== 'plank' && other.kind !== 'spring') continue;
      if (state.targetGroups && state.targetGroups.has(other.group)) continue;
      let touching = false;
      for (const p of shape.points) {
        if (other.points.includes(p)) { touching = true; break; }
      }
      if (!touching) {
        const edges = consByGroup.get(other.group) ?? [];
        for (const p of shape.points) {
          for (const c of edges) {
            if (c.a.dead || c.b.dead) continue;
            const ex = c.b.x - c.a.x, ey = c.b.y - c.a.y;
            const el2 = ex * ex + ey * ey || 1;
            let et = ((p.x - c.a.x) * ex + (p.y - c.a.y) * ey) / el2;
            et = Math.max(0, Math.min(1, et));
            const qx = c.a.x + ex * et, qy = c.a.y + ey * et;
            // Resting on the edge: close to it, and above it.
            if (Math.hypot(p.x - qx, p.y - qy) < 13 && p.y < qy + 4) { touching = true; break; }
          }
          if (touching) break;
        }
      }
      if (touching && shapeSupported(state, other, memo, visiting, consByGroup)) { ok = true; break; }
    }
  }
  visiting.delete(shape.group);
  memo.set(shape.group, ok);
  return ok;
}
