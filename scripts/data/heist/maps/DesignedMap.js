import { buildRoads, blocksOf, validateNetwork, meets, kindOf, roadKinds, crossingRoads, UNIT, RING_INSET } from "./RoadKit.js";
import { snap, seeded, MIN_GAP, SOUTH_SOLID, KERB_OFFSET, sidewalkSpot, southOf, sideOf, northOf } from "./MapUtil.js";
import { districtKinds } from "./Districts.js";
import { brands } from "./Brands.js";
import { establishmentTemplates as T } from "../Establishments.js";

// A designed map: the roads, the districts and a few landmarks are authored (in a
// coarse grid of `cell` px so a whole map rescales by changing one number); the
// buildings are then placed by rules from the space the roads leave.
//
//   roads      [{ axis, at, kind, name, from?, to?, width?, deadEnd? }]   `at` is the centreline in cells.
//              from / to: a cell number, or "@NAME" to stop against another road (a T junction).
//              Left out, a road runs the whole map (ring to ring).
//   districts  [{ id, kind, name, rect: [x0, y0, x1, y1] }]  in cells; first match wins, a district
//              with no rect is the fallback
//   mustHave   [{ id, template, district }]                 buildings the game's scenarios rely on
//   station    { at: [x, y] }                               cell near which the precinct goes
//
// Building placement follows frontage logic, block by block:
//   street  ->  building row  ->  rear lane  ->  building row  ->  street
// Shops with a south front face the south street, those with a north front the north street,
// and both put their back door on the lane between the rows. The lane is a vehicle service road
// (80+px, open at both ends) or a 40px pedestrian-only alley.
const SIDEWALK = UNIT * 2;
// A building's footprint stops short of the road so its drawn south wall ends at the sidewalk edge (see MapUtil)
const FACE = SOUTH_SOLID;
const PRECINCT = { w: 520, h: 320 };
const MIN_ROOM = 200;

const T_ = (name) => T[name];
const overlapsRoad = (roads, rect) => roads.some((r) => rect.x < r.x + r.w && r.x < rect.x + rect.w && rect.y < r.y + r.h && r.y < rect.y + rect.h);
const touchesRoad = (roads, rect) => roads.some((r) => rect.x <= r.x + r.w && r.x <= rect.x + rect.w && rect.y <= r.y + r.h && r.y <= rect.y + rect.h);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ------------------------------------------------------------------ roads

function resolveRoads(spec, width, height) {
  const cell = spec.cell;
  const ring = buildRoads({ width, height, pattern: "none", ring: true, ringInset: spec.ringInset ?? RING_INSET });
  const placed = spec.roads.map((r) => {
    const thick = r.width ?? roadKinds[r.kind].width;
    return { ...r, thick, pos: snap(r.at * cell - thick / 2) };
  });
  const byName = new Map(placed.map((r) => [r.name, r]));
  const end = (value, fallback, side) => {
    if (value === undefined || value === "ring") return fallback;
    if (typeof value === "number") return snap(value * cell);
    const other = byName.get(String(value).slice(1));
    if (!other) throw new Error(`map "${spec.id}": road reference ${value} not found`);
    return side === "lo" ? other.pos + other.thick : other.pos; // start after it / stop against it
  };
  const own = placed.map((r) => {
    const horizontal = r.axis === "h";
    const lo = end(r.from, 0, "lo");
    const hi = end(r.to, horizontal ? width : height, "hi");
    return {
      x: horizontal ? lo : r.pos,
      y: horizontal ? r.pos : lo,
      w: horizontal ? hi - lo : r.thick,
      h: horizontal ? r.thick : hi - lo,
      axis: r.axis,
      name: r.name,
      kind: r.kind,
      ...(r.deadEnd ? { deadEnd: r.deadEnd } : {}),
    };
  });
  return [...ring, ...own];
}

// ------------------------------------------------------------------ the builder

