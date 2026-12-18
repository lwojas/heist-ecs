// The berserk dart gun and the status it applies (data/heist/Status.js).
//   dart       silent, no damage, applies `berserk` for 60 s; a second hit resets the clock, never stacks
//   civilian   swings a much stronger blunt instrument at the nearest person, panic cannot take over
//   officer    keeps the gun, goes for real threats before bystanders
//   expiry     the status is removed and the normal simulation resumes: no recovery logic, state untouched
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { HeistEvents } = await import("../scripts/data/heist/HeistEvents.js");
const { ServiceLocator } = await import("../scripts/services/ServiceLocator.js");
const { grantWeapon } = await import("../scripts/system/utils/heist/loadout.js");
const { applyStatus, statusOf } = await import("../scripts/system/utils/heist/status.js");
const { isBerserk } = await import("../scripts/system/utils/heist/berserk.js");
const { isAlive } = await import("../scripts/system/utils/heist/world.js");
const { kill } = await import("../scripts/system/utils/heist/combat.js");
const { knockOut } = await import("../scripts/system/utils/heist/nonlethal.js");
const { threatOf, isAftermath } = await import("../scripts/system/utils/heist/incidents.js");
const { policeConfig } = await import("../scripts/data/heist/Police.js");
const { weapons } = await import("../scripts/data/heist/Weapons.js");
const { statuses } = await import("../scripts/data/heist/Status.js");

const DT = 1 / 30;
const boot = () => createHeistWorld({ headless: true, seed: 6, map: "prototype" });
const run = (world, seconds) => {
  for (let i = 0; i < seconds / DT; i++) world.step(DT);
};
const em = (world) => world.entityManager.world;
const at = (e, x, y) => {
  const p = e.getComponent("Position");
  p.x = x;
  p.y = y;
};
const civilians = (world) => em(world).filter((e) => e.getComponent("ActorComponent")?.faction === "civilian" && e.getComponent("MindComponent"));
const officers = (world) => em(world).filter((e) => e.getComponent("PoliceTaskComponent") && e.getComponent("ActorComponent"));
const health = (e) => e.getComponent("HealthComponent").health;
const bus = () => ServiceLocator.resolve("game", "EventSystem");
const OPEN = { x: 830, y: 1200 }; // clear ground on 4th St (as in nonlethal.test.js)

// Everyone but `keep` far away and still, so a scene has only the people it is about
function isolate(world, keep) {
  let i = 0;
  for (const e of em(world)) {
    if (keep.includes(e) || e === world.player || !e.getComponent("ActorComponent")) continue;
    at(e, 2250, 100 + (i++ % 12) * 90);
    const move = e.getComponent("MoveComponent");
    if (move) move.frozen = true;
  }
  at(world.player, 2200, 1700);
}
const stand = (e, x, y) => {
  at(e, x, y);
  const mind = e.getComponent("MindComponent");
  if (mind) {
    mind.routine = "stand";
    mind.home = { x, y };
  }
};

test("the dart is silent, harmless, and applies berserk for 60 seconds", () => {
  const world = boot();
  const [victim] = civilians(world);
  isolate(world, [victim]);
  at(world.player, OPEN.x, OPEN.y);
  at(victim, OPEN.x + 60, OPEN.y);
  victim.getComponent("MoveComponent").frozen = true;
  const heard = [];
  bus().on(HeistEvents.NOISE, (ev) => heard.push(ev));
  grantWeapon(world.player, "berserk_dart_gun");
  const aim = world.player.getComponent("AimComponent");
  aim.angle = 0;
  run(world, 0.3);
  const before = health(victim);
  aim.wantsFire = true;
  run(world, 0.1);
  aim.wantsFire = false;
  assert.ok(isBerserk(victim));
  assert.equal(health(victim), before);
  assert.equal(heard.length, 0);
  const s = statusOf(victim, "berserk");
  assert.equal(s.until - s.since, statuses.berserk.seconds);
  assert.equal(statuses.berserk.seconds, 60);
  assert.equal(world.player.getComponent("WeaponHolderComponent").raised, false);
});

