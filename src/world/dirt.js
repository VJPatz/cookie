// Soil thrown up while digging.
import * as THREE from '../../vendor/three.module.js';

const rnd = (a, b) => a + Math.random() * (b - a);

export function createDirt(scene) {
  // dirt particles while digging
  const dirtGeo = new THREE.DodecahedronGeometry(0.012, 0), dirtMat = new THREE.MeshStandardMaterial({ color: 0x5a3d22, roughness: 1 });
  const dirt = [];
  function spawn(mouth, yaw) {
    const p = mouth.clone(); p.y = 0.03;
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(dirtGeo, dirtMat); m.position.copy(p).add(new THREE.Vector3(rnd(-0.05, 0.05), 0, rnd(-0.05, 0.05)));
      const back = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      m.userData = { v: back.multiplyScalar(rnd(0.6, 1.4)).add(new THREE.Vector3(rnd(-0.3, 0.3), rnd(0.8, 1.6), rnd(-0.3, 0.3))), life: 1.2 };
      m.scale.setScalar(rnd(0.6, 1.6)); scene.add(m); dirt.push(m);
    }
  }
  function update(dt) {
    for (let i = dirt.length - 1; i >= 0; i--) {
      const m = dirt[i], u = m.userData; u.life -= dt; u.v.y -= 6 * dt; m.position.addScaledVector(u.v, dt);
      if (m.position.y < 0.01) { m.position.y = 0.01; u.v.set(0, 0, 0); }
      if (u.life <= 0) { scene.remove(m); dirt.splice(i, 1); }
    }
  }
  return { spawn, update };
}
