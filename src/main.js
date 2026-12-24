// Entry point: builds the scene, wires modules together and runs the frame loop.
import * as THREE from '../vendor/three.module.js';
import { OrbitControls } from '../vendor/jsm/OrbitControls.js';
import { pickQuality } from './config.js';
import { loadSave, persist as store, reset } from './core/save.js';
import { createAudio } from './core/audio.js';
import { createDog } from './dog/model.js';
import { createWorld, skyState } from './world/world.js';
import { createDirt } from './world/dirt.js';
import { createBrain } from './behaviour/brain.js';
import { rollTreasure } from './behaviour/treasures.js';
import { createBall } from './game/ball.js';
import { createPointer } from './game/pointer.js';
import { createHud, $ } from './ui/hud.js';
import { createPwa } from './pwa/pwa.js';
import { sharePhoto } from './pwa/photo.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const setLoad = (p, t) => { $('#lp').style.width = p + '%'; if (t) $('#lt').textContent = t; };

const { save, firstRun, hoursAway } = loadSave();
const persist = () => store(save);
addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => document.hidden && persist());

const Q = pickQuality(save.quality);
const canvas = $('#gl');
// opaque drawing buffer: soft hair edges must not blend with the page behind the canvas
const context = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' });
if (!context) throw new Error('This browser has no WebGL 2');
const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true });
renderer.setPixelRatio(Q.dpr);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 120);
camera.position.set(1.4, 1.05, 2.6);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enablePan: false, enableDamping: true, dampingFactor: 0.08, minDistance: 1.7, maxDistance: 5, maxPolarAngle: 1.42, minPolarAngle: 0.35, rotateSpeed: 0.7 });
controls.target.set(0, 0.35, 0);

let world, dog, brain;
let started = false, bedLock = false, foodLeft = 0, elapsed = 0;
const audio = createAudio(() => save.sound);
const hud = createHud({ save, camera, audio, getDog: () => dog, getBrain: () => brain });
const dirt = createDirt(scene);

/* ------------------------------------------------------------------ callbacks from the behaviour layer */
const hooks = {
  think: hud.think,
  sound: audio.play,
  journal: hud.toast,
  foodLeft: () => foodLeft,
  setFood: (f) => { foodLeft = f; world.setFood(f); },
  fillBowl: () => {},
  emptyBowl: () => { foodLeft = 0; world.setFood(0); },
  bond: (n) => { const lv = hud.level(); save.bond += n; if (hud.level() > lv) { hud.toast(`⭐ Bond level ${hud.level()}!`); hud.hearts(6); } },
  dropBall: () => {
    const b = world.ball;
    dog.mouthWorld(b.pos); b.pos.y = 0.045;
    b.vel.set(rnd(-0.3, 0.3), 1.2, rnd(-0.3, 0.3)).add(new THREE.Vector3(Math.sin(brain.B.yaw), 0, Math.cos(brain.B.yaw)).multiplyScalar(0.8));
    b.state = 'air'; b.dropped = true;
  },
  trickResult: () => { hud.hearts(3); audio.play('yay'); hud.refreshTricks(); },
  forcedSleep: () => bedLock,
  dirt: () => { if (Math.random() < 0.35) dirt.spawn(dog.mouthWorld(new THREE.Vector3()), brain.B.yaw); },
};

/* ------------------------------------------------------------------ ball and touch */
const ball = createBall({
  camera, getWorld: () => world, getDog: () => dog,
  onThrow: () => { audio.play('pop'); brain.throwBall(); save.likes.play += 0.5; },
});
let lastPoke = performance.now(), lastInvite = performance.now(), digStarted = false;
const poke = () => { lastPoke = performance.now(); };
document.addEventListener('pointerdown', poke, true);
const pointer = createPointer({
  canvas, camera, controls, audio,
  getWorld: () => world, getDog: () => dog, getBrain: () => brain,
  onPoke: poke, think: hud.think, hearts: hud.hearts, fx: hud.fx, throwBall: ball.throw,
});

