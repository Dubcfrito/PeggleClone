// Pure game logic: no DOM, so test.js can run it under Node.
const W = 800, H = 600, PEG_R = 10, BALL_R = 8;
// A brick is a square-cornered tile BRICK_HALF*2 long and BRICK_R*2 thick. With p.c (curvature,
// 1/radius, signed) it bends along an arc whose centre lies on its left normal.
const BRICK_R = 7, BRICK_HALF = 16;
// Bounces keep 77% of impact speed (so about 59% of the height: height goes with speed squared;
// 0.68 kept under half and felt dead, 0.82 kept two thirds and felt too springy) with a little grip along the surface, and
// nothing leaves a bounce faster than MAX_BOUNCE_SPEED, so a long fall can't fling the ball across the board.
// Softer touches are damped harder so a resting ball settles; the bounce eases smoothly from
// SOFT_BOUNCE (a touch) to BOUNCE (an impact of SOFT_SPEED or more), so no impact speed is a cliff.
const GRAVITY = 850, LAUNCH_SPEED = 650, BOUNCE = 0.77, SOFT_BOUNCE = 0.3, SOFT_SPEED = 80;
const FRICTION = 0.06, MAX_BOUNCE_SPEED = 740;
// Curved bricks are rails: they soak up most of a hit and have no grip, so the ball settles onto the curve and glides along it.
const RAIL_BOUNCE = 0.4;
// The cannon turns about LAUNCHER; the ball leaves the end of its barrel, MUZZLE further along it,
// so the shot, the aim guide and the drawn barrel all share one axis.
// LAUNCHER is the centre of the character medallion above the board (the cannon rides its ring),
// low enough that even the widest shot leaves at the board's top edge, high enough that a straight
// shot clears the top row of pegs (the generator keeps them below y 110).
const LAUNCHER = { x: W / 2, y: -20 }, MUZZLE = 88;
const launchPoint = angle => [LAUNCHER.x + Math.sin(angle) * MUZZLE, LAUNCHER.y + Math.cos(angle) * MUZZLE];
// The bucket: gentle ramps either side of the opening, down to the floor. Each ramp is a
// capsule of radius RAMP_R; its rounded top end is the corner of the mouth.
const BUCKET_Y = 580, RAMP_W = 52, RAMP_H = 20, RAMP_R = 4;
const STEP = 1 / 240;
// Fever: after the last orange peg the bucket goes and the floor splits into five scoring holes,
// with round posts rising between them.
const HOLE_W = W / 5, HOLE_POINTS = [10000, 50000, 100000, 50000, 10000], CLEAR_HOLE = 100000;
// Between the holes: half-round domes on the floor (radius POST_R), and a quarter dome in each corner.
// postY is the top of a dome; its centre is POST_R below, on the bottom edge once risen.
const POST_R = 44, POST_Y = H - POST_R, POST_RISE = 0.6, POST_DROP = 84;
const postXs = [1, 2, 3, 4].map(i => i * HOLE_W), domeXs = [0, ...postXs, W];
const postY = g => POST_Y + POST_DROP * Math.max(0, 1 - g.feverT / POST_RISE);
// Peg points (times the multiplier before fever; flat during fever) and the shot totals that earn a free ball.
const PEG_POINTS = { blue: 10, green: 10, orange: 100, purple: 500 };
const FEVER_POINTS = { blue: 1000, green: 1000, orange: 1000, purple: 10000 };
const FREE_BALL_AT = [25000, 75000, 125000], UNUSED_BALL = 10000;
// Style shots: bonus points added to a shot's total (not multiplied by the pegs hit).
const STYLES = {
  wall: { name: 'Off the Wall', points: 2000 },         // lights a peg straight after a side wall
  long: { name: 'Long Shot', points: 25000 },           // an orange peg 350px+ from the last peg lit
  rush: { name: 'Orange Rush', points: 10000 },         // 5 orange pegs in one shot
  slide: { name: 'Super Slide', points: 2500 },         // rides bricks for 0.8s
  extreme: { name: 'Extreme Slide', points: 25000 },    // rides bricks for 2s
  skill: { name: 'Free Ball Skill', points: 10000 },    // lights 5+ pegs and lands in the bucket
  sick: { name: 'Sick Shot', points: 25000 },           // bounces up off the bucket's side, then lands in it
};
const SICK_BOUNCE = 60; // px/s upward after the bucket contact: a bounce, not a roll
// A ball crawling this long without getting any lower clears the lit pegs holding it up.
const STUCK_TIME = 0.55;
const LONG_SHOT = 350, RUSH = 5, SLIDE = 0.8, EXTREME_SLIDE = 2, SKILL_HITS = 5;
// Powers: the fireball burns everything within FIRE_R of its centre (a ball of fire 2.5x the size);
// Springy Pegs bounce back almost all of a hit; the Orange Magnet pulls toward the nearest orange
// peg within MAGNET_RANGE; Golden Hour multiplies peg points; Chain Lightning lights ZAP oranges.
const FIRE_R = 20, SPRING_BOUNCE = 0.93, MAGNET_RANGE = 240, MAGNET_PULL = 1300, GOLD = 3, ZAP = 3;
const SPIN_STOP = 2.2, SPIN_TIME = 3.1, SPIN_SLICES = 8; // the air-ball wheel

