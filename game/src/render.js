// Tumbleworks renderer — everything is drawn with canvas 2D primitives, so
// the game needs no image assets at all. Materials get texture from drawn
// grain lines, bolts and shading, and beams glow red as their strain nears
// the snap point, so force is visible before anything breaks.

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = 1600, H = 900;
  let time = 0;

  function resizeToFit() {
    // Fit inside the stage (the flex area beside the 248 px sidebar),
    // not the whole window: using innerWidth made the canvas 180 px too
    // wide at 1280x800 and the right yard — target tower, finish flag —
    // was cut off the screenshot.
    const stage = canvas.parentElement;
    const availW = (stage ? stage.clientWidth : window.innerWidth - 248) || 1;
    const availH = (stage ? stage.clientHeight : window.innerHeight - 118) || 1;
    const scale = Math.min(availW / W, availH / H);
    canvas.width = Math.round(W * scale * window.devicePixelRatio);
    canvas.height = Math.round(H * scale * window.devicePixelRatio);
    canvas.style.width = `${Math.round(W * scale)}px`;
    canvas.style.height = `${Math.round(H * scale)}px`;
  }

  function draw(state) {
    time = state.world.time;
    const dpr = window.devicePixelRatio || 1;
    const scale = canvas.width / W / dpr;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    drawSky(state);
    drawGround(state);
    drawAnchors(state);
    drawFlagLine(state);
    drawConstraints(state);
    drawPoints(state);
    drawParticles(state);
    drawPreview(state);
    drawBanner(state);
  }

  function drawSky(state) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#7ec8f2');
    sky.addColorStop(0.6, '#bfe6f7');
    sky.addColorStop(1, '#eef7e8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    // sun
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath(); ctx.arc(1380, 110, 46, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,217,77,0.35)';
    ctx.beginPath(); ctx.arc(1380, 110, 66, 0, Math.PI * 2); ctx.fill();
    // drifting clouds
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 4; i++) {
      const cx = ((i * 430 + time * (6 + i * 2)) % (W + 300)) - 150;
      const cy = 70 + i * 46;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 70, 22, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 44, cy + 6, 52, 18, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - 48, cy + 8, 44, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // distant hills
    ctx.fillStyle = '#a8d08a';
    ctx.beginPath();
    ctx.moveTo(0, 760);
    ctx.quadraticCurveTo(300, 640, 640, 760);
    ctx.quadraticCurveTo(1000, 660, 1600, 760);
    ctx.lineTo(1600, 900); ctx.lineTo(0, 900);
    ctx.closePath(); ctx.fill();
  }

  function drawGround(state) {
    const cfg = state.config;
    for (const s of cfg.ground) {
      const top = Math.min(s.y1, s.y2);
      ctx.fillStyle = '#8a6a45';
      ctx.fillRect(s.x1, top, s.x2 - s.x1, H - top);
      ctx.fillStyle = '#69a84f';
      ctx.fillRect(s.x1, top, s.x2 - s.x1, 14);
      ctx.fillStyle = '#4e7d38';
      for (let x = s.x1 + 12; x < s.x2; x += 34) {
        ctx.fillRect(x, top + 2, 3, 8);
      }
      // pit walls get a darker edge so the gap reads at a glance
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      if (s.x1 === 620) ctx.fillRect(s.x1, top, 6, H - top);
      if (s.x2 === 980) ctx.fillRect(s.x2 - 6, top, 6, H - top);
    }
    // pit label
    ctx.fillStyle = 'rgba(60,40,20,0.75)';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('THE PIT — bridge it!', 800, 852);
    // bridge goal flag on the far yard
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cfg.bridgeGoalX, 760); ctx.lineTo(cfg.bridgeGoalX, 690); ctx.stroke();
    ctx.fillStyle = '#2ecc71';
    ctx.beginPath();
    ctx.moveTo(cfg.bridgeGoalX, 690); ctx.lineTo(cfg.bridgeGoalX + 44, 702); ctx.lineTo(cfg.bridgeGoalX, 716);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1e8449';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('FINISH', cfg.bridgeGoalX + 22, 682);
  }

  // Anchor posts at the pit edges: steel poles the player's beams snap to.
  function drawAnchors(state) {
    if (!state.anchors) return;
    for (const x of [612, 988]) {
      ctx.fillStyle = '#5d7080';
      ctx.fillRect(x - 4, 700, 8, 60);
      ctx.fillStyle = '#8fa3b5';
      ctx.fillRect(x - 4, 700, 3, 60);
    }
    for (const p of state.anchors) {
      ctx.fillStyle = '#2c3e50';
      ctx.beginPath(); ctx.arc(p.x, p.y, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(60,40,20,0.75)';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('⚓ snap beams here', 612, 688);
    ctx.fillText('⚓ snap beams here', 988, 688);
  }

  function drawFlagLine(state) {
    const y = state.config.towerFlagY;
    ctx.save();
    ctx.strokeStyle = 'rgba(220,60,60,0.85)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.beginPath(); ctx.moveTo(40, y); ctx.lineTo(620, y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#dc3c3c';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('▲ TOWER FLAG — build above this line', 48, y - 10);
    ctx.restore();
  }

  function drawConstraints(state) {
    const world = state.world;
    for (const c of world.constraints) {
      if (c.a.dead || c.b.dead) continue;
      const mat = state.config.materials[c.material] ?? state.config.materials.wood;
      const strainRatio = Math.min(1, c.strain / (mat.breakStrain || 0.2));
      const x1 = c.a.x, y1 = c.a.y, x2 = c.b.x, y2 = c.b.y;
      if (c.material === 'rope') {
        // sagging rope: quadratic curve through the midpoint, sagging down
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 + Math.hypot(x2 - x1, y2 - y1) * 0.08;
        ctx.strokeStyle = mat.color;
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(mx, my, x2, y2); ctx.stroke();
        continue;
      }
      if (c.material === 'spring') {
        drawSpring(x1, y1, x2, y2, mat);
        continue;
      }
      // beam / plank: a thick line with wood grain and bolts
      const w = c.material === 'metal' ? 7 : 10;
      ctx.lineCap = 'round';
      ctx.strokeStyle = mat.color;
      ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      // grain
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1.5;
      const dx = x2 - x1, dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      ctx.beginPath();
      ctx.moveTo(x1 + nx * 2, y1 + ny * 2);
      ctx.lineTo(x2 + nx * 2, y2 + ny * 2);
      ctx.stroke();
      // bolts at the ends
      ctx.fillStyle = mat.dark;
      ctx.beginPath(); ctx.arc(x1, y1, 3.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x2, y2, 3.5, 0, Math.PI * 2); ctx.fill();
      // stress glow: the closer to snapping, the redder the beam
      if (strainRatio > 0.45) {
        ctx.strokeStyle = `rgba(255,40,20,${(strainRatio - 0.45) * 1.4})`;
        ctx.lineWidth = w + 5;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
    }
  }

  function drawSpring(x1, y1, x2, y2, mat) {
    const coils = 7;
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len * 9, ny = dx / len * 9;
    ctx.strokeStyle = mat.color;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    for (let i = 1; i < coils; i++) {
      const t = i / coils;
      const side = i % 2 === 0 ? 1 : -1;
      ctx.lineTo(x1 + dx * t + nx * side, y1 + dy * t + ny * side);
    }
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function drawPoints(state) {
    const world = state.world;
    const drawnGroups = new Set();
    for (const p of world.points) {
      if (p.dead || p.ghost) continue; // ghost points (anchor pegs) are
      // drawn by drawAnchors already — painting them again here as
      // orange balls covered their yellow centres
      const shape = state.shapes.get(p.group);
      if (shape && shape.kind === 'box') {
        if (drawnGroups.has(shape.group)) continue;
        drawnGroups.add(shape.group);
        drawBox(shape);
        continue;
      }
      if (shape && shape.kind === 'ball') drawBall(p, shape.radius, '#e74c3c');
      else if (shape && shape.kind === 'wheel') drawWheel(p, shape.radius);
      else if (shape && shape.kind === 'cart') { /* cart drawn via its points below */ }
      else if (p.radius >= 6) drawBall(p, p.radius, '#f39c12');
      else {
        ctx.fillStyle = '#5d4037';
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(3, p.radius), 0, Math.PI * 2); ctx.fill();
      }
    }
    // cart chassis + star on the target tower
    if (state.cart) drawCart(state.cart);
    if (state.targetTower) drawTargetStar(state);
  }

  function drawBox(shape) {
    const [a, b, c, d] = shape.points;
    const mat = shape.material === 'metal' ? '#8fa3b5' : '#c08a4a';
    ctx.fillStyle = mat;
    ctx.strokeStyle = '#6d4520';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // cross planks + centre bolt
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.moveTo(b.x, b.y); ctx.lineTo(d.x, d.y); ctx.stroke();
    const cx = (a.x + b.x + c.x + d.x) / 4, cy = (a.y + b.y + c.y + d.y) / 4;
    ctx.fillStyle = '#5d4037';
    ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  }

  function drawBall(p, r, color) {
    const grad = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.1, p.x, p.y, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.25, color);
    grad.addColorStop(1, '#7a1f1f');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function drawWheel(p, r) {
    ctx.fillStyle = '#2c3e50';
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#95a5a6';
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.45, 0, Math.PI * 2); ctx.fill();
    // spokes rotate with the wheel's travel
    const angle = (p.x / r) * 0.9;
    ctx.strokeStyle = '#ecf0f1';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const a = angle + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(a) * r * 0.92, p.y + Math.sin(a) * r * 0.92);
      ctx.stroke();
    }
  }

  function drawCart(cart) {
    const [wl, wr, tl, tr, mid] = cart.points;
    // chassis
    ctx.fillStyle = '#2980b9';
    ctx.strokeStyle = '#1a5276';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y); ctx.lineTo(tr.x, tr.y); ctx.lineTo(wr.x, wr.y); ctx.lineTo(wl.x, wl.y);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // cabin
    ctx.fillStyle = '#5dade2';
    ctx.beginPath();
    ctx.moveTo(mid.x - 16, mid.y); ctx.lineTo(mid.x + 16, mid.y);
    ctx.lineTo(mid.x + 10, mid.y - 20); ctx.lineTo(mid.x - 10, mid.y - 20);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    drawWheel(wl, 20);
    drawWheel(wr, 20);
  }

  function drawTargetStar(state) {
    const tower = state.targetTower;
    const topBox = tower.boxes[tower.boxes.length - 1];
    const cx = topBox.points.reduce((s, p) => s + p.x, 0) / 4;
    const cy = topBox.points.reduce((s, p) => s + p.y, 0) / 4 - 44;
    drawStar(cx, cy, 18, '#ffd94d', '#c98f00');
    ctx.fillStyle = '#7a5c00';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KNOCK ME DOWN', cx, cy - 26);
  }

  function drawStar(cx, cy, r, fill, stroke) {
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const rr = i % 2 === 0 ? r : r * 0.45;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  function drawParticles(state) {
    for (const pt of state.world.particles) {
      const alpha = 1 - pt.age / pt.life;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawPreview(state) {
    const pv = state.preview;
    if (!pv) return;
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = 'rgba(20,90,160,0.9)';
    ctx.lineWidth = 3;
    if (pv.kind === 'beam' || pv.kind === 'plank' || pv.kind === 'rope' || pv.kind === 'spring') {
      ctx.beginPath(); ctx.moveTo(pv.x1, pv.y1); ctx.lineTo(pv.x2, pv.y2); ctx.stroke();
      ctx.fillStyle = '#145aa0';
      ctx.beginPath(); ctx.arc(pv.x1, pv.y1, 5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(pv.x2, pv.y2, 5, 0, Math.PI * 2); ctx.fill();
    } else {
      const r = pv.radius ?? 26;
      ctx.beginPath(); ctx.arc(pv.x2, pv.y2, r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  function drawBanner(state) {
    if (!state.banner) return;
    // Age in simulation time, not wall time: a banner set just before
    // pausing must still be readable when play resumes.
    const age = state.world.time - state.banner.at;
    if (age > 3.2) { state.banner = null; return; }
    const alpha = age > 2.4 ? 1 - (age - 2.4) / 0.8 : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(20,40,20,0.82)';
    const w = 560, h = 64;
    ctx.fillRect((W - w) / 2, 120, w, h);
    ctx.strokeStyle = '#ffd94d';
    ctx.lineWidth = 3;
    ctx.strokeRect((W - w) / 2, 120, w, h);
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.banner.text, W / 2, 160);
    ctx.restore();
  }

  return { draw, resizeToFit };
}
