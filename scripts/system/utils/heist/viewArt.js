import { canvas, registerLight } from "./paint.js";

// Textures for how far the player can see and for the night-vision screen treatment.

// A flat colour block, stretched to whatever size is wanted
export function colourTexture(key, hex) {
  if (game.cache.checkImageKey(key)) return key;
  const c = canvas(4, 4);
  const ctx = c.getContext("2d");
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, 4, 4);
  registerLight(key, c);
  return key;
}

// Clear in the middle, easing to black at the edge of the square (radius = MASK_RADIUS); the rest of the
// screen is covered by plain black blocks butted up against it (see VisionMaskSystem)
export const MASK_RADIUS = 256;
export function maskTexture() {
  const key = "view_mask";
  if (game.cache.checkImageKey(key)) return key;
  const c = canvas(MASK_RADIUS * 2, MASK_RADIUS * 2);
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(MASK_RADIUS, MASK_RADIUS, 0, MASK_RADIUS, MASK_RADIUS, MASK_RADIUS);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(0.5, "rgba(0,0,0,0)");
  g.addColorStop(0.8, "rgba(0,0,0,0.65)");
  g.addColorStop(1, "rgba(0,0,0,1)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, MASK_RADIUS * 2, MASK_RADIUS * 2);
  registerLight(key, c);
  return key;
}
