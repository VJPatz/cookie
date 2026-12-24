// Ball throwing and physics.
import * as THREE from '../../vendor/three.module.js';

const clamp = THREE.MathUtils.clamp;

export function createBall({ camera, getWorld, getDog, onThrow }) {
  function throwIt(vx, vy) {
    const b = getWorld().ball;
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
    const power = clamp(vy / 1400, 0.35, 1.3);
    b.pos.copy(camera.position).addScaledVector(fwd, 0.4); b.pos.y = Math.max(0.6, camera.position.y - 0.2);
    b.vel.copy(fwd).multiplyScalar(4.5 * power).addScaledVector(right, clamp(vx / 1400, -0.8, 0.8) * 3).setY(2.6 + 1.6 * power);
    b.state = 'air'; b.mesh.visible = true; b.dropped = false;
    onThrow();
  }
  function update(dt) {
    const b = getWorld().ball;
    if (b.state === 'mouth') { getDog().mouthWorld(b.pos); b.mesh.position.copy(b.pos); return; }
    if (b.state === 'air') {
      b.vel.y -= 9.8 * dt; b.pos.addScaledVector(b.vel, dt);
      if (b.pos.y < 0.045) { b.pos.y = 0.045; if (Math.abs(b.vel.y) > 0.8) { b.vel.y *= -0.55; b.vel.x *= 0.75; b.vel.z *= 0.75; } else { b.vel.y = 0; b.state = 'ground'; } }
      if (Math.abs(b.pos.x) > 4.2) { b.vel.x *= -0.6; b.pos.x = Math.sign(b.pos.x) * 4.2; }
      if (b.pos.z > 3.8 || b.pos.z < -4.2) { b.vel.z *= -0.6; b.pos.z = clamp(b.pos.z, -4.2, 3.8); }
    } else if (b.state === 'ground') {
      b.vel.multiplyScalar(Math.exp(-2.2 * dt)); b.pos.addScaledVector(b.vel.setY(0), dt);
    }
    b.mesh.position.copy(b.pos);
    b.mesh.rotation.x += b.vel.z * dt * 20; b.mesh.rotation.z -= b.vel.x * dt * 20;
  }
  return { throw: throwIt, update };
}
