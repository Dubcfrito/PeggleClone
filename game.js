// Pure game logic: no DOM, so test.js can run it under Node.
const W = 800, H = 600, PEG_R = 10, BALL_R = 8;
const BRICK_R = 7, BRICK_HALF = 10; // a brick is a capsule: a segment with a radius
const GRAVITY = 700, LAUNCH_SPEED = 600, BOUNCE = 0.78;
const LAUNCHER = { x: W / 2, y: 24 };
const BUCKET_Y = 568, RIM_R = 7;
const STEP = 1 / 240;

// One character per level; hitting a green peg uses its power.
const CHARACTERS = {
  multi: { name: 'Bramble', power: 'Multiball', blurb: 'A second ball hops out.' },
  guide: { name: 'Professor Plume', power: 'Wise Eye', blurb: 'Long aim guide for 3 shots.' },
  fire: { name: 'Ember', power: 'Fireball', blurb: 'Next ball burns through pegs.' },
  blast: { name: 'Buzzby', power: 'Pollen Burst', blurb: 'Lights every peg nearby.' },
  ghost: { name: 'Wisp', power: 'Spirit Return', blurb: 'The ball drops in again from the top.' },
  wide: { name: 'Puddle', power: 'Big Basket', blurb: 'Wider basket for 3 more shots.' },
};

// Seeded RNG (mulberry32) + string hash, so a date always yields the same level.
// Changing anything in generateLevel changes past and present daily levels.
function makeRng(seed) {
  let a = 2166136261;
  for (const c of String(seed)) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Points [x, y, tangentAngle] for the left half; generateLevel mirrors them.
function shapePoints(rng) {
  const between = (lo, hi) => lo + rng() * (hi - lo);
  const cx = between(100, 400), cy = between(150, 440);
  const pts = [];
  const kind = Math.floor(rng() * 5);
  if (kind === 0) { // ring
    const r = between(45, 100), n = Math.floor((2 * Math.PI * r) / 37);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), a + Math.PI / 2]);
    }
  } else if (kind === 1) { // wave
    const amp = between(10, 40), freq = between(0.015, 0.03);
    for (let x = 55; x <= 400; x += 38) {
      pts.push([x, cy + amp * Math.sin(x * freq), Math.atan(amp * freq * Math.cos(x * freq))]);
    }
  } else if (kind === 2) { // diagonal line
    const a = between(-0.7, 0.7);
    for (let i = -4; i <= 4; i++) pts.push([cx + i * 37 * Math.cos(a), cy + i * 37 * Math.sin(a), a]);
  } else if (kind === 3) { // staggered grid, always round pegs
    const rows = 2 + Math.floor(rng() * 3), cols = 3 + Math.floor(rng() * 4);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) pts.push([cx + (c - cols / 2) * 46 + (r % 2) * 23, cy + r * 40]);
  } else { // arc, bulging up or down
    const r = between(90, 190), dir = rng() < 0.5 ? -1 : 1, n = Math.floor((r * 2.2) / 37);
    for (let i = 0; i <= n; i++) {
      const a = Math.PI / 2 + (i / n - 0.5) * 2.2;
      pts.push([cx + r * Math.cos(a), cy + dir * (r * Math.sin(a) - r * 0.7), Math.atan2(dir * Math.cos(a), -Math.sin(a))]);
    }
  }
  return pts;
}

// Circles covering a peg, used to keep pegs from overlapping.
function samples(p) {
  if (p.a === undefined) return [[p.x, p.y, PEG_R]];
  return [-1, 0, 1].map(k => [p.x + k * BRICK_HALF * Math.cos(p.a), p.y + k * BRICK_HALF * Math.sin(p.a), BRICK_R]);
}

function generateLevel(rng) {
  const pegs = [];
  const add = (x, y, a) => {
    const peg = { x, y, a, type: 'blue', hit: false };
    const mine = samples(peg);
    if (mine.some(([sx, sy]) => sx < 40 || sx > W - 40 || sy < 120 || sy > 500)) return;
    for (const p of pegs) {
      const gap = a !== undefined && p.a !== undefined ? 1 : 6; // bricks may chain into walls
      for (const [px, py, pr] of samples(p))
        if (mine.some(([sx, sy, sr]) => Math.hypot(sx - px, sy - py) < sr + pr + gap)) return;
    }
    pegs.push(peg);
  };
  for (let i = 0; i < 80 && pegs.length < 90; i++) {
    const bricks = rng() < 0.65;
    for (const [x, y, a] of shapePoints(rng)) {
      const angle = bricks ? a : undefined;
      add(x, y, angle);
      add(W - x, y, angle === undefined ? undefined : Math.PI - angle);
    }
  }
  // Shuffle, then colour the first N.
  const order = pegs.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const oranges = Math.min(25, Math.floor(order.length / 3));
  order.forEach((p, i) => { p.type = i < oranges ? 'orange' : i < oranges + 2 ? 'green' : 'blue'; });
  return pegs;
}

