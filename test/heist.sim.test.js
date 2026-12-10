// Headless simulation of the core loop. No Phaser: entities have no sprites.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { setGoal } = await import("../scripts/system/utils/heist/pathing.js");
const { HeistEvents } = await import("../scripts/data/heist/HeistEvents.js");
const { allReports } = await import("../scripts/system/utils/heist/reports.js");
const { ServiceLocator } = await import("../scripts/services/ServiceLocator.js");
const { applyDamage } = await import("../scripts/system/utils/heist/combat.js");
const { interactionActions, interactionGuards } = await import("../scripts/system/utils/heist/interactions.js");

const DT = 1 / 30;

function boot(seed = 7) {
  const world = createHeistWorld({ headless: true, seed });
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
const police = (world) =>
  world.entityManager.world.filter((e) => e.hasComponent("PoliceTaskComponent") && e.getComponent("ActorComponent")?.faction === "police");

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
  run(world, 30);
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

test("deposit secures cash and the target wins the run; death loses unsecured cash", () => {
  const { world } = boot();
  const wallet = world.player.getComponent("WalletComponent");
  const locker = world.entityManager.world.find((e) => e.getComponent("InteractableComponent")?.action === "deposit");
  wallet.cash = 2600;
  interactionActions.deposit(world.player, locker);
  assert.equal(wallet.banked, 2600);
  assert.equal(wallet.cash, 0);
  assert.equal(world.run().status, "won");
});

test("collar detonation ends the run", () => {
  const { world } = boot();
  world.player.getComponent("BombCollarComponent").timeLeft = 1;
  run(world, 2);
  assert.equal(world.run().status, "exploded");
});

test("civilians who find a dead body call the police, and a wiped-out squad is replaced", () => {
  const { world } = boot(13);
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
  // someone walking past sees the bodies / empty car and the squad gets replaced
  run(world, 40);
  assert.ok(sent.unitsSent > before, "replacement unit dispatched after the squad died");
  const bodyFacts = world.entityManager.world.flatMap((e) => e.getComponent("KnowledgeComponent")?.facts ?? []).filter((f) => f.type === "officer_down" || f.type === "body");
  assert.ok(bodyFacts.length > 0, "someone noticed the scene");
});
