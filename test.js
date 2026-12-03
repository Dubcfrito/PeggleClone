// Run: node test.js   (browser game logic; level generation is tested by: dotnet run -- selftest)
const assert = require('node:assert');
const G = require('./wwwroot/game.js');

// A hand-made level in the shape the server sends: grid of round pegs plus some bricks.
function level(power = 'multi') {
  const pegs = [];
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 9; c++) {
      const i = pegs.length;
      pegs.push({ x: 110 + c * 72 + (r % 2) * 36, y: 140 + r * 45, type: i % 3 === 0 ? 'orange' : i === 4 || i === 31 ? 'green' : 'blue', ...(i % 5 === 0 ? { a: 0.6 } : {}) });
    }
  return { name: 'Test', power, balls: 10, pegs };
}

// How far a ball sits inside the nearest solid thing (pegs, bucket rims, ramps); 0 = not inside.
function depth(g, b) {
  const into = (cx, cy, r) => Math.max(0, G.BALL_R + r - Math.hypot(b.x - cx, b.y - cy));
  let worst = 0;
  if (!b.fire) for (const p of g.pegs) {
    let cx = p.x, cy = p.y, r = G.PEG_R;
    if (p.a !== undefined) {
      const ux = Math.cos(p.a), uy = Math.sin(p.a), t = Math.max(-10, Math.min(10, (b.x - p.x) * ux + (b.y - p.y) * uy));
      cx += t * ux; cy += t * uy; r = 7;
    }
    worst = Math.max(worst, into(cx, cy, r));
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
    while (g.state === 'flying') {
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
assert(G.shareText(play('x', angles), 'Daily', 'u').includes('pts'));
console.log('ok');
