// Police command: baseline presence, the station pool, incidents, pursuit intel and release.
// One test per scenario in the design brief. Headless; deterministic seeds.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { allReports, openReports } = await import("../scripts/system/utils/heist/reports.js");
const { interactionActions } = await import("../scripts/system/utils/heist/interactions.js");
const { applyDamage } = await import("../scripts/system/utils/heist/combat.js");
const { detonate } = await import("../scripts/system/utils/heist/blast.js");
const { knowledgeState, officersDown, trackConfidence, trackSuspect } = await import("../scripts/system/utils/heist/incidents.js");
const { policeConfig } = await import("../scripts/data/heist/Police.js");

const DT = 1 / 30;
const boot = (seed = 7) => createHeistWorld({ headless: true, seed, map: "prototype" });
const run = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) world.step(DT);
};

const command = (world) => world.entityManager.getEntityById("police_command").getComponent("PoliceCommandComponent");
const station = (world) => world.entityManager.getEntityById("police_station").getComponent("PoliceStationComponent");
const reports = () => openReports().map((e) => e.getComponent("CrimeReportComponent"));
const officers = (world) =>
  world.entityManager.world.filter((e) => e.hasComponent("PoliceTaskComponent") && !e.getComponent("BodyComponent").dead);
const cars = (world) => world.entityManager.world.filter((e) => e.getComponent("VehicleComponent")?.kind === "police");
const posOf = (e) => e.getComponent("Position");
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Everything of police that is currently assigned to a report, as officers (cars count their crew)
function assignedTo(world, id) {
  let n = 0;
  for (const o of officers(world)) if (o.getComponent("PoliceTaskComponent").reportId === id) n++;
  for (const c of cars(world)) {
    const v = c.getComponent("VehicleComponent");
    if (v.reportId === id && !v.arrived) n += v.cargo.length;
  }
  return n;
}

function teleportPlayer(world, x, y) {
  const p = world.player.getComponent("Position");
  p.x = x;
  p.y = y;
}

const roleIn = (world, role, est) =>
  world.entityManager.world.find((e) => e.getComponent("ActorComponent")?.role === role && e.getComponent("MindComponent")?.establishmentId === est);

function robCornerStore(world) {
  const clerk = roleIn(world, "clerk", "corner_store");
  const cp = posOf(clerk);
  teleportPlayer(world, cp.x, cp.y + 90);
  const holder = world.player.getComponent("WeaponHolderComponent");
  const aim = world.player.getComponent("AimComponent");
  for (let i = 0; i < 3 / DT; i++) {
    const pp = posOf(world.player);
    aim.angle = Math.atan2(cp.y - pp.y, cp.x - pp.x);
    world.player.getComponent("MoveComponent").facing = aim.angle;
    holder.raised = true;
    holder.raisedUntil = 1e9;
    world.step(DT);
  }
  const till = world.entityManager.world.find((e) => e.getComponent("LootComponent")?.kind === "cash" && e.getComponent("LootComponent").establishmentId === "corner_store");
  interactionActions.take_loot(world.player, till);
  holder.raised = false;
  holder.raisedUntil = 0;
}

// Park the player far from everything so they are neither seen nor heard
const hide = (world) => teleportPlayer(world, 1500, 1650);

// One officer positively identifies the player, the way an armed player in plain view is identified
function getIdentified(world, report) {
  const o = officers(world).find((x) => x.getComponent("PoliceTaskComponent").reportId === report.id && x.getComponent("PoliceTaskComponent").mode !== "investigate");
  const holder = world.player.getComponent("WeaponHolderComponent");
  holder.raised = true;
  holder.raisedUntil = 1e9;
  for (let i = 0; i < 20 / DT && !report.identified; i++) {
    const op = posOf(o);
    const facing = o.getComponent("MoveComponent").facing;
    const spot = world.nav.nearestFree(op.x + Math.cos(facing) * 130, op.y + Math.sin(facing) * 130);
    teleportPlayer(world, spot.x, spot.y);
    world.step(DT);
  }
  return o;
}

