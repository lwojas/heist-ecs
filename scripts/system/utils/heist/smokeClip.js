import { nav } from "./world.js";

const RAYS = 8;
const DIRS = Array.from({ length: RAYS }, (_, i) => [Math.cos((i / RAYS) * Math.PI * 2), Math.sin((i / RAYS) * Math.PI * 2)]);

// How big a puff of smoke at (x, y) may be drawn, up to `want` px, given the cloud it belongs to is centred at
// (cx, cy). Smoke does not pass through walls (the same rule the gameplay side uses, see VisibilityVolumes), so a
// puff the cloud's centre cannot reach is not drawn, and one near a wall is only as big as the room it has:
// the shortest of eight rays from it. Buildings are blocked cells in the nav grid, so a building's roof is a wall
// here too and smoke never lies over it.
export function puffRadius(cx, cy, x, y, want) {
  const grid = nav();
  if (grid.isBlockedAt(x, y) || !grid.lineClear(cx, cy, x, y)) return 0;
  let r = want;
  for (const [dx, dy] of DIRS) {
    r = Math.min(r, grid.rayHit(x, y, dx, dy, r));
    if (r <= 0) return 0;
  }
  return r;
}
