import { UNIT } from "./RoadKit.js";

// Small helpers shared by the map builders
export const snap = (v) => Math.round(v / UNIT) * UNIT;

// A local seeded generator, so a map spec always builds the same city and never
// touches the game's random stream
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