// One character per level; hitting a green peg uses its power.
const CHARACTERS = {
  guide: { name: 'Professor Plume', power: 'Wise Eye', blurb: 'Shows the first bounce for 3 shots.' },
  multi: { name: 'Bramble', power: 'Multiball', blurb: 'A second ball hops out.' },
  fire: { name: 'Ember', power: 'Fireball', blurb: 'Next ball burns through pegs.' },
  blast: { name: 'Buzzby', power: 'Pollen Burst', blurb: 'Lights every peg nearby.' },
  ghost: { name: 'Wisp', power: 'Spirit Return', blurb: 'The ball drops in again from the top.' },
  wide: { name: 'Puddle', power: 'Big Basket', blurb: 'Wider basket for 3 more shots.' },
  gold: { name: 'Goldie', power: 'Golden Hour', blurb: 'Triple peg points this shot and next.' },
  zap: { name: 'Volt', power: 'Chain Lightning', blurb: 'Zaps the 3 nearest orange pegs.' },
  spring: { name: 'Boing', power: 'Springy Pegs', blurb: 'Super bouncy pegs this shot and next.' },
  magnet: { name: 'Mags', power: 'Orange Magnet', blurb: 'Ball is pulled to orange, this shot and next.' },
};

// Moving pegs. p.m is the motion the server gave the peg (LevelGenerator.Motion); p.x0, p.y0 is
// where it sits at rest. Every peg of a moving shape carries the same motion, so the shape travels
// as one piece and the gaps inside it never change. A drifting peg leaves the board completely
// before it comes back on the other edge, so it is never in two places at once.
const DRIFT_PAD = PEG_R + 16, DRIFT_SPAN = W + 2 * DRIFT_PAD;
const wrapX = x => ((x + DRIFT_PAD) % DRIFT_SPAN + DRIFT_SPAN) % DRIFT_SPAN - DRIFT_PAD;
// Where a moving peg is at time t, and how fast it is going there: [x, y, vx, vy].
function pegPose(p, t) {
  const m = p.m, th = m.w * t + m.ph;
  if (m.k === 'drift') return [wrapX(p.x0 + m.ax * t), p.y0, m.ax, 0];
  if (m.k === 'orbit') return [p.x0 + m.ax * Math.cos(th), p.y0 + m.ay * Math.sin(th), -m.ax * m.w * Math.sin(th), m.ay * m.w * Math.cos(th)];
  const s = Math.sin(th), c = Math.cos(th) * m.w; // sweep: back and forth along (ax, ay)
  return [p.x0 + m.ax * s, p.y0 + m.ay * s, m.ax * c, m.ay * c];
}
// Puts every moving peg where it is at time t. Everything that runs the physics - the game, the aim
// guide, the look-ahead - poses the pegs for its own clock first, so they all agree.
function posePegs(pegs, t) {
  for (const p of pegs) if (p.m) {
    const [x, y, vx, vy] = pegPose(p, t);
    p.x = x; p.y = y; p.mvx = vx; p.mvy = vy;
  }
}

// Seeded RNG (mulberry32) + string hash, for the purple peg and unstick kicks. Levels are built by the server.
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

// level comes from the server (api/level): { name, power, balls, pegs: [{ x, y, a?, type }] }.
function createGame(seed, level, power) {
  const rng = makeRng(seed);
  const pegs = level.pegs.map(p => ({ ...p, hit: false, x0: p.x, y0: p.y }));
  posePegs(pegs, 0);
  const g = {
    rng, pegs, name: level.name, balls: [], ballsLeft: level.balls, score: 0, time: 0, state: 'aim', message: '',
    power: power || level.power, guide: 0, wide: 0, fire: false, ghosts: 0, fever: false,
    gold: 0, goldNow: false, spring: 0, magnet: 0,
    totalOrange: pegs.filter(p => p.type === 'orange').length,
    orangeHit: 0, shotPoints: 0, shotHits: 0, shots: [], styles: {},
    seg: newSeg(), before: null, hole: 0, feverT: 0, freeGiven: 0, bonus: 0, shotOranges: 0, shotStyles: new Set(), lastLit: null,
    half: BUCKET_HALF, // bucket half-width, eased toward bucketTarget
    events: [], // drained by the page for sound and effects
  };
  moveSpecials(g);
  return g;
}

// The green (power) pegs still standing and the one purple bonus peg jump to fresh blue pegs before every shot.
const newSeg = () => ({ points: 0, hits: 0, style: 0 });
const segScore = s => s.style + s.hits * s.points; // Peggle's shot formula: style + pegs hit * peg score
const pegScore = g => g.seg.hits * g.seg.points + (g.before ? g.before.hits * g.before.points : 0);
const shotScore = g => segScore(g.seg) + (g.before ? segScore(g.before) : 0) + g.hole;

function moveSpecials(g) {
  const greens = g.pegs.filter(p => p.type === 'green' && !p.hit).length;
  for (const p of g.pegs) if (p.type === 'purple' || p.type === 'green') p.type = 'blue';
  for (let i = 0; i <= greens; i++) {
    const blues = g.pegs.filter(p => p.type === 'blue' && !p.hit);
    if (!blues.length) break;
    blues[Math.floor(g.rng() * blues.length)].type = i < greens ? 'green' : 'purple';
  }
}

