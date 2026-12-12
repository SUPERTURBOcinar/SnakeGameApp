(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GameRules = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MIN_BOOST_SCORE = 20;
  const BASE_SCORE = 15;
  const BASE_RADIUS = 14;
  const MAX_RADIUS_BONUS = 28;

  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }

  function calcRadius(score) {
    const s = Math.max(0, Number(score) || 0);
    return BASE_RADIUS + Math.min(MAX_RADIUS_BONUS, Math.pow(Math.max(0, s - BASE_SCORE), 0.44) * 1.25);
  }

  function calcTargetTrailLength(score) {
    const s = Math.max(0, Number(score) || 0);
    return Math.floor(s * 1.8) + 22;
  }

  function canBoost(score) {
    return (Number(score) || 0) >= MIN_BOOST_SCORE;
  }

  function isOutOfBounds(x, y, mapWidth, mapHeight) {
    return x <= 0 || x >= mapWidth || y <= 0 || y >= mapHeight;
  }

  function checkBodyCollision(headX, headY, headRadius, otherTrail, otherRadius) {
    if (!Array.isArray(otherTrail) || otherTrail.length === 0) return false;
    const hitDist = ((headRadius || BASE_RADIUS) + (otherRadius || BASE_RADIUS)) * 0.5;
    const hitDistSq = hitDist * hitDist;
    for (let i = 0; i < otherTrail.length; i++) {
      const pt = otherTrail[i];
      const dx = headX - pt.x;
      const dy = headY - pt.y;
      if (dx * dx + dy * dy < hitDistSq) {
        return true;
      }
    }
    return false;
  }

  function buildLeaderboard(playersObj, limit) {
    const max = limit || 10;
    return Object.values(playersObj || {})
      .map(function (p) {
        return {
          id: p.id,
          name: p.name,
          score: Math.floor(p.score || 0)
        };
      })
      .sort(function (a, b) {
        return b.score - a.score;
      })
      .slice(0, max);
  }

  /**
   * Samples a raw trail into evenly-spaced spherical bead positions by arc length,
   * producing crisp overlapping 3D spheres regardless of movement speed.
   */
  function sampleBeadTrail(trail, radius, headX, headY) {
    const pts = [];
    const r = radius || BASE_RADIUS;
    const step = Math.max(5, r * 1.06);

    const startX = typeof headX === 'number' ? headX : (trail && trail[0] ? trail[0].x : 0);
    const startY = typeof headY === 'number' ? headY : (trail && trail[0] ? trail[0].y : 0);

    if (!Array.isArray(trail) || trail.length === 0) {
      return [{ x: startX, y: startY, r: r }];
    }

    let prevX = startX;
    let prevY = startY;
    let accum = 0;
    pts.push({ x: startX, y: startY, r: r });

    for (let i = 0; i < trail.length; i++) {
      const curr = trail[i];
      let dx = curr.x - prevX;
      let dy = curr.y - prevY;
      let segLen = Math.hypot(dx, dy);

      while (accum + segLen >= step && segLen > 0.0001) {
        const remain = step - accum;
        const t = remain / segLen;
        const nx = prevX + dx * t;
        const ny = prevY + dy * t;
        pts.push({ x: nx, y: ny, r: r });
        prevX = nx;
        prevY = ny;
        dx = curr.x - prevX;
        dy = curr.y - prevY;
        segLen = Math.hypot(dx, dy);
        accum = 0;
      }
      accum += segLen;
      prevX = curr.x;
      prevY = curr.y;
    }

    // Gentle taper only on the last 3 tail beads so the body stays plump like glossy beads
    const total = pts.length;
    for (let i = 0; i < total; i++) {
      const fromTail = total - 1 - i;
      if (fromTail < 3 && total > 5) {
        const taper = 0.72 + (fromTail / 3) * 0.28;
        pts[i].r = r * taper;
      } else {
        pts[i].r = r;
      }
    }

    return pts;
  }

  function formatNumber(n) {
    return Math.floor(Number(n) || 0).toLocaleString('en-US');
  }

  return {
    MIN_BOOST_SCORE: MIN_BOOST_SCORE,
    BASE_SCORE: BASE_SCORE,
    BASE_RADIUS: BASE_RADIUS,
    clamp: clamp,
    calcRadius: calcRadius,
    calcTargetTrailLength: calcTargetTrailLength,
    canBoost: canBoost,
    isOutOfBounds: isOutOfBounds,
    checkBodyCollision: checkBodyCollision,
    buildLeaderboard: buildLeaderboard,
    sampleBeadTrail: sampleBeadTrail,
    formatNumber: formatNumber
  };
}));
