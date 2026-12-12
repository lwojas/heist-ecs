// Road prefabs. A map's roads are never typed in by hand: they come from a
// pattern (where the streets go, as fractions of the map) plus a ring road, all
// snapped to the 20px unit grid, so junctions line up by construction.
//
// Rules every kit road obeys (checked by validateRoads, and by the tests):
//  - every edge sits on the unit grid, every road is `roadWidth` wide;
//  - horizontal roads span the whole map width, vertical ones the whole height,
//    so every road ends in the ring road (which has its own sidewalk outside it) and every crossing is a
//    true junction (no dead ends, nothing half-way across a junction);
//  - parallel roads leave a block of at least `minBlock` between them.
export const UNIT = 20;
export const ROAD_WIDTH = 120;
// The ring road sits this far in from the map edge: a 40px sidewalk outside its kerb, then the
// 20px edge wall the nav grid blocks. 0 puts the ring on the very edge (no pavement).
export const RING_INSET = UNIT * 3;

const snap = (v) => Math.round(v / UNIT) * UNIT;

// Where the interior streets run, as fractions of the space inside the ring.
// A pattern is data: add one here and every map can use it.
export const roadPatterns = {
  // Just the ring road (a designed map adds its own streets)
  none: { h: [], v: [] },
  // One long avenue crossed by two streets (the original prototype layout)
  cross: { h: [0.5], v: [0.36, 0.71] },
  // An even grid of nine blocks
  grid: { h: [1 / 3, 2 / 3], v: [1 / 3, 2 / 3] },
  // One main street down the middle with three side streets off it
  spine: { h: [0.25, 0.5, 0.75], v: [0.5] },
};

const NAMES = {
  h: ["MERCER AVE", "HALE ST", "ORCHARD ST", "WELLS AVE", "PRIOR ST"],
  v: ["4TH ST", "DUNMORE ST", "KESTREL RD", "LOWELL ST", "ABBOT ST"],
  ring: { n: "NORTH RING", s: "SOUTH RING", w: "WEST RING", e: "EAST RING" },
};

// Builds the road list for a map. Returns plain { x, y, w, h, axis, name, kind } rects.
export function buildRoads({ width, height, pattern = "cross", roadWidth = ROAD_WIDTH, ring = true, ringInset = RING_INSET, minBlock = 360 }) {
  const def = roadPatterns[pattern];
  if (!def) throw new Error(`unknown road pattern "${pattern}" (have ${Object.keys(roadPatterns).join(", ")})`);
  const roads = [];
  const rw = snap(roadWidth);
  const inset = ring ? snap(ringInset) : 0;
  // The interior streets live between the ring roads (or the map edge if there is no ring)
  const inner = (size) => ({ from: ring ? inset + rw : 0, to: ring ? size - inset - rw : size });
  const place = (axis, fractions, size) => {
    const { from, to } = inner(size);
    const centres = [];
    for (const f of fractions) {
      const origin = snap(from + f * (to - from) - rw / 2);
      const prev = centres[centres.length - 1];
      // A street too close to the one before it (or the ring) would leave an unusable sliver
      const gapBefore = prev === undefined ? origin - from : origin - (prev + rw);
      const gapAfter = to - (origin + rw);
      if (gapBefore < minBlock || gapAfter < minBlock * (fractions.indexOf(f) === fractions.length - 1 ? 1 : 0)) continue;
      centres.push(origin);
    }
    return centres;
  };
  const hs = place("h", def.h, height);
  const vs = place("v", def.v, width);
  if (ring) {
    roads.push(
      { x: 0, y: inset, w: width, h: rw, axis: "h", name: NAMES.ring.n, kind: "ring" },
      { x: 0, y: height - inset - rw, w: width, h: rw, axis: "h", name: NAMES.ring.s, kind: "ring" },
      { x: inset, y: 0, w: rw, h: height, axis: "v", name: NAMES.ring.w, kind: "ring" },
      { x: width - inset - rw, y: 0, w: rw, h: height, axis: "v", name: NAMES.ring.e, kind: "ring" },
    );
  }
  hs.forEach((y, i) => roads.push({ x: 0, y, w: width, h: rw, axis: "h", name: NAMES.h[i % NAMES.h.length], kind: "street" }));
  vs.forEach((x, i) => roads.push({ x, y: 0, w: rw, h: height, axis: "v", name: NAMES.v[i % NAMES.v.length], kind: "street" }));
  return roads;
}

