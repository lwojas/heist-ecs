// Locations recover while the player is away: cash and stock come back along the curve, replacements stand
// in the empty places, and none of it happens in front of the player or touches the bodies left behind.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { interactionActions } = await import("../scripts/system/utils/heist/interactions.js");
const { kill } = await import("../scripts/system/utils/heist/combat.js");
const { recoveredFraction, recovery } = await import("../scripts/data/heist/Recovery.js");

const FAR = { x: 2300, y: 1700 }; // well outside the abandon distance of the corner store (160, 460)
const NEAR = { x: 300, y: 600 };

function boot() {
  const world = createHeistWorld({ headless: true, seed: 7, map: "prototype" });
  return { world, em: world.entityManager };
}
const moveTo = (world, p) => Object.assign(world.player.getComponent("Position"), p);
// Only the recovery system runs: the rest of the city (police, arrests) is not what is under test
const run = (world, seconds) => {
  for (let i = 0; i < seconds; i++) world.systems.recovery.update(1);
};
const stateOf = (em, id) => em.getEntityById(id).getComponent("RecoveryComponent");
const till = (em, id) => em.getEntityById(`${id}_loot_0`);
const staffOf = (em, id) => em.world.filter((e) => e.getComponent("MindComponent")?.establishmentId === id && e.getComponent("ActorComponent")?.staff);

function rob(world, em, id) {
  interactionActions.take_loot(world.player, till(em, id));
}

test("the curve is data: 0, 10, 25, 50, 75, 100 percent", () => {
  const c = recovery.curves.standard;
  for (const [t, f] of [[0, 0], [60, 0.1], [120, 0.25], [300, 0.5], [600, 0.75], [900, 1], [5000, 1]]) {
    assert.ok(Math.abs(recoveredFraction(c, t) - f) < 1e-9, `${t}s`);
  }
});

test("a robbed shop recovers its till progressively, only while the player is away", () => {
  const { world, em } = boot();
  moveTo(world, NEAR);
  const loot = till(em, "corner_store").getComponent("LootComponent");
  const full = loot.amount;
  rob(world, em, "corner_store");
  run(world, 600);
  assert.equal(stateOf(em, "corner_store").state, "depleted");
  assert.ok(loot.taken, "nothing comes back while the player is close");

  moveTo(world, FAR);
  run(world, 5);
  assert.equal(stateOf(em, "corner_store").state, "recovering");
  run(world, 70);
  assert.ok(!loot.taken && loot.amount > 0 && loot.amount <= full * 0.15, `~10% after a minute: ${loot.amount}/${full}`);
  run(world, 250);
  assert.ok(Math.abs(loot.amount - full * 0.5) <= full * 0.1, `~50% after five: ${loot.amount}/${full}`);

  // returning pauses it rather than resetting it
  moveTo(world, NEAR);
  run(world, 300);
  const paused = stateOf(em, "corner_store").away;
  assert.ok(paused > 300 && paused < 360, `clock paused: ${paused}`);
  assert.equal(stateOf(em, "corner_store").state, "depleted");

  moveTo(world, FAR);
  run(world, 700);
  assert.equal(loot.amount, full);
  assert.equal(stateOf(em, "corner_store").state, "recovered");
});

test("taking the till again restarts the clock", () => {
  const { world, em } = boot();
  moveTo(world, NEAR);
  rob(world, em, "corner_store");
  moveTo(world, FAR);
  run(world, 130);
  moveTo(world, NEAR);
  run(world, 3);
  assert.ok(!till(em, "corner_store").getComponent("LootComponent").taken);
  rob(world, em, "corner_store");
  run(world, 3);
  assert.ok(stateOf(em, "corner_store").away < 5);
});

test("a killed clerk is replaced after recovery, never in view, and the body stays", () => {
  const { world, em } = boot();
  moveTo(world, NEAR);
  const [clerk] = staffOf(em, "corner_store").filter((e) => e.getComponent("ActorComponent").role === "clerk");
  kill(clerk, world.player);
  rob(world, em, "corner_store");
  moveTo(world, FAR);

  globalThis.game.camera = { view: { x: 0, y: 0, width: 5000, height: 5000 } };
  run(world, 1000);
  assert.ok(!staffOf(em, "corner_store").some((e) => e !== clerk && e.getComponent("ActorComponent").role === "clerk"), "nobody appears while it is on screen");
  delete globalThis.game.camera;

  run(world, 5);
  const clerks = staffOf(em, "corner_store").filter((e) => e.getComponent("ActorComponent").role === "clerk");
  const fresh = clerks.filter((e) => e !== clerk);
  assert.equal(fresh.length, 1, "a replacement clerk");
  assert.ok(em.world.includes(clerk) && clerk.getComponent("BodyComponent").dead, "the old body is untouched");
  assert.equal(stateOf(em, "corner_store").state, "recovered");
  assert.equal(em.getEntityById("corner_store").getComponent("EstablishmentComponent").staffIds.includes(fresh[0].id), true);
});

test("a house recovers its resident and drawer", () => {
  const { world, em } = boot();
  moveTo(world, { x: 1400, y: 560 });
  const house = "house_ne";
  const resident = em.world.find((e) => e.getComponent("MindComponent")?.establishmentId === house);
  kill(resident, world.player);
  interactionActions.search(world.player, em.getEntityById(`${house}_search_0`));
  moveTo(world, { x: 100, y: 1700 });
  run(world, 1300);
  const live = em.world.filter((e) => e.getComponent("MindComponent")?.establishmentId === house && e !== resident);
  assert.equal(live.length, 1);
  assert.equal(em.getEntityById(`${house}_search_0`).getComponent("SearchableComponent").searched, false);
  assert.equal(stateOf(em, house).state, "recovered");
});

test("unique loot never comes back", () => {
  const { world, em } = boot();
  moveTo(world, NEAR);
  const loot = till(em, "corner_store").getComponent("LootComponent");
  loot.renewable = "unique";
  rob(world, em, "corner_store");
  moveTo(world, FAR);
  run(world, 1000);
  assert.ok(loot.taken);
});
