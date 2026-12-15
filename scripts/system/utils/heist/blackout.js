import { lighting } from "../../../data/heist/Lighting.js";

// How black to paint a room, 0..1, from the illumination at its centre and how much of the dark the viewer's
// equipment sees through (night vision). A pure function of gameplay state so tests can check it without Phaser.
export function blackoutAlpha(level, seeThroughDark = 0, cfg = lighting.blackout) {
  const dark = 1 - Math.min(1, Math.max(0, level) / cfg.litAt);
  return cfg.alpha * dark * (1 - seeThroughDark);
}
