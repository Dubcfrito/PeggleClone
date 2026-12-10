// Run: node test.js   (browser game logic; level generation is tested by: dotnet run -- selftest)
const assert = require('node:assert');
const G = require('./wwwroot/game.js');

// A hand-made level in the shape the server sends: grid of round pegs plus some bricks.
function level(power = 'multi') {
  const pegs = [];
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 9; c++) {
      const i = pegs.length;
      pegs.push({ x: 110 + c * 72 + (r % 2) * 36, y: 140 + r * 45, type: i % 3 === 0 ? 'orange' : i === 4 || i === 31 ? 'green' : 'blue', ...(i % 5 === 0 ? { a: 0.6 } : i % 7 === 0 ? { a: -0.4, c: i % 2 ? 0.035 : -0.03 } : {}) });
    }
  return { name: 'Test', power, balls: 10, pegs };
}

// How far a ball sits inside the nearest solid thing (pegs, bucket rims, ramps); 0 = not inside.
function depth(g, b) {
  const into = (cx, cy, r) => Math.max(0, G.BALL_R + r - Math.hypot(b.x - cx, b.y - cy));
  let worst = 0;
  if (!b.fire) for (const p of g.pegs) {
    const [cx, cy, r, inside] = G.contact(p, b);
    worst = Math.max(worst, inside ? G.BALL_R + Math.hypot(b.x - cx, b.y - cy) : into(cx, cy, r));
  }
  const bx = G.bucketX(g), half = G.bucketWidth(g) / 2;
  if (!g.fever) for (const d of [-1, 1]) { // in fever the bucket is gone: the ball falls past it into the holes
    const x1 = bx + d * half, y1 = G.BUCKET_Y, dx = d * G.RAMP_W, dy = G.RAMP_H;
    const t = Math.max(0, Math.min(1, ((b.x - x1) * dx + (b.y - y1) * dy) / (dx * dx + dy * dy)));
    worst = Math.max(worst, into(x1 + t * dx, y1 + t * dy, G.RAMP_R));
  }
  return worst;
}

function play(seed, angles, power) {
  const g = G.createGame(seed, level(power));
  const seen = new Set();
  for (let i = 0; g.state === 'aim'; i++) {
    G.shoot(g, angles[i % angles.length]);
    let steps = 0;
    while (g.state === 'flying' || g.state === 'spin') {
      G.step(g);
      assert(++steps < 240 * 120, `shot never ended (seed ${seed}, ${power})`);
      assert(g.balls.every(b => Number.isFinite(b.x + b.y)), 'ball position broke');
      for (const b of g.balls) assert(depth(g, b) < 0.5, `ball ${depth(g, b).toFixed(2)}px inside something (seed ${seed}, ${power})`);
    }
    for (const e of g.events.splice(0)) seen.add(e.type);
  }
  g.seen = seen;
  return g;
}

// Same level and shots => same outcome (what makes daily scores comparable).
const angles = [0, 0.4, -0.7, 1.1, -0.2];
assert.strictEqual(play('x', angles).score, play('x', angles).score);

// Many shot patterns always end, with every power.
for (const power of Object.keys(G.CHARACTERS)) {
  let triggered = false;
  for (let i = 0; i < 40; i++) {
    const g = play('p' + i, angles.map(a => a + i * 0.03), power);
    assert(g.state === 'won' || g.state === 'lost');
    triggered = g.seen.has('power') || triggered;
  }
  assert(triggered, `${power} never triggered`);
}

// A ball landing on a bucket wedge bounces outward instead of dropping in.
{
  const g = G.createGame('w', { name: '', power: 'multi', balls: 10, pegs: [{ x: 400, y: 300, type: 'orange' }] });
  g.pegs = [];
  g.state = 'flying';
  g.balls = [{ x: 345, y: 520, vx: 0, vy: 200, age: 0, lowestY: 520, stall: 0, fire: false }];
  for (let i = 0; i < 240 * 2 && g.balls.length; i++) G.step(g);
  assert(!g.events.some(e => e.type === 'bucket'), 'ball on the wedge was caught');
}
// Balls dropped all along the moving bucket never sink into it, and the ones that hit a ramp or rim bounce off.
{
  let caught = 0, bounced = 0;
  for (let i = 0; i < 400; i++) {
    const g = G.createGame('b' + i, { name: '', power: 'multi', balls: 10, pegs: [{ x: 400, y: 300, type: 'orange' }] });
    g.pegs = [];
    g.time = i * 0.037;
    g.state = 'flying';
    g.balls = [{ x: 40 + (i * 1.79) % 720, y: 420, vx: (i % 5 - 2) * 40, vy: 150, age: 0, lowestY: 420, stall: 0, fire: false }];
    while (g.balls.length) {
      G.step(g);
      for (const b of g.balls) assert(depth(g, b) < 0.5, `ball ${depth(g, b).toFixed(2)}px inside the bucket (drop ${i})`);
      if (g.balls[0]?.vy < 0) { bounced++; break; }
    }
    caught += g.events.some(e => e.type === 'bucket');
  }
  assert(caught > 10 && bounced > 10, `caught ${caught}, bounced ${bounced}`);
}

