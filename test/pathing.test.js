// Moving round obstacles: sliding along walls and round corners, and routing round parked cars.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { NavGrid } = await import("../scripts/system/utils/heist/NavGrid.js");
const { createHeistWorld } = await import("../scripts/heist-world.js");
const { spawn } = await import("../scripts/system/utils/heist/world.js");
const { setGoal } = await import("../scripts/system/utils/heist/pathing.js");
const { spawnPoliceCar } = await import("../scripts/system/utils/heist/fleet.js");
const { stationaryCars, avoidFor } = await import("../scripts/system/utils/heist/obstacles.js");

const R = 9;
const STEP = 110 / 30; // a walking pace, per frame

// A building whose top-left corner is at (200, 200)
const building = () => {
  const nav = new NavGrid(400, 400, 20);
  nav.blockRect(200, 200, 100, 100);
  return nav;
};

// Pushes a mover the same way every frame; returns where it ends up and how far it got
function push(nav, x, y, dx, dy, frames = 300) {
  let p = { x, y };
  for (let i = 0; i < frames; i++) {
    const m = nav.moveCircle(p.x, p.y, dx, dy, R);
    assert.equal(nav.circleBlocked(m.x, m.y, R), false, "never ends up inside a wall");
    p = m;
  }
  return p;
}

test("pushing diagonally at a building's corner rounds it, whatever side of the point it is aimed at", () => {
  for (const off of [-12, -6, -3, -2, -1, 0, 1, 2, 3, 4, 8, 12]) {
    const nav = building();
    const s = STEP * Math.SQRT1_2;
    const end = push(nav, 140 + off, 140, s, s);
    // it got past the corner and on its way, not stopped against the tip (it used to stall at about 194, 192)
    assert.ok(end.x > 250 || end.y > 250, `offset ${off}: reached ${end.x.toFixed(1)}, ${end.y.toFixed(1)}`);
  }
});

test("a wall is slid along as before, and pushing straight into one goes nowhere", () => {
  const nav = building();
  // down and to the right into the building's left face (x = 200)
  const along = push(nav, 170, 215, STEP * Math.SQRT1_2, STEP * Math.SQRT1_2, 20);
  assert.ok(along.y > 215 + 20 * STEP * 0.6, "slides down the face");
  assert.ok(along.x <= 200 - R + 0.01, "without going into it");
  const head = push(nav, 150, 250, STEP, 0, 60);
  assert.ok(Math.abs(head.y - 250) < 0.01, "head-on to a flat wall: no drift sideways");
  assert.ok(head.x <= 200 - R + 0.01);
});

test("an inside corner holds, and nothing ever ends up inside a wall", () => {
  const nav = new NavGrid(400, 400, 20);
  nav.blockRect(100, 100, 200, 20); // an L of walls
  nav.blockRect(100, 100, 20, 200);
  const into = push(nav, 200, 200, -STEP, -STEP, 120);
  assert.ok(nav.circleBlocked(into.x, into.y, R) === false);
  // random shoving about a cluttered map
  nav.blockRect(240, 240, 40, 40);
  nav.blockRect(160, 260, 20, 60);
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) - 0.5;
  let p = { x: 200, y: 200 };
  for (let i = 0; i < 5000; i++) {
    p = nav.moveCircle(p.x, p.y, rnd() * 8, rnd() * 8, R);
    assert.equal(nav.circleBlocked(p.x, p.y, R), false);
  }
});

test("findPath routes round cells it is told to avoid, but not the ones it starts against", () => {
  const nav = new NavGrid(1000, 400, 20);
  const avoid = new Set();
  for (let cy = 1; cy < 20; cy++) avoid.add(nav.idx(25, cy)); // a wall of cars across the way, with a gap at the top
  const free = nav.findPath(100, 200, 900, 200, { maxNodes: 5000 });
  const round = nav.findPath(100, 200, 900, 200, { avoid, maxNodes: 5000 });
  assert.ok(free.length && round.length);
  assert.ok(round.some((p) => p.y < 30), "goes up through the gap");
  assert.ok(round.every((p) => !avoid.has(nav.idx(nav.cellOf(p.x), nav.cellOf(p.y)))), "and never through an avoided cell");
  // boxed in by obstacles right round it: the cells it is touching are not held against it
  const ring = new Set();
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) if (ox || oy) ring.add(nav.idx(10 + ox, 10 + oy));
  assert.ok(nav.findPath(nav.centerOf(10), nav.centerOf(10), 900, 200, { avoid: ring, maxNodes: 5000 }).length, "a mover touching an obstacle is not boxed in by it");
});

