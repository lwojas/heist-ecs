// Dead bodies are cleared away once they are old enough and nobody can see them.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { corpses } = await import("../scripts/data/heist/Blast.js");
const { kill } = await import("../scripts/system/utils/heist/combat.js");

const skip = (world, seconds) => {
  world.clock.now += seconds;
  world.systems.aftermath.update();
};
const victim = (world) =>
  world.entityManager.world.find((e) => e.hasComponent("ActorComponent") && !e.hasComponent("PlayerComponent") && e.getComponent("BodyComponent"));

test("an old body is removed off screen, but not before its time or in view", () => {
  const world = createHeistWorld({ headless: true, seed: 7, map: "prototype" });
  const body = victim(world);
  const pos = body.getComponent("Position");
  kill(body, null);
  skip(world, corpses.offscreenSeconds - 1);
  assert.ok(world.entityManager.world.includes(body), "still there before the time is up");

  globalThis.game.camera = { view: { contains: (x, y) => x === pos.x && y === pos.y } };
  skip(world, 2);
  assert.ok(world.entityManager.world.includes(body), "kept while on screen");

  globalThis.game.camera = { view: { contains: () => false } };
  skip(world, 0);
  assert.ok(!world.entityManager.world.includes(body), "gone once off screen");
  delete globalThis.game.camera;
});
