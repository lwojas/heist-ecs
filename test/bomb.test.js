// The remote bomb: planting, trigger mode, the blast, damaged buildings and the clean-up.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { blast } = await import("../scripts/data/heist/Blast.js");
const { blastDamage, detonate } = await import("../scripts/system/utils/heist/blast.js");
const { grantWeapon, selectSlot, slotViews } = await import("../scripts/system/utils/heist/loadout.js");
const { plantedBombs, inTriggerMode, plantBomb, triggerBombs, REMOTE_BOMB } = await import("../scripts/system/utils/heist/bombs.js");
const { interactionActions } = await import("../scripts/system/utils/heist/interactions.js");
const { applyDamage } = await import("../scripts/system/utils/heist/combat.js");
const { distanceToRect } = await import("../scripts/system/utils/heist/buildings.js");
const { fileReport, openReports } = await import("../scripts/system/utils/heist/reports.js");
const { weaponCrates } = await import("../scripts/data/heist/WeaponCrates.js");

const DT = 1 / 30;
const boot = (seed = 7) => createHeistWorld({ headless: true, seed, map: "prototype" });
const run = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) world.step(DT);
};
const holder = (e) => e.getComponent("WeaponHolderComponent");
const building = (world, id) => world.entityManager.getEntityById(id).getComponent("BuildingDamageComponent");
const station = (world) => world.entityManager.getEntityById("police_station").getComponent("PoliceStationComponent");

// Jumps the clock and lets the clean-up crews act, without simulating everyone else for all that time
const skip = (world, seconds) => {
  world.clock.now += seconds;
  world.systems.aftermath.update();
};

// One click: the button is down for a tick, then released
function click(world, player) {
  const aim = player.getComponent("AimComponent");
  aim.wantsFire = true;
  world.step(DT);
  aim.wantsFire = false;
  world.step(DT);
  run(world, 0.6); // past the cooldown
}

function armed(world, at = { x: 380, y: 860 }, bombs = 3) {
  const player = world.player;
  const p = player.getComponent("Position");
  p.x = at.x;
  p.y = at.y;
  grantWeapon(player, REMOTE_BOMB, bombs);
  run(world, 0.3); // drawing it takes a moment
  return player;
}

test("the blast radius is a fixed 70% of the 720px screen height", () => {
  assert.ok(Math.abs(blast.radius - 0.7 * 720) < 4);
});

test("blast damage is full in the core and falls smoothly to nothing at the edge", () => {
  const r = blast.radius;
  assert.equal(blastDamage(0), blast.damage);
  assert.equal(blastDamage(r * blast.core), blast.damage);
  assert.equal(blastDamage(r), 0);
  assert.equal(blastDamage(r * 2), 0);
  let last = Infinity;
  for (let d = 0; d <= r; d += r / 40) {
    const v = blastDamage(d);
    assert.ok(v <= last + 1e-9, `damage never rises with distance (${d})`);
    last = v;
  }
  assert.ok(blastDamage(r * 0.3) >= 40, "close enough to kill a civilian outright");
  assert.ok(blastDamage(r * 0.85) < 20, "near the edge it only hurts");
});

test("a crate holds the bomb, and taking it equips it", () => {
  const world = boot();
  const crate = world.entityManager.world.find((e) => e.getComponent("WeaponCrateComponent")?.weaponId === REMOTE_BOMB);
  assert.ok(crate, "there is a test crate with a bomb in it");
  assert.equal(weaponCrates.find((c) => c.weaponId === REMOTE_BOMB).ammo, 3);
  interactionActions.open_crate(world.player, crate);
  assert.equal(holder(world.player).weaponId, REMOTE_BOMB);
  assert.equal(holder(world.player).mag, 3);
  const view = slotViews(world.player).find((s) => s.weaponId === REMOTE_BOMB);
  assert.ok(view && !view.melee, "it shows in the weapon wheel");
});

