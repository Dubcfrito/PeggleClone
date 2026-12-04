// Sound effects synthesised with Web Audio: no sound files.
let audio, master, muted = false;
try { muted = localStorage.getItem('pegfall:muted') === '1'; } catch {}

// Browsers only allow audio after a click or key press, so call this from one.
function unlockAudio() {
  if (!audio) {
    audio = new AudioContext();
    master = audio.createGain();
    master.gain.value = 0.25;
    master.connect(audio.destination);
  }
  if (audio.state === 'suspended') audio.resume();
}

function toggleMute() {
  muted = !muted;
  try { localStorage.setItem('pegfall:muted', muted ? '1' : '0'); } catch {}
  return muted;
}

function tone(freq, { at = 0, len = 0.15, type = 'sine', vol = 0.6, to = freq } = {}) {
  if (!audio || muted) return;
  const t = audio.currentTime + at, osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + len);
  gain.gain.setValueAtTime(0.001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, t + len);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + len + 0.02);
}

// A sustained voice: slow attack, vibrato, optionally shaped by formant filters (an "ahh" vowel).
function voice(freq, { at = 0, len = 2, type = 'sawtooth', vol = 0.12, attack = 0.3, vibrato = 5, depth = 0.006, to = freq, formants, lowpass } = {}) {
  if (!audio || muted) return;
  const t = audio.currentTime + at, osc = audio.createOscillator(), lfo = audio.createOscillator(), wobble = audio.createGain(), gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + len);
  lfo.frequency.value = vibrato;
  wobble.gain.value = freq * depth;
  lfo.connect(wobble).connect(osc.frequency);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + attack);
  gain.gain.setValueAtTime(vol, t + len * 0.55);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
  if (formants) for (const [f, q, v] of formants) {
    const bp = audio.createBiquadFilter(), g = audio.createGain();
    bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; g.gain.value = v;
    osc.connect(bp).connect(g).connect(gain);
  } else if (lowpass) {
    const lp = audio.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = lowpass;
    osc.connect(lp).connect(gain);
  } else osc.connect(gain);
  gain.connect(master);
  osc.start(t); lfo.start(t);
  osc.stop(t + len + 0.05); lfo.stop(t + len + 0.05);
}
const AH = [[800, 6, 1.6], [1150, 7, 1.1], [2900, 10, 0.5]]; // formants of an "ahh"

// A burst of filtered noise: the body of an explosion or a drum hit.
let noiseBuf;
function noise({ at = 0, len = 0.5, vol = 0.5, freq = 1200, to = 120, q = 0.8, type = 'lowpass' } = {}) {
  if (!audio || muted) return;
  if (!noiseBuf) {
    noiseBuf = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = audio.currentTime + at, src = audio.createBufferSource(), f = audio.createBiquadFilter(), gain = audio.createGain();
  src.buffer = noiseBuf;
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(to, t + len);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f).connect(gain).connect(master);
  src.start(t, Math.random());
  src.stop(t + len + 0.05);
}

// Distorted electric guitar: a power chord (root, fifth, octave) through a hard-clipping shaper.
let fuzz;
function guitar(freq, { at = 0, len = 0.25, vol = 0.22, bend = 0 } = {}) {
  if (!audio || muted) return;
  if (!fuzz) {
    fuzz = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; fuzz[i] = Math.tanh(x * 9) * 0.8; }
  }
  const t = audio.currentTime + at, shaper = audio.createWaveShaper(), lp = audio.createBiquadFilter(), gain = audio.createGain(), pre = audio.createGain();
  shaper.curve = fuzz;
  lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 1.5;
  pre.gain.value = 0.5;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.006);
  gain.gain.setValueAtTime(vol, t + len * 0.7);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
  pre.connect(shaper).connect(lp).connect(gain).connect(master);
  for (const [mult, detune] of [[1, -6], [1.5, 4], [2, 9]]) {
    const o = audio.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(freq * mult, t);
    if (bend) o.frequency.exponentialRampToValueAtTime(freq * mult * 2 ** (bend / 12), t + len * 0.8);
    o.detune.value = detune;
    o.connect(pre);
    o.start(t);
    o.stop(t + len + 0.05);
  }
}
// The Sick Shot riff: chugs, a climb, a bent note that screams out, and a crash.
function riff() {
  const E = 82.41, n = s => E * 2 ** (s / 12);
  [[0, 0, 0.11], [0, 0.13, 0.11], [3, 0.26, 0.11], [5, 0.39, 0.16], [0, 0.6, 0.11], [0, 0.73, 0.11], [7, 0.86, 0.12], [6, 1.0, 0.12], [5, 1.14, 0.12]]
    .forEach(([s, at, len]) => guitar(n(s), { at, len }));
  guitar(n(12), { at: 1.3, len: 1.1, vol: 0.26, bend: 2 });
  noise({ at: 1.3, len: 1.3, vol: 0.28, freq: 9000, to: 4000, type: 'highpass' });
}