/* ------------------------------------------------------------------ buttons */
$('#bFeed').onclick = () => { audio.unlock(); if (brain.isSleeping()) brain.wake(); brain.feed(); audio.play('pop'); hud.hint('Kibble’s in the bowl'); };
$('#bBall').onclick = () => {
  audio.unlock();
  if (world.ball.state === 'mouth' || world.ball.state === 'air') { hud.hint('He’s on it!'); return; }
  if (brain.isSleeping()) { bedLock = false; brain.wake(); }
  ball.throw(rnd(-500, 500), rnd(1100, 1700));
  if (!save.seenFlick) { save.seenFlick = 1; setTimeout(() => hud.hint('Tip: you can also flick the ball on the grass to throw it', 3500), 2500); }
};
$('#bTricks').onclick = () => { audio.unlock(); hud.refreshTricks(); hud.openSheet('#sTricks'); };
$('#bBed').onclick = () => {
  audio.unlock();
  if (brain.isSleeping()) { bedLock = false; brain.wake(); } else { bedLock = true; brain.sleep(); hud.hint('Off to bed. Goodnight!'); }
};
$('#bHub').onclick = $('#who').onclick = () => { hud.refreshHub(); hud.openSheet('#sHub'); };
$('#saveName').onclick = () => { const v = $('#inName').value.trim().slice(0, 14); if (v) { save.name = v; persist(); hud.refreshHub(); hud.refreshHUD(); hud.toast(`Hi ${v}! 🐶`); } };
$('#swSound').onclick = () => { save.sound = !save.sound; $('#swSound').classList.toggle('on', save.sound); audio.unlock(); audio.play('yip'); };
$('#selQ').onchange = (e) => { save.quality = e.target.value; persist(); location.reload(); };
$('#reset').onclick = () => { if (confirm('Start over with a new puppy? All progress will be lost.')) { removeEventListener('pagehide', persist); started = false; reset(); location.reload(); } };
$('#iGo').onclick = () => {
  audio.unlock();
  if (firstRun) { const v = $('#iName').value.trim().slice(0, 14); if (v) save.name = v; save.journal.unshift({ t: Date.now(), msg: `${save.name} came home 🏡` }); }
  $('#intro').style.display = 'none'; started = true; persist();
  brain.welcome(hoursAway);
  pwa.onStart(); runShortcut();
  setTimeout(() => hud.hint('Drag to look around · tap grass to call · stroke him to pet', 4500), 1200);
};

/* ------------------------------------------------------------------ phone and PWA */
const pwa = createPwa({ hud, save, persist });
$('#bPhoto').onclick = async () => {
  audio.unlock(); audio.play('pop');
  if (!brain.busy()) { brain.B.excite = 1; hud.think('📸', 1.2); }
  $('#flash').classList.remove('go'); void $('#flash').offsetWidth; $('#flash').classList.add('go');
  renderer.render(scene, camera); // the drawing buffer is only readable right after a draw
  const how = await sharePhoto(canvas, save.name);
  if (how === 'saved') hud.toast('Photo saved 📸');
};
/** Home-screen shortcuts open the app with ?do=feed and friends. */
function runShortcut() {
  const go = { feed: '#bFeed', fetch: '#bBall', tricks: '#bTricks' }[new URLSearchParams(location.search).get('do')];
  if (go) setTimeout(() => $(go).click(), 900);
}

/* ------------------------------------------------------------------ daily dig and idle invitations */
function engagement() {
  if (!started || document.querySelector('.sheet.show')) return;
  const now = performance.now(), today = new Date().toDateString();
  if (!digStarted && save.lastDig !== today && elapsed > 18 && !brain.busy()) {
    const found = () => {
      const t = rollTreasure(save.treasures);
      save.treasures = [...(save.treasures || []), t.id]; save.lastDig = today;
      audio.play('find'); hud.hearts(6); hud.toast(`${t.icon} ${save.name} dug up a ${t.name}! (${t.rarity})`);
      save.journal.unshift({ t: Date.now(), msg: `Dug up a ${t.name} ${t.icon}` }); persist();
    };
    if (brain.dig(found)) { digStarted = true; hud.hint(`${save.name} smells something…`); }
    return;
  }
  if (now - lastPoke > 30000 && now - lastInvite > 45000 && !brain.busy() && brain.invite()) lastInvite = now;
}

