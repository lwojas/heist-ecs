import { canvas, registerLight } from "./paint.js";

// One soft cloud blob, painted once; a smoke cloud is a few dozen of these overlapping.
export const SMOKE_SIZE = 96;
export const SMOKE_KEY = "smoke_cloud";

export function smokeTexture() {
  if (game.cache.checkImageKey(SMOKE_KEY)) return SMOKE_KEY;
  const c = canvas(SMOKE_SIZE, SMOKE_SIZE);
  const ctx = c.getContext("2d");
  const h = SMOKE_SIZE / 2;
  const g = ctx.createRadialGradient(h, h, 2, h, h, h);
  g.addColorStop(0, "rgba(214,218,224,0.95)");
  g.addColorStop(0.55, "rgba(190,196,204,0.55)");
  g.addColorStop(1, "rgba(170,176,186,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SMOKE_SIZE, SMOKE_SIZE);
  registerLight(SMOKE_KEY, c);
  return SMOKE_KEY;
}