// Road kinds. Every road is a rectangle; the kind says how it is drawn and used.
//   ring, arterial  the main routes; sidewalks, lane markings and crosswalks
//   street          local streets: narrower, same dressing
//   service         vehicle lanes behind buildings: sidewalks like any street (people walk along them
//                   too), but no markings, crosswalks, lamps or parked cars (they are for driving through)
// A pedestrian-only alley is not a road at all (cars never route down it): it is just ground
// kept clear between buildings (see layout.alleys).
export const roadKinds = {
  ring: { width: ROAD_WIDTH, sidewalk: true, marking: true, crosswalk: true, label: true },
  arterial: { width: ROAD_WIDTH, sidewalk: true, marking: true, crosswalk: true, label: true },
  street: { width: 100, sidewalk: true, marking: true, crosswalk: true, label: true },
  service: { width: 80, sidewalk: true, furniture: false, marking: false, crosswalk: false, label: false },
};
export const kindOf = (r) => roadKinds[r.kind] ?? roadKinds.arterial;

const overlapLen = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);

// Do two roads of different axes meet (cross, or one ends against the other)?
export function meets(a, b) {
  if (a.axis === b.axis) return false;
  return overlapLen(a.x, a.x + a.w, b.x, b.x + b.w) >= 0 && overlapLen(a.y, a.y + a.h, b.y, b.y + b.h) >= 0 && (a.w * a.h > 0) && (b.w * b.h > 0) &&
    (overlapLen(a.x, a.x + a.w, b.x, b.x + b.w) > 0 || overlapLen(a.y, a.y + a.h, b.y, b.y + b.h) > 0);
}

// The roads of the other axis that actually meet this one (what a curb must be cut for)
export const crossingRoads = (roads, r) => roads.filter((o) => meets(r, o));

// Every junction, and which arms of each road continue past it, so crosswalks and
// tactile paving are only drawn where there is a road to cross
export function junctionsOf(roads) {
  const out = [];
  for (const h of roads.filter((r) => r.axis === "h")) {
    for (const v of roads.filter((r) => r.axis === "v")) {
      if (!meets(h, v)) continue;
      out.push({
        h,
        v,
        // vertical road continues north / south of the horizontal one; horizontal one west / east of the vertical
        arms: { n: v.y < h.y, s: v.y + v.h > h.y + h.h, w: h.x < v.x, e: h.x + h.w > v.x + v.w },
        crosswalk: kindOf(h).crosswalk && kindOf(v).crosswalk,
      });
    }
  }
  return out;
}

// The ground between the roads: free rectangles that tile the map minus the roads
// (each inflated by `inflate`, e.g. the sidewalk). Works for roads that stop part-way:
// the map is cut along every road edge, cells inside a road are dropped, and the
// remaining cells are merged back into the largest rectangles.
export function blocksOf(roads, width, height, inflate = 0) {
  const rects = roads.map((r) => ({ x: r.x - inflate, y: r.y - inflate, w: r.w + inflate * 2, h: r.h + inflate * 2 }));
  const xs = [...new Set([0, width, ...rects.flatMap((r) => [r.x, r.x + r.w])])].filter((v) => v >= 0 && v <= width).sort((a, b) => a - b);
  const ys = [...new Set([0, height, ...rects.flatMap((r) => [r.y, r.y + r.h])])].filter((v) => v >= 0 && v <= height).sort((a, b) => a - b);
  const free = ys.slice(0, -1).map((y0, j) =>
    xs.slice(0, -1).map((x0, i) => {
      const cx = (x0 + xs[i + 1]) / 2;
      const cy = (y0 + ys[j + 1]) / 2;
      return !rects.some((r) => cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h);
    }),
  );
  // merge: grow each unclaimed cell right, then down, as far as the cells stay free
  const taken = free.map((row) => row.map(() => false));
  const out = [];
  for (let j = 0; j < free.length; j++) {
    for (let i = 0; i < free[j].length; i++) {
      if (!free[j][i] || taken[j][i]) continue;
      let i2 = i;
      while (i2 + 1 < free[j].length && free[j][i2 + 1] && !taken[j][i2 + 1]) i2++;
      let j2 = j;
      grow: while (j2 + 1 < free.length) {
        for (let k = i; k <= i2; k++) if (!free[j2 + 1][k] || taken[j2 + 1][k]) break grow;
        j2++;
      }
      for (let b = j; b <= j2; b++) for (let a = i; a <= i2; a++) taken[b][a] = true;
      out.push({ x: xs[i], y: ys[j], w: xs[i2 + 1] - xs[i], h: ys[j2 + 1] - ys[j] });
    }
  }
  return out;
}