const note = semitones => 261.63 * 2 ** (semitones / 12); // from middle C
const SCALE = [0, 2, 4, 7, 9]; // pentatonic

// A piano note: a few slightly stretched harmonics (real strings run a little sharp up high), each
// dying away faster than the one below, with a soft felt-hammer thump at the start.
function piano(freq, { at = 0, vol = 0.5, len } = {}) {
  if (!audio || muted) return;
  const t = audio.currentTime + at, decay = len ?? Math.min(2.4, 1.1 * 330 / freq + 0.5);
  const out = audio.createGain(), lp = audio.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(9000, freq * 9), t);
  lp.frequency.exponentialRampToValueAtTime(Math.min(4000, freq * 3), t + decay * 0.6);
  out.gain.value = vol;
  out.connect(master);
  lp.connect(out);
  [1, 0.45, 0.28, 0.14, 0.09, 0.05].forEach((amp, i) => {
    const n = i + 1, o = audio.createOscillator(), g = audio.createGain(), d = decay / (1 + 0.7 * i);
    o.frequency.value = freq * n * Math.sqrt(1 + 0.0004 * n * n);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp * 0.35, t + 0.004);
    g.gain.exponentialRampToValueAtTime(amp * 0.12, t + 0.08 + 0.1 / n); // the quick first fall of a struck string
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(lp);
    o.start(t);
    o.stop(t + d + 0.05);
  });
  noise({ at, len: 0.03, vol: 0.05 * vol, freq: 2200, to: 900, type: 'bandpass', q: 1.5 });
}

// Peg hits as music. A shot climbs through a chord progression (C, Am, F, G, changing every three
// hits) instead of marching up a scale: each new melody note is a tone of the current chord, near a
// target that rises fast at first and ever more slowly towards a ceiling, so long shots keep
// singing instead of running out of keyboard. Pegs hit together sound together: a chord with one
// note per peg, rolled slightly like a hand on the keys. A soft bass note marks each chord change.
const PROG = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]], CHORD_EVERY = 3;
const MELODY_FROM = -12, MELODY_RISE = 24, MELODY_PACE = 13; // C3 up to about C5, half way by the 9th peg
let melody = { prev: null, chord: -1 };
function chordTones(chord) {
  const out = [];
  for (let oct = -3; oct <= 4; oct++) for (const t of chord) out.push(t + 12 * oct);
  return out.sort((a, b) => a - b);
}

