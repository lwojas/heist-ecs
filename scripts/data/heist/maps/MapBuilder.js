import { buildRoads, blocksOf, validateRoads, UNIT } from "./RoadKit.js";
import { snap, seeded, KERB_OFFSET, sidewalkSpot, southOf, sideOf, northOf } from "./MapUtil.js";
import { buildDesignedMap } from "./DesignedMap.js";
import { establishmentTemplates } from "../Establishments.js";

// Turns a map spec into a layout of the same shape CityLayout.js has always had
// ({ width, height, roads, solids, establishments, lamps, vehicles, ... }).
// Roads come from the road kit, so they align; everything else is placed by rules
// from the blocks the roads leave, using a local seeded generator, so a given spec
// always builds the same city and never touches the game's random stream.
//
// Spec:
//   id, seed
//   size        { width, height }      multiples of 20
//   roads       { pattern, roadWidth, ring, ringInset, minBlock }   see RoadKit
//   required    [{ id, template }]     placed first, in the best-fitting lots
//   pool        [{ template, weight }] what fills the other lots
//   density     { establishmentsPerMpx, carsPerKm, pedestrians, searchables }
//   station     { at: [fx, fy] }       which block holds the precinct (fractions of the map)
//   police      { baseline, stationCars }   per-map overrides of Police.js
const SIDEWALK = UNIT * 2;
const LEAF = { maxW: 720, maxH: 460, minW: 260, minH: 220 };
const MARGIN = { l: UNIT, r: UNIT, t: UNIT, b: UNIT * 5 }; // the south margin keeps the drawn shop front, and a lamp's glow, off the 2-unit sidewalk
const PRECINCT = { w: 520, h: 320 };

export // Splits a rect into lots, always on the unit grid
function subdivide(rect, rnd, out = []) {
  const { w, h } = rect;
  if (w <= LEAF.maxW && h <= LEAF.maxH) {
    if (w >= LEAF.minW && h >= LEAF.minH) out.push(rect);
    return out;
  }
  const vertical = w / LEAF.maxW >= h / LEAF.maxH;
  const cut = snap((vertical ? w : h) * (0.4 + rnd() * 0.2));
  if (vertical) {
    subdivide({ x: rect.x, y: rect.y, w: cut, h }, rnd, out);
    subdivide({ x: rect.x + cut, y: rect.y, w: w - cut, h }, rnd, out);
  } else {
    subdivide({ x: rect.x, y: rect.y, w, h: cut }, rnd, out);
    subdivide({ x: rect.x, y: rect.y + cut, w, h: h - cut }, rnd, out);
  }
  return out;
}

// What a lot can hold once its margins are taken off
const innerOf = (lot) => ({ x: lot.x + MARGIN.l, y: lot.y + MARGIN.t, w: lot.w - MARGIN.l - MARGIN.r, h: lot.h - MARGIN.t - MARGIN.b });
// A lot's south margin already covers a shop's drawn wall; a forecourt needs more, which is taken from its depth
// (a lot's bottom is the block edge, with the 2-unit sidewalk inside it)
const extraSouth = (tpl) => Math.max(0, southOf(tpl) + UNIT * 2 - MARGIN.b);
const fits = (lot, tpl) => {
  const i = innerOf(lot);
  return tpl.w + sideOf(tpl) * 2 <= i.w && tpl.h + extraSouth(tpl) + northOf(tpl) <= i.h;
};

function weightedPick(list, rnd) {
  const total = list.reduce((n, e) => n + e.weight, 0);
  let roll = rnd() * total;
  for (const e of list) if ((roll -= e.weight) <= 0) return e;
  return list[list.length - 1];
}