function createGame(seed, power) {
  const rng = makeRng(seed);
  const pegs = generateLevel(rng);
  const keys = Object.keys(CHARACTERS);
  const picked = keys[Math.floor(rng() * keys.length)];
  const g = {
    rng, pegs, balls: [], ballsLeft: 10, score: 0, time: 0, state: 'aim', message: '',
    power: power || picked, guide: 0, wide: 0, fire: false, ghosts: 0, fever: false,
    totalOrange: pegs.filter(p => p.type === 'orange').length,
    orangeHit: 0, shotPoints: 0, shotHits: 0, shots: [],
    events: [], // drained by the page for sound and effects
  };
  movePurple(g);
  return g;
}

// One bonus peg, relocated before every shot.
function movePurple(g) {
  for (const p of g.pegs) if (p.type === 'purple') p.type = 'blue';
  const blues = g.pegs.filter(p => p.type === 'blue' && !p.hit);
  if (blues.length) blues[Math.floor(g.rng() * blues.length)].type = 'purple';
}

function multiplier(g) {
  const frac = g.orangeHit / g.totalOrange;
  return frac >= 0.88 ? 10 : frac >= 0.76 ? 5 : frac >= 0.6 ? 3 : frac >= 0.4 ? 2 : 1;
}

const newBall = (x, y, vx, vy) => ({ x, y, vx, vy, age: 0, lowestY: y, stall: 0, fire: false });

// angle: radians from straight down, positive = right.
const launchVelocity = angle => [Math.sin(angle) * LAUNCH_SPEED, Math.cos(angle) * LAUNCH_SPEED];

function shoot(g, angle) {
  if (g.state !== 'aim') return false;
  const ball = newBall(LAUNCHER.x, LAUNCHER.y, ...launchVelocity(angle));
  ball.fire = g.fire;
  g.fire = false;
  if (g.guide) g.guide--;
  g.balls = [ball];
  g.ballsLeft--;
  g.shotPoints = g.shotHits = 0;
  g.message = '';
  g.state = 'flying';
  g.events.push({ type: 'shoot' });
  return true;
}

function usePower(g, peg, ball) {
  g.message = `${CHARACTERS[g.power].power}!`;
  g.events.push({ type: 'power', x: peg.x, y: peg.y });
  if (g.power === 'multi') g.balls.push(newBall(ball.x, ball.y, -ball.vx || 150, -Math.abs(ball.vy)));
  else if (g.power === 'guide') g.guide = 3;
  else if (g.power === 'fire') g.fire = true;
  else if (g.power === 'ghost') g.ghosts++;
  else if (g.power === 'wide') g.wide = 4; // counts this shot
  else for (const p of g.pegs) if (Math.hypot(p.x - peg.x, p.y - peg.y) < 100) hitPeg(g, p, ball);
}

function hitPeg(g, peg, ball) {
  if (peg.hit) return;
  peg.hit = true;
  if (peg.type === 'orange') g.orangeHit++;
  g.shotHits++;
  const points = ({ orange: 100, purple: 500 }[peg.type] || 10) * multiplier(g);
  g.shotPoints += points;
  g.events.push({ type: 'hit', x: peg.x, y: peg.y, points, peg: peg.type, n: g.shotHits });
  if (peg.type === 'orange' && g.orangeHit === g.totalOrange) {
    g.fever = true;
    g.message = 'FLOWER FEVER!';
    g.events.push({ type: 'fever' });
  }
  if (peg.type === 'green') usePower(g, peg, ball);
}

// Moves one ball by dt. onPeg is omitted by the aim guide, which must not light pegs.
function moveBall(ball, pegs, dt, onPeg) {
  ball.vy += GRAVITY * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.x < BALL_R) { ball.x = BALL_R; ball.vx = Math.abs(ball.vx) * BOUNCE; }
  if (ball.x > W - BALL_R) { ball.x = W - BALL_R; ball.vx = -Math.abs(ball.vx) * BOUNCE; }
  if (ball.y < BALL_R && ball.vy < 0) { ball.y = BALL_R; ball.vy = -ball.vy * BOUNCE; }
  let touched = false;
  for (const p of pegs) {
    // Closest point of the peg to the ball: its centre, or a point along a brick.
    let cx = p.x, cy = p.y, r = PEG_R;
    if (p.a !== undefined) {
      const ux = Math.cos(p.a), uy = Math.sin(p.a);
      const t = Math.max(-BRICK_HALF, Math.min(BRICK_HALF, (ball.x - p.x) * ux + (ball.y - p.y) * uy));
      cx += t * ux; cy += t * uy; r = BRICK_R;
    }
    if (collide(ball, cx, cy, r, !ball.fire)) {
      touched = true;
      if (onPeg) onPeg(p);
    }
  }
  return touched;
}

