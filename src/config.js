// Device detection and render quality presets.
const mobile = matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad/.test(navigator.userAgent);
export const QUALITY = {
  high: { dpr: Math.min(devicePixelRatio, 2), layers: 26, shadow: 2048, grass: 70000, hair: 34000 },
  mid: { dpr: Math.min(devicePixelRatio, 1.6), layers: 18, shadow: 1024, grass: 18000, hair: 17000 },
  low: { dpr: 1, layers: 10, shadow: 512, grass: 7000, hair: 9000 },
};

export function pickQuality(preference) {
  if (preference === 'low') return QUALITY.low;
  if (preference === 'auto') return mobile ? QUALITY.mid : QUALITY.high;
  return QUALITY.high;
}
