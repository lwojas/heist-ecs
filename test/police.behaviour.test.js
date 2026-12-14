// The police rules, as specified:
//   baseline            2 patrol cars, 4 officers on foot
//   disturbance         nearest car + 1 on foot
//   homicide            both cars + 2 on foot; one more patrol car once investigated
//   another homicide    two more patrol cars; never more than 8 cars out
//   seen committing it  identified at once, everyone joins the manhunt
//   killing in sight    nearby police stop patrolling and hunt
//   no reason, no ID    bodies the player did not make do not make them a suspect
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { applyDamage } = await import("../scripts/system/utils/heist/combat.js");
const { fileReport, allReports, openReports } = await import("../scripts/system/utils/heist/reports.js");
const { emit } = await import("../scripts/system/utils/heist/world.js");
const { HeistEvents } = await import("../scripts/data/heist/HeistEvents.js");
const { policeConfig } = await import("../scripts/data/heist/Police.js");

const DT = 1 / 30;
const boot = (seed = 5, map = "prototype") => createHeistWorld({ headless: true, seed, map });
const run = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) world.step(DT);
};
const em = (world) => world.entityManager.world;
const cars = (world) => em(world).filter((e) => e.getComponent("VehicleComponent")?.kind === "police" && !e.getComponent("VehicleComponent").disabled);
const foot = (world) => em(world).filter((e) => e.getComponent("PoliceTaskComponent") && !e.getComponent("PoliceTaskComponent").carId && !e.getComponent("BodyComponent").dead);
const command = (world) => world.entityManager.getEntityById("police_command").getComponent("PoliceCommandComponent");
const comp = (e) => e.getComponent("CrimeReportComponent");
const at = (e, x, y) => {
  const p = e.getComponent("Position");
  p.x = x;
  p.y = y;
};
// units on an incident: cars (crew included) and officers on foot
const onIncident = (world, id) => ({
  cars: cars(world).filter((c) => c.getComponent("VehicleComponent").reportId === id).length,
  foot: foot(world).filter((o) => o.getComponent("PoliceTaskComponent").reportId === id).length,
});

// Step while an officer keeps looking at a point (a patrolling officer otherwise turns and wanders off)
function gaze(world, officer, target, seconds) {
  const p = officer.getComponent("Position");
  const task = officer.getComponent("PoliceTaskComponent");
  for (let i = 0; i < seconds / DT; i++) {
    at(officer, p.x, p.y);
    task.patrolWaitUntil = world.clock.now + 1; // hold still
    officer.getComponent("MoveComponent").facing = Math.atan2(target.y - p.y, target.x - p.x);
    world.step(DT);
  }
}

const report = (world, type, x, y, severity = 0.6, how = "heard") =>
  fileReport({ source: "witness", facts: [{ type, how, x, y, t: world.clock.now, perpId: null, tags: [], severity }], location: { x, y } });

// ---- baseline ---------------------------------------------------------------------------------

test("the city starts with 2 patrol cars and 4 officers on foot, on every map", () => {
  for (const map of ["prototype", "downtown", "uptown", "docks"]) {
    const world = boot(5, map);
    assert.equal(cars(world).length, 2, `${map}: patrol cars`);
    assert.equal(foot(world).length, 4, `${map}: officers on foot`);
    assert.ok(cars(world).every((c) => c.getComponent("VehicleComponent").patrol));
  }
});

// ---- disturbance ---------------------------------------------------------------------------------

test("a disturbance without a death sends the nearest car and one officer on foot, and nobody else", () => {
  const world = boot();
  const r = comp(report(world, "gunshot", 900, 880));
  run(world, 4);
  assert.deepEqual(onIncident(world, r.id), { cars: 1, foot: 1 });
  assert.equal(command(world).state, "INVESTIGATING");
  assert.equal(foot(world).filter((o) => o.getComponent("PoliceTaskComponent").mode === "patrol").length, 3, "the rest stay on patrol");
  assert.equal(cars(world).filter((c) => c.getComponent("VehicleComponent").patrol).length, 1);
  // and it is the closest ones
  const car = cars(world).find((c) => c.getComponent("VehicleComponent").reportId === r.id);
  const other = cars(world).find((c) => c !== car);
  const d = (e) => Math.hypot(e.getComponent("Position").x - 900, e.getComponent("Position").y - 880);
  assert.ok(d(car) <= d(other) + 400, "the nearer car went");
});

