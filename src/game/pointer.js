// Touch and mouse: stroke to pet, tap grass to call, flick the ball to throw.
import * as THREE from '../../vendor/three.module.js';

const clamp = THREE.MathUtils.clamp;

export function createPointer({ canvas, camera, controls, getWorld, getDog, getBrain, audio, onPoke, think, hearts, fx, throwBall }) {
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let down = null, finger = null, fingerT = 0, lastVib = 0, petAcc = 0, throwMode = false;
  function setRay(x, y) { ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); }
  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    setRay(e.clientX, e.clientY);
    const onDog = getDog().hit(ray.ray) > 0; onPoke();
    const b0 = getWorld().ball; if (b0.state === 'ground' && b0.mesh.visible && ray.ray.distanceSqToPoint(b0.pos) < 0.12 * 0.12) throwMode = true;
    down = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), onDog, moved: 0, hist: [[e.clientX, e.clientY, performance.now()]] };
    if (throwMode || (onDog && !getBrain().isSleeping())) { controls.enabled = false; }
    if (onDog && !throwMode && !getBrain().isSleeping()) getBrain().pet(true);
  }, { capture: true });
  canvas.addEventListener('pointermove', (e) => {
    setRay(e.clientX, e.clientY);
    const p = new THREE.Vector3(); if (ray.ray.intersectPlane(groundPlane, p)) { finger = p.setY(0.4); fingerT = 1.5; }
    if (!down) return;
    const step = Math.hypot(e.clientX - down.x, e.clientY - down.y); down.moved += step; down.x = e.clientX; down.y = e.clientY;
    down.hist.push([e.clientX, e.clientY, performance.now()]); if (down.hist.length > 6) down.hist.shift();
    if (down.onDog && !throwMode && !getBrain().isSleeping()) {
      petAcc += step;
      if (petAcc > 60) { petAcc = 0; getBrain().petStroke(); if (Math.random() < 0.5) fx(e.clientX, e.clientY - 18, Math.random() < 0.5 ? '💛' : '✨'); }
      const t = performance.now(); if (navigator.vibrate && t - lastVib > 200) { lastVib = t; navigator.vibrate(10); }
    }
  });
  function endPointer(e) {
    if (!down) return;
    const dt = (performance.now() - down.t) / 1000, tap = down.moved < 10 && dt < 0.35;
    if (throwMode && !tap) {
      const h = down.hist, a = h[0], b = h[h.length - 1], tt = Math.max(0.016, (b[2] - a[2]) / 1000);
      const vx = (b[0] - a[0]) / tt, vy = (b[1] - a[1]) / tt;
      if (-vy > 250) throwBall(vx, -vy);
      throwMode = false;
    } else if (tap) {
      if (down.onDog) { if (getBrain().isSleeping()) { think('💤', 1.5); } else { getBrain().petStroke(); hearts(2); audio.play('yip'); getBrain().B.excite = 1; } }
      else if (!throwMode) {
        setRay(down.x0, down.y0); const p = new THREE.Vector3();
        if (ray.ray.intersectPlane(groundPlane, p) && p.length() < 6) { getBrain().callTo(new THREE.Vector3(clamp(p.x, -3.8, 3.8), 0, clamp(p.z, -3.8, 3.4))); fx(down.x0, down.y0, '🐾'); }
      }
    }
    getBrain().pet(false); controls.enabled = true; down = null;
  }
  canvas.addEventListener('pointerup', endPointer); canvas.addEventListener('pointercancel', endPointer);
  return {
    /** Ground point under the finger, or null when the dog should not look at it. */
    lookTarget(dt) { fingerT -= dt; if (fingerT <= 0 || down?.onDog || throwMode) return null; return finger; },
  };
}
