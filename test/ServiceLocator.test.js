import { test } from "node:test";
import assert from "node:assert/strict";
import { ServiceLocator } from "./setup.js";

test("resolves a registered service", () => {
  const svc = {};
  ServiceLocator.register("game", "Thing", svc);
  assert.equal(ServiceLocator.resolve("game", "Thing"), svc);
});

test("throws on an unknown service", () => {
  assert.throws(() => ServiceLocator.resolve("game", "Nope"), /Failed to find/);
});

test("throws on an unknown category", () => {
  assert.throws(() => ServiceLocator.register("bogus", "X", {}), /Unknown/);
});