// Peg-hit voices. 'piano' is the default; 'arcade' is the original chiptune blip, kept to switch back to.
const HIT_SOUND = 'piano';
function playHits(hits) {
  if (HIT_SOUND === 'arcade') return hits.forEach(HIT_SOUNDS.arcade);
  const k = Math.min(hits.length, 8), last = hits[hits.length - 1].n - 1;
  const ci = Math.floor((hits[0].n - 1) / CHORD_EVERY) % PROG.length, chord = PROG[ci], tones = chordTones(chord);
  const ceiling = MELODY_FROM + MELODY_RISE, target = MELODY_FROM + MELODY_RISE * (1 - Math.exp(-last / MELODY_PACE));
  // The lowest chord tone at the target, never the same note twice in a row; a chord change can step
  // the line down a third, which is what keeps it sounding like a tune rather than a ladder. At the
  // ceiling it walks down and back up the top three chord tones.
  let top = tones.find(t => t >= target - 0.5 && t !== melody.prev);
  if (top > ceiling + 1) {
    const high = tones.filter(t => t <= ceiling + 1), step = [0, 1, 2, 1][last % 4];
    top = high[high.length - 1 - step];
    if (top === melody.prev) top = high[high.length - 1 - (step + 1) % 3];
  }
  melody.prev = top;
  const notes = [top];
  // Chord notes go down from the melody (no lower than two octaves under it, to stay clear of mud),
  // then above it if a big burst needs more.
  const at0 = tones.indexOf(top);
  for (let i = at0 - 1; notes.length < k && i >= 0 && tones[i] >= top - 24; i--) notes.push(tones[i]);
  for (let i = at0 + 1; notes.length < k && i < tones.length; i++) notes.push(tones[i]);
  const loud = hits.some(h => h.peg === 'orange') ? 1.15 : 1, each = 0.55 * loud / Math.sqrt(k);
  notes.forEach((t, j) => { // rolled from the bottom up, a touch uneven like real fingers
    const at = (notes.length - 1 - j) * 0.014 + Math.random() * 0.006;
    piano(note(t), { at, vol: each * (j ? 0.8 : 1) * (0.9 + Math.random() * 0.2) });
  });
  if (hits.some(h => h.peg === 'purple')) piano(note(top + 12), { at: 0.05, vol: 0.22 }); // purple: a sparkle an octave up
  if (ci !== melody.chord) { melody.chord = ci; piano(note(chord[0] - 24), { vol: 0.2, len: 2.2 }); }
}
const HIT_SOUNDS = {
  arcade: e => {
    const i = Math.min(e.n - 1, 17);
    const f = note(SCALE[i % 5] + 12 * Math.floor(i / 5));
    tone(f, { len: 0.22, type: 'triangle' });
    tone(f * 2, { len: 0.1, vol: 0.15 });
    if (e.peg === 'orange') tone(f * 1.5, { at: 0.03, len: 0.2, vol: 0.25 });
  },
};

