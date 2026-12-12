import { UNIT } from "./RoadKit.js";
import { apronOf } from "../Establishments.js";

// Small helpers shared by the map builders
export const snap = (v) => Math.round(v / UNIT) * UNIT;

// A local seeded generator, so a map spec always builds the same city and never
// touches the game's random stream
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The sidewalk rule. A sidewalk is always SIDEWALK (2 grid units) of free ground. A building
// may overlap it only with the drawn south wall's *footprint allowance*, never past the
// sidewalk edge: the wall art of an enterable building is 32px tall and a plain one 44px, so
// footprints end that far (rounded up to the grid) before the sidewalk starts.
export const SIDEWALK = UNIT * 2;
// ...and one more unit of clear ground sits between that wall and the sidewalk, so a streetlight's head
// and glow (30px above its base, 24px across) never overlap a building.
export const SOUTH_BUFFER = UNIT;
export const SOUTH_EST = UNIT * 3; // an enterable building's footprint ends this far above the sidewalk
export const SOUTH_SOLID = UNIT * 4; // a plain building's, which has a taller drawn wall
// Buildings are always at least this far apart (2 grid units), so there is always an alley between them
export const MIN_GAP = UNIT * 2;
export const KERB_OFFSET = 12; // street furniture stands this far from the kerb, on the sidewalk

// A point on a road's sidewalk: `along` the road, on the `side` (-1 = north/west, 1 = south/east),
// in the middle of the 2-unit strip. Nudged along the road until it is clear of the lamps.
export function sidewalkSpot(road, along, side, lamps = [], clear = 80) {
  const at = (t) => {
    const across = side < 0 ? (road.axis === "h" ? road.y : road.x) - UNIT : (road.axis === "h" ? road.y + road.h : road.x + road.w) + UNIT;
    return road.axis === "h" ? { x: snap(t), y: across } : { x: across, y: snap(t) };
  };
  for (const shift of [0, 60, -60, 120, -120, 180, -180]) {
    const p = at(along + shift);
    if (lamps.every((l) => Math.hypot(l.x - p.x, l.y - p.y) >= clear)) return p;
  }
  return at(along);
}

// How far a business reaches south of its footprint and out to each side, on the grid
export const southOf = (tpl) => Math.ceil(apronOf(tpl).south / UNIT) * UNIT + SOUTH_BUFFER;
export const sideOf = (tpl) => apronOf(tpl).side;
// a back garden behind the building: ground it needs to itself, snapped to the grid
export const northOf = (tpl) => Math.ceil(apronOf(tpl).north / UNIT) * UNIT;