test("a click plants the bomb and does not set it off; the next click does", () => {
  const world = boot();
  const player = armed(world);
  assert.equal(inTriggerMode(player), false);
  click(world, player);
  assert.equal(plantedBombs("player").length, 1);
  assert.equal(holder(player).mag, 2);
  assert.equal(inTriggerMode(player), true, "planting puts the bomb in hand into trigger mode");
  assert.equal(holder(player).raised, false, "a bomb in hand is not a drawn weapon");
  click(world, player);
  assert.equal(plantedBombs("player").length, 0, "the second click set it off");
  assert.equal(holder(player).mag, 2, "setting it off does not use another bomb");
  assert.equal(world.entityManager.world.filter((e) => e.hasComponent("AftermathComponent")).length, 1);
});

test("holding the button does not plant and detonate in one go", () => {
  const world = boot();
  const player = armed(world);
  const aim = player.getComponent("AimComponent");
  aim.wantsFire = true;
  run(world, 2);
  assert.equal(plantedBombs("player").length, 1, "still planted after holding the button");
});

test("another weapon can be carried meanwhile, and selecting the bomb again is the trigger", () => {
  const world = boot();
  const player = armed(world);
  click(world, player);
  selectSlot(player, 1); // the pistol
  run(world, 0.3);
  assert.equal(holder(player).weaponId, "pistol");
  assert.equal(inTriggerMode(player), false, "not in trigger mode with a gun in hand");
  click(world, player);
  assert.equal(plantedBombs("player").length, 1, "firing the pistol leaves the bomb alone");
  const bombSlot = player.getComponent("LoadoutComponent").slots.findIndex((s) => s.weaponId === REMOTE_BOMB);
  selectSlot(player, bombSlot);
  assert.equal(inTriggerMode(player), true);
  run(world, 0.3);
  click(world, player);
  assert.equal(plantedBombs("player").length, 0);
});

test("only one bomb is planted at a time, and the last one carried is used before the trigger is lost", () => {
  const world = boot();
  const player = armed(world, undefined, 1);
  click(world, player);
  assert.equal(holder(player).mag, 0);
  assert.equal(inTriggerMode(player), true, "no bombs left in hand, but the trigger still works");
  click(world, player);
  assert.equal(plantedBombs("player").length, 0);
  click(world, player); // out of bombs: nothing happens
  assert.equal(plantedBombs("player").length, 0);
});

