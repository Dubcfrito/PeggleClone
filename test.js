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
  for (const d of [-1, 1]) {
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
  assert(hit(500) > 0.6 && hit(500) < 0.75, `hard bounce kept ${hit(500).toFixed(2)}`);
  assert(hit(1400) <= 620 / 1400 + 1e-9, `a long fall bounced back at ${(hit(1400) * 1400).toFixed(0)}`);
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

assert(G.shareText(play('x', angles), 'Daily', 'u').includes('pts'));
console.log('ok');
