// Road kit and generated maps: alignment, ring roads, size scaling, reachability, patrols.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { buildRoads, validateRoads, blocksOf, roadPatterns, UNIT } = await import("../scripts/data/heist/maps/RoadKit.js");
const { RING_INSET, ROAD_WIDTH } = await import("../scripts/data/heist/maps/RoadKit.js");
const { buildMap } = await import("../scripts/data/heist/maps/MapBuilder.js");
const { resolveMap, mapNames, defaultMap } = await import("../scripts/data/heist/maps/index.js");
const { mapSpecs, scaled, MAP_SCALE } = await import("../scripts/data/heist/maps/MapSpecs.js");
const { createHeistWorld } = await import("../scripts/heist-world.js");
const { establishmentTemplates } = await import("../scripts/data/heist/Establishments.js");
const { fileReport, openReports } = await import("../scripts/system/utils/heist/reports.js");

const DT = 1 / 30;
const sizes = [scaled(1), scaled(2), scaled(3), { width: 3600, height: 2400 }];

test("every road pattern aligns at every size: on the grid, full span, blocks between parallel roads", () => {
  for (const pattern of Object.keys(roadPatterns)) {
    for (const size of sizes) {
      const roads = buildRoads({ ...size, pattern });
      assert.deepEqual(validateRoads(roads, size.width, size.height, { minBlock: 360 }), [], `${pattern} ${size.width}x${size.height}`);
    }
  }
});

test("the validator catches roads that do not align", () => {
  const good = buildRoads({ ...scaled(2), pattern: "cross" });
  const bad = (edit) => validateRoads(good.map((r, i) => (i === 4 ? edit(r) : r)), 4800, 3600);
  assert.ok(bad((r) => ({ ...r, y: r.y + 7 })).length, "off the grid");
  assert.ok(bad((r) => ({ ...r, w: r.w - 200 })).length, "short of the ring");
  assert.ok(bad((r) => ({ ...r, y: 20 })).length, "overlapping the ring");
});

test("every pattern has a ring road on each map edge, so no road dead-ends", () => {
  for (const pattern of Object.keys(roadPatterns)) {
    const { width, height } = scaled(2);
    const roads = buildRoads({ width, height, pattern });
    const ring = roads.filter((r) => r.kind === "ring");
    assert.equal(ring.length, 4);
    // inset from the edge by a sidewalk and the edge wall, so there is pavement outside the ring
    assert.ok(ring.some((r) => r.axis === "h" && r.y === RING_INSET) && ring.some((r) => r.axis === "h" && r.y + r.h === height - RING_INSET));
    assert.ok(ring.some((r) => r.axis === "v" && r.x === RING_INSET) && ring.some((r) => r.axis === "v" && r.x + r.w === width - RING_INSET));
    // every street runs ring to ring
    for (const r of roads.filter((x) => x.kind === "street")) {
      assert.ok(r.axis === "h" ? r.x === 0 && r.w === width : r.y === 0 && r.h === height, `${pattern}: ${r.name} meets the ring at both ends`);
    }
  }
});

test("patterns differ, and the cross pattern is the original layout's shape", () => {
  const count = (p) => blocksOf(buildRoads({ ...scaled(2), pattern: p }), 4800, 3600).length;
  assert.ok(new Set(Object.keys(roadPatterns).map(count)).size === Object.keys(roadPatterns).length, "different block counts");
  const cross = buildRoads({ ...scaled(2), pattern: "cross" }).filter((r) => r.kind === "street");
  assert.equal(cross.filter((r) => r.axis === "h").length, 1);
  assert.equal(cross.filter((r) => r.axis === "v").length, 2);
});