export function buildMap(spec) {
  if (spec.designed) return buildDesignedMap(spec);
  const { width, height } = spec.size;
  const rnd = seeded(spec.seed ?? 1);
  const roads = buildRoads({ width, height, ...spec.roads });
  const problems = validateRoads(roads, width, height, { minBlock: spec.roads?.minBlock ?? 0 });
  if (problems.length) throw new Error(`map "${spec.id}": roads do not align:\n  ${problems.join("\n  ")}`);

  const blocks = blocksOf(roads, width, height);
  const layout = {
    id: spec.id,
    width,
    height,
    roads,
    solids: [],
    establishments: [],
    lamps: [],
    vehicles: [],
    searchables: [],
    deposits: [],
    pedestrians: [],
    lots: [],
  };

  // ---- the precinct, in the block nearest the requested spot ---------------------
  const target = { x: (spec.station?.at?.[0] ?? 0.8) * width, y: (spec.station?.at?.[1] ?? 0.6) * height };
  const centreOf = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
  const fitsPrecinct = (b) => b.w >= PRECINCT.w + SIDEWALK * 2 && b.h >= PRECINCT.h + 360;
  const stationBlock = blocks
    .filter(fitsPrecinct)
    .sort((a, b) => Math.hypot(centreOf(a).x - target.x, centreOf(a).y - target.y) - Math.hypot(centreOf(b).x - target.x, centreOf(b).y - target.y))[0];
  if (!stationBlock) throw new Error(`map "${spec.id}": no block is big enough for the police station`);
  const above = roads.find((r) => r.axis === "h" && r.y + r.h === stationBlock.y);
  if (!above) throw new Error(`map "${spec.id}": the police station block needs a road along its north edge`);
  const px = snap(stationBlock.x + (stationBlock.w - PRECINCT.w) / 2);
  const py = stationBlock.y + SIDEWALK + UNIT;
  layout.solids.push({ x: px, y: py, w: PRECINCT.w, h: PRECINCT.h, kind: "precinct" });
  layout.police = {
    garage: { x: px + PRECINCT.w / 2, y: above.y + above.h / 2 },
    heading: Math.PI,
    ...(spec.police ?? {}),
  };

  // ---- lots -----------------------------------------------------------------
  const lots = [];
  for (const b of blocks) {
    let usable = { x: b.x + SIDEWALK, y: b.y + SIDEWALK, w: b.w - SIDEWALK * 2, h: b.h - SIDEWALK };
    if (b === stationBlock) {
      // the precinct takes a strip across the top of its block; lots fill what is below
      const strip = py + PRECINCT.h + UNIT * 4 - usable.y;
      usable = { ...usable, y: usable.y + strip, h: usable.h - strip };
    }
    if (usable.w > 0 && usable.h > 0) subdivide(usable, rnd, lots);
  }
  // Largest lots first for the required buildings, then the rest in a stable shuffled order
  const free = lots.map((lot) => ({ lot, r: rnd() }));
  const take = (pred, prefer) => {
    const candidates = free.filter((f) => pred(f.lot)).sort(prefer);
    const pick = candidates[0];
    if (!pick) return null;
    free.splice(free.indexOf(pick), 1);
    return pick.lot;
  };
  const area = (l) => l.w * l.h;
  const place = (id, template, lot, extra = {}) => {
    const tpl = establishmentTemplates[template];
    const i = innerOf(lot);
    layout.establishments.push({ id, template, x: snap(i.x + (i.w - tpl.w) / 2), y: i.y + i.h - extraSouth(tpl) - tpl.h, ...extra });
  };
  const budget = Math.max(spec.required?.length ?? 0, Math.round(((width * height) / 1e6) * (spec.density?.establishmentsPerMpx ?? 1.3)));
  const counts = {};
  for (const req of spec.required ?? []) {
    const tpl = establishmentTemplates[req.template];
    // Required places spread over the map: take the best-fitting lot that is farthest from those already placed
    const lot = take(
      (l) => fits(l, tpl),
      (a, b) => {
        const far = (l) => Math.min(Infinity, ...layout.establishments.map((e) => Math.hypot(e.x - l.x, e.y - l.y)));
        return far(b.lot) - far(a.lot) || area(b.lot) - area(a.lot);
      },
    );
    if (!lot) throw new Error(`map "${spec.id}": no lot fits ${req.template}`);
    place(req.id, req.template, lot);
    counts[req.template] = 1;
  }
  free.sort((a, b) => a.r - b.r);
  const pool = [...(spec.pool ?? [{ template: "residential", weight: 1 }])]; // a copy: kinds that no longer fit are dropped from it
  let houses = 10;
  while (layout.establishments.length < budget && free.length) {
    const choice = weightedPick(pool, rnd);
    const tpl = establishmentTemplates[choice.template];
    const lot = take((l) => fits(l, tpl), (a, b) => a.r - b.r);
    if (!lot) {
      // nothing left that takes this kind; stop trying it
      pool.splice(pool.indexOf(choice), 1);
      if (!pool.length) break;
      continue;
    }
    counts[choice.template] = (counts[choice.template] ?? 0) + 1;
    const n = counts[choice.template];
    place(`${choice.template}_${n}`, choice.template, lot, choice.template === "residential" ? { number: String((houses += 2)) } : {});
  }
  // Every other lot is a plain building, or a bit of open ground
  const open = [];
  for (const { lot } of free) {
    if (rnd() < 0.12) {
      open.push(lot);
      continue;
    }
    const i = innerOf(lot);
    layout.solids.push({ x: i.x, y: i.y, w: i.w, h: i.h - UNIT, kind: "building" });
  }

  // ---- street furniture, derived from the roads -----------------------------------
  const crossings = (r) => roads.filter((o) => o.axis !== r.axis);
  const nearJunction = (r, t) =>
    crossings(r).some((o) => (r.axis === "h" ? t > o.x - 140 && t < o.x + o.w + 140 : t > o.y - 140 && t < o.y + o.h + 140));
  const inside = (x, y) => x > UNIT && y > UNIT && x < width - UNIT && y < height - UNIT;
  const lampSpacing = spec.density?.lampSpacing ?? 340;
  for (const r of roads) {
    const length = r.axis === "h" ? r.w : r.h;
    let side = 0;
    for (let t = lampSpacing / 2; t < length - 100; t += lampSpacing) {
      const at = snap(t);
      if (nearJunction(r, at)) continue;
      const near = r.axis === "h" ? { x: at, y: r.y - KERB_OFFSET } : { x: r.x - KERB_OFFSET, y: at };
      const far = r.axis === "h" ? { x: at, y: r.y + r.h + KERB_OFFSET } : { x: r.x + r.w + KERB_OFFSET, y: at };
      const spot = side++ % 2 ? far : near;
      if (inside(spot.x, spot.y)) layout.lamps.push(spot);
    }
  }

  // Cars parked against the kerb, clear of junctions, leaving the centre lane open
  const models = ["sedan", "muscle", "sports", "van"];
  const carsPerKm = spec.density?.carsPerKm ?? 1.6;
  for (const r of roads) {
    const length = r.axis === "h" ? r.w : r.h;
    const count = Math.round((length / 1000) * carsPerKm);
    for (let i = 0; i < count; i++) {
      const t = snap(200 + rnd() * (length - 400));
      if (nearJunction(r, t)) continue;
      const north = rnd() < 0.5;
      const car = r.axis === "h"
        ? { x: t, y: north ? r.y + 22 : r.y + r.h - 22, angle: north ? 0 : Math.PI }
        : { x: north ? r.x + 24 : r.x + r.w - 24, y: t, angle: north ? Math.PI / 2 : -Math.PI / 2 };
      if (layout.vehicles.some((v) => Math.hypot(v.x - car.x, v.y - car.y) < 160)) continue;
      layout.vehicles.push({ model: models[Math.floor(rnd() * models.length)], ...car, color: Math.floor(rnd() * 4), locked: rnd() < 0.4 });
    }
  }

  const searchables = Math.round(((width * height) / 1e6) * (spec.density?.searchablesPerMpx ?? 0.9));
  const nooks = [...open];
  for (let i = 0; i < searchables; i++) {
    const lot = nooks.length ? nooks[i % nooks.length] : lots[Math.floor(rnd() * lots.length)];
    const i2 = innerOf(lot);
    const kind = rnd() < 0.5 ? "dumpster" : "crate";
    layout.searchables.push({ table: kind, name: kind.toUpperCase(), kind, x: snap(i2.x + rnd() * i2.w) + 0, y: snap(i2.y + rnd() * i2.h) });
  }

  // ---- player, lockers, pedestrians ----------------------------------------------
  const streets = roads.filter((r) => r.kind === "street");
  const mainH = streets.find((r) => r.axis === "h") ?? roads.find((r) => r.axis === "h");
  const mainV = streets.find((r) => r.axis === "v") ?? roads.find((r) => r.axis === "v");
  const centre = { x: mainV.x + mainV.w / 2, y: mainH.y + mainH.h / 2 };
  layout.playerStart = { ...centre };
  for (const v of streets.filter((r) => r.axis === "v").slice(0, 2)) {
    layout.deposits.push({ name: "STASH LOCKER", ...sidewalkSpot(mainH, v.x - 220, -1, layout.lamps) });
  }
  if (layout.deposits.length < 2) layout.deposits.push({ name: "STASH LOCKER", ...sidewalkSpot(mainH, mainV.x + mainV.w + 220, -1, layout.lamps) });

  const walkers = Math.round(((width * height) / 1e6) * (spec.density?.pedestriansPerMpx ?? 0.7));
  for (let i = 0; i < walkers; i++) {
    const r = roads[Math.floor(rnd() * roads.length)];
    const length = r.axis === "h" ? r.w : r.h;
    const from = snap(200 + rnd() * (length - 800));
    const to = from + snap(300 + rnd() * 300);
    // the pavement on whichever side is inside the map
    const sideA = r.axis === "h" ? r.y - 30 : r.x - 30;
    const sideB = r.axis === "h" ? r.y + r.h + 45 : r.x + r.w + 45;
    const limit = r.axis === "h" ? height : width;
    const line = sideA > UNIT ? sideA : sideB < limit - UNIT ? sideB : null;
    if (line === null) continue;
    layout.pedestrians.push({ route: r.axis === "h" ? [{ x: from, y: line }, { x: to, y: line }] : [{ x: line, y: from }, { x: line, y: to }] });
  }

  return layout;
}