// Returns a list of problems (empty = the roads align). Used by the builder and the tests.
export function validateRoads(roads, width, height, { minBlock = 0 } = {}) {
  const problems = [];
  for (const r of roads) {
    for (const k of ["x", "y", "w", "h"]) if (r[k] % UNIT !== 0) problems.push(`${r.name}: ${k}=${r[k]} is off the ${UNIT}px grid`);
    if (r.axis === "h" && (r.x !== 0 || r.w !== width)) problems.push(`${r.name}: horizontal road does not span the map`);
    if (r.axis === "v" && (r.y !== 0 || r.h !== height)) problems.push(`${r.name}: vertical road does not span the map`);
    if (r.x < 0 || r.y < 0 || r.x + r.w > width || r.y + r.h > height) problems.push(`${r.name}: outside the map`);
  }
  for (const axis of ["h", "v"]) {
    const list = roads.filter((r) => r.axis === axis).sort((a, b) => (axis === "v" ? a.x - b.x : a.y - b.y));
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1];
      const b = list[i];
      const gap = axis === "v" ? b.x - (a.x + a.w) : b.y - (a.y + a.h);
      if (gap < 0) problems.push(`${a.name} overlaps ${b.name}`);
      else if (gap < minBlock) problems.push(`${a.name} and ${b.name} leave only ${gap}px between them`);
    }
  }
  if (!roads.some((r) => r.axis === "h") || !roads.some((r) => r.axis === "v")) problems.push("needs at least one road each way");
  return problems;
}

// For designed networks (streets that stop part-way). Every road end must meet another road,
// unless the road is flagged deadEnd; the whole network must be one connected piece.
export function validateNetwork(roads, width, height) {
  const problems = [];
  for (const r of roads) {
    for (const k of ["x", "y", "w", "h"]) if (r[k] % UNIT !== 0) problems.push(`${r.name}: ${k}=${r[k]} is off the ${UNIT}px grid`);
    if (r.x < 0 || r.y < 0 || r.x + r.w > width || r.y + r.h > height) problems.push(`${r.name}: outside the map`);
    if (r.kind !== "service" && kindOf(r).sidewalk && Math.min(r.w, r.h) < 100) problems.push(`${r.name}: too narrow (${Math.min(r.w, r.h)}px) for a street`);
    if (r.kind === "service" && Math.min(r.w, r.h) < 80) problems.push(`${r.name}: too narrow (${Math.min(r.w, r.h)}px) for a vehicle lane`);
    const horizontal = r.axis === "h";
    for (const end of ["lo", "hi"]) {
      const atEdge = end === "lo" ? (horizontal ? r.x : r.y) <= 0 : (horizontal ? r.x + r.w : r.y + r.h) >= (horizontal ? width : height);
      if (atEdge) continue;
      // a probe just beyond this end
      const probe = horizontal
        ? { x: end === "lo" ? r.x - 2 : r.x + r.w, y: r.y, w: 2, h: r.h, axis: "h" }
        : { x: r.x, y: end === "lo" ? r.y - 2 : r.y + r.h, w: r.w, h: 2, axis: "v" };
      const meetsOther = roads.some((o) => o !== r && o.axis !== r.axis && probe.x < o.x + o.w && o.x < probe.x + probe.w && probe.y < o.y + o.h && o.y < probe.y + probe.h);
      const intended = r.deadEnd === end;
      if (!meetsOther && !intended) problems.push(`${r.name}: its ${end === "lo" ? "start" : "end"} dead-ends by accident`);
      if (meetsOther && intended) problems.push(`${r.name}: flagged dead end but meets a road`);
    }
  }
  for (const axis of ["h", "v"]) {
    const list = roads.filter((r) => r.axis === axis);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const ex = axis === "h" ? [Math.max(a.x, b.x), Math.min(a.x + a.w, b.x + b.w)] : [Math.max(a.y, b.y), Math.min(a.y + a.h, b.y + b.h)];
        if (ex[1] <= ex[0]) continue; // do not run side by side
        const gap = axis === "h" ? Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h) : Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
        if (gap < 0) problems.push(`${a.name} overlaps ${b.name}`);
        else if (gap < 260) problems.push(`${a.name} and ${b.name} run ${gap}px apart: too close for a block`);
      }
    }
  }
  // one connected network
  const seen = new Set([roads[0]]);
  const queue = [roads[0]];
  while (queue.length) {
    const r = queue.pop();
    for (const o of roads) if (!seen.has(o) && meets(r, o)) { seen.add(o); queue.push(o); }
  }
  for (const r of roads) if (!seen.has(r)) problems.push(`${r.name} is not connected to the rest of the road network`);
  return problems;
}
