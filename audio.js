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
  won: () => [0, 4, 7, 12].forEach(n => tone(note(n + 12), { at: 0.1, len: 1.2, type: 'triangle', vol: 0.3 })),
  lost: () => [7, 3, 0, -5].forEach((n, i) => tone(note(n), { at: i * 0.18, len: 0.35, type: 'triangle' })),
};
