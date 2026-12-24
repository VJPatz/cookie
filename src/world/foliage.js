// Trees and shrubs: leafy sprays on alpha cards around soft crown shapes, merged into one mesh.
import * as THREE from '../../vendor/three.module.js';

function sprayTexture(R) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(92,120,58,0)'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 120; i++) {
    const a = R() * 7, r = Math.sqrt(R()) * 104, len = 15 + R() * 13, tone = 0.62 + R() * 0.38;
    g.save(); g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(R() * 7);
    g.fillStyle = `rgb(${178 * tone | 0},${205 * tone | 0},${118 * tone | 0})`;
    g.beginPath(); g.moveTo(-len, 0); g.quadraticCurveTo(0, -len * 0.55, len, 0); g.quadraticCurveTo(0, len * 0.55, -len, 0); g.fill();
    g.strokeStyle = 'rgba(255,255,220,.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-len, 0); g.lineTo(len, 0); g.stroke();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** crowns: [{ x, y, z, r, squash, cards, hue }] */
export function createFoliage(crowns, R, uTime) {
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const n = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
  for (const k of crowns) for (let i = 0; i < k.cards; i++) {
    const y = R() * 2 - 1, a = R() * Math.PI * 2, s = Math.sqrt(1 - y * y), depth = 0.62 + 0.38 * Math.sqrt(R());
    n.set(Math.cos(a) * s, y, Math.sin(a) * s);
    p.set(k.x + n.x * k.r * depth, k.y + n.y * k.r * depth * k.squash, k.z + n.z * k.r * depth);
    if (p.y < 0.05) continue;
    u.set(R() - 0.5, R() - 0.5, R() - 0.5).cross(n).normalize(); v.crossVectors(n, u).addScaledVector(n, (R() - 0.5) * 1.1).normalize();
    const size = (0.24 + R() * 0.2) * Math.min(1.5, 0.5 + k.r), b = pos.length / 3;
    c.setHSL(k.hue + (R() - 0.5) * 0.03, 0.42, (0.2 + 0.24 * depth) * (0.72 + 0.28 * (y * 0.5 + 0.5) + R() * 0.12)); // darker inside and below
    for (const [du, dv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(p.x + (u.x * du + v.x * dv) * size, p.y + (u.y * du + v.y * dv) * size, p.z + (u.z * du + v.z * dv) * size);
      nor.push(n.x, n.y + 0.35, n.z); uv.push((du + 1) / 2, (dv + 1) / 2); col.push(c.r, c.g, c.b);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ map: sprayTexture(R), vertexColors: true, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0, alphaTest: 0.45, alphaToCoverage: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += vec3(sin(uTime * 1.1 + position.x * 2.0 + position.y * 3.0), 0.0, cos(uTime * 0.9 + position.z * 2.0)) * 0.012 * min(position.y, 2.0);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;');
  };
  const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false;
  return mesh;
}