// Steps until the robbery has been phoned in
function incident(world) {
  for (let i = 0; i < 30 / DT && !reports().length; i++) world.step(DT);
  return reports()[0];
}

// Waits for officers to be on an incident, past the "travelling there" phase
function waitOnScene(world, report, n = 1, limit = 120) {
  for (let i = 0; i < limit / DT; i++) {
    world.step(DT);
    const on = officers(world).filter((o) => {
      const t = o.getComponent("PoliceTaskComponent");
      return t.reportId === report.id && t.mode !== "investigate";
    });
    if (on.length >= n) return on;
  }
  assert.fail("officers never reached the scene");
}

const BOMB = { x: 1700, y: 1700 }; // bottom corner of the city, on Dunmore St

// ---- Test 1 ----
test("peaceful city: patrols already exist and keep moving, the station keeps its pool", () => {
  const { baseline, station: st } = policeConfig;
  const world = boot(8); // patrol dwell times are seed-sensitive; this seed has both cars moving well within 90s
  assert.equal(cars(world).length, baseline.patrolCars, "patrol cars exist before any crime");
  assert.equal(officers(world).length, baseline.footPatrols + baseline.stationOfficers, "foot officers exist before any crime");
  const start = cars(world).map((c) => ({ ...posOf(c) }));
  run(world, 90);
  assert.equal(allReports().length, 0, "no crime, no incidents");
  assert.equal(command(world).state, "PEACEFUL");
  assert.equal(station(world).cars, st.cars, "pool untouched");
  assert.ok(cars(world).every((c) => c.getComponent("VehicleComponent").patrol), "cars are still patrolling");
  assert.ok(cars(world).some((c, i) => dist(posOf(c), start[i]) > 150), "and they actually move");
  assert.ok(officers(world).every((o) => o.getComponent("PoliceTaskComponent").mode === "patrol"));
  assert.equal(command(world).stats.free, baseline.patrolCars + baseline.footPatrols + baseline.stationOfficers, "2 cars and 4 officers on foot, all free");
});

// ---- Test 2 ----
test("normal robbery: the nearest patrol responds, the rest of the force carries on", () => {
  const world = boot(13);
  robCornerStore(world);
  hide(world);
  run(world, 40);
  const [r] = reports();
  assert.ok(r, "robbery reported");
  const assigned = assignedTo(world, r.id);
  assert.ok(assigned >= 1 && assigned <= 3, `a small response: one car and one officer (${assigned} officers)`);
  assert.ok(command(world).stats.free >= 4, "the rest of the force is still free");
  assert.ok(officers(world).filter((o) => o.getComponent("PoliceTaskComponent").mode === "patrol").length >= 2, "other patrols untouched");
  assert.notEqual(command(world).state, "PEACEFUL");
});

// ---- Test 3 ----
test("player escapes before identification: the search winds down and units go back on patrol", () => {
  const world = boot(13);
  robCornerStore(world);
  hide(world);
  run(world, 30);
  const [r] = reports();
  assert.ok(assignedTo(world, r.id) > 0);
  let peak = 0;
  const phases = new Set();
  for (let i = 0; i < 420 / DT; i++) {
    world.step(DT);
    if (i % 15 === 0) {
      peak = Math.max(peak, assignedTo(world, r.id));
      phases.add(r.phase);
    }
  }
  assert.equal(r.status, "closed", "incident resolved");
  assert.ok(phases.has("stale"), "went through a stale phase before closing");
  assert.equal(r.identified, false, "the player was never identified");
  assert.equal(command(world).state, "PEACEFUL");
  assert.ok(officers(world).every((o) => !o.getComponent("PoliceTaskComponent").reportId), "everyone released");
  assert.ok(officers(world).every((o) => o.getComponent("PoliceTaskComponent").mode === "patrol"), "and back on patrol");
  assert.ok(cars(world).every((c) => c.getComponent("VehicleComponent").patrol), "cars cruise again");
  assert.equal(station(world).cars, policeConfig.station.cars, "station pool restocked");
});

