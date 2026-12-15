import { nav } from "./world.js";

// How far a drawn beam may reach before a wall stops it. A beam drawn as a sprite would otherwise spill
// over whatever is in front of it, including the rooftops of buildings (the roof is drawn over the building's
// walls, so a beam that stops at the wall never reaches it). The shortest of three rays, down the middle and
// either edge, so a corner cannot be caught by a beam that clears the centre line.
export function beamReach(x, y, angle, reach, spread) {
  let len = reach;
  for (const a of [angle, angle - spread, angle + spread]) len = Math.min(len, nav().rayHit(x, y, Math.cos(a), Math.sin(a), reach));
  return len;
}
