// The designed default city: road hierarchy, alleys, districts, navigation, and the heist loop in it.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { validateNetwork, meets, kindOf } = await import("../scripts/data/heist/maps/RoadKit.js");
const { roadGraph, roadRoute } = await import("../scripts/system/utils/heist/roadGraph.js");
const { establishmentTemplates: T, apronOf, yardOf } = await import("../scripts/data/heist/Establishments.js");
const { spawnPoliceCar } = await import("../scripts/system/utils/heist/fleet.js");
const { interactionActions } = await import("../scripts/system/utils/heist/interactions.js");
const { openReports } = await import("../scripts/system/utils/heist/reports.js");
const { trackSuspect } = await import("../scripts/system/utils/heist/incidents.js");

const DT = 1 / 30;
const world0 = createHeistWorld({ headless: true, seed: 4 }); // default map
const { layout } = world0;
const nonRing = layout.roads.filter((r) => r.kind !== "ring");
const area = (r) => (r.w * r.h) / 1e6;

// ---- Pass 2: road hierarchy ------------------------------------------------------------------

test("the road network is valid and has all four tiers", () => {
  assert.deepEqual(validateNetwork(layout.roads, layout.width, layout.height), []);
  const kinds = new Set(layout.roads.map((r) => r.kind));
  for (const k of ["ring", "arterial", "street", "service"]) assert.ok(kinds.has(k), `has ${k} roads`);
});

test("there are as many horizontal connections as vertical ones, and not every street runs the whole map", () => {
  const hs = nonRing.filter((r) => r.axis === "h" && r.kind !== "service");
  const vs = nonRing.filter((r) => r.axis === "v" && r.kind !== "service");
  assert.ok(hs.length >= 5, `${hs.length} horizontal streets`);
  assert.ok(hs.length >= vs.length, `${hs.length} horizontal vs ${vs.length} vertical`);
  assert.ok(nonRing.some((r) => r.kind !== "service" && (r.axis === "h" ? r.w < layout.width * 0.8 : r.h < layout.height * 0.8)), "some streets stop at a T junction");
  // service lanes add horizontal vehicle routes through the blocks
  assert.ok(layout.roads.filter((r) => r.kind === "service" && r.axis === "h").length >= 3);
});

test("every arterial meets the ring road or another arterial at both ends", () => {
  for (const r of layout.roads.filter((x) => x.kind === "arterial")) {
    const probe = (end) => (r.axis === "h" ? { x: end === 0 ? r.x - 2 : r.x + r.w, y: r.y, w: 2, h: r.h } : { x: r.x, y: end === 0 ? r.y - 2 : r.y + r.h, w: r.w, h: 2 });
    const atEdge = [(r.axis === "h" ? r.x : r.y) <= 0, (r.axis === "h" ? r.x + r.w : r.y + r.h) >= (r.axis === "h" ? layout.width : layout.height)];
    [0, 1].forEach((end) => {
      const p = probe(end);
      const met = layout.roads.some((o) => o !== r && o.axis !== r.axis && ["ring", "arterial"].includes(o.kind) && p.x < o.x + o.w && o.x < p.x + p.w && p.y < o.y + o.h && o.y < p.y + p.h);
      assert.ok(atEdge[end] || met, `${r.name} end ${end}`);
    });
  }
});

// ---- Pass 6: navigation -----------------------------------------------------------------------

test("no accidental dead ends: the only dead end in the vehicle network is the loading court", () => {
  const graph = roadGraph(layout.roads);
  const stubs = graph.nodes.filter((n) => n.edges.length === 1);
  assert.deepEqual(stubs.map((n) => n.dead), stubs.map(() => true), "every one-way node is a flagged dead end");
  assert.equal(stubs.length, layout.roads.filter((r) => r.deadEnd).length);
  assert.equal(layout.roads.filter((r) => r.deadEnd).length, 1);
});

