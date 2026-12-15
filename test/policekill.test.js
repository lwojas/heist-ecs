// A body left by a police killing is not reported; any other body still is.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { applyDamage } = await import("../scripts/system/utils/heist/combat.js");
const { allReports } = await import("../scripts/system/utils/heist/reports.js");

const DT = 1 / 30;

// A civilian shot dead by `byPolice ? an officer : the player`, with three civilians looking on
function killInFrontOfWitnesses(byPolice) {
  const w = createHeistWorld({ headless: true, seed: 5, map: "prototype" });
  const run = (s) => {
    for (let i = 0; i < s / DT; i++) w.step(DT);
  };
  const civs = w.entityManager.world.filter((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent"));
  const [victim, ...rest] = civs;
  const witnesses = rest.slice(0, 3);
  const vp = victim.getComponent("Position");
  witnesses.forEach((c, i) => {
    const p = c.getComponent("Position");
    p.x = vp.x + 60 + i * 20;
    p.y = vp.y + 10;
    c.getComponent("MoveComponent").facing = Math.PI;
  });
  const killer = byPolice ? w.entityManager.world.find((e) => e.hasComponent("PoliceTaskComponent")) : w.player;
  const kp = killer.getComponent("Position");
  kp.x = vp.x - 40;
  kp.y = vp.y;
  killer.getComponent("MoveComponent").facing = 0;
  run(2);
  applyDamage(victim, killer, "torso", 200);
  run(90);
  return { w, victim, witnesses };
}

test("a body left by a police killing is found but never reported", () => {
  const { w, victim, witnesses } = killInFrontOfWitnesses(true);
  assert.equal(victim.getComponent("BodyComponent").killerFaction, "police");
  assert.equal(allReports().length, 0, "nobody calls it in, and nothing is radioed");
  const found = witnesses.filter((c) => c.getComponent("KnowledgeComponent").facts.some((f) => f.type === "body"));
  assert.ok(found.length >= 1, "but they did see the body");
  for (const c of found) assert.ok(c.getComponent("KnowledgeComponent").facts.filter((f) => f.type === "body").every((f) => f.reported), "marked as dealt with");
  assert.equal(w.player.getComponent("OffenderComponent").heat, 0);
});

test("the same killing by anyone else is still reported", () => {
  const { victim } = killInFrontOfWitnesses(false);
  assert.equal(victim.getComponent("BodyComponent").killerFaction, "player");
  assert.ok(allReports().length >= 1);
});
