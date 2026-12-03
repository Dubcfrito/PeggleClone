// Pure game logic: no DOM, so test.js can run it under Node.
const W = 800, H = 600, PEG_R = 10, BALL_R = 8;
// A brick is a square-cornered tile BRICK_HALF*2 long and BRICK_R*2 thick. With p.c (curvature,
// 1/radius, signed) it bends along an arc whose centre lies on its left normal.
const BRICK_R = 7, BRICK_HALF = 16;
// Bounces keep 68% of impact speed with a little grip along the surface, and nothing leaves a
// bounce faster than MAX_BOUNCE_SPEED, so a long fall can't fling the ball across the board.
// Only soft touches are damped harder, so a resting ball still settles.
const GRAVITY = 850, LAUNCH_SPEED = 650, BOUNCE = 0.68, SOFT_BOUNCE = 0.3, SOFT_SPEED = 60;
const FRICTION = 0.06, MAX_BOUNCE_SPEED = 620;
// Curved bricks are rails: they soak up most of a hit and have no grip, so the ball settles onto the curve and glides along it.
const RAIL_BOUNCE = 0.4;
// The cannon turns about LAUNCHER; the ball leaves the end of its barrel, MUZZLE further along it,
// so the shot, the aim guide and the drawn barrel all share one axis.
const LAUNCHER = { x: W / 2, y: 4 }, MUZZLE = 56;
const launchPoint = angle => [LAUNCHER.x + Math.sin(angle) * MUZZLE, LAUNCHER.y + Math.cos(angle) * MUZZLE];
// The bucket: gentle ramps either side of the opening, down to the floor. Each ramp is a
// capsule of radius RAMP_R; its rounded top end is the corner of the mouth.
const BUCKET_Y = 580, RAMP_W = 52, RAMP_H = 20, RAMP_R = 4;
const STEP = 1 / 240;
const SPIN_STOP = 2.2, SPIN_TIME = 3.1, SPIN_SLICES = 8; // the air-ball wheel

// One character per level; hitting a green peg uses its power.
const CHARACTERS = {
  guide: { name: 'Professor Plume', power: 'Wise Eye', blurb: 'Shows every bounce for 3 shots.' },
  multi: { name: 'Bramble', power: 'Multiball', blurb: 'A second ball hops out.' },
  fire: { name: 'Ember', power: 'Fireball', blurb: 'Next ball burns through pegs.' },
  blast: { name: 'Buzzby', power: 'Pollen Burst', blurb: 'Lights every peg nearby.' },
  ghost: { name: 'Wisp', power: 'Spirit Return', blurb: 'The ball drops in again from the top.' },
  wide: { name: 'Puddle', power: 'Big Basket', blurb: 'Wider basket for 3 more shots.' },
};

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
  const pegs = level.pegs.map(p => ({ ...p, hit: false }));
  const g = {
    rng, pegs, name: level.name, balls: [], ballsLeft: level.balls, score: 0, time: 0, state: 'aim', message: '',
    power: power || level.power, guide: 0, wide: 0, fire: false, ghosts: 0, fever: false,
    totalOrange: pegs.filter(p => p.type === 'orange').length,
    orangeHit: 0, shotPoints: 0, shotHits: 0, shots: [],
    events: [], // drained by the page for sound and effects
  };
  moveSpecials(g);
  return g;
}