test("alleys are classified: vehicle lanes are real roads open at both ends, pedestrian alleys are narrow and not roads", () => {
  const vehicle = layout.alleys.filter((a) => a.vehicle);
  const walking = layout.alleys.filter((a) => !a.vehicle);
  assert.ok(vehicle.length >= 3 && walking.length >= 5, `${vehicle.length} vehicle lanes, ${walking.length} pedestrian alleys`);
  for (const a of vehicle) {
    assert.ok(Math.min(a.w, a.h) >= 80, "wide enough for two cars to pass");
    const road = layout.roads.find((r) => r.kind === "service" && r.x === a.x && r.y === a.y && r.w === a.w);
    assert.ok(road, "is a service road");
    const ends = [{ x: a.x - 1, y: a.y, w: 2, h: a.h }, { x: a.x + a.w - 1, y: a.y, w: 2, h: a.h }];
    for (const e of ends) assert.ok(layout.roads.some((r) => r !== road && r.axis === "v" && e.x < r.x + r.w && r.x < e.x + e.w && e.y < r.y + r.h && r.y < e.y + e.h), "meets a road at each end");
  }
  const { nav } = world0;
  for (const a of walking) {
    assert.ok(Math.min(a.w, a.h) < 80, "too narrow for a car");
    assert.ok(!layout.roads.some((r) => a.x < r.x + r.w && r.x < a.x + a.w && a.y < r.y + r.h && r.y < a.y + a.h), "not on a road");
    const mid = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
    const road = nav.nearestFree(mid.x, mid.y, true);
    assert.ok(Math.hypot(road.x - mid.x, road.y - mid.y) > 30, "a car's road-only routing does not enter it");
  }
});

test("pedestrian alleys can be walked", () => {
  const { nav } = world0;
  const from = layout.playerStart;
  let walked = 0;
  for (const a of layout.alleys.filter((x) => !x.vehicle)) {
    const mid = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
    const path = nav.findPath(from.x, from.y, mid.x, mid.y);
    const end = path[path.length - 1];
    if (end && Math.hypot(end.x - mid.x, end.y - mid.y) < 40) walked++;
  }
  const total = layout.alleys.filter((x) => !x.vehicle).length;
  assert.ok(walked / total >= 0.9, `${walked}/${total} pedestrian alleys reachable on foot`);
});

// A police car drives a route from a standing start; returns what happened
function drive(world, start, angle, points, seconds = 60) {
  const car = spawnPoliceCar({ x: start.x, y: start.y, angle, officers: 2, weapon: "pistol", origin: "baseline", unit: 900 + Math.floor(Math.random() * 1e6) });
  const v = car.getComponent("VehicleComponent");
  v.path = points;
  v.pathIndex = 0;
  v.aim = points[points.length - 1];
  const health0 = v.health;
  let t = 0;
  while (t < seconds && !v.arrived) {
    world.step(DT);
    t += DT;
  }
  const pos = car.getComponent("Position");
  const end = points[points.length - 1];
  return { v, t, arrived: v.arrived, near: Math.hypot(pos.x - end.x, pos.y - end.y), recoveries: v.recoveries ?? 0, damage: health0 - v.health };
}

test("cars turn into a service lane, drive it and turn out the other end without getting stuck", () => {
  const world = createHeistWorld({ headless: true, seed: 4 });
  // park the patrols so they are not in the way
  for (const e of [...world.entityManager.world]) if (e.getComponent("VehicleComponent")?.patrol) e.getComponent("VehicleComponent").patrol = false;
  const lanes = world.layout.roads.filter((r) => r.kind === "service" && !r.deadEnd && r.lane);
  assert.ok(lanes.length >= 3);
  for (const lane of lanes) {
    const left = world.layout.roads.find((r) => r.axis === "v" && r.x + r.w === lane.x);
    const right = world.layout.roads.find((r) => r.axis === "v" && r.x === lane.x + lane.w);
    assert.ok(left && right, "lane runs between two vertical roads");
    const cy = lane.y + lane.h / 2;
    const lx = left.x + left.w / 2;
    const rx = right.x + right.w / 2;
    // enter from the north along the left road, turn in, drive the lane, turn out south on the right road
    const r = drive(world, { x: lx, y: cy - 260 }, Math.PI / 2, [{ x: lx, y: cy }, { x: rx, y: cy }, { x: rx, y: cy + 260 }]);
    assert.ok(r.arrived, `lane at y=${lane.y}: did not get through in ${r.t.toFixed(0)}s (${Math.round(r.near)}px short, ${r.recoveries} recoveries)`);
    assert.ok(r.recoveries <= 2, `lane at y=${lane.y}: ${r.recoveries} recoveries`);
  }
});

