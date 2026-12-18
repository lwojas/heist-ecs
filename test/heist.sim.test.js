// Headless simulation of the core loop. Entities have no sprites; Phaser is loaded only for its Arcade physics classes.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { setGoal } = await import("../scripts/system/utils/heist/pathing.js");
const { HeistEvents } = await import("../scripts/data/heist/HeistEvents.js");
const { allReports } = await import("../scripts/system/utils/heist/reports.js");
const { closeIncident } = await import("../scripts/system/utils/heist/incidents.js");
const { ServiceLocator } = await import("../scripts/services/ServiceLocator.js");
const { applyDamage } = await import("../scripts/system/utils/heist/combat.js");
const { interactionActions, interactionGuards } = await import("../scripts/system/utils/heist/interactions.js");

const DT = 1 / 30;

function boot(seed = 7) {
  const world = createHeistWorld({ headless: true, seed, map: "prototype" });
  const events = ServiceLocator.resolve("game", "EventSystem");
  const log = [];
  events.on(HeistEvents.LOG, (e) => log.push(e.text));
  return { world, log };
}

function run(world, seconds) {
  for (let i = 0; i < seconds / DT; i++) world.step(DT);
}

const roleIn = (world, role, est) =>
  world.entityManager.world.find(
    (e) => e.getComponent("ActorComponent")?.role === role && (!est || e.getComponent("MindComponent")?.establishmentId === est),
  );
const tillOf = (world, est) =>
  world.entityManager.world.find(
    (e) => e.getComponent("LootComponent")?.kind === "cash" && e.getComponent("LootComponent").establishmentId === est,
  );
// Officers on scene: assigned to an incident and past the "driving or walking there" phase
const police = (world) =>
  world.entityManager.world.filter((e) => {
    const task = e.getComponent("PoliceTaskComponent");
    return task?.reportId && task.mode !== "investigate" && e.getComponent("ActorComponent")?.faction === "police" && !e.getComponent("BodyComponent").dead;
  });

function teleportPlayer(world, x, y) {
  const p = world.player.getComponent("Position");
  p.x = x;
  p.y = y;
}

// Hold the pistol on a target for a while (what the player does with the mouse)
function threaten(world, target, seconds) {
  const holder = world.player.getComponent("WeaponHolderComponent");
  const aim = world.player.getComponent("AimComponent");
  for (let i = 0; i < seconds / DT; i++) {
    const pp = world.player.getComponent("Position");
    const tp = target.getComponent("Position");
    aim.angle = Math.atan2(tp.y - pp.y, tp.x - pp.x);
    world.player.getComponent("MoveComponent").facing = aim.angle;
    holder.raised = true;
    holder.raisedUntil = 1e9;
    world.step(DT);
  }
}

function lowerWeapon(world) {
  const holder = world.player.getComponent("WeaponHolderComponent");
  holder.raised = false;
  holder.raisedUntil = 0;
}

// Walk-in robbery of the corner store: threaten the clerk, take the till
function robCornerStore(world) {
  const clerk = roleIn(world, "clerk", "corner_store");
  const cp = clerk.getComponent("Position");
  teleportPlayer(world, cp.x, cp.y + 90);
  threaten(world, clerk, 3);
  const till = tillOf(world, "corner_store");
  interactionActions.take_loot(world.player, till);
  return { clerk, till };
}

test("world builds from data: several establishments share the same roles", () => {
  const { world } = boot();
  const ests = world.entityManager.world.filter((e) => e.hasComponent("EstablishmentComponent"));
  assert.equal(ests.length, 6);
  const clerks = world.entityManager.world.filter((e) => e.getComponent("ActorComponent")?.role === "clerk");
  assert.ok(clerks.length >= 2);
});

test("A* routes NPCs out through shop doors instead of walls", () => {
  const { world } = boot();
  const customer = roleIn(world, "customer", "corner_store");
  const p = customer.getComponent("Position");
  setGoal(customer, 860, 880);
  let closest = Infinity;
  for (let i = 0; i < 25 / DT; i++) {
    world.step(DT);
    closest = Math.min(closest, Math.hypot(p.x - 860, p.y - 880));
  }
  assert.ok(closest < 60, `customer reached the street (closest ${closest.toFixed(0)}px)`);
});

test("a clerk guards the till until threatened, then complies", () => {
  const { world } = boot();
  const clerk = roleIn(world, "clerk", "corner_store");
  const till = tillOf(world, "corner_store");
  const cp = clerk.getComponent("Position");
  teleportPlayer(world, cp.x, cp.y + 90);
  run(world, 0.6);
  assert.match(interactionGuards.take_loot(world.player, till), /WATCHING/);
  threaten(world, clerk, 3);
  assert.equal(clerk.getComponent("MindComponent").state, "comply");
  assert.equal(interactionGuards.take_loot(world.player, till), null);
});

test("armed guards resist rather than comply", () => {
  const { world } = boot();
  const guard = roleIn(world, "guard", "jewellers");
  const gp = guard.getComponent("Position");
  const spot = world.nav.nearestFree(gp.x - 120, gp.y);
  teleportPlayer(world, spot.x, spot.y);
  guard.getComponent("MoveComponent").facing = Math.PI; // looking toward the player
  threaten(world, guard, 2.5);
  assert.equal(guard.getComponent("MindComponent").state, "fight");
});

test("information propagates: no report until a witness acts, and the report only has what they saw", () => {
  const { world, log } = boot();
  robCornerStore(world);
  assert.equal(allReports().length, 0, "nobody has called the police yet");
  lowerWeapon(world);
  teleportPlayer(world, 860, 880);
  // as soon as the first witness has reported: later, police arrive and what civilians see of them is another matter
  for (let i = 0; i < 30 / DT && !allReports().length; i++) world.step(DT);
  assert.ok(allReports().length >= 1, `a witness reported: ${log.join(" | ")}`);
  const report = allReports()[0].getComponent("CrimeReportComponent");
  assert.equal(report.crimeType, "robbery");
  assert.ok(report.suspectTags.length > 0);
  assert.ok(report.suspectTags.every((t) => world.player.getComponent("AppearanceComponent").tags.includes(t)));
});