// Peggle's ladder on a 25-orange board: x2 at 15 left, x3 at 10, x5 at 6, x10 at 3. Boards with
// another orange count use the same fractions (10, 15, 19 and 22 of 25 cleared).
function multiplier(g) {
  const frac = g.orangeHit / g.totalOrange;
  return frac >= 0.88 ? 10 : frac >= 0.76 ? 5 : frac >= 0.6 ? 3 : frac >= 0.4 ? 2 : 1;
}

const newBall = (x, y, vx, vy) => ({ x, y, vx, vy, age: 0, lowestY: y, stall: 0, fire: false, spring: false, magnet: false, wall: false, slide: 0, slideGap: 0 });
// Arms a fresh shot's ball with the powers waiting for it (shared by shoot() and the guide).
function arm(g, ball) {
  ball.fire = g.fire;
  ball.spring = g.spring > 0;
  ball.magnet = g.magnet > 0;
  return ball;
}

// angle: radians from straight down, positive = right.
const launchVelocity = angle => [Math.sin(angle) * LAUNCH_SPEED, Math.cos(angle) * LAUNCH_SPEED];

function shoot(g, angle) {
  if (g.state !== 'aim') return false;
  const ball = arm(g, newBall(...launchPoint(angle), ...launchVelocity(angle)));
  g.fire = false;
  g.goldNow = g.gold > 0;
  for (const k of ['guide', 'gold', 'spring', 'magnet']) if (g[k]) g[k]--;
  g.balls = [ball];
  g.ballsLeft--;
  g.shotPoints = g.shotHits = 0;
  g.shotCaught = false;
  g.seg = newSeg(); g.before = null; g.hole = 0; g.freeGiven = 0;
  g.shotOranges = 0; g.shotStyles = new Set(); g.lastLit = null;
  g.message = '';
  g.state = 'flying';
  g.events.push({ type: 'shoot' });
  return true;
}

function usePower(g, peg, ball) {
  g.message = `${CHARACTERS[g.power].power}!`;
  g.events.push({ type: 'power', x: peg.x, y: peg.y });
  if (g.power === 'multi') { // the second ball hops out, never faster than a bounce
    const twin = newBall(ball.x, ball.y, -ball.vx || 150, -Math.abs(ball.vy));
    capSpeed(twin, 450);
    twin.spring = ball.spring; twin.magnet = ball.magnet;
    g.balls.push(twin);
  }
  else if (g.power === 'guide') g.guide = 3;
  else if (g.power === 'fire') g.fire = true;
  else if (g.power === 'ghost') g.ghosts++;
  else if (g.power === 'wide') g.wide = 4; // counts this shot
  else if (g.power === 'gold') { g.goldNow = true; g.gold = 1; } // this shot, and 1 more
  else if (g.power === 'spring') { for (const b of g.balls) b.spring = true; g.spring = 1; }
  else if (g.power === 'magnet') { for (const b of g.balls) b.magnet = true; g.magnet = 1; }
  else if (g.power === 'zap') for (const p of zapTargets(g.pegs, peg, p => p.hit)) {
    g.events.push({ type: 'zap', x: peg.x, y: peg.y, tx: p.x, ty: p.y });
    hitPeg(g, p, null);
  }
  else for (const p of g.pegs) if (Math.hypot(p.x - peg.x, p.y - peg.y) < 100) hitPeg(g, p, ball);
}

// Chain Lightning's targets: the nearest unlit orange pegs to the green one.
function zapTargets(pegs, from, lit) {
  return pegs.filter(p => p.type === 'orange' && !lit(p))
    .map(p => [p, Math.hypot(p.x - from.x, p.y - from.y)]).sort((a, b) => a[1] - b[1]).slice(0, ZAP).map(a => a[0]);
}

// Orange Magnet: a pull toward the nearest unlit orange peg in range, stronger as it gets closer.
function magnetPull(ball, pegs, lit, dt) {
  let best = null, bd = MAGNET_RANGE;
  for (const p of pegs) {
    if (p.type !== 'orange' || lit(p)) continue;
    const d = Math.hypot(p.x - ball.x, p.y - ball.y);
    if (d < bd) { bd = d; best = p; }
  }
  if (!best || bd < 1) return null;
  const a = MAGNET_PULL * (1 - 0.5 * bd / MAGNET_RANGE) * dt;
  ball.vx += (best.x - ball.x) / bd * a;
  ball.vy += (best.y - ball.y) / bd * a;
  return best;
}

function style(g, key, x, y) {
  if (g.shotStyles.has(key)) return; // each style once per shot
  g.shotStyles.add(key);
  g.seg.style += STYLES[key].points;
  g.styles[key] = (g.styles[key] || 0) + 1;
  g.events.push({ type: 'style', key, name: STYLES[key].name, points: STYLES[key].points, x, y });
}

