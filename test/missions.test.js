// Mission manager, progression script and narrative queue, headless.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { HeistEvents } = await import("../scripts/data/heist/HeistEvents.js");
const { ServiceLocator } = await import("../scripts/services/ServiceLocator.js");
const { MissionManager } = await import("../scripts/system/utils/heist/missions.js");
const { interactionActions } = await import("../scripts/system/utils/heist/interactions.js");

const DT = 1 / 30;
const seen = [];

function boot() {
  const world = createHeistWorld({ headless: true, seed: 7, map: "prototype" });
  const events = ServiceLocator.resolve("game", "EventSystem");
  seen.length = 0;
  for (const name of Object.values(HeistEvents)) events.on(name, (e) => seen.push([name, e]));
  return world;
}
const run = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) world.step(DT);
};
const till = (world) => world.entityManager.world.find((e) => e.getComponent("LootComponent")?.kind === "cash");
const steal = (world, amount) => {
  const t = till(world);
  t.getComponent("LootComponent").amount = amount;
  t.getComponent("LootComponent").taken = false;
  interactionActions.take_loot(world.player, t);
};
const names = () => seen.map(([n]) => n);

test("the game starts with the main mission and a $2,500 objective, no timer", () => {
  const world = boot();
  const { main } = world.missions.view();
  assert.equal(main.title, "Pay Your Debt");
  assert.equal(main.objectives[0].text, "Steal $2,500");
  assert.equal(main.objectives[0].progress, 0);
  run(world, 5);
  assert.equal(world.run().status, "playing");
});

test("stolen money advances the objective; reaching the target completes it and pauses for progression", () => {
  const world = boot();
  steal(world, 1000);
  let o = world.missions.view().main.objectives[0];
  assert.equal(o.current, 1000);
  assert.equal(o.progress, 0.4);
  assert.equal(o.currentText + " / " + o.targetText, "$1,000 / $2,500");
  steal(world, 1600);
  assert.equal(world.missions.get("tormentor_intro").status, "completed");
  assert.ok(names().includes(HeistEvents.OBJECTIVE_COMPLETED));
  assert.ok(names().includes(HeistEvents.MISSION_COMPLETED));
  // gameplay holds; the next mission does not start in the frame the last one completed
  assert.equal(world.missions.paused, true);
  assert.equal(world.missions.get("tormentor_raise").status, "inactive");
});

test("progression: message, card the player dismisses, then the next objective with a new target", () => {
  const world = boot();
  steal(world, 2600);
  const now0 = world.clock.now;
  run(world, 1);
  assert.equal(world.clock.now, now0, "the simulation clock is held while paused");
  const { narrative } = world.systems;
  assert.equal(narrative.message.speaker, "tormentor");
  // the opening message, then this message, time out; then the card appears and waits for a button
  for (let i = 0; i < 12 / DT && !narrative.card; i++) world.step(DT);
  assert.equal(narrative.card?.title, "The Tormentor");
  assert.equal(world.missions.get("tormentor_raise").status, "inactive");
  run(world, 5);
  assert.ok(narrative.card, "a button card does not time out");
  narrative.continue();
  run(world, 0.2);
  assert.equal(narrative.card, null);
  const raise = world.missions.get("tormentor_raise");
  assert.equal(raise.status, "active");
  assert.equal(world.missions.paused, false);
  assert.equal(world.missions.view().main.objectives[0].text, "Steal $5,000");
  assert.equal(world.missions.view().main.objectives[0].current, 0);
});

test("a card can dismiss on a timeout", () => {
  const world = boot();
  const events = ServiceLocator.resolve("game", "EventSystem");
  events.emit(HeistEvents.NARRATIVE_CARD, { id: "n2", title: "Night 2", text: "The city is getting nervous.", dismiss: "timeout", duration: 4000 });
  run(world, 1);
  assert.equal(world.systems.narrative.card.title, "Night 2");
  assert.equal(world.missions.paused, true);
  run(world, 4);
  assert.equal(world.systems.narrative.card, null);
  assert.equal(world.missions.paused, false);
});

test("a side mission runs beside the main one and never changes it", () => {
  const world = boot();
  const m = world.missions;
  assert.ok(m.start("local_dealer"));
  assert.equal(m.activeMain().id, "tormentor_intro");
  assert.equal(m.view().sides.length, 1);
  steal(world, 500);
  m.report({ type: "reach", targetId: "jewellers" });
  assert.equal(m.get("local_dealer").status, "completed");
  assert.equal(m.get("tormentor_intro").status, "active");
  assert.equal(m.get("tormentor_intro").objectives[0].current, 500);
  assert.equal(m.view().main.id, "tormentor_intro");
});

test("only one main mission can be active", () => {
  const world = boot();
  assert.equal(world.missions.start("tormentor_raise"), null);
  assert.equal(world.missions.activeMain().id, "tormentor_intro");
});

test("targets are configurable, and raising or lowering one re-evaluates it", () => {
  const m = new MissionManager({}, () => {});
  m.define({ id: "a", title: "A", category: "main", giver: "somebody_else", objectives: [{ id: "cash", type: "money", target: 100 }] });
  m.start("a");
  m.report({ type: "money", amount: 60 });
  m.setObjectiveTarget("a", "cash", 5000);
  assert.equal(m.view().main.objectives[0].text, "Steal $5,000");
  m.setObjectiveTarget("a", "cash", 50);
  assert.equal(m.get("a").status, "completed");
});

test("objectives can be added to a running mission, fail and cancel are explicit states", () => {
  const m = new MissionManager({}, () => {});
  m.define({ id: "a", title: "A", category: "main", objectives: [{ id: "x", type: "money", target: 10 }] });
  m.define({ id: "b", title: "B", category: "side", objectives: [{ id: "p", type: "retrieve", targetId: "pkg", text: "Retrieve the package" }] });
  m.start("a");
  m.start("b");
  m.addObjective("a", { id: "escape", type: "escape_police", text: "Escape the police" });
  m.report({ type: "money", amount: 10 });
  assert.equal(m.get("a").status, "active", "the new required objective is still open");
  m.report({ type: "retrieve", targetId: "other" });
  assert.equal(m.get("b").status, "active");
  m.report({ type: "escape_police" });
  assert.equal(m.get("a").status, "completed");
  m.failMission("b");
  assert.equal(m.get("b").status, "failed");
  m.define({ id: "c", title: "C", category: "side", objectives: [{ id: "q", type: "x" }] });
  m.start("c");
  m.cancelMission("c");
  assert.equal(m.get("c").status, "cancelled");
});
