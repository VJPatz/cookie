// Synthesised sound effects (no audio files).
export function createAudio(enabled) {
  let ac = null;
  function unlock() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch (e) {} }
  function tone(type, f0, f1, dur, vol, filt = 2000) {
    if (!ac || !enabled()) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    lp.type = 'lowpass'; lp.frequency.value = filt;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, f) {
    if (!ac || !enabled()) return;
    const n = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate), d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = n; bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 1.5; g.gain.value = vol;
    s.connect(bp); bp.connect(g); g.connect(ac.destination); s.start();
  }
  function play(k) {
    if (k === 'bark') { tone('sawtooth', 420, 170, 0.18, 0.22, 1600); noise(0.12, 0.15, 900); }
    if (k === 'yip') { tone('sawtooth', 700, 380, 0.12, 0.15, 2200); }
    if (k === 'whine') { tone('sine', 620, 820, 0.25, 0.08); setTimeout(() => tone('sine', 820, 560, 0.35, 0.07), 240); }
    if (k === 'munch') { noise(0.07, 0.25, 1800); }
    if (k === 'yay') { tone('triangle', 660, 990, 0.14, 0.08); setTimeout(() => tone('triangle', 990, 1320, 0.16, 0.07), 110); }
    if (k === 'pop') { tone('sine', 300, 600, 0.08, 0.1); }
    if (k === 'sneeze') { noise(0.16, 0.3, 2600); tone('square', 520, 260, 0.08, 0.04, 1500); }
    if (k === 'yawn') { tone('sine', 380, 260, 0.6, 0.06, 900); setTimeout(() => tone('sine', 300, 420, 0.25, 0.05, 900), 450); }
    if (k === 'shake') { for (let i = 0; i < 6; i++) setTimeout(() => noise(0.05, 0.12, 700 + i * 150), i * 70); }
    if (k === 'find') { [660, 880, 1100, 1320].forEach((f, i) => setTimeout(() => tone('triangle', f, f * 1.01, 0.18, 0.08), i * 110)); }
  }
  return { unlock, play };
}
