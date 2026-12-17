// The police do not care who the offender is. Anyone who commits a crime is a target, the response
// depends on what they have done, and units in a fight are not pulled away by a heavier incident.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { applyDamage } = await import("../scripts/system/utils/heist/combat.js");
const { interactionActions } = await import("../scripts/system/utils/heist/interactions.js");
const { openReports, fileReport } = await import("../scripts/system/utils/heist/reports.js");
const { policeConfig } = await import("../scripts/data/heist/Police.js");

const DT = 1 / 30;
const boot = (seed = 5) => createHeistWorld({ headless: true, seed, map: "prototype" });
const run = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) world.step(DT);
};
const em = (world) => world.entityManager.world;
const comp = (e) => e.getComponent("CrimeReportComponent");
const at = (e, x, y) => {
  const p = e.getComponent("Position");
  p.x = x;
  p.y = y;
};
const cars = (world) => em(world).filter((e) => e.getComponent("VehicleComponent")?.kind === "police" && !e.getComponent("VehicleComponent").disabled);
const foot = (world) => em(world).filter((e) => e.getComponent("PoliceTaskComponent") && !e.getComponent("PoliceTaskComponent").carId && !e.getComponent("BodyComponent").dead);
const civilians = (world) => em(world).filter((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent") && !e.getComponent("BodyComponent").dead);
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
    task.patrolWaitUntil = world.clock.now + 1;
    officer.getComponent("MoveComponent").facing = Math.atan2(target.y - p.y, target.x - p.x);
    world.step(DT);
  }
}
const till = (world, est) => em(world).find((e) => e.getComponent("LootComponent")?.kind === "cash" && e.getComponent("LootComponent").establishmentId === est);

const require_fileReport = (world, { type, x, y, vehicleId }) =>
  fileReport({ source: "witness", facts: [{ type, how: "heard", x, y, t: world.clock.now, perpId: null, tags: [], vehicleId, severity: 0.6 }], location: { x, y } });

// A civilian steals from the corner store's till with an officer in the shop to see it
function stealInFrontOfOfficer(world, thief, officerIndex = 0) {
  const tp = till(world, "corner_store").getComponent("Position");
  at(thief, tp.x, tp.y + 40);
  const o = foot(world)[officerIndex];
  at(o, tp.x + 70, tp.y + 70);
  // these tests are about who the incident names and how many units it draws, not about the chase: the officer
  // watches from where they stand (they used to stay put because the spot is on shop furniture, which pinned them)
  o.getComponent("MoveComponent").frozen = true;
  o.getComponent("MoveComponent").facing = Math.atan2(tp.y - (tp.y + 70), tp.x - (tp.x + 70));
  at(world.player, 2200, 1700);
  interactionActions.take_loot(thief, till(world, "corner_store"));
  return { o, tp };
}

// An officer standing on the road, looking at a spot
function officerAt(world, i, x, y) {
  const o = foot(world)[i];
  at(o, x, y);
  o.getComponent("MoveComponent").facing = Math.PI;
  return o;
}

// ---- crimes belong to whoever committed them -------------------------------------------------------

test("a civilian who steals is recorded as an offender, and the player is not", () => {
  const world = boot();
  const thief = civilians(world)[0];
  const tp = till(world, "corner_store");
  at(thief, 100, 3000); // nowhere near anyone
  interactionActions.take_loot(thief, tp);
  const off = thief.getComponent("OffenderComponent");
  assert.ok(off.heat > 0 && off.offences.some((o) => o.type === "robbery" || o.type === "burglary"), "the thief has a record");
  assert.equal(world.player.getComponent("OffenderComponent").heat, 0, "and the player, who did nothing, does not");
  run(world, 1);
  assert.equal(world.player.getComponent("WantedComponent").level, 0);
});

test("violence by anyone is a crime, unless it is police or defence against someone who has offended", () => {
  const world = boot();
  const [a, b, c] = civilians(world);
  applyDamage(b, a, "torso", 10); // a civilian hurts another
  assert.ok(a.getComponent("OffenderComponent").offences.some((o) => o.type === "violence"), "assault is a crime");
  // the victim hitting back at someone who just offended is self-defence
  applyDamage(a, b, "torso", 10);
  assert.equal(b.getComponent("OffenderComponent").offences.length, 0, "defending yourself is not an offence");
  // police shooting anyone is not a crime
  const officer = foot(world)[0];
  applyDamage(c, officer, "torso", 10);
  assert.equal(officer.getComponent("OffenderComponent"), undefined, "police have no offender record");
  assert.equal(c.getComponent("OffenderComponent").offences.length, 0);
});

