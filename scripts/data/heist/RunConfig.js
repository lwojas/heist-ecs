export const runConfig = {
  // The collar's status light: seconds between flashes, and how long each flash lasts
  collarBlink: { interval: 3, flash: 0.16 },
  seed: 1337,
  regenDelay: 7, // seconds out of combat before health regenerates
  regenPerSecond: 7,
  // Forgiving damage: the player takes a fraction of normal damage and no single
  // hit can take more than a quarter of their health (so even head shots take several)
  playerDamageScale: 0.5,
  playerMaxHitFraction: 0.25,
  playerStart: { x: 860, y: 880 },
};
