// All artwork is drawn in code (original, no image files). Uses W, H, constants from game.js.

const PEG_COLORS = {
  blue: ['#9cc8ff', '#2f6fe0', '#173a85'],
  orange: ['#ffd08a', '#f2711c', '#8a3205'],
  green: ['#c6ffa8', '#35b83a', '#14601b'],
  purple: ['#f0b8ff', '#a23ddb', '#541378'],
};

function path(c, fill, draw) {
  c.fillStyle = fill;
  c.beginPath();
  draw();
  c.fill();
}
const disc = (c, x, y, r, fill) => path(c, fill, () => c.arc(x, y, r, 0, 7));
const oval = (c, x, y, rx, ry, fill, rot = 0) => path(c, fill, () => c.ellipse(x, y, rx, ry, rot, 0, 7));
const tri = (c, fill, ...p) => path(c, fill, () => { c.moveTo(p[0], p[1]); c.lineTo(p[2], p[3]); c.lineTo(p[4], p[5]); });

function gradient(c, x0, y0, x1, y1, ...stops) {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
}

function flower(c, x, y, r, petal, centre, spin = 0) {
  for (let i = 0; i < 8; i++) {
    const a = spin + (i * Math.PI) / 4;
    oval(c, x + Math.cos(a) * r * 0.65, y + Math.sin(a) * r * 0.65, r * 0.45, r * 0.28, petal, a);
  }
  disc(c, x, y, r * 0.45, centre);
}

const SCENES = [
  { sky: ['#5fb4f5', '#bfe8ff', '#fff3c4'], hills: ['#9ed7a0', '#6cbd62', '#3f8f45'], orb: '#fff6a8', leaves: '#3d9148' },
  { sky: ['#4b3a8f', '#e0709a', '#ffc27a'], hills: ['#a8648f', '#6e4a7e', '#3d355f'], orb: '#ffdf9a', leaves: '#4a3a66' },
  { sky: ['#07102e', '#1c2f66', '#3f6b8c'], hills: ['#274a6a', '#183850', '#0d2536'], orb: '#eef6ff', leaves: '#14404a', night: true },
  { sky: ['#8ecbff', '#ffd9ec', '#fff0f5'], hills: ['#b8dd9c', '#8cc774', '#5fa257'], orb: '#ffffff', leaves: '#f59ac0' },
];

// Painted once per level onto its own canvas.
function paintScenery(c, rng) {
  const s = SCENES[Math.floor(rng() * SCENES.length)];
  const between = (lo, hi) => lo + rng() * (hi - lo);
  c.fillStyle = gradient(c, 0, 0, 0, H, ...s.sky);
  c.fillRect(0, 0, W, H);

  const ox = between(100, W - 100), oy = between(70, 160);
  const glow = c.createRadialGradient(ox, oy, 10, ox, oy, 130);
  glow.addColorStop(0, s.orb);
  glow.addColorStop(1, s.orb + '00');
  disc(c, ox, oy, 130, glow);
  disc(c, ox, oy, 34, s.orb);

  if (s.night) {
    for (let i = 0; i < 110; i++) disc(c, between(0, W), between(0, 340), between(0.5, 1.8), '#fff');
  } else {
    for (let i = 0; i < 6; i++) {
      const x = between(0, W), y = between(40, 220);
      for (let k = 0; k < 5; k++) disc(c, x + k * 22, y - Math.sin((k / 4) * Math.PI) * 14, between(16, 28), '#ffffffa0');
    }
  }

  s.hills.forEach((color, layer) => {
    const base = 340 + layer * 85, amp = between(25, 60), f = between(0.006, 0.012), phase = between(0, 7);
    const top = x => base + amp * Math.sin(x * f + phase);
    path(c, color, () => {
      c.moveTo(0, H);
      for (let x = 0; x <= W; x += 10) c.lineTo(x, top(x));
      c.lineTo(W, H);
    });
    for (let i = 0; i < 7 - layer * 2; i++) { // trees
      const x = between(0, W), y = top(x) + 8, r = between(16, 30) + layer * 6;
      c.fillStyle = '#6b4a32';
      c.fillRect(x - 3, y - r, 6, r + 6);
      for (const [dx, dy] of [[0, -1.7], [-0.7, -1.1], [0.7, -1.1]]) disc(c, x + dx * r, y + dy * r, r * 0.8, s.leaves);
    }
  });

  for (let i = 0; i < 6; i++) { // toadstools
    const x = i < 3 ? between(10, 150) : between(W - 150, W - 10), y = between(H - 60, H - 8), r = between(10, 24);
    c.fillStyle = '#f6ead2';
    c.fillRect(x - r * 0.3, y - r, r * 0.6, r);
    path(c, '#e2453c', () => c.arc(x, y - r, r, Math.PI, 0));
    disc(c, x - r * 0.4, y - r * 1.4, r * 0.17, '#fff');
    disc(c, x + r * 0.35, y - r * 1.25, r * 0.13, '#fff');
  }
  const petals = ['#ff7bb0', '#ffe14d', '#ffffff', '#b58cff'];
  for (let i = 0; i < 55; i++) flower(c, between(0, W), between(H - 55, H), between(4, 9), petals[i % 4], '#ffb31a', rng());
  if (s.night) for (let i = 0; i < 40; i++) {
    const x = between(0, W), y = between(300, H - 20);
    disc(c, x, y, 6, '#d9ff7a30');
    disc(c, x, y, 1.8, '#f4ffc0');
  }
  c.fillStyle = '#00002022'; // soften so pegs stand out
  c.fillRect(0, 0, W, H);
}

