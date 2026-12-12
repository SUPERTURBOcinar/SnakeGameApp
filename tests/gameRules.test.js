const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MIN_BOOST_SCORE,
  BASE_RADIUS,
  calcRadius,
  calcTargetTrailLength,
  canBoost,
  isOutOfBounds,
  checkBodyCollision,
  buildLeaderboard,
  sampleBeadTrail
} = require('../public/js/gameRules');

test('boost requires score of at least 20', () => {
  assert.equal(MIN_BOOST_SCORE, 20);
  assert.equal(canBoost(0), false);
  assert.equal(canBoost(15), false);
  assert.equal(canBoost(19.99), false);
  assert.equal(canBoost(20), true);
  assert.equal(canBoost(5703), true);
});

test('radius and trail length expand monotonically as score increases', () => {
  const r15 = calcRadius(15);
  const r100 = calcRadius(100);
  const r2000 = calcRadius(2000);
  assert.equal(r15, BASE_RADIUS);
  assert.ok(r100 > r15);
  assert.ok(r2000 > r100);

  assert.ok(calcTargetTrailLength(100) > calcTargetTrailLength(15));
});

test('boundary check detects touching or crossing edges', () => {
  assert.equal(isOutOfBounds(0, 500, 4000, 4000), true);
  assert.equal(isOutOfBounds(4000, 500, 4000, 4000), true);
  assert.equal(isOutOfBounds(500, 0, 4000, 4000), true);
  assert.equal(isOutOfBounds(500, 4000, 4000, 4000), true);
  assert.equal(isOutOfBounds(500, 500, 4000, 4000), false);
});

test('body collision scales with expanded snake radii', () => {
  const trail = [{ x: 100, y: 100 }, { x: 100, y: 120 }];
  // Two small snakes (radius 14 each -> hitDist 14) do not collide at distance 20
  assert.equal(checkBodyCollision(120, 100, 14, trail, 14), false);
  // Two large snakes (radius 26 each -> hitDist 26) collide at distance 20
  assert.equal(checkBodyCollision(120, 100, 26, trail, 26), true);
});

test('leaderboard sorts descending, floors scores, and caps at 10', () => {
  const players = {};
  for (let i = 1; i <= 14; i++) {
    players['p' + i] = { id: 'p' + i, name: 'Player' + i, score: i * 100 + 0.7 };
  }
  const lb = buildLeaderboard(players, 10);
  assert.equal(lb.length, 10);
  assert.equal(lb[0].id, 'p14');
  assert.equal(lb[0].score, 1400);
  assert.equal(lb[9].id, 'p5');
});

test('sampleBeadTrail produces evenly-spaced spherical beads and tapers tail', () => {
  const rawTrail = [];
  for (let i = 0; i <= 60; i++) {
    rawTrail.push({ x: 500 - i * 4, y: 500 });
  }
  const beads = sampleBeadTrail(rawTrail, 20, 500, 500);
  assert.ok(beads.length >= 10);
  const d01 = Math.hypot(beads[0].x - beads[1].x, beads[0].y - beads[1].y);
  assert.ok(Math.abs(d01 - 20 * 1.06) < 0.01);
  assert.ok(beads[beads.length - 1].r < beads[0].r);
});
