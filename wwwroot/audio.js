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
    loadSamples();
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

// A plucked string (Karplus-Strong): a burst of noise circling a delay line one period long, softened
// a little on every pass, which is how a real string's bright attack mellows into a tone.
// mute < 1 damps it faster, like the side of the picking hand resting on the strings.
function pluck(out, sr, freq, start, mute = 1) {
  const period = sr / freq, n = Math.max(2, Math.round(period)), line = new Float32Array(n);
  let last = 0;
  for (let i = 0; i < n; i++) { last = 0.6 * last + 0.4 * (Math.random() * 2 - 1); line[i] = last; } // a pick, not a click
  const loss = 0.4985 * (0.9955 + 0.0045 * mute);
  for (let t = Math.floor(start * sr), i = 0; t < out.length; t++, i = (i + 1) % n) {
    const next = (i + 1) % n, y = loss * (line[i] + line[next]);
    out[t] += line[i];
    line[i] = y;
  }
}
// Strums a power chord on a distorted electric: each string a few ms after the last, through a
// clipping amp and a speaker-cabinet filter.
// chords: [[[frequencies], start, length, mute], ...]
function rockGuitar(chords, vol = 0.2) {
  if (!audio || muted) return;
  const sr = audio.sampleRate, end = Math.max(...chords.map(([, at, len]) => at + len)), raw = new Float32Array(Math.ceil(sr * (end + 0.1)));
  for (const [freqs, at, len, mute] of chords) {
    const part = new Float32Array(raw.length);
    freqs.forEach((f, j) => pluck(part, sr, f, at + j * 0.009, mute));
    const a = Math.floor(at * sr), b = Math.min(raw.length, Math.floor((at + len) * sr)), fade = Math.floor(0.03 * sr);
    for (let t = a; t < b; t++) raw[t] += part[t] * Math.min(1, (b - t) / fade); // stop the strings at the chord's end
  }
  const buf = audio.createBuffer(1, raw.length, sr);
  buf.copyToChannel(raw, 0);
  const src = audio.createBufferSource(), drive = audio.createGain(), amp = audio.createWaveShaper(), curve = new Float32Array(2048);
  for (let i = 0; i < 2048; i++) { const x = i / 1024 - 1; curve[i] = Math.tanh(x * 6) * 0.9; }
  src.buffer = buf; drive.gain.value = 3; amp.curve = curve; amp.oversample = '4x';
  const lowcut = audio.createBiquadFilter(), body = audio.createBiquadFilter(), cab = audio.createBiquadFilter(), cab2 = audio.createBiquadFilter(), out = audio.createGain();
  lowcut.type = 'highpass'; lowcut.frequency.value = 90;
  body.type = 'peaking'; body.frequency.value = 1600; body.Q.value = 0.9; body.gain.value = 5;
  cab.type = 'lowpass'; cab.frequency.value = 4200; cab.Q.value = 0.8;
  cab2.type = 'lowpass'; cab2.frequency.value = 6000;
  out.gain.value = vol;
  src.connect(drive).connect(amp).connect(lowcut).connect(body).connect(cab).connect(cab2).connect(out).connect(master);
  src.start(audio.currentTime);
}
// Recorded sounds (credits in sounds/CREDITS.txt), fetched once a click has unlocked audio.
const SAMPLES = { riff: 'sounds/sick-riff.mp3', fever: 'sounds/fever-ode.mp3' }, sampleBuf = {};
function loadSamples() {
  for (const [key, url] of Object.entries(SAMPLES))
    fetch(url).then(r => r.arrayBuffer()).then(b => audio.decodeAudioData(b)).then(d => { sampleBuf[key] = d; }).catch(() => {});
}
function playSample(key, vol = 1) {
  if (!audio || muted || !sampleBuf[key]) return false;
  const src = audio.createBufferSource(), g = audio.createGain();
  src.buffer = sampleBuf[key];
  g.gain.value = vol;
  src.connect(g).connect(master);
  src.start();
  return src; // truthy, and stoppable
}
// Flower Fever plays Beethoven's Ode to Joy (a public-domain US Navy Band recording); a restart cuts it off.
let feverSrc = null;
function stopMusic() {
  try { feverSrc?.stop(); } catch {}
  feverSrc = null;
}