function radial(c, x, y, r, ...stops) {
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.45, r * 0.05, x, y, r);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
}

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

// Pegs are painted once per look at 3x into sprites, then stamped (and rotated for bricks).
const SPRITE_SCALE = 3, SPRITE_PAD = 16, sprites = {};
function pegSprite(type, lit, brick) {
  const key = `${type}${lit}${brick}`;
  if (sprites[key]) return sprites[key];
  const bw = brick ? (BRICK_HALF + BRICK_R) * 2 : PEG_R * 2, bh = brick ? BRICK_R * 2 : PEG_R * 2;
  const w = bw + SPRITE_PAD * 2, h = bh + SPRITE_PAD * 2;
  const s = sprites[key] = canvasOf(w * SPRITE_SCALE, h * SPRITE_SCALE), c = s.getContext('2d');
  c.scale(SPRITE_SCALE, SPRITE_SCALE);
  c.translate(w / 2, h / 2);
  const shape = (inset, fill) => path(c, fill, () => c.roundRect(-bw / 2 + inset, -bh / 2 + inset, bw - inset * 2, bh - inset * 2, bh / 2 - inset));
  if (type === 'shadow') {
    c.shadowColor = '#000a';
    c.shadowBlur = 5 * SPRITE_SCALE;
    shape(0.5, '#0007');
    return s;
  }
  const [light, mid, dark] = PEG_COLORS[type];
  const top = lit ? '#ffffff' : light, body = lit ? light : mid, rim = lit ? mid : dark;
  if (lit) { // halo
    const halo = c.createRadialGradient(0, 0, bh * 0.3, 0, 0, bw / 2 + 14);
    halo.addColorStop(0, light + 'ee');
    halo.addColorStop(0.45, light + '66');
    halo.addColorStop(1, light + '00');
    path(c, halo, () => c.ellipse(0, 0, bw / 2 + 14, bh / 2 + 14, 0, 0, 7));
  }
  shape(0, '#1a0f2a'); // dark outline
  shape(1, rim);
  shape(2, brick ? gradient(c, 0, -bh / 2, 0, bh / 2, top, body, body, rim) : radial(c, 0, 0, bh / 2, top, body, rim));
  c.save(); // reflected light along the bottom edge
  c.beginPath();
  c.roundRect(-bw / 2 + 2, -bh / 2 + 2, bw - 4, bh - 4, bh / 2 - 2);
  c.clip();
  const bounce = c.createRadialGradient(0, bh / 2 + 2, 0, 0, bh / 2 + 2, bh * 0.75);
  bounce.addColorStop(0, light + 'cc');
  bounce.addColorStop(1, light + '00');
  path(c, bounce, () => c.ellipse(0, bh / 2, bw / 2, bh * 0.6, 0, 0, 7));
  c.restore();
  // specular: soft sheen plus a sharp glint
  const sheen = gradient(c, 0, -bh / 2, 0, 0, '#ffffffd0', '#ffffff00');
  if (brick) path(c, sheen, () => c.roundRect(-bw / 2 + 4, -bh / 2 + 2.4, bw - 8, bh * 0.38, bh * 0.2));
  else oval(c, -1.6, -3.6, 5.6, 3.6, sheen, -0.35);
  disc(c, brick ? -bw / 2 + 6 : -3.4, brick ? -bh / 2 + 3.6 : -4.4, 1.3, '#fff');
  // Shape cue so orange targets don't rely on colour alone.
  if (type === 'orange') {
    disc(c, 0, 0.8, 3.2, '#8a320580');
    disc(c, 0, 0.5, 2.6, radial(c, 0, 0.5, 2.6, '#ffffff', '#fff1c2', '#ffc46b'));
  }
  return s;
}

