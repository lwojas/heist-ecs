// A dispersal zone is a patch of ground people keep out of. They decide that for themselves, stay in whatever
// they were doing, and it never counts as an attack, a crime or a reason to be afraid.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { spawnNpc } = await import("../scripts/system/utils/heist/cityBuilder.js");
const { spawnDispersalZone } = await import("../scripts/system/utils/heist/dispersal.js");
const { dispersal } = await import("../scripts/data/heist/Dispersal.js");
const { HeistEvents } = await import("../scripts/data/heist/HeistEvents.js");
const { ServiceLocator } = await import("../scripts/services/ServiceLocator.js");
const { allReports } = await import("../scripts/system/utils/heist/reports.js");
const { setGoal } = await import("../scripts/system/utils/heist/pathing.js");
const { weapons } = await import("../scripts/data/heist/Weapons.js");
const { dist } = await import("../scripts/system/utils/heist/geometry.js");

const DT = 1 / 30;
const ROAD = { x: 1200, y: 880 }; // open ground on Mercer Ave
const R = dispersal.zones.stink.radius;
const FAR = { x: 100, y: 1700 };

function boot() {
  const world = createHeistWorld({ headless: true, seed: 7, map: "prototype" });
  Object.assign(world.player.getComponent("Position"), FAR);
  const seen = [];
  const events = ServiceLocator.resolve("game", "EventSystem");
  for (const name of [HeistEvents.CRIME, HeistEvents.NOISE, HeistEvents.SHOT]) events.on(name, (e) => seen.push([name, e]));
  return { world, seen, baseReports: allReports().length };
}
const run = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) world.step(DT);
};
const civilian = (x, y) => spawnNpc("pedestrian", x, y, { route: [] });
const at = (e) => e.getComponent("Position");
const away = (e, zone) => dist(at(e).x, at(e).y, at(zone).x, at(zone).y);
// Passing traffic makes the odd crash noise on its own; that is not what is under test
const quiet = (seen) => seen.filter(([name, e]) => !(name === HeistEvents.NOISE && e.kind === "crash")).map(([name, e]) => [name, e.type ?? e.kind]);
const calm = (e) => e.getComponent("MindComponent").state === "idle";

test("a civilian inside a zone walks out of it, stays calm, and nothing is reported", () => {
  const { world, seen, baseReports } = boot();
  const npc = civilian(ROAD.x + 20, ROAD.y);
  const zone = spawnDispersalZone(ROAD.x, ROAD.y);
  run(world, 8);
  assert.ok(away(npc, zone) > R, `outside the zone: ${away(npc, zone)}`);
  assert.ok(calm(npc), "no panic, suspicion or investigation");
  assert.equal(allReports().length, baseReports, "no report was filed");
  assert.deepEqual(quiet(seen), [], "no crime, noise or shot");
  assert.equal(world.player.getComponent("WantedComponent")?.level ?? 0, 0);
});

test("a crowd leaves, each on their own", () => {
  const { world } = boot();
  const crowd = [-60, -30, 0, 30, 60].map((dx, i) => civilian(ROAD.x + dx, ROAD.y + (i % 2 ? 20 : -20)));
  const zone = spawnDispersalZone(ROAD.x, ROAD.y);
  run(world, 10);
  for (const npc of crowd) assert.ok(away(npc, zone) > R, "clear of the zone");
  assert.ok(crowd.every(calm));
});

test("someone who walks into an active zone is held at its edge, then carries on when it ends", () => {
  const { world } = boot();
  const zone = spawnDispersalZone(ROAD.x, ROAD.y);
  const start = { x: ROAD.x - R - 80, y: ROAD.y };
  const goal = { x: ROAD.x + R + 80, y: ROAD.y };
  const npc = spawnNpc("pedestrian", start.x, start.y, { route: [start, goal] }); // walks from one end to the other
  run(world, 8);
  assert.ok(away(npc, zone) > R, "kept out");
  assert.ok(at(npc).x < ROAD.x, "still on the near side");
  run(world, dispersal.zones.stink.duration);
  assert.ok(!zone.getComponent("DispersalZoneComponent").active || !world.entityManager.world.includes(zone), "the zone ended");
  let furthest = at(npc).x;
  for (let i = 0; i < 12 / DT; i++) {
    world.step(DT);
    furthest = Math.max(furthest, at(npc).x);
  }
  assert.ok(furthest > ROAD.x + R, `walked through where the zone was: ${furthest}`);
  assert.equal(world.systems.avoidance.records.size, 0, "nothing is remembered about it");
});

test("a zone ends: it is removed and people stop avoiding the spot", () => {
  const { world } = boot();
  const zone = spawnDispersalZone(ROAD.x, ROAD.y);
  const zones = ServiceLocator.resolve("game", "DispersalZones");
  assert.ok(zones.isAffected(ROAD.x, ROAD.y));
  run(world, dispersal.zones.stink.duration + 1);
  assert.ok(!world.entityManager.world.includes(zone));
  assert.ok(!zones.isAffected(ROAD.x, ROAD.y));
});

test("overlapping zones: someone in the overlap ends up clear of both and settles there", () => {
  const { world } = boot();
  const a = spawnDispersalZone(ROAD.x - 80, ROAD.y);
  const b = spawnDispersalZone(ROAD.x + 80, ROAD.y);
  const npc = civilian(ROAD.x, ROAD.y);
  run(world, 10);
  assert.ok(away(npc, a) > R && away(npc, b) > R);
  const rest = { ...at(npc) };
  run(world, 3);
  assert.ok(dist(rest.x, rest.y, at(npc).x, at(npc).y) < 6, "not shuffling between zones");
});

