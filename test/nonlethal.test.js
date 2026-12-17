// Non-lethal play: the unconscious state, the dart gun and the taser, and what finding a sleeper does.
//   state          normal -> unconscious -> recovering -> normal, riding on body.incapacitated (isAlive is false)
//   dart gun       silent, never "raised", puts the target out
//   taser          crackles (its own noise, not a gunshot), alarms those who see it, puts the target out
//   discovery      context decides: asleep at home is nothing, out cold on a street is a local incident
//   police         wake them, linger, leave; it never becomes a manhunt on its own
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { HeistEvents } = await import("../scripts/data/heist/HeistEvents.js");
const { ServiceLocator } = await import("../scripts/services/ServiceLocator.js");
const { grantWeapon, slotViews } = await import("../scripts/system/utils/heist/loadout.js");
const { knockOut, wake, phaseOf, contextAt, assessFind } = await import("../scripts/system/utils/heist/nonlethal.js");
const { allReports } = await import("../scripts/system/utils/heist/reports.js");
const { threatOf } = await import("../scripts/system/utils/heist/incidents.js");
const { isAlive } = await import("../scripts/system/utils/heist/world.js");
const { isDodgy } = await import("../scripts/system/utils/heist/perception.js");
const { interactionActions } = await import("../scripts/system/utils/heist/interactions.js");
const { weapons } = await import("../scripts/data/heist/Weapons.js");
const { weaponCrates } = await import("../scripts/data/heist/WeaponCrates.js");
const { nonLethal } = await import("../scripts/data/heist/NonLethal.js");