function stamp(c, img, x, y, a) {
  c.save();
  c.translate(x, y);
  if (a) c.rotate(a);
  c.drawImage(img, -img.width / SPRITE_SCALE / 2, -img.height / SPRITE_SCALE / 2, img.width / SPRITE_SCALE, img.height / SPRITE_SCALE);
  c.restore();
}

function drawPeg(c, p) {
  const brick = p.a !== undefined;
  stamp(c, pegSprite('shadow', false, brick), p.x + 1.5, p.y + 3.5, p.a);
  stamp(c, pegSprite(p.type, p.hit, brick), p.x, p.y, p.a);
}

// Polished chrome (or molten, when on fire).
function drawBall(c, x, y, fire) {
  disc(c, x + 1, y + 2.5, BALL_R, '#0004');
  disc(c, x, y, BALL_R + 0.8, fire ? '#5a1204' : '#1c2238');
  disc(c, x, y, BALL_R, fire
    ? radial(c, x, y, BALL_R, '#ffffff', '#ffe066', '#ff7a1a', '#a3200a')
    : radial(c, x, y, BALL_R, '#ffffff', '#e4eaf5', '#9aa4bf', '#3a4260'));
  if (!fire) oval(c, x, y + BALL_R * 0.42, BALL_R * 0.82, BALL_R * 0.36, '#2a334f55'); // horizon reflection
  oval(c, x - 2.4, y - 3.2, 3.2, 2, '#ffffffee', -0.6);
  disc(c, x + 3, y + 2.6, 0.9, '#ffffffaa');
}

// Original characters, each drawn in a circle of radius ~40 around (0, 0). look = aim angle.
// Painted at 2x offscreen, then shaded, outlined and dropped onto `target`.
const charArt = canvasOf(220, 220), charInk = canvasOf(220, 220);
function drawCharacter(target, kind, x, y, r, look = 0, time = 0) {
  const c = charArt.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, 220, 220);
  paintCharacter(c, kind, look, time);
  c.globalCompositeOperation = 'source-atop'; // light from top-left
  c.fillStyle = radial(c, 110, 110, 95, '#ffffff50', '#ffffff00', '#ffffff00', '#1b163066');
  c.fillRect(0, 0, 220, 220);
  const ink = charInk.getContext('2d');
  ink.globalCompositeOperation = 'source-over';
  ink.clearRect(0, 0, 220, 220);
  ink.drawImage(charArt, 0, 0);
  ink.globalCompositeOperation = 'source-in';
  ink.fillStyle = '#1b1630';
  ink.fillRect(0, 0, 220, 220);
  c.globalCompositeOperation = 'destination-over';
  for (let i = 0; i < 8; i++) c.drawImage(charInk, Math.cos(i * Math.PI / 4) * 4, Math.sin(i * Math.PI / 4) * 4);
  c.globalCompositeOperation = 'source-over';
  const k = r / 80, bob = Math.sin(time * 2.5) * 1.5;
  target.save();
  if (kind === 'ghost') { // glow sits outside the outline
    const glow = target.createRadialGradient(x, y, 8 * r / 40, x, y, 46 * r / 40);
    glow.addColorStop(0, '#d8fff6aa');
    glow.addColorStop(1, '#d8fff600');
    disc(target, x, y, 46 * r / 40, glow);
  }
  target.shadowColor = '#0008';
  target.shadowBlur = 10;
  target.shadowOffsetY = 4;
  target.drawImage(charArt, x - 110 * k, y + bob - 110 * k, 220 * k, 220 * k);
  target.restore();
}