test("a second hit resets the clock and does not stack; the player is immune", () => {
  const world = boot();
  const [victim] = civilians(world);
  assert.ok(applyStatus(victim, "berserk", world.player.id));
  run(world, 20);
  const first = statusOf(victim, "berserk");
  assert.ok(applyStatus(victim, "berserk", world.player.id));
  assert.equal(Object.keys(victim.getComponent("StatusComponent").effects).length, 1);
  assert.ok(Math.abs(first.until - (world.clock.now + 60)) < 0.01);
  assert.equal(applyStatus(world.player, "berserk"), false);
});

test("berserk ends after 60 seconds and leaves the mind as it was", () => {
  const world = boot();
  const [victim] = civilians(world);
  isolate(world, [victim]);
  const mind = victim.getComponent("MindComponent");
  const stateBefore = mind.state;
  applyStatus(victim, "berserk");
  run(world, 30);
  assert.equal(mind.state, stateBefore);
  run(world, 31);
  assert.equal(isBerserk(victim), false);
  assert.equal(victim.getComponent("StatusComponent").effects.berserk, undefined);
  assert.equal(victim.getComponent("WeaponHolderComponent").raised, false);
});

test("a berserk civilian beats the nearest person with the blunt instrument, and does not flee", () => {
  const world = boot();
  const [victim, bystander, far] = civilians(world);
  isolate(world, [victim, bystander, far]);
  stand(victim, OPEN.x, OPEN.y);
  stand(bystander, OPEN.x + 90, OPEN.y);
  stand(far, OPEN.x + 300, OPEN.y);
  for (const e of [victim, bystander, far]) e.getComponent("MoveComponent").frozen = false;
  applyStatus(victim, "berserk", world.player.id);
  const hp = health(bystander);
  run(world, 4);
  assert.ok(health(bystander) < hp, "the nearest person is hurt");
  const hit = hp - health(bystander);
  assert.ok(hit >= weapons.berserk_club.damage - 0.01 && weapons.berserk_club.damage > weapons.fists.damage);
  assert.notEqual(victim.getComponent("MindComponent").state, "flee");
  assert.ok(health(victim) === 40, "the berserk one is not the one being hurt (they have not been hit by anyone)");
});

test("a berserk officer shoots with their gun, and a real threat before a closer civilian", () => {
  const world = boot();
  const cop = officers(world)[0];
  const [bystander, brawler] = civilians(world);
  isolate(world, [cop, bystander, brawler]);
  stand(cop, OPEN.x, OPEN.y);
  stand(bystander, OPEN.x + 70, OPEN.y);
  stand(brawler, OPEN.x + 150, OPEN.y);
  for (const e of [cop, bystander, brawler]) e.getComponent("MoveComponent").frozen = false;
  // The brawler has a weapon up: an obvious threat
  grantWeapon(brawler, "pistol");
  brawler.getComponent("WeaponHolderComponent").raised = true;
  brawler.getComponent("WeaponHolderComponent").raisedUntil = 1e9;
  brawler.getComponent("BodyComponent").lastCombatAt = world.clock.now;
  const shots = [];
  bus().on(HeistEvents.SHOT, (ev) => shots.push(ev));
  applyStatus(cop, "berserk", world.player.id);
  run(world, 0.6);
  assert.equal(statusOf(cop, "berserk").targetId, brawler.id);
  run(world, 2);
  assert.ok(shots.some((s) => s.shooterId === cop.id && s.weaponId === "pistol"), "the officer fires their own gun");
  assert.equal(cop.getComponent("WeaponHolderComponent").weaponId, "pistol");
});

