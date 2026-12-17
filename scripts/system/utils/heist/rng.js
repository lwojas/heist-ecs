// Seedable random so simulations (and tests) can be replayed.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let source = Math.random;

export function seedRandom(seed) {
  source = mulberry32(seed);
}
// Runs `fn` on its own stream, so something added to the world draws nothing from the shared one and leaves
// every other roll (and so every seeded replay) as it was
export function withSeed(seed, fn) {
  const outer = source;
  source = mulberry32(seed);
  try {
    return fn();
  } finally {
    source = outer;
  }
}
export const random = () => source();
export const randRange = (a, b) => a + (b - a) * source();
export const randInt = (a, b) => Math.floor(randRange(a, b + 1));
export const chance = (p) => source() < p;
export const pick = (list) => list[Math.floor(source() * list.length)];
export function pickWeighted(table) {
  const total = table.reduce((sum, e) => sum + e.weight, 0);
  let roll = source() * total;
  for (const entry of table) {
    roll -= entry.weight;
    if (roll <= 0) return entry;
  }
  return table[table.length - 1];
}
