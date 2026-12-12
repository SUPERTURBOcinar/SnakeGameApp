(function (root) {
  'use strict';

  const TAU = Math.PI * 2;
  const { clamp, sampleBeadTrail } = root.GameRules;

  /* ---------- HEXAGON PATTERN CACHE ---------- */
  let hexPattern = null;
  let hexPatternCtx = null;

  function ensureHexPattern(targetCtx) {
    if (hexPattern && hexPatternCtx === targetCtx) return hexPattern;

    const R = 64;
    const w = R * 3;
    const h = Math.sqrt(3) * R;
    const tile = document.createElement('canvas');
    tile.width = Math.round(w);
    tile.height = Math.round(h * 2);
    const tctx = tile.getContext('2d');

    const centers = [
      { cx: 0, cy: 0, shade: 0.07 },
      { cx: R * 1.5, cy: h * 0.5, shade: -0.05 },
      { cx: R * 3, cy: 0, shade: 0.07 },
      { cx: 0, cy: h, shade: -0.02 },
      { cx: R * 1.5, cy: h * 1.5, shade: 0.08 },
      { cx: R * 3, cy: h, shade: -0.02 },
      { cx: 0, cy: h * 2, shade: 0.07 },
      { cx: R * 3, cy: h * 2, shade: 0.07 },
      { cx: R * 1.5, cy: -h * 0.5, shade: -0.05 },
      { cx: R * 1.5, cy: h * 2.5, shade: -0.05 }
    ];

    function hexPath(c, cx, cy, rad) {
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = cx + rad * Math.cos(a);
        const py = cy + rad * Math.sin(a);
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
    }

    for (let i = 0; i < centers.length; i++) {
      const c = centers[i];
      hexPath(tctx, c.cx, c.cy, R - 1.5);
      if (c.shade > 0) {
        tctx.fillStyle = 'rgba(255, 255, 255, ' + c.shade + ')';
        tctx.fill();
      } else {
        tctx.fillStyle = 'rgba(0, 75, 105, ' + Math.abs(c.shade) + ')';
        tctx.fill();
      }
      tctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      tctx.lineWidth = 1.5;
      tctx.stroke();
    }

    hexPattern = targetCtx.createPattern(tile, 'repeat');
    hexPatternCtx = targetCtx;
    return hexPattern;
  }

  /* ---------- COLOR PALETTE & OFFSCREEN 3D BEAD SPRITE CACHE ---------- */
  const paletteCache = new Map();
  const beadSpriteCache = new Map();
  const foodSpriteCache = new Map();

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r: h = (g - b) / d + (g < b ? 6 : 0); break;
        case g: h = (b - r) / d + 2; break;
        case b: h = (r - g) / d + 4; break;
      }
      h /= 6;
    }
    return [h * 360, s * 100, l * 100];
  }

  function getBeadPalette(color) {
    if (color === 'rainbow') return null;
    const cached = paletteCache.get(color);
    if (cached) return cached;

    let pal;
    if (color === '#ff9500' || color === '#ff9f1c') {
      pal = {
        core: '#ffe838',
        mid: '#ff9c00',
        edge: '#e65c00',
        stroke: '#993900'
      };
    } else if (color[0] === '#' && color.length >= 7) {
      const n = parseInt(color.slice(1, 7), 16);
      const r = (n >> 16) & 255;
      const g = (n >> 8) & 255;
      const b = n & 255;
      const [h, s, l] = rgbToHsl(r, g, b);
      const sat = Math.max(s, 72);
      pal = {
        core: 'hsl(' + ((h + 14) % 360).toFixed(0) + ',' + Math.min(100, sat).toFixed(0) + '%,' + Math.min(82, l + 24).toFixed(0) + '%)',
        mid: 'hsl(' + h.toFixed(0) + ',' + sat.toFixed(0) + '%,' + clamp(l, 42, 62).toFixed(0) + '%)',
        edge: 'hsl(' + ((h - 10 + 360) % 360).toFixed(0) + ',' + Math.min(100, sat).toFixed(0) + '%,' + Math.max(24, l - 18).toFixed(0) + '%)',
        stroke: 'hsl(' + ((h - 12 + 360) % 360).toFixed(0) + ',80%,20%)'
      };
    } else {
      pal = { core: '#ffffff', mid: color, edge: color, stroke: '#102a43' };
    }

    if (paletteCache.size > 64) paletteCache.clear();
    paletteCache.set(color, pal);
    return pal;
  }

  function getHuePalette(hue) {
    const h = (((Math.round(hue / 18) * 18) % 360) + 360) % 360;
    const key = 'hue:' + h;
    let pal = paletteCache.get(key);
    if (!pal) {
      pal = {
        core: 'hsl(' + ((h + 15) % 360) + ',100%,76%)',
        mid: 'hsl(' + h + ',95%,54%)',
        edge: 'hsl(' + ((h - 10 + 360) % 360) + ',95%,38%)',
        stroke: 'hsl(' + ((h - 10 + 360) % 360) + ',85%,22%)'
      };
      paletteCache.set(key, pal);
    }
    return pal;
  }

  function getBeadSprite(key, pal) {
    let spr = beadSpriteCache.get(key);
    if (spr) return spr;

    // 96x96 offscreen sprite centered at (48,48) with r=36 (leaving margin for shadow & stroke)
    const S = 96;
    const C = 48;
    const R = 36;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const sctx = c.getContext('2d');

    // Subtle soft shadow
    sctx.fillStyle = 'rgba(8, 50, 75, 0.20)';
    sctx.beginPath();
    sctx.arc(C + R * 0.12, C + R * 0.2, R * 1.03, 0, TAU);
    sctx.fill();

    // 3D Sphere gradient
    const grad = sctx.createRadialGradient(
      C - R * 0.22, C - R * 0.24, R * 0.08,
      C, C, R
    );
    grad.addColorStop(0, pal.core);
    grad.addColorStop(0.58, pal.mid);
    grad.addColorStop(1, pal.edge);

    sctx.fillStyle = grad;
    sctx.beginPath();
    sctx.arc(C, C, R, 0, TAU);
    sctx.fill();

    sctx.strokeStyle = pal.stroke;
    sctx.lineWidth = R * 0.08;
    sctx.stroke();

    if (beadSpriteCache.size > 128) beadSpriteCache.clear();
    beadSpriteCache.set(key, c);
    return c;
  }

  function getFoodSprite(color) {
    let spr = foodSpriteCache.get(color);
    if (spr) return spr;

    const pal = getBeadPalette(color) || { core: '#ffffff', mid: color, edge: color, stroke: '#0c233a' };
    const S = 48;
    const C = 24;
    const R = 17;
    const c = document.createElement('canvas');
    c.width = S;
    c.height = S;
    const sctx = c.getContext('2d');

    sctx.fillStyle = 'rgba(10, 55, 80, 0.20)';
    sctx.beginPath();
    sctx.arc(C + R * 0.16, C + R * 0.24, R * 1.04, 0, TAU);
    sctx.fill();

    const grad = sctx.createRadialGradient(
      C - R * 0.28, C - R * 0.3, R * 0.08,
      C, C, R
    );
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.28, pal.core);
    grad.addColorStop(0.76, pal.mid);
    grad.addColorStop(1, pal.edge);

    sctx.fillStyle = grad;
    sctx.beginPath();
    sctx.arc(C, C, R, 0, TAU);
    sctx.fill();

    sctx.strokeStyle = 'rgba(12, 42, 64, 0.24)';
    sctx.lineWidth = 1.1;
    sctx.stroke();

    if (foodSpriteCache.size > 64) foodSpriteCache.clear();
    foodSpriteCache.set(color, c);
    return c;
  }

  function drawBeadSprite(ctx, x, y, r, key, pal) {
    const spr = getBeadSprite(key, pal);
    const scale = r / 36;
    const size = 96 * scale;
    ctx.drawImage(spr, x - size * 0.5, y - size * 0.5, size, size);
  }

  /* ---------- ARENA BACKGROUND & BORDER ---------- */
  function drawBackground(ctx, x0, y0, x1, y1, mapW, mapH) {
    ctx.fillStyle = '#5bb5cf';
    ctx.fillRect(x0 - 80, y0 - 80, (x1 - x0) + 160, (y1 - y0) + 160);

    const rx0 = Math.max(0, x0 - 40);
    const ry0 = Math.max(0, y0 - 40);
    const rx1 = Math.min(mapW, x1 + 40);
    const ry1 = Math.min(mapH, y1 + 40);
    if (rx1 > rx0 && ry1 > ry0) {
      ctx.fillStyle = '#87d8ed';
      ctx.fillRect(rx0, ry0, rx1 - rx0, ry1 - ry0);

      const pat = ensureHexPattern(ctx);
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fillRect(rx0, ry0, rx1 - rx0, ry1 - ry0);
      }
    }
  }

  function drawBorder(ctx, mapW, mapH) {
    ctx.save();
    ctx.lineWidth = 22;
    ctx.strokeStyle = 'rgba(255, 59, 92, 0.22)';
    ctx.strokeRect(0, 0, mapW, mapH);

    ctx.lineWidth = 7;
    ctx.strokeStyle = '#ff3b5c';
    ctx.strokeRect(0, 0, mapW, mapH);

    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.strokeRect(3, 3, mapW - 6, mapH - 6);
    ctx.restore();
  }

  /* ---------- GLOSSY 3D MARBLE FOOD ORBS ---------- */
  function drawFoods(ctx, foods, x0, y0, x1, y1, timeSec) {
    for (let i = 0; i < foods.length; i++) {
      const f = foods[i];
      if (f.x < x0 || f.x > x1 || f.y < y0 || f.y > y1) continue;

      const pr = Math.max(2.5, f.r + Math.sin(timeSec * 2.8 + f.pulse) * 0.45);
      const spr = getFoodSprite(f.color);
      const size = (48 / 17) * pr;
      ctx.drawImage(spr, f.x - size * 0.5, f.y - size * 0.5, size, size);
    }
  }

  /* ---------- CROWN ICON (ABOVE #1 LEADER) ---------- */
  function drawCrown(ctx, cx, cy, size) {
    const w = size * 1.25;
    const h = size * 0.85;
    const x0 = cx - w / 2;
    const y0 = cy - h / 2;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0 + w * 0.12, y0 + h * 0.92);
    ctx.lineTo(x0, y0 + h * 0.24);
    ctx.lineTo(x0 + w * 0.28, y0 + h * 0.54);
    ctx.lineTo(cx, y0 + h * 0.05);
    ctx.lineTo(x0 + w * 0.72, y0 + h * 0.54);
    ctx.lineTo(x0 + w, y0 + h * 0.24);
    ctx.lineTo(x0 + w * 0.88, y0 + h * 0.92);
    ctx.closePath();

    ctx.fillStyle = '#ffd22b';
    ctx.fill();

    ctx.lineWidth = Math.max(1.5, size * 0.11);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0c233a';
    ctx.stroke();

    ctx.fillStyle = '#0c233a';
    ctx.fillRect(x0 + w * 0.18, y0 + h * 0.76, w * 0.64, Math.max(1.5, h * 0.1));
    ctx.restore();
  }

  /* ---------- GLOSSY 3D BEAD SNAKE ---------- */
  function drawSnake(ctx, s, opts) {
    const {
      x0, y0, x1, y1,
      myId, leaderId, zoom, highQuality
    } = opts;

    const rad = s.radius;
    const isMe = s.id === myId;
    const isLeader = leaderId && s.id === leaderId;
    const rainbow = s.color === 'rainbow';
    const basePal = getBeadPalette(s.color);
    const ap = s.appear < 1 ? (0.3 + 0.7 * s.appear) : 1;

    ctx.save();
    if (ap < 1) ctx.globalAlpha = ap;

    const beads = sampleBeadTrail(s.trail, rad, s.x, s.y);

    if (s.boost && highQuality) {
      ctx.save();
      ctx.globalAlpha = 0.28 * ap;
      ctx.fillStyle = rainbow ? '#ffd23f' : (basePal ? basePal.core : '#ffffff');
      for (let i = beads.length - 1; i >= 0; i -= 2) {
        const b = beads[i];
        if (b.x < x0 - rad || b.x > x1 + rad || b.y < y0 - rad || b.y > y1 + rad) continue;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 1.38, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    for (let i = beads.length - 1; i >= 1; i--) {
      const b = beads[i];
      if (b.x < x0 - b.r * 2 || b.x > x1 + b.r * 2 || b.y < y0 - b.r * 2 || b.y > y1 + b.r * 2) continue;

      const hue = (i * 22) % 360;
      const pal = rainbow ? getHuePalette(hue) : basePal;
      const key = rainbow ? ('hue:' + (Math.round(hue / 18) * 18) % 360) : s.color;
      drawBeadSprite(ctx, b.x, b.y, b.r, key, pal);

      if (i === beads.length - 1 && beads.length > 4) {
        ctx.fillStyle = '#0d253c';
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.44, 0, TAU);
        ctx.fill();
        ctx.fillStyle = pal.mid;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 0.22, 0, TAU);
        ctx.fill();
      }
    }

    // Forked tongue
    if (s.tongue > 0) {
      const tt = Math.min(1, 1 - s.tongue / s.tongueDur);
      const ext = Math.sin(tt * Math.PI);
      const tca = Math.cos(s.angle), tsa = Math.sin(s.angle);
      const tl = rad * (0.65 + 1.15 * ext);
      const wig = Math.sin(tt * 10) * rad * 0.11 * ext;
      const mx = s.x + tca * rad * 0.85, my = s.y + tsa * rad * 0.85;
      const tx2 = mx + tca * tl - tsa * wig * 0.35;
      const ty2 = my + tsa * tl + tca * wig * 0.35;
      ctx.strokeStyle = '#ff3b5c';
      ctx.lineWidth = Math.max(1.4, rad * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.quadraticCurveTo(mx + tca * tl * 0.5 - tsa * wig, my + tsa * tl * 0.5 + tca * wig, tx2, ty2);
      const fk = tl * 0.32 + rad * 0.1;
      ctx.moveTo(tx2, ty2);
      ctx.lineTo(tx2 + tca * fk - tsa * fk * 0.62, ty2 + tsa * fk + tca * fk * 0.62);
      ctx.moveTo(tx2, ty2);
      ctx.lineTo(tx2 + tca * fk + tsa * fk * 0.62, ty2 + tsa * fk - tca * fk * 0.62);
      ctx.stroke();
    }

    // Head bead
    const headR = rad * 1.08;
    const headPal = rainbow ? getHuePalette(0) : basePal;
    drawBeadSprite(ctx, s.x, s.y, headR, rainbow ? 'hue:0' : s.color, headPal);

    // Expressive cartoon eyes
    const ca = Math.cos(s.angle), sa = Math.sin(s.angle);
    const px = -sa, py = ca;
    const er = Math.max(3.2, headR * 0.38);
    const pr2 = er * 0.54;
    const bt = s.blink > 0 ? Math.sin((1 - s.blink / s.blinkDur) * Math.PI) : 0;

    for (let side = -1; side <= 1; side += 2) {
      const ex = s.x + ca * headR * 0.36 + px * side * headR * 0.56;
      const ey = s.y + sa * headR * 0.36 + py * side * headR * 0.56;

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      if (bt > 0.06) {
        ctx.ellipse(ex, ey, er, Math.max(0.6, er * (1 - bt * 0.92)), s.angle, 0, TAU);
      } else {
        ctx.arc(ex, ey, er, 0, TAU);
      }
      ctx.fill();
      ctx.strokeStyle = '#0d253c';
      ctx.lineWidth = Math.max(1, er * 0.18);
      ctx.stroke();

      const pupX = ex + ca * er * 0.32;
      const pupY = ey + sa * er * 0.32;
      ctx.fillStyle = '#09182b';
      ctx.beginPath();
      ctx.arc(pupX, pupY, Math.max(0.4, pr2 * (1 - bt * 0.92)), 0, TAU);
      ctx.fill();

      if (bt <= 0.15) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(pupX - pr2 * 0.25, pupY - pr2 * 0.3, Math.max(0.5, pr2 * 0.32), 0, TAU);
        ctx.fill();
      }
    }

    // Crisp outlined nameplate & #1 crown
    if (zoom > 0.35) {
      const fontSize = Math.max(13, Math.round(19 / Math.sqrt(zoom)));
      const labelY = s.y - headR - 14 / zoom;

      ctx.font = '900 ' + fontSize + 'px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(3.5, fontSize * 0.24);
      ctx.strokeStyle = '#0c233a';
      ctx.strokeText(s.name, s.x, labelY);
      ctx.fillStyle = isMe ? '#ffffff' : 'rgba(255, 255, 255, 0.94)';
      ctx.fillText(s.name, s.x, labelY);

      if (isLeader) {
        const crownSize = Math.max(16, fontSize * 1.15);
        drawCrown(ctx, s.x, labelY - fontSize - crownSize * 0.45, crownSize);
      }
    }

    ctx.restore();
  }

  /* ---------- PARTICLES & FLOATING SCORE POPS ---------- */
  function drawParts(ctx, parts) {
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p.life <= 0) continue;
      ctx.globalAlpha = clamp(p.life / p.life0, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawPops(ctx, pops, zoom) {
    if (!pops.length) return;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    const fontSize = Math.round(16 / Math.sqrt(zoom));
    ctx.font = '900 ' + fontSize + 'px Outfit, sans-serif';

    for (let i = 0; i < pops.length; i++) {
      const p = pops[i];
      if (p.life <= 0) continue;
      ctx.globalAlpha = clamp(p.life, 0, 1);
      ctx.lineWidth = Math.max(2.5, fontSize * 0.22);
      ctx.strokeStyle = '#0c233a';
      ctx.strokeText(p.txt, p.x, p.y);
      ctx.fillStyle = '#ffe54f';
      ctx.fillText(p.txt, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- MINIMAP ---------- */
  function drawMinimap(mctx, snakes, myId, leaderId, mapW, mapH, camera, W, H) {
    const S = 132;
    mctx.clearRect(0, 0, S, S);
    mctx.fillStyle = 'rgba(110, 185, 210, 0.35)';
    mctx.fillRect(0, 0, S, S);

    const sx = S / mapW, sy = S / mapH;
    mctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    mctx.lineWidth = 1.5;
    mctx.strokeRect(1, 1, S - 2, S - 2);

    mctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    mctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    mctx.lineWidth = 1;
    const vx = clamp((camera.x - W / 2 / camera.zoom) * sx, 1, S - 5);
    const vy = clamp((camera.y - H / 2 / camera.zoom) * sy, 1, S - 5);
    const vw = clamp(W / camera.zoom * sx, 6, S - 2);
    const vh = clamp(H / camera.zoom * sy, 6, S - 2);
    mctx.fillRect(vx, vy, vw, vh);
    mctx.strokeRect(vx, vy, vw, vh);

    for (const s of snakes.values()) {
      const me = s.id === myId;
      const isLead = leaderId && s.id === leaderId;
      mctx.fillStyle = me ? '#ffe54f' : (isLead ? '#ff3b5c' : '#ffffff');
      mctx.beginPath();
      mctx.arc(clamp(s.x * sx, 3, S - 3), clamp(s.y * sy, 3, S - 3), me ? 4 : 2.5, 0, TAU);
      mctx.fill();
      mctx.strokeStyle = '#0c233a';
      mctx.lineWidth = 1;
      mctx.stroke();
    }
  }

  /* ---------- MENU ANIMATED BACKGROUND ---------- */
  function drawMenuScene(ctx, W, H, menuOrbs, timeSec, dt) {
    ctx.fillStyle = '#87d8ed';
    ctx.fillRect(0, 0, W, H);
    const pat = ensureHexPattern(ctx);
    if (pat) {
      ctx.save();
      const ox = (timeSec * 12) % 192;
      const oy = (timeSec * 6) % 222;
      ctx.translate(-ox, -oy);
      ctx.fillStyle = pat;
      ctx.fillRect(ox, oy, W + 220, H + 240);
      ctx.restore();
    }

    for (let i = 0; i < menuOrbs.length; i++) {
      const o = menuOrbs[i];
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      if (o.x < -30) o.x = W + 30;
      if (o.x > W + 30) o.x = -30;
      if (o.y < -30) o.y = H + 30;
      if (o.y > H + 30) o.y = -30;

      const rr = o.r * (1 + Math.sin(timeSec * 2.2 + o.ph) * 0.16);
      const pal = getBeadPalette(o.color) || { core: '#fff', mid: o.color, edge: o.color, stroke: '#0c233a' };
      drawBeadSprite(ctx, o.x, o.y, rr, o.color, pal);
    }
  }

  root.SnakeRenderer = {
    drawBackground: drawBackground,
    drawBorder: drawBorder,
    drawFoods: drawFoods,
    drawSnake: drawSnake,
    drawParts: drawParts,
    drawPops: drawPops,
    drawMinimap: drawMinimap,
    drawMenuScene: drawMenuScene
  };
}(typeof globalThis !== 'undefined' ? globalThis : this));