function paintCharacter(c, kind, look, time) {
  c.save();
  c.translate(110, 110);
  c.scale(2, 2);
  const eye = (ex, ey, size) => {
    disc(c, ex, ey, size, '#fff');
    disc(c, ex + look * size * 0.35, ey + size * 0.2, size * 0.55, '#1b1630');
    disc(c, ex + look * size * 0.35 + size * 0.2, ey, size * 0.18, '#fff');
  };
  const smile = (sy, w) => {
    c.strokeStyle = '#1b1630';
    c.lineWidth = 2.5;
    c.beginPath();
    c.arc(0, sy - w * 0.5, w, 0.6, Math.PI - 0.6);
    c.stroke();
  };
  const cheeks = cy => { disc(c, -19, cy, 5, '#ff6f9170'); disc(c, 19, cy, 5, '#ff6f9170'); };

  if (kind === 'multi') { // frog
    oval(c, 0, 8, 34, 26, '#5fcf4a');
    oval(c, 0, 18, 24, 14, '#d9f59a');
    disc(c, -17, -17, 13, '#5fcf4a');
    disc(c, 17, -17, 13, '#5fcf4a');
    eye(-17, -18, 9);
    eye(17, -18, 9);
    smile(14, 15);
    cheeks(6);
  } else if (kind === 'guide') { // owl
    tri(c, '#8a5a38', -30, -34, -8, -22, -28, -8);
    tri(c, '#8a5a38', 30, -34, 8, -22, 28, -8);
    oval(c, 0, 2, 31, 32, '#a8734a');
    oval(c, 0, 17, 20, 17, '#f1dcb4');
    eye(-12, -8, 12);
    eye(12, -8, 12);
    c.strokeStyle = '#ffd23f';
    c.lineWidth = 2.5;
    for (const ex of [-12, 12]) { c.beginPath(); c.arc(ex, -8, 13.5, 0, 7); c.stroke(); }
    tri(c, '#ffa726', -6, 3, 6, 3, 0, 14);
  } else if (kind === 'fire') { // fox
    tri(c, '#e8601c', -34, -36, -8, -22, -30, -2);
    tri(c, '#e8601c', 34, -36, 8, -22, 30, -2);
    tri(c, '#4a2310', -29, -30, -15, -21, -27, -11);
    tri(c, '#4a2310', 29, -30, 15, -21, 27, -11);
    oval(c, 0, 0, 33, 27, '#f57c24');
    tri(c, '#fff5e6', -33, 3, 0, 32, -2, 6);
    tri(c, '#fff5e6', 33, 3, 0, 32, 2, 6);
    eye(-13, -4, 7.5);
    eye(13, -4, 7.5);
    disc(c, 0, 17, 5, '#1b1630');
  } else if (kind === 'blast') { // bee
    oval(c, -24, -18, 18, 11, '#e6f7ffcc', -0.6);
    oval(c, 24, -18, 18, 11, '#e6f7ffcc', 0.6);
    c.strokeStyle = '#2b2118';
    c.lineWidth = 3;
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(s * 8, -24); c.quadraticCurveTo(s * 12, -40, s * 21, -36); c.stroke();
      disc(c, s * 21, -36, 4, '#2b2118');
    }
    disc(c, 0, 4, 29, '#ffcf26');
    path(c, '#2b2118', () => c.arc(0, 4, 29, 0.55, Math.PI - 0.55));
    eye(-11, -4, 9);
    eye(11, -4, 9);
    smile(12, 9);
    cheeks(7);
  } else if (kind === 'ghost') { // wisp
    path(c, '#eafffb', () => {
      c.arc(0, -4, 27, Math.PI, 0);
      c.lineTo(27, 28);
      for (let i = 0; i < 3; i++) c.quadraticCurveTo(18 - i * 18, 14 + Math.sin(time * 4 + i) * 4, 9 - i * 18, 28);
    });
    eye(-10, -7, 8);
    eye(10, -7, 8);
    oval(c, 0, 10, 5, 6, '#1b1630');
    cheeks(3);
  } else { // otter
    disc(c, -25, -18, 9, '#7b5236');
    disc(c, 25, -18, 9, '#7b5236');
    oval(c, 0, 1, 33, 29, '#92633f');
    oval(c, 0, 13, 23, 16, '#f0d9b5');
    eye(-13, -7, 7.5);
    eye(13, -7, 7.5);
    oval(c, 0, 5, 7, 5, '#1b1630');
    smile(20, 9);
    c.strokeStyle = '#6b4a32';
    c.lineWidth = 1.2;
    for (const s of [-1, 1])
      for (const d of [-5, 2]) { c.beginPath(); c.moveTo(s * 9, 13); c.lineTo(s * 34, 13 + d); c.stroke(); }
  }
  c.restore();
}