// The green (power) pegs still standing and the one purple bonus peg jump to fresh blue pegs before every shot.
function moveSpecials(g) {
  const greens = g.pegs.filter(p => p.type === 'green' && !p.hit).length;
  for (const p of g.pegs) if (p.type === 'purple' || p.type === 'green') p.type = 'blue';
  for (let i = 0; i <= greens; i++) {
    const blues = g.pegs.filter(p => p.type === 'blue' && !p.hit);
    if (!blues.length) break;
    blues[Math.floor(g.rng() * blues.length)].type = i < greens ? 'green' : 'purple';
  }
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
  const ball = newBall(...launchPoint(angle), ...launchVelocity(angle));
  ball.fire = g.fire;
  g.fire = false;
  if (g.guide) g.guide--;
  g.balls = [ball];
  g.ballsLeft--;
  g.shotPoints = g.shotHits = 0;
  g.shotCaught = false;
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
    g.balls.push(twin);
  }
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
  // Pegs near the ball only; a few passes so pushing out of one peg never leaves it inside the next.
  const near = pegs.filter(p => Math.abs(p.x - ball.x) < 40 && Math.abs(p.y - ball.y) < 40);
  let touched = false;
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const p of near) {
      const [cx, cy, r, inside] = contact(p, ball);
      if (collide(ball, cx, cy, r, !ball.fire, inside, !!p.c)) {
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
function collide(ball, cx, cy, r, solid = true, inside = false, rail = false) {
  const min = BALL_R + r, dx = ball.x - cx, dy = ball.y - cy, d2 = dx * dx + dy * dy;
  if (!inside && d2 >= min * min) return false;
  if (!solid) return true;
  const d = Math.sqrt(d2), flip = inside ? -1 : 1;
  const nx = d > 1e-9 ? flip * dx / d : 0, ny = d > 1e-9 ? flip * dy / d : -1;
  ball.x = cx + nx * min;
  ball.y = cy + ny * min;
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    const hard = vn < -SOFT_SPEED, e = !hard ? SOFT_BOUNCE : rail ? RAIL_BOUNCE : BOUNCE;
    if (hard && !rail) { // grip: shave a little off the sliding (tangential) part
      const vt = ball.vx * -ny + ball.vy * nx;
      ball.vx -= FRICTION * vt * -ny;
      ball.vy -= FRICTION * vt * nx;
    }
    ball.vx -= (1 + e) * vn * nx;
    ball.vy -= (1 + e) * vn * ny;
    // A dead-centre drop onto the top of something would otherwise bounce there forever.
    if (ny < -0.99 && Math.abs(ball.vx) < 5) ball.vx += cx < W / 2 ? 12 : -12;
  }
  return true;
}

const bucketWidth = g => (g.wide ? 180 : 84);
// The path is the same at either width, so Big Basket widens it in place instead of making it jump.
const BUCKET_TRAVEL = W / 2 - 90 - RAMP_R - RAMP_W, BUCKET_SPEED = 1.1;
const bucketX = g => W / 2 + Math.sin(g.time * BUCKET_SPEED) * BUCKET_TRAVEL;
const bucketVx = g => Math.cos(g.time * BUCKET_SPEED) * BUCKET_SPEED * BUCKET_TRAVEL;

// Ball against the moving bucket: solved in the bucket's own frame, so a rim or ramp
// sweeping into the ball bats it away properly instead of sinking into it.
function collideBucket(g, ball) {
  const bx = bucketX(g), half = bucketWidth(g) / 2, vb = bucketVx(g);
  let touched = false;
  ball.vx -= vb;
  for (let pass = 0; pass < 2; pass++)
    for (const d of [-1, 1]) {
      touched = collideSeg(ball, bx + d * half, BUCKET_Y, bx + d * (half + RAMP_W), BUCKET_Y + RAMP_H, RAMP_R) || touched;
    }
  ball.vx += vb;
  if (touched) capSpeed(ball);
  return touched;
}

// Where a shot at this angle will go, using exactly the per-step physics of step() (pegs and
// the moving bucket), without lighting anything. Returns every step's position and the indices
// where it bounced; stops a little after the last bounce asked for.
function predictPath(g, angle, maxBounces, maxSteps = 240 * 4) {
  const ball = newBall(...launchPoint(angle), ...launchVelocity(angle));
  ball.fire = g.fire;
  const sim = { time: g.time, wide: g.wide }, pts = [], bounces = [];
  let cooling = 0, tail = Infinity;
  for (let i = 0; i < maxSteps && i < tail && ball.y < H + BALL_R; i++) {
    sim.time += STEP;
    const hit = moveBall(ball, g.pegs, STEP) && !ball.fire;
    const bucket = collideBucket(sim, ball);
    pts.push([ball.x, ball.y]);
    if ((hit || bucket) && !cooling) {
      bounces.push(pts.length - 1);
      cooling = 12; // one contact can last a few steps
      if (bounces.length === maxBounces) tail = i + (maxBounces > 1 ? 30 : 1);
    }
    if (cooling) cooling--;
  }
  return { pts, bounces };
}

// Ball against a thick line segment (bucket wedges).
function collideSeg(ball, x1, y1, x2, y2, r) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((ball.x - x1) * dx + (ball.y - y1) * dy) / (dx * dx + dy * dy)));
  return collide(ball, x1 + t * dx, y1 + t * dy, r);
}

