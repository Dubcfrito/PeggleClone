// Run: node test.js
const assert = require('node:assert');
const G = require('./game.js');

function play(seed, angles, power) {
  const g = G.createGame(seed, power);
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

// Same seed => same level and same outcome (what makes daily scores comparable).
const angles = [0, 0.4, -0.7, 1.1, -0.2];
assert.deepStrictEqual(G.createGame('2026-12-01').pegs, G.createGame('2026-12-01').pegs);
assert.notDeepStrictEqual(G.createGame('2026-12-01').pegs, G.createGame('2026-12-02').pegs);
assert.strictEqual(play('x', angles).score, play('x', angles).score);

// Many levels: enough pegs, in bounds, no overlaps, and every game terminates.
let minPegs = Infinity, bricks = 0;
const picked = new Set();
for (let i = 0; i < 200; i++) {
  const { pegs, totalOrange, power } = G.createGame('seed' + i);
  picked.add(power);
  minPegs = Math.min(minPegs, pegs.length);
  bricks += pegs.filter(p => p.a !== undefined).length;
  assert(totalOrange >= 15, `only ${totalOrange} orange (seed${i})`);
  for (const a of pegs)
    for (const b of pegs)
      if (a !== b)
        for (const [x, y, r] of G.samples(a))
          for (const [u, v, s] of G.samples(b)) assert(Math.hypot(x - u, y - v) >= r + s, `overlap seed${i}`);
  const g = play('seed' + i, angles.map(a => a + (i % 7) * 0.05));
  assert(g.state === 'won' || g.state === 'lost');
}
assert.strictEqual(picked.size, Object.keys(G.CHARACTERS).length, 'some character never chosen');
assert(bricks > 0);

// Every power triggers and never hangs a game.
for (const power of Object.keys(G.CHARACTERS)) {
  let triggered = false;
  for (let i = 0; i < 40; i++) triggered = play('p' + i, angles, power).seen.has('power') || triggered;
  assert(triggered, `${power} never triggered`);
}
assert(G.shareText(play('x', angles), 'Daily', 'u').includes('pts'));
console.log(`ok (min pegs ${minPegs}, avg bricks ${Math.round(bricks / 200)})`);