function hitPeg(g, peg, ball) {
  if (peg.hit) return;
  peg.hit = true;
  // Scored at the multiplier it was hit under: the orange that reaches a new tier still pays the old one.
  const points = (g.fever ? FEVER_POINTS : PEG_POINTS)[peg.type] * (g.fever ? 1 : multiplier(g)) * (g.goldNow ? GOLD : 1);
  if (peg.type === 'orange') { g.orangeHit++; g.shotOranges++; }
  g.shotHits++;
  g.shotPoints += points;
  g.seg.hits++;
  g.seg.points += points;
  g.events.push({ type: 'hit', x: peg.x, y: peg.y, points, peg: peg.type, p: peg, n: g.shotHits, last: peg.type === 'orange' && g.orangeHit === g.totalOrange });
  if (ball) {
    if (ball.wall) style(g, 'wall', peg.x, peg.y);
    if (peg.type === 'orange' && g.lastLit && Math.hypot(peg.x - g.lastLit[0], peg.y - g.lastLit[1]) >= LONG_SHOT) style(g, 'long', peg.x, peg.y);
  }
  if (g.shotOranges >= RUSH) style(g, 'rush', peg.x, peg.y);
  g.lastLit = [peg.x, peg.y];
  // Free balls as the shot's peg score passes 25k, 75k and 125k.
  while (g.freeGiven < FREE_BALL_AT.length && pegScore(g) >= FREE_BALL_AT[g.freeGiven]) {
    g.freeGiven++;
    g.ballsLeft++;
    g.message = 'Free ball!';
    g.events.push({ type: 'freeball', x: peg.x, y: peg.y });
  }
  if (peg.type === 'orange' && g.orangeHit === g.totalOrange) { // fever: the rest of the shot scores separately
    g.fever = true;
    g.feverT = 0;
    g.before = g.seg;
    g.seg = newSeg();
    g.message = 'FLOWER FEVER!';
    g.events.push({ type: 'fever', x: peg.x, y: peg.y });
  }
  if (peg.type === 'green') usePower(g, peg, ball);
}

// Moves one ball by dt. onPeg is omitted by the aim guide, which must not light pegs.
function moveBall(ball, pegs, dt, onPeg) {
  ball.vy += GRAVITY * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.x < BALL_R) { ball.x = BALL_R; ball.vx = Math.abs(ball.vx) * BOUNCE; ball.wall = true; }
  if (ball.x > W - BALL_R) { ball.x = W - BALL_R; ball.vx = -Math.abs(ball.vx) * BOUNCE; ball.wall = true; }
  if (ball.y < BALL_R && ball.vy < 0) { ball.y = BALL_R; ball.vy = -ball.vy * BOUNCE; }
  // Pegs near the ball only; a few passes so pushing out of one peg never leaves it inside the next.
  const near = pegs.filter(p => Math.abs(p.x - ball.x) < 52 && Math.abs(p.y - ball.y) < 52);
  let touched = false;
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const p of near) {
      const [cx, cy, r, inside] = contact(p, ball);
      // A moving peg is solved in its own frame (as the bucket is), so one sweeping into the ball
      // bats it away and one sliding under it carries it along, instead of sinking into it.
      if (p.m) { ball.vx -= p.mvx; ball.vy -= p.mvy; }
      // The fireball burns a wider circle than the ball (FIRE_R) and passes through.
      const bump = collide(ball, cx, cy, r + (ball.fire ? FIRE_R - BALL_R : 0), !ball.fire, inside, !!p.c);
      if (p.m) { ball.vx += p.mvx; ball.vy += p.mvy; }
      if (bump) {
        touched = moved = true;
        if (onPeg) onPeg(p);
      }
    }
    if (!moved || ball.fire) break;
  }
  if (touched && !ball.fire) capSpeed(ball);
  return touched;
}

function capSpeed(ball, max = MAX_BOUNCE_SPEED) {
  const s = Math.hypot(ball.vx, ball.vy);
  if (s > max) { ball.vx *= max / s; ball.vy *= max / s; }
}

const clampTo = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// The point of a peg nearest the ball, as [x, y, radius, ballCentreIsInside]. Round pegs answer
// with their centre and radius; bricks with the nearest point on their outline (radius 0).
function contact(p, ball) {
  if (p.a === undefined) return [p.x, p.y, PEG_R, false];
  const ux = Math.cos(p.a), uy = Math.sin(p.a), nx = -uy, ny = ux, dx = ball.x - p.x, dy = ball.y - p.y;
  if (!p.c) { // straight tile, in its own frame: along u, across n
    const lx = dx * ux + dy * uy, ly = dx * nx + dy * ny;
    let cx = clampTo(lx, -BRICK_HALF, BRICK_HALF), cy = clampTo(ly, -BRICK_R, BRICK_R);
    const inside = Math.abs(lx) < BRICK_HALF && Math.abs(ly) < BRICK_R;
    if (inside) { if (BRICK_HALF - Math.abs(lx) < BRICK_R - Math.abs(ly)) cx = Math.sign(lx) * BRICK_HALF; else cy = Math.sign(ly) * BRICK_R; }
    return [p.x + ux * cx + nx * cy, p.y + uy * cx + ny * cy, 0, inside];
  }
  // Curved tile: a slice of a ring around O, between radii R0 +- BRICK_R, spanning +-span around the middle.
  const R = 1 / p.c, ox = p.x + nx * R, oy = p.y + ny * R, R0 = Math.abs(R), span = BRICK_HALF / R0;
  const mid = Math.atan2(p.y - oy, p.x - ox), rx = ball.x - ox, ry = ball.y - oy, rho = Math.hypot(rx, ry);
  let diff = Math.atan2(ry, rx) - mid;
  diff -= Math.round(diff / (2 * Math.PI)) * 2 * Math.PI;
  const inside = Math.abs(diff) < span && Math.abs(rho - R0) < BRICK_R;
  let ang = clampTo(diff, -span, span), rad = clampTo(rho, R0 - BRICK_R, R0 + BRICK_R);
  if (inside) {
    if (BRICK_R - Math.abs(rho - R0) < rho * Math.sin(span - Math.abs(diff))) rad = R0 + Math.sign(rho - R0) * BRICK_R;
    else { ang = Math.sign(diff) * span; rad = rho * Math.cos(span - Math.abs(diff)); }
  }
  return [ox + rad * Math.cos(mid + ang), oy + rad * Math.sin(mid + ang), 0, inside];
}