test("a customer outside the shop knows nothing about a robbery inside", () => {
  const { world } = boot();
  const outsider = world.entityManager.world.find((e) => e.getComponent("ActorComponent")?.role === "pedestrian");
  robCornerStore(world);
  run(world, 2);
  assert.equal(outsider.getComponent("KnowledgeComponent").facts.length, 0);
});

test("police respond to the reported place and cannot pursue before seeing the player", () => {
  const { world, log } = boot(11);
  robCornerStore(world);
  lowerWeapon(world);
  teleportPlayer(world, 700, 1000); // hide away from the shop
  let pursuedUnseen = false;
  for (let i = 0; i < 70 / DT; i++) {
    world.step(DT);
    const seen = world.player.getComponent("WantedComponent").lastSeenAt > 0;
    if (police(world).some((o) => o.getComponent("PoliceTaskComponent").mode === "pursue") && !seen) pursuedUnseen = true;
  }
  assert.ok(police(world).length > 0, `police arrived: ${log.join(" | ")}`);
  assert.equal(pursuedUnseen, false);
  const car = world.entityManager.world.find((e) => e.getComponent("VehicleComponent")?.kind === "police");
  assert.ok(car, "a police car was dispatched");
});

test("an officer who sees the armed suspect identifies them and starts a pursuit", () => {
  const { world } = boot(5);
  robCornerStore(world);
  lowerWeapon(world);
  teleportPlayer(world, 860, 880);
  let officer = null;
  for (let i = 0; i < 90 / DT && !officer; i++) {
    world.step(DT);
    officer = police(world)[0];
  }
  assert.ok(officer, "an officer arrived on scene");
  const op = officer.getComponent("Position");
  const holder = world.player.getComponent("WeaponHolderComponent");
  holder.raised = true;
  holder.raisedUntil = 1e9;
  const wanted = world.player.getComponent("WantedComponent");
  for (let i = 0; i < 15 / DT && !wanted.identified; i++) {
    // keep the suspect in plain view, 130px ahead of wherever the officer is looking
    const facing = officer.getComponent("MoveComponent").facing;
    const spot = world.nav.nearestFree(op.x + Math.cos(facing) * 130, op.y + Math.sin(facing) * 130);
    teleportPlayer(world, spot.x, spot.y);
    world.step(DT);
  }
  assert.equal(wanted.identified, true);
});

test("body regions: hands disarm, legs slow, head is lethal", () => {
  const { world } = boot(3);
  const guard = roleIn(world, "guard");
  assert.ok(guard.getComponent("WeaponHolderComponent").weaponId);
  applyDamage(guard, world.player, "hands", 40);
  assert.equal(guard.getComponent("BodyComponent").handsDisabled, true);
  assert.equal(guard.getComponent("WeaponHolderComponent").weaponId, null);
  applyDamage(guard, world.player, "legs", 40);
  assert.equal(guard.getComponent("MoveComponent").speedFactor, 0.5);
  const clerk = roleIn(world, "clerk", "corner_store");
  applyDamage(clerk, world.player, "head", 22);
  assert.equal(clerk.getComponent("BodyComponent").dead, true);
});

test("the same robbery logic works on a second establishment", () => {
  const { world } = boot(9);
  const clerk = roleIn(world, "clerk", "jewellers");
  const guard = roleIn(world, "guard", "jewellers");
  const cp = clerk.getComponent("Position");
  // take out the guard first (disarm), then threaten the clerk
  applyDamage(guard, world.player, "hands", 40);
  teleportPlayer(world, cp.x, cp.y + 90);
  threaten(world, clerk, 3);
  const till = tillOf(world, "jewellers");
  assert.equal(interactionGuards.take_loot(world.player, till), null, `clerk state ${clerk.getComponent("MindComponent").state}`);
  interactionActions.take_loot(world.player, till);
  assert.ok(world.player.getComponent("WalletComponent").cash >= 400);
});

test("deposit secures cash without ending the run; the collar has no timer", () => {
  const { world } = boot();
  const wallet = world.player.getComponent("WalletComponent");
  const locker = world.entityManager.world.find((e) => e.getComponent("InteractableComponent")?.action === "deposit");
  wallet.cash = 2600;
  interactionActions.deposit(world.player, locker);
  assert.equal(wallet.banked, 2600);
  assert.equal(wallet.cash, 0);
  run(world, 30);
  assert.equal(world.run().status, "playing");
  assert.equal("timeLeft" in world.player.getComponent("BombCollarComponent"), false);
});

test("civilians who find a dead body call the police, and a wiped-out squad is replaced", () => {
  const { world, log } = boot(13);
  robCornerStore(world);
  lowerWeapon(world);
  teleportPlayer(world, 860, 880);
  let officers = [];
  for (let i = 0; i < 90 / DT && officers.length < 2; i++) {
    world.step(DT);
    officers = police(world);
  }
  assert.ok(officers.length >= 1, "squad arrived");
  const sent = allReports()[0].getComponent("CrimeReportComponent");
  const before = sent.unitsSent;
  for (const o of officers) applyDamage(o, world.player, "head", 40);
  const downAt = officers[0].getComponent("Position");
  assert.ok(sent.leads.some((l) => l.kind === "officer_down" && Math.hypot(l.x - downAt.x, l.y - downAt.y) < 1), "officer down is radioed as a lead");
  // someone walking past sees the bodies / empty car and the squad gets replaced
  run(world, 40);
  assert.ok(sent.unitsSent > before, "replacement unit dispatched after the squad died");
  const bodyFacts = world.entityManager.world.flatMap((e) => e.getComponent("KnowledgeComponent")?.facts ?? []).filter((f) => f.type === "officer_down" || f.type === "body");
  assert.ok(bodyFacts.length > 0, "someone noticed the scene");
  assert.ok(log.some((l) => /found (a body|a downed officer)/.test(l)), "the finder is named in the feed");
});

