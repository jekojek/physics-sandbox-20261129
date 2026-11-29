// Tumbleworks demo scenes — the same code that builds the player's yard
// also builds the staged scenes for the screenshots (?shot=cover etc.), so
// every screenshot is a real render of the game's own physics, never a
// pasted image. Each scene returns {waitSeconds} — how long the shot script
// should let the simulation run before capturing.

import { spawnBox, spawnBall, spawnWheel, spawnBeam, spawnRope, spawnSpring, spawnCart } from './materials.js';

function register(state, shape) {
  state.shapes.set(shape.group, shape);
  return shape;
}

// A truss bridge across the pit. The deck is a FLAT road at yard level
// (y=760): the cart rolls straight from the yard onto it. The truss hangs
// BELOW the deck — an earlier design put the truss above the deck, and its
// diagonals rose out of the road right where the wheel had to pass, wedging
// the cart against the first joint. Ends snap to the pit-edge anchor pegs.
export function buildBridge(state) {
  // The deck sits at y=770, not 760: a beam is drawn 10 px wide, so its
  // top surface is at 765 — 5 px below the ground on both banks. At 760
  // the deck was a 5 px curb and the cart's wheel jammed against the
  // deck's end instead of rolling onto it; 5 px below, the wheel rolls
  // off the bank and drops onto the deck without ever touching the end.
  const y = 770;
  const segs = 6;
  const x0 = 620, x1 = 980;
  const step = (x1 - x0) / segs;
  const deck = [], lower = [];
  for (let i = 0; i <= segs; i++) {
    const x = x0 + i * step;
    deck.push({ x, y });
    lower.push({ x, y: y + 46 });
  }
  // flat deck
  for (let i = 0; i < segs; i++) register(state, spawnBeam(state.world, deck[i].x, deck[i].y, deck[i + 1].x, deck[i + 1].y, 'wood'));
  // hanging lower chord
  for (let i = 0; i < segs; i++) register(state, spawnBeam(state.world, lower[i].x, lower[i].y, lower[i + 1].x, lower[i + 1].y, 'wood'));
  // verticals + diagonals, all below the deck
  for (let i = 0; i <= segs; i++) register(state, spawnBeam(state.world, deck[i].x, deck[i].y, lower[i].x, lower[i].y, 'wood'));
  for (let i = 0; i < segs; i++) register(state, spawnBeam(state.world, deck[i].x, deck[i].y, lower[i + 1].x, lower[i + 1].y, 'wood'));
}

// A leaning tower of crates that topples on its own under gravity.
export function buildLeaningTower(state, baseX, baseY, rows = 5) {
  const s = 52;
  for (let r = 0; r < rows; r++) {
    const lean = r * 7; // each row a little further right: it must fall
    register(state, spawnBox(state.world, baseX + lean, baseY - s / 2 - r * (s + 2), s, 'wood'));
    if (r % 2 === 0) register(state, spawnBeam(state.world, baseX + lean - 30, baseY - r * (s + 2), baseX + lean + 30, baseY - r * (s + 2) - 40, 'wood'));
  }
}

export const SCENES = {
  // Cover: bridge mid-traffic, leaning tower mid-collapse, balls in the air.
  cover(state) {
    buildBridge(state);
    // On the right yard, clear of the cart's path: at 300 it stood in
    // front of the cart (which spawns at 150 and drives right) and the
    // cart's wheel perched on the tower's corner and never moved.
    buildLeaningTower(state, 1050, 760, 5);
    register(state, spawnBall(state.world, 500, 420, 16));
    register(state, spawnBall(state.world, 560, 330, 16));
    // Over the bridge, not over the cart: at 180 it fell straight onto
    // the cart (which spawns at 150 and drives right) and shoved it back.
    register(state, spawnWheel(state.world, 700, 350, 22));
    register(state, spawnRope(state.world, 240, 300, 320, 480, 8));
    register(state, spawnSpring(state.world, 420, 640, 520, 700));
    state.testCart();
    return { waitSeconds: 2.6 };
  },
  // The cart halfway across the bridge, over the pit.
  bridge(state) {
    buildBridge(state);
    // No leaning tower here: at 240 it stood in front of the cart and
    // the cart's wheel perched on its corner and never moved.
    // The spare ball sits far right at 1450, past the target tower
    // (1278-1382) and well clear of the cart, which stops at the
    // FINISH flag at 1150. At 1080 it landed right in the cart's
    // lane and the cart spent the whole timer shoving it instead
    // of crossing the line.
    register(state, spawnBall(state.world, 1450, 500, 16));
    state.testCart();
    return { waitSeconds: 3.4, until: () => state.cart && state.cart.centre().x > 720 && state.cart.centre().x < 980 };
  },
  // A tall tower mid-collapse, beams snapping, dust in the air.
  tower(state) {
    buildLeaningTower(state, 300, 760, 6);
    register(state, spawnBox(state.world, 480, 700, 52, 'wood'));
    register(state, spawnBall(state.world, 150, 300, 16));
    return { waitSeconds: 2.2 };
  },
  // Free-play yard: rope swing, crates, balls, a half-built bridge.
  yard(state) {
    buildLeaningTower(state, 260, 760, 3);
    register(state, spawnRope(state.world, 500, 260, 560, 520, 9));
    register(state, spawnBall(state.world, 560, 560, 16));
    register(state, spawnBall(state.world, 700, 300, 16));
    register(state, spawnWheel(state.world, 120, 700, 22));
    register(state, spawnBeam(state.world, 620, 760, 760, 740, 'wood'));
    register(state, spawnBeam(state.world, 760, 740, 900, 760, 'wood'));
    register(state, spawnSpring(state.world, 900, 700, 1000, 740));
    return { waitSeconds: 2.0 };
  },
};
