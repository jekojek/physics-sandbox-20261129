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

  // --- Tower: highest player-built point above the flag line, held 5 s ---
  const tower = challenges.byId('tower');
  if (!tower.done) {
    let top = Infinity;
    for (const p of world.points) {
      if (p.group === state.targetGroup) continue; // the target tower is not yours
      if (p.y < top) top = p.y;
    }
    if (top < cfg.towerFlagY) {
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
    knock.progress = Math.max(0, Math.min(1, (cy - (baseY - 3 * 54)) / 120));
    if (cy > baseY - 40) {
      knock.done = true; knock.stars = 3; challenges.stars += 3; won.push('knockdown');
    }
  }
  return won;
}