export function buildDesignedMap(spec) {
  const width = spec.cols * spec.cell;
  const height = spec.rows * spec.cell;
  const rnd = seeded(spec.seed ?? 1);
  const roads = resolveRoads(spec, width, height);
  const problems = validateNetwork(roads, width, height);
  if (problems.length) throw new Error(`map "${spec.id}": road network problems:\n  ${problems.join("\n  ")}`);

  const rects = spec.districts.map((d) => ({ ...d, px: d.rect ? { x: d.rect[0] * spec.cell, y: d.rect[1] * spec.cell, w: (d.rect[2] - d.rect[0]) * spec.cell, h: (d.rect[3] - d.rect[1]) * spec.cell } : null }));
  const districtAt = (x, y) =>
    rects.find((d) => d.px && x >= d.px.x && x < d.px.x + d.px.w && y >= d.px.y && y < d.px.y + d.px.h) ?? rects.find((d) => !d.px) ?? rects[rects.length - 1];
  const kindAt = (x, y) => districtKinds[districtAt(x, y).kind];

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
    alleys: [],
    beats: [],
    districts: rects.map((d) => ({ id: d.id, kind: d.kind, name: d.name ?? districtKinds[d.kind].name, rect: d.px })),
  };
  const ctx = {
    rnd,
    layout,
    counts: {},
    brandCursor: {},
    must: (spec.mustHave ?? []).map((m) => ({ ...m, placed: false })),
    houseNumber: 10,
  };

  // ---- free ground between the roads and their sidewalks ----------------------------
  let free = blocksOf(roads, width, height, SIDEWALK).filter((b) => b.w >= UNIT * 4 && b.h >= UNIT * 4);

  // ---- the precinct ----------------------------------------------------------------
  const at = { x: (spec.station?.at?.[0] ?? 0.5) * spec.cell, y: (spec.station?.at?.[1] ?? 0.5) * spec.cell };
  const candidates = free
    .filter((b) => b.w >= PRECINCT.w + UNIT * 2 && b.h >= PRECINCT.h + 360)
    .map((b) => ({ b, road: roads.find((r) => r.axis === "h" && r.y + r.h + SIDEWALK === b.y && r.x <= b.x + b.w / 2 && r.x + r.w >= b.x + b.w / 2) }))
    .filter((c) => c.road)
    .sort((p, q) => Math.hypot(p.b.x + p.b.w / 2 - at.x, p.b.y - at.y) - Math.hypot(q.b.x + q.b.w / 2 - at.x, q.b.y - at.y));
  if (!candidates.length) throw new Error(`map "${spec.id}": no block fits the police station with a road along its north edge`);
  const { b: stationBlock, road: above } = candidates[0];
  const px = snap(stationBlock.x + (stationBlock.w - PRECINCT.w) / 2);
  const py = stationBlock.y + UNIT;
  layout.solids.push({ x: px, y: py, w: PRECINCT.w, h: PRECINCT.h, kind: "precinct" });
  layout.police = { garage: { x: px + PRECINCT.w / 2, y: above.y + above.h / 2 }, heading: Math.PI, ...(spec.police ?? {}) };
  free = free.filter((b) => b !== stationBlock);
  const below = py + PRECINCT.h + FACE + SIDEWALK;
  if (stationBlock.y + stationBlock.h - below >= 200) free.push({ x: stationBlock.x, y: below, w: stationBlock.w, h: stationBlock.y + stationBlock.h - below });

  // ---- building rows ----------------------------------------------------------------
  for (const F of free) fillBlock(F);

  // Anything the scenarios need that the dice did not place goes into a fitting plain building
  for (const m of ctx.must.filter((x) => !x.placed)) placeRequired(m);

  function nextBrand(template) {
    const list = brands[template];
    if (!list?.length) return undefined;
    const i = (ctx.brandCursor[template] = (ctx.brandCursor[template] ?? Math.floor(rnd() * list.length)) + 1);
    return list[i % list.length];
  }

  function addEstablishment(template, x, y, id) {
    const n = (ctx.counts[template] = (ctx.counts[template] ?? 0) + 1);
    const extra = {};
    const brand = nextBrand(template);
    if (brand) extra.facade = { ...brand };
    if (T_(template).kind === "residential") extra.number = String((ctx.houseNumber += 2));
    layout.establishments.push({ id: id ?? `${template}_${n}`, template, x, y, ...extra });
  }

  function placeRequired(m) {
    const tpl = T_(m.template);
    const wantRow = tpl.front === "s" ? "s" : "n";
    const pool = layout.solids
      .filter((s) => s.row === wantRow && s.w >= tpl.w + sideOf(tpl) * 2 && s.h + (wantRow === "s" ? FACE - southOf(tpl) : 0) >= tpl.h + northOf(tpl))
      .sort((a, b) => (districtAt(b.x, b.y).id === m.district) - (districtAt(a.x, a.y).id === m.district) || b.w * b.h - a.w * a.h);
    const s = pool[0];
    if (!s) throw new Error(`map "${spec.id}": nowhere to put required ${m.template}`);
    layout.solids.splice(layout.solids.indexOf(s), 1);
    const y = wantRow === "s" ? s.y + s.h + FACE - southOf(tpl) - tpl.h : s.y;
    addEstablishment(m.template, snap(s.x + (s.w - tpl.w) / 2), y, m.id);
    m.placed = true;
  }

  // A dead end stays a dead end: no vehicle lane may run across its turning area at the closed end
  function crossesDeadEnd(lane) {
    return roads.some((r) => {
      if (!r.deadEnd || !touchesRoad([r], lane)) return false;
      const end = r.axis === "v" ? (r.deadEnd === "hi" ? r.y + r.h : r.y) : r.deadEnd === "hi" ? r.x + r.w : r.x;
      const mid = r.axis === "v" ? lane.y + lane.h / 2 : lane.x + lane.w / 2;
      return Math.abs(end - mid) < 160;
    });
  }

  function fillBlock(F) {
    const center = { x: F.x + F.w / 2, y: F.y + F.h / 2 };
    const dk = kindAt(center.x, center.y);
    const district = districtAt(center.x, center.y);
    if (F.w < MIN_ROOM || F.h < dk.rowDepth[0] * 0.6) {
      openGround(F, dk);
      return;
    }
    const [dmin, dmax] = dk.rowDepth;
    const twoRows = F.h >= dmin * 2 + FACE + 40;
    if (!twoRows) {
      // one row, against whichever street suits what can front it
      const side = Object.keys(dk.north).length && rnd() < 0.4 ? "n" : "s";
      // a block only a little deeper than a row is used whole, so there is no dead strip behind the buildings
      const depth = snap(F.h <= dmax + 200 ? F.h : dmax);
      const row = side === "s" ? { side, top: F.y + F.h - depth, bottom: F.y + F.h, street: true } : { side, top: F.y, bottom: F.y + depth, street: depth >= F.h };
      packRow(F.x, F.x + F.w, row, dk, district);
      return;
    }
    // Rear lane between the rows. A vehicle service road when both ends open onto roads and the rows can
    // afford it: it has a 2-unit sidewalk on each side like any street, and the buildings stay off them.
    // The north row is shallow (its shop fronts are 280px deep) and the south row takes the rest.
    //   north row | wall allowance | sidewalk | lane | sidewalk | south row
    // Otherwise it is a pedestrian alley between two equal rows.
    let plan = null;
    if (rnd() < dk.lane) {
      const laneW = dk.laneWidth;
      const northDepth = snap(dk.northDepth);
      const laneY = F.y + northDepth + FACE + SIDEWALK;
      const southTop = laneY + laneW + SIDEWALK;
      const open = { x: F.x - SIDEWALK, y: laneY, w: F.w + SIDEWALK * 2, h: laneW };
      const ends = [{ x: open.x - 1, y: laneY, w: 2, h: laneW }, { x: open.x + open.w - 1, y: laneY, w: 2, h: laneW }];
      if (F.y + F.h - southTop >= Math.min(dmin, 240) && ends.every((e) => touchesRoad(roads, e)) && !crossesDeadEnd(open)) {
        roads.push({ ...open, axis: "h", name: "SERVICE LANE", kind: "service", lane: true });
        layout.alleys.push({ ...open, vehicle: true });
        plan = { north: { top: F.y, bottom: F.y + northDepth }, south: { top: southTop, bottom: F.y + F.h } };
      }
    }
    if (!plan) {
      const laneW = UNIT * 2;
      const depth = snap(Math.min(dmax, (F.h - FACE - laneW) / 2));
      const yard = F.h - FACE - laneW - depth * 2;
      const laneY = F.y + depth + FACE + snap(yard / 2);
      layout.alleys.push({ x: F.x, y: laneY, w: F.w, h: laneW, vehicle: false });
      plan = { north: { top: F.y, bottom: F.y + depth }, south: { top: Math.max(laneY + laneW, F.y + F.h - depth), bottom: F.y + F.h } };
    }
    packRow(F.x, F.x + F.w, { side: "n", ...plan.north }, dk, district);
    packRow(F.x, F.x + F.w, { side: "s", ...plan.south, street: true }, dk, district);
  }

  // Leftover space: parking, a yard, or just nothing
  function openGround(F, dk) {
    if (F.w >= 240 && F.h >= 160 && rnd() < 0.5) {
      const lot = { x: snap(F.x), y: snap(F.y), w: snap(F.w - 20), h: snap(F.h - 20) };
      if (lot.w >= 200 && lot.h >= 140) layout.lots.push(lot);
    }
    if (F.w >= 120 && F.h >= 120 && dk) nook(F);
  }

  function nook(F) {
    const kind = rnd() < 0.5 ? "dumpster" : "crate";
    layout.searchables.push({ table: kind, name: kind.toUpperCase(), kind, x: snap(F.x + F.w / 2), y: snap(F.y + F.h / 2) });
  }

  function packRow(x0, x1, row, dk, district) {
    const depth = row.bottom - row.top;
    const front = row.side;
    let cursor = x0;
    while (x1 - cursor >= MIN_ROOM) {
      // a block can straddle a district border, so what goes here is decided where the building stands
      district = districtAt(cursor + 120, (row.top + row.bottom) / 2);
      dk = districtKinds[district.kind];
      const pool = Object.entries(front === "s" ? dk.south : dk.north);
      const room = x1 - cursor;
      // the drawn south wall must end at the sidewalk edge wherever the row's south side meets a street
      const roomDepth = (tpl) => (row.street ? depth - southOf(tpl) : depth) - northOf(tpl);
      const fitsHere = (name) => T_(name).w + sideOf(T_(name)) * 2 <= room && T_(name).h <= roomDepth(T_(name));
      let template = null;
      let id;
      const must = ctx.must.find((m) => !m.placed && m.district === district.id && T_(m.template).front === front && fitsHere(m.template));
      if (must) {
        template = must.template;
        id = must.id;
        must.placed = true;
      } else if (rnd() < dk.open) {
        const w = Math.min(room, snap(200 + rnd() * 160));
        const area = { x: cursor, y: row.top, w, h: depth };
        openGround(area, dk);
        cursor += w;
        continue;
      } else if (pool.length && rnd() < dk.est) {
        const fits = pool.filter(([name]) => fitsHere(name));
        if (fits.length) {
          const total = fits.reduce((n, [, w]) => n + w, 0);
          let roll = rnd() * total;
          template = fits.find(([, w]) => (roll -= w) <= 0)?.[0] ?? fits[fits.length - 1][0];
        }
      }
      let w;
      if (template) {
        const tpl = T_(template);
        // the forecourt (if it has one) reaches out to each side and south, so the building sits inside it
        w = tpl.w + sideOf(tpl) * 2;
        const y = front === "s" ? row.bottom - southOf(tpl) - tpl.h : row.top;
        addEstablishment(template, cursor + sideOf(tpl), y, id);
      } else {
        const [wmin, wmax] = dk.solid.width;
        w = snap(Math.min(room, wmin + rnd() * (wmax - wmin)));
        if (room - w < dk.solid.minWidth) w = room;
        const back = rnd() < dk.solid.setback ? snap(40 + rnd() * 60) : 0;
        const height = depth - (row.street ? FACE : 0) - back;
        const top = front === "s" ? row.top : row.top + back;
        const solid = { x: cursor, y: top, w, h: Math.max(UNIT * 6, height), kind: "building", row: front, material: dk.solid.materials[Math.floor(rnd() * dk.solid.materials.length)] };
        if (dk.solid.signs.length && rnd() < 0.4) {
          solid.sign = dk.solid.signs[Math.floor(rnd() * dk.solid.signs.length)];
          solid.signColor = "#c9d2dc";
        }
        layout.solids.push(solid);
      }
      cursor += w;
      // Buildings never touch: there is always at least MIN_GAP of alley between them, sometimes wider
      const gap = rnd() < dk.gap.chance ? Math.max(MIN_GAP, dk.gap.width) : MIN_GAP;
      // (a gap after the last building of a row is just the sidewalk's edge, not an alley)
      if (cursor + gap + MIN_ROOM <= x1) layout.alleys.push({ x: cursor, y: row.top, w: gap, h: depth, vehicle: false });
      cursor += gap;
    }
  }

  // ---- street furniture -----------------------------------------------------------
  // roads that get lamps, parked cars and walkers (service lanes have sidewalks but are for driving through)
  const streets = roads.filter((r) => kindOf(r).sidewalk && kindOf(r).furniture !== false);
  const along = (r, t) => (r.axis === "h" ? { x: t, y: r.y + r.h / 2 } : { x: r.x + r.w / 2, y: t });
  const lengthOf = (r) => (r.axis === "h" ? r.w : r.h);
  const startOf = (r) => (r.axis === "h" ? r.x : r.y);
  const nearJunction = (r, t) =>
    crossingRoads(roads, r).some((o) => (r.axis === "h" ? t > o.x - 140 && t < o.x + o.w + 140 : t > o.y - 140 && t < o.y + o.h + 140));
  const inside = (x, y) => x > UNIT && y > UNIT && x < width - UNIT && y < height - UNIT;

  for (const r of streets) {
    let side = 0;
    let t = startOf(r) + 160;
    while (t < startOf(r) + lengthOf(r) - 100) {
      const p = along(r, t);
      const dk = kindAt(p.x, p.y);
      if (!nearJunction(r, t)) {
        const near = r.axis === "h" ? { x: snap(t), y: r.y - KERB_OFFSET } : { x: r.x - KERB_OFFSET, y: snap(t) };
        const far = r.axis === "h" ? { x: snap(t), y: r.y + r.h + KERB_OFFSET } : { x: r.x + r.w + KERB_OFFSET, y: snap(t) };
        const spot = side++ % 2 ? far : near;
        if (inside(spot.x, spot.y)) layout.lamps.push(spot);
      }
      t += dk.lampSpacing;
    }
  }

  // Cars parked against the kerb, clear of junctions; how many depends on the district
  const models = ["sedan", "muscle", "sports", "van"];
  for (const r of streets) {
    for (let t = startOf(r) + 200; t < startOf(r) + lengthOf(r) - 200; t += 200) {
      const p = along(r, t);
      const dk = kindAt(p.x, p.y);
      if (rnd() > (dk.carsPerKm * 200) / 1000 || nearJunction(r, t)) continue;
      const north = rnd() < 0.5;
      const car =
        r.axis === "h"
          ? { x: snap(t), y: north ? r.y + 22 : r.y + r.h - 22, angle: north ? 0 : Math.PI }
          : { x: north ? r.x + 24 : r.x + r.w - 24, y: snap(t), angle: north ? Math.PI / 2 : -Math.PI / 2 };
      if (layout.vehicles.some((v) => Math.hypot(v.x - car.x, v.y - car.y) < 160)) continue;
      const industrial = districtAt(p.x, p.y).kind === "industrial";
      layout.vehicles.push({ model: industrial && rnd() < 0.6 ? "van" : models[Math.floor(rnd() * models.length)], ...car, color: Math.floor(rnd() * 4), locked: rnd() < 0.4 });
    }
  }

  // Walkers on the pavements, and foot-patrol beats, by district
  for (const d of rects) {
    const dk = districtKinds[d.kind];
    const box = d.px ?? { x: 0, y: 0, w: width, h: height };
    const mpx = (box.w * box.h) / 1e6;
    const inBox = streets.filter((r) => {
      const c = r.axis === "h" ? r.y + r.h / 2 : r.x + r.w / 2;
      const [lo, hi] = r.axis === "h" ? [box.y, box.y + box.h] : [box.x, box.x + box.w];
      const [a, b] = r.axis === "h" ? [box.x, box.x + box.w] : [box.y, box.y + box.h];
      return c > lo && c < hi && Math.min(startOf(r) + lengthOf(r), b) - Math.max(startOf(r), a) > 500;
    });
    if (!inBox.length) continue;
    const spot = (r) => {
      const a = r.axis === "h" ? box.x : box.y;
      const b = r.axis === "h" ? box.x + box.w : box.y + box.h;
      const lo = Math.max(startOf(r), a) + 200;
      const hi = Math.min(startOf(r) + lengthOf(r), b) - 200;
      return { lo, hi, from: snap(lo + rnd() * Math.max(0, hi - lo - 400)) };
    };
    const walkers = Math.round(mpx * dk.pedestriansPerMpx);
    for (let i = 0; i < walkers; i++) {
      const r = inBox[Math.floor(rnd() * inBox.length)];
      const { from } = spot(r);
      const to = from + snap(300 + rnd() * 200);
      const a = r.axis === "h" ? r.y - UNIT : r.x - UNIT;
      const b = r.axis === "h" ? r.y + r.h + UNIT : r.x + r.w + UNIT;
      const line = rnd() < 0.5 ? a : b;
      const limit = r.axis === "h" ? height : width;
      if (line < 30 || line > limit - 30) continue;
      layout.pedestrians.push({ route: r.axis === "h" ? [{ x: from, y: line }, { x: to, y: line }] : [{ x: line, y: from }, { x: line, y: to }], district: d.id });
    }
    for (let i = 0; i < Math.ceil(dk.patrol); i++) {
      const r = inBox[Math.floor(rnd() * inBox.length)];
      const { from } = spot(r);
      const line = r.axis === "h" ? r.y - UNIT : r.x - UNIT;
      layout.beats.push({ x: r.axis === "h" ? from : line, y: r.axis === "h" ? line : from, radius: 220, weight: dk.patrol, district: d.id });
    }
  }
  // busiest districts get their patrols first
  layout.beats.sort((a, b) => b.weight - a.weight);

  // Searchable containers in the yards behind buildings
  for (const a of layout.alleys.filter((x) => !x.vehicle && x.w > x.h).slice(0, 14)) {
    if (rnd() < 0.35) {
      const kind = rnd() < 0.6 ? "dumpster" : "crate";
      layout.searchables.push({ table: kind, name: kind.toUpperCase(), kind, x: snap(a.x + rnd() * a.w), y: snap(a.y + a.h / 2) });
    }
  }
  // Searchables must stand on open ground, not inside a building or on a road
  layout.searchables = layout.searchables.filter((s) => !overlapsRoad(roads, { x: s.x - 20, y: s.y - 20, w: 40, h: 40 }) && !layout.solids.some((b) => s.x > b.x - 20 && s.x < b.x + b.w + 20 && s.y > b.y - 20 && s.y < b.y + b.h + FACE + 20) && !layout.establishments.some((e) => s.x > e.x - 20 && s.x < e.x + T_(e.template).w + 20 && s.y > e.y - 20 && s.y < e.y + T_(e.template).h + FACE + 20));

  // ---- the player and the stash lockers -------------------------------------------------
  const start = { x: (spec.start?.[0] ?? spec.cols / 2) * spec.cell, y: (spec.start?.[1] ?? spec.rows / 2) * spec.cell };
  const nearestRoad = (axis) =>
    streets.filter((r) => r.axis === axis).sort((a, b) => Math.abs((axis === "h" ? a.y + a.h / 2 : a.x + a.w / 2) - (axis === "h" ? start.y : start.x)) - Math.abs((axis === "h" ? b.y + b.h / 2 : b.x + b.w / 2) - (axis === "h" ? start.y : start.x)))[0];
  const mainH = nearestRoad("h");
  const mainV = nearestRoad("v");
  layout.playerStart = { x: mainV.x + mainV.w / 2, y: mainH.y + mainH.h / 2 };
  // The first locker is at the start junction: in the open ground past the sidewalk at its south-east corner,
  // or the next corner that is clear. Anything standing there (building, forecourt, road, lamp) rules a corner out.
  const reach = SIDEWALK + UNIT * 3;
  const corners = [
    { x: mainV.x + mainV.w + reach, y: mainH.y + mainH.h + reach }, // south-east
    { x: mainV.x - reach, y: mainH.y + mainH.h + reach }, // south-west
    { x: mainV.x + mainV.w + reach, y: mainH.y - reach }, // north-east
    { x: mainV.x - reach, y: mainH.y - reach }, // north-west
  ];
  const clear = (p) => {
    const box = { x: p.x - 40, y: p.y - 40, w: 80, h: 80 };
    const buildings = [
      ...layout.solids.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h + FACE })),
      ...layout.establishments.map((e) => {
        const tpl = T_(e.template);
        return { x: e.x - sideOf(tpl), y: e.y, w: tpl.w + sideOf(tpl) * 2, h: tpl.h + southOf(tpl) };
      }),
    ];
    return !overlapsRoad(roads, box) && !buildings.some((b) => box.x < b.x + b.w && b.x < box.x + box.w && box.y < b.y + b.h && b.y < box.y + box.h) && layout.lamps.every((l) => dist2(l, p) >= 60);
  };
  const dist2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const first = corners.find(clear) ?? sidewalkSpot(mainH, mainV.x - 220, -1, layout.lamps);
  layout.deposits.push({ name: "STASH LOCKER", ...first });
  const other = streets.filter((r) => r.axis === "v" && r !== mainV && meets(r, mainH)).sort((a, b) => Math.abs(a.x - mainV.x) - Math.abs(b.x - mainV.x))[0] ?? mainV;
  layout.deposits.push({ name: "STASH LOCKER", ...sidewalkSpot(mainH, other.x + other.w + 220, 1, layout.lamps) });

  return layout;
}
