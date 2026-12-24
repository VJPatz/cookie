// Steering and integration. Cookie only moves while something is actively driving him;
// otherwise he brakes to a complete stop (no sliding while eating, sitting or asleep).
import * as THREE from '../../vendor/three.module.js';

const clamp = THREE.MathUtils.clamp;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

export function createLocomotion(B) {
  function steer(target, vmax, arriveR, dt) {
    const dx = target.x - B.pos.x, dz = target.z - B.pos.z, d = Math.hypot(dx, dz);
    B.driving = true;
    if (d < arriveR) { B.speed = damp(B.speed, 0, 8, dt); return B.speed < 0.08; }
    const want = Math.atan2(dx, dz), diff = angDiff(B.yaw, want);
    B.yaw += clamp(diff, -3.4 * dt, 3.4 * dt);
    const align = Math.max(0, Math.cos(diff));
    const v = vmax * (align > 0.35 ? align : 0) * clamp(d / 0.6, 0.35, 1);
    B.speed = damp(B.speed, v, 4, dt);
    return false;
  }
  function turnTo(point, dt) {
    const want = Math.atan2(point.x - B.pos.x, point.z - B.pos.z), diff = angDiff(B.yaw, want);
    B.yaw += clamp(diff, -3 * dt, 3 * dt);
    return Math.abs(diff) < 0.15;
  }

  /** Call once per frame after the activity has run. */
  function integrate(dt) {
    if (!B.driving) B.speed = damp(B.speed, 0, 12, dt);
    if (!B.driving && B.speed < 0.04) B.speed = 0;
    B.pos.x = clamp(B.pos.x + Math.sin(B.yaw) * B.speed * dt, -4, 4);
    B.pos.z = clamp(B.pos.z + Math.cos(B.yaw) * B.speed * dt, -4, 3.5);
  }

  return { steer, turnTo, integrate };
}