test("the loading court is an intentional dead end that a car can enter and leave", () => {
  const world = createHeistWorld({ headless: true, seed: 4 });
  for (const e of [...world.entityManager.world]) if (e.getComponent("VehicleComponent")?.patrol) e.getComponent("VehicleComponent").patrol = false;
  const court = world.layout.roads.find((r) => r.deadEnd);
  const cx = court.x + court.w / 2;
  const mouth = world.layout.roads.find((r) => r.axis === "h" && r.kind === "arterial" && r.y + r.h === court.y);
  const my = mouth.y + mouth.h / 2;
  const bottom = court.y + court.h - 60;
  // drive in to the end, then back out onto the avenue and away
  const r = drive(world, { x: cx - 0, y: my }, Math.PI / 2, [{ x: cx, y: bottom }, { x: cx, y: my + 20 }, { x: cx - 300, y: my }], 90);
  assert.ok(r.arrived, `got in and out (${Math.round(r.near)}px short, ${r.recoveries} recoveries)`);
});

test("routes between districts have alternatives: losing the ring and any one other road keeps the districts connected", () => {
  const anchors = {};
  for (const d of layout.districts.filter((x) => x.rect)) anchors[d.id] = { x: d.rect.x + d.rect.w / 2, y: d.rect.y + d.rect.h / 2 };
  anchors.residential = { x: 700, y: 1800 };
  const connected = (roads) => {
    const ids = Object.keys(anchors);
    return ids.every((a) => ids.every((b) => a === b || roadRoute(roads, anchors[a], anchors[b], { avoidDead: true }).length > 0));
  };
  const withoutRing = layout.roads.filter((r) => r.kind !== "ring");
  assert.ok(connected(withoutRing), "connected without the ring");
  const mainRoutes = withoutRing.filter((r) => r.kind === "arterial" || r.kind === "street");
  const fragile = mainRoutes.filter((r) => !connected(withoutRing.filter((o) => o !== r))).map((r) => r.name);
  assert.deepEqual(fragile, [], `no single road other than the ring is the only way between districts (${fragile.join(", ")})`);
});

// ---- Pass 3 & 5: districts and variety ---------------------------------------------------------

test("districts differ: downtown is the densest and the busiest, industrial the emptiest", () => {
  const byId = Object.fromEntries(layout.districts.map((d) => [d.id, d]));
  assert.ok(layout.districts.length >= 4 && layout.districts.length <= 5);
  const inRect = (d, p) => d.rect && p.x >= d.rect.x && p.x < d.rect.x + d.rect.w && p.y >= d.rect.y && p.y < d.rect.y + d.rect.h;
  const walkers = (id) => layout.pedestrians.filter((p) => p.district === id).length;
  const perMpx = (id) => walkers(id) / (id === "residential" ? 8 : area(byId[id].rect));
  assert.ok(perMpx("downtown") > perMpx("industrial"), "more pedestrians downtown than in the industrial area");
  assert.ok(perMpx("downtown") > perMpx("residential"));
  const ests = (id) => layout.establishments.filter((e) => inRect(byId[id], e));
  const estDensity = (id) => ests(id).length / area(byId[id].rect);
  assert.ok(estDensity("downtown") > estDensity("industrial"), "more businesses downtown");
  assert.ok(ests("downtown").some((e) => ["jewellery_store", "bank", "electronics"].includes(e.template)), "high-value businesses downtown");
  assert.ok(ests("industrial").every((e) => ["warehouse", "workshop"].includes(e.template)), "industrial is warehouses and workshops only");
  const centre = (e) => ({ x: e.x + T[e.template].w / 2, y: e.y + T[e.template].h / 2 });
  assert.ok(!layout.establishments.some((e) => e.template === "warehouse" && !inRect(byId.industrial, centre(e))), "no warehouses outside industrial");
  // police: the beats favour downtown
  const beatsIn = (id) => layout.beats.filter((b) => b.district === id).length;
  assert.ok(beatsIn("downtown") > beatsIn("industrial"));
});

