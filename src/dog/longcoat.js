// Long coat: thousands of curved hair cards rooted on the skin and combed along the coat map.
// Length, direction and colour come from the asset, so feathering falls where it does on the breed:
// chest, belly, backs of the legs, ears and tail. One draw call.
import * as THREE from '../../vendor/three.module.js';

const SEG = 4, VARIANTS = 4;

/** Alpha atlas of tapered hair locks, painted once on a canvas. */
function lockTexture(rand) {
  const W = 512, H = 256, cw = W / VARIANTS;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.lineCap = 'round';
  for (let v = 0; v < VARIANTS; v++) {
    g.save(); g.beginPath(); g.rect(v * cw, 0, cw, H); g.clip();
    for (let i = 0; i < 13; i++) {
      const x0 = v * cw + cw * (0.12 + rand() * 0.76), len = H * (0.5 + rand() * 0.48);
      const pull = (v * cw + cw / 2 - x0) * (0.25 + rand() * 0.5), wave = (rand() - 0.5) * 16;
      const l = 190 + rand() * 65, w0 = 2.2 + rand() * 1.8;
      let px = x0, py = 0;
      for (let s = 1; s <= 12; s++) { // tapering strand
        const u = s / 12, x = x0 + pull * u * u + Math.sin(u * 4 + v) * wave * u, y = len * u;
        g.strokeStyle = `rgb(${l},${l},${l})`; g.lineWidth = w0 * (1 - u * 0.8);
        g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke(); px = x; py = y;
      }
    }
    g.restore();
  }
  // bleed colour under the transparent pixels so mipmaps do not get dark fringes
  const d = g.getImageData(0, 0, W, H);
  for (let i = 0; i < d.data.length; i += 4) if (d.data[i + 3] < 250) { const a = d.data[i + 3]; d.data[i] = d.data[i + 1] = d.data[i + 2] = a > 20 ? d.data[i] : 200; }
  const t = new THREE.DataTexture(new Uint8Array(d.data.buffer), W, H, THREE.RGBAFormat);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const seeded = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

export function createLongCoat(skin, count) {
  const rand = seeded(90210);
  const src = skin.geometry, at = src.attributes;
  const tri = src.index.array, T = tri.length / 3;
  const A = new THREE.Vector3(), Bv = new THREE.Vector3(), Cv = new THREE.Vector3(), P = new THREE.Vector3(), N = new THREE.Vector3(), D = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Vector3(), F = new THREE.Vector3();

  // area-weighted pick, denser where the coat is longer
  const cdf = new Float32Array(T); let sum = 0;
  for (let i = 0; i < T; i++) {
    const [a, b, c] = [tri[i * 3], tri[i * 3 + 1], tri[i * 3 + 2]];
    const len = Math.min(at._coat.getW(a), at._coat.getW(b), at._coat.getW(c)) * 0.16;
    if (len > 0.009) {
      A.fromBufferAttribute(at.position, a); Bv.fromBufferAttribute(at.position, b).sub(A); Cv.fromBufferAttribute(at.position, c).sub(A);
      sum += Bv.cross(Cv).length() * (0.7 + len * 9);
    }
    cdf[i] = sum;
  }
  const pick = () => { const r = rand() * sum; let lo = 0, hi = T - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cdf[m] < r) lo = m + 1; else hi = m; } return lo; };

  const V = count * (SEG + 1) * 2;
  const pos = new Float32Array(V * 3), nor = new Float32Array(V * 3), col = new Float32Array(V * 3), uv = new Float32Array(V * 2), tip = new Float32Array(V * 2), si = new Uint8Array(V * 4), sw = new Uint8Array(V * 4);
  const idx = new Uint32Array(count * SEG * 6);
  let v = 0, n = 0;
  for (let k = 0; k < count; k++) {
    const t = pick(), ids = [tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2]];
    let r1 = rand(), r2 = rand(); if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2; }
    const b = [1 - r1 - r2, r1, r2];
    P.set(0, 0, 0); N.set(0, 0, 0); D.set(0, 0, 0); let len = 0, cr = 0, cg = 0, cb = 0;
    ids.forEach((id, i) => {
      P.addScaledVector(Q.fromBufferAttribute(at.position, id), b[i]); N.addScaledVector(Q.fromBufferAttribute(at.normal, id), b[i]);
      D.add(Q.set(at._coat.getX(id), at._coat.getY(id), at._coat.getZ(id)).multiplyScalar(b[i])); len += at._coat.getW(id) * 0.16 * b[i];
      cr += at._furcolor.getX(id) * b[i]; cg += at._furcolor.getY(id) * b[i]; cb += at._furcolor.getZ(id) * b[i];
    });
    N.normalize(); D.addScaledVector(N, -D.dot(N)).normalize();
    S.crossVectors(N, D).normalize();
    D.addScaledVector(S, (rand() - 0.5) * 0.5).normalize(); S.crossVectors(N, D).normalize(); // locks never lie perfectly parallel
    const feather = THREE.MathUtils.smoothstep(len, 0.04, 0.11);
    const L = len * (0.85 + rand() * 0.65), wide = (0.011 + len * 0.12) * (0.75 + rand() * 0.5);
    const root = ids[b.indexOf(Math.max(...b))];
    const shade = 0.88 + rand() * 0.24, pale = 0, variant = (rand() * VARIANTS) | 0, flip = rand() < 0.5;
    const curl = (rand() - 0.5) * 0.5, base = v;
    P.addScaledVector(N, -0.002);
    F.copy(D).multiplyScalar(0.45).addScaledVector(N, 0.75 + rand() * 0.35).normalize();
    for (let s = 0; s <= SEG; s++) {
      const u = s / SEG, w = wide * (0.8 + 0.35 * Math.sin(u * Math.PI)) * 0.5;
      const glow = (0.62 + 0.5 * Math.sqrt(u)) * shade;
      for (const e of [-1, 1]) {
        pos.set([P.x + S.x * w * e, P.y + S.y * w * e, P.z + S.z * w * e], v * 3);
        Q.copy(N).addScaledVector(S, e * 0.35).addScaledVector(D, 0.15).normalize(); nor.set([Q.x, Q.y, Q.z], v * 3);
        col.set([(cr + (0.95 - cr) * pale) * glow, (cg + (0.80 - cg) * pale) * glow, (cb + (0.58 - cb) * pale) * glow], v * 3);
        uv.set([(variant + (flip ? (1 - e) : (1 + e)) / 2 * 0.96 + 0.02) / VARIANTS, 0.01 + u * 0.98], v * 2);
        tip.set([u * L, k % 97 / 97], v * 2);
        for (let j = 0; j < 4; j++) { si[v * 4 + j] = at.skinIndex.array[root * at.skinIndex.itemSize + j]; sw[v * 4 + j] = at.skinWeight.array[root * at.skinWeight.itemSize + j]; }
        v++;
      }
      P.addScaledVector(F, L / SEG);
      F.addScaledVector(D, 0.26).addScaledVector(S, curl * Math.sin(u * 5) * 0.35); F.y -= 0.16 * feather; F.normalize();
      if (s < SEG) { const a = base + s * 2; idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], n); n += 6; }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('tip', new THREE.BufferAttribute(tip, 2));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));

  const uniforms = { uTime: { value: 0 }, uSway: { value: new THREE.Vector3() } };
  const material = new THREE.MeshStandardMaterial({ map: lockTexture(rand), vertexColors: true, roughness: 1, envMapIntensity: 0, side: THREE.DoubleSide, alphaTest: 0.22, alphaToCoverage: true });
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 tip; uniform float uTime; uniform vec3 uSway;')
      // breeze plus drag from his own movement, strongest at the tips
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        float bend = tip.x * tip.x * 22.0;
        transformed += bend * (uSway + vec3(sin(uTime * 1.7 + tip.y * 6.0 + position.z * 8.0), 0.0, cos(uTime * 1.3 + tip.y * 5.0)) * 0.10);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', `
      vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;
      // both sides are lit like the skin below; locks seen from behind catch light instead of going black
      vec3 toEye = normalize(vViewPosition); float facing = dot(normal, toEye);
      normal = normalize(normal + toEye * max(0.0, 0.2 - facing) + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz * 0.25);`);
  };
  const mesh = new THREE.SkinnedMesh(geo, material);
  mesh.bind(skin.skeleton, skin.bindMatrix);
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
  return { mesh, uniforms, full: idx.length };
}