// The free-ball bucket: one solid cart with a cup in the middle and gold ramps either side.
// The ramps and rim knobs are drawn exactly where game.js collides with them.
// Call with front=false before the balls and true after, so a caught ball drops inside.
function drawBucket(c, x, width, time, front) {
  const half = width / 2, y = BUCKET_Y, base = y + WEDGE, outer = half + WEDGE;
  const gold = gradient(c, 0, y - 6, 0, base, '#fff8d6', '#f2c453', '#a8701c', '#6a3e08');
  const stroke = (style, line, draw) => { c.strokeStyle = style; c.lineWidth = line; c.beginPath(); draw(); c.stroke(); };
  if (!front) { // the cup's mouth, glowing
    const glow = c.createRadialGradient(x, y + 2, 2, x, y, half);
    glow.addColorStop(0, '#d8fff4');
    glow.addColorStop(0.35, '#3ec8b4');
    glow.addColorStop(1, '#06302c');
    oval(c, x, y, half, 8, glow);
    stroke('#2a1204', 6, () => c.ellipse(x, y, half, 8, 0, Math.PI, 0));
    stroke(gold, 3.5, () => c.ellipse(x, y, half, 8, 0, Math.PI, 0));
    return;
  }
  c.lineCap = c.lineJoin = 'round';
  // body: ramps down to the floor, cup lip across the top
  const body = () => {
    c.moveTo(x - outer, base + 4);
    c.lineTo(x - half, y);
    c.ellipse(x, y, half, 8, 0, Math.PI, 0, true);
    c.lineTo(x + outer, base + 4);
    c.closePath();
  };
  path(c, gradient(c, 0, y, 0, base, '#2fb8a2', '#137a70', '#08403c'), body);
  stroke('#2a1204', 3, body);
  path(c, '#ffffff22', () => { // soft sheen across the front
    c.moveTo(x - half * 0.9, y + 9);
    c.ellipse(x, y + 1, half * 0.9, 8, 0, Math.PI, 0, true);
    c.lineTo(x + half * 0.7, y + 14);
    c.ellipse(x, y + 6, half * 0.7, 8, 0, 0, Math.PI);
  });
  for (const d of [-1, 1]) { // ramps: thickness matches the collision radius
    const ramp = () => { c.moveTo(x + d * half, y); c.lineTo(x + d * outer, base); };
    stroke('#2a1204', RAMP_R * 2 + 3, ramp);
    stroke(gold, RAMP_R * 2, ramp); // exactly the collision thickness
    stroke('#fff6d0aa', 2, () => { c.moveTo(x + d * (half + 2), y - 3); c.lineTo(x + d * (outer + 1), base - 3); });
  }
  stroke('#2a1204', 6, () => c.ellipse(x, y, half, 8, 0, 0, Math.PI)); // front lip
  stroke(gold, 3.5, () => c.ellipse(x, y, half, 8, 0, 0, Math.PI));
  c.fillStyle = `hsl(48 100% ${72 + Math.sin(time * 5) * 12}%)`;
  c.font = `bold ${width < 100 ? 9 : 11}px "Fredoka", "Trebuchet MS", system-ui, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 3;
  c.strokeStyle = '#06302c';
  c.strokeText('FREE BALL', x, y + 20);
  c.fillText('FREE BALL', x, y + 20);
  for (const s of [-1, 1]) { // rim knobs
    disc(c, x + s * half, y, RIM_R + 2, '#2a1204');
    disc(c, x + s * half, y, RIM_R, radial(c, x + s * half - 2, y - 2, RIM_R, '#ffffff', '#ffd76a', '#9a5b08'));
  }
}
