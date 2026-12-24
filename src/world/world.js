import * as THREE from '../../vendor/three.module.js';
import { createFoliage } from './foliage.js';

const rnd = (a, b) => a + Math.random() * (b - a);
function srand(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

/** time of day model: real clock -> sky colours, sun direction & intensity */
export function skyState(date = new Date()) {
  const fh = new URLSearchParams(location.search).get('hour'); if (fh != null) { date = new Date(); date.setHours(+fh, 0); }
  const h = date.getHours() + date.getMinutes() / 60;
  // sun elevation: peaks at 13:00, below horizon ~ 19:30 - 6:30
  const el = Math.sin(((h - 7) / 12.5) * Math.PI);           // -1..1
  const day = THREE.MathUtils.clamp(el * 1.6 + 0.15, 0, 1);  // 0 night .. 1 day
  const dusk = THREE.MathUtils.clamp(1 - Math.abs(el) * 3.2, 0, 1) * (el > -0.35 ? 1 : 0);
  const az = ((h - 7) / 12.5) * Math.PI;
  return { h, el, day, dusk, az };
}

export function createWorld(renderer, scene, quality) {
  const R = srand(42);
  const W = {};

  // ---------------- sky dome
  const skyU = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, night: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top, mid, bot, sunCol, sunDir; uniform float night; varying vec3 vD;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
      void main(){
        float y = vD.y;
        vec3 c = y > 0.0 ? mix(mid, top, pow(clamp(y,0.0,1.0), 0.55)) : mix(mid, bot, clamp(-y*4.0,0.0,1.0));
        float s = max(dot(vD, normalize(sunDir)), 0.0);
        c += sunCol * (pow(s, 900.0) * 3.0 + pow(s, 12.0) * 0.35 + pow(s, 3.0) * 0.12);
        if (night > 0.0 && y > 0.0) { vec3 q = floor(vD * 260.0); float st = step(0.9965, h(q)); c += vec3(st) * night * (0.6 + 0.4 * h(q+1.0)); }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -10; scene.add(sky);

  // ---------------- soft sky reflections (wet nose, eyes, tag)
  {
    const probe = new THREE.Scene();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(5, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide,
      vertexShader: 'varying vec3 v; void main() { v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 v; void main() { vec3 c = mix(vec3(.16, .22, .08), vec3(.62, .78, .95), smoothstep(-.08, .12, v.y)); c += vec3(2.4, 2.2, 1.9) * smoothstep(.9, .97, dot(normalize(v), normalize(vec3(-.4, .7, .6)))); gl_FragColor = vec4(c, 1.0); }' }));
    probe.add(dome);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(probe, 0.02).texture; scene.environmentIntensity = 0.3;
    pmrem.dispose(); dome.geometry.dispose(); dome.material.dispose();
  }

  // ---------------- lights
  const hemi = new THREE.HemisphereLight(0xdfefff, 0x5c4a2e, 1.0); scene.add(hemi);
  const fill = new THREE.DirectionalLight(0xfff2e0, 0.6); scene.add(fill, fill.target); W.fill = fill;
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.5);
  sun.castShadow = true;
  const sm = quality.shadow;
  sun.shadow.mapSize.set(sm, sm);
  Object.assign(sun.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: 0.5, far: 14 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sun.shadow.radius = 5;
  scene.add(sun, sun.target);
  scene.fog = new THREE.Fog(0xcfe3f2, 9, 30);

  // ---------------- ground (procedural grass texture)
  const gc = document.createElement('canvas'); gc.width = gc.height = 512;
  const g = gc.getContext('2d');
  g.fillStyle = '#5f8a3a'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const x = R() * 512, y = R() * 512, l = 3 + R() * 7;
    const v = R();
    g.strokeStyle = `rgba(${70 + v * 60 | 0},${110 + v * 70 | 0},${35 + v * 30 | 0},${0.35 + R() * 0.4})`;
    g.lineWidth = 1 + R(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 3, y - l); g.stroke();
  }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(110,90,50,${0.05 + R() * 0.08})`; g.beginPath(); g.ellipse(R() * 512, R() * 512, 20 + R() * 50, 15 + R() * 30, R() * 3, 0, 7); g.fill(); }
  const gtex = new THREE.CanvasTexture(gc); gtex.wrapS = gtex.wrapT = THREE.RepeatWrapping; gtex.repeat.set(14, 14); gtex.colorSpace = THREE.SRGBColorSpace; gtex.anisotropy = 8;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshStandardMaterial({ map: gtex, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  W.ground = ground;

  // ---------------- swaying grass tufts (instanced, wind in vertex shader)
  const windU = { uTime: { value: 0 } };
  const bladeGeo = new THREE.PlaneGeometry(0.008, 0.075, 1, 3); bladeGeo.translate(0, 0.0375, 0);
  { const p = bladeGeo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y / 0.08)); } }
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x86b04a, side: THREE.DoubleSide, roughness: 0.9 });
  bladeMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = windU.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 ip = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
        float k = position.y / 0.075; k *= k;
        transformed.x += sin(uTime * 1.7 + ip.x * 1.3 + ip.z * 0.7) * 0.02 * k;
        transformed.z += cos(uTime * 1.3 + ip.z * 1.1) * 0.02 * k;`);
  };
  const NB = quality.grass;
  const blades = new THREE.InstancedMesh(bladeGeo, bladeMat, NB);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  const col = new THREE.Color();
  for (let i = 0; i < NB; i++) {
    const a = R() * Math.PI * 2, r = Math.pow(R(), 0.62) * 8; // denser where he plays
    pos.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    if (Math.hypot(pos.x + 1.6, pos.z + 1.2) < 0.72) pos.y = -1; // none through his bed
    e.set((R() - 0.5) * 0.35, R() * Math.PI, (R() - 0.5) * 0.35); q.setFromEuler(e);
    const s = 0.6 + R() * 0.9; sc.set(s, s * (0.7 + R() * 0.7), s);
    m4.compose(pos, q, sc); blades.setMatrixAt(i, m4);
    col.setHSL(0.22 + R() * 0.06, 0.45 + R() * 0.2, 0.38 + R() * 0.18); blades.setColorAt(i, col);
  }
  blades.receiveShadow = true; scene.add(blades);

  // flowers
  const fGeo = new THREE.SphereGeometry(0.012, 8, 6);
  const fMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  const NF = 140, flowers = new THREE.InstancedMesh(fGeo, fMat, NF);
  const fcols = [0xffffff, 0xffd1dc, 0xfff0a0, 0xcfe0ff, 0xffb37a];
  for (let i = 0; i < NF; i++) {
    const a = R() * Math.PI * 2, r = 2.6 + Math.sqrt(R()) * 6;
    m4.compose(pos.set(Math.cos(a) * r, 0.05 + R() * 0.04, Math.sin(a) * r), q.identity(), sc.setScalar(0.8 + R() * 0.8));
    flowers.setMatrixAt(i, m4); flowers.setColorAt(i, col.set(fcols[i % fcols.length]));
  }
  scene.add(flowers);

  // ---------------- trees and shrubs
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x5d4a3a, roughness: 1 });
  const crowns = [];
  const trees = [[-5, -6, 1.3], [4.5, -7.5, 1.6], [7.5, -2, 1.1], [-8, -1, 1.4], [-3, -10, 1.8], [9, -9, 1.9], [-10, -7, 1.6], [0.5, -12, 2]];
  for (const [x, z, s] of trees) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * s, 0.17 * s, 2 * s, 10), barkMat); trunk.position.set(x, s, z); trunk.castShadow = true; scene.add(trunk);
    for (let i = 0; i < 5; i++) crowns.push({ x: x + (R() - 0.5) * 1.3 * s, y: (2.1 + R() * 0.9) * s, z: z + (R() - 0.5) * 1.3 * s, r: (0.65 + R() * 0.35) * s, squash: 0.8, cards: 95, hue: 0.235 + R() * 0.035 });
  }
  for (let i = 0; i < 22; i++) {
    const a = -Math.PI * (0.03 + 0.94 * (i / 21)), d = 5.2 + R() * 3.8, r = 0.35 + R() * 0.35;
    crowns.push({ x: Math.cos(a) * d, y: r * 0.55, z: Math.sin(a) * d, r, squash: 0.75, cards: 70, hue: 0.225 + R() * 0.05 });
  }
  scene.add(createFoliage(crowns, R, windU.uTime));

  // ---------------- dog bed (cushion) near the "home" corner
  const bed = new THREE.Group(); bed.position.set(-1.6, 0, -1.2); bed.scale.set(1.45, 0.75, 1.45); // low rim so he stays visible
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.11, 14, 36), new THREE.MeshStandardMaterial({ color: 0x8c8274, roughness: 1 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.1; rim.scale.set(1.15, 1, 1); rim.castShadow = true; rim.receiveShadow = true; bed.add(rim);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.08, 36), new THREE.MeshStandardMaterial({ color: 0xc9bda8, roughness: 1 }));
  pad.position.y = 0.05; pad.scale.set(1.15, 1, 1); pad.receiveShadow = true; bed.add(pad);
  scene.add(bed); W.bed = bed;
  // lantern next to the bed: warm light at night
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.2, 10), new THREE.MeshStandardMaterial({ color: 0x2d2a28, roughness: 0.5, metalness: 0.6 }));
  post.position.set(-2.35, 0.6, -1.5); post.castShadow = true; scene.add(post);
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffb860, emissiveIntensity: 1 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), bulbMat); bulb.position.set(-2.35, 1.25, -1.5); scene.add(bulb);
  const lamp = new THREE.PointLight(0xffb866, 0, 9, 1.2); lamp.position.copy(bulb.position); scene.add(lamp);

  // ---------------- food bowl
  const bowl = new THREE.Group(); bowl.position.set(1.3, 0, -0.9);
  const bowlBody = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.07, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide }));
  bowlBody.position.y = 0.035; bowlBody.castShadow = true; bowl.add(bowlBody);
  const bowlBase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.01, 32), bowlBody.material); bowlBase.position.y = 0.005; bowl.add(bowlBase);
  const kibble = new THREE.Group(); bowl.add(kibble);
  const kMat = new THREE.MeshStandardMaterial({ color: 0x8a5526, roughness: 0.8 });
  const kGeo = new THREE.DodecahedronGeometry(0.014, 0);
  for (let i = 0; i < 40; i++) { const k = new THREE.Mesh(kGeo, kMat); const a = R() * 7, r = Math.sqrt(R()) * 0.1; k.position.set(Math.cos(a) * r, 0.02 + R() * 0.035, Math.sin(a) * r); k.rotation.set(R() * 3, R() * 3, 0); kibble.add(k); }
  scene.add(bowl); W.bowl = bowl;
  W.setFood = (f) => { kibble.children.forEach((k, i) => k.visible = i / kibble.children.length < f); };
  W.setFood(0);

  // ---------------- ball
  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.045, 24, 16), new THREE.MeshStandardMaterial({ color: 0xc8e63c, roughness: 0.75 }));
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.003, 6, 40), new THREE.MeshStandardMaterial({ color: 0xffffff }));
  seam.rotation.x = 0.6; ballMesh.add(seam);
  ballMesh.castShadow = true; ballMesh.visible = false; scene.add(ballMesh);
  W.ball = { mesh: ballMesh, pos: new THREE.Vector3(), vel: new THREE.Vector3(), state: 'none' /* none|air|ground|mouth */ };

  // ---------------- butterflies / fireflies
  const flyGeo = new THREE.CircleGeometry(0.017, 12); flyGeo.scale(1, 0.75, 1);
  const flyMat = new THREE.MeshBasicMaterial({ color: 0xffb02e, side: THREE.DoubleSide });
  const flies = [];
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Group(); const w1 = new THREE.Mesh(flyGeo, flyMat); w1.position.x = 0.03; const w2 = w1.clone(); w2.position.x = -0.03; f.add(w1, w2);
    f.userData = { ph: rnd(0, 10), c: new THREE.Vector3(rnd(-3, 3), 0.6, rnd(-3, 2)), w1, w2 };
    scene.add(f); flies.push(f);
  }
  W.flies = flies;
  const ffGeo = new THREE.BufferGeometry(); const NFF = 50; const ffp = new Float32Array(NFF * 3);
  for (let i = 0; i < NFF; i++) { ffp[i * 3] = rnd(-6, 6); ffp[i * 3 + 1] = rnd(0.2, 1.6); ffp[i * 3 + 2] = rnd(-6, 4); }
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffp, 3));
  const fireflies = new THREE.Points(ffGeo, new THREE.PointsMaterial({ color: 0xfff3a0, size: 0.05, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(fireflies);

  // ---------------- time of day application
  const C = (h) => new THREE.Color(h);
  W.applySky = (st) => {
    const { day, dusk, az, el } = st;
    const nightTop = C(0x1a2350), nightMid = C(0x3a4a7a), dayTop = C(0x5aa3e6), dayMid = C(0xcfe6f5), duskMid = C(0xffa86b), duskTop = C(0x6a6fb0);
    skyU.top.value.copy(nightTop).lerp(dayTop, day).lerp(duskTop, dusk * 0.5);
    skyU.mid.value.copy(nightMid).lerp(dayMid, day).lerp(duskMid, dusk * 0.7);
    skyU.bot.value.copy(skyU.mid.value).multiplyScalar(0.8);
    skyU.night.value = 1 - day;
    const dir = new THREE.Vector3(Math.cos(az) * 0.7, Math.max(0.12, el) + (day < 0.05 ? 0.6 : 0), -Math.sin(az) * 0.3 - 0.5).normalize();
    if (day < 0.05) dir.set(-0.4, 0.8, 0.45).normalize(); // moon
    skyU.sunDir.value.copy(dir);
    skyU.sunCol.value.copy(day > 0.05 ? C(0xfff0c8).lerp(C(0xff8a3d), dusk) : C(0x8899cc)).multiplyScalar(day > 0.05 ? 1 : 0.4);
    W.sunDir = dir;
    sun.color.copy(day > 0.05 ? C(0xfff0d6).lerp(C(0xffa060), dusk) : C(0x8fa4e0));
    sun.intensity = day > 0.05 ? 1.2 + 1.8 * day : 1.5;
    hemi.intensity = 1.0 + 0.25 * day;
    hemi.color.copy(C(0x9aa8d8).lerp(C(0xdfefff), day)); hemi.groundColor.copy(C(0x4a4236).lerp(C(0x5c4a2e), day));
    scene.fog.color.copy(skyU.mid.value);
    renderer.toneMappingExposure = 1.15 + 0.05 * day; fill.intensity = 1.25 - 0.25 * day;
    lamp.intensity = (1 - day) * 6; bulbMat.emissiveIntensity = 0.2 + (1 - day) * 3;
    fireflies.material.opacity = (1 - day) * 0.9;
    flyMat.visible = day > 0.3;
    W.isNight = day < 0.25; scene.environmentIntensity = 0.12 + 0.2 * day;
  };

  W.update = (dt, t, focus) => {
    windU.uTime.value = t;
    sun.position.copy(focus).addScaledVector(W.sunDir || new THREE.Vector3(0, 1, 0), 6);
    sun.target.position.copy(focus);
    if (W.camPos) { fill.position.copy(W.camPos).add(new THREE.Vector3(0, 0.6, 0)); fill.target.position.copy(focus); }
    for (const f of flies) {
      const u = f.userData; u.ph += dt;
      if (u.chased) { u.c.x += Math.sin(u.ph * 0.7) * dt * 1.5; u.c.z += Math.cos(u.ph * 0.5) * dt * 1.5; }
      f.position.set(u.c.x + Math.sin(u.ph * 0.6) * 1.2, u.c.y + Math.sin(u.ph * 1.7) * 0.25 + 0.15, u.c.z + Math.cos(u.ph * 0.45) * 1.2);
      const flap = Math.sin(u.ph * 22) * 0.9; u.w1.rotation.y = flap; u.w2.rotation.y = -flap;
      f.rotation.y = u.ph * 0.6;
      u.c.x = THREE.MathUtils.clamp(u.c.x, -4, 4); u.c.z = THREE.MathUtils.clamp(u.c.z, -4, 3);
    }
    const p = fireflies.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { p.setY(i, p.getY(i) + Math.sin(t * 0.8 + i) * dt * 0.05); }
    p.needsUpdate = true;
  };
  return W;
}