// The moving bucket knocks a ball away: a ball touching the top of the right ramp as it sweeps in gets launched.
{
  const g = G.createGame('bat', { name: '', power: 'multi', balls: 10, pegs: [{ x: 400, y: 300, type: 'orange' }] });
  g.pegs = [];
  g.time = 0; // bucket centred and moving right at full speed
  g.state = 'flying';
  const rim = G.bucketX(g) + G.bucketWidth(g) / 2;
  g.balls = [{ x: rim + G.RAMP_R + G.BALL_R + 1, y: G.BUCKET_Y - 1, vx: 0, vy: 0, age: 0, lowestY: 0, stall: 0, fire: false }];
  for (let i = 0; i < 12; i++) G.step(g);
  const sp = Math.hypot(g.balls[0].vx, g.balls[0].vy);
  assert(sp > 100, `moving ramp should knock the ball away, got speed ${sp.toFixed(0)}`);
}

// The aim guide (and Wise Eye's 3-bounce guide) is exactly where the real ball goes.
for (const a of [-1.2, -0.6, -0.1, 0.25, 0.7, 1.3]) {
  const g = G.createGame('guide', level('guide'));
  g.time = 3.3;
  const { pts, bounces } = G.predictPath(g, a, 3);
  assert(bounces.length >= 1, `no bounce predicted at ${a}`);
  G.shoot(g, a);
  for (let i = 0; i < pts.length && g.balls.length === 1; i++) {
    G.step(g);
    const b = g.balls[0];
    if (b) assert(Math.hypot(b.x - pts[i][0], b.y - pts[i][1]) < 1e-9, `guide off by ${Math.hypot(b.x - pts[i][0], b.y - pts[i][1]).toFixed(2)}px at step ${i}, angle ${a}`);
  }
}

// Hard hits bounce but don't spring (no "sinking", no flinging); soft touches are damped so balls settle.
{
  const hit = vy => {
    const g = G.createGame('e', { name: '', power: 'multi', balls: 10, pegs: [{ x: 300, y: 300, type: 'blue' }] });
    g.state = 'flying';
    g.balls = [{ x: 300, y: 300 - 18.5, vx: 0, vy, age: 0, lowestY: 0, stall: 0, fire: false }];
    G.step(g);
    return -g.balls[0].vy / vy;
  };
  assert(hit(500) > 0.7 && hit(500) < 0.84, `hard bounce kept ${hit(500).toFixed(2)}`);
  assert(hit(1400) <= G.MAX_BOUNCE_SPEED / 1400 + 1e-9, `a long fall bounced back at ${(hit(1400) * 1400).toFixed(0)}`);
  assert(hit(30) < 0.5, `soft touch bounced ${hit(30).toFixed(2)}`);
}

// A long high bounce in open air is never "unstuck": no sideways shove out of nowhere.
{
  const g = G.createGame('air', { name: '', power: 'multi', balls: 10, pegs: [{ x: 400, y: 300, type: 'orange' }] });
  g.pegs = [];
  g.state = 'flying';
  g.balls = [{ x: 200, y: 500, vx: 0, vy: -650, age: 0, lowestY: 500, stall: 0, fire: false }];
  while (g.balls.length) { G.step(g); if (g.balls[0]) assert.strictEqual(g.balls[0].vx, 0, 'ball was kicked mid-air'); }
}
// Pegs never add energy: across a spread of shots, no peg contact leaves the ball with more
// speed + height than it had (the moving bucket may still bat it, so stay above it).
{
  const E = b => 0.5 * (b.vx * b.vx + b.vy * b.vy) - G.GRAVITY * b.y;
  for (let a = -1.3; a <= 1.3; a += 0.1) {
    const g = G.createGame('energy', level('guide'));
    G.shoot(g, a);
    for (let i = 0; i < 240 * 15 && g.balls.length; i++) {
      const b = g.balls[0], e0 = E(b);
      G.step(g);
      if (g.balls[0] === b && b.y < G.BUCKET_Y - 40) assert(E(b) <= e0 + 50, `peg added ${(E(b) - e0).toFixed(0)} energy at angle ${a.toFixed(1)}`);
    }
  }
}
// Bricks have square corners: a ball dropped just past the end of a flat brick still lands on its
// corner (a capsule would let it roll off), and curved bricks push the ball out along their arc.
{
  const drop = (peg, x) => {
    const g = G.createGame('sq', { name: '', power: 'multi', balls: 10, pegs: [peg, { x: 700, y: 100, type: 'orange' }] });
    g.state = 'flying';
    g.balls = [{ x, y: 260, vx: 0, vy: 0, age: 0, lowestY: 260, stall: 0, fire: false }];
    for (let i = 0; i < 240 && g.balls[0]; i++) { G.step(g); if (g.balls[0]?.vy < 0) return true; }
    return false;
  };
  assert(drop({ x: 400, y: 300, a: 0, type: 'blue' }, 400 + G.BRICK_HALF + 3), 'ball missed the square corner');
  assert(!drop({ x: 400, y: 300, a: 0, type: 'blue' }, 400 + G.BRICK_HALF + G.BALL_R + 1), 'ball hit thin air');
  // An arch (curving down at both ends: centre below) is hit at its top.
  assert(drop({ x: 400, y: 300, a: 0, c: 1 / 30, type: 'blue' }, 400), 'ball went through a curved brick');
  const p = { x: 400, y: 300, a: 0, c: 1 / 30 }, [, cy] = G.contact(p, { x: 400, y: 250 });
  assert(Math.abs(cy - (300 - G.BRICK_R)) < 1e-9, `arch top at ${cy}`);
}

