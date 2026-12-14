import { canvas, registerLight } from "./paint.js";

// The glow of one light pool as a white-on-transparent-free sprite texture: colour baked in, full
// strength at the centre, so a sprite's alpha is the pool's strength. `soft` is the eased falloff the
// baked city used for pools; `linear` is the plain falloff used for lamp heads and strip lights.
export const POOL_SIZE = 256;

export function poolTexture(color, profile) {
  const key = `pool_${profile}_${color.replaceAll(",", "_")}`;
  if (game.cache.checkImageKey(key)) return key;
  const c = canvas(POOL_SIZE, POOL_SIZE);
  const ctx = c.getContext("2d");
  const h = POOL_SIZE / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  for (const t of [0, 0.2, 0.4, 0.6, 0.8, 1]) g.addColorStop(t, `rgba(${color},${profile === "soft" ? (1 - t) ** 2.2 : 1 - t})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, POOL_SIZE, POOL_SIZE);
  registerLight(key, c);
  return key;
}
