export const runConfig = {
  targetCash: 2500,
  bombSeconds: 12 * 60,
  // The collar's status light: seconds between flashes at the start of the run
  // and at the end, and how sharply it speeds up (lower = urgent sooner)
  collarBlink: { slowest: 4, fastest: 0.3, curve: 0.7, flash: 0.16 },
  seed: 1337,
  regenDelay: 7, // seconds out of combat before health regenerates
  regenPerSecond: 7,
  // Forgiving damage: the player takes a fraction of normal damage and no single
  // hit can take more than a quarter of their health (so even head shots take several)
  playerDamageScale: 0.5,
  playerMaxHitFraction: 0.25,
  playerStart: { x: 860, y: 880 },
};