test("there is real variety: many business types, and neighbours of the same type look different", () => {
  const types = new Set(layout.establishments.map((e) => e.template));
  assert.ok(types.size >= 8, `${types.size} business types: ${[...types].join(", ")}`);
  for (const t of ["warehouse", "workshop", "bank", "pharmacy", "diner", "clothing_shop", "liquor_store", "electronics", "terrace", "townhouse"]) assert.ok(T[t], `template ${t} exists`);
  const look = (e) => JSON.stringify({ ...(e.facade ?? {}), size: [T[e.template].w] });
  const same = [];
  for (let i = 0; i < layout.establishments.length; i++) {
    for (let j = i + 1; j < layout.establishments.length; j++) {
      const a = layout.establishments[i];
      const b = layout.establishments[j];
      if (a.template === b.template && Math.hypot(a.x - b.x, a.y - b.y) < 900 && look(a) === look(b)) same.push(`${a.id}/${b.id}`);
    }
  }
  assert.deepEqual(same, [], "no two nearby copies of a business look the same");
  // building footprints vary too
  const sizes = new Set(layout.solids.map((s) => `${s.w}x${s.h}`));
  assert.ok(sizes.size >= layout.solids.length * 0.7, "plain buildings are not all the same size");
});

test("shops face the street and have a way out the back onto a lane or alley", () => {
  const { nav } = world0;
  for (const e of layout.establishments) {
    const tpl = T[e.template];
    const front = tpl.doors[0];
    // the front door opens onto something walkable that leads to the street
    const doorY = front.side === "s" ? e.y + tpl.h + 30 : e.y - 30;
    assert.ok(!nav.isBlockedAt(e.x + front.at, doorY), `${e.id} front door is not blocked`);
    assert.ok(tpl.doors.length >= 2, `${e.id} has a second exit`);
  }
});

// ---- Pass 7: gameplay -------------------------------------------------------------------------

function robShop(world, shopId, role, tillName) {
  const staff = world.entityManager.world.find((e) => e.getComponent("ActorComponent")?.role === role && e.getComponent("MindComponent")?.establishmentId === shopId);
  assert.ok(staff, `${shopId} has a ${role}`);
  const sp = staff.getComponent("Position");
  const p = world.player.getComponent("Position");
  p.x = sp.x;
  p.y = sp.y + 90;
  const holder = world.player.getComponent("WeaponHolderComponent");
  const aim = world.player.getComponent("AimComponent");
  for (let i = 0; i < 3 / DT; i++) {
    aim.angle = Math.atan2(sp.y - p.y, sp.x - p.x);
    world.player.getComponent("MoveComponent").facing = aim.angle;
    holder.raised = true;
    holder.raisedUntil = 1e9;
    world.step(DT);
  }
  const till = world.entityManager.world.find((e) => e.getComponent("LootComponent")?.kind === "cash" && e.getComponent("LootComponent").establishmentId === shopId);
  interactionActions.take_loot(world.player, till);
  holder.raised = false;
  holder.raisedUntil = 0;
  return staff;
}

