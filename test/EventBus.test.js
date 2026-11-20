import { test } from "node:test";
import assert from "node:assert/strict";
import { EventBus } from "./setup.js";

test("emit calls every listener with the arguments", () => {
  const bus = new EventBus("game");
  const calls = [];
  bus.on("E", (a, b) => calls.push(["one", a, b]));
  bus.on("E", (a, b) => calls.push(["two", a, b]));
  bus.emit("E", 1, 2);
  assert.deepEqual(calls, [["one", 1, 2], ["two", 1, 2]]);
});

test("emit with no listeners does not throw", () => {
  const bus = new EventBus("game");
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.doesNotThrow(() => bus.emit("Nobody"));
  } finally {
    console.warn = warn;
  }
});
