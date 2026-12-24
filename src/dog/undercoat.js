// Dense puppy fluff: concentric shells of the skin. Each fragment asks "is there still a hair here
// at this height?", with hairs gathered into soft tufts the way real puppy fur separates.
import * as THREE from '../../vendor/three.module.js';

export function createUndercoat(source, layers) {
  const group = new THREE.Group(), shells = [];
  const time = { value: 0 }, sway = { value: new THREE.Vector3() };
  for (let i = 0; i <= layers; i++) {
    const h = i / layers;
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: 0 });
    material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uH: { value: h }, uTime: time, uSway: sway });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 _coat; uniform float uH, uTime; uniform vec3 uSway; varying vec3 vRoot; varying float vLen;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vRoot = position; vLen = _coat.w * 0.16;
          vec3 lay = normalize(_coat.xyz + vec3(1e-5));
          // hair leaves the skin steeply, then bends along the coat
          transformed += (normal * (0.80 * uH - 0.18 * uH * uH) + lay * (0.18 * uH + 0.50 * uH * uH)) * vLen;`)
        .replace('#include <skinning_vertex>', `#include <skinning_vertex>
          transformed += uH * uH * vLen * (uSway * 0.7 + vec3(0.0, -0.22, 0.0) + 0.05 * vec3(sin(uTime * 1.6 + position.z * 9.0), 0.0, cos(uTime * 1.2 + position.y * 9.0)));`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uH; varying vec3 vRoot; varying float vLen;
          vec3 hash3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
          const mat3 TURN = mat3(.8, .36, -.48, -.6, .48, -.64, 0., .8, .6);
          float soft(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
            float a = mix(mix(hash3(i).x, hash3(i + vec3(1,0,0)).x, f.x), mix(hash3(i + vec3(0,1,0)).x, hash3(i + vec3(1,1,0)).x, f.x), f.y);
            float b = mix(mix(hash3(i + vec3(0,0,1)).x, hash3(i + vec3(1,0,1)).x, f.x), mix(hash3(i + vec3(0,1,1)).x, hash3(i + vec3(1,1,1)).x, f.x), f.y);
            return mix(a, b, f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vLen < 0.0012) discard;
          vec3 p = TURN * vRoot;
          float tuft = soft(p * 95.0), wide = soft(p * 26.0);
          // hairs drift sideways as they rise, so tufts lean into each other
          vec3 bendy = vec3(soft(p * 60.0 + 7.0), soft(p * 60.0 + 19.0), soft(p * 60.0 + 31.0)) - 0.5;
          vec3 q = (p + bendy * uH * vLen * 0.55) * 820.0;
          vec3 r = hash3(floor(q)); float d = length(fract(q) - (0.35 + r * 0.3));
          float tall = 0.42 + 0.38 * r.y + 0.30 * (tuft - 0.4);       // each hair has its own height
          float left = 1.0 - uH / tall;
          if (uH > 0.0 && (left < 0.0 || d > 0.30 + 0.42 * sqrt(left))) discard;
          float depth = mix(0.42, 1.10, smoothstep(0.0, 0.8, uH));     // shade between the hairs
          diffuseColor.rgb *= vec3(1.10, 1.03, 0.95) * depth * (0.90 + r.z * 0.20) * (0.94 + wide * 0.12);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 0.97, 0.86), (1.0 - uH) * 0.6);`)
        .replace('#include <normal_fragment_begin>', `
          vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;`)
        .replace('#include <opaque_fragment>', `
          // light bleeds through fine hair at the outline
          float edge = 1.0 - max(0.0, dot(normal, normalize(vViewPosition)));
          outgoingLight += diffuseColor.rgb * (0.06 + 0.45 * edge * edge) * smoothstep(0.2, 1.0, uH);
          #include <opaque_fragment>`);
    };
    const mesh = new THREE.SkinnedMesh(source.geometry, material);
    mesh.bind(source.skeleton, source.bindMatrix);
    mesh.frustumCulled = false; mesh.receiveShadow = true;
    group.add(mesh); shells.push(mesh);
  }
  return { group, shells, uniforms: { uTime: time, uSway: sway } };
}