const civiliansNear = (world, p, r) =>
  world.entityManager.world.filter((e) => e.getComponent("ActorComponent")?.faction === "civilian" && Math.hypot(e.getComponent("Position").x - p.x, e.getComponent("Position").y - p.y) < r).length;

test("a downtown robbery is seen by more people than one in the quiet district, and the police still come", () => {
  // average crowd around the businesses of each district, measured in one world
  const probe = createHeistWorld({ headless: true, seed: 6 });
  const inDistrict = (id, e) => {
    const d = probe.layout.districts.find((x) => x.id === id);
    const c = { x: e.x + T[e.template].w / 2, y: e.y + T[e.template].h / 2 };
    return c.x >= d.rect.x && c.x < d.rect.x + d.rect.w && c.y >= d.rect.y && c.y < d.rect.y + d.rect.h;
  };
  const crowd = (id) => {
    const list = probe.layout.establishments.filter((e) => inDistrict(id, e));
    return list.reduce((n, e) => n + civiliansNear(probe, { x: e.x + T[e.template].w / 2, y: e.y + T[e.template].h / 2 }, 600), 0) / list.length;
  };
  const downtownCrowd = crowd("downtown");
  const industrialCrowd = crowd("industrial");
  assert.ok(downtownCrowd > industrialCrowd, `average crowd downtown ${downtownCrowd.toFixed(1)} vs industrial ${industrialCrowd.toFixed(1)}`);

  const downtown = createHeistWorld({ headless: true, seed: 6 });
  robShop(downtown, "corner_store", "clerk");
  const p = downtown.player.getComponent("Position");
  p.x = 100;
  p.y = 3400; // out of everyone's sight
  let responded = false;
  for (let i = 0; i < 150 / DT && !responded; i++) {
    downtown.step(DT);
    responded = downtown.entityManager.world.some((e) => e.getComponent("PoliceTaskComponent")?.reportId && e.getComponent("PoliceTaskComponent").mode !== "investigate");
  }
  assert.ok(openReports().length >= 1, "reported");
  assert.ok(responded, "an officer reached the scene across the bigger city");
});

test("a robbery at the mixed-use petrol station works too", () => {
  const world = createHeistWorld({ headless: true, seed: 8 });
  const petrol = world.layout.establishments.find((e) => e.id === "petrol");
  const cx = petrol.x + T.petrol_station.w / 2;
  const cy = petrol.y + T.petrol_station.h / 2;
  const d = world.layout.districts.find((x) => x.rect && cx >= x.rect.x && cx < x.rect.x + x.rect.w && cy >= x.rect.y && cy < x.rect.y + x.rect.h);
  assert.ok(d && d.id === "mixed", `petrol station is in the mixed-use district (${d?.id})`);
  robShop(world, "petrol", "attendant");
  assert.ok(world.entityManager.world.some((e) => e.getComponent("LootComponent")?.establishmentId === "petrol"));
});

test("a vehicle chase on the real roads: cars follow the suspect's heading along the avenue without wedging", () => {
  const world = createHeistWorld({ headless: true, seed: 12 });
  const ave = world.layout.roads.find((r) => r.name === "MERCER AVE");
  const cy = ave.y + ave.h / 2;
  const shop = world.layout.establishments.find((e) => e.id === "corner_store");
  robShop(world, "corner_store", "clerk");
  const p = world.player.getComponent("Position");
  p.x = 100;
  p.y = 3400;
  let report = null;
  for (let i = 0; i < 40 / DT && !report; i++) {
    world.step(DT);
    report = openReports()[0]?.getComponent("CrimeReportComponent");
  }
  assert.ok(report);
  report.suspectId = world.player.id;
  // the suspect drives east along Mercer Ave at speed, as seen by an officer
  let x = shop.x;
  for (let i = 0; i < 2 / DT; i++) {
    x += 220 * DT;
    trackSuspect(report, { x, y: cy, vehicleId: "getaway" }, world.clock.now);
    world.clock.now += 0;
    world.step(DT);
  }
  const cars = world.entityManager.world.filter((e) => e.getComponent("VehicleComponent")?.kind === "police");
  let towards = false;
  for (let i = 0; i < 40 / DT; i++) {
    world.step(DT);
    for (const c of cars) {
      const v = c.getComponent("VehicleComponent");
      if (v.reportId === report.id && v.keepChasing && v.aim && v.aim.x > x + 100) towards = true;
    }
  }
  assert.ok(towards, "a car was aimed along the avenue ahead of the suspect");
  const wedged = cars.map((c) => c.getComponent("VehicleComponent").recoveries ?? 0).reduce((a, b) => a + b, 0);
  assert.ok(wedged <= 20, `cars did not wedge repeatedly (${wedged} recoveries)`);
});