test("a berserk officer with only civilians around takes the nearest, and a downed or dead target ends nothing", () => {
  const world = boot();
  const cop = officers(world)[0];
  const [a, b] = civilians(world);
  isolate(world, [cop, a, b]);
  stand(cop, OPEN.x, OPEN.y);
  stand(a, OPEN.x + 160, OPEN.y);
  stand(b, OPEN.x + 90, OPEN.y);
  applyStatus(cop, "berserk");
  run(world, 0.5);
  assert.equal(statusOf(cop, "berserk").targetId, b.id);
  // Out cold: nobody drives them and they are not put back into combat
  assert.ok(knockOut(cop, world.player, "dart"));
  run(world, 1);
  const aim = cop.getComponent("AimComponent");
  assert.equal(aim.wantsFire, false);
  assert.equal(isBerserk(cop), false); // not alive: the status is irrelevant, not acted on
});

test("a berserk officer shoots a colleague, and that is a crime colleagues can act on", () => {
  const world = boot();
  const [cop, colleague] = officers(world);
  const [witness] = civilians(world);
  isolate(world, [cop, colleague, witness]);
  stand(cop, OPEN.x, OPEN.y);
  stand(colleague, OPEN.x + 80, OPEN.y);
  stand(witness, OPEN.x + 400, OPEN.y + 300);
  for (const e of [cop, colleague]) e.getComponent("MoveComponent").frozen = false;
  const crimes = [];
  bus().on(HeistEvents.CRIME, (ev) => crimes.push(ev));
  applyStatus(cop, "berserk", world.player.id);
  run(world, 0.5);
  assert.equal(statusOf(cop, "berserk").targetId, colleague.id);
  run(world, 3);
  assert.ok(health(colleague) < 40 || colleague.getComponent("BodyComponent").dead, "the colleague was hit");
  assert.ok(crimes.some((c) => c.perpetratorId === cop.id && c.victimId === colleague.id));
});

test("colleagues hunt a berserk officer like any suspect, and their shots hit him", () => {
  const world = boot();
  const [cop, victim, responder] = officers(world);
  isolate(world, [cop, victim, responder]);
  stand(cop, OPEN.x, OPEN.y);
  stand(victim, OPEN.x + 80, OPEN.y);
  stand(responder, OPEN.x - 160, OPEN.y);
  for (const e of [cop, victim, responder]) e.getComponent("MoveComponent").frozen = false;
  applyStatus(cop, "berserk", world.player.id);
  run(world, 8);
  const reports = em(world).map((e) => e.getComponent("CrimeReportComponent")).filter((r) => r && r.suspectId === cop.id);
  assert.ok(reports.length, "an incident names the berserk officer as the suspect");
  assert.ok(reports.some((r) => r.dangerous));
  assert.ok(health(cop) < 40 || cop.getComponent("BodyComponent").dead, "a colleague's shots reach him");
});

test("when the berserk suspect dies, their incidents close", () => {
  const world = boot();
  const [cop, victim, responder] = officers(world);
  isolate(world, [cop, victim, responder]);
  stand(cop, OPEN.x, OPEN.y);
  stand(victim, OPEN.x + 80, OPEN.y);
  stand(responder, OPEN.x - 160, OPEN.y);
  for (const e of [cop, victim, responder]) e.getComponent("MoveComponent").frozen = false;
  applyStatus(cop, "berserk", world.player.id);
  const mine = () => em(world).map((e) => e.getComponent("CrimeReportComponent")).filter((r) => r && r.suspectId === cop.id);
  run(world, 4);
  assert.ok(mine().some((r) => r.status === "open"));
  kill(cop, responder);
  run(world, 1);
  assert.ok(mine().length && mine().every((r) => r.status === "closed"));
});

test("after a berserker's spree ends, finding the bodies does not call out everyone", () => {
  const world = boot();
  const cop = officers(world)[0];
  applyStatus(cop, "berserk", world.player.id);
  run(world, 40);
  const reports = em(world).map((e) => e.getComponent("CrimeReportComponent")).filter((r) => r && r.status === "open");
  assert.ok(reports.length, "the aftermath is still looked into");
  const rest = policeConfig.tiers[0].minThreat;
  for (const r of reports) {
    if (r.suspectId) continue;
    assert.ok(threatOf(r) < rest, `${r.id} is not a full call-out`);
  }
  assert.ok(reports.some((r) => isAftermath(r)), "found casualties of a finished frenzy are an aftermath");
});

