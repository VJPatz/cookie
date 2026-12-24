// Persistence: load, migrate, apply time spent away, store.
import { DEFAULT_SAVE } from '../behaviour/defaults.js';

const KEY = 'cookie.v1';
const memory = new Map();
const noStorage = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: (k) => memory.delete(k) };
/** Browsers may block storage (private windows, embedded pages): then he remembers for this visit only. */
const browserStorage = () => { try { return globalThis.localStorage ?? noStorage; } catch { return noStorage; } };
const LEGACY_KEYS = ['goldie.v1'];
const LEGACY_NAMES = ['Sunny', 'Goldie', 'Biscuit'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function loadSave(storage = browserStorage()) {
  const raw = [KEY, ...LEGACY_KEYS].map((k) => storage.getItem(k)).find(Boolean);
  const save = Object.assign(DEFAULT_SAVE(), JSON.parse(raw || 'null') || {});
  save.tricks = Object.assign(DEFAULT_SAVE().tricks, save.tricks);
  save.likes = Object.assign(DEFAULT_SAVE().likes, save.likes);
  if (LEGACY_NAMES.includes(save.name)) save.name = 'Cookie';
  save.journal = save.journal.map((j) => ({ ...j, msg: j.msg.replace(/Biscuit|Goldie|Sunny/g, 'Cookie') }));

  const firstRun = !raw;
  const hoursAway = (Date.now() - save.lastSeen) / 3.6e6;
  if (!firstRun && hoursAway > 0.02) {
    save.hunger = clamp(save.hunger + hoursAway / 5, 0, 1);
    save.fun = clamp(save.fun - hoursAway / 2.5, 0.05, 1);
    save.social = clamp(save.social - hoursAway / 3, 0.05, 1);
    save.energy = clamp(save.energy + Math.min(hoursAway, 8) * 0.08, 0, 1);
  }
  const today = new Date().toDateString();
  if (save.lastDay !== today) {
    const yesterday = new Date(Date.now() - 864e5).toDateString();
    save.streak = save.lastDay === yesterday ? save.streak + 1 : 1;
    save.lastDay = today;
  }
  return { save, firstRun, hoursAway };
}

export function persist(save, storage = browserStorage()) {
  save.lastSeen = Date.now();
  try { storage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode or quota: keep playing */ }
}

export function reset(storage = browserStorage()) {
  [KEY, ...LEGACY_KEYS].forEach((k) => storage.removeItem(k));
}
