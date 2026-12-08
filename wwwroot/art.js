// All artwork is drawn in code (original, no image files). Uses W, H, constants from game.js.

const PEG_COLORS = {
  blue: ['#9cc8ff', '#2f6fe0', '#173a85'],
  orange: ['#ffd08a', '#f2711c', '#8a3205'],
  green: ['#c6ffa8', '#35b83a', '#14601b'],
  purple: ['#f0b8ff', '#a23ddb', '#541378'],
};
// A brick is a glossy coloured bar set into a pale casing (light, mid, dark down the casing's face).
// Orange bricks sit in a gold casing, everything else in pale blue, as Peggle's long pegs do.
const BRICK_CASING = {
  blue: ['#ffffff', '#cfe4fa', '#7ba3d2'],
  orange: ['#fff6da', '#ffd166', '#c0881f'],
  green: ['#ffffff', '#cfe4fa', '#7ba3d2'],
  purple: ['#ffffff', '#cfe4fa', '#7ba3d2'],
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

// A soap-and-water bubble: clear in the middle and milky toward the rim (Fresnel), a thin-film
// rainbow round the edge, light pooling at the bottom, a window highlight and a glint.
function bubble(c, x, y, r, spin = 0, a = 1) {
  c.save();
  c.globalAlpha = a;
  const body = c.createRadialGradient(x, y, 0, x, y, r);
  body.addColorStop(0, 'rgba(255,255,255,0.02)');
  body.addColorStop(0.68, 'rgba(200,245,255,0.07)');
  body.addColorStop(0.9, 'rgba(215,248,255,0.26)');
  body.addColorStop(1, 'rgba(255,255,255,0.6)');
  disc(c, x, y, r, body);
  const film = c.createConicGradient(spin, x, y);
  ['#ff6fd84a', '#ffe36f55', '#6fffc455', '#6fcaff55', '#b56fff4a', '#ff6fd84a'].forEach((s, i, all) => film.addColorStop(i / (all.length - 1), s));
  c.lineWidth = r * 0.17; c.strokeStyle = film;
  c.beginPath(); c.arc(x, y, r * 0.89, 0, Math.PI * 2); c.stroke();
  c.globalCompositeOperation = 'lighter';
  oval(c, x + r * 0.12, y + r * 0.6, r * 0.55, r * 0.2, 'rgba(150,240,255,0.28)');
  c.globalCompositeOperation = 'source-over';
  c.filter = `blur(${Math.max(0.4, r * 0.05)}px)`;
  oval(c, x - r * 0.36, y - r * 0.44, r * 0.33, r * 0.17, 'rgba(255,255,255,0.92)', -0.75);
  c.filter = 'none';
  disc(c, x + r * 0.45, y + r * 0.36, Math.max(0.6, r * 0.07), 'rgba(255,255,255,0.85)');
  c.lineWidth = Math.max(0.7, r * 0.035); c.strokeStyle = 'rgba(255,255,255,0.65)';
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
  c.restore();
}

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

// Pegs are painted once per look at 3x into sprites, then stamped (and rotated for bricks).
// Round pegs are glassy orbs; bricks are square-cornered tiles, straight or curved (p.c), holding a
// rounded coloured bar. rad rounds the corners of the shape drawn: the casing is square, the bar is not.
const SPRITE_SCALE = 3, SPRITE_PAD = 16, sprites = {};
function pegOutline(c, curve, round, inset, rad = 0) {
  c.beginPath();
  if (round) c.arc(0, 0, PEG_R - inset, 0, 7);
  else if (!curve) c.roundRect(-BRICK_HALF + inset, -BRICK_R + inset, 2 * (BRICK_HALF - inset), 2 * (BRICK_R - inset), rad);
  else { // ring slice round (0, R): the brick's local frame has its arc centre on +y at distance R
    const R = 1 / curve, R0 = Math.abs(R), mid = R > 0 ? -Math.PI / 2 : Math.PI / 2, span = (BRICK_HALF - inset) / R0;
    c.arc(0, R, R0 + BRICK_R - inset, mid - span, mid + span);
    c.arc(0, R, R0 - BRICK_R + inset, mid + span, mid - span, true);
    c.closePath();
  }
}
function pegSprite(type, lit, p) {
  const round = p.a === undefined, curve = round ? 0 : Math.round((p.c || 0) * 1000) / 1000;
  const key = `${type}${lit}${round ? 'o' : curve}`;
  if (sprites[key]) return sprites[key];
  const size = (round ? PEG_R : BRICK_HALF + BRICK_R) * 2 + SPRITE_PAD * 2;
  const s = sprites[key] = canvasOf(size * SPRITE_SCALE, size * SPRITE_SCALE), c = s.getContext('2d');
  c.scale(SPRITE_SCALE, SPRITE_SCALE);
  c.translate(size / 2, size / 2);
  const fill = (inset, f, rad = 0) => { pegOutline(c, curve, round, inset, rad); c.fillStyle = f; c.fill(); };
  const clipTo = (inset, rad = 0) => { pegOutline(c, curve, round, inset, rad); c.clip(); };
  const border = () => { pegOutline(c, curve, round, 2); c.strokeStyle = lit ? '#ffffff' : '#ffffffe6'; c.lineWidth = 2.3; c.stroke(); };
  if (type === 'shadow') {
    c.shadowColor = '#000b';
    c.shadowBlur = 4 * SPRITE_SCALE;
    fill(0.5, '#0008');
    return s;
  }
  const [light, mid, dark] = PEG_COLORS[type];
  if (lit) { // glow
    c.save();
    c.shadowColor = light;
    c.shadowBlur = 14 * SPRITE_SCALE;
    fill(0, light);
    fill(0, light + '80');
    c.restore();
  }
  fill(0, '#0d0820'); // crisp dark outline
  if (round) {
    fill(1, radial(c, -1, -1.5, PEG_R * 1.15, ...(lit ? ['#ffffff', light, mid] : [light, mid, dark, '#0a0618'])));
    c.save(); // glassy light caught in the bottom of the orb
    clipTo(1.5);
    const glass = c.createRadialGradient(0, PEG_R * 0.75, 0, 0, PEG_R * 0.75, PEG_R * 0.8);
    glass.addColorStop(0, light + (lit ? 'ff' : 'b0'));
    glass.addColorStop(1, light + '00');
    c.fillStyle = glass;
    c.fillRect(-PEG_R, 0, PEG_R * 2, PEG_R);
    c.restore();
    if (lit) disc(c, 0, 0, PEG_R * 0.55, radial(c, 0, 0, PEG_R * 0.55, '#ffffffee', '#ffffff55', '#ffffff00')); // white-hot core
    border();
    oval(c, -2.6, -3.6, 3.4, 2, '#ffffffee', -0.6); // specular
    disc(c, 3.6, 3.2, 0.9, '#ffffff99');
    if (type === 'orange') { c.strokeStyle = lit ? '#fff8' : light + 'aa'; c.lineWidth = 1.1; c.beginPath(); c.arc(0, 0.4, 3.4, 0, 7); c.stroke(); }
    return s;
  }
  // The casing: a pale frame, lighter along its top where the light catches it.
  const [cl, cm, cd] = BRICK_CASING[type] || BRICK_CASING.blue;
  // Bands across the tile's 14px thickness, as the reference has them: a dark outline to 0.75,
  // the pale casing to 3.4 (a fifth of the tile each side), a dark seam, then the bar.
  const BAR = 3.75, BAR_R = 3.0; // the bar is the only rounded part of the tile
  fill(0.75, gradient(c, 0, -BRICK_R, 0, BRICK_R, lit ? '#ffffff' : cl, cm, cd));
  fill(3.4, '#140b26', BAR_R + 0.4); // dark seam between the square casing and the rounded bar
  fill(BAR, gradient(c, 0, -BRICK_R + BAR, 0, BRICK_R - BAR, ...(lit ? ['#ffffff', light, light, mid] : [light, mid, mid, dark])), BAR_R);
  c.save();
  clipTo(BAR, BAR_R);
  // Gloss: the top of the bar catches the light broadly, with a bright line riding on it.
  c.fillStyle = gradient(c, 0, -BRICK_R + BAR, 0, 0.5, '#ffffffa8', '#ffffff10');
  c.fillRect(-BRICK_HALF, -BRICK_R, 2 * BRICK_HALF, BRICK_R);
  const shine = c.createLinearGradient(-BRICK_HALF, 0, BRICK_HALF, 0);
  shine.addColorStop(0, '#ffffff00'); shine.addColorStop(0.14, '#ffffffe6'); shine.addColorStop(0.86, '#ffffffc0'); shine.addColorStop(1, '#ffffff00');
  c.strokeStyle = shine;
  c.lineWidth = 2.2;
  c.lineCap = 'round';
  const y0 = -BRICK_R + BAR + 1.3;
  c.beginPath();
  if (!curve) { c.moveTo(-BRICK_HALF + 5, y0); c.lineTo(BRICK_HALF - 5, y0); }
  else { const R = 1 / curve, m = R > 0 ? -Math.PI / 2 : Math.PI / 2, sp = (BRICK_HALF - 5) / Math.abs(R); c.arc(0, R, Math.abs(R - y0), m - sp, m + sp); }
  c.stroke();
  c.restore();
  // A hairline of light along the very top of the casing, and the dark outline round the whole tile.
  c.save();
  clipTo(0.8);
  c.strokeStyle = '#ffffffc0';
  c.lineWidth = 1.2;
  c.beginPath();
  if (!curve) { c.moveTo(-BRICK_HALF + 4, -BRICK_R + 1.5); c.lineTo(BRICK_HALF - 4, -BRICK_R + 1.5); }
  else { const R = 1 / curve, m = R > 0 ? -Math.PI / 2 : Math.PI / 2, sp = (BRICK_HALF - 4) / Math.abs(R); c.arc(0, R, Math.abs(R - (-BRICK_R + 1.5)), m - sp, m + sp); }
  c.stroke();
  c.restore();
  pegOutline(c, curve, round, 0.38, 0); // the dark outline, exactly filling the outer 0.75
  c.strokeStyle = '#121033';
  c.lineWidth = 0.95;
  c.stroke();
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
  stamp(c, pegSprite('shadow', false, p), p.x + 1.5, p.y + 3.5, p.a);
  stamp(c, pegSprite(p.type, p.hit, p), p.x, p.y, p.a);
}

// Polished chrome (or molten, when on fire).
// The fireball's molten core is drawn bigger than the ball (it burns a wider circle still).
function drawBall(c, x, y, fire) {
  const R = fire ? BALL_R * 1.5 : BALL_R, k = R / BALL_R;
  disc(c, x + 1, y + 2.5, R, '#0004');
  disc(c, x, y, R + 0.8, fire ? '#5a1204' : '#1c2238');
  disc(c, x, y, R, fire
    ? radial(c, x, y, R, '#ffffff', '#ffe066', '#ff7a1a', '#a3200a')
    : radial(c, x, y, R, '#ffffff', '#e4eaf5', '#9aa4bf', '#3a4260'));
  if (!fire) oval(c, x, y + R * 0.42, R * 0.82, R * 0.36, '#2a334f55'); // horizon reflection
  oval(c, x - 2.4 * k, y - 3.2 * k, 3.2 * k, 2 * k, '#ffffffee', -0.6);
  disc(c, x + 3 * k, y + 2.6 * k, 0.9 * k, '#ffffffaa');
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
  c.lineCap = c.lineJoin = 'round';
  const lin = (y0, y1, ...st) => gradient(c, 0, y0, 0, y1, ...st);
  const rad = (x, y, r, ...st) => radial(c, x, y, r, ...st);
  const line = (color, w, draw) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); draw(); c.stroke(); };
  const ink = '#1b1630';
  // Glossy eye: shaded white, coloured iris, pupil, two catch-lights; lid covers the top fraction.
  const eye = (ex, ey, s, iris, irisLight, lid = 0, lidColor) => {
    disc(c, ex, ey, s + 0.9, ink);
    disc(c, ex, ey, s, rad(ex, ey, s, '#ffffff', '#f4f2ff', '#c8c6e0'));
    const px = ex + look * s * 0.32, py = ey + s * 0.1;
    disc(c, px, py, s * 0.64, rad(px, py, s * 0.64, irisLight, iris, '#120a14'));
    disc(c, px, py, s * 0.3, '#0c0610');
    disc(c, px - s * 0.22, py - s * 0.26, s * 0.2, '#fff');
    disc(c, px + s * 0.24, py + s * 0.22, s * 0.09, '#ffffffcc');
    if (lid) {
      c.save();
      c.beginPath(); c.arc(ex, ey, s, 0, 7); c.clip();
      path(c, lidColor, () => c.ellipse(ex, ey - s, s * 1.2, s * lid * 2, 0, 0, 7));
      c.restore();
      line(ink, 1.2, () => c.ellipse(ex, ey - s, s * 1.2, s * lid * 2, 0, 0.35, Math.PI - 0.35));
    }
  };
  const blush = (x, y, r = 5) => { disc(c, -x, y, r, rad(-x, y, r, '#ff8fb0aa', '#ff8fb000')); disc(c, x, y, r, rad(x, y, r, '#ff8fb0aa', '#ff8fb000')); };
  const smile = (y, w, open) => {
    if (open) {
      path(c, '#5a1426', () => { c.moveTo(-w, y); c.quadraticCurveTo(0, y + w * 1.3, w, y); c.quadraticCurveTo(0, y + w * 0.35, -w, y); });
      path(c, '#ff7a90', () => c.ellipse(0, y + w * 0.62, w * 0.45, w * 0.22, 0, 0, 7));
    }
    line(ink, 1.8, () => { c.moveTo(-w, y); c.quadraticCurveTo(0, y + w * (open ? 1.3 : 0.9), w, y); });
  };
  const head = look * 0.12; // the head turns a little toward the aim

  if (kind === 'guide') { // Professor Plume: owl scholar with spectacles and a mortarboard
    for (const s of [-1, 1]) { // wings
      path(c, lin(0, 48, '#8a5a36', '#5a361e'), () => c.ellipse(s * 28, 24, 11, 22, s * -0.35, 0, 7));
      for (let i = 0; i < 3; i++) line('#3e2414', 1, () => c.ellipse(s * 28, 30 + i * 5, 7, 4, s * -0.35, 0.3, Math.PI - 0.3));
    }
    path(c, rad(0, 18, 34, '#d6a676', '#a8734a', '#6a4426'), () => c.ellipse(0, 18, 30, 31, 0, 0, 7)); // body
    path(c, lin(12, 46, '#fff4dc', '#e8cc98'), () => c.ellipse(0, 28, 19, 18, 0, 0, 7)); // chest
    for (let r = 0; r < 3; r++) for (let i = -2; i <= 2; i++) if (Math.abs(i) + r < 4)
      line('#c9a06a', 1, () => c.arc(i * 6 + (r % 2) * 3, 18 + r * 7, 3, 0.2, Math.PI - 0.2));
    for (const s of [-1, 1]) path(c, '#e0902a', () => { c.moveTo(s * 5, 47); c.lineTo(s * 9, 52); c.lineTo(s * 1, 52); }); // feet
    c.rotate(head);
    for (const s of [-1, 1]) path(c, lin(-40, -10, '#9a6840', '#6a4426'), () => { // ear tufts
      c.moveTo(s * 14, -22); c.quadraticCurveTo(s * 30, -30, s * 34, -42); c.quadraticCurveTo(s * 32, -20, s * 26, -10);
    });
    path(c, rad(0, -6, 32, '#d6a676', '#a8734a', '#6a4426'), () => c.ellipse(0, -6, 30, 25, 0, 0, 7)); // head
    for (const s of [-1, 1]) disc(c, s * 12, -7, 14, rad(s * 12, -7, 14, '#fffaf0', '#f3dfb8', '#d9b886')); // face discs
    eye(-12, -7, 9.5, '#e08a10', '#ffe27a');
    eye(12, -7, 9.5, '#e08a10', '#ffe27a');
    for (const s of [-1, 1]) { // brass spectacles
      line('#5a3406', 3.2, () => c.arc(s * 12, -7, 11.5, 0, 7));
      line('#f2c453', 2, () => c.arc(s * 12, -7, 11.5, 0, 7));
      line('#fff6d0', 0.8, () => c.arc(s * 12, -7, 11.5, 3.6, 4.6));
    }
    line('#f2c453', 2, () => { c.moveTo(-1, -9); c.quadraticCurveTo(0, -12, 1, -9); });
    path(c, lin(2, 14, '#ffd27a', '#e07a10'), () => { c.moveTo(-5, 3); c.lineTo(5, 3); c.lineTo(0, 13); }); // beak
    // mortarboard
    path(c, lin(-38, -28, '#3a3a6a', '#1c1c3a'), () => c.ellipse(0, -29, 16, 6, 0, 0, 7));
    path(c, '#2a2a52', () => { c.moveTo(-26, -37); c.lineTo(0, -46); c.lineTo(26, -37); c.lineTo(0, -29); c.closePath(); });
    line('#4a4a86', 1, () => { c.moveTo(-26, -37); c.lineTo(0, -46); c.lineTo(26, -37); });
    disc(c, 0, -38, 2.2, '#f2c453');
    const sway = Math.sin(time * 2) * 3;
    line('#f2c453', 1.5, () => { c.moveTo(0, -38); c.quadraticCurveTo(14, -38, 18 + sway * 0.3, -26); });
    path(c, '#f2c453', () => c.ellipse(18 + sway * 0.3, -22, 2.4, 5, sway * 0.05, 0, 7));
  } else if (kind === 'multi') { // Bramble: frog in a bramble crown
    for (const s of [-1, 1]) { // hands
      path(c, '#3f9a32', () => c.ellipse(s * 25, 44, 9, 5, 0, 0, 7));
      for (const d of [-5, 0, 5]) disc(c, s * 25 + d, 47, 2.4, '#5fcf4a');
    }
    path(c, rad(0, 16, 40, '#a8f070', '#4cb53a', '#1f6e24'), () => c.ellipse(0, 18, 38, 28, 0, 0, 7)); // body
    path(c, lin(14, 46, '#f6ffd2', '#c2e488'), () => c.ellipse(0, 28, 25, 16, 0, 0, 7)); // belly
    for (const [x, y, r] of [[-28, 14, 3], [-22, 26, 2], [27, 18, 3.5], [20, 6, 2]]) disc(c, x, y, r, '#2f8a2a88');
    c.rotate(head);
    for (const s of [-1, 1]) disc(c, s * 16, -10, 15, rad(s * 16, -10, 15, '#b8f585', '#4cb53a', '#2a7a26')); // eye domes
    eye(-16, -11, 10, '#a07a10', '#ffe066', 0.3, '#4cb53a');
    eye(16, -11, 10, '#a07a10', '#ffe066', 0.3, '#4cb53a');
    smile(10, 17, true);
    blush(26, 8, 6);
    // crown of leaves and blackberries
    for (const [x, y, a] of [[-18, -27, -0.9], [-7, -31, -0.3], [7, -31, 0.3], [18, -27, 0.9]])
      path(c, lin(y - 6, y + 6, '#7ad65a', '#2f7a2a'), () => c.ellipse(x, y, 4.5, 8, a, 0, 7));
    for (const [x, y] of [[-12, -30], [0, -34], [12, -30]])
      for (const [dx, dy] of [[0, 0], [-2.4, 2], [2.4, 2], [0, 4], [-1.2, -2], [1.2, -2]])
        disc(c, x + dx, y + dy, 2, rad(x + dx, y + dy, 2, '#c890ff', '#5a1a8a', '#2a0a46'));
  } else if (kind === 'fire') { // Ember: fox with a living flame
    const flick = Math.sin(time * 9) * 2, flick2 = Math.cos(time * 7) * 1.5;
    path(c, lin(0, 50, '#ff9a3a', '#c24a10'), () => { // tail curling up on the right
      c.moveTo(14, 46); c.bezierCurveTo(50, 50, 52, 10, 40, -6); c.bezierCurveTo(44, 14, 34, 34, 10, 36); c.closePath();
    });
    path(c, lin(-14, 4, '#fff36a', '#ff8a1a', '#e0300a'), () => { // flame tip
      c.moveTo(40, -6); c.bezierCurveTo(46 + flick, -14, 40, -22 + flick2, 42 + flick, -30); c.bezierCurveTo(34, -20, 32, -10, 38, 2); c.closePath();
    });
    path(c, lin(26, 52, '#ff9a3a', '#c24a10'), () => c.ellipse(0, 38, 24, 16, 0, 0, 7)); // shoulders
    path(c, lin(26, 52, '#ffffff', '#f0dcc8'), () => c.ellipse(0, 41, 12, 12, 0, 0, 7)); // chest
    path(c, lin(22, 34, '#ff4a5a', '#b0182a'), () => c.roundRect(-20, 24, 40, 8, 4)); // scarf
    path(c, '#d0203a', () => { c.moveTo(10, 30); c.lineTo(20, 46); c.lineTo(13, 46); c.lineTo(6, 31); });
    c.rotate(head);
    for (const s of [-1, 1]) { // ears
      path(c, lin(-46, -14, '#ff9a3a', '#d65a14'), () => { c.moveTo(s * 10, -22); c.lineTo(s * 30, -44); c.lineTo(s * 30, -12); });
      path(c, '#5a2410', () => { c.moveTo(s * 15, -21); c.lineTo(s * 27, -36); c.lineTo(s * 27, -17); });
    }
    path(c, rad(0, -2, 34, '#ffb04a', '#f57c24', '#b8480e'), () => { // head with cheek tufts
      c.moveTo(-30, -4); c.quadraticCurveTo(-28, -28, 0, -28); c.quadraticCurveTo(28, -28, 30, -4);
      c.lineTo(36, 8); c.lineTo(24, 10); c.quadraticCurveTo(12, 24, 0, 24); c.quadraticCurveTo(-12, 24, -24, 10); c.lineTo(-36, 8); c.closePath();
    });
    path(c, lin(0, 24, '#ffffff', '#f2e2d2'), () => { // white muzzle
      c.moveTo(-26, 6); c.quadraticCurveTo(-10, 0, 0, 6); c.quadraticCurveTo(10, 0, 26, 6); c.quadraticCurveTo(12, 24, 0, 24); c.quadraticCurveTo(-12, 24, -26, 6);
    });
    eye(-12, -7, 7.5, '#2f9a3a', '#9cf08a', 0.15, '#f57c24');
    eye(12, -7, 7.5, '#2f9a3a', '#9cf08a', 0.15, '#f57c24');
    path(c, rad(0, 9, 4, '#5a4a6a', '#14101c'), () => c.ellipse(0, 9, 4.5, 3.2, 0, 0, 7));
    line(ink, 1.5, () => { c.moveTo(0, 12); c.lineTo(0, 15); c.moveTo(-5, 16); c.quadraticCurveTo(0, 19, 5, 16); });
    path(c, lin(-46, -24, '#fff36a', '#ff8a1a', '#e0300a'), () => { // flame tuft on the head
      c.moveTo(-8, -26); c.bezierCurveTo(-10, -36, -2 + flick2, -38, -4 + flick, -48);
      c.bezierCurveTo(4, -42, 10, -36 + flick2, 8, -26); c.closePath();
    });
    path(c, '#fff8b0', () => c.ellipse(0 + flick * 0.3, -31, 2.5, 5, 0, 0, 7));
  } else if (kind === 'blast') { // Buzzby: bumblebee with goggles and pollen puffs
    const flap = 0.65 + 0.35 * Math.abs(Math.sin(time * 18));
    for (const s of [-1, 1]) for (const [dx, dy, rx, ry, a] of [[30, -14, 18, 10, -0.6], [30, 4, 12, 7, 0.2]]) {
      path(c, '#eaf8ffb0', () => c.ellipse(s * dx, dy, rx, ry * flap, s * a, 0, 7));
      line('#9fc8e8', 0.9, () => c.ellipse(s * dx, dy, rx, ry * flap, s * a, 0, 7));
      line('#9fc8e880', 0.7, () => { c.moveTo(s * (dx - rx * 0.8), dy); c.lineTo(s * (dx + rx * 0.7), dy); });
    }
    c.rotate(head);
    for (const s of [-1, 1]) { // antennae with pollen puffs
      line('#2b2118', 2.4, () => { c.moveTo(s * 8, -24); c.quadraticCurveTo(s * 10, -42, s * 22, -42); });
      for (let i = 0; i < 6; i++) disc(c, s * 22 + Math.cos(i) * 3, -43 + Math.sin(i * 1.7) * 3, 2.6, '#ffe14d');
      disc(c, s * 22, -43, 3, rad(s * 22, -43, 3, '#fff8c0', '#ffc81a'));
    }
    c.save(); // fuzzy body with stripes
    c.beginPath(); c.arc(0, 6, 31, 0, 7); c.clip();
    c.fillStyle = rad(0, 4, 34, '#ffe97a', '#ffc21a', '#c27a06'); c.fillRect(-40, -30, 80, 80);
    for (const y of [22, 36]) path(c, lin(y - 5, y + 5, '#3a2e22', '#1a120c'), () => c.ellipse(0, y, 40, 6, 0, 0, 7));
    c.restore();
    for (let i = 0; i < 26; i++) { const a = i / 26 * 2 * Math.PI; disc(c, Math.cos(a) * 30, 6 + Math.sin(a) * 30, 2.4, i % 2 ? '#ffd23a' : '#f0b418'); } // fuzzy edge
    path(c, lin(-24, -16, '#6a4a2a', '#3a2614'), () => c.roundRect(-30, -22, 60, 6, 3)); // goggle strap
    for (const s of [-1, 1]) {
      disc(c, s * 11, -19, 7.5, lin(-27, -11, '#fff0a8', '#c98a24'));
      disc(c, s * 11, -19, 5.5, rad(s * 11, -19, 5.5, '#e8ffff', '#7ad0ff', '#2a6aa8'));
      oval(c, s * 11 - 1.5, -21, 2, 1.2, '#ffffffcc', -0.5);
    }
    eye(-11, 0, 8, '#6b3a1a', '#d8a060');
    eye(11, 0, 8, '#6b3a1a', '#d8a060');
    blush(20, 9, 5);
    smile(11, 7, true);
  } else if (kind === 'ghost') { // Wisp: a friendly lantern spirit
    path(c, lin(-30, 50, '#ffffff', '#dcfff6', '#8fe0d0'), () => { // teardrop body curling into a tail
      c.moveTo(-27, 0); c.arc(0, -2, 27, Math.PI, 0);
      c.bezierCurveTo(27, 22, 22, 34, 10, 42);
      c.bezierCurveTo(20 + Math.sin(time * 3) * 3, 50, 34, 46, 36, 38);
      c.bezierCurveTo(32, 54, 8, 56, -2, 46);
      c.bezierCurveTo(-20, 38, -27, 20, -27, 0);
    });
    disc(c, 0, 8, 18, rad(0, 8, 18, '#ffffffcc', '#ffffff00'));
    for (const s of [-1, 1]) path(c, '#e8fff9', () => c.ellipse(s * 27, 14, 5, 8, s * 0.5, 0, 7)); // little arms
    c.rotate(head);
    eye(-10, -6, 8.5, '#1a9a86', '#8ff0dc');
    eye(10, -6, 8.5, '#1a9a86', '#8ff0dc');
    blush(18, 5, 5);
    path(c, '#3a2a4a', () => c.ellipse(0, 8, 3.5, 4, 0, 0, 7));
    for (let i = 0; i < 4; i++) { // sparkles circling
      const a = time * 1.5 + i * Math.PI / 2, x = Math.cos(a) * 42, y = Math.sin(a) * 18 - 6, k = 2.5 + Math.sin(time * 4 + i);
      path(c, '#fffbd0', () => { c.moveTo(x, y - k * 2); c.lineTo(x + k * 0.5, y); c.lineTo(x, y + k * 2); c.lineTo(x - k * 0.5, y); c.closePath(); c.moveTo(x - k * 2, y); c.lineTo(x, y + k * 0.5); c.lineTo(x + k * 2, y); c.lineTo(x, y - k * 0.5); c.closePath(); });
    }
  } else if (kind === 'gold') { // Goldie: a lion cub with a sunburst mane and a crown
    for (let i = 0; i < 18; i++) { // mane rays
      const a = i / 18 * 2 * Math.PI + Math.sin(time * 2) * 0.05, r0 = 26, r1 = i % 2 ? 40 : 46;
      path(c, lin(-46, 40, '#ffe680', '#f0a020', '#c06a08'), () => {
        c.moveTo(Math.cos(a - 0.2) * r0, -4 + Math.sin(a - 0.2) * r0); c.lineTo(Math.cos(a) * r1, -4 + Math.sin(a) * r1); c.lineTo(Math.cos(a + 0.2) * r0, -4 + Math.sin(a + 0.2) * r0);
      });
    }
    path(c, lin(26, 54, '#ffd060', '#d08a18'), () => c.ellipse(0, 42, 22, 13, 0, 0, 7)); // body
    c.rotate(head);
    for (const s of [-1, 1]) disc(c, s * 22, -24, 7, rad(s * 22, -24, 7, '#ffe08a', '#d89a28'));
    for (const s of [-1, 1]) disc(c, s * 22, -24, 3.5, '#f7a0a0');
    path(c, rad(0, -4, 30, '#fff0b0', '#ffd060', '#d89a28'), () => c.ellipse(0, -2, 27, 25, 0, 0, 7)); // face
    path(c, lin(4, 22, '#fffbe8', '#f2dca0'), () => { c.ellipse(-7, 10, 10, 8, 0, 0, 7); c.ellipse(7, 10, 10, 8, 0, 0, 7); });
    eye(-11, -6, 7.5, '#b06a08', '#ffd86a');
    eye(11, -6, 7.5, '#b06a08', '#ffd86a');
    path(c, rad(0, 5, 5, '#8a4a3a', '#3a1a14'), () => { c.moveTo(-5, 3); c.lineTo(5, 3); c.lineTo(0, 9); c.closePath(); });
    smile(12, 6);
    blush(18, 6, 4.5);
    path(c, lin(-46, -28, '#fff6b0', '#ffc81a', '#c88a06'), () => { // little crown
      c.moveTo(-13, -26); c.lineTo(-15, -42); c.lineTo(-7, -34); c.lineTo(0, -46); c.lineTo(7, -34); c.lineTo(15, -42); c.lineTo(13, -26); c.closePath();
    });
    for (const [x, y, col] of [[0, -38, '#ff4a6a'], [-9, -31, '#4ad0ff'], [9, -31, '#6aff8a']]) disc(c, x, y, 2.2, col);
    for (let i = 0; i < 3; i++) { // glints
      const a = time * 2 + i * 2.1, x = Math.cos(a) * 38, y = Math.sin(a) * 30 - 6, k = 2 + Math.sin(time * 5 + i);
      path(c, '#fff8d0', () => { c.moveTo(x, y - k * 2); c.lineTo(x + k * 0.5, y); c.lineTo(x, y + k * 2); c.lineTo(x - k * 0.5, y); c.closePath(); c.moveTo(x - k * 2, y); c.lineTo(x, y + k * 0.5); c.lineTo(x + k * 2, y); c.lineTo(x, y - k * 0.5); c.closePath(); });
    }
  } else if (kind === 'zap') { // Volt: a grumpy-cute storm cloud with a lightning tail
    const fl = Math.sin(time * 13) > 0.6;
    path(c, lin(18, 54, '#fff8a0', '#ffd21a', '#e08a00'), () => { // bolt hanging below
      c.moveTo(-4, 24); c.lineTo(8, 24); c.lineTo(2, 36); c.lineTo(10, 36); c.lineTo(-6, 56); c.lineTo(-1, 40); c.lineTo(-8, 40); c.closePath();
    });
    c.rotate(head);
    path(c, rad(-6, -14, 44, '#ffffff', '#cfdcf6', '#7a8cb8'), () => { // cloud puffs
      c.arc(-22, 4, 16, 0, 7); c.moveTo(0, -12); c.arc(-6, -12, 20, 0, 7); c.moveTo(34, -6); c.arc(16, -6, 18, 0, 7); c.moveTo(42, 10); c.arc(28, 10, 14, 0, 7); c.moveTo(20, 14); c.arc(4, 12, 18, 0, 7);
    });
    line('#ffffff88', 2, () => c.arc(-8, -14, 14, 3.4, 4.6));
    eye(-10, 0, 8, '#2a5ac8', '#8ad0ff', 0.28, '#dbe5f8');
    eye(12, 0, 8, '#2a5ac8', '#8ad0ff', 0.28, '#dbe5f8');
    line(ink, 1.8, () => { c.moveTo(-3, 14); c.quadraticCurveTo(1, 11, 5, 14); });
    blush(22, 9, 4.5);
    for (const [x, y, a] of [[-34, -16, -0.6], [34, -26, 0.5]]) { // little sparks
      c.save(); c.translate(x, y); c.rotate(a);
      path(c, fl ? '#ffffff' : '#ffe14d', () => { c.moveTo(-2, -8); c.lineTo(3, -1); c.lineTo(-1, 0); c.lineTo(2, 8); c.lineTo(-4, 1); c.lineTo(0, 0); c.closePath(); });
      c.restore();
    }
  } else if (kind === 'spring') { // Boing: a bunny bouncing on a spring
    const sq = Math.abs(Math.sin(time * 4)), up = -sq * 4;
    for (let i = 0; i < 4; i++) line('#9aa4bf', 3, () => c.ellipse(0, 46 - i * (2.5 + sq * 1.5), 12, 3, 0, 0, Math.PI)); // the coil
    path(c, lin(44, 52, '#c8d0e4', '#7a84a0'), () => c.ellipse(0, 50, 15, 3.5, 0, 0, 7));
    c.translate(0, up);
    path(c, rad(0, 22, 26, '#ffffff', '#e8f4ec', '#a8c8b4'), () => c.ellipse(0, 26, 22, 16, 0, 0, 7)); // body
    c.rotate(head);
    for (const s of [-1, 1]) { // tall ears, one flopping
      const flop = s > 0 ? 0.25 + Math.sin(time * 4) * 0.15 : -0.15;
      c.save(); c.translate(s * 10, -20); c.rotate(flop);
      path(c, lin(-32, 0, '#ffffff', '#dcefe2'), () => c.ellipse(0, -13, 7, 14, 0, 0, 7));
      path(c, lin(-28, 0, '#ffc0d4', '#ff8fb0'), () => c.ellipse(0, -12, 3.5, 10, 0, 0, 7));
      c.restore();
    }
    path(c, rad(0, -4, 28, '#ffffff', '#eef8f0', '#b4d4c0'), () => c.ellipse(0, -2, 25, 22, 0, 0, 7)); // head
    eye(-10, -4, 7.5, '#1a9a5a', '#8affc0');
    eye(10, -4, 7.5, '#1a9a5a', '#8affc0');
    path(c, '#ff8fb0', () => c.ellipse(0, 6, 3, 2.2, 0, 0, 7));
    smile(10, 5, true);
    path(c, '#ffffff', () => c.roundRect(-3, 12, 6, 4, 1)); // buck teeth
    blush(17, 6, 4.5);
    for (const s of [-1, 1]) line('#b4d4c0', 0.8, () => { c.moveTo(s * 6, 6); c.lineTo(s * 20, 4); });
  } else if (kind === 'magnet') { // Mags: a penguin in a horseshoe-magnet helmet
    for (const s of [-1, 1]) path(c, lin(0, 44, '#3a4a6a', '#1a2238'), () => c.ellipse(s * 27, 24, 8, 18, s * -0.3, 0, 7)); // flippers
    path(c, rad(0, 14, 36, '#4a5a80', '#2a3454', '#141a2e'), () => c.ellipse(0, 16, 28, 34, 0, 0, 7)); // body
    path(c, lin(-4, 48, '#ffffff', '#dfe6f2'), () => c.ellipse(0, 22, 19, 25, 0, 0, 7)); // belly
    for (const s of [-1, 1]) path(c, '#ff9a2a', () => c.ellipse(s * 9, 50, 7, 3.5, 0, 0, 7)); // feet
    c.rotate(head);
    eye(-9, -2, 7, '#3a5ac8', '#a0c8ff');
    eye(9, -2, 7, '#3a5ac8', '#a0c8ff');
    path(c, lin(4, 14, '#ffc04a', '#ff8a1a'), () => { c.moveTo(-6, 7); c.lineTo(6, 7); c.lineTo(0, 15); c.closePath(); }); // beak
    blush(16, 8, 4);
    c.lineCap = 'butt'; // horseshoe magnet worn like a helmet: red arch over the head, silver poles at the cheeks
    line('#5a0c10', 12, () => c.arc(0, -12, 24, Math.PI, 2 * Math.PI));
    line('#e8303a', 9, () => c.arc(0, -12, 24, Math.PI, 2 * Math.PI));
    line('#ff8a90', 2, () => c.arc(0, -12, 21, Math.PI * 1.15, Math.PI * 1.5));
    c.lineCap = 'round';
    for (const s of [-1, 1]) {
      path(c, lin(-14, 6, '#ffffff', '#b8c0d0', '#6a7488'), () => c.roundRect(s * 24 - 5.5, -13, 11, 16, 2));
      for (let i = 0; i < 2; i++) { // field lines pulsing out of each pole
        const k = (time * 1.2 + i / 2) % 1;
        line(`rgba(255,140,110,${1 - k})`, 1.4, () => c.arc(s * 24, 6, 6 + k * 9, s > 0 ? -0.3 : Math.PI - 1.2, s > 0 ? 1.2 : Math.PI + 0.3));
      }
    }
  } else { // Puddle: otter in a yellow raincoat holding a shell
    path(c, lin(24, 54, '#ffe14d', '#e0a010'), () => c.ellipse(0, 40, 30, 16, 0, 0, 7)); // raincoat
    line('#b07a08', 1.2, () => { c.moveTo(0, 28); c.lineTo(0, 54); });
    for (const y of [36, 46]) disc(c, 5, y, 1.8, '#b07a08');
    path(c, lin(28, 42, '#ffd0e0', '#e888aa'), () => { // shell held at the chest
      c.moveTo(-10, 40); c.quadraticCurveTo(-10, 28, 0, 28); c.quadraticCurveTo(10, 28, 10, 40); c.closePath();
    });
    for (const d of [-6, -2, 2, 6]) line('#c8608a', 0.8, () => { c.moveTo(0, 40); c.lineTo(d, 30); });
    for (const s of [-1, 1]) path(c, '#7a5032', () => c.ellipse(s * 9, 39, 5, 4, 0, 0, 7)); // paws
    c.rotate(head);
    for (const s of [-1, 1]) disc(c, s * 24, -12, 6, rad(s * 24, -12, 6, '#a87850', '#6a4428'));
    path(c, rad(0, 0, 32, '#b8885c', '#8a5c38', '#5a3a20'), () => c.ellipse(0, 2, 29, 25, 0, 0, 7)); // head
    path(c, lin(0, 24, '#fff6e6', '#ead2b0'), () => { c.ellipse(-7, 12, 11, 9, 0, 0, 7); c.ellipse(7, 12, 11, 9, 0, 0, 7); }); // muzzle
    eye(-12, -5, 7.5, '#5a3418', '#c08a50');
    eye(12, -5, 7.5, '#5a3418', '#c08a50');
    path(c, rad(0, 6, 5, '#6a5a7a', '#1a1420'), () => { c.moveTo(-5, 4); c.quadraticCurveTo(0, 2, 5, 4); c.quadraticCurveTo(0, 11, -5, 4); });
    smile(14, 5);
    for (const s of [-1, 1]) for (const d of [-3, 2]) line('#5a3a20aa', 0.8, () => { c.moveTo(s * 12, 12 + d * 0.4); c.lineTo(s * 30, 10 + d * 1.5); });
    blush(19, 8, 4.5);
    // sou'wester rain hat
    path(c, lin(-30, -14, '#fff07a', '#e8a810'), () => c.ellipse(0, -18, 34, 8, 0, 0, 7));
    path(c, lin(-42, -18, '#ffe14d', '#d89a08'), () => { c.moveTo(-20, -18); c.quadraticCurveTo(-20, -40, 0, -40); c.quadraticCurveTo(20, -40, 20, -18); c.closePath(); });
    line('#fff8c0aa', 1.4, () => c.arc(0, -22, 15, 3.6, 4.6));
    const drip = (time * 0.8) % 1; // a raindrop running off the brim
    path(c, `rgba(150,210,255,${1 - drip})`, () => c.ellipse(30, -14 + drip * 14, 2, 3, 0, 0, 7));
  }
  c.restore();
}

