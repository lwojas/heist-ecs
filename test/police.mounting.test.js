// Officers and cars are not tied together: any officer takes any parked police car when that is the quicker
// way to a suspect who is far away, and does not when the suspect is close. A suspect who outruns people on
// foot is not chased by the whole team on foot.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { fileReport } = await import("../scripts/system/utils/heist/reports.js");
const { assignOfficer } = await import("../scripts/system/utils/heist/dispatch.js");

const DT = 1 / 30;
const boot = (seed = 5) => createHeistWorld({ headless: true, seed, map: "prototype" });
const run = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) world.step(DT);
};
const em = (world) => world.entityManager.world;
const police = (world) => em(world).filter((e) => e.getComponent("VehicleComponent")?.kind === "police");
const footOfficers = (world) => em(world).filter((e) => e.getComponent("PoliceTaskComponent") && !e.getComponent("PoliceTaskComponent").carId && !e.getComponent("BodyComponent").dead);
const at = (e, x, y) => {
  const p = e.getComponent("Position");
  p.x = x;
  p.y = y;
};

// A hunt for a suspect last seen at (sx, sy), with one officer on foot at (ox, oy) and one parked, empty car at (cx, cy)
function scene(world, { sx, sy, ox, oy, cx, cy, inVehicle = true, speed = 150 }) {
  const t = world.clock.now;
  const report = fileReport({ source: "witness", facts: [{ type: "murder", how: "saw", x: sx, y: sy, t, perpId: null, tags: [], severity: 0.9 }], location: { x: sx, y: sy } }).getComponent("CrimeReportComponent");
  report.suspectId = world.player.id; // so police know who they are after
  at(world.player, sx, sy);
  report.track = { x: sx, y: sy, t, speed, heading: 0, inVehicle, vehicleId: null };
  report.posture = "hunt";
  report.postureSince = t;
  report.hostileAt = t + 1e6; // keeps the hunt on for the length of the test
  report.lastContactAt = t;
  const officer = footOfficers(world)[0];
  const car = police(world)[0];
  for (const c of police(world)) if (c !== car) at(c, 5, 5); // out of the way
  for (const o of footOfficers(world)) if (o !== officer) at(o, 5, 5);
  const v = car.getComponent("VehicleComponent");
  Object.assign(v, { arrived: true, patrol: false, leaving: false, cargo: [], path: [], speed: 0, reportId: null });
  at(car, cx, cy);
  at(officer, ox, oy);
  assignOfficer(officer, report);
  officer.getComponent("PoliceTaskComponent").mode = "hunt";
  return { report, officer, car, v };
}

test("an officer on foot takes a parked car to reach a suspect who is far away, and the car drives off to the incident", () => {
  const world = boot();
  const { officer, car, v, report } = scene(world, { sx: 1800, sy: 400, ox: 640, oy: 880, cx: 600, cy: 880 });
  run(world, 8);
  assert.equal(world.entityManager.getEntityById(officer.id), undefined, "the officer is aboard");
  assert.equal(v.cargo.length, 1);
  assert.equal(v.reportId, report.id, "the car is on the incident");
  assert.equal(v.arrived, false, "and driving");
  assert.ok(car.getComponent("Position").x !== 600 || car.getComponent("Position").y !== 880, "it has moved");
});

test("an officer close to the suspect runs them down on foot instead", () => {
  const world = boot();
  const { officer, v } = scene(world, { sx: 800, sy: 880, ox: 640, oy: 880, cx: 600, cy: 880 });
  run(world, 4);
  assert.ok(world.entityManager.getEntityById(officer.id), "still on foot");
  assert.equal(v.cargo.length, 0);
});

test("an officer who has just got out does not get straight back in, however the suspect moves", () => {
  const world = boot();
  const { officer, v, report } = scene(world, { sx: 1800, sy: 400, ox: 640, oy: 880, cx: 600, cy: 880 });
  officer.getComponent("PoliceTaskComponent").mountLockUntil = world.clock.now + 6;
  run(world, 5);
  assert.ok(world.entityManager.getEntityById(officer.id), "locked out of mounting");
  assert.equal(v.cargo.length, 0);
  // once the lock has run out it is allowed again
  officer.getComponent("PoliceTaskComponent").reportId = report.id;
  run(world, 6);
  assert.equal(world.entityManager.getEntityById(officer.id), undefined);
});

test("any officer can drive any car: someone returning from a scene takes the nearest empty one and it goes back on patrol", () => {
  const world = boot();
  const { officer, v, report } = scene(world, { sx: 1800, sy: 400, ox: 640, oy: 880, cx: 600, cy: 880 });
  report.status = "closed";
  const task = officer.getComponent("PoliceTaskComponent");
  Object.assign(task, { mode: "stand_down", reportId: null, carId: "unit_gone" });
  run(world, 6);
  assert.equal(world.entityManager.getEntityById(officer.id), undefined, "got into a car that was not theirs");
  assert.equal(v.arrived, false, "and the car is on its way again, not left idle");
  assert.ok(v.patrol || v.leaving);
});

test("a suspect driving faster than people can run is not chased on foot: the officer holds a perimeter", () => {
  const world = boot();
  const { officer } = scene(world, { sx: 1800, sy: 400, ox: 640, oy: 880, cx: 5, cy: 5 });
  // no car near enough to matter: the only one is out of reach
  const start = { ...officer.getComponent("Position") };
  officer.getComponent("PoliceTaskComponent").mode = "pursue";
  em(world).find((e) => e.getComponent("CrimeReportComponent")).getComponent("CrimeReportComponent").posture = "pursue";
  run(world, 6);
  const task = officer.getComponent("PoliceTaskComponent");
  const p = officer.getComponent("Position");
  assert.equal(task.label, "HOLDING PERIMETER");
  assert.ok(Math.hypot(p.x - start.x, p.y - start.y) < 60, "did not trail across the map");
});

test("a suspect on foot is still run down", () => {
  const world = boot();
  const { officer } = scene(world, { sx: 1000, sy: 880, ox: 640, oy: 880, cx: 5, cy: 5, inVehicle: false, speed: 60 });
  officer.getComponent("PoliceTaskComponent").mode = "pursue";
  em(world).find((e) => e.getComponent("CrimeReportComponent")).getComponent("CrimeReportComponent").posture = "pursue";
  const start = officer.getComponent("Position").x;
  run(world, 4);
  assert.ok(officer.getComponent("Position").x > start + 60, "closing in");
  assert.notEqual(officer.getComponent("PoliceTaskComponent").label, "HOLDING PERIMETER");
});

test("an empty parked police car is not evidence of a crime unless its crew were killed", () => {
  const world = boot();
  const { car, v } = scene(world, { sx: 1800, sy: 400, ox: 640, oy: 880, cx: 600, cy: 880 });
  const scenes = () => world.systems.information.crimeScenes().filter((s) => s.id === car.id);
  assert.equal(scenes().length, 0);
  v.crewLost = true;
  assert.equal(scenes().length, 1);
});
