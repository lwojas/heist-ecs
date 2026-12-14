// Police arrest whoever they have identified, not only the player.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { fileReport, openReports } = await import("../scripts/system/utils/heist/reports.js");

const DT = 1 / 30;
const run = (world, s) => {
  for (let i = 0; i < s / DT; i++) world.step(DT);
};

function setup() {
  const world = createHeistWorld({ headless: true, seed: 7, map: "prototype" });
  const guard = world.entityManager.world.find((e) => e.getComponent("ActorComponent")?.role === "guard");
  const gp = guard.getComponent("Position");
  const officer = world.entityManager.world.find((e) => e.hasComponent("PoliceTaskComponent") && !e.getComponent("BodyComponent").dead);
  const report = fileReport({ source: "witness", facts: [{ type: "assault", how: "saw", x: gp.x, y: gp.y, t: 0, perpId: guard.id, tags: ["male"], severity: 0.5 }] }).getComponent("CrimeReportComponent");
  report.suspectId = guard.id;
  report.posture = "pursue";
  const task = officer.getComponent("PoliceTaskComponent");
  task.reportId = report.id;
  task.mode = "pursue";
  return { world, guard, officer, report, task };
}

// Keeps the officer on the guard and in contact, as a real pursuit would
function hold(world, guard, officer, report, seconds) {
  for (let i = 0; i < seconds / DT; i++) {
    const gp = guard.getComponent("Position");
    const op = officer.getComponent("Position");
    op.x = gp.x + 20;
    op.y = gp.y;
    report.lastContactAt = world.clock.now;
    world.step(DT);
  }
}

test("officers who catch an identified guard arrest them and the manhunt ends", () => {
  const { world, guard, officer, report } = setup();
  hold(world, guard, officer, report, 4);
  const off = guard.getComponent("OffenderComponent");
  assert.notEqual(off.arrestedAt, null, "the guard was arrested");
  assert.equal(report.status, "closed", "and the incident closed");
  assert.equal(guard.getComponent("MindComponent").state, "custody");
  const before = { ...guard.getComponent("Position") };
  run(world, 3);
  const after = guard.getComponent("Position");
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 2, "they stay where they are");
  assert.equal(openReports().length, 0, "nobody is hunted again");
});

test("an officer who is not close does not arrest anyone", () => {
  const { world, guard, report } = setup();
  for (let i = 0; i < 4 / DT; i++) {
    report.lastContactAt = world.clock.now;
    world.step(DT);
  }
  assert.equal(guard.getComponent("OffenderComponent").arrestedAt, null);
});