// ---- The sidewalk rule --------------------------------------------------------------------------
// A sidewalk is always 2 grid units of free ground. A building's drawn south wall (32px for an
// enterable building, 44px for a plain one) may hang over the ground south of its footprint, but
// never over a sidewalk.

const { resolveMap, mapNames } = await import("../scripts/data/heist/maps/index.js");
const generated = mapNames.filter((n) => n !== "prototype");
const SIDEWALK = 40;

function sidewalks(map) {
  const out = [];
  for (const r of map.roads.filter((x) => kindOf(x).sidewalk)) {
    if (r.axis === "h") out.push({ x: r.x, y: r.y - SIDEWALK, w: r.w, h: SIDEWALK }, { x: r.x, y: r.y + r.h, w: r.w, h: SIDEWALK });
    else out.push({ x: r.x - SIDEWALK, y: r.y, w: SIDEWALK, h: r.h }, { x: r.x + r.w, y: r.y, w: SIDEWALK, h: r.h });
  }
  return out;
}
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
// a building with its drawn south wall
// building walls only (no forecourt paving), for what a streetlight must stay clear of
const wallsOnly = (map) => [
  ...map.solids.map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h + 44, what: `solid at ${s.x},${s.y}` })),
  ...map.establishments.map((e) => ({ x: e.x, y: e.y, w: T[e.template].w, h: T[e.template].h + 32, what: e.id })),
];
const withWall = (map) => [
  ...map.solids.map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h + (s.kind === "precinct" ? 44 : 44), what: `solid at ${s.x},${s.y}` })),
  // an enterable building, with its drawn wall or forecourt (petrol stations pave 40px out to each side)
  ...map.establishments.map((e) => {
    const apron = apronOf(T[e.template]);
    return { x: e.x - apron.side, y: e.y, w: T[e.template].w + apron.side * 2, h: T[e.template].h + apron.south, what: e.id };
  }),
];

test("no building, with its drawn south wall, reaches a sidewalk", () => {
  for (const name of generated) {
    const map = resolveMap(name);
    const strips = sidewalks(map);
    const bad = [];
    for (const b of withWall(map)) for (const s of strips) if (hit(b, s)) bad.push(b.what);
    assert.deepEqual([...new Set(bad)], [], `${name}: buildings over a sidewalk`);
  }
});

test("street lamps stand on the sidewalk, close to the kerb and clear of buildings", () => {
  for (const name of generated) {
    const map = resolveMap(name);
    const strips = sidewalks(map);
    const buildings = wallsOnly(map);
    for (const l of map.lamps) {
      assert.ok(strips.some((s) => l.x >= s.x && l.x <= s.x + s.w && l.y >= s.y && l.y <= s.y + s.h), `${name}: lamp at ${l.x},${l.y} is on a sidewalk`);
      // the post, and the head 30px above it with its 24px glow
      const head = { x: l.x, y: l.y - 30 };
      for (const b of buildings) {
        const gap = (p) => Math.hypot(Math.max(b.x - p.x, 0, p.x - (b.x + b.w)), Math.max(b.y - p.y, 0, p.y - (b.y + b.h)));
        assert.ok(gap(l) >= 20 && gap(head) >= 24, `${name}: lamp at ${l.x},${l.y} is too close to ${b.what} (post ${Math.round(gap(l))}px, head ${Math.round(gap(head))}px)`);
      }
    }
  }
});