// ---- Sound propagation and investigation ----

const { scoreReactions, chooseReaction, unexplainedSound } = await import("../scripts/system/utils/heist/decision.js");
const { emit } = await import("../scripts/system/utils/heist/world.js");
const { weapons } = await import("../scripts/data/heist/Weapons.js");

const baseCtx = { canInvestigate: true, courage: 0.5, aggression: 0.1, compliance: 0.5, weights: {}, dist: 300, gunshot: 0.7 };
const muffled = { t: 0, dist: 170, walls: 1, seen: false, estimate: { x: 0, y: 0 } };

test("unexplained sounds need walls, distance and no line of sight", () => {
  const ok = (s, o = {}) => unexplainedSound(s, { now: 0.2, ...o });
  assert.ok(ok(muffled) > 0.9);
  assert.equal(ok({ ...muffled, walls: 0 }), 0, "open-air shot is not ambiguous");
  assert.equal(ok({ ...muffled, dist: 40 }), 0, "very close is immediate danger");
  assert.equal(ok({ ...muffled, seen: true }), 0);
  assert.equal(ok(muffled, { threatened: true }), 0);
  assert.equal(unexplainedSound(muffled, { now: 20 }), 0, "stale");
});

test("the same gunshot means different things in different contexts", () => {
  const pick = (ctx) => chooseReaction(scoreReactions(ctx).scores, "carryOn", 0.2);
  assert.equal(pick({ ...baseCtx, unexplained: 0.95 }), "investigate");
  assert.equal(pick({ ...baseCtx, unexplained: 0 }), "flee", "same shot in the open");
  assert.notEqual(pick({ ...baseCtx, unexplained: 0.95, canInvestigate: false }), "investigate", "busy or already looked");
  assert.equal(pick({ ...baseCtx, courage: 0.05, unexplained: 0.95 }), "flee", "a timid NPC still runs");
});

function pedestrianNear(world, x, y) {
  return world.entityManager.world
    .filter((e) => e.getComponent("ActorComponent")?.role === "pedestrian")
    .sort((a, b) => Math.hypot(a.getComponent("Position").x - x, a.getComponent("Position").y - y) - Math.hypot(b.getComponent("Position").x - x, b.getComponent("Position").y - y))[0];
}

function shotAt(world, x, y) {
  teleportPlayer(world, x, y);
  emit(HeistEvents.NOISE, { x, y, loudness: weapons.pistol.noise, kind: "gunshot", sourceId: "player" });
}

test("a pedestrian outside investigates a muffled shot from inside a shop, finds nothing and carries on", () => {
  const { world } = boot();
  const ped = pedestrianNear(world, 300, 790);
  ped.getComponent("PersonalityComponent").courage = 0.5;
  const mind = ped.getComponent("MindComponent");
  shotAt(world, 380, 620);
  run(world, 0.6);
  assert.equal(mind.state, "investigate");
  assert.ok(!ped.getComponent("KnowledgeComponent").facts.some((f) => f.reported), "no phone call for an unexplained bang");
  const target = mind.investigation;
  const shot = ped.getComponent("KnowledgeComponent").lastHeardShot;
  assert.ok(target && shot.estimate, "has a fuzzy estimate to head for");
  assert.notDeepEqual({ x: target.x, y: target.y }, { x: 380, y: 620 }, "not told the exact source");
  // The player leaves the area so nothing is discovered
  teleportPlayer(world, 1500, 1500);
  run(world, 12);
  assert.equal(mind.state, "idle");
  const facts = ped.getComponent("KnowledgeComponent").facts;
  assert.ok(facts.length > 0 && facts.every((f) => f.dismissed), "the unexplained bang was written off after looking");
});

test("a shot in the open scares a nearby pedestrian instead of drawing them in", () => {
  const { world } = boot();
  const ped = pedestrianNear(world, 300, 790);
  ped.getComponent("PersonalityComponent").courage = 0.5;
  shotAt(world, 300, 880);
  run(world, 1);
  assert.notEqual(ped.getComponent("MindComponent").state, "investigate");
  assert.notEqual(ped.getComponent("MindComponent").state, "idle");
});

test("investigating NPCs react to what they actually see: an armed player ends the investigation", () => {
  const { world } = boot();
  const ped = pedestrianNear(world, 300, 790);
  ped.getComponent("PersonalityComponent").courage = 0.5;
  const mind = ped.getComponent("MindComponent");
  shotAt(world, 380, 620);
  run(world, 0.6);
  assert.equal(mind.state, "investigate");
  const pp = ped.getComponent("Position");
  teleportPlayer(world, pp.x + 80, pp.y);
  ped.getComponent("MoveComponent").facing = 0;
  threaten(world, ped, 2);
  assert.notEqual(mind.state, "investigate");
  assert.notEqual(mind.state, "idle");
});

// ---- Police pressure after carnage ----

const { fileReport, addLead, pressurePoint } = await import("../scripts/system/utils/heist/reports.js");

