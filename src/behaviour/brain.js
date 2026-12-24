// Behaviour: needs -> utility AI -> activities -> pose targets for the rig.
import * as THREE from '../../vendor/three.module.js';
import { TRICKS, DEFAULT_SAVE } from './defaults.js';
import { createLocomotion, angDiff } from './locomotion.js';
import { updateExpressions } from './expressions.js';

export { TRICKS, DEFAULT_SAVE };

const clamp = THREE.MathUtils.clamp;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];

/** How far from the camera he settles when he comes to you, in metres. */
const CLOSE = 2.5;
/** Distance from his centre to where the muzzle lands, in metres. */
const REACH = { bowl: 0.37, ball: 0.46 };

export function createBrain(dog, world, save, hooks) {
  const P = dog.P;
  const B = {
    pos: new THREE.Vector3(0.2, 0, 0.3), yaw: 0.4, speed: 0, phase: 0,
    act: null, queue: [],
    look: null, lookW: 0, attention: 0,
    tgt: { sit: 0, lie: 0, sleep: 0, bow: 0, paw: 0, jaw: 0, tongue: 0, earPerk: 0, tailUp: 0.3, wagAmp: 0.25, wagFreq: 2, lean: 0, blink: 0, tilt: 0 },
    wagPh: 0, blinkT: 0, blinkAt: 2, pantHeat: 0, excite: 0, petting: 0, barkT: 0, idleT: 0,
    cam: new THREE.Vector3(), camFwd: new THREE.Vector3(),
  };

  const log = (msg) => { save.journal.unshift({ t: Date.now(), msg }); save.journal.length = Math.min(save.journal.length, 60); hooks.journal?.(msg); };
  const think = (s, d) => hooks.think?.(s, d);
  const sound = (k) => hooks.sound?.(k);

  // ------------------------------------------------------------- activities
  // each activity: {name, enter(), tick(dt) -> true when finished, exit()}
  function moveTo(target, speed, arriveR = 0.25) {
    return { name: 'move', target: target.clone(), speed, arriveR,
      tick(dt) { return steer(this.target, this.speed, this.arriveR, dt); } };
  }
  const { steer, turnTo, integrate } = createLocomotion(B);
  const front = (dist = 1.1) => new THREE.Vector3(B.cam.x, 0, B.cam.z).add(new THREE.Vector3(-B.camFwd.x, 0, -B.camFwd.z).normalize().multiplyScalar(-dist)).setY(0);
  // a spot in front of the camera, inside the yard
  function spotNearCamera(dist = 1.3) { const p = new THREE.Vector3(B.cam.x, 0, B.cam.z); const f = new THREE.Vector3(B.camFwd.x, 0, B.camFwd.z).normalize(); p.addScaledVector(f, dist); p.x = clamp(p.x, -3.5, 3.5); p.z = clamp(p.z, -3.5, 3); return p; }

  function seq(name, steps) {
    // steps: array of activity objects or functions returning one
    let i = 0, cur = null;
    return { name, steps,
      tick(dt) {
        if (!cur) { if (i >= steps.length) return true; cur = typeof steps[i] === 'function' ? steps[i]() : steps[i]; i++; cur?.enter?.(); if (!cur) return false; }
        if (cur.tick(dt)) { cur.exit?.(); cur = null; }
        return false;
      },
      exit() { cur?.exit?.(); } };
  }
  function hold(sec, pose = {}, opts = {}) {
    return { name: 'hold', t: 0, enter() { this.t = 0; }, tick(dt) { this.t += dt; Object.assign(B.tgt, pose); opts.each?.(dt, this.t); return this.t > sec; } };
  }
  const once = (fn) => ({ tick() { fn(); return true; } });

  // ------------------------------------------------------------- high level behaviours
  const A = {
    wander() { const p = new THREE.Vector3(rnd(-3, 3), 0, rnd(-3, 2.5)); return seq('wander', [moveTo(p, rnd(0.45, 0.7)), hold(rnd(1, 3), {})]); },
    sniff() { const p = B.pos.clone().add(new THREE.Vector3(rnd(-1.5, 1.5), 0, rnd(-1.5, 1.5))); p.x = clamp(p.x, -3.5, 3.5); p.z = clamp(p.z, -3.5, 3);
      return seq('sniff', [moveTo(p, 0.3), hold(rnd(2, 4), { headDown: 1 }, { each: (dt, t) => { B.sniff = 1; } }), once(() => { B.sniff = 0; })]); },
    sitAround() { return seq('sit', [hold(rnd(5, 10), { sit: 1, wagAmp: 0.6, wagFreq: 4 })]); },
    lieAround() { return seq('lie', [hold(rnd(7, 14), { lie: 1, wagAmp: 0.4, wagFreq: 3 })]); },
    sleep() {
      const bed = world.bed.position.clone();
      return { ...seq('sleep', [moveTo(bed.clone().add(new THREE.Vector3(0, 0, -0.12)), 0.6, 0.12), { tick(dt) { return turnTo(B.cam, dt); } }, once(() => { think('💤', 3); log(`${save.name} curled up in bed`); }),
        hold(1e9, { lie: 1, sleep: 1, blink: 1, wagAmp: 0, tailUp: -0.4 }, { each: (dt) => { save.energy = clamp(save.energy + dt * 0.012, 0, 1); if (save.energy > 0.97 && !hooks.forcedSleep?.()) B.wakeUp = true; } })]), name: 'sleep', interruptible: false };
    },
    greet() { return seq('greet', [moveTo(spotNearCamera(CLOSE), 1.4, 0.3), { tick(dt) { return turnTo(B.cam, dt); } }, once(() => { sound('bark'); think('❤️'); B.excite = 1; }), hold(3, { sit: 1, wagAmp: 0.9, wagFreq: 7, earPerk: 0.6, jaw: 0.5, tongue: 0.7 })]); },
    beg() { return seq('beg', [moveTo(spotNearCamera(CLOSE), 0.8, 0.3), { tick(dt) { return turnTo(B.cam, dt); } }, once(() => { think('🍖', 3); sound('whine'); }), hold(4, { sit: 1, earPerk: 0.4, tilt: 0.3, wagAmp: 0.4 })]); },
    zoomies() {
      const pts = []; const c = new THREE.Vector3(rnd(-1, 1), 0, rnd(-1.5, 0.5));
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + rnd(-0.3, 0.3); pts.push(c.clone().add(new THREE.Vector3(Math.cos(a) * 1.6, 0, Math.sin(a) * 1.3))); }
      return seq('zoomies', [once(() => { think('⚡'); sound('yip'); }), ...pts.map((p) => moveTo(p, 2.1, 0.45)), hold(1.2, { bow: 1, earPerk: 1, wagAmp: 1, wagFreq: 8, jaw: 0.6, tongue: 0.9 })]);
    },
    chaseFly() {
      const f = pick(world.flies); if (!f || !f.material && !f.visible) return A.wander();
      f.userData.chased = true; let t = 0;
      return seq('chase', [{ tick(dt) { t += dt; B.look = f.position; B.lookW = 1; const done = steer(new THREE.Vector3(f.position.x, 0, f.position.z), 1.5, 0.3, dt); return t > 5 || done; } },
        once(() => { f.userData.chased = false; }), hold(1.5, { bow: 1, earPerk: 1, wagAmp: 0.9, jaw: 0.4 })]);
    },
    eat() {
      const bowl = world.bowl.position;
      return { ...seq('eat', [() => { const away = new THREE.Vector3(bowl.x - B.cam.x, 0, bowl.z - B.cam.z).normalize(); return moveTo(bowl.clone().addScaledVector(away, REACH.bowl), 1.0, 0.05); }, { tick(dt) { return turnTo(bowl, dt); } },
        hold(5, { headDown: 1, jaw: 0.2, wagAmp: 0.6, wagFreq: 5 }, { each: (dt, t) => {
          B.chew = t; const f = clamp(1 - t / 5, 0, 1) * hooks.foodLeft(); hooks.setFood(f);
          save.hunger = clamp(save.hunger - dt * 0.13, 0, 1); if ((t * 3 | 0) !== ((t - dt) * 3 | 0)) sound('munch'); } }),
        once(() => { hooks.setFood(0); hooks.emptyBowl(); B.chew = 0; save.meals++; save.fun = clamp(save.fun + 0.05, 0, 1); hooks.bond(4); think('😋'); log(`${save.name} finished dinner`); }),
        hold(2, { sit: 1, jaw: 0.4, tongue: 0.5 })]), name: 'eat', interruptible: false };
    },
    fetch() {
      const ball = world.ball;
      let t = 0;
      return { name: 'fetch', interruptible: false, ...seq('fetch', [
        once(() => { B.excite = 1; sound('yip'); }),
        { tick(dt) { t += dt; B.look = ball.pos; B.lookW = 1;
            if (ball.state === 'air') { steer(new THREE.Vector3(ball.pos.x + ball.vel.x * 0.3, 0, ball.pos.z + ball.vel.z * 0.3), 2.2, 0.2, dt); return false; }
            const mouth = new THREE.Vector3(B.pos.x + Math.sin(B.yaw) * REACH.ball, 0, B.pos.z + Math.cos(B.yaw) * REACH.ball);
            if (mouth.distanceTo(ball.pos) < 0.5) B.tgt.headDown = 1;
            if (mouth.distanceTo(new THREE.Vector3(ball.pos.x, 0, ball.pos.z)) < 0.2) { ball.state = 'mouth'; sound('munch'); return true; }
            steer(new THREE.Vector3(ball.pos.x - Math.sin(B.yaw) * REACH.ball, 0, ball.pos.z - Math.cos(B.yaw) * REACH.ball), 2.2, 0.08, dt);
            return t > 15; } },
        () => moveTo(spotNearCamera(CLOSE), 1.5, 0.3),
        { tick(dt) { return turnTo(B.cam, dt); } },
        once(() => { if (ball.state === 'mouth') { hooks.dropBall(); save.fetches++; save.fun = clamp(save.fun + 0.15, 0, 1); hooks.bond(3); save.likes.play += 1; think('🎾?'); if (save.fetches === 1 || save.fetches % 10 === 0) log(`${save.name} has fetched ${save.fetches} time${save.fetches > 1 ? 's' : ''}`); } }),
        hold(2.5, { sit: 1, wagAmp: 1, wagFreq: 8, earPerk: 0.8, jaw: 0.6, tongue: 0.8 }),
      ]) };
    },
    bringBall() { // autonomous: he brings you the ball to ask for a game
      const ball = world.ball; if (ball.state !== 'ground') return null;
      const a = A.fetch(); a.name = 'bring'; think('🎾', 2); return a;
    },
    invite() {
      if (world.ball.state === 'ground') return A.bringBall();
      return seq('invite', [moveTo(spotNearCamera(CLOSE), 1.6, 0.3), { tick(dt) { return turnTo(B.cam, dt); } },
        once(() => { sound('bark'); think(pick(['🎾?', 'play? 🥺', '👀', 'boop?'])); B.excite = 1; }),
        hold(1.4, { bow: 1, earPerk: 1, wagAmp: 1, wagFreq: 9, tongue: 1, tailUp: 1 }),
        hold(2.5, { sit: 1, wagAmp: 0.8, brow: 1, tilt: 0.3, tongue: 0.6 })]);
    },
    dig(onFind) {
      const p = new THREE.Vector3(rnd(-2.5, 2.5), 0, rnd(-2.5, 0.5));
      return { name: 'dig', interruptible: false, ...seq('dig', [
        once(() => { think('👃', 1.5); }),
        moveTo(p, 0.4, 0.15),
        hold(2, { headDown: 1, earPerk: 0.6 }, { each: () => { B.sniff = 1; } }),
        once(() => { B.sniff = 0; think('!!', 1); sound('yip'); B.excite = 1; }),
        hold(3.2, { headDown: 1, bow: 0.5, wagAmp: 1, wagFreq: 9 }, { each: (dt, tt) => { B.tgt.paw = 0.35 + 0.35 * Math.sin(tt * 16); hooks.dirt?.(); } }),
        once(() => { onFind?.(); }),
        () => moveTo(spotNearCamera(CLOSE), 1.3, 0.3), { tick(dt) { return turnTo(B.cam, dt); } },
        hold(3, { sit: 1, wagAmp: 1, wagFreq: 9, tongue: 0.8, earPerk: 0.8 }),
      ]) };
    },
    come(point) { return seq('come', [moveTo(point, 1.2, 0.2), { tick(dt) { return turnTo(B.cam, dt); } }, hold(rnd(2, 4), { sit: Math.random() < 0.6 ? 1 : 0, wagAmp: 0.6 })]); },
  };

  function trickAct(name) {
    const m = save.tricks[name] ?? 0;
    const steps = [() => moveTo(spotNearCamera(CLOSE), 1.0, 0.5), { tick(dt) { return turnTo(B.cam, dt); } }, hold(0.35, { earPerk: 0.8, tilt: 0.2 })];
    {
      // every trick is always performed; practice only raises mastery
      const P1 = { sit: hold(2.4, { sit: 1, earPerk: 0.6 }), down: hold(2.6, { lie: 1, earPerk: 0.4 }), paw: hold(2.4, { sit: 1, paw: 1, tilt: 0.2 }),
        speak: hold(1.8, { sit: 1, earPerk: 0.9 }, { each: (dt, t) => { if (t > 0.2 && !B._s1) { B._s1 = 1; sound('bark'); B.barkT = 0.3; } if (t > 0.75 && !B._s2) { B._s2 = 1; sound('bark'); B.barkT = 0.3; } } }),
        spin: { t: 0, y0: 0, enter() { this.t = 0; this.y0 = B.yaw; }, tick(dt) { this.t += dt; B.yaw = this.y0 + Math.min(1, this.t / 1.4) * Math.PI * 2; B.spinWalk = this.t < 1.4 ? 1 : 0; return this.t > 1.7; } },
        bow: hold(2, { bow: 1, earPerk: 1, wagAmp: 1, wagFreq: 8, tailUp: 1 }) }[name];
      B._s1 = B._s2 = 0;
      steps.push(P1, once(() => {
        const before = m; const after = clamp(m + 0.12 * (1 - m) + 0.03, 0, 1); save.tricks[name] = after;
        if (before < 0.5 && after >= 0.5) log(`${save.name} learned “${TRICKS[name].label}”!`);
        if (before < 0.9 && after >= 0.9) log(`${save.name} mastered “${TRICKS[name].label}” 🏆`);
        hooks.trickResult(name, true); hooks.bond(3); save.fun = clamp(save.fun + 0.06, 0, 1);
      }), hold(1.4, { sit: 1, wagAmp: 1, wagFreq: 8, jaw: 0.5, tongue: 0.7, earPerk: 0.5 }));
    }
    return { name: 'trick', interruptible: false, ...seq('trick', steps) };
  }

  // ------------------------------------------------------------- utility AI
  function choose() {
    const night = world.isNight, ball = world.ball;
    const c = [];
    const add = (w, fn) => { if (w > 0) c.push([w, fn]); };
    add(save.energy < 0.2 ? 8 : night ? 2.5 : save.energy < 0.4 ? 0.6 : 0, A.sleep);
    add(save.hunger > 0.75 ? (hooks.foodLeft() > 0.05 ? 0 : 5) : 0, A.beg);
    add(save.social < 0.35 ? 2.5 : 0.5, A.greet);
    add(ball.state === 'ground' && save.energy > 0.35 && !night ? 1.2 * (1 - save.fun) * save.likes.play / (save.likes.play + 3) * 4 : 0, A.bringBall);
    add(save.energy > 0.55 && save.fun > 0.5 && !night ? 0.6 : 0, A.zoomies);
    add(!night && world.flies.length && save.energy > 0.4 ? 0.7 : 0, A.chaseFly);
    add(1.6, A.wander); add(1.4, A.sniff); add(1.6, A.sitAround); add(save.energy < 0.6 ? 1.6 : 0.8, A.lieAround);
    const tot = c.reduce((s, x) => s + x[0], 0); let r = Math.random() * tot;
    for (const [w, fn] of c) { r -= w; if (r <= 0) { const a = fn(); if (a) return a; } }
    return A.wander();
  }

  function start(a, force = false) {
    if (!a) return;
    if (B.act && !force && B.act.interruptible === false) { B.queue.push(a); return; }
    B.act?.exit?.(); B.act = a; a.enter?.();
  }

  // ------------------------------------------------------------- public commands
  const api = {
    B,
    feed() { hooks.setFood(1); hooks.fillBowl(); think('🍖'); B.act = null; start(A.eat(), true); },
    throwBall() { B.act = null; start(A.fetch(), true); },
    pet(on) { B.petting = on ? 1 : 0; if (on) { save.social = clamp(save.social + 0.02, 0, 1); } },
    petStroke() { save.pets++; save.social = clamp(save.social + 0.03, 0, 1); save.fun = clamp(save.fun + 0.01, 0, 1); save.likes.pet += 0.05; hooks.bond(0.5); },
    trick(name) { if (B.act?.name === 'sleep') api.wake(); B.act = null; start(trickAct(name), true); },
    sleep() { B.act = null; start(A.sleep(), true); },
    wake() { if (B.act?.name === 'sleep') { B.act = null; B.wakeUp = false; think('🥱'); sound('yip'); start(A.greet(), true); } },
    callTo(p) { if (B.act?.name === 'sleep') return api.wake(); B.act = null; start(A.come(p), true); },
    isSleeping: () => B.act?.name === 'sleep',
    invite() { if (B.act?.interruptible === false || B.act?.name === 'sleep') return false; B.act = null; start(A.invite(), true); return true; },
    dig(onFind) { if (B.act?.interruptible === false || B.act?.name === 'sleep') return false; B.act = null; start(A.dig(onFind), true); return true; },
    busy: () => B.act?.interruptible === false || B.act?.name === 'sleep',
    activity: () => B.act?.name || 'idle',
    welcome(hoursAway) { B.act = null; start(A.greet(), true); if (hoursAway > 3) think('I missed you! 🧡', 3); },
  };

  // ------------------------------------------------------------- per frame
  api.update = (dt, t, cam, camFwd, finger) => {
    B.cam.copy(cam); B.camFwd.copy(camFwd);
    // reset targets to neutral each frame; activities overwrite
    Object.assign(B.tgt, { sit: 0, lie: 0, sleep: 0, bow: 0, paw: 0, jaw: 0, tongue: 0, earPerk: 0, tailUp: 0.25 + save.fun * 0.25, wagAmp: 0.45 + save.social * 0.3, wagFreq: 3.4, lean: 0, blink: 0, tilt: 0, headDown: 0, lick: 0, brow: 0, shake: 0 });
    B.hpAdd = 0;
    B.look = null; B.lookW = 0; B.spinWalk = 0; B.driving = false;

    if (B.wakeUp) { B.wakeUp = false; api.wake(); }
    if (!B.act) { B.act = B.queue.shift() || choose(); B.act.enter?.(); }
    if (B.petting && B.act?.interruptible !== false && B.act?.name !== 'pet') { B.act = hold(1e9, {}); B.act.name = 'pet'; }
    if (!B.petting && B.act?.name === 'pet') B.act = null;
    if (B.act) { if (B.act.tick(dt)) { B.act.exit?.(); B.act = null; } }
    if (world.ball.state === 'mouth' && !['fetch', 'bring'].includes(B.act?.name)) hooks.dropBall();

    if (B.petting) Object.assign(B.tgt, { lean: 1, blink: 0.75, wagAmp: 1, wagFreq: 8, jaw: 0.25, tongue: 0.3, sit: B.tgt.lie ? 0 : 1 });
    if (B.act?.name === 'move' || B.speed > 0.05) { /* moving */ }

    // ---- needs over time (slowly; offline decay handled on load)
    const moving = B.speed > 0.6;
    save.hunger = clamp(save.hunger + dt / (3600 * 5), 0, 1);
    if (B.act?.name !== 'sleep') save.energy = clamp(save.energy - dt * (moving ? 1 / 900 : 1 / 7200), 0, 1);
    save.fun = clamp(save.fun - dt / (3600 * 2.5), 0, 1);
    save.social = clamp(save.social - dt / (3600 * 3), 0, 1);

    // ---- locomotion integrate
    integrate(dt);
    const vn = clamp(B.speed / 2, 0, 1);
    const freq = 1.8 + vn * 2.4; // quick little puppy steps
    const walking = B.speed > 0.06 || B.spinWalk;
    if (walking) B.phase = (B.phase + dt * (B.spinWalk ? 2.4 : freq)) % 1;
    B.pantHeat = clamp(B.pantHeat + dt * (vn > 0.6 ? 0.25 : -0.05), 0, 1);

    // ---- look target
    if (!B.look) {
      if (finger) { B.look = finger; B.lookW = 1; }
      else if (B.act?.name !== 'sleep' && B.speed < 0.3) { B.look = B.cam; B.lookW = 0.55 + save.social * 0.4; }
    }
    let hy = 0, hp = 0;
    if (B.look) {
      const head = new THREE.Vector3(B.pos.x + Math.sin(B.yaw) * 0.4, 0.52 - P.lie * 0.16, B.pos.z + Math.cos(B.yaw) * 0.4);
      const d = new THREE.Vector3().subVectors(B.look, head);
      hy = clamp(angDiff(B.yaw, Math.atan2(d.x, d.z)), -1.1, 1.1) * B.lookW;
      hp = clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.6, 0.7) * B.lookW;
    }
    if (B.tgt.headDown) { hy *= 0.2; hp = 0.9 + (B.chew ? Math.sin(t * 9) * 0.05 : 0) + (B.sniff ? Math.sin(t * 6) * 0.08 : 0); }
    if (B.speed > 0.8 && !B.tgt.headDown) { hy *= 0.3; hp = 0.15; }

    updateExpressions({ B, P, save, dt, sound });
    const T = B.tgt;
    hp += B.hpAdd;

    // ---- write rig params (damped)
    P.sit = damp(P.sit, T.sit, 4, dt); P.lie = damp(P.lie, T.lie, 2.8, dt); P.sleep = damp(P.sleep, T.sleep, 1.5, dt);
    P.bow = damp(P.bow, T.bow, 6, dt); P.paw = damp(P.paw, T.paw, 6, dt); P.lean = damp(P.lean, T.lean, 4, dt);
    P.walk = damp(P.walk, walking ? 1 : 0, 8, dt); P.phase = B.phase;
    P.stride = B.spinWalk ? 0.08 : clamp(B.speed * 0.62 / freq, 0.05, 0.25); P.lift = 0.045 + 0.04 * vn;
    P.headYaw = damp(P.headYaw, hy, 6, dt); P.headPitch = damp(P.headPitch, hp, 6, dt);
    P.headTilt = damp(P.headTilt, T.tilt + (B.petting ? 0.2 : 0), 5, dt);
    P.lick = damp(P.lick, T.lick, 18, dt); P.brow = damp(P.brow, T.brow + (B.petting ? 0.5 : 0) + (save.hunger > 0.75 ? 0.6 : 0), 6, dt); P.shake = damp(P.shake, T.shake, 12, dt);
    const pant = Math.max(B.pantHeat, T.tongue, B.excite * 0.6);
    let jaw = Math.max(T.jaw, pant * (0.35 + 0.15 * Math.sin(t * 11)));
    if (B.barkT > 0) { B.barkT -= dt; jaw = Math.max(jaw, Math.sin((B.barkT / 0.3) * Math.PI) * 0.9); }
    if (B.chew) jaw = 0.15 + Math.abs(Math.sin(t * 9)) * 0.35;
    if (P.sleep > 0.5) jaw = 0;
    P.jaw = damp(P.jaw, jaw, 14, dt); P.tongue = damp(P.tongue, P.sleep > 0.5 ? 0 : pant, 6, dt);
    P.earPerk = damp(P.earPerk, T.earPerk + B.excite * 0.3, 7, dt);
    P.earFlop = damp(P.earFlop, B.speed * 0.12 + (B.petting ? 0.25 : 0), 6, dt);
    B.excite = Math.max(0, B.excite - dt * 0.25);
    const wagAmp = clamp(T.wagAmp + B.excite * 0.6, 0, 1);
    B.wagPh += dt * (T.wagFreq + B.excite * 5) * Math.PI * 2 * 0.5;
    P.wag = Math.sin(B.wagPh) * wagAmp * 0.9;
    P.tailUp = damp(P.tailUp, T.tailUp + wagAmp * 0.3 - (P.sit > 0.5 ? 0.6 : 0), 4, dt);
    P.breath += dt * (P.sleep > 0.5 ? 1.6 : 2.6 + pant * 6) + (B.breathKick || 0) * dt * 3; B.breathKick = 0;
    // blink
    B.blinkAt -= dt; if (B.blinkAt <= 0) { B.blinkAt = rnd(2.5, 6); B.blinkT = 0.14; }
    B.blinkT = Math.max(0, B.blinkT - dt);
    P.blink = damp(P.blink, Math.max(T.blink, P.sleep, B.blinkT > 0 ? 1 : 0), 24, dt);
    P.eyeX = damp(P.eyeX, clamp(hy * 0.6, -1, 1), 10, dt); P.eyeY = damp(P.eyeY, clamp(-hp * 0.8, -1, 1), 10, dt);

    dog.root.position.set(B.pos.x, 0, B.pos.z);
    dog.root.rotation.y = B.yaw;
  };
  return api;
}
