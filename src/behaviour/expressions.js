// Idle micro-expressions: the little things real dogs do between activities.
const rnd = (a, b) => a + Math.random() * (b - a);

export function updateExpressions({ B, P, save, dt, sound }) {
  const T = B.tgt;
  // ---- micro-expressions: the little things real dogs do between activities
  B.fxT = (B.fxT ?? 3) - dt;
  const calm = !B.petting && B.speed < 0.3 && !['eat', 'trick', 'fetch', 'bring', 'dig'].includes(B.act?.name);
  const asleep = B.act?.name === 'sleep' && P.sleep > 0.6;
  if (!B.fx && B.fxT <= 0 && (calm || asleep)) {
    B.fxT = rnd(3.5, 8);
    const w = asleep ? [['dream', 3], ['sigh', 2]] :
      [['lick', 3], ['pant', 3 + B.pantHeat * 4], ['tilt', 3], ['yawn', save.energy < 0.5 ? 3 : 1], ['sneeze', 0.7], ['shake', 1.2], ['eyebrows', 2.5], ['sniffAir', 1.5]];
    let tot = w.reduce((a, x) => a + x[1], 0), r = Math.random() * tot;
    for (const [k, v] of w) { r -= v; if (r <= 0) { B.fx = { k, u: 0, d: { lick: 0.7, pant: 4.5, tilt: 2, yawn: 2.3, sneeze: 0.9, shake: 1.3, eyebrows: 2.2, sniffAir: 1.8, dream: 2.5, sigh: 1.6 }[k] }; break; } }
    if (B.fx?.k === 'shake') sound('shake');
  }
  if (B.fx) {
    const f = B.fx; f.u += dt; const s = Math.sin(Math.min(1, f.u / f.d) * Math.PI);
    if (f.k === 'lick') { T.lick = s; T.jaw = Math.max(T.jaw, s * 0.25); }
    if (f.k === 'pant') { T.tongue = Math.max(T.tongue, s); T.wagAmp = Math.max(T.wagAmp, 0.5); }
    if (f.k === 'tilt') { T.tilt = Math.sin(f.u * 1.5) > 0 ? 0.5 * s : -0.45 * s; T.brow = s; T.earPerk = Math.max(T.earPerk, s * 0.7); }
    if (f.k === 'yawn') { T.jaw = Math.max(T.jaw, s * 1.15); T.blink = Math.max(T.blink, s * 0.85); T.tongue = Math.max(T.tongue, s * 0.35); B.hpAdd = -s * 0.35; if (f.u > 0.6 && !f.snd) { f.snd = 1; sound('yawn'); } }
    if (f.k === 'sneeze') { B.hpAdd = f.u < 0.5 ? -s * 0.3 : s * 0.45; T.blink = Math.max(T.blink, f.u > 0.4 ? 1 : 0); if (f.u > 0.5 && !f.snd) { f.snd = 1; sound('sneeze'); } }
    if (f.k === 'shake') { T.shake = s; T.blink = Math.max(T.blink, s * 0.6); }
    if (f.k === 'eyebrows') { T.brow = s; B.hpAdd = s * 0.12; }
    if (f.k === 'sniffAir') { B.hpAdd = -s * 0.3; T.earPerk = Math.max(T.earPerk, s * 0.5); B.sniffAir = s; }
    if (f.k === 'dream') { T.wagAmp = 0.25 * s; T.wagFreq = 6; T.paw = Math.abs(Math.sin(f.u * 9)) * 0.25 * s; }
    if (f.k === 'sigh') { B.breathKick = s; }
    if (f.u >= f.d) B.fx = null;
  }
}