// The ball against the point (cx, cy) of radius r; bounces it when solid. inside = the ball's
// centre is already within the shape, so it is pushed out through that point, not away from it.
// grip and bounce override the surface's defaults (the moving bucket grips the ball to carry it along).
function collide(ball, cx, cy, r, solid = true, inside = false, rail = false, grip = FRICTION, bounce = BOUNCE) {
  const min = BALL_R + r, dx = ball.x - cx, dy = ball.y - cy, d2 = dx * dx + dy * dy;
  if (!inside && d2 >= min * min) return false;
  if (!solid) return true;
  const d = Math.sqrt(d2), flip = inside ? -1 : 1;
  const nx = d > 1e-9 ? flip * dx / d : 0, ny = d > 1e-9 ? flip * dy / d : -1;
  ball.x = cx + nx * min;
  ball.y = cy + ny * min;
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    const k = Math.min(1, -vn / SOFT_SPEED), full = ball.spring ? SPRING_BOUNCE : rail ? RAIL_BOUNCE : bounce, e = SOFT_BOUNCE + (full - SOFT_BOUNCE) * k;
    if (!rail) { // grip: shave a little off the sliding (tangential) part, more the harder the hit
      const vt = ball.vx * -ny + ball.vy * nx;
      ball.vx -= grip * k * vt * -ny;
      ball.vy -= grip * k * vt * nx;
    }
    ball.vx -= (1 + e) * vn * nx;
    ball.vy -= (1 + e) * vn * ny;
    // A dead-centre drop onto the top of something would otherwise bounce there forever.
    if (ny < -0.99 && Math.abs(ball.vx) < 5) ball.vx += cx < W / 2 ? 12 : -12;
  }
  return true;
}

// The bucket sweeps until the tips of its ramps touch each wall. Big Basket eases it wider (and its
// sweep shorter) over half a second instead of making it jump.
const BUCKET_HALF = 42, WIDE_HALF = 90, BUCKET_GROW = 96, BUCKET_SPEED = 1.1;
// The bucket grips (in its own frame, so a ball it sweeps into picks up its motion rather than the
// ramp sliding under it) and bounces livelier than a peg: a moving bucket bats the ball away hard.
const BUCKET_GRIP = 0.55, BUCKET_BOUNCE = 0.92;
const bucketTarget = g => (g.wide ? WIDE_HALF : BUCKET_HALF);
const bucketWidth = g => 2 * g.half;
const bucketTravel = g => W / 2 - g.half - RAMP_W - RAMP_R;
const bucketX = g => W / 2 + Math.sin(g.time * BUCKET_SPEED) * bucketTravel(g);
const bucketVx = g => Math.cos(g.time * BUCKET_SPEED) * BUCKET_SPEED * bucketTravel(g);
// One step of the clock, the bucket's width and the fever posts; shared by step() and the guide.
function tick(s) {
  s.time += STEP;
  posePegs(s.pegs, s.time);
  s.half += clampTo(bucketTarget(s) - s.half, -BUCKET_GROW * STEP, BUCKET_GROW * STEP);
  if (s.fever) s.feverT += STEP;
}
// The floor: the bucket, or in fever the posts between the scoring holes.
// covered: a lid closes the bucket's mouth, so the ball bounces off it instead of dropping in.
function collideFloor(g, ball, covered = false) {
  if (!g.fever) return collideBucket(g, ball, covered);
  let touched = false;
  for (const x of domeXs) touched = collide(ball, x, postY(g) + POST_R, POST_R) || touched;
  if (touched) capSpeed(ball);
  return touched;
}

// The bucket is closed while a fireball or Spirit Return ball is out: those bounce off the lid.
const lidFor = (g, ball) => ball.fire || g.ghosts > 0;
const bucketCovered = g => g.balls.some(b => lidFor(g, b)) || (g.state === 'aim' && g.fire);
// The lid: a low dome across the mouth, rim to rim (drawn along the same points in art.js).
const lidPoints = (bx, half) => [[bx - half, BUCKET_Y], [bx - half * 0.45, BUCKET_Y - 9], [bx + half * 0.45, BUCKET_Y - 9], [bx + half, BUCKET_Y]];