test("stash lockers are on open ground or a sidewalk: off the roads, clear of crossings and lamps, and not inside a building", () => {
  for (const name of generated) {
    const map = resolveMap(name);
    assert.ok(map.deposits.length >= 2);
    const buildings = withWall(map);
    for (const d of map.deposits) {
      const box = { x: d.x - 20, y: d.y - 20, w: 40, h: 40 };
      assert.ok(!map.roads.some((r) => hit(box, r)), `${name}: locker at ${d.x},${d.y} is on a road`);
      for (const a of map.roads) for (const b of map.roads) {
        if (a.axis === b.axis || !kindOf(a).crosswalk || !kindOf(b).crosswalk) continue;
        const junction = { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y), w: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) };
        if (junction.w <= 0 || junction.h <= 0) continue;
        // the zebra stripes and tactile paving reach 3 units past the road's edge
        assert.ok(!hit(box, { x: junction.x - 80, y: junction.y - 80, w: junction.w + 160, h: junction.h + 160 }), `${name}: locker at ${d.x},${d.y} is by a crossing`);
      }
      for (const l of map.lamps) assert.ok(Math.hypot(l.x - d.x, l.y - d.y) >= 60, `${name}: locker beside a lamp`);
      for (const b of buildings) assert.ok(!hit(box, b), `${name}: locker at ${d.x},${d.y} is inside ${b.what}`);
    }
  }
});

test("the first stash locker in the default city is at the south-east corner of the start junction", () => {
  const map = resolveMap("downtown");
  const start = map.playerStart;
  const [locker] = map.deposits;
  assert.ok(locker.x > start.x + 60 && locker.y > start.y + 60, `bottom right of the crossing (${locker.x},${locker.y} vs ${start.x},${start.y})`);
  assert.ok(Math.hypot(locker.x - start.x, locker.y - start.y) < 300, "and close to it");
});

test("buildings and ground stay on the 20px grid after the sidewalk rule shrank them", () => {
  for (const name of generated) {
    const map = resolveMap(name);
    for (const s of map.solids) for (const k of ["x", "y", "w", "h"]) assert.equal(s[k] % 20, 0, `${name}: solid ${k}=${s[k]}`);
    for (const e of map.establishments) assert.ok(e.x % 20 === 0 && e.y % 20 === 0, `${name}: ${e.id} on the grid`);
    for (const r of map.roads) for (const k of ["x", "y", "w", "h"]) assert.equal(r[k] % 20, 0);
  }
});

// ---- Buildings are never shoulder to shoulder ----------------------------------------------------

test("every pair of buildings is at least 2 grid units apart, so there is always an alley between them", () => {
  for (const name of generated) {
    const map = resolveMap(name);
    const feet = [
      ...map.solids.map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h, what: `solid ${s.x},${s.y}` })),
      ...map.establishments.map((e) => ({ x: e.x, y: e.y, w: T[e.template].w, h: T[e.template].h, what: e.id })),
    ];
    const tooClose = [];
    for (let i = 0; i < feet.length; i++) {
      for (let j = i + 1; j < feet.length; j++) {
        const a = feet[i];
        const b = feet[j];
        const gx = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w));
        const gy = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
        if (Math.max(gx, gy) < 40) tooClose.push(`${a.what} / ${b.what} (${Math.max(gx, gy)}px)`);
      }
    }
    assert.deepEqual(tooClose, [], `${name}: buildings closer than 2 grid units`);
  }
});

