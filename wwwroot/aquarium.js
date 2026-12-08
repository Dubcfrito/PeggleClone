// The page behind the game: deep water lit from the surface, light shafts swaying through it, a
// caustic net near the top and bubbles drifting slowly up, the near ones big and out of focus.
// One fixed canvas behind everything; still under prefers-reduced-motion.
(() => {
  const cv = Object.assign(document.createElement('canvas'), { id: 'aquarium' });
  cv.setAttribute('aria-hidden', 'true');
  Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', zIndex: '-1', pointerEvents: 'none' });
  document.body.prepend(cv);
  const c = cv.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const base = document.createElement('canvas'), shaft = document.createElement('canvas');
  let w = 0, h = 0, k = 1, rng = 1;
  const rand = () => (rng = (rng * 16807) % 2147483647) / 2147483647; // seeded, so the water looks the same each visit

  // Bubble sprites at three depths: crisp, soft and fully out of focus.
  const sprites = [0, 3, 8].map(blur => {
    const s = document.createElement('canvas'); s.width = s.height = 128;
    const sc = s.getContext('2d');
    if (blur) sc.filter = `blur(${blur}px)`;
    bubble(sc, 64, 64, 46, 0.6);
    return s;
  });

  function paintBase() { // the still water: gradient, the bright surface overhead, caustics, haze
    base.width = cv.width; base.height = cv.height;
    const b = base.getContext('2d');
    b.scale(k, k);
    b.fillStyle = gradient(b, 0, 0, 0, h, '#c9f6ff', '#55c8f0', '#1789d2', '#0a559e', '#052a5c');
    b.fillRect(0, 0, w, h);
    b.globalCompositeOperation = 'lighter';
    b.filter = 'blur(2px)';
    rng = 7;
    for (let i = 0; i < 70; i++) { // caustic net, brightest just under the surface
      const y = h * 0.42 * rand() ** 1.6, amp = 5 + rand() * 14, f = 0.006 + rand() * 0.02, ph = rand() * 7;
      b.strokeStyle = `rgba(220,252,255,${0.05 + rand() * 0.08})`; b.lineWidth = 1 + rand() * 2.5;
      b.beginPath();
      for (let x = -20; x <= w + 20; x += 10) b.lineTo(x, y + Math.sin(x * f + ph) * amp + Math.sin(x * f * 2.6 + ph) * amp * 0.45);
      b.stroke();
    }
    b.filter = 'none';
    b.globalCompositeOperation = 'source-over';
    const haze = b.createRadialGradient(w / 2, h * 1.1, 0, w / 2, h * 1.1, Math.max(w, h)); // deep water closing in below
    haze.addColorStop(0, '#03204a00'); haze.addColorStop(1, '#03204a66');
    b.fillStyle = haze; b.fillRect(0, 0, w, h);
  }

  function paintShaft() { // one soft wedge of light, reused for every shaft
    shaft.width = 160; shaft.height = 900;
    const s = shaft.getContext('2d');
    s.filter = 'blur(18px)';
    s.fillStyle = gradient(s, 0, 0, 0, 900, 'rgba(255,255,255,0.55)', 'rgba(230,252,255,0.22)', 'rgba(230,252,255,0)');
    s.beginPath(); s.moveTo(60, 0); s.lineTo(100, 0); s.lineTo(150, 900); s.lineTo(10, 900); s.fill();
  }

  let bubbles = [];
  function seed() {
    rng = 11;
    bubbles = Array.from({ length: Math.round(Math.min(90, (w * h) / 22000)) }, () => {
      const z = rand(); // 0 far .. 1 near
      return { x: rand() * w, y: rand() * h, z, r: 2 + z ** 2.2 * 34, v: 12 + z * 38, ph: rand() * 7, sway: 6 + rand() * 18 };
    }).sort((a, b) => a.z - b.z);
  }

  function size() {
    k = Math.min(1.5, devicePixelRatio || 1);
    w = innerWidth; h = innerHeight;
    cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    paintBase(); seed();
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000;
    last = now;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(base, 0, 0);
    c.setTransform(k, 0, 0, k, 0, 0);
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) { // shafts fanning down from the surface, swaying very slowly
      const x = w * (0.08 + i * 0.17), a = 0.18 + Math.sin(t * 0.13 + i * 1.7) * 0.06;
      c.save();
      c.globalAlpha = 0.35 + 0.25 * Math.sin(t * 0.21 + i * 2.3);
      c.translate(x, -40); c.rotate(-a); c.scale(1 + (i % 3) * 0.35, h / 820);
      c.drawImage(shaft, -80, 0);
      c.restore();
    }
    c.globalCompositeOperation = 'source-over';
    for (const b of bubbles) {
      if (!calm.matches) {
        b.y -= b.v * dt;
        if (b.y < -b.r * 2) { b.y = h + b.r * 2; b.x = Math.random() * w; }
      }
      const x = b.x + Math.sin(t * 0.8 + b.ph) * b.sway * (calm.matches ? 0 : 1);
      const sprite = sprites[b.z > 0.82 ? 2 : b.z > 0.55 ? 1 : 0], s = b.r * 128 / 46;
      c.globalAlpha = 0.35 + b.z * 0.5;
      c.drawImage(sprite, x - s / 2, b.y - s / 2, s, s);
    }
    c.globalAlpha = 1;
    requestAnimationFrame(frame);
  }

  paintShaft();
  size();
  addEventListener('resize', size);
  requestAnimationFrame(frame);
})();