// Ball against the moving bucket: solved in the bucket's own frame, so a rim or ramp
// sweeping into the ball bats it away properly instead of sinking into it.
function collideBucket(g, ball, covered) {
  const bx = bucketX(g), half = bucketWidth(g) / 2, vb = bucketVx(g), lid = covered && lidPoints(bx, half);
  let touched = false;
  ball.vx -= vb;
  for (let pass = 0; pass < 2; pass++) {
    for (const d of [-1, 1]) {
      touched = collideSeg(ball, bx + d * half, BUCKET_Y, bx + d * (half + RAMP_W), BUCKET_Y + RAMP_H, RAMP_R, BUCKET_GRIP, BUCKET_BOUNCE) || touched;
    }
    if (lid) for (let i = 0; i < 3; i++) touched = collideSeg(ball, ...lid[i], ...lid[i + 1], RAMP_R, BUCKET_GRIP, BUCKET_BOUNCE) || touched;
  }
  ball.vx += vb;
  if (touched) capSpeed(ball);
  return touched;
}

// The angle whose free flight (no pegs: the per-step gravity of moveBall) passes through the field
// point (tx, ty), so the mouse marks where the ball arrives rather than where the barrel points.
// Of the reachable angles it takes the most direct; an unreachable point gets the nearest miss.
function aimAt(tx, ty, maxAngle) {
  const dx = Math.abs(tx - LAUNCHER.x), side = tx < LAUNCHER.x ? -1 : 1;
  // How far the shot is below the target (+) or above it (-) when it reaches the target's column.
  const miss = a => {
    let [x, y] = launchPoint(a), [vx, vy] = launchVelocity(a);
    x -= LAUNCHER.x;
    if (x >= dx) return y - ty;
    for (let i = 0; i < 240 * 4 && y < H + 200; i++) {
      vy += GRAVITY * STEP; x += vx * STEP; y += vy * STEP;
      if (x >= dx) return y - ty;
    }
    return Infinity; // never got there: far too steep
  };
  if (dx < 1) return 0;
  const N = 145;
  let prev = 0, prevM = miss(0), best = 0, bestM = Math.abs(prevM);
  for (let i = 1; i <= N; i++) {
    const a = (maxAngle * i) / N, m = miss(a);
    if (prevM > 0 && m <= 0 && Number.isFinite(prevM)) { // crossed the target: bisect
      let lo = prev, hi = a;
      for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (miss(mid) > 0) lo = mid; else hi = mid; }
      return side * (lo + hi) / 2;
    }
    if (Math.abs(m) < bestM) { best = a; bestM = Math.abs(m); }
    prev = a; prevM = m;
  }
  return side * best;
}

// Where a shot at this angle will go, using exactly the per-step physics of step() (pegs and
// the moving bucket), without lighting anything. Returns every step's position and the indices
// where it bounced; stops tailSteps after the last bounce asked for.
// Pegs are not lit, but what lighting them would change for this ball is followed: a Big Basket or
// the last orange peg (the bucket gives way to the fever posts) mid-flight.
function predictPath(g, angle, maxBounces, maxSteps = 240 * 4, tailSteps = maxBounces > 1 ? 30 : 1) {
  const ball = arm(g, newBall(...launchPoint(angle), ...launchVelocity(angle)));
  const sim = { time: g.time, pegs: g.pegs, wide: g.wide, half: g.half, fever: g.fever, feverT: g.feverT }, pts = [], bounces = [], lit = new Set();
  let oranges = g.totalOrange - g.orangeHit;
  const light = p => {
    if (p.hit || lit.has(p)) return;
    lit.add(p);
    if (p.type === 'orange' && --oranges === 0) { sim.fever = true; sim.feverT = 0; }
    if (p.type === 'green' && g.power === 'wide') sim.wide = 4;
    if (p.type === 'green' && g.power === 'blast') for (const q of g.pegs) if (Math.hypot(q.x - p.x, q.y - p.y) < 100) light(q);
    if (p.type === 'green' && g.power === 'zap') for (const q of zapTargets(g.pegs, p, isLit)) light(q);
    if (p.type === 'green' && g.power === 'spring') ball.spring = true;
    if (p.type === 'green' && g.power === 'magnet') ball.magnet = true;
  }, isLit = p => p.hit || lit.has(p);
  let cooling = 0, tail = Infinity;
  for (let i = 0; i < maxSteps && i < tail && ball.y < H + BALL_R; i++) {
    tick(sim);
    if (ball.magnet) magnetPull(ball, g.pegs, isLit, STEP);
    const hit = moveBall(ball, g.pegs, STEP, light) && !ball.fire;
    const bucket = collideFloor(sim, ball, ball.fire);
    pts.push([ball.x, ball.y]);
    if ((hit || bucket) && !cooling) {
      if (bounces.length === maxBounces) { pts.pop(); break; } // the next contact after the last one asked for ends the path
      bounces.push(pts.length - 1);
      cooling = 12; // one contact can last a few steps
      if (bounces.length === maxBounces) tail = i + tailSteps;
    }
    if (cooling) cooling--;
  }
  posePegs(g.pegs, g.time); // put the moving pegs back where the game has them
  return { pts, bounces };
}