test("a dead officer becomes a lead: the search moves to it and spreads along the trail", () => {
  const { world } = boot();
  const report = fileReport({ source: "witness", facts: [{ type: "robbery", how: "saw", x: 380, y: 620, t: 0, perpId: "player", tags: [], severity: 0.8 }], establishmentId: "corner_store" });
  const r = report.getComponent("CrimeReportComponent");
  const first = { x: 380, y: 620 };
  run(world, 20);
  addLead(r, 700, 800, world.clock.now, "officer_down");
  addLead(r, 900, 800, world.clock.now + 5, "officer_down");
  assert.deepEqual({ x: pressurePoint(r).x, y: pressurePoint(r).y }, { x: 900, y: 800 }, "freshest lead wins");
  r.searchRadius = 180;
  world.systems.police.buildSearchPoints(r);
  const far = r.searchPoints.filter((p) => Math.hypot(p.x - first.x, p.y - first.y) > 400);
  const ahead = r.searchPoints.filter((p) => p.x > 1000);
  assert.ok(far.length >= 4, "the search is anchored on the new carnage, not the old scene");
  assert.ok(ahead.length >= 1, "points are projected ahead of the trail");
  assert.ok(r.searchPoints.some((p) => Math.hypot(p.x - 900, p.y - 800) > 180 * 1.2), "wider than the old tight ring");
});

// ---- Police behaviour fixes ----

const { spawn, despawn } = await import("../scripts/system/utils/heist/world.js");

function squadOnScene(seed = 13) {
  const { world } = boot(seed);
  robCornerStore(world);
  lowerWeapon(world);
  teleportPlayer(world, 1500, 1650);
  let officers = [];
  for (let i = 0; i < 90 / DT && officers.length < 2; i++) {
    world.step(DT);
    officers = police(world);
  }
  assert.ok(officers.length >= 2, "squad arrived");
  return { world, officers };
}

test("police shots pass through other police", () => {
  const { world, officers } = squadOnScene();
  const [a, b] = officers;
  const pa = a.getComponent("Position");
  const pb = b.getComponent("Position");
  pa.x = 1000; // open road, so the shots are not stopped by a wall wherever the squad happened to arrive
  pa.y = 880;
  pb.x = pa.x + 80;
  pb.y = pa.y;
  const hp = b.getComponent("HealthComponent").health;
  const aim = a.getComponent("AimComponent");
  aim.angle = 0;
  for (let i = 0; i < 20; i++) world.systems.firearm.trace(a, pa.x, pa.y, 0, weapons.pistol, aim);
  assert.equal(b.getComponent("HealthComponent").health, hp, "no friendly fire");
  // while the player in the same line is still hit
  const pp = world.player.getComponent("Position");
  pp.x = pa.x + 160;
  pp.y = pa.y;
  const php = world.player.getComponent("HealthComponent").health;
  for (let i = 0; i < 20; i++) world.systems.firearm.trace(a, pa.x, pa.y, 0, { ...weapons.pistol, range: 400 }, aim);
  assert.ok(world.player.getComponent("HealthComponent").health < php, "the player behind them is still hittable");
});

test("a police car wedged against a building backs out, then lets the officers out", () => {
  const { world } = boot();
  // Drives north into the corner store's south wall (y 760)
  spawn(
    "vehicle",
    {
      Position: { x: 300, y: 830 },
      SpriteComponent: { spriteKey: "car_police", layer: "fg1" },
      VehicleComponent: { kind: "police", health: 220, angle: -Math.PI / 2, cargo: [{ weaponId: "pistol", speed: 1, magSize: 7 }, { weaponId: "pistol", speed: 1, magSize: 7 }], unit: 99, speedMult: 1 },
      InteractableComponent: { enabled: false },
    },
    "unit_99",
  );
  const car = world.entityManager.getEntityById("unit_99");
  const v = car.getComponent("VehicleComponent");
  v.path = [{ x: 300, y: 700 }];
  let gotOut = false;
  for (let i = 0; i < 20 / DT; i++) {
    world.step(DT);
    if (v.cargo.length === 0) gotOut = true;
  }
  assert.ok(gotOut, "stuck car gave up and the officers got out instead of idling forever");
  assert.ok(v.recoveries >= 1, "it tried to back out first");
});

// ---- Vehicle physics (utils/heist/carPhysics.js) ----
// Test spot: Mercer Ave around x 700-900, y 870 has no parked cars
function carWorld() {
  const { world } = boot();
  const addCar = (id, x, y, angle = 0, extra = {}) => {
    spawn("vehicle", { Position: { x, y }, VehicleComponent: { angle, ...extra } }, id);
    return world.entityManager.getEntityById(id);
  };
  // Clear the city's parked cars when a test needs open road
  const clearRoad = () => {
    for (const e of [...world.entityManager.world]) if (e.hasComponent("VehicleComponent")) despawn(e);
  };
  return { world, addCar, clearRoad };
}
const driven = (car, throttle, steer = 0) => {
  const v = car.getComponent("VehicleComponent");
  v.driverId = "ghost"; // nobody to carry, but it makes the car driven
  v.throttle = throttle;
  v.steer = steer;
  return v;
};

test("a car that hits a parked one transfers momentum instead of stopping dead", () => {
  const { world, addCar } = carWorld();
  const parked = addCar("parked", 800, 870);
  const mover = addCar("mover", 700, 870);
  driven(mover, 1);
  const px = parked.getComponent("Position").x;
  run(world, 2);
  assert.ok(parked.getComponent("Position").x > px + 5, "the parked car was shunted forward");
  assert.ok(mover.getComponent("Position").x < parked.getComponent("Position").x, "no driving through it");
  driven(mover, 0);
  run(world, 5);
  assert.ok(Math.abs(parked.getComponent("VehicleComponent").speed) < 5, "the shunted car rolls to a stop");
});

test("a heavier car shoves a lighter one further", () => {
  const shunted = (mass) => {
    const { world, addCar } = carWorld();
    const parked = addCar("parked", 800, 870, 0, { handling: { mass } });
    driven(addCar("mover", 700, 870), 1);
    const x0 = parked.getComponent("Position").x;
    run(world, 1.2);
    return parked.getComponent("Position").x - x0;
  };
  assert.ok(shunted(400) > shunted(6000), "mass matters");
});