// Green and purple pegs jump to new pegs before every shot; counts stay the same.
{
  const g = G.createGame('move', level('multi'));
  const where = t => g.pegs.filter(p => p.type === t && !p.hit).map(p => `${p.x},${p.y}`).sort().join(' ');
  let moved = 0;
  for (let shot = 0; shot < 4 && g.state === 'aim'; shot++) {
    const greens = g.pegs.filter(p => p.type === 'green').length, before = where('green') + '|' + where('purple');
    G.shoot(g, 1.4); // along the wall: few or no hits
    while (g.state === 'flying' || g.state === 'spin') G.step(g);
    if (g.state !== 'aim') break;
    assert(g.pegs.filter(p => p.type === 'purple').length === 1, 'one purple peg');
    assert(g.pegs.filter(p => p.type === 'green').length <= greens, 'greens multiplied');
    moved += before !== where('green') + '|' + where('purple');
  }
  assert(moved >= 3, `specials moved on only ${moved} shots`);
}

// An air ball (no peg, no bucket) spins the wheel: a fair 50/50 for the ball back, landing on the right slice.
{
  let wins = 0, spins = 0;
  for (let i = 0; i < 200; i++) {
    const g = G.createGame('air' + i, { name: '', power: 'multi', balls: 3, pegs: [{ x: 400, y: 300, type: 'orange' }] });
    g.time = i * 0.37; // bucket somewhere else each time
    G.shoot(g, 1.45);
    while (g.state === 'flying') G.step(g);
    if (g.state !== 'spin') continue; // the bucket caught it
    const s = g.spin, left = g.ballsLeft, slice = 2 * Math.PI / G.SPIN_SLICES;
    const atTop = (((-Math.PI / 2 - s.turn) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    assert.strictEqual(Math.floor(atTop / slice) % 2 === 0, s.win, 'wheel stops on the wrong slice');
    while (g.state === 'spin') G.step(g);
    assert.strictEqual(g.ballsLeft, left + (s.win ? 1 : 0));
    assert.strictEqual(g.state, 'aim');
    wins += s.win;
    spins++;
  }
  assert(spins > 100 && wins > spins * 0.3 && wins < spins * 0.7, `wheel won ${wins}/${spins}`);
}

// A bowl of curved bricks (the generator's rail): a ball dropped in rides it down and leaves
// through the gap at the bottom instead of rattling or getting stuck.
{
  const R = 320, cy = 488 - R, pegs = [];
  for (let t = Math.PI / 2 + 33.5 / R / 2; t <= Math.PI; t += 33.5 / R) {
    const x = 400 + R * Math.cos(t), y = cy + R * Math.sin(t);
    if (x > 400 - 42) continue;
    pegs.push({ x, y, a: t + Math.PI / 2, c: 1 / R, type: 'blue' }, { x: 800 - x, y, a: Math.PI - (t + Math.PI / 2), c: -1 / R, type: 'blue' });
  }
  for (const x0 of [95, 140, 660, 705]) { // onto the steep sides
    const g = G.createGame('bowl', { name: '', power: 'multi', balls: 10, pegs: pegs.concat([{ x: 400, y: 130, type: 'orange' }]) });
    g.state = 'flying';
    g.balls = [{ x: x0, y: 140, vx: 0, vy: 0, age: 0, lowestY: 140, stall: 0, fire: false }];
    let riding = 0, steps = 0;
    while (g.balls.length && g.balls[0].y < 500 && steps++ < 240 * 10) {
      G.step(g);
      const b = g.balls[0];
      if (b && g.pegs.some(p => { const [cx, cy] = G.contact(p, b); return Math.hypot(b.x - cx, b.y - cy) < G.BALL_R + 0.6; })) riding++;
    }
    assert(steps < 240 * 10, `ball dropped at ${x0} never left the bowl`);
    assert(riding > 60, `ball dropped at ${x0} only touched the bowl for ${riding} steps`);
    assert(g.shotHits > 3, `ball dropped at ${x0} lit only ${g.shotHits} bricks riding the bowl`);
  }
}

// The bucket sweeps all the way: its ramp tips touch each wall, at either width.
for (const wide of [0, 3]) {
  const g = G.createGame('sweep', { name: '', power: 'wide', balls: 10, pegs: [{ x: 400, y: 300, type: 'orange' }] });
  g.wide = wide;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 240 * 8; i++) {
    G.step(g);
    const x = G.bucketX(g), reach = G.bucketWidth(g) / 2 + G.RAMP_W + G.RAMP_R;
    if (i > 240) { lo = Math.min(lo, x - reach); hi = Math.max(hi, x + reach); }
  }
  assert(lo < 0.5 && lo >= -1e-9 && hi > G.W - 0.5 && hi <= G.W + 1e-9, `bucket reached ${lo.toFixed(1)}..${hi.toFixed(1)} (wide ${wide})`);
}

// Bounces get steadily livelier with impact speed: no cliff where a slightly harder hit bounces much higher.
// (Steepest at SOFT_SPEED, where 5px/s more impact adds 5 * (2 * BOUNCE - SOFT_BOUNCE) = 6.7px/s.)
{
  const out = vy => {
    const g = G.createGame('e', { name: '', power: 'multi', balls: 10, pegs: [{ x: 300, y: 300, type: 'blue' }] });
    g.state = 'flying';
    g.balls = [{ x: 300, y: 300 - 18 - vy / 240 + 0.02, vx: 0, vy, age: 0, lowestY: 0, stall: 0, fire: false }];
    G.step(g);
    return -g.balls[0].vy;
  };
  for (let v = 10; v < 300; v += 5) {
    const a = out(v), b = out(v + 5);
    assert(b >= a && b - a < 7, `bounce jumps from ${a.toFixed(1)} to ${b.toFixed(1)} at ${v}px/s`);
  }
}

// The guide stays exact when the shot triggers a power on the way (and with Springy/Magnet/Fire armed).
for (const power of ['wide', 'blast', 'zap', 'spring', 'magnet', 'gold'])
  for (let a = -1.3; a <= 1.3; a += 0.05) {
    const g = G.createGame('g' + power, level(power), power);
    g.time = a * 7;
    const { pts } = G.predictPath(g, a, 3);
    G.shoot(g, a);
    const me = g.balls[0];
    for (let i = 0; i < pts.length && g.balls.includes(me); i++) {
      G.step(g);
      assert(Math.hypot(me.x - pts[i][0], me.y - pts[i][1]) < 1e-9, `${power} guide off at step ${i}, angle ${a.toFixed(2)}`);
    }
  }

// Peg points follow Peggle's table: base x multiplier, then flat fever values; the shot pays style + hits * points.
{
  const pegs = [];
  for (let i = 0; i < 25; i++) pegs.push({ x: 60 + (i % 10) * 70, y: 140 + Math.floor(i / 10) * 60, type: 'orange' });
  pegs.push({ x: 100, y: 400, type: 'blue' }, { x: 200, y: 400, type: 'blue' }, { x: 300, y: 400, type: 'blue' });
  const g = G.createGame('pts', { name: '', power: 'multi', balls: 10, pegs });
  G.shoot(g, 1.45);
  g.events.length = 0;
  const purple = g.pegs.find(p => p.type === 'purple'), oranges = g.pegs.filter(p => p.type === 'orange');
  const got = [];
  for (const p of oranges) { G.hitPeg(g, p); got.push(g.events.filter(e => e.type === 'hit').pop().points); }
  // 10 at x1, 5 at x2, 4 at x3, 3 at x5, 3 at x10 (the last orange, hit with 1 left, pays x10).
  assert.deepStrictEqual(got, [...Array(10).fill(100), ...Array(5).fill(200), ...Array(4).fill(300), ...Array(3).fill(500), ...Array(3).fill(1000)]);
  assert(g.fever && g.before, 'last orange starts fever');
  const blue = g.pegs.find(p => p.type === 'blue' && !p.hit);
  G.hitPeg(g, blue);
  G.hitPeg(g, purple);
  assert.strictEqual(g.seg.points, 1000 + 10000);
  assert.strictEqual(g.seg.hits, 2);
  const freeBalls = g.events.filter(e => e.type === 'freeball').length;
  // Before fever: 25 hits * 13,700 = 342,500 peg score: all three free balls.
  assert.strictEqual(freeBalls, 3, `free balls ${freeBalls}`);
}

// Fever: the bucket goes, posts rise, and the ball lands in a hole worth its number
// (100,000 anywhere once every peg is lit). The level score is every shot plus 10,000 per unused ball.
for (const [extra, want] of [[true, null], [false, G.CLEAR_HOLE]]) {
  const pegs = [{ x: 400, y: 300, type: 'orange' }];
  if (extra) pegs.push({ x: 90, y: 140, type: 'blue' }, { x: 710, y: 140, type: 'blue' });
  const g = G.createGame('fever', { name: '', power: 'multi', balls: 10, pegs });
  g.pegs.forEach(p => { if (p.type !== 'orange') p.type = 'blue'; });
  G.shoot(g, 0);
  while (g.state === 'flying') G.step(g);
  const hole = g.shots[0].hole, holeEv = [];
  assert(g.state === 'won', 'cleared');
  assert(hole > 0, 'ball fell in a hole');
  if (want) assert.strictEqual(hole, want);
  else assert(G.HOLE_POINTS.includes(hole), `hole paid ${hole}`);
  assert.strictEqual(g.score, g.shots[0].points + g.ballsLeft * 10000);
  assert.strictEqual(g.shots[0].points, 100 + hole + (g.shots[0].styles ? g.shots[0].points - 100 - hole : 0));
  assert(G.postY({ feverT: 0 }) > G.postY({ feverT: 1 }), 'posts rise');
}

// The fever separators are solid domes: a ball dropped onto one bounces off it
// (never through it) and still ends up in a hole beside it.
for (const dx of [0, 4, -7, 10]) {
  const g = G.createGame('pillar', { name: '', power: 'multi', balls: 10, pegs: [{ x: 400, y: 200, type: 'orange' }, { x: 100, y: 150, type: 'blue' }] });
  g.pegs.forEach((p, i) => p.type = i ? 'blue' : 'orange');
  G.shoot(g, 1.45);
  G.hitPeg(g, g.pegs[0]); // fever
  g.feverT = 1; // pillars fully up
  const x = G.postXs[1] + dx;
  g.balls = [{ x, y: 450, vx: 0, vy: 0, age: 0, lowestY: 450, stall: 0, fire: false }];
  let bounced = false, steps = 0;
  while (g.balls.length && steps++ < 240 * 10) {
    G.step(g);
    const b = g.balls[0];
    if (!b) break;
    if (b.vy < -20) bounced = true;
    assert(Math.hypot(b.x - G.postXs[1], b.y - G.postY(g) - G.POST_R) >= G.POST_R + G.BALL_R - 0.5, `ball inside the dome at ${b.x.toFixed(1)},${b.y.toFixed(1)}`);
  }
  assert(bounced, `ball dropped at +${dx} did not bounce off the dome`);
  assert(g.events.some(e => e.type === 'hole'), `ball dropped at +${dx} never reached a hole`);
}

// Ranks reward balls to spare; the share text carries them.
{
  const g = G.createGame('r', { name: '', power: 'multi', balls: 10, pegs: [{ x: 400, y: 300, type: 'orange' }] });
  g.state = 'won'; g.ballsLeft = 9;
  assert.strictEqual(G.rank(g).name, 'Legend');
  g.ballsLeft = 1;
  assert.strictEqual(G.rank(g).name, 'Cleared');
  g.state = 'lost';
  assert.strictEqual(G.rank(g).name, 'Out of balls');
}

// The slow-motion close-up only fires for a ball that is about to touch the last orange peg.
{
  const g = G.createGame('close', { name: '', power: 'multi', balls: 10, pegs: [{ x: 400, y: 300, type: 'orange' }, { x: 100, y: 450, type: 'blue' }] });
  g.pegs.forEach((p, i) => p.type = i ? 'blue' : 'orange');
  g.state = 'flying';
  g.balls = [{ x: 400, y: 230, vx: 0, vy: 50, age: 0, lowestY: 230, stall: 0, fire: false }];
  assert(G.lastOrangeAhead(g), 'ball above the last orange');
  g.balls = [{ x: 700, y: 230, vx: 0, vy: 50, age: 0, lowestY: 230, stall: 0, fire: false }];
  assert(!G.lastOrangeAhead(g), 'ball far from the last orange');
}

// The close-up also starts when 3 oranges are left and the ball is about to run through all of them
// (a fireball dropping through a column of three), not only once the count is down to 1.
{
  const pegs = [{ x: 400, y: 300, type: 'orange' }, { x: 400, y: 330, type: 'orange' }, { x: 400, y: 360, type: 'orange' }, { x: 100, y: 450, type: 'blue' }];
  const g = G.createGame('run', { name: '', power: 'multi', balls: 10, pegs });
  g.pegs.forEach((p, i) => p.type = i < 3 ? 'orange' : 'blue');
  g.state = 'flying';
  g.balls = [{ x: 400, y: 150, vx: 0, vy: 0, age: 0, lowestY: 150, stall: 0, fire: true }];
  let left = null;
  for (let i = 0; i < 480 && !g.fever; i++) {
    if (left === null && G.lastOrangeAhead(g)) left = g.totalOrange - g.orangeHit;
    G.step(g);
  }
  assert(g.fever, 'the fireball clears all three');
  assert.strictEqual(left, 3, 'close-up starts with all 3 oranges still standing');
}

// Sick Shot: bounce up off the bucket, then land in it. Never without the catch, and a plain catch isn't one.
{
  let sick = 0, plain = 0;
  for (let i = 0; i < 1500; i++) {
    const g = G.createGame('s' + i, { name: '', power: 'multi', balls: 10, pegs: [{ x: 400, y: 200, type: 'orange' }] });
    g.pegs = []; g.time = (i % 97) * 0.061; g.state = 'flying';
    const side = i % 2 ? 1 : -1;
    g.balls = [{ x: 400 + side * (150 + (i * 7.3) % 240), y: 430 + (i % 13) * 8, vx: side * (60 + (i % 17) * 25), vy: 120 + (i % 11) * 40, age: 0, lowestY: 0, stall: 0, fire: false }];
    while (g.balls.length) G.step(g);
    const isSick = g.events.some(e => e.type === 'style' && e.key === 'sick'), caught = g.events.some(e => e.type === 'bucket');
    assert(!isSick || caught, `sick shot without a catch (drop ${i})`);
    sick += isSick;
    plain += caught && !isSick;
  }
  assert(sick > 5 && plain > 20, `sick ${sick}, plain catches ${plain}`);
}

// Armed powers: the guide follows a fireball, springy ball and magnet ball exactly.
for (const k of ['fire', 'spring', 'magnet'])
  for (let a = -1.3; a <= 1.3; a += 0.1) {
    const g = G.createGame('arm' + k, level('guide'), 'guide');
    g[k] = k === 'fire' ? true : 1;
    g.time = a * 5;
    const { pts } = G.predictPath(g, a, 3);
    G.shoot(g, a);
    const me = g.balls[0];
    for (let i = 0; i < pts.length && g.balls.includes(me); i++) {
      G.step(g);
      assert(Math.hypot(me.x - pts[i][0], me.y - pts[i][1]) < 1e-9, `armed ${k} guide off at step ${i}, angle ${a.toFixed(2)}`);
    }
  }

// The fireball burns a wide circle: a peg FIRE_R + PEG_R - 1 from its path lights; a plain ball misses it.
for (const fire of [true, false]) {
  const g = G.createGame('fr', { name: '', power: 'multi', balls: 10, pegs: [{ x: 300 + G.FIRE_R + G.PEG_R - 1, y: 300, type: 'orange' }, { x: 700, y: 100, type: 'orange' }] });
  g.pegs.forEach((p, i) => p.type = 'orange');
  g.state = 'flying';
  g.balls = [{ x: 300, y: 250, vx: 0, vy: 200, age: 0, lowestY: 250, stall: 0, fire }];
  for (let i = 0; i < 120; i++) G.step(g);
  assert.strictEqual(g.pegs[0].hit, fire, `fire=${fire}`);
}

// Golden Hour triples peg points this shot and the next, then wears off.
{
  const pegs = [];
  for (let i = 0; i < 12; i++) pegs.push({ x: 60 + i * 60, y: 300, type: 'blue' });
  pegs.push({ x: 400, y: 450, type: 'orange' }, { x: 400, y: 520, type: 'green' });
  const g = G.createGame('gold', { name: '', power: 'gold', balls: 10, pegs });
  const pay = () => { // light one plain blue peg; its points over the base 10
    const p = g.pegs.find(p => p.type === 'blue' && !p.hit);
    G.hitPeg(g, p);
    return g.events.filter(e => e.type === 'hit').pop().points / 10;
  };
  const next = () => { g.balls = []; G.step(g); while (g.state !== 'aim') G.step(g); G.shoot(g, 0); };
  G.shoot(g, 0);
  assert.strictEqual(pay(), 1, 'no gold before the green');
  G.hitPeg(g, g.pegs.find(p => p.type === 'green' && !p.hit));
  assert.strictEqual(pay(), G.GOLD, 'gold this shot');
  next();
  assert.strictEqual(pay(), G.GOLD, 'gold next shot');
  next();
  assert.strictEqual(pay(), 1, 'gold wears off');
}

// Chain Lightning lights the nearest unlit orange pegs, with a bolt event each.
{
  const pegs = [{ x: 400, y: 300, type: 'green' }];
  for (let i = 1; i <= 6; i++) pegs.push({ x: 400 + i * 60, y: 300, type: 'orange' });
  const g = G.createGame('zap', { name: '', power: 'zap', balls: 10, pegs });
  g.pegs.forEach((p, i) => p.type = i ? 'orange' : 'green');
  G.shoot(g, 0);
  G.hitPeg(g, g.pegs[0], g.balls[0]);
  assert.deepStrictEqual(g.pegs.filter(p => p.hit).map(p => p.x), [400, 460, 520, 580]);
  assert.strictEqual(g.events.filter(e => e.type === 'zap').length, G.ZAP);
}

// ---- Moving pegs ----
// A board whose shapes move: a circling row, one sliding back and forth, and a drifting row that
// runs off one edge of the board and comes back on the other.
const ORBIT = { k: 'orbit', ax: 14, ay: 14, w: 1.3, ph: 0.2 };
const SWEEP = { k: 'sweep', ax: 40, ay: 0, w: 0.9, ph: 1.1 };
const DRIFT = { k: 'drift', ax: 70, ay: 0, w: 0, ph: 0 };
function movingLevel() {
  const pegs = [];
  for (let c = 0; c < 6; c++) pegs.push({ x: 160 + c * 90, y: 200, type: c % 2 ? 'orange' : 'blue', m: ORBIT });
  for (let c = 0; c < 6; c++) pegs.push({ x: 160 + c * 90, y: 320, type: c % 3 ? 'orange' : 'blue', m: SWEEP });
  for (let i = 0; i < 11; i++)
    pegs.push({ x: Math.round(G.DRIFT_SPAN * i / 11 - G.DRIFT_PAD), y: 440, type: i % 4 ? 'blue' : 'orange', m: DRIFT });
  pegs[3].type = 'green';
  return { name: 'Moving', power: 'multi', balls: 10, pegs };
}

// Every motion comes back to where it started after one period, and a shape's pegs keep their
// spacing (they move as one piece), so nothing drifts out of shape over a long game.
{
  const g = G.createGame('m', movingLevel());
  const posOf = (i, t) => { G.posePegs(g.pegs, t); return [g.pegs[i].x, g.pegs[i].y]; };
  for (const [i, period] of [[0, 2 * Math.PI / ORBIT.w], [6, 2 * Math.PI / SWEEP.w], [12, G.DRIFT_SPAN / DRIFT.ax]]) {
    const [ax, ay] = posOf(i, 1.7), [bx, by] = posOf(i, 1.7 + period);
    assert(Math.hypot(ax - bx, ay - by) < 1e-6, `peg ${i} is not periodic`);
  }
  for (const t of [0, 0.7, 3.4, 61.25]) {
    G.posePegs(g.pegs, t);
    assert(Math.abs(Math.hypot(g.pegs[1].x - g.pegs[0].x, g.pegs[1].y - g.pegs[0].y) - 90) < 1e-9, 'an orbiting shape changed shape');
    assert(Math.abs(Math.hypot(g.pegs[7].x - g.pegs[6].x, g.pegs[7].y - g.pegs[6].y) - 90) < 1e-9, 'a sweeping shape changed shape');
  }
  // An orbiting peg really goes round: it reaches every side of where it rests.
  const xs = [], ys = [], dx = [];
  for (let t = 0; t < 2 * Math.PI / ORBIT.w; t += 0.02) { const [x, y] = posOf(0, t); xs.push(x); ys.push(y); }
  assert(Math.max(...xs) - Math.min(...xs) > 2 * ORBIT.ax - 0.1, 'orbit is flat across');
  assert(Math.max(...ys) - Math.min(...ys) > 2 * ORBIT.ay - 0.1, 'orbit is flat down');
  // A drifting peg crosses the whole board, and is off it completely in between.
  for (let t = 0; t < G.DRIFT_SPAN / DRIFT.ax; t += 0.02) dx.push(posOf(12, t)[0]);
  assert(Math.max(...dx) > G.W && Math.min(...dx) < -G.PEG_R, `drift spans ${Math.min(...dx).toFixed(0)}..${Math.max(...dx).toFixed(0)}`);
}

// A peg sweeping into the ball bats it away, as the moving bucket does; a still one does not.
{
  const shove = m => {
    const g = G.createGame('bat2', { name: '', power: 'multi', balls: 10, pegs: [{ x: 300, y: 300, type: 'blue', ...(m ? { m } : {}) }] });
    g.state = 'flying';
    g.balls = [{ x: 300 + G.PEG_R + G.BALL_R + 0.5, y: 300, vx: 0, vy: 0, age: 0, lowestY: 300, stall: 0, fire: false }];
    for (let i = 0; i < 10; i++) G.step(g);
    return g.balls[0].vx;
  };
  assert(shove(null) < 20, `a still peg shoved the ball at ${shove(null).toFixed(0)}`);
  const m = { k: 'sweep', ax: 60, ay: 0, w: 2, ph: 0 }; // at t = 0 it is at rest point, moving right at 120px/s
  assert(shove(m) > 90, `a peg sweeping into the ball only managed ${shove(m).toFixed(0)}px/s`);
}

// Full games on a moving board: the ball never ends up inside a peg, every shot ends, pegs score.
{
  let scored = 0;
  for (let i = 0; i < 12; i++) {
    const g = G.createGame('mv' + i, movingLevel());
    while (g.state === 'aim') {
      G.shoot(g, angles[g.shots.length % angles.length] + i * 0.05);
      let steps = 0;
      while (g.state === 'flying' || g.state === 'spin') {
        G.step(g);
        assert(++steps < 240 * 120, `shot never ended on a moving board (play ${i})`);
        for (const b of g.balls) assert(depth(g, b) < 0.5, `ball ${depth(g, b).toFixed(2)}px inside a moving peg (play ${i})`);
      }
    }
    assert(g.state === 'won' || g.state === 'lost');
    scored += g.score > 0 ? 1 : 0;
  }
  assert(scored >= 10, `only ${scored} of 12 moving boards scored anything`);
}

// The aim guide is still exactly where the ball goes when the pegs are moving, and it puts them
// back where the game has them when it is done.
for (const a of [-0.8, -0.2, 0.3, 0.9]) {
  const g = G.createGame('mguide', movingLevel());
  g.time = 2.1;
  G.posePegs(g.pegs, g.time);
  const before = g.pegs.map(p => [p.x, p.y]);
  const { pts } = G.predictPath(g, a, 3);
  assert.deepStrictEqual(g.pegs.map(p => [p.x, p.y]), before, 'the guide left the pegs somewhere else');
  G.shoot(g, a);
  for (let i = 0; i < pts.length && g.balls.length === 1; i++) {
    G.step(g);
    const b = g.balls[0];
    if (b) assert(Math.hypot(b.x - pts[i][0], b.y - pts[i][1]) < 1e-9, `guide off by ${Math.hypot(b.x - pts[i][0], b.y - pts[i][1]).toFixed(2)}px on a moving board, angle ${a}`);
  }
}

assert(G.shareText(play('x', angles), 'Daily', 'u').includes('pts'));
console.log(G.shareText(play('x', angles), 'Daily 2026-12-06 · Wyatt', 'https://pegfall.wyattlotz.com/?daily=2026-12-06'));
console.log('ok');
// The lid: a plain ball dropped into the mouth is caught; a fireball, or any ball during
// Spirit Return, bounces off the lid instead.
for (const mode of ['plain', 'fire', 'ghost']) {
  const g = G.createGame('lid', { name: '', power: 'multi', balls: 10, pegs: [{ x: 400, y: 300, type: 'orange' }] });
  g.pegs = [];
  // start where the bucket turns round (barely moving), so the drop lands mid-mouth
  for (g.time = 0; G.bucketX(g) < G.bucketX({ ...g, time: g.time + 0.05 }); g.time += 0.01);
  g.state = 'flying';
  if (mode === 'ghost') g.ghosts = 1;
  const x = G.bucketX(g);
  g.balls = [{ x, y: G.BUCKET_Y - 40, vx: 0, vy: 300, age: 0, lowestY: 0, stall: 0, fire: mode === 'fire' }];
  assert.strictEqual(G.bucketCovered(g), mode !== 'plain', `${mode}: lid shown`);
  let bounced = false;
  for (let i = 0; i < 60 && g.balls.length; i++) {
    G.step(g);
    if (g.balls[0]?.vy < 0) bounced = true;
    for (const b of g.balls) assert(b.y < G.BUCKET_Y + G.BALL_R || mode === 'plain', `${mode} ball went through the lid`);
  }
  const caught = g.events.some(e => e.type === 'bucket');
  assert.strictEqual(caught, mode === 'plain', `${mode}: caught=${caught}`);
  if (mode !== 'plain') assert(bounced, `${mode} ball should bounce off the lid`);
}

// Mouse aim: on an empty board the shot at aimAt's angle passes through the aimed-at point.
{
  const g = G.createGame('aim', { name: '', power: 'multi', balls: 10, pegs: [] });
  for (const [tx, ty] of [[400, 300], [150, 120], [700, 500], [60, 560], [520, 80], [400, 590], [300, 40]]) {
    const a = G.aimAt(tx, ty, 1.45);
    const { pts } = G.predictPath(g, a, 0, 240 * 4, 1);
    const near = Math.min(...pts.map(([x, y]) => Math.hypot(x - tx, y - ty)));
    assert.ok(near < 4, `aim at ${tx},${ty}: closest pass ${near.toFixed(1)}px (angle ${a.toFixed(3)})`);
  }
}
console.log('aimAt ok');
