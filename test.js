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
assert(G.shareText(play('x', angles), 'Daily', 'u').includes('pts'));
console.log('ok');
