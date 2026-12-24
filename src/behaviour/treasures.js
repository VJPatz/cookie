// Collectibles Cookie can dig up, with rarity weights.
export const TREASURES = [
  { id: 'bone', icon: '🦴', name: 'Old bone', rarity: 'common', w: 30 },
  { id: 'stick', icon: '🪵', name: 'Perfect stick', rarity: 'common', w: 26 },
  { id: 'sock', icon: '🧦', name: 'Lost sock', rarity: 'common', w: 22 },
  { id: 'shoe', icon: '👟', name: 'Chewed sneaker', rarity: 'uncommon', w: 14 },
  { id: 'duck', icon: '🦆', name: 'Squeaky duck', rarity: 'uncommon', w: 12 },
  { id: 'frisbee', icon: '🥏', name: 'Frisbee', rarity: 'uncommon', w: 10 },
  { id: 'carrot', icon: '🥕', name: 'Buried carrot', rarity: 'uncommon', w: 10 },
  { id: 'coin', icon: '🪙', name: 'Shiny coin', rarity: 'rare', w: 5 },
  { id: 'gem', icon: '💎', name: 'Sparkly gem', rarity: 'rare', w: 3 },
  { id: 'key', icon: '🗝️', name: 'Mystery key', rarity: 'rare', w: 3 },
  { id: 'crown', icon: '👑', name: 'Tiny crown', rarity: 'legendary', w: 1 },
  { id: 'gbone', icon: '✨', name: 'Golden bone', rarity: 'legendary', w: 1 },
];

export function rollTreasure(owned = [], random = Math.random) {
  const have = new Set(owned);
  const pool = TREASURES.map((t) => [t, t.w * (have.has(t.id) ? 0.4 : 1)]);
  let r = random() * pool.reduce((a, x) => a + x[1], 0);
  for (const [t, w] of pool) { r -= w; if (r <= 0) return t; }
  return TREASURES[0];
}
