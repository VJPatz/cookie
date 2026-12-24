// Trick catalogue and the shape of a fresh save.
export const TRICKS = {
  sit: { label: 'Sit', icon: '🪑' },
  down: { label: 'Down', icon: '⬇️' },
  paw: { label: 'Paw', icon: '🐾' },
  speak: { label: 'Speak', icon: '🔊' },
  spin: { label: 'Spin', icon: '🌀' },
  bow: { label: 'Bow', icon: '🙇' },
};

export const DEFAULT_SAVE = () => ({
  name: 'Cookie', hunger: 0.35, energy: 0.85, fun: 0.6, social: 0.6, bond: 0,
  born: Date.now(), lastSeen: Date.now(), lastDay: '', streak: 0, fetches: 0, pets: 0, meals: 0,
  tricks: { sit: 0.35, down: 0.1, paw: 0.05, speak: 0.05, spin: 0, bow: 0 },
  likes: { play: 1, pet: 1, food: 1 },
  journal: [], sound: true, quality: 'auto',
});