test("an off-centre hit spins the struck car, and a head-on one barely does", () => {
  const spinOf = (offset) => {
    const { world, addCar } = carWorld();
    const parked = addCar("parked", 800, 870);
    driven(addCar("mover", 700, 870 + offset), 1);
    let peak = 0;
    for (let i = 0; i < 1.5 / DT; i++) {
      world.step(DT);
      peak = Math.max(peak, Math.abs(parked.getComponent("VehicleComponent").spin));
    }
    return peak;
  };
  assert.ok(spinOf(22) > spinOf(0) + 0.5, "glancing blow rotates the car far more");
});

test("steering alone turns a rolling car, and does nothing to a stopped one", () => {
  const { world, addCar, clearRoad } = carWorld();
  clearRoad();
  const car = addCar("c", 100, 870);
  const v = driven(car, 1);
  run(world, 1);
  v.throttle = 0;
  v.steer = 1;
  const a0 = v.angle;
  run(world, 0.5);
  assert.ok(v.angle > a0 + 0.3, "coasting car still turns with no throttle");
  const stopped = addCar("s", 100, 1100);
  driven(stopped, 0, 1);
  run(world, 1);
  assert.ok(Math.abs(stopped.getComponent("VehicleComponent").angle) < 0.01, "a stationary car cannot pivot on the spot");
});

test("vehicle models differ: a van turns slower than a sports car, a muscle car's tail steps out", () => {
  const drive = (model) => {
    const { world, addCar, clearRoad } = carWorld();
    clearRoad();
    const v = driven(addCar("c", 100, 870, 0, { model }), 1);
    run(world, 2);
    v.steer = 1;
    const a0 = v.angle;
    let slide = 0;
    for (let i = 0; i < 0.67 / DT; i++) {
      world.step(DT);
      slide = Math.max(slide, Math.abs(-v.vx * Math.sin(v.angle) + v.vy * Math.cos(v.angle)));
    }
    return { turn: v.angle - a0, slide };
  };
  const van = drive("van");
  const sports = drive("sports");
  const muscle = drive("muscle");
  const sedan = drive("sedan");
  assert.ok(van.turn < sports.turn * 0.6, "van is lumbering");
  assert.ok(muscle.slide > sedan.slide * 1.5, "muscle car steps its tail out under power");
});

test("the handbrake breaks the rear tyres loose into a slide", () => {
  const { world, addCar, clearRoad } = carWorld();
  clearRoad();
  const v = driven(addCar("c", 100, 870), 1);
  run(world, 1.5);
  v.throttle = 0;
  v.steer = 1;
  v.handbrake = true;
  let slip = 0;
  for (let i = 0; i < 1 / DT; i++) {
    world.step(DT);
    slip = Math.max(slip, Math.abs(Math.atan2(-v.vx * Math.sin(v.angle) + v.vy * Math.cos(v.angle), v.speed)));
  }
  assert.ok(slip > 0.3, "the car points well away from where it is travelling");
});

test("a pedestrian is held outside a car, is never pinned against it, and can slide along it", () => {
  const { world, addCar } = carWorld();
  const car = addCar("parked", 800, 870);
  const pos = world.player.getComponent("Position");
  const m = world.player.getComponent("MoveComponent");
  const walk = (x, y, seconds) => {
    for (let i = 0; i < seconds / DT; i++) {
      m.intentX = x;
      m.intentY = y;
      world.step(DT);
    }
    m.intentX = m.intentY = 0;
  };
  const pr = world.player.getComponent("ActorComponent").radius;
  const hw = car.getComponent("VehicleComponent").handling.width / 2;
  teleportPlayer(world, 800, 820);
  walk(0, 1, 2);
  assert.ok(870 - pos.y >= hw + pr - 1.5, "stopped at the side of the car body");
  assert.ok(pos.y > 825, "did walk up to it");
  const y0 = pos.y;
  walk(0, -1, 1);
  assert.ok(pos.y < y0 - 40, "still touching, they back away freely");
  teleportPlayer(world, 790, 820);
  walk(1, 1, 2);
  assert.ok(pos.x > 850, "pushing diagonally slides them round the car instead of sticking");
  teleportPlayer(world, 805, 872);
  walk(1, 0, 1.5);
  assert.ok(Math.abs(pos.y - 870) > hw + pr - 2 || Math.abs(pos.x - 800) > 31 + pr - 2, "dropped inside the body they are pushed clear");
  assert.ok(pos.x > 805, "and can walk on");
});

test("a driven car throws a pedestrian forward and hurts them; a parked one does not", () => {
  const { world, addCar } = carWorld();
  const car = addCar("mover", 700, 870);
  const victim = roleIn(world, "clerk", "corner_store");
  const vp = victim.getComponent("Position");
  vp.x = 760;
  vp.y = 870;
  victim.getComponent("MindComponent").home = { x: 760, y: 870 }; // standing there, not walking back to the shop (round the car)
  victim.getComponent("HealthComponent").health = 1000; // survive the hit so the knock-back is visible
  const hp = victim.getComponent("HealthComponent").health;
  run(world, 0.5);
  assert.equal(victim.getComponent("HealthComponent").health, hp, "a parked car is harmless");
  driven(car, 1);
  const x0 = vp.x;
  let farthest = x0;
  for (let i = 0; i < 2 / DT; i++) {
    world.step(DT);
    farthest = Math.max(farthest, vp.x);
  }
  assert.ok(victim.getComponent("HealthComponent").health < hp, "driven car injures");
  assert.ok(farthest > x0 + 8, "and throws them forward");
});

test("a car bounces off a wall instead of sticking to it", () => {
  const { world, addCar } = carWorld();
  // Drives north into the corner store's south wall (y 760)
  const car = addCar("mover", 300, 830, -Math.PI / 2);
  const v = driven(car, 1);
  let rebounded = false;
  for (let i = 0; i < 3 / DT; i++) {
    world.step(DT);
    if (v.speed < -5) rebounded = true;
  }
  assert.ok(rebounded, "reversed off the wall");
  assert.ok(v.health < v.maxHealth, "and took crash damage");
});

