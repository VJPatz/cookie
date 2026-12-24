import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import { createBrain, DEFAULT_SAVE, TRICKS } from '../src/behaviour/brain.js';

function makeBrain() {
  const P = Object.fromEntries(['sit', 'lie', 'sleep', 'phase', 'walk', 'stride', 'lift', 'headYaw', 'headPitch', 'headTilt', 'jaw', 'tongue', 'blink', 'earPerk', 'earFlop', 'tailUp', 'wag', 'breath', 'bow', 'lean', 'eyeX', 'eyeY', 'paw', 'lick', 'brow', 'shake'].map((k) => [k, 0]));
  const dog = { P, root: new THREE.Object3D() };
  const world = {
    bed: { position: new THREE.Vector3(1.5, 0, -1) }, bowl: { position: new THREE.Vector3(-1, 0, 0.5) },
    ball: { state: 'none', pos: new THREE.Vector3(), vel: new THREE.Vector3() }, flies: [], isNight: false,
  };
  let food = 0;
  const hooks = { foodLeft: () => food, setFood: (f) => { food = f; }, fillBowl() {}, emptyBowl() {}, bond() {}, trickResult() {}, dirt() {}, forcedSleep: () => true, dropBall() {} };
  const save = DEFAULT_SAVE();
  const brain = createBrain(dog, world, save, hooks);
  const camera = new THREE.Vector3(1.4, 1, 2.6), forward = new THREE.Vector3(-0.5, -0.2, -0.85).normalize();
  let time = 0;
  const run = (seconds, stop) => {
    for (let i = 0; i < seconds * 30; i++) {
      time += 1 / 30;
      brain.update(1 / 30, time, camera, forward, null);
      if (stop?.()) return true;
    }
    return false;
  };
  return { brain, save, run };
}

/** Distance travelled over the next `seconds`. */
function drift({ brain, run }, seconds) {
  const from = brain.B.pos.clone();
  run(seconds);
  return from.distanceTo(brain.B.pos);
}

test('stays put while eating', () => {
  const t = makeBrain();
  t.brain.feed();
  assert.ok(t.run(30, () => t.brain.B.chew > 1), 'never started eating');
  assert.ok(drift(t, 2) < 0.002, 'slid while eating');
});

test('stays put while asleep', () => {
  const t = makeBrain();
  t.brain.sleep();
  t.run(30);
  assert.ok(drift(t, 20) < 0.002, 'slid while sleeping');
});

test('brakes to a stop when an activity interrupts a run', () => {
  const t = makeBrain();
  t.brain.B.speed = 2;
  t.brain.pet(true);
  t.run(1);
  assert.equal(t.brain.B.speed, 0);
});

test('every trick is performed and cannot be interrupted', () => {
  for (const name of Object.keys(TRICKS)) {
    const t = makeBrain();
    const before = t.save.tricks[name];
    t.brain.trick(name);
    assert.equal(t.brain.invite(), false, `${name} was interruptible`);
    assert.ok(t.run(40, () => t.brain.activity() !== 'trick'), `${name} never finished`);
    assert.ok(t.save.tricks[name] > before, `${name} gave no practice`);
  }
});
