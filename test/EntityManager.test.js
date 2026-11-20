import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createWorld, makeEntity } from "./setup.js";

class A { constructor(entity) { this.entity = entity; } }
class B { constructor(entity) { this.entity = entity; } }

let entityManager;
beforeEach(() => {
  console.log = () => {}; // EntityManager logs on every refresh
  ({ entityManager } = createWorld());
});

function system(required) {
  const sys = {};
  sys.entities = entityManager.registerSystem(sys, required);
  return sys;
}

test("registerSystem only returns entities with all required components", () => {
  const both = makeEntity(entityManager, "both", { A: new A(), B: new B() });
  makeEntity(entityManager, "onlyA", { A: new A() });
  const sys = system(["A", "B"]);
  assert.deepEqual(sys.entities, [both]);
});

test("adding a component refreshes system lists", () => {
  const e = makeEntity(entityManager, "e", { A: new A() });
  const sys = system(["A", "B"]);
  assert.equal(sys.entities.length, 0);
  e.addComponent(new B(), {});
  assert.deepEqual(sys.entities, [e]);
});

test("removeEntity removes exactly one entity and keeps the rest", () => {
  const a = makeEntity(entityManager, "a");
  const b = makeEntity(entityManager, "b");
  const c = makeEntity(entityManager, "c");
  entityManager.removeEntity(b);
  assert.deepEqual(entityManager.world, [a, c]);
});

test("removeEntity keeps worldHash indices correct", () => {
  const a = makeEntity(entityManager, "a");
  const b = makeEntity(entityManager, "b");
  const c = makeEntity(entityManager, "c");
  entityManager.removeEntity(a);
  assert.equal(entityManager.worldHash.get(b), 0);
  assert.equal(entityManager.worldHash.get(c), 1);
  entityManager.removeEntity(c);
  assert.deepEqual(entityManager.world, [b]);
});

test("removeEntity drops the entity from system lists", () => {
  const a = makeEntity(entityManager, "a", { A: new A() });
  const b = makeEntity(entityManager, "b", { A: new A() });
  const sys = system(["A"]);
  entityManager.removeEntity(a);
  assert.deepEqual(sys.entities, [b]);
});

test("removeEntity ignores an entity that is not in the world", () => {
  const a = makeEntity(entityManager, "a");
  entityManager.removeEntity({});
  assert.deepEqual(entityManager.world, [a]);
});