const reportOf = (world, officer) =>
  world.entityManager.getEntityById(officer.getComponent("PoliceTaskComponent").reportId).getComponent("CrimeReportComponent");

// Put the whole team into the hunt posture around a point, the way a radio call would
function startHunt(world, officers, target) {
  const report = reportOf(world, officers[0]);
  report.leads = [];
  report.lastKnown = { ...target, t: world.clock.now };
  report.hostileAt = world.clock.now;
  world.systems.police.setPosture(report, "hunt", world.clock.now);
  return report;
}

test("a hunting team fans out and sweeps instead of hovering, then stands down when the hunt is lost", () => {
  const { world, officers } = squadOnScene();
  const target = { x: 860, y: 700 };
  teleportPlayer(world, 1500, 1500); // well out of sight: nobody makes contact
  const report = startHunt(world, officers, target);
  const seen = officers.map(() => []);
  for (let i = 0; i < 25 / DT; i++) {
    world.step(DT);
    officers.forEach((o, k) => {
      const p = o.getComponent("Position");
      seen[k].push(Math.hypot(p.x - target.x, p.y - target.y));
    });
  }
  officers.forEach((o, k) => {
    assert.equal(o.getComponent("PoliceTaskComponent").mode, "hunt", "everyone follows the team posture");
    assert.ok(Math.max(...seen[k].slice(-700)) > 100, `officer ${k} swept away from the target, not hovering on it`);
  });
  run(world, 25);
  assert.equal(report.posture, "stand_down", "no contact: the hunt ends and the team goes back to its cars");
  assert.equal(report.status, "closed");
  officers.forEach((o) => assert.equal(o.getComponent("PoliceTaskComponent").mode === "hunt", false));
  run(world, 60);
  officers.forEach((o) => assert.ok(["stand_down", "patrol"].includes(o.getComponent("PoliceTaskComponent").mode), "back to their cars or their beat, not lingering at the scene"));
});

test("a downed officer on a closed incident is not reported again when another officer finds the body", () => {
  const { world, officers } = squadOnScene();
  const [victim, partner] = officers;
  const report = reportOf(world, partner);
  applyDamage(victim, world.player, "head", 100);
  run(world, 0.5);
  assert.ok(report.downedOfficerIds.includes(victim.id), "the incident knows about the officer");
  closeIncident(report, world.clock.now, "test", { silent: true });
  const before = allReports().length;
  const at = victim.getComponent("Position");
  // the partner comes across the body
  partner.getComponent("KnowledgeComponent").facts.push({ id: "f_found", type: "officer_down", how: "saw", x: at.x, y: at.y, t: world.clock.now, perpId: null, tags: [], weaponId: null, subjectId: victim.id, severity: 0.95, reported: false });
  run(world, 2);
  assert.equal(allReports().length, before, "no new incident for the same officer");
});

test("officers standing on the same spot are pushed apart", () => {
  const { world, officers } = squadOnScene();
  const [a, b] = officers;
  const pa = a.getComponent("Position");
  const pb = b.getComponent("Position");
  startHunt(world, officers, { x: pa.x, y: pa.y });
  for (const o of officers) o.getComponent("PoliceTaskComponent").slotAngle = 0; // identical slots
  pb.x = pa.x + 2;
  pb.y = pa.y;
  run(world, 3);
  assert.ok(Math.hypot(pa.x - pb.x, pa.y - pb.y) > 20, "no stacking");
});

test("killing an officer puts the partner and later units into the hunt, not a stale search", () => {
  const { world, officers } = squadOnScene();
  const [victim, partner] = officers;
  const report = reportOf(world, partner);
  assert.equal(report.posture, "scene");
  applyDamage(victim, world.player, "head", 100);
  run(world, 0.5);
  assert.equal(report.posture, "hunt");
  assert.equal(partner.getComponent("PoliceTaskComponent").mode, "hunt");
  assert.ok(partner.getComponent("WeaponHolderComponent").raised, "weapons up");
  const vp = victim.getComponent("Position");
  assert.ok(report.leads.some((l) => l.kind === "officer_down" && Math.hypot(l.x - vp.x, l.y - vp.y) < 1));
});

test("once one officer identifies the suspect the whole team pursues, and colleagues' gunfire doesn't redirect them", () => {
  const { world, officers } = squadOnScene();
  const report = reportOf(world, officers[0]);
  // One officer positively identifies the player
  const o = officers[0];
  const op = o.getComponent("Position");
  teleportPlayer(world, op.x + 90, op.y);
  const holder = world.player.getComponent("WeaponHolderComponent");
  holder.raised = true;
  holder.raisedUntil = 1e9;
  for (let i = 0; i < 6 / DT && report.posture !== "pursue"; i++) {
    o.getComponent("MoveComponent").facing = 0; // watching the player
    world.step(DT);
  }
  assert.equal(report.posture, "pursue");
  world.step(DT);
  for (const officer of officers) {
    const task = officer.getComponent("PoliceTaskComponent");
    assert.equal(task.mode, "pursue", "every officer follows the posture");
    assert.ok(!/GUNSHOT|SEARCHING AREA|RESPONDING/.test(task.label), `consistent label (${task.label})`);
  }
  // A colleague firing doesn't make the others "investigate a gunshot"
  emit(HeistEvents.NOISE, { x: op.x, y: op.y, loudness: 500, kind: "gunshot", sourceId: o.id });
  run(world, 1);
  officers.forEach((officer) => assert.equal(officer.getComponent("PoliceTaskComponent").mode, "pursue"));
});

test("no CCTV review is announced unless a working camera recorded something", () => {
  const { world, officers } = squadOnScene();
  const report = reportOf(world, officers[0]);
  report.cctvReviewed = false;
  const modes = new Set();
  for (let i = 0; i < 40 / DT; i++) {
    world.step(DT);
    for (const o of officers) {
      const t = o.getComponent("PoliceTaskComponent");
      if (t.mode === "question" && t.action === "cctv") modes.add("cctv");
    }
  }
  const est = world.entityManager.getEntityById(report.establishmentId);
  const footage = world.systems.police.hasFootage(est);
  assert.equal(modes.has("cctv"), footage, "CCTV review happens only when there is footage");
});

