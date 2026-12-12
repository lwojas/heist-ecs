// The designed default city: road hierarchy, alleys, districts, navigation, and the heist loop in it.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { validateNetwork, meets, kindOf } = await import("../scripts/data/heist/maps/RoadKit.js");
const { roadGraph, roadRoute } = await import("../scripts/system/utils/heist/roadGraph.js");
const { establishmentTemplates: T } = await import("../scripts/data/heist/Establishments.js");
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
  assert.ok(!layout.establishments.some((e) => ["warehouse"].includes(e.template) && !inRect(byId.industrial, e)), "no warehouses outside industrial");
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
  // (one world at a time: the services belong to whichever was created last)
  const crowd = (pick) => {
    const w = createHeistWorld({ headless: true, seed: 6 });
    const e = pick(w.layout);
    return civiliansNear(w, { x: e.x + 200, y: e.y + 150 }, 700);
  };
  const downtownCrowd = crowd((l) => l.establishments.find((e) => e.id === "corner_store"));
  const industrialCrowd = crowd((l) => l.establishments.find((e) => ["warehouse", "workshop"].includes(e.template)));
  assert.ok(downtownCrowd > industrialCrowd, `crowd downtown ${downtownCrowd} vs industrial ${industrialCrowd}`);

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
  report.identified = true;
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