test("people are hurt by distance and walls shield them", () => {
  const world = boot();
  const at = { x: 380, y: 880 };
  const spawnAt = (dx, dy) => {
    const spot = world.nav.nearestFree(at.x + dx, at.y + dy);
    const npc = world.entityManager.world.find((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent") && !e.__used);
    npc.__used = true;
    npc.getComponent("Position").x = spot.x;
    npc.getComponent("Position").y = spot.y;
    return npc;
  };
  world.player.getComponent("Position").x = 3000;
  world.player.getComponent("Position").y = 3000;
  const near = spawnAt(30, 0);
  const far = spawnAt(blast.radius * 0.8, 0);
  const outside = spawnAt(blast.radius * 1.3, 0);
  const hp = (e) => e.getComponent("HealthComponent").health;
  const start = hp(near);
  detonate(at.x, at.y, {});
  assert.ok(near.getComponent("BodyComponent").dead, "next to the bomb is fatal");
  const farHurt = start - hp(far);
  assert.ok(far.getComponent("BodyComponent").dead || (farHurt > 0 && farHurt < start), "far away hurts less");
  assert.equal(hp(outside), start, "beyond the radius nothing happens");
});

test("buildings in the radius are damaged and closed; people can still leave but not enter", () => {
  const world = boot();
  const shop = building(world, "corner_store");
  const door = shop.doors.find((d) => d.side === "s");
  const cx = door.rect.x + door.rect.w / 2;
  // a spot on the pavement outside the south door, and one just inside
  const outside = { x: cx, y: door.rect.y + door.rect.h + 40 };
  const inside = { x: cx, y: door.rect.y - 30 };
  assert.equal(world.nav.circleBlocked(outside.x, outside.y, 9), false);
  assert.equal(world.nav.circleBlocked(inside.x, inside.y, 9), false);
  const walk = (from, dx, dy, steps) => {
    let p = { ...from };
    for (let i = 0; i < steps; i++) p = world.nav.moveCircle(p.x, p.y, dx, dy, 9);
    return p;
  };
  // before: walk in through the door
  assert.ok(walk(outside, 0, -4, 25).y < door.rect.y, "the door is open");

  detonate(outside.x, outside.y + 120, {});
  assert.equal(shop.damaged, true);
  assert.ok(shop.severity > 0.5, "close to the blast, so badly hit");
  const stuck = walk(outside, 0, -4, 25);
  assert.ok(stuck.y > door.rect.y + door.rect.h, "rubble keeps people out");
  const leaving = walk(inside, 0, 4, 40);
  assert.ok(leaving.y > door.rect.y + door.rect.h + 20, "whoever is inside can walk out through it");

  const jewellers = building(world, "jewellers"); // also inside the radius
  assert.equal(jewellers.damaged, true, "everything in the radius is hit");
  const reach = (b) => 1 - distanceToRect(b.bounds, outside.x, outside.y + 120) / blast.radius;
  assert.ok(Math.abs(shop.severity - Math.max(blast.buildings.minSeverity, reach(shop))) < 1e-9, "the nearer, the worse");
  assert.ok(Math.abs(jewellers.severity - Math.max(blast.buildings.minSeverity, reach(jewellers))) < 1e-9);
  assert.equal(building(world, "house_ne").damaged, false, "the radius ends somewhere");
});

test("the police station is shut while its building is damaged", () => {
  const world = boot();
  const precinct = world.entityManager.world.find((e) => e.getComponent("BuildingDamageComponent")?.kind === "precinct");
  assert.ok(precinct, "the precinct is a building");
  const b = precinct.getComponent("BuildingDamageComponent");
  assert.equal(station(world).offline, false);
  detonate(b.bounds.x + b.bounds.w / 2, b.bounds.y + b.bounds.h + 60, {});
  assert.equal(b.damaged, true);
  assert.equal(station(world).offline, true);
  const before = station(world).cars;
  run(world, 20);
  assert.ok(station(world).cars >= before, "no cars leave a damaged station");
  skip(world, blast.recovery.seconds);
  assert.equal(b.damaged, false);
  assert.equal(station(world).offline, false);
});

test("when the timer runs out buildings reopen and the dead in the area are gone", () => {
  const world = boot();
  const player = armed(world);
  const spot = world.nav.nearestFree(380, 940);
  const victim = world.entityManager.world.find((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent"));
  victim.getComponent("Position").x = spot.x;
  victim.getComponent("Position").y = spot.y;
  const elsewhere = world.entityManager.world.filter((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent") && e !== victim)[0];
  elsewhere.getComponent("Position").x = 2400;
  elsewhere.getComponent("Position").y = 400;
  player.getComponent("Position").x = 700;
  player.getComponent("Position").y = 900;
  click(world, player);
  player.getComponent("Position").x = 3000;
  player.getComponent("Position").y = 3000;
  const bomb = plantedBombs("player")[0].getComponent("Position");
  bomb.x = 380;
  bomb.y = 940;
  click(world, player);
  assert.equal(victim.getComponent("BodyComponent").dead, true);
  const shop = building(world, "corner_store");
  assert.equal(shop.damaged, true);
  skip(world, blast.recovery.seconds - 10);
  assert.equal(shop.damaged, true, "still closed before the timer");
  assert.ok(world.entityManager.getEntityById(victim.id), "the body is still there");
  skip(world, 15);
  assert.equal(shop.damaged, false);
  assert.equal(world.entityManager.getEntityById(victim.id), undefined, "the body has been cleared");
  assert.ok(world.entityManager.getEntityById(elsewhere.id), "people outside the area are not touched");
  assert.equal(world.nav.circleBlocked(shop.doors[0].rect.x + shop.doors[0].rect.w / 2, shop.doors[0].rect.y + 10, 9), false, "the door is clear again");
  assert.equal(world.entityManager.world.filter((e) => e.hasComponent("AftermathComponent")).length, 0);
});

test("a second blast on a damaged building pushes its reopening back", () => {
  const world = boot();
  detonate(380, 900, {});
  const shop = building(world, "corner_store");
  const first = shop.recoverAt;
  skip(world, 30);
  detonate(380, 900, {});
  assert.ok(shop.recoverAt >= first + 29);
  skip(world, blast.recovery.seconds - 5);
  assert.equal(shop.damaged, true);
  skip(world, 10);
  assert.equal(shop.damaged, false);
});

test("a bomb is a crime of whoever set it off, and what it kills is charged to them", () => {
  const world = boot();
  const player = armed(world);
  const spot = world.nav.nearestFree(380, 960);
  const victim = world.entityManager.world.find((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent"));
  victim.getComponent("Position").x = spot.x;
  victim.getComponent("Position").y = spot.y;
  player.getComponent("Position").x = 700;
  player.getComponent("Position").y = 900;
  click(world, player);
  const off = player.getComponent("OffenderComponent");
  const before = off.offences.length;
  const bomb = plantedBombs("player")[0].getComponent("Position");
  bomb.x = spot.x - 20;
  bomb.y = spot.y;
  click(world, player);
  const types = off.offences.slice(before).map((o) => o.type);
  assert.ok(types.includes("explosion"));
  assert.ok(types.includes("murder"));
});

test("the player survives a bomb planted at their feet", () => {
  const world = boot();
  const player = armed(world);
  click(world, player);
  click(world, player);
  const health = player.getComponent("HealthComponent");
  assert.ok(health.health > 0 && health.health < health.maxHealth, "hurt, not killed");
  assert.equal(world.run().status, "playing");
});

test("police do not try to search a building closed off by damage, and give up on a point they cannot reach", () => {
  const world = boot();
  const shop = building(world, "corner_store");
  detonate(380, 900, {});
  assert.equal(shop.damaged, true);
  const alarm = fileReport({
    source: "alarm",
    facts: [{ type: "robbery", how: "heard", x: 380, y: 700, t: 0, perpId: null, tags: [], severity: 1 }],
    establishmentId: "corner_store",
    location: { x: 380, y: 700 },
  });
  const report = (alarm.getComponent ? alarm : openReports()[0]).getComponent("CrimeReportComponent");
  report.searchedInteriors = [];
  world.systems.police.buildSearchPoints(report);
  assert.equal(report.searchPoints.some((p) => p.inside), false, "no interior points while it is closed");

  // an officer sent to a point inside anyway stops asking for it
  const officer = world.entityManager.world.find((e) => e.hasComponent("PoliceTaskComponent") && !e.getComponent("BodyComponent").dead);
  const pos = officer.getComponent("Position");
  pos.x = 380;
  pos.y = 960;
  const task = officer.getComponent("PoliceTaskComponent");
  task.target = { x: 380, y: 600, inside: true, wait: 0 };
  report.pointsFor = 1e9;
  for (let i = 0; i < 6; i++) {
    world.systems.police.search(officer, task, report, pos, DT, world.clock.now);
    world.systems.pathFollow.update();
  }
  assert.equal(task.target.stuck, true, "it gave up on the unreachable point instead of asking forever");
});

// ---- who learns who did it ----
// Setup shared by the witness tests: everyone is moved far away, then some civilians are put where we want
function stage({ player, bomb, civilians }) {
  const world = boot(11);
  const civs = world.entityManager.world.filter((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent"));
  civs.forEach((c, i) => {
    c.getComponent("Position").x = 3000 + i * 30;
    c.getComponent("Position").y = 2300;
  });
  const P = world.player.getComponent("Position");
  Object.assign(P, world.nav.nearestFree(player.x, player.y));
  const placed = civilians.map((spot, i) => {
    const c = civs[i];
    Object.assign(c.getComponent("Position"), world.nav.nearestFree(spot.x, spot.y));
    const cp = c.getComponent("Position");
    c.getComponent("MoveComponent").facing = Math.atan2((bomb.y + P.y) / 2 - cp.y, (bomb.x + P.x) / 2 - cp.x);
    return c;
  });
  return { world, placed };
}
const explosionFacts = (world) =>
  world.entityManager.world.flatMap((e) => (e.getComponent("KnowledgeComponent")?.facts ?? []).filter((f) => f.type === "explosion"));

test("planting is not a crime: nobody learns anything until it goes off", () => {
  const { world } = stage({ player: { x: 520, y: 900 }, bomb: { x: 380, y: 880 }, civilians: [{ x: 450, y: 900 }, { x: 560, y: 900 }] });
  grantWeapon(world.player, REMOTE_BOMB, 3);
  plantBomb(world.player);
  run(world, 3);
  const known = world.entityManager.world.reduce((n, e) => n + (e.getComponent("KnowledgeComponent")?.facts.length ?? 0), 0);
  assert.equal(known, 0);
  assert.equal(world.player.getComponent("OffenderComponent").offences.length, 0);
});

test("a witness who can see the blast and the player describes them, and police can then identify them", () => {
  // to the side of the line between bomb and player, so both are in view; a weak blast so they live to phone it in
  const { world } = stage({ player: { x: 640, y: 880 }, bomb: { x: 380, y: 880 }, civilians: [{ x: 510, y: 800 }, { x: 480, y: 805 }, { x: 540, y: 805 }] });
  detonate(380, 880, { damage: 20, byId: "player" });
  const named = explosionFacts(world).filter((f) => f.perpId === "player");
  assert.ok(named.length > 0, "somebody saw who did it");
  assert.ok(Math.max(...named.map((f) => f.tags.length)) >= 2, "close up, they can describe the person");
  run(world, 60);
  const report = world.entityManager.world.map((e) => e.getComponent("CrimeReportComponent")).find((r) => r?.crimeType === "explosion");
  assert.ok(report.suspectTags.length >= 2, "the description reached the police");
});

test("people who see the blast but not who set it off, and people it hurts, cannot name the player", () => {
  // the player is behind the shop; the crowd stands around the bomb far enough out to live
  const ring = [0, 1, 2, 3, 4, 5].map((i) => ({ x: 380 + Math.cos(i) * 340, y: 880 + Math.sin(i) * 120 }));
  const { world } = stage({ player: { x: 380, y: 400 }, bomb: { x: 380, y: 880 }, civilians: ring });
  grantWeapon(world.player, REMOTE_BOMB, 3);
  const bomb = plantBomb(world.player);
  Object.assign(bomb.getComponent("Position"), { x: 380, y: 880 });
  triggerBombs(world.player);
  assert.ok(explosionFacts(world).length > 0, "they did see the blast");
  assert.equal(explosionFacts(world).filter((f) => f.perpId).length, 0, "but nobody saw the player");
  const hurt = world.entityManager.world.filter((e) => e.getComponent("BodyComponent")?.lastDamagedAt > -999 && e.getComponent("ActorComponent")?.faction === "civilian");
  assert.ok(hurt.length > 0, "the blast injured some of them");
  run(world, 120);
  const reports = world.entityManager.world.map((e) => e.getComponent("CrimeReportComponent")).filter(Boolean);
  assert.ok(reports.length > 0);
  for (const r of reports) {
    assert.equal(r.suspectId, null, "police have no suspect");
    assert.equal(r.suspectTags.length, 0, "and no description, even from the people it hurt");
  }
  assert.equal(world.player.getComponent("WantedComponent").standing === "pursued", false);
});

void applyDamage;