test("police called about a killing inside a shop search that shop first, and stay near it", () => {
  const { world, log } = boot();
  const inside = world.entityManager.world.filter((e) => e.getComponent("MindComponent")?.establishmentId === "petrol");
  teleportPlayer(world, 1130, 570);
  for (const e of inside) applyDamage(e, world.player, "head", 100);
  emit(HeistEvents.NOISE, { x: 1130, y: 570, loudness: weapons.pistol.noise, kind: "gunshot", sourceId: "player" });
  teleportPlayer(world, 2200, 1700); // gone: a player left standing at the scene gets recognised from the witnesses' description
  const b = { x: 1000, y: 480, w: 260, h: 180 };
  let enteredBuilding = false;
  let farthest = 0;
  // The search phase only: with nothing new (repeat finds of the same body do not count) the incident cools after
  // `incident.staleAfter` (60 s) and units are released, so they rightly leave after that
  for (let i = 0; i < 55 / DT; i++) {
    world.step(DT);
    for (const o of police(world)) {
      const p = o.getComponent("Position");
      if (p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h) enteredBuilding = true;
      farthest = Math.max(farthest, Math.hypot(p.x - (b.x + b.w / 2), p.y - (b.y + b.h / 2)));
    }
  }
  assert.ok(allReports().length >= 1, `reported: ${log.join(" | ")}`);
  assert.equal(allReports()[0].getComponent("CrimeReportComponent").establishmentId, "petrol", "building inferred from the evidence");
  assert.ok(enteredBuilding, "the first unit went inside");
  assert.ok(farthest < 520, `first search stayed near the scene (farthest ${Math.round(farthest)}px)`);
});

test("repeat calls about the same body raise urgency, not the wanted level or unit count", () => {
  const { world } = boot();
  const wanted = world.player.getComponent("WantedComponent");
  const body = (x, y) => [{ type: "body", how: "saw", x, y, t: world.clock.now, perpId: null, tags: [], severity: 0.7 }];
  const first = fileReport({ source: "witness", facts: body(1100, 704), reporterName: "A" });
  const r = first.getComponent("CrimeReportComponent");
  const heat = wanted.heat;
  for (const [i, who] of ["B", "C", "D", "E", "F", "G"].entries()) {
    fileReport({ source: "witness", facts: body(1100 + i * 4, 704), reporterName: who });
  }
  assert.equal(wanted.heat, heat, "same evidence does not add heat");
  assert.ok(r.urgency >= 1 && r.corroborations === 6);
  run(world, 20);
  // one homicide is one response (both cars and two officers); six callers do not make it bigger
  assert.ok(r.unitsSent <= 4, `one body, one response (sent ${r.unitsSent})`);
  fileReport({ source: "witness", facts: body(1100, 880), reporterName: "H" });
  assert.equal(wanted.heat, heat, "reports never heat anyone up: only what a person does does");
});

test("an officer reviewing CCTV is labelled as such, not as questioning a witness", () => {
  const { world, officers } = squadOnScene();
  const task = officers[0].getComponent("PoliceTaskComponent");
  task.mode = "question";
  task.action = "cctv";
  task.timer = 4;
  world.step(DT);
  assert.equal(task.label, "REVIEWING CCTV");
});

function assignWitness(world, officer, witness) {
  const task = officer.getComponent("PoliceTaskComponent");
  const op = officer.getComponent("Position");
  const spot = world.nav.nearestFree(op.x + 110, op.y);
  const wp = witness.getComponent("Position");
  wp.x = spot.x;
  wp.y = spot.y;
  task.mode = "question";
  task.action = "witness";
  task.witnessId = witness.id;
  task.questionStart = world.clock.now;
  task.timer = 2;
  task.target = null;
  return task;
}

test("a fleeing witness stops when an officer addresses them and gives a statement", () => {
  const { world, officers } = squadOnScene();
  teleportPlayer(world, 1500, 1650);
  const op0 = officers[0].getComponent("Position");
  op0.x = 1000; // open road: where the squad happened to unload may be boxed in by the car
  op0.y = 880;
  const witness = pedestrianNear(world, 300, 790);
  witness.getComponent("KnowledgeComponent").facts.push({ id: "f_t", type: "body", how: "saw", x: 0, y: 0, t: 0, perpId: null, tags: [], weaponId: null, severity: 0.7, reported: false });
  const mind = witness.getComponent("MindComponent");
  const task = assignWitness(world, officers[0], witness);
  const report = world.entityManager.getEntityById(task.reportId).getComponent("CrimeReportComponent");
  // Mid-flight panic
  mind.state = "flee";
  mind.reaction = "flee";
  mind.since = world.clock.now;
  const states = new Set();
  for (let i = 0; i < 6 / DT; i++) {
    world.step(DT);
    states.add(mind.state);
  }
  assert.ok(states.has("answer"), `witness stopped to answer (saw ${[...states]})`);
  assert.ok(report.questioned.includes(witness.id), "statement taken");
});

test("an armed civilian approached by police is flagged as a suspect, not questioned", () => {
  const { world, officers } = squadOnScene();
  const person = pedestrianNear(world, 300, 790);
  const task = assignWitness(world, officers[0], person);
  const report = world.entityManager.getEntityById(task.reportId).getComponent("CrimeReportComponent");
  const mind = person.getComponent("MindComponent");
  mind.state = "fight";
  mind.nextThink = 1e9;
  const urgency = report.urgency;
  run(world, 1);
  assert.ok(report.leads.some((l) => l.kind === "suspect"), "suspect lead recorded");
  assert.ok(report.urgency > urgency);
  assert.notEqual(mind.state, "answer");
});