// Advance the game by exactly STEP seconds (fixed step keeps physics identical everywhere).
function step(g) {
  g.time += STEP;
  if (g.state === 'spin') return spinStep(g);
  if (g.state !== 'flying') return;
  for (const ball of g.balls.slice()) {
    const prevY = ball.y;
    moveBall(ball, g.pegs, STEP, p => hitPeg(g, p, ball));
    ball.age += STEP;
    // Stuck = crawling (not just slowing at the top of a bounce) with no new lowest point.
    // Clear the lit pegs it rests on; only nudge it if there were none to clear.
    if (ball.y > ball.lowestY + 2) { ball.lowestY = ball.y; ball.stall = 0; }
    else if (Math.hypot(ball.vx, ball.vy) < 40) ball.stall += STEP;
    if (ball.stall > 1) {
      const before = g.pegs.length;
      g.pegs = g.pegs.filter(p => !p.hit);
      if (g.pegs.length === before) { ball.vx += g.rng() < 0.5 ? 90 : -90; ball.vy = -60; }
      ball.stall = 0;
      ball.lowestY = ball.y;
    }
    collideBucket(g, ball);
    const bx = bucketX(g), half = bucketWidth(g) / 2;
    if (prevY < BUCKET_Y && ball.y >= BUCKET_Y && Math.abs(ball.x - bx) < half) {
      g.ballsLeft++;
      g.shotCaught = true;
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
  if (!g.shotHits && !g.shotCaught) { // air ball: spin the wheel, 50/50 for the ball back
    const win = g.rng() < 0.5, slice = 2 * Math.PI / SPIN_SLICES;
    const k = 2 * Math.floor(g.rng() * SPIN_SLICES / 2) + (win ? 0 : 1), at = (k + 0.2 + 0.6 * g.rng()) * slice;
    // Final wheel turn that puts slice k under the pointer at the top (-90 degrees), after 5 whole turns.
    const turn = 10 * Math.PI + (((-Math.PI / 2 - at) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    g.spin = { win, turn, t: 0 };
    g.state = 'spin';
    g.message = 'Air ball!';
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
    if (s.win) { g.ballsLeft++; g.message = 'Heaven sent: free ball!'; g.events.push({ type: 'spinwin', x: W / 2, y: 255 }); }
    else { g.message = 'The devil keeps it'; g.events.push({ type: 'spinlose', x: W / 2, y: 255 }); }
  }
  if (s.t >= SPIN_TIME) { g.spin = null; settle(g); }
}

// After a shot (and any spin): win, lose or aim again.
function settle(g) {
  if (g.orangeHit === g.totalOrange) {
    g.score += g.ballsLeft * 10000;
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
    W, H, PEG_R, BALL_R, STEP, GRAVITY, MAX_BOUNCE_SPEED, BRICK_HALF, BRICK_R, SPIN_STOP, SPIN_TIME, SPIN_SLICES, contact, spinAngle, predictPath, BUCKET_Y, RAMP_W, RAMP_H, RAMP_R, CHARACTERS, makeRng, createGame, shoot, step, bucketX, bucketWidth,
    multiplier, shareText,
  };
}
