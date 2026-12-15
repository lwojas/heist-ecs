import { nav, svc } from "./world.js";
import { rectContains } from "./geometry.js";

const STEP = 6; // px between checks along a ray for a roof
const OPAQUE = 0.5; // a roof this solid hides what is under it (as in RoofSystem's coveredByRoof)

// Is this point hidden by an opaque roof (a cop inside a building, seen from outside)?
export function underRoof(x, y) {
  return (svc("Roofs").covers ?? []).some((c) => c.roof.alpha > OPAQUE && rectContains(c.bounds, x, y));
}

// How far a drawn beam may reach before something stops it. A beam is drawn as a sprite above the roofs, so
// without this it would lie over rooftops. Two things stop it: a wall, and a roof hiding the room it would
// go into. A beam that starts under a roof (a cop inside while the player is outside) reaches nowhere, and
// one shone through a door into a roofed room ends at the doorway. The shortest of three rays, down the
// middle and either edge, so a corner cannot be caught by a beam that clears the centre line.
export function beamReach(x, y, angle, reach, spread) {
  const roofs = (svc("Roofs").covers ?? []).filter((c) => c.roof.alpha > OPAQUE).map((c) => c.bounds);
  const covered = (px, py) => roofs.some((b) => rectContains(b, px, py));
  let len = reach;
  for (const a of [angle, angle - spread, angle + spread]) {
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    let ray = Math.min(len, nav().rayHit(x, y, dx, dy, reach));
    if (roofs.length) {
      for (let t = 0; t < ray; t += STEP) {
        if (covered(x + dx * t, y + dy * t)) {
          ray = t;
          break;
        }
      }
    }
    len = Math.min(len, ray);
  }
  return len;
}