// ---- a random civilian becomes a target ---------------------------------------------------------------

test("a civilian who steals in front of an officer becomes the suspect, and police go after them, not the player", () => {
  const world = boot();
  const thief = civilians(world)[0];
  stealInFrontOfOfficer(world, thief);
  run(world, 5);
  const [r] = openReports().map(comp);
  assert.equal(r.suspectId, thief.id, "the incident names the thief");
  assert.equal(world.player.getComponent("WantedComponent").identified, false, "the player is not a suspect");
  assert.equal(world.player.getComponent("WantedComponent").level, 0);
  // a petty crime: one car and one officer, not the whole force
  assert.deepEqual(onIncident(world, r.id), { cars: 1, foot: 1 });
  assert.ok(foot(world).filter((o) => o.getComponent("PoliceTaskComponent").mode === "patrol").length >= 3, "everyone else carries on");
});

test("police recognise any offender driving the vehicle they were reported in, with nobody told who they are", () => {
  const world = boot();
  const driver = civilians(world)[0];
  const spot = { x: 900, y: 880 };
  // a report exists about a stolen vehicle; the driver really did steal it
  const report = comp(
    require_fileReport(world, { type: "theft_vehicle", x: spot.x, y: spot.y, vehicleId: "stolen_car" }),
  );
  driver.getComponent("OffenderComponent").lastOffenceAt = world.clock.now;
  driver.getComponent("AppearanceComponent").vehicleId = "stolen_car";
  driver.getComponent("MoveComponent").frozen = true; // sitting in the car, in view
  at(driver, spot.x, spot.y);
  const watcher = officerAt(world, 0, spot.x + 100, spot.y);
  at(world.player, 2200, 1700);
  gaze(world, watcher, spot, 4);
  assert.equal(report.suspectId, driver.id, "recognised by the vehicle");
  assert.equal(world.player.getComponent("WantedComponent").identified, false);
});

// ---- the same crime is the same response, whoever commits it -----------------------------------------------

function spree(world, perp) {
  const spot = { x: 900, y: 880 };
  foot(world).slice(0, 2).forEach((o, i) => {
    at(o, spot.x + 90 + i * 50, spot.y + (i - 0.5) * 30);
    o.getComponent("MoveComponent").facing = Math.PI;
  });
  if (perp !== world.player) at(world.player, 2200, 1700);
  at(perp, spot.x, spot.y);
  perp.getComponent("AppearanceComponent").vehicleId = "getaway";
  const victims = civilians(world).filter((c) => c !== perp).slice(0, 3);
  victims.forEach((c, i) => at(c, spot.x - 20 + i * 15, spot.y + 10));
  for (const v of victims) {
    applyDamage(v, perp, "torso", 100);
    world.step(DT);
  }
  run(world, 8);
  const incidents = openReports().map(comp);
  const manhunt = incidents.find((r) => r.suspectId === perp.id);
  return { incidents: incidents.length, manhunt, units: manhunt ? onIncident(world, manhunt.id) : null, cars: cars(world).length };
}

test("a killing spree gets the same response whether the player or a civilian commits it", () => {
  const byPlayer = (() => {
    const world = boot();
    return spree(world, world.player);
  })();
  const byCivilian = (() => {
    const world = boot();
    return spree(world, civilians(world)[0]);
  })();
  assert.ok(byPlayer.manhunt && byCivilian.manhunt, "both are identified as the suspect");
  assert.equal(byCivilian.incidents, byPlayer.incidents, "one incident each");
  assert.deepEqual(byCivilian.units, byPlayer.units, "the same units are on it");
  assert.equal(byCivilian.cars, byPlayer.cars, "and the same cars are out");
  assert.ok(byPlayer.units.cars >= 2 && byPlayer.units.foot >= 3, "everyone free joined the manhunt");
});

// ---- more than one target at once ---------------------------------------------------------------------------