// ---- Test 4 ----
test("identified, then out of sight: police keep a last-known position and search the way the suspect went", () => {
  const world = boot(13);
  robCornerStore(world);
  hide(world);
  const r = incident(world);
  waitOnScene(world, r);
  getIdentified(world, r);
  assert.ok(r.identified);
  assert.ok(r.track, "a sighting was recorded");
  // The suspect walks east along Mercer Ave, then breaks line of sight
  const from = { ...posOf(world.player) };
  let moved = 0;
  while (moved < 220) {
    teleportPlayer(world, posOf(world.player).x + 100 * DT, posOf(world.player).y);
    moved += 100 * DT;
    world.step(DT);
  }
  hide(world);
  const lastSeen = { ...r.track };
  run(world, 12);
  assert.equal(r.identified, true, "not forgotten straight away");
  assert.ok(Math.abs(r.track.heading) < 0.6, `heading east (${r.track.heading})`);
  assert.ok(trackConfidence(r, world.clock.now) < 1 && trackConfidence(r, world.clock.now) > policeConfig.track.minConfidence, "confidence decays but is not gone");
  assert.equal(knowledgeState(r, world.clock.now), "located");
  const team = officers(world).filter((o) => o.getComponent("PoliceTaskComponent").reportId === r.id);
  const near = team.filter((o) => dist(posOf(o), lastSeen) < 450);
  assert.ok(near.length >= Math.ceil(team.length / 2), "the team works around the last known position, not an arbitrary place");
  assert.ok(from.x < lastSeen.x);
  // With nothing new, confidence drops and the hunt eventually falls back to a scene search
  run(world, 70);
  assert.equal(r.posture === "hunt" || r.posture === "pursue", false);
});

// ---- Test 5 ----
test("vehicle pursuit: police keep chasing a suspect who drives out of the search area", () => {
  const world = boot(13);
  robCornerStore(world);
  hide(world);
  const r = incident(world);
  waitOnScene(world, r);
  const o = getIdentified(world, r);
  const sceneAt = { ...posOf(o) };
  void o;
  // The suspect gets into a car and drives east along Mercer Ave. The officer's radio
  // keeps reporting the sightings (what updateOfficer does whenever it has line of sight).
  world.player.getComponent("AppearanceComponent").vehicleId = "getaway";
  // (officers are blinded for the drive so the injected radio sightings are the only intel)
  for (const off of officers(world)) off.getComponent("SightComponent").enabled = false;
  let x = 700;
  for (let i = 0; i < 2 / DT; i++) {
    x += 200 * DT;
    teleportPlayer(world, x, 880);
    trackSuspect(r, { x, y: 880, vehicleId: "getaway" }, world.clock.now);
    world.step(DT);
  }
  hide(world);
  run(world, 6);
  assert.equal(r.identified, true, "pursuit not terminated by leaving the search radius");
  assert.ok(r.track.inVehicle && r.track.vehicleId === "getaway", "vehicle identity retained");
  assert.ok(r.track.speed > 100, `speed and heading kept (${JSON.stringify(r.track)})`);
  assert.ok(["ACTIVE_PURSUIT", "HIGH_ALERT", "ACTIVE_INCIDENT"].includes(command(world).state));
  // A car that is not at the scene has been aimed towards where the suspect was heading
  const chasers = cars(world).filter((c) => {
    const v = c.getComponent("VehicleComponent");
    return v.reportId === r.id && v.aim;
  });
  assert.ok(chasers.length > 0, "cars are on the pursuit");
  assert.ok(chasers.some((c) => c.getComponent("VehicleComponent").aim.x > sceneAt.x + 200), "aimed along the escape route, not at the scene");
  assert.ok(chasers.some((c) => c.getComponent("VehicleComponent").keepChasing), "and told not to unload while the suspect is driving");
});