/* ------------------------------------------------------------------ frame loop */
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 48 : 36; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);

let last = performance.now(), hudT = 0, skyT = 0, saveT = 0, perfAcc = 0, perfN = 0;
const camFwd = new THREE.Vector3(), focus = new THREE.Vector3(), offset = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; elapsed += dt;
  camera.getWorldDirection(camFwd);
  brain.update(started ? dt : dt * 0.3, elapsed, camera.position, camFwd, pointer.lookTarget(dt));
  dog.update(dt, elapsed);
  ball.update(dt);
  focus.set(brain.B.pos.x, innerWidth < innerHeight ? 0.24 : 0.32, brain.B.pos.z);
  controls.target.lerp(focus, 1 - Math.exp(-2.2 * dt));
  followDog(dt);
  controls.update();
  world.camPos = camera.position; world.update(dt, elapsed, focus);
  if ((skyT -= dt) <= 0) { skyT = 30; world.applySky(skyState()); }
  renderer.render(scene, camera);

  hud.bubble(dt);
  dirt.update(dt);
  if ((hudT -= dt) <= 0) { hudT = 0.5; hud.refreshHUD(); engagement(); }
  if (started) pwa.badge(save.hunger > 0.7 || save.social < 0.25);
  if ((saveT -= dt) <= 0) { saveT = 5; if (started) persist(); }
  if (save.quality === 'auto' && raw < 0.5) adapt(raw); // long gaps are tab switches, not slowness
}

/** Walks the camera along when he runs off, and steps back when he comes too close. */
function followDog(dt) {
  offset.subVectors(camera.position, focus).setY(0);
  const d = offset.length(), far = brain.B.speed > 0.2 ? 3.1 : 4.6, near = 1.9;
  const want = d > far ? far : d < near ? near : d;
  if (want !== d && d > 0.01) camera.position.addScaledVector(offset, ((want - d) / d) * (1 - Math.exp(-1.6 * dt)));
}

/** If the phone cannot hold ~40fps, thin the coat first, then lower the resolution. */
let detail = 1;
function adapt(dt) {
  perfAcc += dt; perfN++;
  if (perfN < 90) return;
  if (perfN / perfAcc < 40) {
    if (detail > 0.4) { detail -= 0.2; dog.setDetail(detail); }
    else if (renderer.getPixelRatio() > 1) { renderer.setPixelRatio(Math.max(1, renderer.getPixelRatio() - 0.25)); resize(); }
  }
  perfAcc = 0; perfN = 0;
}

async function boot() {
  setLoad(10, 'Planting the grass…'); await nextFrame();
  world = createWorld(renderer, scene, Q);
  setLoad(30, 'Brushing Cookie’s coat…'); await nextFrame();
  dog = await createDog({ layers: Q.layers, hair: Q.hair, onProgress: (e) => e.total && setLoad(30 + 40 * Math.min(1, e.loaded / e.total)) });
  scene.add(dog.root);
  brain = createBrain(dog, world, save, hooks);
  dog.update(0.1, 0);
  world.applySky(skyState());
  setLoad(75, 'Warming up the shaders…'); await nextFrame();
  resize();
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  setLoad(100, 'Ready!'); await nextFrame();
  $('#load').style.opacity = 0; setTimeout(() => $('#load').remove(), 500);
  $('#intro').style.display = 'flex';
  if (!firstRun) {
    $('#iTitle').textContent = hoursAway > 3 ? `${save.name} missed you` : `${save.name} is waiting`;
    $('#iText').textContent = save.streak > 1 ? `🔥 ${save.streak}-day streak. Tap to say hi.` : 'Tap to say hi.';
    $('#iName').style.display = 'none'; $('#iGo').textContent = 'Say hi 🐾';
  }
  requestAnimationFrame(frame);
}

boot().catch((e) => { $('#lt').textContent = 'Could not start: ' + e.message; throw e; });

// Hook for automated checks.
window.__dbg = { save, camera, ball, controls, get brain() { return brain; }, get dog() { return dog; }, get world() { return world; } };