test("finding a casualty police already know of does not re-date the incident", async () => {
  const { fileReport } = await import("../scripts/system/utils/heist/reports.js");
  const { lastLeadAt } = await import("../scripts/system/utils/heist/incidents.js");
  const world = boot();
  const fact = (t) => ({ type: "body", how: "saw", x: 900, y: 900, t, perpId: null, tags: [], subjectId: "body_a", severity: 0.8 });
  const entity = fileReport({ source: "witness", facts: [fact(world.clock.now)] });
  const r = entity.getComponent("CrimeReportComponent");
  const first = lastLeadAt(r);
  world.clock.now += 60;
  assert.equal(fileReport({ source: "witness", facts: [fact(world.clock.now)] }), entity);
  assert.equal(lastLeadAt(r), first, "a second finder adds no lead");
  assert.equal(r.leads.length, 1);
  world.clock.now += 1;
  fileReport({ source: "witness", facts: [{ ...fact(world.clock.now), subjectId: "body_b", x: 905 }] });
  assert.ok(lastLeadAt(r) > first, "a different casualty is news");
});

test("police dealing with a body replace it with a chalk outline nobody sees, and the aftermath closes", () => {
  const world = boot();
  const cop = officers(world)[0];
  applyStatus(cop, "berserk", world.player.id);
  run(world, 90);
  const chalk = em(world).filter((e) => e.hasComponent("ChalkOutlineComponent"));
  assert.ok(chalk.length, "bodies were marked");
  for (const c of chalk) {
    assert.equal(c.hasComponent("BodyComponent") || c.hasComponent("ActorComponent"), false, "an outline is scenery");
    assert.ok(!world.entityManager.getEntityById(c.getComponent("ChalkOutlineComponent").forId), "the body is gone");
  }
  const reports = em(world).map((e) => e.getComponent("CrimeReportComponent")).filter(Boolean);
  assert.ok(reports.some((r) => Object.keys(r.processed).length));
  assert.equal(reports.filter((r) => r.status === "open" && isAftermath(r)).length, 0, "a finished aftermath is closed");
});

test("a body left by a police killing near the scene is outlined too, and the incident waits for it", () => {
  const world = boot();
  const cop = officers(world)[0];
  const [civ] = civilians(world);
  applyStatus(cop, "berserk", world.player.id);
  run(world, 20);
  const open = em(world).map((e) => e.getComponent("CrimeReportComponent")).find((r) => r && r.status === "open" && r.suspectId === null && Object.keys(r.casualties).length);
  assert.ok(open, "there is a scene");
  // someone shot dead by an officer (lawful, so in no report) a little way from where it is being worked
  const where = Object.keys(open.casualties).map((id) => em(world).find((e) => e.id === id)).filter(Boolean).map((e) => e.getComponent("Position"))[0] ?? open.location;
  const shooter = officers(world).find((o) => isAlive(o) && o !== cop);
  at(civ, where.x + 60, where.y + 40);
  civ.getComponent("MoveComponent").frozen = true;
  kill(civ, shooter);
  run(world, 120);
  assert.ok(em(world).some((e) => e.hasComponent("ChalkOutlineComponent") && e.getComponent("ChalkOutlineComponent").forId === civ.id), "it was outlined");
});

test("people watching a body stop when police replace it with a chalk outline", () => {
  const world = boot();
  const cop = officers(world)[0];
  applyStatus(cop, "berserk", world.player.id);
  let watchedAfterChalk = 0;
  for (let i = 0; i < 30 * 150; i++) {
    world.step(DT);
    const chalked = em(world).filter((e) => e.hasComponent("ChalkOutlineComponent")).map((e) => e.getComponent("ChalkOutlineComponent").forId);
    for (const e of civilians(world)) {
      const g = e.getComponent("MindComponent").gawk;
      if (e.getComponent("MindComponent").state === "gawk" && g && !g.done && chalked.includes(g.subjectId)) watchedAfterChalk++;
    }
  }
  assert.equal(watchedAfterChalk, 0);
});