test("an officer leaves too, and keeps their task: dispersal is not a reset", () => {
  const trial = (withZone) => {
    const { world, baseReports } = boot();
    const cop = world.entityManager.world.find(
      (e) => e.getComponent("PoliceTaskComponent") && !e.getComponent("PoliceTaskComponent").carId && e.getComponent("PathFollowComponent"),
    );
    assert.ok(cop, "an officer on foot");
    Object.assign(at(cop), { x: ROAD.x + 10, y: ROAD.y });
    const task = cop.getComponent("PoliceTaskComponent");
    Object.assign(task, { mode: "search", queue: [{ x: ROAD.x + 500, y: ROAD.y }] });
    const zone = withZone ? spawnDispersalZone(ROAD.x, ROAD.y) : null;
    run(world, 6);
    return { cop, zone, task: { mode: task.mode, reportId: task.reportId, role: task.role }, mind: cop.getComponent("MindComponent")?.state, reports: allReports().length - baseReports };
  };
  const control = trial(false);
  const zoned = trial(true);
  assert.ok(away(zoned.cop, zoned.zone) > R, "out of the zone");
  assert.deepEqual(zoned.task, control.task, "same task as an officer left alone");
  assert.equal(zoned.mind, control.mind);
  assert.equal(zoned.reports, control.reports);
});

test("an officer's own goal survives the detour", () => {
  const { world } = boot();
  const cop = world.entityManager.world.find(
    (e) => e.getComponent("PoliceTaskComponent") && !e.getComponent("PoliceTaskComponent").carId && e.getComponent("PathFollowComponent"),
  );
  Object.assign(at(cop), { x: ROAD.x - R - 100, y: ROAD.y });
  const goal = { x: ROAD.x + R + 100, y: ROAD.y };
  const pf = cop.getComponent("PathFollowComponent");
  setGoal(cop, goal.x, goal.y);
  const ownGoal = pf.goal;
  spawnDispersalZone(ROAD.x, ROAD.y);
  world.systems.avoidance.release();
  world.systems.avoidance.apply();
  world.systems.avoidance.release();
  assert.equal(pf.goal, ownGoal, "its own goal is exactly what it was");
});

test("with nowhere to go, nobody is teleported, panicked or stuck in a loop", () => {
  const { world, seen } = boot();
  const npc = civilian(ROAD.x, ROAD.y);
  npc.getComponent("MindComponent").routine = "stand";
  const zone = spawnDispersalZone(ROAD.x, ROAD.y);
  zone.getComponent("DispersalZoneComponent").radius = 20000;
  const start = { ...at(npc) };
  run(world, 6);
  assert.ok(dist(start.x, start.y, at(npc).x, at(npc).y) < 5, "stayed put");
  assert.ok(calm(npc));
  assert.deepEqual(quiet(seen), []);
});

test("the canister is a thrown tool: wind-up, flight, lands short of walls, costs one, and is not a crime", () => {
  const { world, seen } = boot();
  const holder = world.player.getComponent("WeaponHolderComponent");
  Object.assign(holder, { weaponId: "stink_canister", mag: 3, reserve: 0 });
  Object.assign(at(world.player), ROAD);
  const aim = world.player.getComponent("AimComponent");
  aim.angle = 0;
  const zones = () => ServiceLocator.resolve("game", "DispersalZones").active();
  const def = weapons.stink_canister.throwing;

  aim.wantsFire = true;
  world.systems.bomb.update(DT);
  aim.wantsFire = false;
  assert.ok(holder.throwing, "the arm goes back");
  assert.equal(holder.mag, 3, "still in the hand");
  for (let i = 0; i < (def.windup + 0.05) / DT; i++) world.systems.bomb.update(DT);
  assert.equal(holder.mag, 2, "released");
  const thrown = world.entityManager.world.find((e) => e.hasComponent("ThrownComponent"));
  assert.ok(thrown, "in the air");
  assert.equal(zones().length, 0, "nothing has landed yet");
  const flight = thrown.getComponent("ThrownComponent");
  assert.ok(flight.to.x > ROAD.x + 100 && flight.to.x <= ROAD.x + 240, `lands ahead: ${flight.to.x - ROAD.x}`);
  for (let i = 0; i < (flight.flightTime + 0.1) / DT; i++) {
    world.systems.bomb.update(DT);
    world.systems.thrown.update(DT);
  }
  assert.equal(zones().length, 1, "landed and released the stink");
  assert.ok(Math.abs(at(zones()[0]).x - flight.to.x) < 1);
  assert.equal(holder.throwing, null, "arm back down");
  assert.deepEqual(quiet(seen), []);
});

test("a throw is cancelled if the arm is put out of action before release", () => {
  const { world } = boot();
  const holder = world.player.getComponent("WeaponHolderComponent");
  Object.assign(holder, { weaponId: "stink_canister", mag: 3, reserve: 0 });
  const aim = world.player.getComponent("AimComponent");
  aim.wantsFire = true;
  world.systems.bomb.update(DT);
  aim.wantsFire = false;
  world.player.getComponent("BodyComponent").handsDisabled = true;
  world.systems.bomb.update(DT);
  assert.equal(holder.throwing, null);
  assert.equal(holder.mag, 3);
});