// ---- homicide ---------------------------------------------------------------------------------

test("a homicide sends both patrol cars and two officers on foot; one more car follows once it has been investigated", () => {
  const world = boot();
  const r = comp(report(world, "body", 900, 880, 0.85, "saw"));
  assert.equal(r.homicide, true);
  run(world, 4);
  assert.deepEqual(onIncident(world, r.id), { cars: 2, foot: 2 });
  assert.equal(cars(world).length, 2, "no extra car while it is being investigated");
  assert.equal(command(world).homicideIds.length, 1);
  // the investigation ends: one more patrol car goes out
  r.searchedOut = true;
  r.searchedAt = world.clock.now;
  run(world, 8);
  assert.equal(cars(world).length, 3, "a third car is out");
  const extra = cars(world).find((c) => c.getComponent("VehicleComponent").origin === "station");
  assert.ok(extra.getComponent("VehicleComponent").patrol || extra.getComponent("VehicleComponent").reportId, "on patrol (or already helping)");
});

test("a different homicide brings two more cars; the force never fields more than 8", () => {
  const world = boot();
  const first = comp(report(world, "body", 700, 300, 0.85, "saw"));
  run(world, 4);
  assert.equal(cars(world).length, 2);
  const second = comp(report(world, "body", 1900, 1500, 0.85, "saw"));
  assert.notEqual(first.id, second.id, "a separate incident");
  run(world, 14);
  assert.equal(cars(world).length, 4, "two more cars for the second homicide");
  // each further homicide adds two, up to the cap
  [[400, 1500], [1500, 300], [2200, 300], [2200, 1500], [300, 900]].forEach(([x, y]) => report(world, "body", x, y, 0.85, "saw"));
  run(world, 60);
  assert.ok(cars(world).length <= policeConfig.deployment.maxCars);
  assert.equal(cars(world).length, policeConfig.deployment.maxCars, "and it does reach the cap");
});

test("the extra cars go home once things have been calm for a while", () => {
  const world = boot();
  report(world, "body", 700, 300, 0.85, "saw");
  report(world, "body", 1900, 1500, 0.85, "saw");
  run(world, 20);
  assert.ok(cars(world).length >= 4);
  run(world, 600);
  assert.equal(openReports().length, 0);
  assert.equal(cars(world).length, 2, "back to the two patrol cars");
  assert.equal(command(world).state, "PEACEFUL");
});

// ---- identification --------------------------------------------------------------------------