test("the default map is twice the prototype's size in each direction, from one number", () => {
  assert.equal(defaultMap, "downtown");
  const m = resolveMap();
  assert.equal(MAP_SCALE, 2);
  assert.deepEqual([m.width, m.height], [2400 * MAP_SCALE, 1800 * MAP_SCALE]);
  const big = buildMap({ ...mapSpecs.uptown, size: scaled(3) });
  assert.deepEqual([big.width, big.height], [7200, 5400]);
  assert.deepEqual(validateRoads(big.roads, big.width, big.height), []);
});

function overlap(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

test("generated maps: content is on the grid and nothing overlaps roads or other buildings", () => {
  for (const name of Object.keys(mapSpecs)) {
    const m = resolveMap(name);
    const footprints = [
      ...m.solids.map((s) => ({ ...s, what: "solid" })),
      ...m.establishments.map((e) => {
        const tpl = establishmentTemplates[e.template];
        return { x: e.x, y: e.y, w: tpl.w, h: tpl.h, what: e.id };
      }),
    ];
    for (const f of footprints) {
      assert.ok(f.x % UNIT === 0 && f.y % UNIT === 0 && f.w % UNIT === 0, `${name}: ${f.what} on the grid`);
      assert.ok(f.x >= 0 && f.y >= 0 && f.x + f.w <= m.width && f.y + f.h <= m.height, `${name}: ${f.what} inside the map`);
      for (const r of m.roads) assert.ok(!overlap(f, r), `${name}: ${f.what} sits on ${r.name}`);
    }
    for (let i = 0; i < footprints.length; i++) {
      for (let j = i + 1; j < footprints.length; j++) assert.ok(!overlap(footprints[i], footprints[j]), `${name}: ${footprints[i].what} and ${footprints[j].what} overlap`);
    }
    for (const required of ["corner_store", "petrol", "jewellers"]) assert.ok(m.establishments.some((e) => e.id === required), `${name}: has ${required}`);
    assert.equal(m.solids.filter((s) => s.kind === "precinct").length, 1);
  }
});

test("generated maps: the player, the stash lockers and every shop door are reachable on foot, and the police garage on a road", () => {
  for (const name of Object.keys(mapSpecs)) {
    const world = createHeistWorld({ headless: true, seed: 3, map: name });
    const { nav, layout } = world;
    const from = layout.playerStart;
    for (const d of layout.deposits) assert.ok(nav.findPath(from.x, from.y, d.x, d.y).length, `${name}: locker at ${d.x},${d.y}`);
    const est = world.entityManager.world.filter((e) => e.getComponent("EstablishmentComponent"));
    assert.equal(est.length, layout.establishments.length);
    for (const e of est) {
      for (const exit of e.getComponent("EstablishmentComponent").exits) {
        const to = { x: exit.x + exit.nx * 36, y: exit.y + exit.ny * 36 };
        const path = nav.findPath(from.x, from.y, to.x, to.y);
        const end = path[path.length - 1];
        assert.ok(end && Math.hypot(end.x - to.x, end.y - to.y) < 40, `${name}: ${e.id} ${exit.label} door is reachable`);
      }
    }
    const g = layout.police.garage;
    assert.ok(nav.road[nav.cellOf(g.y) * nav.cols + nav.cellOf(g.x)], `${name}: garage is on a road`);
  }
});

test("a car can drive the whole ring road without turning round", () => {
  for (const name of Object.keys(mapSpecs)) {
    const world = createHeistWorld({ headless: true, seed: 3, map: name });
    const { nav, layout } = world;
    const ring = layout.roads.filter((r) => r.kind === "ring");
    const n = ring.find((r) => r.axis === "h" && r.y === RING_INSET);
    const s = ring.find((r) => r.axis === "h" && r.y > RING_INSET);
    const w = ring.find((r) => r.axis === "v" && r.x === RING_INSET);
    const corner = (h, v) => ({ x: v.x + v.w / 2, y: h.y + h.h / 2 });
    const nw = corner(n, w);
    const sw = corner(s, w);
    const path = nav.findPath(nw.x, nw.y, sw.x, sw.y, { roadOnly: true, radius: 14 });
    assert.ok(path.length, `${name}: road route round the ring corner`);
    // every waypoint stays on tarmac
    for (const p of path) assert.ok(nav.road[nav.cellOf(p.y) * nav.cols + nav.cellOf(p.x)], `${name}: ${p.x},${p.y} on road`);
  }
});

test("patrol cars keep moving on every map and stay on the roads", () => {
  for (const name of Object.keys(mapSpecs)) {
    const world = createHeistWorld({ headless: true, seed: 5, map: name });
    const cars = world.entityManager.world.filter((e) => e.getComponent("VehicleComponent")?.kind === "police");
    assert.ok(cars.length >= 2, `${name}: patrol cars exist`);
    const last = cars.map((c) => ({ ...c.getComponent("Position") }));
    const moved = cars.map(() => 0);
    let off = 0;
    let samples = 0;
    for (let i = 0; i < 240 / DT; i++) {
      world.step(DT);
      if (i % 30) continue;
      cars.forEach((c, k) => {
        const p = c.getComponent("Position");
        moved[k] += Math.hypot(p.x - last[k].x, p.y - last[k].y);
        last[k] = { x: p.x, y: p.y };
        const r = world.nav.nearestFree(p.x, p.y, true);
        samples++;
        if (!r || Math.hypot(r.x - p.x, r.y - p.y) > 30) off++;
      });
    }
    moved.forEach((m) => assert.ok(m > 1500, `${name}: a patrol car covered ${Math.round(m)}px in 4 minutes`));
    assert.ok(off / samples < 0.2, `${name}: ${off}/${samples} samples off the road`);
  }
});

test("on the big default map a report far from the station is answered by the nearest patrols, and the station supplies the rest", () => {
  const world = createHeistWorld({ headless: true, seed: 9 });
  assert.equal(world.layout.width, 4800);
  const foot = world.entityManager.world.filter((e) => e.hasComponent("PoliceTaskComponent")).length;
  assert.equal(foot, 3 * MAP_SCALE + 2, "baseline foot presence scales with the map");
  const shop = world.layout.establishments.find((e) => e.id === "corner_store");
  fileReport({
    source: "witness",
    facts: [{ type: "robbery", how: "saw", x: shop.x + 200, y: shop.y + 300, t: 0, perpId: null, tags: [], severity: 1 }],
    location: { x: shop.x + 200, y: shop.y + 300 },
  });
  const report = openReports()[0].getComponent("CrimeReportComponent");
  let arrived = false;
  for (let i = 0; i < 240 / DT && !arrived; i++) {
    world.step(DT);
    arrived = world.entityManager.world.some((e) => {
      const t = e.getComponent("PoliceTaskComponent");
      return t && t.reportId === report.id && t.mode !== "investigate" && Math.hypot(e.getComponent("Position").x - (shop.x + 200), e.getComponent("Position").y - (shop.y + 300)) < 400;
    });
  }
  assert.ok(report.unitsSent > 0, "units were assigned");
  assert.ok(arrived, "and an officer reached a scene across the bigger map");
});

test("the ring road has a walkable sidewalk outside it, not the map edge", () => {
  const world = createHeistWorld({ headless: true, seed: 3, map: "downtown" });
  const { nav, layout } = world;
  const north = layout.roads.find((r) => r.kind === "ring" && r.axis === "h" && r.y === RING_INSET);
  assert.equal(north.h, ROAD_WIDTH);
  const x = 1000;
  // outside the kerb: 40px of sidewalk you can stand on, then the 20px edge wall
  assert.equal(nav.isBlockedAt(x, north.y - 20), false, "sidewalk is walkable");
  assert.equal(nav.isBlockedAt(x, north.y - 50), true, "edge wall beyond it");
  assert.ok(nav.findPath(x, north.y - 20, x + 600, north.y - 20).length, "you can walk along it");
  assert.equal(RING_INSET, 60);
});
