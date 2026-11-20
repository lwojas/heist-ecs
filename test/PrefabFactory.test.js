import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createWorld } from "./setup.js";
import { PrefabFactory } from "../scripts/services/PrefabFactory.js";
import { componentClasses } from "../scripts/services/ComponentClasses.js";

// Position and HealthComponent need no Phaser, and no sprite means no init work.
const defaults = { ship: { HealthComponent: { health: 10 } } };
let entityManager;

beforeEach(() => {
  console.log = () => {};
  ({ entityManager } = createWorld());
});

const load = (entities) =>
  new PrefabFactory(entityManager, defaults, { entities }).loadLevel();

test("merges type defaults with level overrides", () => {
  const [e] = load([
    { type: "ship", components: { Position: { x: 1, y: 2 } } },
  ]);
  assert.equal(e.getComponent("HealthComponent").health, 10);
  assert.equal(e.getComponent("Position").x, 1);
});

test("level data overrides defaults", () => {
  const [e] = load([
    { type: "ship", components: { HealthComponent: { health: 99 } } },
  ]);
  assert.equal(e.getComponent("HealthComponent").health, 99);
});

test("skips component names missing from the registry", () => {
  assert.equal(componentClasses.NotAThing, undefined);
  const [e] = load([{ type: "ship", components: { NotAThing: {} } }]);
  assert.equal(e.hasComponent("NotAThing"), false);
});

test("amount creates that many entities", () => {
  const list = load([
    { type: "ship", amount: 5, components: { Position: { x: 0, y: 0 } } },
  ]);
  assert.equal(list.length, 5);
  assert.equal(entityManager.world.length, 5);
});

test("amount copies get unique ids; copy 0 keeps the original", () => {
  const ids = load([
    { type: "ship", uniqueId: "p", amount: 3, components: { Position: { x: 0, y: 0 } } },
  ]).map((e) => e.id);
  assert.deepEqual(ids, ["p", "p_1", "p_2"]);
});

test("amount copies do not share component data", () => {
  const [a, b] = load([
    { type: "ship", amount: 2, components: { Position: { x: 5, y: 5 } } },
  ]);
  a.getComponent("Position").x = 100;
  assert.equal(b.getComponent("Position").x, 5);
});

test("spread offsets copies from the origin; without it they stack", () => {
  const spread = load([
    { type: "ship", amount: 4, spread: true, components: { Position: { x: 0, y: 0 } } },
  ]).map((e) => e.getComponent("Position"));
  assert.deepEqual([spread[0].x, spread[0].y], [0, 0]);
  assert.ok(spread.slice(1).every((p) => p.x !== 0 || p.y !== 0));

  const stacked = load([
    { type: "ship", amount: 3, components: { Position: { x: 7, y: 7 } } },
  ]).map((e) => e.getComponent("Position"));
  assert.ok(stacked.every((p) => p.x === 7 && p.y === 7));
});