// Circle against the ball; bounces it when solid.
function collide(ball, cx, cy, r, solid = true) {
  const min = BALL_R + r, dx = ball.x - cx, dy = ball.y - cy, d2 = dx * dx + dy * dy;
  if (d2 >= min * min) return false;
  if (!solid) return true;
  const d = Math.sqrt(d2) || 0.01, nx = dx / d, ny = d2 ? dy / d : -1;
  ball.x = cx + nx * min;
  ball.y = cy + ny * min;
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    ball.vx -= (1 + BOUNCE) * vn * nx;
    ball.vy -= (1 + BOUNCE) * vn * ny;
    // A dead-centre drop would otherwise bounce on one peg forever.
    if (Math.abs(ball.vx) < 5) ball.vx += cx < W / 2 ? 12 : -12;
  }
  return true;
}

const bucketWidth = g => (g.wide ? 180 : 112);
const bucketX = g => W / 2 + Math.sin(g.time * 1.1) * (W / 2 - bucketWidth(g) / 2 - RIM_R);

// Advance the game by exactly STEP seconds (fixed step keeps physics identical everywhere).
function step(g) {
  g.time += STEP;
  if (g.state !== 'flying') return;
  for (const ball of g.balls.slice()) {
    const prevY = ball.y;
    moveBall(ball, g.pegs, STEP, p => hitPeg(g, p, ball));
    ball.age += STEP;
    // Stuck = no new lowest point for a while: clear the lit pegs it is resting on.
    if (ball.y > ball.lowestY + 2) { ball.lowestY = ball.y; ball.stall = 0; } else ball.stall += STEP;
    if (ball.stall > 2.5) {
      g.pegs = g.pegs.filter(p => !p.hit);
      ball.stall = 0;
      ball.lowestY = ball.y;
    }
    const bx = bucketX(g), half = bucketWidth(g) / 2;
    collide(ball, bx - half, BUCKET_Y, RIM_R);
    collide(ball, bx + half, BUCKET_Y, RIM_R);
    if (prevY < BUCKET_Y && ball.y >= BUCKET_Y && Math.abs(ball.x - bx) < half) {
      g.ballsLeft++;
      g.message = 'Free ball!';
      g.events.push({ type: 'bucket', x: ball.x, y: BUCKET_Y });
      g.balls.splice(g.balls.indexOf(ball), 1);
    } else if (ball.y > H + BALL_R && g.ghosts && ball.age <= 30) {
      g.ghosts--;
      ball.y = ball.lowestY = BALL_R;
      ball.vy = 100;
    } else if (ball.y > H + BALL_R || ball.age > 30) {
      g.balls.splice(g.balls.indexOf(ball), 1);
    }
  }
  if (!g.balls.length) endShot(g);
}

function endShot(g) {
  const points = g.shotPoints * g.shotHits;
  g.score += points;
  g.shots.push(g.shotHits);
  g.pegs = g.pegs.filter(p => !p.hit);
  g.ghosts = 0;
  if (g.wide) g.wide--;
  if (points >= 25000) {
    g.ballsLeft++;
    g.message = 'Big shot: free ball!';
    g.events.push({ type: 'bucket' });
  }
  if (g.orangeHit === g.totalOrange) {
    g.score += g.ballsLeft * 10000;
    g.state = 'won';
  } else if (g.ballsLeft <= 0) {
    g.state = 'lost';
  } else {
    g.state = 'aim';
    movePurple(g);
    return;
  }
  g.events.push({ type: g.state });
}

function shareText(g, title, url) {
  return [
    `Pegfall ${title} with ${CHARACTERS[g.power].name}`,
    `${g.state === 'won' ? '🏆 Cleared' : '💥 Failed'}: ${g.score.toLocaleString('en-US')} pts`,
    `🟠 ${g.orangeHit}/${g.totalOrange} · ${g.shots.length} shots · ${g.ballsLeft} balls left`,
    url,
  ].join('\n');
}

if (typeof module !== 'undefined') {
  module.exports = {
    W, H, PEG_R, BALL_R, STEP, CHARACTERS, samples, makeRng, generateLevel, createGame, shoot, step,
    multiplier, shareText,
  };
}