// The free-ball bucket: one piece of aqua glass in a chrome-pipe trim that runs up the left ramp,
// round the rim and down the right ramp, drawn exactly as thick as the ramps' collision capsules
// (RAMP_R). Call with front=false before the balls and true after, so a caught ball drops inside.
// covered: a glass dome closes the mouth (fireball / Spirit Return), along game.js's lidPoints.
const BUCKET_CHROME = [[1, '#06121f'], [0.84, '#46647c'], [0.68, '#eef7fd'], [0.52, '#9fb8ca'], [0.38, '#2c465e'], [0.22, '#d2e4ef'], [0.09, '#ffffff']];
function drawBucket(c, x, width, time, front, covered) {
  const half = width / 2, y = BUCKET_Y, base = y + RAMP_H, outer = half + RAMP_W, t = RAMP_R * 2;
  const stroke = (style, line, draw) => { c.strokeStyle = style; c.lineWidth = line; c.beginPath(); draw(); c.stroke(); };
  const chrome = (draw, w) => { // the bands blurred a touch so they melt into one round pipe
    c.save(); c.filter = 'blur(0.45px)';
    for (const [k, col] of BUCKET_CHROME) stroke(col, w * k, draw);
    c.restore();
  };
  c.lineCap = c.lineJoin = 'round';
  if (!front) {
    c.save(); c.filter = 'blur(3px)'; oval(c, x, base + 4, outer + 4, 5, '#02142888'); c.restore(); // soft shadow on the floor
    path(c, gradient(c, 0, y - 8, 0, y + 8, '#0b3a66', '#04203f'), () => c.ellipse(x, y, half, 8, 0, 0, 7)); // water inside
    path(c, '#9fe8ff40', () => c.ellipse(x + half * 0.15, y + 2, half * 0.55, 2.4, 0, 0, 7)); // light on its surface
    path(c, gradient(c, 0, y - 8, 0, y + 2, '#5fc8f0', '#0b4f8a00'), () => { // the far wall, lit through the glass
      c.ellipse(x, y, half - 1, 7, 0, Math.PI, 0);
      c.ellipse(x, y + 3, half - 4, 5, 0, 0, Math.PI, true);
    });
    chrome(() => c.ellipse(x, y, half, 8, 0, Math.PI, 0), t + 3);
    return;
  }
  const body = () => {
    c.moveTo(x - outer, base + 4);
    c.lineTo(x - half, y);
    c.ellipse(x, y, half, 8, 0, Math.PI, 0, true);
    c.lineTo(x + outer, base + 4);
    c.closePath();
  };
  // body: tinted glass, brightest down the middle where it faces you, deepening toward the sides
  path(c, gradient(c, x - outer, 0, x + outer, 0, '#04284cdd', '#1478c8d0', '#5fd0f5cc', '#d8f8ffdd', '#5fd0f5cc', '#1478c8d0', '#04284cdd'), body);
  c.save();
  c.beginPath(); body(); c.clip();
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) { // caustics drifting through the glass
    c.strokeStyle = `rgba(170,245,255,${0.16 - i * 0.04})`; c.lineWidth = 1.2;
    c.beginPath();
    for (let px = x - outer; px <= x + outer; px += 4) c.lineTo(px, y + 6 + i * 4 + Math.sin(px * 0.11 + time * 2.2 + i * 2) * 2);
    c.stroke();
  }
  c.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 4; i++) { // little bubbles rising up through the glass and popping at the rim
    const k = (time * 0.6 + i * 0.27) % 1, bx = x + Math.sin(i * 2.4 + time * 1.3) * (half + RAMP_W * 0.4) * 0.8, by = base + 2 - k * (RAMP_H + 6), r = 1.4 + (i % 2);
    c.globalAlpha = Math.sin(k * Math.PI);
    c.strokeStyle = '#ffffffcc'; c.lineWidth = 0.7; c.beginPath(); c.arc(bx, by, r, 0, 7); c.stroke();
    disc(c, bx - r * 0.35, by - r * 0.35, r * 0.35, '#ffffff');
  }
  c.globalAlpha = 1;
  // Form: the glass turns away from you underneath and at the far ends of the ramps...
  path(c, gradient(c, 0, y - 6, 0, base + 4, '#ffffff00', '#ffffff00', '#0214285a', '#021428a8'), body);
  path(c, gradient(c, x - outer, 0, x + outer, 0, '#021428a0', '#02142800', '#02142800', '#02142800', '#021428a0'), body);
  // ...and catches the light in curved streaks that follow the bowl round.
  c.filter = 'blur(1.2px)';
  path(c, gradient(c, 0, y, 0, base, '#ffffffd0', '#ffffff30'), () => c.ellipse(x - half * 0.5, y + RAMP_H * 0.55, half * 0.14, RAMP_H * 0.42, 0.12, 0, 7));
  path(c, gradient(c, 0, y, 0, base, '#ffffff90', '#ffffff10'), () => c.ellipse(x + half * 0.62, y + RAMP_H * 0.5, half * 0.06, RAMP_H * 0.36, -0.15, 0, 7));
  c.filter = 'none';
  c.globalCompositeOperation = 'lighter'; // light bounced up through the glass from the floor
  path(c, gradient(c, 0, base - 8, 0, base + 4, '#6ff0ff00', '#6ff0ff55'), () => c.ellipse(x, base, half * 0.9, 6, 0, 0, 7));
  c.globalCompositeOperation = 'source-over';
  c.restore();
  // The front lip: the thickness of the glass, seen where the rim comes towards you.
  stroke('#ffffffb0', 1.6, () => c.ellipse(x, y + 3, half - 3, 6, 0, 0.15, Math.PI - 0.15));
  stroke('#02142866', 1.2, () => c.ellipse(x, y + 5, half - 4, 6, 0, 0.2, Math.PI - 0.2));
  // A rounded foot where the bowl meets the floor.
  stroke(gradient(c, x - outer, 0, x + outer, 0, '#0b1f33', '#9fb8ca', '#ffffff', '#9fb8ca', '#0b1f33'), 2, () => c.ellipse(x, base + 2, half + RAMP_W * 0.55, 3.5, 0, 0, Math.PI));
  // trim: one unbroken chrome pipe, so the ramps and rim read as a single piece
  const trim = (dy = 0) => {
    c.moveTo(x - outer, base + dy);
    c.lineTo(x - half, y + dy);
    c.ellipse(x, y + dy, half, 8, 0, Math.PI, 0, true);
    c.lineTo(x + outer, base + dy);
  };
  chrome(trim, t + 3);
  if (covered) { // the lid: a flat chrome disc set on the rim (it covers lidPoints' low dome)
    const lidY = y - 4;
    path(c, '#06121f', () => c.ellipse(x, lidY + 1.5, half + 3, 7.5, 0, 0, 7)); // its edge, in shadow
    path(c, gradient(c, x - half, lidY - 7, x + half * 0.6, lidY + 7, '#ffffff', '#cfe2ee', '#7d97ab', '#eaf6ff', '#4f6b80'), () => c.ellipse(x, lidY, half + 2, 6.5, 0, 0, 7));
    path(c, '#ffffffb0', () => c.ellipse(x - half * 0.25, lidY - 2.5, half * 0.45, 1.4, -0.03, 0, 7)); // sheen across the top
    const k = 3 + Math.sin(time * 5); // a twinkle on top
    path(c, '#ffffff', () => { c.moveTo(x + half * 0.3, lidY - 3 - k * 2); c.lineTo(x + half * 0.3 + k * 0.5, lidY - 3); c.lineTo(x + half * 0.3, lidY - 3 + k * 2); c.lineTo(x + half * 0.3 - k * 0.5, lidY - 3); c.closePath(); });
  }
}