test("a petrol station's forecourt does not run into its neighbours", () => {
  for (const name of generated) {
    const map = resolveMap(name);
    for (const e of map.establishments.filter((x) => T[x.template].extras?.length)) {
      const apron = apronOf(T[e.template]);
      const paved = { x: e.x - apron.side, y: e.y + T[e.template].h, w: T[e.template].w + apron.side * 2, h: apron.south - 0 };
      for (const s of map.solids) assert.ok(!hit(paved, s), `${name}: ${e.id} forecourt overlaps a building`);
      for (const o of map.establishments.filter((x) => x !== e)) assert.ok(!hit(paved, { x: o.x, y: o.y, w: T[o.template].w, h: T[o.template].h }), `${name}: ${e.id} forecourt overlaps ${o.id}`);
    }
  }
});

test("vehicle service lanes have 2-unit sidewalks on both sides, and buildings keep off them", () => {
  for (const name of generated) {
    const map = resolveMap(name);
    const lanes = map.roads.filter((r) => r.kind === "service");
    for (const lane of lanes) {
      assert.equal(kindOf(lane).sidewalk, true, `${name}: lanes have sidewalks`);
      const north = { x: lane.x, y: lane.y - SIDEWALK, w: lane.w, h: SIDEWALK };
      const south = { x: lane.x, y: lane.y + lane.h, w: lane.w, h: SIDEWALK };
      for (const b of withWall(map)) {
        assert.ok(!hit(b, north) && !hit(b, south), `${name}: ${b.what} is on the sidewalk beside the lane at y=${lane.y}`);
      }
      // and they are for driving through: no parked cars on them
      assert.ok(!map.vehicles.some((v) => hit({ x: v.x - 15, y: v.y - 15, w: 30, h: 30 }, lane)), `${name}: a car is parked in the lane at y=${lane.y}`);
    }
  }
});

test("every house has a back garden of its own, clear of roads and other buildings, with its gate at the back door", () => {
  for (const name of mapNames) {
    const map = resolveMap(name);
    const houses = map.establishments.filter((e) => T[e.template].yard);
    assert.ok(houses.length > 0, `${name}: has houses`);
    for (const h of houses) {
      const tpl = T[h.template];
      const { rect, gate } = yardOf(h, tpl);
      const inner = { x: rect.x + 4, y: rect.y + 4, w: rect.w - 8, h: rect.h - 8 };
      const others = [
        ...map.solids,
        ...map.roads,
        ...map.establishments.filter((e) => e !== h).map((e) => ({ x: e.x, y: e.y, w: T[e.template].w, h: T[e.template].h })),
      ];
      assert.ok(!others.some((o) => hit(inner, o)), `${name}: ${h.id}'s garden is built over`);
      const back = tpl.doors.find((d) => d.side === "n");
      assert.equal(gate.x, h.x + back.at, `${name}: ${h.id}'s gate is at its back door`);
      assert.ok(tpl.roof === "pitched", "houses have pitched roofs");
    }
  }
});

test("nothing to rob or search sits in a doorway, and north doors open the interior's back wall", () => {
  const WALL = 20;
  for (const [name, tpl] of Object.entries(T)) {
    for (const d of tpl.doors ?? []) {
      const half = d.width / 2 + 16;
      const zone =
        d.side === "n" ? { x: d.at - half, y: 0, w: half * 2, h: WALL + 34 }
        : d.side === "s" ? { x: d.at - half, y: tpl.h - WALL - 34, w: half * 2, h: WALL + 34 }
        : d.side === "w" ? { x: 0, y: d.at - half, w: WALL + 34, h: half * 2 }
        : { x: tpl.w - WALL - 34, y: d.at - half, w: WALL + 34, h: half * 2 };
      const at = (p) => ({ x: p.x - 8, y: p.y - 8, w: 16, h: 16 });
      for (const l of tpl.loot ?? []) assert.ok(!hit(zone, at(l.at)), `${name}: ${l.name} is in the ${d.side} doorway`);
      for (const s of tpl.searchables ?? []) assert.ok(!hit(zone, at(s.at)), `${name}: ${s.name} is in the ${d.side} doorway`);
    }
  }
});