// ---- Panic ceiling, body curiosity, police reassurance ----

const { assessDanger } = await import("../scripts/system/utils/heist/decision.js");

test("a gunshot in the open scares a pedestrian, but panic resets once nothing is dangerous for a minute", () => {
  const { world } = boot();
  const ped = pedestrianNear(world, 300, 790);
  ped.getComponent("PersonalityComponent").courage = 0.2;
  const mind = ped.getComponent("MindComponent");
  shotAt(world, 300, 880);
  teleportPlayer(world, 1500, 1500);
  run(world, 3);
  assert.ok(["flee", "hide", "freeze", "report"].includes(mind.state), `panicked (${mind.state})`);
  run(world, 90);
  assert.ok(!["flee", "hide", "freeze"].includes(mind.state), `calmed down (${mind.state})`);
  assert.equal(mind.fear < 0.2, true);
});

test("witnessed violence fades from memory instead of counting forever", () => {
  const dangerAt = (violence) => assessDanger({ dist: 400, violence });
  assert.ok(dangerAt(1) > dangerAt(0.3));
  assert.equal(dangerAt(0), 0);
});

test("police nearby lower danger, but much less when you're being aimed at", () => {
  const base = { dist: 200, gunshot: 0.8, violence: 0.8 };
  assert.ok(assessDanger({ ...base, police: 1 }) < assessDanger({ ...base, police: 0 }) * 0.6);
  const aimedNo = assessDanger({ dist: 100, aimed: true, police: 0 });
  const aimedPolice = assessDanger({ dist: 100, aimed: true, police: 1 });
  assert.ok(aimedPolice > aimedNo * 0.7, "a gun in your face is still scary");
});

test("seeing a body draws NPCs to hover around it at a distance instead of panicking", () => {
  const { world } = boot();
  teleportPlayer(world, 1500, 1500);
  const ped = pedestrianNear(world, 300, 790);
  ped.getComponent("PersonalityComponent").courage = 0.5;
  const mind = ped.getComponent("MindComponent");
  const body = world.nav.nearestFree(300, 900);
  ped.getComponent("KnowledgeComponent").facts.push({ id: "f_body", type: "body", how: "saw", x: body.x, y: body.y, t: 0, perpId: null, tags: [], weaponId: null, severity: 0, reported: true });
  let gawked = false;
  let nearest = Infinity;
  let farthest = 0;
  const states = new Set();
  for (let i = 0; i < 40 / DT; i++) {
    world.step(DT);
    states.add(mind.state);
    if (mind.state === "gawk" && mind.gawk?.settled) {
      gawked = true;
      const p = ped.getComponent("Position");
      const d = Math.hypot(p.x - body.x, p.y - body.y);
      nearest = Math.min(nearest, d);
      farthest = Math.max(farthest, d);
    }
  }
  assert.ok(gawked, `went to look (saw ${[...states]})`);
  assert.ok(![...states].some((s) => ["flee", "hide", "freeze"].includes(s)), "no panic over a body");
  assert.ok(nearest > 90 && farthest < 280, `hovers at a distance (${Math.round(nearest)}-${Math.round(farthest)}px)`);
  run(world, 120);
  assert.equal(mind.state === "gawk", false, "eventually goes back to their routine");
  assert.ok(mind.gawked.has("f_body"), "does not return to the same body");
});

test("a shot is stopped by a wall: nobody behind it is hit, even hugging the other side", () => {
  const { world } = boot(5);
  const nav = ServiceLocator.resolve("game", "NavGrid");
  const shooter = roleIn(world, "clerk", "corner_store");
  const target = world.player;
  const hits = [];
  ServiceLocator.resolve("game", "EventSystem").on(HeistEvents.HIT, (e) => e.targetId === target.id && hits.push(e));
  const def = { range: 600, damage: 10, pellets: 1, spread: 0, cooldown: 0, noise: 0 };
  const holder = { mag: 1e9, reserve: 0 };
  const aim = { angle: 0, spreadMult: 1 };
  const est = world.entityManager.world.map((e) => e.getComponent("EstablishmentComponent")).find((c) => c?.id === "corner_store");
  const b = est.bounds;
  let tried = 0;
  let first;
  for (let iy = b.y + 22; iy < b.y + b.h - 22; iy += 3) {
    for (let ix = b.x + 22; ix < b.x + b.w - 22; ix += 3) {
      for (let a = 0; a < 6.283; a += 0.35) {
        const ox = ix + Math.cos(a) * 45;
        const oy = iy + Math.sin(a) * 45;
        const outside = ox < b.x || ox > b.x + b.w || oy < b.y || oy > b.y + b.h;
        if (!outside || nav.isBlockedAt(ox, oy) || nav.isBlockedAt(ix, iy)) continue;
        // the line must pass through real wall (12px or more), not graze a corner or a door frame
        const len = Math.hypot(ix - ox, iy - oy);
        let inWall = 0;
        for (let d = 0; d < len; d++) if (nav.isBlockedAt(ox + ((ix - ox) * d) / len, oy + ((iy - oy) * d) / len)) inWall++;
        if (inWall < 12) continue;
        const tp = target.getComponent("Position");
        const sp = shooter.getComponent("Position");
        tp.x = ix;
        tp.y = iy;
        sp.x = ox;
        sp.y = oy;
        aim.angle = Math.atan2(iy - oy, ix - ox);
        const before = hits.length;
        world.systems.firearm.fire(shooter, holder, aim, def, 0);
        if (hits.length > before) first ??= { ox: Math.round(ox), oy: Math.round(oy), ix, iy };
        tried++;
      }
    }
  }
  assert.ok(tried > 100, `tried ${tried} shots through walls`);
  assert.equal(hits.length, 0, JSON.stringify({ tried, first: hits.slice(0, 2), at: first }));
});
