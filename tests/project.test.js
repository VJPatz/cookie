import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { computePose } from '../src/dog/rig.js';
import { rollTreasure, TREASURES } from '../src/behaviour/treasures.js';
import { loadSave } from '../src/core/save.js';

const root = new URL('..', import.meta.url);
const files = (dir) => readdirSync(new URL(dir, root), { recursive: true }).map((f) => `${dir}${f}`).filter((f) => f.endsWith('.js'));

test('offline cache lists every source file, and only files that exist', () => {
  const sw = readFileSync(new URL('sw.js', root), 'utf8');
  const listed = [...sw.slice(sw.indexOf('CORE = ['), sw.indexOf('];')).matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const f of listed) if (f !== './') assert.ok(existsSync(new URL(f, root)), `missing ${f}`);
  for (const f of files('src/')) assert.ok(listed.includes(f), `${f} not cached`);
});

test('standing pose reproduces the bind pose, so paws sit on the ground', () => {
  const pose = computePose();
  for (const leg of Object.values(pose.legs)) for (const k of ['upper', 'lower', 'paw']) assert.ok(Math.abs(leg[k]) < 0.02, `${k} ${leg[k]}`);
});

test('legs reach their targets in every pose', () => {
  for (const p of [{ sit: 1 }, { lie: 1 }, { bow: 1 }, { reach: 1 }, { sit: 1, paw: 1 }, ...Array.from({ length: 20 }, (_, i) => ({ walk: 1, phase: i / 20, stride: 0.3, lift: 0.1 }))]) {
    for (const [name, leg] of Object.entries(computePose(p).legs)) {
      const miss = Math.hypot(leg.end.y - leg.target.y, leg.end.z - leg.target.z);
      assert.ok(miss < 0.03, `${name} misses by ${miss.toFixed(3)} in ${JSON.stringify(p)}`);
    }
  }
});

test('manifest files exist', () => {
  const m = JSON.parse(readFileSync(new URL('manifest.webmanifest', root), 'utf8'));
  for (const f of [...m.icons, ...m.screenshots]) assert.ok(existsSync(new URL(f.src, root)), f.src);
});

test('treasure rolls cover the whole table', () => {
  assert.equal(rollTreasure([], () => 0), TREASURES[0]);
  assert.equal(rollTreasure([], () => 0.999999), TREASURES.at(-1));
});

test('an earlier save carries over under the new name', () => {
  const store = new Map([['goldie.v1', JSON.stringify({ name: 'Biscuit', bond: 40, lastSeen: Date.now() })]]);
  const { save, firstRun } = loadSave({ getItem: (k) => store.get(k) ?? null });
  assert.equal(firstRun, false);
  assert.equal(save.name, 'Cookie');
  assert.equal(save.bond, 40);
});
