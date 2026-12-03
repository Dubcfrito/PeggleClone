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

const note = semitones => 261.63 * 2 ** (semitones / 12); // from middle C
const SCALE = [0, 2, 4, 7, 9]; // pentatonic

const SOUNDS = {
  shoot: () => tone(520, { to: 130, len: 0.18, type: 'square', vol: 0.25 }),
  // Each peg in a shot rings one step higher.
  hit: e => {
    const i = Math.min(e.n - 1, 17);
    const f = note(SCALE[i % 5] + 12 * Math.floor(i / 5));
    tone(f, { len: 0.22, type: 'triangle' });
    tone(f * 2, { len: 0.1, vol: 0.15 });
    if (e.peg === 'orange') tone(f * 1.5, { at: 0.03, len: 0.2, vol: 0.25 });
  },
  power: () => [0, 4, 7, 12, 16].forEach((n, i) => tone(note(n + 12), { at: i * 0.06, len: 0.2, type: 'square', vol: 0.2 })),
  bucket: () => [7, 12, 19].forEach((n, i) => tone(note(n), { at: i * 0.09, len: 0.3, type: 'triangle' })),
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
  won: () => [0, 4, 7, 12].forEach(n => tone(note(n + 12), { at: 0.1, len: 1.2, type: 'triangle', vol: 0.3 })),
  lost: () => [7, 3, 0, -5].forEach((n, i) => tone(note(n), { at: i * 0.18, len: 0.35, type: 'triangle' })),
};
