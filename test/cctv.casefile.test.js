// Footage that names a face outlives the incident: police who later see that person recognise them.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { fileReport, openReports } = await import("../scripts/system/utils/heist/reports.js");
const { closeIncident } = await import("../scripts/system/utils/heist/incidents.js");
const { caseFileFor } = await import("../scripts/system/utils/heist/caseFiles.js");

const DT = 1 / 30;
const boot = () => createHeistWorld({ headless: true, seed: 7, map: "prototype" });
const posOf = (e) => e.getComponent("Position");
const put = (e, x, y) => Object.assign(posOf(e), { x, y });
const camOf = (world) => world.entityManager.getEntityById("corner_store_cctv_0");
const run = (world, s) => {
  for (let i = 0; i < s / DT; i++) world.step(DT);
};

// A raised gun in front of the corner store's camera, long enough for it to record, then a report to attach it to
function filmed(world) {
  const cam = camOf(world);
  const cp = posOf(cam);
  const holder = world.player.getComponent("WeaponHolderComponent");
  holder.raised = true;
  holder.raisedUntil = 1e9;
  put(world.player, cp.x - 100, cp.y + 60);
  run(world, 1);
  const report = fileReport({ source: "witness", facts: [{ type: "robbery", how: "saw", x: cp.x - 100, y: cp.y + 60, t: world.clock.now, perpId: null, tags: [], severity: 0.8 }], establishmentId: "corner_store" });
  return { cam, report: report.getComponent("CrimeReportComponent") };
}

// Puts the player 130px in front of a foot patrol officer, unarmed, and lets the officer look
function meetOfficer(world) {
  const holder = world.player.getComponent("WeaponHolderComponent");
  holder.raised = false;
  holder.raisedUntil = 0;
  const o = world.entityManager.world.find((e) => e.hasComponent("PoliceTaskComponent") && !e.getComponent("BodyComponent").dead);
  for (let i = 0; i < 15 / DT && !openReports().length; i++) {
    const op = posOf(o);
    const facing = o.getComponent("MoveComponent").facing;
    const spot = world.nav.nearestFree(op.x + Math.cos(facing) * 130, op.y + Math.sin(facing) * 130);
    put(world.player, spot.x, spot.y);
    world.step(DT);
  }
}

test("a camera records who it filmed, not only the player", () => {
  const world = boot();
  const { cam } = filmed(world);
  const clips = cam.getComponent("CCTVComponent").recorded;
  assert.ok(clips.length > 0, "recorded something");
  assert.ok(clips.every((c) => c.actorId === "player"), "and whose face it was");
});

test("reviewing footage files a case that survives the incident closing; police who see the person recognise them", () => {
  const world = boot();
  const { cam, report } = filmed(world);
  world.systems.police.fileCases(report, cam.getComponent("CCTVComponent").recorded);
  const file = caseFileFor("player");
  assert.ok(file, "a case file exists");
  assert.equal(file.crimeType, "robbery");
  // The incident times out and is forgotten; the case file is not
  for (const r of openReports()) closeIncident(r.getComponent("CrimeReportComponent"), world.clock.now, "test", { silent: true });
  assert.equal(openReports().length, 0);
  put(world.player, 1500, 1650);
  run(world, 2);
  assert.equal(world.player.getComponent("WantedComponent").standing, "onfile", "the player can tell they are on file");
  // Seen by an officer: recognised from the photo, and a manhunt opens for that crime
  meetOfficer(world);
  const hunt = openReports().map((e) => e.getComponent("CrimeReportComponent")).find((r) => r.suspectId === "player");
  assert.ok(hunt, "an officer who sees them identifies them");
  assert.equal(hunt.crimeType, "robbery");
  assert.equal(caseFileFor("player"), null, "the case file is spent once it has caused a manhunt");
});

test("without a case file an unarmed person in plain view is not identified", () => {
  const world = boot();
  run(world, 1);
  meetOfficer(world);
  assert.equal(openReports().length, 0);
});

test("a destroyed camera files nothing", () => {
  const world = boot();
  const { cam, report } = filmed(world);
  cam.getComponent("CCTVComponent").destroyed = true;
  assert.equal(world.systems.police.hasFootage(world.entityManager.getEntityById("corner_store")), false);
  void report;
  assert.equal(caseFileFor("player"), null);
});