// The player drives past officers and runs people over, in the way you described
function spree(world, { vehicle = true } = {}) {
  const spot = { x: 900, y: 880 };
  const officers = foot(world);
  officers.slice(0, 2).forEach((o, i) => {
    at(o, spot.x + 90 + i * 50, spot.y + (i - 0.5) * 30);
    o.getComponent("MoveComponent").facing = Math.PI;
  });
  at(world.player, spot.x, spot.y);
  if (vehicle) world.player.getComponent("AppearanceComponent").vehicleId = "getaway";
  const civs = em(world).filter((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent")).slice(0, 3);
  civs.forEach((c, i) => at(c, spot.x - 20 + i * 15, spot.y + 10));
  for (const c of civs) {
    applyDamage(c, world.player, "torso", 100);
    world.step(DT);
  }
  return { officers, spot };
}

test("police who watch the player kill someone identify them at once, even from a car", () => {
  const world = boot();
  const wanted = world.player.getComponent("WantedComponent");
  assert.equal(wanted.identified, false);
  spree(world);
  run(world, 1);
  assert.equal(wanted.identified, true, "identified within a second of the killings");
  const r = comp(openReports()[0]);
  assert.equal(r.identified, true);
  assert.equal(r.track.inVehicle, true, "and they know it is a vehicle");
  assert.equal(r.dangerous, true);
});

test("once the player is identified every patrol joins the manhunt, as one incident", () => {
  const world = boot();
  spree(world);
  run(world, 8);
  const open = openReports();
  assert.equal(open.length, 1, "one incident, not one per body");
  const r = comp(open[0]);
  assert.equal(r.posture === "pursue" || r.posture === "hunt", true);
  for (const o of foot(world)) {
    const task = o.getComponent("PoliceTaskComponent");
    assert.equal(task.reportId, r.id, `${o.id} is on the manhunt`);
    assert.ok(["pursue", "hunt"].includes(task.mode), `${o.id} is ${task.mode}`);
  }
  for (const c of cars(world)) assert.equal(c.getComponent("VehicleComponent").reportId, r.id, "every car too");
  assert.equal(command(world).stats.free, 0, "nobody is left on patrol");
  assert.ok(["ACTIVE_PURSUIT", "ACTIVE_INCIDENT", "HIGH_ALERT"].includes(command(world).state));
});

test("killing an officer in the manhunt escalates it: another car goes out", () => {
  const world = boot();
  const { officers } = spree(world);
  run(world, 3);
  const before = cars(world).length;
  applyDamage(officers[0], world.player, "head", 100);
  run(world, 10);
  assert.equal(command(world).state, "HIGH_ALERT");
  assert.ok(cars(world).length > before, `more cars out (${before} -> ${cars(world).length})`);
  assert.ok(cars(world).length <= policeConfig.deployment.maxCars);
});

test("a patrol car's crew witnesses a killing and identifies the player too", () => {
  const world = boot();
  // every officer on foot is far away; only the car can see
  foot(world).forEach((o, i) => at(o, 2200, 100 + i * 40));
  const car = cars(world)[0];
  at(car, 900, 880);
  car.getComponent("VehicleComponent").angle = 0;
  car.getComponent("VehicleComponent").path = [];
  at(world.player, 1000, 880);
  world.player.getComponent("AppearanceComponent").vehicleId = "getaway";
  const civ = em(world).find((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent"));
  at(civ, 1010, 890);
  applyDamage(civ, world.player, "torso", 100);
  run(world, 1);
  assert.equal(world.player.getComponent("WantedComponent").identified, true, "the car crew saw it");
  assert.equal(car.getComponent("VehicleComponent").reportId !== null, true);
});

// ---- witnessing a death without seeing who ------------------------------------------------------------

test("police who see someone die but not who did it stop patrolling and hunt; nobody is identified", () => {
  const world = boot();
  const o = foot(world)[0];
  const spot = { x: 900, y: 880 };
  at(o, spot.x + 80, spot.y);
  o.getComponent("MoveComponent").facing = Math.PI;
  at(world.player, 2200, 1700); // far away, out of sight
  const civ = em(world).find((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent"));
  at(civ, spot.x, spot.y);
  emit(HeistEvents.CRIME, { type: "murder", x: spot.x, y: spot.y, perpetratorId: "player", victimId: civ.id, severity: 1 });
  run(world, 1);
  const task = o.getComponent("PoliceTaskComponent");
  assert.notEqual(task.mode, "patrol", "no longer on patrol");
  assert.equal(task.mode, "hunt", "hunting round the scene with weapons up");
  assert.equal(world.player.getComponent("WantedComponent").identified, false, "but they do not know who");
});

// ---- no reason, no identification ---------------------------------------------------------------------

test("bodies the player did not make do not make police hostile: standing near them is not a reason", () => {
  const world = boot();
  const spot = { x: 900, y: 880 };
  // a police report about bodies there, no suspect description
  report(world, "body", spot.x, spot.y, 0.85, "saw");
  report(world, "body", spot.x + 30, spot.y, 0.85, "saw");
  const officers = foot(world);
  officers.slice(0, 3).forEach((o, i) => {
    at(o, spot.x + 120 + i * 40, spot.y);
    o.getComponent("MoveComponent").facing = Math.PI;
  });
  at(world.player, spot.x, spot.y); // right in the middle of it, on foot, weapon down
  world.player.getComponent("AppearanceComponent").tags.length = 0;
  run(world, 15);
  const wanted = world.player.getComponent("WantedComponent");
  assert.equal(wanted.identified, false, "not identified");
  for (const r of allReports()) assert.equal(comp(r).identified, false);
  for (const o of officers.slice(0, 3)) assert.ok(!["pursue"].includes(o.getComponent("PoliceTaskComponent").mode), "nobody is pursuing");
});

test("one matching description tag is not enough to identify the player; several are", () => {
  const spot = { x: 900, y: 880 };
  const trial = (tags) => {
    const world = boot();
    const r = comp(fileReport({ source: "witness", facts: [{ type: "gunshot", how: "saw", x: spot.x, y: spot.y, t: 0, perpId: "player", tags, severity: 0.6 }], location: spot }));
    r.suspectTags = [...tags];
    const player = world.player;
    player.getComponent("OffenderComponent").lastOffenceAt = world.clock.now; // they did it
    player.getComponent("AppearanceComponent").tags.splice(0, 99, "male", "jeans", "dark_jacket");
    const o = foot(world)[0];
    at(o, spot.x + 100, spot.y);
    o.getComponent("MoveComponent").facing = Math.PI;
    at(player, spot.x, spot.y);
    gaze(world, o, spot, 12);
    return player.getComponent("WantedComponent").identified;
  };
  assert.equal(trial(["male"]), false, "just 'male' matches half the city");
  assert.equal(trial(["male", "jeans", "dark_jacket"]), true, "the full description does");
});

test("a player armed in plain view is identified within a couple of seconds", () => {
  const world = boot();
  const o = foot(world)[0];
  at(o, 1000, 880);
  o.getComponent("MoveComponent").facing = Math.PI;
  at(world.player, 900, 880);
  const holder = world.player.getComponent("WeaponHolderComponent");
  holder.raised = true;
  holder.raisedUntil = 1e9;
  gaze(world, o, { x: 900, y: 880 }, 3);
  assert.equal(world.player.getComponent("WantedComponent").identified, true);
});

test("the HUD's identified flag always agrees with the incidents", () => {
  const world = boot();
  const wanted = world.player.getComponent("WantedComponent");
  assert.equal(wanted.identified, false);
  spree(world);
  for (let i = 0; i < 200; i++) {
    world.step(DT);
    if (i % 10 === 0) assert.equal(wanted.identified, openReports().some((e) => comp(e).identified), `at ${i}`);
  }
});

test("shooting at a patrolling car makes its crew pursue the shooter", () => {
  const world = boot();
  const car = cars(world).find((c) => c.getComponent("VehicleComponent").patrol);
  const v = car.getComponent("VehicleComponent");
  const cp = car.getComponent("Position");
  at(world.player, cp.x + 100, cp.y);
  world.step(DT);
  emit(HeistEvents.HIT, { targetId: car.id, shooterId: world.player.id, region: "vehicle", damage: 10 });
  const r = openReports().map(comp).find((x) => x.suspectId === world.player.id);
  assert.ok(r, "the shooter became the suspect of an incident");
  assert.equal(r.dangerous, true);
  run(world, 1);
  assert.equal(v.reportId, r.id, "the car left its patrol for the incident");
  assert.equal(world.player.getComponent("WantedComponent").identified, true);
});

test("the HUD standing follows what police are doing, not just heat", () => {
  const world = boot();
  const view = world.player.getComponent("WantedComponent");
  run(world, 0.5);
  assert.equal(view.standing, "clear");
  const car = cars(world).find((c) => c.getComponent("VehicleComponent").patrol);
  const cp = car.getComponent("Position");
  at(world.player, cp.x + 100, cp.y);
  world.step(DT);
  emit(HeistEvents.HIT, { targetId: car.id, shooterId: world.player.id, region: "vehicle", damage: 10 });
  run(world, 1);
  assert.equal(world.player.getComponent("OffenderComponent").heat, 0, "no crime was recorded, so no heat");
  assert.notEqual(view.standing, "clear", "police are on them, so they are not unnoticed");
  assert.ok(view.level >= 1);
  const r = openReports().map(comp).find((x) => x.suspectId === world.player.id);
  r.posture = "pursue";
  world.step(DT);
  assert.equal(view.standing, "pursued");
});

test("once police give up on someone, they stand down, and returning to the scene does not get them hunted again", () => {
  const world = boot();
  const view = world.player.getComponent("WantedComponent");
  spree(world, { vehicle: false });
  run(world, 2);
  assert.equal(view.standing, "pursued");
  at(world.player, 2300, 1500);
  run(world, 90);
  const r = world.entityManager.world.filter((e) => e.hasComponent("CrimeReportComponent")).map(comp)[0];
  assert.equal(r.status, "closed", "the hunt was lost, so the incident is closed and police go back to their cars");
  assert.equal(view.standing, "clear");
  assert.equal(r.suspectTags.length, 0, "the old description is forgotten");
  assert.equal(r.track, null);
  const spot = r.lastKnown ?? r.location;
  at(world.player, spot.x + 150, spot.y);
  run(world, 15);
  assert.equal(view.standing, "clear", "walking back in unarmed is not a reason");
});
