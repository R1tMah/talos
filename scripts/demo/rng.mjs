/**
 * A seeded random source (mulberry32), so the demo data is the same on every run and the
 * video can be re-shot. `next()` is in [0, 1); the rest are built on it.
 */
export function rng(seed) {
  let s = seed | 0;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (lo, hi) => lo + next() * (hi - lo);
  const int = (lo, hi) => Math.floor(between(lo, hi + 1));
  const pick = (list) => list[Math.floor(next() * list.length)];
  const chance = (p) => next() < p;
  // Sum of uniforms: close enough to a bell curve for weigh-in noise, and bounded.
  const noise = (spread) => ((next() + next() + next()) / 3 - 0.5) * 2 * spread;
  const uuid = () => {
    const hex = Array.from({ length: 32 }, () => Math.floor(next() * 16).toString(16));
    hex[12] = "4";
    hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
    const h = hex.join("");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
  return { next, between, int, pick, chance, noise, uuid };
}