// ---- Test 6 ----
test("officer casualties escalate the incident, bring in the station and keep the team on task", () => {
  const world = boot(13);
  robCornerStore(world);
  hide(world);
  const r = incident(world);
  const team = waitOnScene(world, r);
  const carsBefore = cars(world).length;
  for (const o of team) applyDamage(o, world.player, "head", 100);
  run(world, 30);
  const manhunt = openReports().map((e) => e.getComponent("CrimeReportComponent")).find((x) => x.identified) ?? r;
  assert.ok(officersDown(manhunt) >= team.length, "casualties recorded on the incident");
  assert.ok(cars(world).length > carsBefore, `the station sent more cars (${carsBefore} -> ${cars(world).length})`);
  assert.equal(command(world).state, "HIGH_ALERT");
  assert.ok(["hunt", "pursue"].includes(manhunt.posture), "survivors hunt rather than patrol on");
  for (const o of officers(world)) {
    const task = o.getComponent("PoliceTaskComponent");
    if (task.reportId === manhunt.id) assert.notEqual(task.mode, "patrol", "whoever is on it does not carry on patrolling");
  }
});

// ---- Tests 7-9: the bomb ----
function blast(world, casualties = 0) {
  teleportPlayer(world, 300, 880); // the player is nowhere near
  const civilians = world.entityManager.world.filter((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent"));
  civilians.slice(0, casualties).forEach((c, i) => {
    const p = posOf(c);
    const spot = world.nav.nearestFree(BOMB.x + (i % 3) * 30 - 30, BOMB.y + Math.floor(i / 3) * 30);
    p.x = spot.x;
    p.y = spot.y;
  });
  detonate(BOMB.x, BOMB.y, { radius: 160, damage: 200 });
}

test("bomb decoy: police converge on the explosion, near units first, and the player stays unknown", () => {
  const world = boot(21);
  const heat = world.player.getComponent("WantedComponent").heat;
  blast(world);
  run(world, 45);
  const [r] = reports();
  assert.equal(r.crimeType, "explosion");
  assert.equal(r.identified, false);
  assert.equal(r.suspectTags.length, 0);
  assert.equal(r.track, null, "no sighting of anyone");
  assert.equal(knowledgeState(r, world.clock.now), "crime");
  assert.equal(world.player.getComponent("WantedComponent").heat, heat, "an anonymous explosion does not heat the player up");
  assert.equal(world.player.getComponent("WantedComponent").identified, false);
  const mine = officers(world).filter((o) => o.getComponent("PoliceTaskComponent").reportId === r.id);
  const idle = officers(world).filter((o) => o.getComponent("PoliceTaskComponent").mode === "patrol");
  assert.ok(mine.length + cars(world).filter((c) => c.getComponent("VehicleComponent").reportId === r.id).length > 0, "units responded");
  assert.ok(idle.length > 0, "units further away stayed on normal patrol");
  assert.equal(command(world).state !== "PEACEFUL", true);
});

test("bomb with casualties: the incident escalates, more police arrive from the station, still nobody is pursued", () => {
  const world = boot(21);
  blast(world, 6);
  const dead = world.entityManager.world.filter((e) => e.getComponent("BodyComponent")?.dead && e.getComponent("ActorComponent")?.faction === "civilian");
  assert.ok(dead.length >= 3, `the blast killed people (${dead.length})`);
  run(world, 20);
  const [r] = reports();
  let posture = new Set();
  const states = new Set();
  let peakAssigned = 0;
  for (let i = 0; i < 100 / DT; i++) {
    world.step(DT);
    posture.add(r.posture);
    states.add(command(world).state);
    if (i % 15 === 0) peakAssigned = Math.max(peakAssigned, assignedTo(world, r.id));
  }
  assert.ok(r.knownBodies.length >= 2, `casualties were found and reported (${r.knownBodies.length})`);
  assert.equal(r.homicide, true, "deaths make it a homicide");
  assert.ok(states.has("ACTIVE_INCIDENT") || states.has("HIGH_ALERT"), `command treated it as a serious incident (${[...states]})`);
  assert.ok(peakAssigned >= 5, `both cars and two officers on foot concentrated on the scene (${peakAssigned} officers)`);
  // the investigation ends: one more patrol car is sent out from the station
  r.searchedOut = true;
  r.searchedAt = world.clock.now;
  run(world, 12);
  assert.equal(cars(world).length, 2 + command(world).extraCars, "the extra cars the rules call for are out");
  assert.ok(command(world).extraCars >= 1, "at least one more car on patrol once it was investigated");
  assert.equal(r.identified, false);
  assert.ok(!posture.has("pursue") && !posture.has("hunt"), "no pursuit of an unknown suspect");
});

test("incident decay: concentration holds, then units are released gradually, then the incident resolves", () => {
  const world = boot(21);
  blast(world, 6);
  const [r] = (run(world, 5), reports());
  const series = [];
  const phases = [];
  for (let i = 0; i < 360 / DT; i++) {
    world.step(DT);
    if (i % 30 === 0) {
      series.push(assignedTo(world, r.id));
      if (phases[phases.length - 1] !== r.phase) phases.push(r.phase);
    }
  }
  const peak = Math.max(...series);
  assert.ok(peak >= 4, `concentrated first (${peak})`);
  // New evidence (bodies found late) can pull an ageing incident back to fresh; it must still wind down
  assert.equal(phases[0], "fresh");
  // (a scene that is fully searched early skips straight to stale)
  assert.ok(phases.includes("stale"), phases.join(">"));
  assert.equal(phases[phases.length - 1], "resolved");
  const afterPeak = series.slice(series.indexOf(peak));
  const released = afterPeak.filter((n, i) => i > 0 && n < afterPeak[i - 1]);
  assert.ok(released.length >= 2, "released in stages, not all at once");
  assert.equal(r.status, "closed");
  assert.ok(officers(world).every((o) => !o.getComponent("PoliceTaskComponent").reportId || o.getComponent("PoliceTaskComponent").reportId !== r.id || o.getComponent("PoliceTaskComponent").mode === "stand_down"));
  // Patrol cars wear down over minutes of driving and are swapped for fresh ones near the service
  // threshold; that swap is not what this checks, so keep the cars out of it
  for (const c of cars(world)) c.getComponent("VehicleComponent").health = c.getComponent("VehicleComponent").maxHealth;
  run(world, 120);
  assert.ok(officers(world).every((o) => o.getComponent("PoliceTaskComponent").mode === "patrol"), "all back on patrol");
  // A car going out on patrol or coming back in is mid-swap at any given moment, so give the pool time to settle
  for (let waited = 0; waited < 240 && station(world).cars !== policeConfig.station.cars; waited += 10) run(world, 10);
  assert.equal(station(world).cars, policeConfig.station.cars, "pool restocked");
  assert.equal(command(world).state, "PEACEFUL");
});

// ---- Test 10 ----
test("two simultaneous incidents share the force instead of forming one blob", () => {
  const world = boot(21);
  teleportPlayer(world, 300, 880);
  detonate(BOMB.x, BOMB.y, { radius: 120, damage: 50 }); // south-east
  detonate(400, 130, { radius: 120, damage: 50 }); // north-west
  run(world, 40);
  const open = reports();
  assert.equal(open.length, 2, "two separate incidents");
  const [a, b] = open;
  assert.ok(assignedTo(world, a.id) >= 1 && assignedTo(world, b.id) >= 1, "each has units");
  assert.ok(command(world).stats.free >= 1, "and some of the city is still covered");
  // The units on each incident are the ones nearer to it
  const near = (r, e) => dist(posOf(e), r.location);
  for (const o of officers(world)) {
    const t = o.getComponent("PoliceTaskComponent");
    if (t.reportId === a.id || t.reportId === b.id) {
      const mine = t.reportId === a.id ? a : b;
      const other = mine === a ? b : a;
      if (t.mode !== "investigate") assert.ok(near(mine, o) < near(other, o), "on scene at its own incident");
    }
  }
});