// The last orange peg, if a ball in flight is about to clear the board: it will touch every orange
// peg still standing within `seconds` (so a ball can take the last two or three in one run and
// still get the close-up as it nears the final one). Runs the real physics ahead on copies; changes nothing.
function lastOrangeAhead(g, seconds = 0.45) {
  if (g.state !== 'flying' || g.fever) return null;
  const left = g.pegs.filter(p => p.type === 'orange' && !p.hit);
  if (!left.length || left.length > 4) return null;
  let found = null;
  for (const b of g.balls) {
    if (!left.some(p => Math.hypot(b.x - p.x, b.y - p.y) < 260)) continue;
    const ball = { ...b }, sim = { time: g.time, pegs: g.pegs, wide: g.wide, half: g.half, fever: false, feverT: 0 }, lit = new Set();
    let last = null;
    for (let i = 0; i < seconds * 240 && !last && ball.y < H + BALL_R; i++) {
      tick(sim);
      if (ball.magnet) magnetPull(ball, g.pegs, p => p.hit || lit.has(p), STEP);
      moveBall(ball, g.pegs, STEP, p => {
        if (p.type !== 'orange' || p.hit || lit.has(p)) return;
        lit.add(p);
        if (lit.size === left.length) last = p;
      });
      collideFloor(sim, ball, lidFor(g, ball));
    }
    if (last) { found = { ball: b, peg: last }; break; }
  }
  posePegs(g.pegs, g.time); // put the moving pegs back where the game has them
  return found;
}

// Ball against a thick line segment (bucket wedges).
function collideSeg(ball, x1, y1, x2, y2, r, grip, bounce) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((ball.x - x1) * dx + (ball.y - y1) * dy) / (dx * dx + dy * dy)));
  return collide(ball, x1 + t * dx, y1 + t * dy, r, true, false, false, grip, bounce);
}

