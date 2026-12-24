// Pure-math rig: spine posture plus leg IK in the sagittal (y, z) plane.
// No Three.js dependency, so it is unit-tested in Node. Units are metres.
// Convention: a limb at angle t points along (y, z) = (-cos t, -sin t), which matches
// THREE's rotation.x = t applied to a limb hanging along -Y.
const K = 0.26; // asset source units -> metres (see tools/build_dog.py)
const at = (y, z) => ({ y: y * K, z: z * K });

/** Bind-pose joints. */
export const JOINT = {
  pelvis: at(1.33, -0.573), spine: at(1.43, -0.143), chest: at(1.43, 0.143),
  shoulder: at(1.19, 0.726), elbow: at(0.689, 0.462), wrist: at(0.254, 0.635),
  hip: at(1.19, -0.617), knee: at(0.752, -0.414), hock: at(0.445, -0.991), ankle: at(0.168, -0.838),
};

const angle = (dy, dz) => Math.atan2(-dz, -dy);
const span = (a, b) => ({ len: Math.hypot(b.y - a.y, b.z - a.z), ang: angle(b.y - a.y, b.z - a.z) });
export const LIMB = {
  upperF: span(JOINT.shoulder, JOINT.elbow), lowerF: span(JOINT.elbow, JOINT.wrist),
  upperH: span(JOINT.hip, JOINT.knee), lowerH: span(JOINT.knee, JOINT.hock), hock: span(JOINT.hock, JOINT.ankle),
};
const along = (p, limb, t) => ({ y: p.y - limb.len * Math.cos(t), z: p.z - limb.len * Math.sin(t) });
const rotate = (o, t, dy, dz) => ({ y: o.y + dy * Math.cos(t) - dz * Math.sin(t), z: o.z + dy * Math.sin(t) + dz * Math.cos(t) });
const mix = (a, b, t) => a + (b - a) * t;
const ease = (s) => s * s * (3 - 2 * s);

/** Two-bone IK. bend +1 folds the middle joint backward (elbow), -1 forward (knee). */
export function solveLimb(root, target, A, B, bend) {
  const dy = target.y - root.y, dz = target.z - root.z;
  const d = Math.min(Math.max(Math.hypot(dy, dz), Math.abs(A.len - B.len) + 1e-3), A.len + B.len - 1e-3);
  const cos = (A.len ** 2 + d * d - B.len ** 2) / (2 * A.len * d);
  const a = angle(dy, dz) + bend * Math.acos(Math.min(1, Math.max(-1, cos)));
  const mid = along(root, A, a);
  const dir = angle(dy, dz);
  const end = { y: root.y - d * Math.cos(dir), z: root.z - d * Math.sin(dir) };
  return { a, b: angle(end.y - mid.y, end.z - mid.z), end };
}

/**
 * Pose amounts are 0..1. Returns world-space rotations about X, relative to the bind pose.
 * `paw` lifts the front right leg; `reach` dips the chest so the muzzle gets to the ground.
 */
export function computePose({ sit = 0, lie = 0, phase = 0, walk = 0, stride = 0.2, lift = 0.07, paw = 0, bow = 0, reach = 0 } = {}) {
  lie = Math.min(lie, 1 - sit);
  const stand = Math.max(0, 1 - sit - lie), gait = walk * stand;
  bow *= stand;
  const bob = Math.cos(phase * Math.PI * 4) * 0.008 * gait;
  const pelvisAng = -0.72 * sit - 0.02 * lie + 0.2 * bow + 0.1 * reach * stand;
  const spineAng = pelvisAng + 0.12 * sit + 0.14 * bow + 0.05 * reach * stand;
  const chestAng = spineAng + 0.12 * sit - 0.04 * lie + 0.1 * bow + 0.05 * reach * stand;
  const pelvis = { y: JOINT.pelvis.y - 0.16 * sit - 0.14 * lie - 0.012 * gait + bob, z: JOINT.pelvis.z };
  const spine = rotate(pelvis, pelvisAng, JOINT.spine.y - JOINT.pelvis.y, JOINT.spine.z - JOINT.pelvis.z);
  const chest = rotate(spine, spineAng, JOINT.chest.y - JOINT.spine.y, JOINT.chest.z - JOINT.spine.z);
  const shoulder = rotate(chest, chestAng, JOINT.shoulder.y - JOINT.chest.y, JOINT.shoulder.z - JOINT.chest.z);
  const hip = rotate(pelvis, pelvisAng, JOINT.hip.y - JOINT.pelvis.y, JOINT.hip.z - JOINT.pelvis.z);

  // trot: diagonal pairs move together
  const step = (offset) => {
    const ph = (phase + offset) % 1, stance = 0.58;
    if (ph < stance) return { z: stride * (0.5 - ph / stance), y: 0, flex: 0 };
    const s = (ph - stance) / (1 - stance);
    return { z: stride * (-0.5 + ease(s)), y: lift * Math.sin(Math.PI * s), flex: Math.sin(Math.PI * Math.min(1, s * 1.25)) };
  };

  const legs = {};
  for (const [name, offset] of [['FL', 0], ['FR', 0.5]]) {
    const g = step(offset), raise = name === 'FR' ? paw : 0;
    const t = {
      y: JOINT.wrist.y + g.y * gait - 0.012 * lie,
      z: stand * (JOINT.wrist.z + 0.1 * bow) + sit * (shoulder.z - 0.012) + lie * (shoulder.z + 0.14) + g.z * gait,
    };
    t.y = mix(t.y, shoulder.y - 0.06, raise); t.z = mix(t.z, shoulder.z + 0.15, raise);
    const r = solveLimb(shoulder, t, LIMB.upperF, LIMB.lowerF, 1);
    legs[name] = { upper: r.a - LIMB.upperF.ang, lower: r.b - LIMB.lowerF.ang, paw: 0.9 * g.flex * gait + raise * 0.35 - 0.04 * lie, end: r.end, target: t };
  }
  for (const [name, offset] of [['BL', 0.5], ['BR', 0]]) {
    const g = step(offset);
    const ankle = {
      y: JOINT.ankle.y + g.y * gait,
      z: mix(JOINT.ankle.z, hip.z + mix(0.11, 0.07, lie / Math.max(1e-3, sit + lie)), Math.min(1, sit + lie)) + g.z * gait,
    };
    const hockAng = mix(LIMB.hock.ang + 0.5 * g.flex * gait + g.z * gait * 0.9, -1.5, Math.min(1, sit + lie));
    const hock = { y: ankle.y + LIMB.hock.len * Math.cos(hockAng), z: ankle.z + LIMB.hock.len * Math.sin(hockAng) };
    const r = solveLimb(hip, hock, LIMB.upperH, LIMB.lowerH, -1);
    const real = along(r.end, LIMB.hock, hockAng);
    legs[name] = { upper: r.a - LIMB.upperH.ang, lower: r.b - LIMB.lowerH.ang, hock: hockAng - LIMB.hock.ang, paw: 0.8 * g.flex * gait, end: real, target: ankle };
  }
  return { pelvis, pelvisAng, spineAng, chestAng, legs };
}
