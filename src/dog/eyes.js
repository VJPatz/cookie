// Round puppy eyes: glossy ball, dark rim and two soft lids that close to blink or squint with joy.
import * as THREE from '../../vendor/three.module.js';

const R = 0.0175;
const FUR = new THREE.Color(0xc9ab7c);

function eyeball() {
  const g = new THREE.SphereGeometry(R, 40, 30); g.rotateX(Math.PI / 2); // pole forward, so colour rings are clean
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  const pupil = new THREE.Color(0x050302), iris = new THREE.Color(0x1c0f08), edge = new THREE.Color(0x060302), k = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const a = Math.acos(THREE.MathUtils.clamp(p.getZ(i) / R, -1, 1));
    k.copy(pupil).lerp(iris, THREE.MathUtils.smoothstep(a, 0.42, 0.62)).lerp(edge, THREE.MathUtils.smoothstep(a, 0.78, 1.0));
    c.set([k.r, k.g, k.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

export function createEyes(seats) {
  const ballGeo = eyeball();
  const ballMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x140b07, roughness: 0.7 });
  const lidMat = new THREE.MeshStandardMaterial({ color: 0x3a281a, roughness: 1 });
  const shine = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const lidGeo = new THREE.SphereGeometry(R * 1.05, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  const eyes = seats.map((seat, i) => {
    const s = i ? -1 : 1, n = seat.userData.normal;
    const g = new THREE.Group(); seat.add(g);
    // mostly forward-looking, slightly outward, seated a little into the face
    const dir = new THREE.Vector3(n[0] * 0.55, n[1] * 0.3, Math.abs(n[2]) + 0.35).normalize();
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    g.position.set(...n).multiplyScalar(-R * 0.40);
    const ball = new THREE.Mesh(ballGeo, ballMat); g.add(ball);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 0.93, R * 0.12, 10, 40), rimMat); rim.position.z = R * 0.34; g.add(rim);
    for (const [x, y, r] of [[-0.28, 0.42, 0.17]]) { // same side on both eyes, like one light source
      const dot = new THREE.Mesh(new THREE.CircleGeometry(R * r, 20), shine), z = Math.sqrt(1 - x * x - y * y);
      dot.position.set(x, y, z).multiplyScalar(R * 1.012); dot.lookAt(new THREE.Vector3(x, y, z)); dot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(x, y, z)); g.add(dot);
    }
    const tilt = new THREE.Group(); g.add(tilt);
    const upper = new THREE.Mesh(lidGeo, lidMat), lower = new THREE.Mesh(lidGeo, lidMat);
    tilt.add(upper, lower);
    const lash = new THREE.Mesh(new THREE.TorusGeometry(R * 1.05, R * 0.075, 8, 32, Math.PI), rimMat); lash.rotation.x = Math.PI / 2; upper.add(lash);
    // shut: a soft curved lash line lying on the fur
    const shut = new THREE.Mesh(new THREE.TorusGeometry(R * 0.86, R * 0.10, 8, 28, Math.PI * 0.8), rimMat);
    shut.rotation.z = Math.PI * 1.1 - s * 0.12; shut.scale.y = 1; shut.position.set(0, R * 0.45, R * 0.72);
    const seatG = new THREE.Group(); seatG.position.copy(g.position); seatG.quaternion.copy(g.quaternion); seat.add(seatG); seatG.add(shut);
    return { shut, s, tilt, g, ball, rim, upper, lower };
  });
  return {
    /** closed 0..1 shuts the eye; joy 0..1 pushes the lower lid up into a smile. */
    update(closed, joy, x = 0, y = 0) {
      closed = THREE.MathUtils.smoothstep(closed, 0.3, 0.85); // no half-lidded glare
      lidMat.color.set(0x3a281a).lerp(FUR, closed); // dark rim when open, fur when shut
      for (const e of eyes) {
        e.tilt.rotation.z = -e.s * 0.16 * closed; // outer corners relax: content, never cross
        e.upper.visible = e.lower.visible = true;
        e.upper.rotation.x = -0.80 + closed * 1.35;
        e.lower.rotation.x = Math.PI + 0.92 - closed * 0.12 - joy * 0.3 - closed * 0.1;
        const asleep = closed > 0.8; e.g.scale.z = asleep ? 0.1 : 1 - closed * 0.3; e.shut.visible = asleep; // shut: only the lash line shows
        e.ball.rotation.set(-y * 0.2, x * 0.25, 0);
      }
    },
  };
}