// The Sick Shot: a real distorted guitar, B5 then A5 (a recording); the synth below stands in until it has loaded.
function riff() {
  if (playSample('riff', 0.7)) return;
  const D5 = [73.42, 110, 146.83], E5 = [82.41, 123.47, 164.81];
  rockGuitar([[D5, 0, 0.22, 0.6], [E5, 0.26, 1.5, 1]]);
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

// Peg hits as music: every peg is the next step up the C major scale, from C3 to C5. A shot longer
// than that starts the top octave again (C4 up to C5), like a run repeated, rather than climbing
// out of earshot. Pegs hit together sound together: the next steps stacked in thirds below the new
// top note, one note per peg, rolled slightly like a hand on the keys. A soft low C marks each new
// octave.
const MAJOR = [0, 2, 4, 5, 7, 9, 11], SCALE_FROM = -12, SCALE_TOP = 14; // C3 .. C5 = 15 steps
const wrapStep = i => (i <= SCALE_TOP ? i : 7 + ((i - SCALE_TOP - 1) % 8)); // after C5: C4..C5 again
const stepTone = i => SCALE_FROM + 12 * Math.floor(i / 7) + MAJOR[((i % 7) + 7) % 7];

// Peg-hit voices. 'piano' is the default; 'arcade' is the original chiptune blip, kept to switch back to.
const HIT_SOUND = 'piano';
function playHits(hits) {
  if (HIT_SOUND === 'arcade') return hits.forEach(HIT_SOUNDS.arcade);
  const k = Math.min(hits.length, 8), top = wrapStep(hits[hits.length - 1].n - 1);
  // Thirds below the top note (scale steps 2 apart), up to two octaves down, then above if needed.
  const steps = [];
  for (let s = top; steps.length < k && s >= top - 14 && s >= 0; s -= 2) steps.push(s);
  for (let s = top + 2; steps.length < k; s += 2) steps.push(s);
  const loud = hits.some(h => h.peg === 'orange') ? 1.15 : 1, each = 0.55 * loud / Math.sqrt(k);
  steps.forEach((st, j) => { // rolled from the bottom up, a touch uneven like real fingers
    const at = (steps.length - 1 - j) * 0.014 + Math.random() * 0.006;
    piano(note(stepTone(st)), { at, vol: each * (j ? 0.8 : 1) * (0.9 + Math.random() * 0.2) });
  });
  if (hits.some(h => h.peg === 'purple')) piano(note(stepTone(top) + 12), { at: 0.05, vol: 0.22 }); // purple: a sparkle an octave up
  if (steps.some(st => st % 7 === 0)) piano(note(SCALE_FROM - 12), { vol: 0.18, len: 2.2 }); // a new octave: low C underneath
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
  fever: () => {
    stopMusic();
    if ((feverSrc = playSample('fever', 0.8))) return;
    SOUNDS.feverSynth(); // until the recording has loaded
  },
  feverSynth: () => [4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 4, 2, 2].forEach((n, i) => {
    tone(note(n + 12), { at: i * 0.2, len: 0.3, type: 'triangle' });
    tone(note(n), { at: i * 0.2, len: 0.3, type: 'sawtooth', vol: 0.12 });
  }),
  // The air-ball wheel: ticks that slow down as it stops.
  spin: () => { for (let i = 0, t = 0; i < 26; i++) { tone(1400, { at: t, len: 0.03, type: 'square', vol: 0.12 }); t += 0.03 + i * i * 0.00026; } },
  // Heaven: a choir swelling "ahhh" on a bright major chord, with chimes.
  // Heaven: the same angel choir as a bucket catch.
  spinwin: () => SOUNDS.bucket(),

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
  // Every hit in fever: a deep, slowed-down explosion, a sub-bass rumble that rolls on.
  thud: () => {
    const r = 0.9 + Math.random() * 0.2;
    noise({ len: 1.1, vol: 0.4, freq: 260 * r, to: 28, q: 1.4 });
    noise({ at: 0.02, len: 0.7, vol: 0.12, freq: 600 * r, to: 60, q: 0.8 });
    tone(46 * r, { len: 1.0, vol: 0.45, to: 20 });
    tone(34 * r, { at: 0.04, len: 0.9, vol: 0.3, to: 18, type: 'triangle' });
  },
  zap: () => { // a crackle and a falling electric whine
    noise({ len: 0.18, vol: 0.35, freq: 6000, to: 1800, q: 0.6, type: 'highpass' });
    tone(1800, { len: 0.22, type: 'sawtooth', vol: 0.09, to: 300 });
    tone(2400, { at: 0.03, len: 0.12, type: 'square', vol: 0.05, to: 900 });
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

// A score counter's tick: a short bright click that climbs in pitch as the count nears its total.
function tickSound(progress = 0) {
  tone(1500 + 900 * progress, { len: 0.035, type: 'triangle', vol: 0.22, to: 1300 + 900 * progress });
}