const SOUNDS = {
  // The cannon: a soft low thump, a puff of air rising behind the ball, and a quiet low G to set the key.
  shoot: () => {
    melody = { prev: null, chord: -1 };
    if (HIT_SOUND === 'arcade') return tone(520, { to: 130, len: 0.18, type: 'square', vol: 0.25 });
    tone(140, { len: 0.22, type: 'sine', vol: 0.55, to: 48 });
    noise({ len: 0.32, vol: 0.16, freq: 500, to: 2600, type: 'bandpass', q: 0.8 });
    piano(note(-17), { at: 0.02, vol: 0.16, len: 1.2 });
  },
  // Each peg in a shot rings one step higher, on the piano (HIT_SOUND picks the voice).
  hit: e => playHits([e]), // the page batches a frame's hits into one playHits call
  power: () => [0, 4, 7, 12, 16].forEach((n, i) => tone(note(n + 12), { at: i * 0.06, len: 0.2, type: 'square', vol: 0.2 })),
  // Into the bucket: a choir of angels singing "ahhh" on a bright C major chord. Three slightly
  // out-of-tune singers per note, each with their own vibrato, make it a choir rather than an organ;
  // the sopranos come in a moment after the altos, and a breath of air and a high glint sit on top.
  bucket: () => {
    [[0, 0], [7, 0], [12, 0.06], [16, 0.12], [19, 0.18], [24, 0.24]].forEach(([n, at]) => {
      for (const [cents, vib] of [[-11, 4.6], [0, 5.3], [12, 5.9]])
        voice(note(n) * 2 ** (cents / 1200), { at, len: 1.9 - at, attack: 0.22, vol: n >= 16 ? 0.085 : 0.1, vibrato: vib, depth: 0.007, formants: AH });
    });
    noise({ at: 0.05, len: 1.4, vol: 0.05, freq: 7000, to: 5000, type: 'bandpass', q: 0.7 });
    [36, 43, 48].forEach((n, i) => tone(note(n), { at: 0.25 + i * 0.1, len: 1, vol: 0.05 }));
  },
  // Beethoven's "Ode to Joy" (public domain), played by the synth.
  fever: () => [4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 4, 2, 2].forEach((n, i) => {
    tone(note(n + 12), { at: i * 0.2, len: 0.3, type: 'triangle' });
    tone(note(n), { at: i * 0.2, len: 0.3, type: 'sawtooth', vol: 0.12 });
  }),
  // The air-ball wheel: ticks that slow down as it stops.
  spin: () => { for (let i = 0, t = 0; i < 26; i++) { tone(1400, { at: t, len: 0.03, type: 'square', vol: 0.12 }); t += 0.03 + i * i * 0.00026; } },
  // Heaven: a choir swelling "ahhh" on a bright major chord, with chimes.
  spinwin: () => {
    for (const n of [12, 16, 19, 24]) for (const cents of [-8, 8]) voice(note(n) * 2 ** (cents / 1200), { len: 2.6, attack: 0.45, vol: 0.09, formants: AH });
    [24, 28, 31, 36, 40].forEach((n, i) => tone(note(n + 12), { at: 0.15 + i * 0.12, len: 0.9, vol: 0.12 }));
  },
  // Hell: a growling low tritone sliding down, and a "ha-ha-ha" laugh.
  spinlose: () => {
    for (const n of [-24, -18]) voice(note(n), { len: 2.2, attack: 0.08, vol: 0.2, to: note(n) * 0.7, vibrato: 3, depth: 0.02, lowpass: 700 });
    voice(55, { len: 1.8, type: 'square', attack: 0.05, vol: 0.1, vibrato: 28, depth: 0.08, lowpass: 400 });
    [0, -1, -3, -5, -7].forEach((n, i) => voice(note(n - 5), { at: 0.35 + i * 0.17, len: 0.15, attack: 0.02, vol: 0.18, vibrato: 0, depth: 0, formants: AH }));
  },
  // Slow-motion close-up on the last orange peg: a drum roll that swells.
  tension: () => {
    for (let i = 0; i < 28; i++) noise({ at: i * 0.045, len: 0.06, vol: 0.08 + i * 0.012, freq: 2600, to: 900, type: 'bandpass', q: 1.2 });
    voice(note(-12), { len: 1.4, attack: 0.9, vol: 0.12, lowpass: 900 });
  },
  // Every collision in the close-up: a boom with a crack on top, pitched a little at random.
  boom: e => {
    const big = e?.big ? 1.6 : 1;
    noise({ len: 0.7 * big, vol: 0.55 * Math.min(big, 1.3), freq: 1800, to: 60 });
    noise({ len: 0.08, vol: 0.35, freq: 6000, to: 2000, type: 'highpass' });
    tone(110 * (0.85 + Math.random() * 0.3), { len: 0.5 * big, vol: 0.5, to: 32 });
  },
  freeball: () => [7, 12, 19, 24].forEach((n, i) => tone(note(n), { at: i * 0.07, len: 0.3, type: 'triangle' })),
  style: e => e?.key === 'sick' ? riff() : SOUNDS.chime(),
  chime: () => [12, 16, 19, 24, 28].forEach((n, i) => tone(note(n + 12), { at: i * 0.045, len: 0.25, type: 'sine', vol: 0.3 })),
  // Landing in a fever hole: a cymbal and a fanfare that climbs with the prize.
  hole: e => {
    noise({ len: 1.4, vol: 0.3, freq: 9000, to: 3000, type: 'highpass' });
    const top = e.points >= 100000 ? 4 : e.points >= 50000 ? 3 : 2;
    [0, 4, 7, 12, 16].slice(0, top + 1).forEach((n, i) => tone(note(n + 12), { at: 0.05 + i * 0.11, len: 0.5, type: 'square', vol: 0.18 }));
    tone(note(top * 4 + 12), { at: 0.05 + top * 0.11 + 0.11, len: 1.2, type: 'triangle', vol: 0.35 });
  },
  won: () => [0, 4, 7, 12].forEach(n => tone(note(n + 12), { at: 0.1, len: 1.2, type: 'triangle', vol: 0.3 })),
  lost: () => [7, 3, 0, -5].forEach((n, i) => tone(note(n), { at: i * 0.18, len: 0.35, type: 'triangle' })),
};