const DT = 1 / 30;
const boot = (seed = 6) => createHeistWorld({ headless: true, seed, map: "prototype" });
const run = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) world.step(DT);
};
const runUntil = (world, done, limit = 600) => {
  for (let t = 0; t < limit; t += DT) {
    if (done()) return true;
    world.step(DT);
  }
  return done();
};
const em = (world) => world.entityManager.world;
const at = (e, x, y) => {
  const p = e.getComponent("Position");
  p.x = x;
  p.y = y;
};
const bus = () => ServiceLocator.resolve("game", "EventSystem");
const civilians = (world) => em(world).filter((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent"));
const body = (e) => e.getComponent("BodyComponent");
const reports = () => allReports().map((e) => e.getComponent("CrimeReportComponent"));
const standing = (world) => world.player.getComponent("WantedComponent").standing;

// A civilian who stays where they are put and phones in anything worth a call
function place(e, x, y, facing = 0) {
  at(e, x, y);
  const mind = e.getComponent("MindComponent");
  mind.routine = "stand";
  mind.home = { x, y };
  e.getComponent("MoveComponent").facing = facing;
  e.getComponent("PersonalityComponent").civic = 1;
  e.getComponent("PersonalityComponent").courage = 0.9;
  return e;
}
// Takes everyone else out of the picture (far away, still) so a scene has only the people it is about
function clearOthers(world, keep) {
  let i = 0;
  for (const e of civilians(world)) {
    if (keep.includes(e)) continue;
    at(e, 2250, 100 + (i++ % 8) * 90);
    e.getComponent("MoveComponent").frozen = true;
  }
}
// Police out of the way too, so nobody official sees what happens
function clearPolice(world) {
  for (const e of em(world)) {
    if (e.getComponent("PoliceTaskComponent") || e.getComponent("VehicleComponent")?.kind === "police") at(e, 2250, 1750);
  }
}
const farCorner = (world) => at(world.player, 2200, 1700);
const OPEN = { x: 830, y: 1200 }; // clear ground on 4th St, with room to the east for a target
const standAtOpen = (world) => at(world.player, OPEN.x, OPEN.y);

// The player fires `weaponId` at `target`, `gap` px away to the east
function shoot(world, weaponId, target, gap = 60) {
  const p = world.player.getComponent("Position");
  at(target, p.x + gap, p.y);
  target.getComponent("MoveComponent").frozen = true;
  grantWeapon(world.player, weaponId);
  const aim = world.player.getComponent("AimComponent");
  aim.angle = 0;
  run(world, 0.3); // drawing it
  aim.wantsFire = true;
  run(world, 0.1);
  aim.wantsFire = false;
}
// Somewhere with nothing around it: the street outside the city's north edge of buildings
const STREET = { x: 700, y: 880 };
const HOUSE = { x: 1420, y: 590 }; // the resident's spot in house_ne
const sounds = () => {
  const heard = [];
  bus().on(HeistEvents.NOISE, (ev) => heard.push(ev));
  return heard;
};

// ---- the state --------------------------------------------------------------------------------------

test("knocked out: not alive, not thinking, not moving; then recovering; then normal", () => {
  const world = boot();
  const npc = civilians(world)[0];
  assert.equal(phaseOf(body(npc)), "normal");
  assert.ok(knockOut(npc, world.player, "dart"));
  assert.equal(phaseOf(body(npc)), "unconscious");
  assert.equal(isAlive(npc), false);
  assert.equal(body(npc).dead, false);
  run(world, 1);
  assert.equal(npc.getComponent("MindComponent").state, "unconscious");

  const at0 = { ...npc.getComponent("Position") };
  body(npc).unconscious.until = world.clock.now + 1;
  run(world, 1.2);
  assert.equal(isAlive(npc), true);
  assert.equal(phaseOf(body(npc), world.clock.now), "recovering");
  assert.equal(npc.getComponent("MindComponent").state, "freeze");
  run(world, nonLethal.recovery.recoveringSeconds + 1);
  assert.equal(phaseOf(body(npc), world.clock.now), "normal");
  assert.notEqual(npc.getComponent("MindComponent").state, "unconscious");
  void at0;
});

test("the player cannot be put to sleep, and nobody is knocked out twice", () => {
  const world = boot();
  assert.equal(knockOut(world.player, civilians(world)[0], "taser"), false);
  const npc = civilians(world)[0];
  assert.equal(knockOut(npc, world.player, "dart"), true);
  const until = body(npc).unconscious.until;
  assert.equal(knockOut(npc, world.player, "taser"), false);
  assert.equal(body(npc).unconscious.until, until);
});

test("someone killed while out cold is a body, not a sleeper", () => {
  const world = boot();
  const npc = civilians(world)[0];
  knockOut(npc, world.player, "dart");
  body(npc).dead = true;
  run(world, 0.2);
  assert.equal(body(npc).unconscious, null);
  assert.equal(isAlive(npc), false);
});

// ---- the dart gun -----------------------------------------------------------------------------------

test("dart gun: silent, no gunshot, not a drawn weapon, target goes out", () => {
  const world = boot();
  const target = civilians(world)[0];
  standAtOpen(world);
  const heard = sounds();
  shoot(world, "dart_gun", target);
  assert.equal(heard.length, 0, "nothing propagates");
  assert.equal(phaseOf(body(target)), "unconscious");
  assert.equal(body(target).unconscious.cause, "dart");
  const holder = world.player.getComponent("WeaponHolderComponent");
  assert.equal(holder.weaponId, "dart_gun");
  assert.equal(holder.raised, false);
  assert.equal(isDodgy(world.player), false);
  assert.equal(holder.mag, nonLethal.dart.magSize - 1);
  for (const e of civilians(world)) assert.equal(e.getComponent("KnowledgeComponent").lastHeardShot, null);
});

test("dart ammunition is limited and one kind", () => {
  const world = boot();
  grantWeapon(world.player, "dart_gun", nonLethal.dart.ammo);
  const holder = world.player.getComponent("WeaponHolderComponent");
  assert.equal(holder.mag + holder.reserve, nonLethal.dart.ammo);
  assert.deepEqual(Object.keys(weapons).filter((id) => weapons[id].nonlethal === "dart" && !weapons[id].status), ["dart_gun"]);
});

// ---- the taser --------------------------------------------------------------------------------------

test("taser: its own noise, never a gunshot; close range; target goes out", () => {
  const world = boot();
  const target = civilians(world)[0];
  clearOthers(world, [target]);
  standAtOpen(world);
  const heard = sounds();
  shoot(world, "taser", target, 60);
  assert.deepEqual([...new Set(heard.map((h) => h.kind))], ["taser"]);
  assert.equal(heard[0].loudness, nonLethal.taser.noise);
  assert.equal(phaseOf(body(target)), "unconscious");
  assert.ok(body(target).unconscious.until - body(target).unconscious.at <= nonLethal.taser.seconds[1]);

  const far = civilians(world)[1];
  clearOthers(world, [far]);
  standAtOpen(world);
  run(world, 2); // reload / cooldown
  shoot(world, "taser", far, nonLethal.taser.range + 80);
  assert.equal(phaseOf(body(far)), "normal", "out of range");
});

test("a taser cartridge is only spent when it knocks someone out", () => {
  const world = boot();
  const [miss, hit] = civilians(world);
  clearOthers(world, [miss, hit]);
  standAtOpen(world);
  const holder = world.player.getComponent("WeaponHolderComponent");
  shoot(world, "taser", miss, nonLethal.taser.range + 80); // out of range
  assert.equal(phaseOf(body(miss)), "normal");
  assert.equal(holder.mag, nonLethal.taser.magSize, "a miss costs nothing");
  run(world, 2);
  shoot(world, "taser", hit, 60);
  assert.equal(phaseOf(body(hit)), "unconscious");
  assert.equal(holder.mag, nonLethal.taser.magSize - 1, "a hit uses one");
});

test("taser witnessed: the witness is alarmed and files what they saw; nothing is a gunshot", () => {
  const world = boot();
  const [target, witness] = civilians(world);
  clearOthers(world, [target, witness]);
  at(world.player, 700, 1700); // far from the act's observers: only the witness is near
  const p = { x: STREET.x, y: STREET.y };
  at(world.player, p.x, p.y);
  place(witness, p.x + 140, p.y + 30, Math.PI);
  at(target, p.x + 60, p.y);
  shoot(world, "taser", target, 60);
  run(world, 1);
  const k = witness.getComponent("KnowledgeComponent");
  assert.ok(k.seenViolenceAt !== null, "alarmed");
  assert.ok(k.facts.some((f) => f.type === "assault" && f.how === "saw"), "saw an assault");
  assert.equal(k.lastHeardShot, null, "not heard as a gunshot");
  assert.ok(k.lastHeardCommotion, "heard the crackle");
  assert.notEqual(standing(world), "pursued");
  assert.notEqual(standing(world), "hunted");
});

test("taser unseen: target out, nobody knows, nothing escalates", () => {
  const world = boot();
  const target = civilians(world)[0];
  clearOthers(world, [target]);
  clearPolice(world);
  standAtOpen(world);
  shoot(world, "taser", target, 60);
  run(world, 20);
  assert.equal(phaseOf(body(target), world.clock.now), "unconscious");
  assert.equal(reports().length, 0);
  assert.equal(standing(world) === "pursued" || standing(world) === "hunted", false);
  for (const e of civilians(world)) assert.equal(e.getComponent("KnowledgeComponent").facts.filter((f) => f.type === "assault").length, 0);
});

// ---- discovery context ------------------------------------------------------------------------------

test("context: houses are private, open ground public, shops commercial", () => {
  const world = boot();
  assert.equal(contextAt(HOUSE.x, HOUSE.y), "private");
  assert.equal(contextAt(STREET.x, STREET.y), "public");
  assert.equal(contextAt(360, 580), "commercial"); // the corner store floor
  void world;
});

test("A: knocked out at home, found by another resident: no incident", () => {
  const world = boot();
  const [resident, other] = civilians(world);
  clearOthers(world, [resident, other]);
  farCorner(world);
  place(resident, HOUSE.x, HOUSE.y);
  clearPolice(world);
  const heard = sounds();
  knockOut(resident, world.player, "dart");
  assert.equal(heard.length, 0);
  place(other, HOUSE.x - 60, HOUSE.y - 40, 0.6); // walks in afterwards, having seen nothing
  run(world, 40);
  const k = other.getComponent("KnowledgeComponent");
  assert.ok(k.seenScenes?.has(resident.id), "they did see them");
  assert.equal(k.facts.filter((f) => f.type === "unconscious").length, 0, "and thought nothing of it");
  assert.equal(reports().length, 0);
});

test("C: knocked out and not found: nothing happens, and they come round on their own", () => {
  const world = boot();
  const clerk = civilians(world).find((e) => e.getComponent("ActorComponent").role === "clerk");
  clearOthers(world, [clerk]);
  clearPolice(world);
  farCorner(world);
  knockOut(clerk, world.player, "dart");
  run(world, 30);
  assert.equal(reports().length, 0);
  assert.equal(phaseOf(body(clerk), world.clock.now), "unconscious");
  let woke = false;
  bus().on(HeistEvents.WOKE, () => (woke = true));
  run(world, nonLethal.dart.seconds[1] + 1);
  assert.ok(woke, "recovered by itself");
  assert.equal(reports().length, 0);
});

test("B: out cold in the street: found, local police response, woken, linger, resolved, no hunt", () => {
  const world = boot();
  const [victim, finder] = civilians(world);
  clearOthers(world, [victim, finder]);
  farCorner(world);
  place(victim, STREET.x, STREET.y);
  knockOut(victim, world.player, "dart");
  place(finder, STREET.x + 120, STREET.y, Math.PI); // comes along afterwards

  assert.ok(runUntil(world, () => reports().some((r) => r.knownUnconscious.length > 0), 60), "somebody called it in");
  const report = reports().find((r) => r.knownUnconscious.length > 0);
  assert.ok(["unconscious", "assault"].includes(report.crimeType), "a local incident, whichever call came first");
  assert.equal(report.homicide, false);
  assert.equal(report.identified, false);
  assert.equal(report.knownUnconscious.length, 1);

  assert.ok(runUntil(world, () => body(victim).unconscious === null || body(victim).wokeAt !== null, 300), "police woke them");
  assert.ok(isAlive(victim));
  assert.ok(runUntil(world, () => report.status === "closed", 300), "incident resolved after police lingered");
  assert.ok(report.closedAt - body(victim).wokeAt >= nonLethal.police.lingerSeconds - 1, "they stayed a while");
  assert.equal(report.identified, false);
  assert.equal(report.posture === "hunt" || report.posture === "pursue", false);
  assert.equal(standing(world) === "pursued" || standing(world) === "hunted", false);
});

test("woken by police, not left to recover alone", () => {
  const world = boot();
  const [victim, finder] = civilians(world);
  clearOthers(world, [victim, finder]);
  farCorner(world);
  place(victim, STREET.x, STREET.y);
  knockOut(victim, world.player, "dart");
  place(finder, STREET.x + 120, STREET.y, Math.PI);
  body(victim).unconscious.until = Infinity; // only police can wake them
  let wokenBy = null;
  bus().on(HeistEvents.WOKE, (ev) => (wokenBy = ev.byId));
  assert.ok(runUntil(world, () => wokenBy !== null, 400));
  assert.ok(em(world).find((e) => e.id === wokenBy).hasComponent("PoliceTaskComponent"));
});

test("G: police find a sleeper themselves: investigate, wake, linger, leave; no hunt", () => {
  const world = boot();
  const victim = civilians(world)[0];
  clearOthers(world, [victim]);
  farCorner(world);
  place(victim, STREET.x, STREET.y);
  const cop = em(world).find((e) => e.getComponent("PoliceTaskComponent") && !e.getComponent("PoliceTaskComponent").carId);
  at(cop, STREET.x + 150, STREET.y);
  cop.getComponent("MoveComponent").facing = Math.PI;
  knockOut(victim, world.player, "dart");
  body(victim).unconscious.until = Infinity;
  assert.ok(runUntil(world, () => reports().length > 0, 30), "the officer radioed it in");
  const report = reports()[0];
  assert.ok(runUntil(world, () => body(victim).wokeAt !== null, 300), "woken");
  assert.equal(isAlive(victim), true);
  assert.ok(runUntil(world, () => report.status === "closed", 300), "resolved");
  assert.equal(report.identified, false);
  assert.notEqual(standing(world), "hunted");
  assert.notEqual(standing(world), "pursued");
});

// ---- several at once --------------------------------------------------------------------------------

test("F: one sleeper at home is nothing; two together are suspicious", () => {
  const world = boot();
  const [a, b] = civilians(world);
  clearOthers(world, [a, b]);
  place(a, HOUSE.x, HOUSE.y);
  place(b, HOUSE.x - 40, HOUSE.y, 0);
  knockOut(a, world.player, "dart");
  assert.equal(assessFind(a).suspicious, false);
  knockOut(b, world.player, "dart");
  const two = assessFind(a);
  assert.equal(two.suspicious, true);
  assert.equal(two.count, 2);
  assert.ok(two.severity > nonLethal.discoverySeverity);
});

test("F: several bodies on one incident make it a bigger one", () => {
  const world = boot();
  const people = civilians(world).slice(0, 4);
  const [a, b, c, finder] = people;
  clearOthers(world, people);
  farCorner(world);
  place(a, STREET.x, STREET.y);
  place(b, STREET.x + 40, STREET.y);
  place(c, STREET.x + 80, STREET.y);
  for (const e of [a, b, c]) knockOut(e, world.player, "dart");
  place(finder, STREET.x + 200, STREET.y, Math.PI);
  assert.ok(runUntil(world, () => reports().length > 0 && reports()[0].knownUnconscious.length === 3, 60));
  assert.equal(reports().length, 1, "one incident, not three");
  assert.ok(threatOf(reports()[0]) >= 1 + 2 * nonLethal.police.perExtraBodyThreat);
});

// ---- the weapon wheel -------------------------------------------------------------------------------

test("dart gun and taser are crates by the stash locker and each takes one wheel slot", () => {
  const world = boot();
  const crates = em(world).filter((e) => e.hasComponent("WeaponCrateComponent"));
  for (const id of ["dart_gun", "taser"]) {
    assert.ok(weaponCrates.some((c) => c.weaponId === id), id);
    interactionActions.open_crate(world.player, crates.find((c) => c.getComponent("WeaponCrateComponent").weaponId === id));
  }
  const names = slotViews(world.player).map((v) => v.name);
  assert.deepEqual(names.filter((n) => n === "DART GUN" || n === "TASER").sort(), ["DART GUN", "TASER"]);
});

test("an officer put to sleep drops their weapon and ammunition as a pickup", () => {
  const world = boot();
  const cop = em(world).find((e) => e.getComponent("PoliceTaskComponent") && !e.getComponent("PoliceTaskComponent").carId);
  const holder = cop.getComponent("WeaponHolderComponent");
  const ammo = holder.mag + holder.reserve;
  const id = holder.weaponId;
  assert.ok(id && ammo > 0);
  const before = em(world).filter((e) => e.hasComponent("PickupItemComponent")).length;
  knockOut(cop, world.player, "dart");
  assert.equal(holder.weaponId, null);
  const drops = em(world).filter((e) => e.hasComponent("PickupItemComponent"));
  assert.equal(drops.length, before + 1);
  const item = drops.at(-1).getComponent("PickupItemComponent").item;
  assert.deepEqual([item.weaponId, item.ammo], [id, ammo]);
});

test("a civilian keeps what they carry when put to sleep", () => {
  const world = boot();
  const guard = civilians(world).find((e) => e.getComponent("WeaponHolderComponent").weaponId);
  const id = guard.getComponent("WeaponHolderComponent").weaponId;
  knockOut(guard, world.player, "dart");
  assert.equal(guard.getComponent("WeaponHolderComponent").weaponId, id);
});

test("darts and taser prongs leave from the device in the right hand, not the body centre", () => {
  const world = boot();
  const target = civilians(world)[0];
  clearOthers(world, [target]);
  standAtOpen(world);
  let shot = null;
  bus().on(HeistEvents.SHOT, (ev) => (shot = ev));
  shoot(world, "dart_gun", target, 60);
  const p = world.player.getComponent("Position");
  const m = weapons.dart_gun.muzzle;
  assert.ok(Math.abs(shot.x - (p.x + m.forward)) < 0.01);
  assert.ok(Math.abs(shot.y - (p.y + m.side)) < 0.01, "facing east, the right hand is on the south side");
});
