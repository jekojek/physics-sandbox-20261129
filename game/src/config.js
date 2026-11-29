// Tumbleworks — tuning constants. Every number here is a hypothesis marked
// [PLACEHOLDER] in the design doc until playtested; the values below are the
// ones that survived the local playtest (see docs in repo root if present).
export const CONFIG = {
  worldWidth: 1600,
  worldHeight: 900,
  gravity: 1400,          // px / s^2, downward
  airDrag: 0.999,         // velocity kept per substep (1 = none)
  substeps: 2,            // physics substeps per frame
  iterations: 5,          // constraint relaxation passes per substep
  maxPoints: 600,
  maxConstraints: 1200,
  // Ground segments: left yard, right yard, pit floor (deep, so a failed
  // bridge drops its cargo visibly instead of vanishing).
  ground: [
    { x1: 0,    y1: 760, x2: 620,  y2: 760 },
    { x1: 980,  y1: 760, x2: 1600, y2: 760 },
    { x1: 620,  y1: 880, x2: 980,  y2: 880 },
    // Pit walls start 5 px below the ground (765, not 760): their top
    // corner would otherwise sit exactly at ground level, and a wheel
    // rolling along the ground grazes it and jams — the swept test holds
    // the wheel at exactly one radius from the corner forever. 5 px down,
    // the wheel rolls over the corner and drops onto the bridge deck.
    { x1: 620,  y1: 765, x2: 620,  y2: 880 },
    { x1: 980,  y1: 880, x2: 980,  y2: 765 },
  ],
  pit: { x1: 620, x2: 980, floorY: 880 },
  // Bridge challenge: the cart must reach this x on the right yard.
  // 1150, not 1200: the knockdown tower stands at 1278-1382, and the
  // cart's front wheel (34 px ahead of its centre, 20 px radius) touches
  // the tower's first crate at centre x=1193 — the cart physically cannot
  // reach 1200 without smashing through the tower.
  bridgeGoalX: 1150,
  // Tower challenge: the flag line; a tower top above it for 5 s wins.
  towerFlagY: 300,
  towerHoldSeconds: 5,
  // Materials: breakStrain is the stretch ratio that snaps a beam.
  materials: {
    wood:  { color: '#b07a3e', dark: '#7d5426', breakStrain: 0.22, stiffness: 1.0,  density: 1.0 },
    metal: { color: '#8fa3b5', dark: '#5d7080', breakStrain: 0.10, stiffness: 1.0,  density: 1.6 },
    rope:  { color: '#d8c690', dark: '#a89468', breakStrain: 0.45, stiffness: 0.9,  density: 0.3 },
    spring:{ color: '#e06464', dark: '#a83c3c', breakStrain: 0.90, stiffness: 0.35, density: 0.6 },
  },
  bomb: { radius: 190, impulse: 950, breakRadius: 150 },
  ball: { radius: 16, density: 1.2 },
  wheel: { radius: 22 },
  cart: { wheelRadius: 20, driveForce: 1400, maxSpeed: 260 },
};
