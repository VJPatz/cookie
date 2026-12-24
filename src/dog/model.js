// Cookie's body: loads the skinned asset, dresses it with fur and drives the skeleton
// from a small set of pose amounts (see P) written by the behaviour layer.
import * as THREE from '../../vendor/three.module.js';
import { GLTFLoader } from '../../vendor/jsm/loaders/GLTFLoader.js';
import { JOINT, computePose } from './rig.js';
import { createEyes } from './eyes.js';
import { createUndercoat } from './undercoat.js';
import { createLongCoat } from './longcoat.js';

const { smoothstep, clamp } = THREE.MathUtils;

export async function createDog({ layers = 10, hair = 15000, onProgress } = {}) {
  const gltf = await new GLTFLoader().loadAsync(new URL('../../assets/models/cookie.glb', import.meta.url).href, onProgress);
  const root = new THREE.Group();
  root.add(gltf.scene);
  const bone = {}, skins = [];
  let undercoatSource = null;
  gltf.scene.traverse((o) => {
    if (o.isBone) bone[o.name] = o;
    if (o.isSkinnedMesh) { if (o.geometry.attributes._coat && o.geometry.attributes.color) undercoatSource = o; else skins.push(o); }
  });
  const skin = skins.find((m) => m.material.name === 'skin');
  for (const m of skins) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; }

  // nose, lips and gums are wet; fur is not
  skin.material.map.anisotropy = 8;
  skin.material.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', `
      float wet = 1.0 - smoothstep(0.02, 0.10, diffuseColor.g);
      float roughnessFactor = mix(0.88, 0.38, wet);`);
  };
  const eyes = createEyes([gltf.scene.getObjectByName('eyeL'), gltf.scene.getObjectByName('eyeR')]);

  undercoatSource.visible = false;
  const undercoat = createUndercoat(undercoatSource, layers); undercoatSource.parent.add(undercoat.group);
  const longCoat = createLongCoat(skin, hair); skin.parent.add(longCoat.mesh);

  const P = {
    sit: 0, lie: 0, sleep: 0, phase: 0, walk: 0, stride: 0.2, lift: 0.07,
    headYaw: 0, headPitch: 0, headTilt: 0, jaw: 0, tongue: 0, blink: 0,
    earPerk: 0, earFlop: 0, tailUp: 0.3, wag: 0, breath: 0, bow: 0, lean: 0, eyeX: 0, eyeY: 0, paw: 0, lick: 0, brow: 0, shake: 0,
  };
  const last = new THREE.Vector3(), vel = new THREE.Vector3(), drag = new THREE.Vector3();
  let lastYaw = 0;

  function update(dt, t) {
    const down = smoothstep(P.headPitch, 0.45, 0.85);         // muzzle to the ground: eating, sniffing
    const sleep = P.sleep, shake = Math.sin(t * 34) * P.shake;
    const pose = computePose({ ...P, reach: down });
    const { pelvis, spine, chest, neck, neck2, head, jaw } = bone;

    // trunk
    const sway = Math.sin(P.phase * Math.PI * 2) * P.walk;
    pelvis.position.set(0, pose.pelvis.y, pose.pelvis.z);
    pelvis.rotation.set(pose.pelvisAng, sway * 0.04, P.lean * 0.07 + sway * 0.03 + shake * 0.14);
    spine.rotation.set(pose.spineAng - pose.pelvisAng, -sway * 0.05 + sleep * 0.22, -shake * 0.1);
    chest.rotation.set(pose.chestAng - pose.spineAng, -sway * 0.03 + sleep * 0.2, shake * 0.16);
    const breath = Math.sin(P.breath);
    spine.scale.setScalar(1 + breath * 0.012); chest.scale.setScalar(1 / (1 + breath * 0.012));

    // neck and head share the look direction; chest pitch is cancelled so the gaze stays level
    const level = -pose.chestAng, look = P.headPitch;
    const drop = down * (1 - P.lie) * (1 - P.sit * 0.6);
    neck.rotation.set(level * 0.5 + look * 0.25 + drop * 0.6 + sleep * 0.74, P.headYaw * 0.32 + sleep * 0.25, 0);
    neck2.rotation.set(level * 0.3 + look * 0.25 + drop * 0.3 + sleep * 0.3, P.headYaw * 0.32, shake * 0.12);
    head.rotation.set(level * 0.2 + look * 0.5 - drop * 0.42 - sleep * 0.66, P.headYaw * 0.36 + shake * 0.35, P.headTilt * 0.8 + shake * 0.3);
    const open = Math.max(P.jaw, P.tongue * 0.55, P.lick * 0.5, 0.80 * (1 - sleep)); // merry by default: open, smiling mouth
    jaw.rotation.x = -0.20 + open * 0.42 - 0.13 * (1 - Math.min(1, open * 5));

    jaw.scale.set(0.92, 0.8, 0.9 + P.tongue * 0.06); // a puppy's chin tucks under the lip

    // ears: soft flaps that lag behind the head
    for (const [k, s] of [['L', 1], ['R', -1]]) {
      const swing = Math.sin(P.phase * Math.PI * 4) * 0.1 * P.walk;
      bone['ear' + k].rotation.set(-P.earPerk * 0.22 + swing - down * 0.8, -s * P.earPerk * 0.25, s * (-0.13 + P.earPerk * 0.16 + P.earFlop * 0.3 + Math.abs(shake) * 0.9 + P.brow * 0.06));
      bone['earTip' + k].rotation.set(swing * 1.3, 0, s * (P.earFlop * 0.35 + Math.abs(shake) * 0.6));
    }

    // tail: a travelling wave from the root
    const up = clamp(P.tailUp, -0.4, 1.2);
    for (let i = 0; i < 6; i++) {
      const lag = Math.sin(t * 0.9 + i * 0.7) * 0.03;
      bone['tail' + i].rotation.set((i === 0 ? 0.12 + up * 0.42 - pose.pelvisAng * 0.75 : up * 0.10 + 0.02) + lag * 0.5, P.wag * (i === 0 ? 0.55 : 0.26) + lag + sleep * 0.32, 0);
    }

    // legs: world angles from the solver, made local to each parent
    for (const [side, f, h] of [['L', 'FL', 'BL'], ['R', 'FR', 'BR']]) {
      const F = pose.legs[f], H = pose.legs[h], s = side === 'L' ? 1 : -1;
      const splay = 0.22 * P.sit + 0.3 * P.lie;
      bone['upperF' + side].rotation.set(F.upper - pose.chestAng, 0, 0);
      bone['lowerF' + side].rotation.set(F.lower - F.upper, 0, 0);
      bone['pawF' + side].rotation.set(F.paw - F.lower, 0, 0);
      bone['upperH' + side].rotation.set(H.upper - pose.pelvisAng, 0, s * splay);
      bone['lowerH' + side].rotation.set(H.lower - H.upper, 0, 0);
      bone['hock' + side].rotation.set(H.hock - H.lower, 0, 0);
      bone['pawH' + side].rotation.set(H.paw - H.hock, 0, -s * splay);
    }

    for (const m of skins) { m.morphTargetInfluences[1] = 0.62 * Math.max(P.tongue, 0.42 * (1 - sleep)) * (1 - P.lick) - 0.25 * (1 - Math.min(1, open * 5)); m.morphTargetInfluences[2] = P.lick; }

    eyes.update(clamp(Math.max(P.blink - P.brow * 0.1, down), 0, 1), clamp(0.45 + P.tongue * 0.5 + P.wag * P.wag * 0.3, 0, 1), P.eyeX, P.eyeY);

    // hair trails behind his movement
    if (dt > 0) {
      vel.subVectors(root.position, last).divideScalar(dt); last.copy(root.position);
      vel.applyAxisAngle(THREE.Object3D.DEFAULT_UP, -root.rotation.y);
      const turn = clamp((root.rotation.y - lastYaw) / dt, -6, 6); lastYaw = root.rotation.y;
      drag.set(-vel.x * 0.25 - turn * 0.06 + shake * 1.2, Math.sin(P.phase * Math.PI * 4) * 0.25 * P.walk, -vel.z * 0.3).clampLength(0, 1.1);
      longCoat.uniforms.uSway.value.lerp(drag, 1 - Math.exp(-7 * dt));
    }
    longCoat.uniforms.uTime.value = undercoat.uniforms.uTime.value = t; undercoat.uniforms.uSway.value.copy(longCoat.uniforms.uSway.value);
    root.updateMatrixWorld(true);
  }

  const a = new THREE.Vector3(), b = new THREE.Vector3(), h = new THREE.Vector3(), p1 = new THREE.Vector3();
  return {
    root, P, update, bone, skin, eyes, longCoat, shells: undercoat.shells,
    /** 0..1: thins the undercoat first, then the long coat. */
    setDetail(q) {
      const n = Math.max(3, Math.round(layers * q)), step = layers / n;
      undercoat.shells.forEach((s, i) => { s.visible = Math.floor(i / step) !== Math.floor((i - 1) / step) || i === layers - 1; });
      longCoat.mesh.geometry.setDrawRange(0, Math.floor(longCoat.full * (0.55 + 0.45 * q) / 6) * 6);
    },
    /** Distance along the ray to his body or head, or -1. */
    hit(ray) {
      bone.chest.localToWorld(a.set(0, -0.06, 0.1)); bone.pelvis.localToWorld(b.set(0, -0.04, 0)); bone.head.localToWorld(h.set(0, 0, 0.06));
      if (ray.distanceSqToPoint(h) < 0.14 ** 2) return ray.origin.distanceTo(h);
      return ray.distanceSqToSegment(a, b, p1) < 0.17 ** 2 ? ray.origin.distanceTo(p1) : -1;
    },
    headWorld(v) { return bone.head.localToWorld(v.set(0, 0.08, 0.05)); },
    mouthWorld(v) { return bone.jaw.localToWorld(v.set(0, 0.0, 0.135)); },
  };
}
