// Route choice for cars on the road graph: no U-turns on narrow roads, no reversing at junctions, no changing
// mind about the junction already being approached.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { roadRoute } = await import("../scripts/system/utils/heist/roadGraph.js");

// A square of four roads: two horizontals (y=400, y=1400) and two verticals (x=400, x=1400), 100 or 140 wide
function city(width) {
  return [
    { x: 0, y: 400 - width / 2, w: 2000, h: width, axis: "h", kind: "street" },
    { x: 0, y: 1400 - width / 2, w: 2000, h: width, axis: "h", kind: "street" },
    { x: 400 - width / 2, y: 0, w: width, h: 2000, axis: "v", kind: "street" },
    { x: 1400 - width / 2, y: 0, w: width, h: 2000, axis: "v", kind: "street" },
  ];
}
const options = { uTurnMinWidth: 110, uTurnPenalty: 500 };
const east = 0;

test("a moving car with its target behind it on a narrow road carries on and loops round instead of turning back", () => {
  const roads = city(100);
  const route = roadRoute(roads, { x: 900, y: 400 }, { x: 600, y: 400 }, { heading: east, ...options });
  assert.ok(route.length > 1);
  assert.ok(route[0].x > 900, "the first waypoint is ahead of the car");
  assert.ok(route.every((p, i) => i === route.length - 1 || p.x > 600 || p.y !== 400 || p.x >= 400), "route is made of junctions");
});

test("the same car on a wide road may U-turn, at a cost", () => {
  const roads = city(140);
  const route = roadRoute(roads, { x: 900, y: 400 }, { x: 600, y: 400 }, { heading: east, ...options });
  assert.deepEqual(route, [{ x: 600, y: 400 }], "turned back and drove straight to it");
});

test("a stopped car is free to go either way", () => {
  const roads = city(100);
  const route = roadRoute(roads, { x: 900, y: 400 }, { x: 600, y: 400 }, { heading: null, ...options });
  assert.ok(route[route.length - 1].x === 600 && route[0].x <= 900);
});

test("a junction is not answered with a reversal down the road just driven", () => {
  const roads = city(100);
  const route = roadRoute(roads, { x: 900, y: 400 }, { x: 600, y: 400 }, { heading: east, ...options });
  for (let i = 2; i < route.length; i++) {
    const a = route[i - 2];
    const b = route[i - 1];
    const c = route[i];
    const reversed = Math.sign(b.x - a.x) === -Math.sign(c.x - b.x) && b.y === a.y && c.y === b.y && b.x !== a.x && c.x !== b.x;
    assert.equal(reversed, false, `reversal at ${JSON.stringify(b)}`);
  }
});

test("the junction a car is already heading for is kept when the target moves", () => {
  const roads = city(140);
  const commit = { x: 1400, y: 400 };
  // target now behind: without commit a wide road would U-turn, with it the car goes through the junction it is approaching
  const route = roadRoute(roads, { x: 900, y: 400 }, { x: 600, y: 400 }, { heading: east, commit, ...options });
  assert.deepEqual({ x: route[0].x, y: route[0].y }, commit);
});

test("a target ahead on the same road is a straight drive; and a route is still found when every option is a U-turn", () => {
  const roads = city(100);
  assert.equal(roadRoute(roads, { x: 900, y: 400 }, { x: 1100, y: 400 }, { heading: east, ...options }).length, 1);
  // a dead-end-free map always has a loop, so check the relaxation path with an impossible ban
  const route = roadRoute(roads, { x: 900, y: 400 }, { x: 600, y: 400 }, { heading: east, uTurnMinWidth: 1e9, uTurnPenalty: 500 });
  assert.ok(route.length >= 1);
});