test("two suspects at once: the heavier one takes most of the force, the lighter one keeps its minimum", () => {
  const world = boot();
  // a petty thief is being worked first
  const thief = civilians(world)[0];
  stealInFrontOfOfficer(world, thief);
  run(world, 6);
  const small = openReports().map(comp).find((r) => r.suspectId === thief.id);
  assert.ok(small, "the thief is a suspect");
  assert.deepEqual(onIncident(world, small.id), { cars: 1, foot: 1 });
  // then the player goes on a rampage elsewhere
  const spot = { x: 1000, y: 880 };
  foot(world).filter((o) => o.getComponent("PoliceTaskComponent").reportId !== small.id).slice(0, 2).forEach((o, i) => at(o, spot.x + 90 + i * 40, spot.y));
  at(world.player, spot.x, spot.y);
  const victims = civilians(world).filter((c) => c !== thief).slice(0, 3);
  victims.forEach((c, i) => at(c, spot.x - 20 + i * 15, spot.y + 10));
  for (const v of victims) {
    applyDamage(v, world.player, "torso", 100);
    world.step(DT);
  }
  run(world, 10);
  const open = openReports().map(comp);
  const big = open.find((r) => r.suspectId === world.player.id);
  assert.ok(big && small.status === "open", "two separate incidents with two suspects");
  assert.notEqual(big.id, small.id);
  const heavy = onIncident(world, big.id);
  const light = onIncident(world, small.id);
  assert.ok(heavy.cars + heavy.foot > light.cars + light.foot, `the rampage has more units (${JSON.stringify(heavy)} vs ${JSON.stringify(light)})`);
  assert.ok(light.cars >= 1 && light.foot >= 1, "but the thief's incident keeps its car and officer");
});

test("an officer in contact with a suspect is not pulled off by a heavier incident", () => {
  const world = boot();
  const thief = civilians(world)[0];
  const { o, tp } = stealInFrontOfOfficer(world, thief);
  const task = o.getComponent("PoliceTaskComponent");
  run(world, 3);
  assert.ok(task.engagedUntil > world.clock.now, "the officer who sees the thief is committed");
  const small = openReports().map(comp).find((r) => r.suspectId === thief.id);
  assert.equal(task.reportId, small.id);
  // a spree elsewhere takes everyone who is free: but not this officer, who has the thief in sight
  const spot2 = { x: 1000, y: 880 };
  foot(world).filter((x) => x !== o).slice(0, 2).forEach((x, i) => at(x, spot2.x + 90 + i * 40, spot2.y));
  at(world.player, spot2.x, spot2.y);
  const victims = civilians(world).filter((c) => c !== thief).slice(0, 3);
  victims.forEach((c, i) => at(c, spot2.x - 20 + i * 15, spot2.y + 10));
  for (const v of victims) {
    applyDamage(v, world.player, "torso", 100);
    world.step(DT);
  }
  for (let i = 0; i < 4 / DT; i++) {
    // the officer keeps the thief in view
    at(thief, tp.x, tp.y + 40);
    world.step(DT);
    assert.equal(task.reportId, small.id, "still on the thief");
  }
});

// ---- the force has an upper limit --------------------------------------------------------------------------

test("however many people offend, the force never grows past its limit and petty crime sends nobody extra", () => {
  const world = boot();
  const thieves = civilians(world).slice(0, 8);
  thieves.forEach((t, i) => {
    at(t, 200 + i * 250, 300 + (i % 2) * 900);
    interactionActions.take_loot(t, till(world, i % 2 ? "jewellers" : "corner_store"));
  });
  run(world, 30);
  assert.equal(cars(world).length, policeConfig.baseline.patrolCars, "thefts do not call out more cars");
  assert.ok(cars(world).length <= policeConfig.deployment.maxCars);
  assert.ok(foot(world).length <= policeConfig.baseline.footPatrols + policeConfig.baseline.stationOfficers);
});

test("a spree by anyone deploys at most the maximum number of cars", () => {
  const world = boot();
  const killers = civilians(world).slice(0, 7);
  const victims = civilians(world).filter((c) => !killers.includes(c)).slice(0, 7);
  killers.forEach((k, i) => {
    const spot = { x: 300 + i * 300, y: 300 + (i % 3) * 600 };
    const victim = victims[i];
    at(k, spot.x, spot.y);
    at(victim, spot.x + 20, spot.y);
    applyDamage(victim, k, "torso", 100);
    run(world, 1);
  });
  run(world, 60);
  assert.ok(cars(world).length <= policeConfig.deployment.maxCars, `cars ${cars(world).length}`);
  assert.ok(cars(world).length > policeConfig.baseline.patrolCars, "and it did escalate");
});