// Advance the game by exactly STEP seconds (fixed step keeps physics identical everywhere).
function step(g) {
  tick(g);
  if (g.state === 'spin') return spinStep(g);
  if (g.state !== 'flying') return;
  for (const ball of g.balls.slice()) {
    const prevY = ball.y;
    let brick = false;
    if (ball.magnet) ball.pull = magnetPull(ball, g.pegs, p => p.hit, STEP);
    moveBall(ball, g.pegs, STEP, p => {
      hitPeg(g, p, ball);
      ball.wall = false;
      ball.sick = false; // a peg in between: it was a peg shot, not a bucket bounce
      if (p.a !== undefined) brick = true;
      // A fresh contact (new peg, or the same one after a gap) is an event the page can bang on.
      if (p !== ball.touchPeg || g.time - ball.touchT > 0.1) g.events.push({ type: 'touch', x: ball.x, y: ball.y, peg: p.type, ball });
      ball.touchPeg = p;
      ball.touchT = g.time;
    });
    ball.age += STEP;
    // Riding bricks at speed: Super Slide, then Extreme Slide.
    if (brick && Math.hypot(ball.vx, ball.vy) > 120) { ball.slide += STEP; ball.slideGap = 0; }
    else if (++ball.slideGap > 8) ball.slide = 0;
    if (ball.slide >= SLIDE) style(g, 'slide', ball.x, ball.y);
    if (ball.slide >= EXTREME_SLIDE) style(g, 'extreme', ball.x, ball.y);
    // Stuck = crawling (not just slowing at the top of a bounce) with no new lowest point.
    // Clear the lit pegs it rests on; only nudge it if there were none to clear.
    if (ball.y > ball.lowestY + 2) { ball.lowestY = ball.y; ball.stall = 0; }
    else if (Math.hypot(ball.vx, ball.vy) < 40) ball.stall += STEP;
    if (ball.stall > STUCK_TIME) {
      const before = g.pegs.length;
      g.pegs = g.pegs.filter(p => !p.hit);
      if (g.pegs.length === before) { ball.vx += g.rng() < 0.5 ? 90 : -90; ball.vy = -60; }
      ball.stall = 0;
      ball.lowestY = ball.y;
    }
    // Sick Shot: a real bounce up off the bucket's side or rim (not a graze on the way in), then the catch.
    const covered = lidFor(g, ball), floor = collideFloor(g, ball, covered);
    if (floor && !g.fever && ball.vy < -SICK_BOUNCE) ball.sick = true;
    if (floor && g.fever) { // the fever pillars are hits too
      if (ball.touchPeg !== 'post' || g.time - ball.touchT > 0.1) g.events.push({ type: 'touch', x: ball.x, y: ball.y, peg: 'post', ball });
      ball.touchPeg = 'post';
      ball.touchT = g.time;
    }
    const bx = bucketX(g), half = bucketWidth(g) / 2;
    if (g.fever && ball.y > H + BALL_R) { // into a scoring hole
      const hole = clampTo(Math.floor(ball.x / HOLE_W), 0, 4), clear = g.pegs.every(p => p.hit);
      const points = clear ? CLEAR_HOLE : HOLE_POINTS[hole];
      g.hole += points;
      g.events.push({ type: 'hole', hole, points, clear, x: ball.x, y: H });
      g.balls.splice(g.balls.indexOf(ball), 1);
    } else if (!g.fever && !covered && prevY < BUCKET_Y && ball.y >= BUCKET_Y && Math.abs(ball.x - bx) < half) {
      g.ballsLeft++;
      g.shotCaught = true;
      g.message = 'Free ball!';
      if (g.shotHits >= SKILL_HITS) style(g, 'skill', ball.x, BUCKET_Y);
      if (ball.sick) style(g, 'sick', ball.x, BUCKET_Y);
      g.events.push({ type: 'bucket', x: ball.x, y: BUCKET_Y, vx: ball.vx, vy: ball.vy });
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

// Shot points = style + pegs hit * peg score. The fever shot is two such parts, before and after the
// last orange peg, plus the hole it falls in.
function endShot(g) {
  const points = shotScore(g);
  g.score += points;
  g.shots.push({ hits: g.shotHits, oranges: g.shotOranges, points, caught: g.shotCaught, fever: !!g.before,
    styles: g.shotStyles.size, hole: g.hole });
  g.events.push({ type: 'shotend', points, before: g.before && segScore(g.before), after: g.before && segScore(g.seg), hole: g.hole });
  g.pegs = g.pegs.filter(p => !p.hit);
  g.ghosts = 0;
  g.goldNow = false;
  if (g.wide) g.wide--;
  if (!g.shotHits && !g.shotCaught) { // air ball: spin the wheel, 50/50 for the ball back
    const win = g.rng() < 0.5, slice = 2 * Math.PI / SPIN_SLICES;
    const k = 2 * Math.floor(g.rng() * SPIN_SLICES / 2) + (win ? 0 : 1), at = (k + 0.2 + 0.6 * g.rng()) * slice;
    // Final wheel turn that puts slice k under the pointer at the top (-90 degrees), after 5 whole turns.
    const turn = 10 * Math.PI + (((-Math.PI / 2 - at) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    g.spin = { win, turn, t: 0 };
    g.state = 'spin';
    g.message = '';
    g.events.push({ type: 'spin' });
    return;
  }
  settle(g);
}

// Wheel angle at time t: fast, then easing to a stop at SPIN_STOP.
const spinAngle = s => s.turn * (1 - (1 - Math.min(s.t / SPIN_STOP, 1)) ** 3);

function spinStep(g) {
  const s = g.spin, was = s.t;
  s.t += STEP;
  if (was < SPIN_STOP && s.t >= SPIN_STOP) {
    if (s.win) { g.ballsLeft++; g.message = ''; g.events.push({ type: 'spinwin', x: W / 2, y: 255 }); }
    else { g.message = ''; g.events.push({ type: 'spinlose', x: W / 2, y: 255 }); }
  }
  if (s.t >= SPIN_TIME) { g.spin = null; settle(g); }
}

// After a shot (and any spin): win, lose or aim again.
function settle(g) {
  if (g.orangeHit === g.totalOrange) {
    g.bonus = g.ballsLeft * UNUSED_BALL; // 10,000 for every ball left unshot
    g.score += g.bonus;
    g.state = 'won';
  } else if (g.ballsLeft <= 0) {
    g.state = 'lost';
  } else {
    g.state = 'aim';
    moveSpecials(g);
    return;
  }
  g.events.push({ type: g.state });
}

// Efficiency ranks: clearing the board with balls to spare is the skill (each is also worth 10,000).
const RANKS = [[8, '👑', 'Legend'], [6, '💎', 'Master'], [4, '🎯', 'Sharpshooter'], [2, '⭐', 'Skilled'], [0, '🌱', 'Cleared']];
function rank(g) {
  if (g.state !== 'won') return { icon: '💥', name: 'Out of balls' };
  const [, icon, name] = RANKS.find(([min]) => g.ballsLeft >= min);
  return { icon, name };
}

// One emoji per shot, Wordle style.
const shotIcon = s => s.fever ? '🔥' : s.caught ? '🪣' : !s.hits ? '⚫' : s.points >= FREE_BALL_AT[0] ? '💥' : s.oranges >= 3 ? '🟧' : s.oranges ? '🟠' : '⚪';

function shareText(g, title, url) {
  const r = rank(g), n = x => x.toLocaleString('en-US');
  return [
    `🌸 PEGFALL · ${title}`,
    g.state === 'won' ? `${r.icon} ${r.name.toUpperCase()} · cleared in ${g.shots.length} shot${g.shots.length === 1 ? '' : 's'}, ${g.ballsLeft} to spare`
      : `${r.icon} ${r.name} · ${g.totalOrange - g.orangeHit} orange left`,
    `🎯 ${g.shots.map(shotIcon).join('')}${g.state === 'won' ? ' ' + '🟢'.repeat(Math.min(g.ballsLeft, 10)) : ''}`,
    `🏆 ${n(g.score)} pts`,
    url,
  ].filter(Boolean).join('\n');
}

if (typeof module !== 'undefined') {
  module.exports = {
    W, H, PEG_R, BALL_R, STEP, GRAVITY, MAX_BOUNCE_SPEED, BRICK_HALF, BRICK_R, SPIN_STOP, SPIN_TIME, SPIN_SLICES, contact, spinAngle, predictPath, aimAt, BUCKET_Y, RAMP_W, RAMP_H, RAMP_R, CHARACTERS, makeRng, createGame, shoot, step, bucketX, bucketWidth, lidPoints, bucketCovered,
    multiplier, shareText, rank, hitPeg, lastOrangeAhead, postXs, domeXs, postY, POST_R, HOLE_W, HOLE_POINTS, CLEAR_HOLE, STYLES, FREE_BALL_AT,
    PEG_POINTS, FEVER_POINTS, FIRE_R, GOLD, ZAP, MAGNET_RANGE, zapTargets, pegPose, posePegs, wrapX, DRIFT_PAD, DRIFT_SPAN,
  };
}