// An open stretch of the real map, east to west, with room each side
function openStretch(nav) {
  for (let cy = 5; cy < nav.rows - 5; cy++) {
    for (let cx = 5; cx < nav.cols - 40; cx++) {
      let ok = true;
      for (let k = 0; k < 31 && ok; k++) for (let dy = -2; dy <= 2 && ok; dy++) if (nav.isSolidCell(cx + k, cy + dy)) ok = false;
      if (ok) return { x: nav.centerOf(cx), y: nav.centerOf(cy) };
    }
  }
  throw new Error("no open stretch");
}

function walk(world, entity, goal, seconds = 25) {
  const pos = entity.getComponent("Position");
  const dt = 1 / 30;
  let still = 0;
  let maxStill = 0;
  let last = { ...pos };
  let t = 0;
  for (; t < seconds; t += dt) {
    world.clock.now += dt;
    world.systems.pathFollow.update();
    world.systems.movement.update(dt);
    world.systems.vehicle.update(dt);
    if (Math.hypot(pos.x - goal.x, pos.y - goal.y) < 24) break;
    if (Math.hypot(pos.x - last.x, pos.y - last.y) < 0.3) maxStill = Math.max(maxStill, (still += dt));
    else {
      still = 0;
      last = { x: pos.x, y: pos.y };
    }
  }
  return { t, maxStill, at: { ...pos } };
}

test("someone walking at a parked car goes round it instead of pushing against it", () => {
  const w = createHeistWorld({ headless: true, seed: 11, map: "prototype" });
  const from = openStretch(w.nav);
  const mid = { x: from.x + 300, y: from.y };
  spawnPoliceCar({ x: mid.x, y: mid.y, angle: Math.PI / 2, officers: 0, weapon: "pistol", origin: mid, unit: 90 });
  const e = spawn("npc", { Position: { ...from } });
  const goal = { x: from.x + 580, y: from.y };
  setGoal(e, goal.x, goal.y, true);
  const r = walk(w, e, goal);
  assert.ok(Math.hypot(r.at.x - goal.x, r.at.y - goal.y) < 24, `reached it (stopped at ${r.at.x | 0}, ${r.at.y | 0})`);
  assert.ok(r.maxStill < 1, "and never stood pressed against the car");
});

test("an officer can still walk up to a car they are heading for", () => {
  const w = createHeistWorld({ headless: true, seed: 11, map: "prototype" });
  const from = openStretch(w.nav);
  const at = { x: from.x + 300, y: from.y };
  const car = spawnPoliceCar({ x: at.x, y: at.y, angle: 0, officers: 0, weapon: "pistol", origin: at, unit: 91 });
  const cars = stationaryCars();
  const mine = cars.find((c) => c.id === car.id);
  assert.ok(mine?.cells.length > 0, "a parked car takes up cells");
  assert.ok(mine.cells.every((i) => !avoidFor(cars, at).has(i)), "a car at the goal is not in the way");
  assert.ok(mine.cells.every((i) => avoidFor(cars, from).has(i)), "one elsewhere is");
  const e = spawn("npc", { Position: { ...from } });
  setGoal(e, at.x, at.y, true);
  const r = walk(w, e, at);
  assert.ok(Math.hypot(r.at.x - at.x, r.at.y - at.y) < 52, "ends within boarding range of it");
});

test("a car that is moving is not an obstacle to plan round", () => {
  const w = createHeistWorld({ headless: true, seed: 11, map: "prototype" });
  const from = openStretch(w.nav);
  const car = spawnPoliceCar({ x: from.x + 100, y: from.y, angle: 0, officers: 0, weapon: "pistol", origin: from, unit: 92 });
  car.getComponent("VehicleComponent").vx = 100;
  assert.equal(stationaryCars().some((c) => c.id === car.id), false);
});
