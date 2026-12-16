// The hacking tool: contextual targeting, target-supplied hacks, per-hack cooldowns, and the two first hacks.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { ServiceLocator } = await import("../scripts/services/ServiceLocator.js");
const { HeistEvents } = await import("../scripts/data/heist/HeistEvents.js");
const { hacking } = await import("../scripts/data/heist/Hacking.js");
const { PowerReason, power } = await import("../scripts/data/heist/Power.js");
const { grantItem } = await import("../scripts/system/utils/heist/equipment.js");
const { panelLayout } = await import("../scripts/system/utils/heist/hackPanel.js");
const { registerHack, hackDef: hackDefOf } = await import("../scripts/system/utils/heist/hacks.js");
const { isPowered, powerGroup } = await import("../scripts/system/utils/heist/power.js");
const { spawn } = await import("../scripts/system/utils/heist/world.js");
const { visibility } = await import("../scripts/data/heist/Visibility.js");
const { kill } = await import("../scripts/system/utils/heist/combat.js");

const DT = 1 / 30;
const GROUP = "jewellers";
const boot = () => createHeistWorld({ headless: true, seed: 7, map: "prototype" });
const run = (w, s) => {
  for (let i = 0; i < s / DT; i++) w.step(DT);
};
const box = (w) => w.entityManager.world.find((e) => e.hasComponent("PowerSwitchComponent"));
const hackerOf = (w) => w.player.getComponent("HackerComponent");
const pos = (e) => e.getComponent("Position");
const alive = (e) => !e.getComponent("BodyComponent").dead;
const phoneNpcs = (w) => w.entityManager.world.filter((e) => e.getComponent("ActorComponent")?.phone && e.hasComponent("HackableComponent") && alive(e));

// Gives the player the tool (owned, not selected from anything) and records what the world hears of it
function arm(w) {
  grantItem(w.player, "hacking_tool");
  const seen = { CRIME: [], NOISE: [], SHOT: [], HIT: [], KILLED: [], HACK: [] };
  const bus = ServiceLocator.resolve("game", "EventSystem");
  bus.on(HeistEvents.CRIME, (e) => seen.CRIME.push(e));
  bus.on(HeistEvents.NOISE, (e) => seen.NOISE.push(e));
  bus.on(HeistEvents.SHOT, (e) => seen.SHOT.push(e));
  bus.on(HeistEvents.HIT, (e) => seen.HIT.push(e));
  bus.on(HeistEvents.KILLED, (e) => seen.KILLED.push(e));
  bus.on(HeistEvents.HACK_PERFORMED, (e) => seen.HACK.push(e));
  return seen;
}

// What the input system does, minus Phaser: raw requests in, HackingSystem turns them into Hack Mode
const press = (w, field) => {
  hackerOf(w)[field] = true;
  w.systems.hacking.update();
};
const enter = (w) => press(w, "wantsToggle");
const cursor = (w, x, y) => {
  Object.assign(hackerOf(w), { aimX: x, aimY: y });
  w.systems.hacking.update();
};
const click = (w) => {
  hackerOf(w).pointerDown = true;
  w.systems.hacking.update();
  hackerOf(w).pointerDown = false;
  w.systems.hacking.update();
};

// Stands the player somewhere with a clear line to the target, in Hack Mode, with the cursor on it
function aimAt(w, target) {
  const t = pos(target);
  for (const [dx, dy] of [[-60, 0], [60, 0], [0, -60], [0, 60], [-40, 40], [40, -40]]) {
    if (w.nav.lineClear(t.x + dx, t.y + dy, t.x, t.y) && !w.nav.circleBlocked(t.x + dx, t.y + dy, 8)) {
      Object.assign(pos(w.player), { x: t.x + dx, y: t.y + dy });
      break;
    }
  }
  if (!hackerOf(w).active) enter(w);
  cursor(w, t.x, t.y);
}

// Click the nth hack in the list beside the target the cursor is on
function use(w, i) {
  const h = hackerOf(w);
  if (!h.options.length) return click(w);
  const at = pos(w.entityManager.getEntityById(h.targetId));
  const row = panelLayout(at, h.options.length).rows[i];
  cursor(w, row.x + row.w / 2, row.y + row.h / 2);
  click(w);
}
// long enough for a phone overload to finish them
const fry = (w) => run(w, hacking.hacks.overload_phone.fryTime + 0.2);
const names = (w) => hackerOf(w).options.map((o) => o.name);

test("without the tool H does nothing; with it, H enters Hack Mode and H again leaves", () => {
  const w = boot();
  enter(w);
  assert.equal(hackerOf(w).active, false, "no tool, no mode");
  assert.equal(w.clock.scale, 1);
  grantItem(w.player, "hacking_tool");
  enter(w);
  assert.equal(hackerOf(w).active, true);
  enter(w);
  assert.equal(hackerOf(w).active, false);
});

test("a transformer offers Disable Power; using it disables the group through the power system", () => {
  const w = boot();
  const seen = arm(w);
  aimAt(w, box(w));
  assert.equal(hackerOf(w).targetId, box(w).id);
  assert.deepEqual(names(w), ["Disable Power"]);
  assert.equal(hackerOf(w).options[0].available, true);
  assert.equal(hackerOf(w).options[0].description, "Cut power to connected buildings");

  use(w, 0);
  const p = powerGroup(GROUP);
  assert.equal(p.enabled, false);
  assert.equal(p.reason, PowerReason.HACKED);
  assert.equal(p.sourceId, w.player.id);
  assert.equal(p.disabledUntil, w.clock.now + power.outageSeconds.HACKED, "outage length from configuration");
  assert.equal(box(w).getComponent("PowerSwitchComponent").destroyed, false, "a hack does not wreck the box");
  assert.equal(seen.HACK.length, 1);
  assert.deepEqual([seen.CRIME, seen.NOISE, seen.SHOT, seen.HIT].map((a) => a.length), [0, 0, 0, 0], "silent, and no crime");

  assert.equal(hackerOf(w).active, false, "using a hack ends Hack Mode");
  aimAt(w, box(w));
  const [opt] = hackerOf(w).options;
  assert.equal(opt.available, false);
  assert.match(opt.reason, /^COOLDOWN \d+s$/);
  hackerOf(w).cooldowns = {};
  cursor(w, pos(box(w)).x, pos(box(w)).y);
  assert.equal(hackerOf(w).options[0].available, false);
  assert.equal(hackerOf(w).options[0].reason, "POWER DISABLED", "already in the desired state");
  press(w, "wantsCancel");
  run(w, power.outageSeconds.HACKED + 1);
  aimAt(w, box(w));
  assert.equal(isPowered(GROUP), true);
  assert.equal(hackerOf(w).options[0].available, true, "restored: it can be used again");
});

test("the range limit: a transformer too far away is not a target", () => {
  const w = boot();
  arm(w);
  aimAt(w, box(w));
  assert.equal(hackerOf(w).targetId, box(w).id);
  pos(w.player).x += hacking.range + 80;
  cursor(w, pos(box(w)).x, pos(box(w)).y);
  assert.equal(hackerOf(w).targetId, null);
  assert.deepEqual(hackerOf(w).candidates, []);
});

test("a phone carrier offers Overload Phone; using it kills them without blame, sound or evidence of the player", () => {
  const w = boot();
  const seen = arm(w);
  const npc = phoneNpcs(w)[0];
  aimAt(w, npc);
  assert.equal(hackerOf(w).targetId, npc.id);
  assert.deepEqual(names(w), ["Overload Phone"]);
  assert.equal(hackerOf(w).options[0].description, "Kill target remotely");

  use(w, 0);
  const body = npc.getComponent("BodyComponent");
  assert.equal(body.dead, false, "not at once: the phone cooks them first");
  assert.equal(seen.KILLED.length, 0);
  fry(w);
  assert.equal(body.dead, true, "then they die through the ordinary death path");
  assert.equal(npc.getComponent("MindComponent").state, "dead");
  assert.equal(body.killerFaction, null, "nobody killed them");
  assert.equal(seen.KILLED.length, 1);
  assert.equal(seen.KILLED[0].shooterId, null);
  assert.deepEqual([seen.CRIME, seen.NOISE, seen.SHOT, seen.HIT].map((a) => a.length), [0, 0, 0, 0], "no crime, noise, shot or hit");
  assert.equal(seen.HACK[0].hackId, "overload_phone");
  const off = w.player.getComponent("OffenderComponent");
  assert.equal(off.heat, 0);
  assert.equal(off.offences.length, 0);
  assert.equal(off.kills, 0);
  assert.equal(w.player.getComponent("WantedComponent").standing, "clear");
});

test("the body is found like any other, and finding it does not name the player", () => {
  const w = boot();
  arm(w);
  const npc = phoneNpcs(w)[0];
  aimAt(w, npc);
  use(w, 0);
  const at = pos(npc);
  // a passer-by who comes upon it, facing it
  const finder = spawn("npc", { Position: { x: at.x + 70, y: at.y }, MoveComponent: { facing: Math.PI } });
  finder.getComponent("MoveComponent").facing = Math.PI;
  Object.assign(pos(w.player), { x: at.x - 400, y: at.y - 400 }); // the hacker is long gone from view
  run(w, 6);
  const facts = finder.getComponent("KnowledgeComponent").facts.filter((f) => f.type === "body" && f.subjectId === npc.id);
  assert.ok(facts.length > 0, "a witness finds the body");
  assert.ok(facts.every((f) => f.perpId === null), "and learns of no culprit");
  run(w, 40);
  const reports = w.entityManager.world.filter((e) => e.hasComponent("CrimeReportComponent")).map((e) => e.getComponent("CrimeReportComponent"));
  assert.ok(reports.every((r) => r.suspectId !== w.player.id), "no investigation names the player");
  assert.equal(w.player.getComponent("OffenderComponent").heat, 0);
  assert.notEqual(w.player.getComponent("WantedComponent").standing, "identified");
});

test("someone without a phone is not offered Overload Phone", () => {
  const w = boot();
  arm(w);
  const guard = w.entityManager.world.find((e) => e.getComponent("ActorComponent")?.role === "guard");
  assert.equal(guard.getComponent("ActorComponent").phone, false);
  aimAt(w, guard);
  assert.deepEqual(hackerOf(w).options, []);
  use(w, 0);
  assert.equal(alive(guard), true);
  // a carrier who has lost their phone is not applicable either
  const npc = phoneNpcs(w)[0];
  npc.getComponent("ActorComponent").phone = false;
  aimAt(w, npc);
  assert.deepEqual(hackerOf(w).options, []);
});

test("overload has its own cooldown: unavailable with the time left, ready again once it expires; power hacking is unaffected", () => {
  const w = boot();
  arm(w);
  const [a, b] = phoneNpcs(w);
  Object.assign(pos(b), { x: pos(a).x + 18, y: pos(a).y }); // side by side
  aimAt(w, a);
  use(w, 0);
  assert.notEqual(a.getComponent("BodyComponent").overloadUntil, null, "a starts cooking");

  aimAt(w, b);
  const [opt] = hackerOf(w).options;
  assert.equal(opt.available, false);
  assert.equal(opt.reason, `COOLDOWN ${hacking.hacks.overload_phone.cooldown}s`);
  use(w, 0);
  assert.equal(alive(b), true, "refused while cooling down, and a refusal costs nothing");

  w.clock.now += hacking.hacks.overload_phone.cooldown - 1;
  w.systems.overload.update();
  assert.equal(alive(a), false, "and has died by now");
  aimAt(w, b);
  assert.equal(hackerOf(w).options[0].available, false);
  w.clock.now += 2;
  aimAt(w, b);
  assert.equal(hackerOf(w).options[0].available, true);

  aimAt(w, box(w));
  assert.equal(hackerOf(w).options[0].available, true, "other hacks are not locked out");
  use(w, 0);
  assert.equal(isPowered(GROUP), false);
});

test("anything that is not hackable shows no options", () => {
  const w = boot();
  arm(w);
  const crate = w.entityManager.world.find((e) => e.hasComponent("ItemCrateComponent"));
  aimAt(w, crate);
  assert.equal(hackerOf(w).targetId, null);
  assert.deepEqual(hackerOf(w).options, []);
  aimAt(w, w.entityManager.world.find((e) => e.getComponent("LightSourceComponent")?.kind === "streetlamp"));
  assert.deepEqual(hackerOf(w).options, []);
});

test("a new hack needs only a registration and an id on its targets: the tool itself is untouched", () => {
  const w = boot();
  arm(w);
  const calls = [];
  registerHack({
    id: "test_ping",
    name: "Ping",
    description: "Does nothing",
    cooldown: 5,
    isAvailable: () => null,
    execute: (target, ctx) => (calls.push([target.id, ctx.hacker.id]), true),
  });
  const pole = spawn("npc", { Position: { x: pos(w.player).x + 30, y: pos(w.player).y }, HackableComponent: { hacks: ["test_ping", "no_such_hack"], label: "POLE" } });
  aimAt(w, pole);
  assert.deepEqual(names(w), ["Ping"], "an id nobody registered is ignored");
  use(w, 0);
  assert.deepEqual(calls, [[pole.id, w.player.id]]);
  assert.equal(hackerOf(w).cooldowns.test_ping, w.clock.now + 5, "cooldown default comes from the hack's definition");
  aimAt(w, pole);
  use(w, 0);
  assert.equal(calls.length, 1, "still cooling down");
});

test("integration: both hacks together with lighting, vision, police and NPC behaviour running", () => {
  const w = boot();
  const seen = arm(w);
  const b = w.entityManager.getEntityById(GROUP).getComponent("EstablishmentComponent").bounds;
  const shopper = spawn("npc", { Position: { x: b.x + b.w / 2, y: b.y + b.h / 2 } });
  w.systems.vision.update();
  assert.equal(shopper.getComponent("SightComponent").blind, false);

  aimAt(w, box(w));
  use(w, 0);
  const victim = phoneNpcs(w).find((n) => n !== shopper && n.id !== shopper.id);
  aimAt(w, victim);
  use(w, 0);
  run(w, 3 + visibility.blindness.startleTime);
  assert.equal(alive(victim), false);
  assert.equal(isPowered(GROUP), false);
  assert.equal(shopper.getComponent("SightComponent").blind, true, "the blackout blinds the shop");
  run(w, 60);
  assert.equal(isPowered(GROUP), true, "and ends by itself");
  const off = w.player.getComponent("OffenderComponent");
  assert.equal(off.heat, 0, "two hacks, nothing on the player");
  assert.deepEqual([seen.CRIME, seen.SHOT].map((a) => a.length), [0, 0]);
  assert.equal(seen.NOISE.filter((n) => n.sourceId === w.player.id).length, 0, "nothing the player did made a sound");
  assert.equal(seen.HACK.length, 2);
});

test("Hack Mode slows time by the configured amount, and returns it on every way out", () => {
  const w = boot();
  arm(w);
  enter(w);
  assert.equal(w.clock.scale, hacking.timeScale);
  w.step(DT);
  assert.ok(Math.abs(w.clock.dt - DT * hacking.timeScale) < 1e-9, "the simulation really runs slower");
  enter(w);
  assert.equal(w.clock.scale, 1, "H again");
  enter(w);
  press(w, "wantsCancel");
  assert.equal(w.clock.scale, 1, "Escape or the secondary button");
  aimAt(w, box(w));
  use(w, 0);
  assert.equal(w.clock.scale, 1, "using a hack");
  assert.equal(hackerOf(w).active, false);
});

test("Hack Mode keeps the weapon quiet: the button is the mode's, and a click that ends it never fires", () => {
  const w = boot();
  arm(w);
  const aim = w.player.getComponent("AimComponent");
  const holder = w.player.getComponent("WeaponHolderComponent");
  const fire = () => Object.assign(aim, { wantsFire: true, wantsMelee: true }) && Object.assign(holder, { raised: true });
  const quiet = () => aim.wantsFire === false && aim.wantsMelee === false && holder.raised === false;

  enter(w);
  fire();
  w.systems.hacking.update();
  assert.ok(quiet(), "in the mode the weapon does not fire");

  // the click on a hack, still held when the mode ends
  aimAt(w, box(w));
  const row = panelLayout(pos(box(w)), 1).rows[0];
  cursor(w, row.x + row.w / 2, row.y + row.h / 2);
  hackerOf(w).pointerDown = true;
  w.systems.hacking.update();
  assert.equal(hackerOf(w).active, false, "that click used the hack and ended the mode");
  fire();
  w.systems.hacking.update();
  assert.ok(quiet(), "but it is still down, so it does not fire the weapon");
  hackerOf(w).pointerDown = false;
  w.systems.hacking.update();
  fire();
  w.systems.hacking.update();
  assert.ok(!quiet(), "released: the weapon is the player's again");
  assert.equal(aim.wantsFire, true);
});

test("a button already held when the mode starts is not a click", () => {
  const w = boot();
  arm(w);
  const npc = phoneNpcs(w)[0];
  hackerOf(w).pointerDown = true; // firing as H is pressed
  w.systems.hacking.update();
  aimAt(w, npc);
  const row = panelLayout(pos(npc), 1).rows[0];
  cursor(w, row.x + row.w / 2, row.y + row.h / 2);
  assert.equal(hackerOf(w).active, true);
  assert.equal(alive(npc), true, "nothing was used");
  hackerOf(w).pointerDown = false;
  w.systems.hacking.update();
  click(w);
  fry(w);
  assert.equal(alive(npc), false, "a real press then does");
});

test("Hack Mode marks everything hackable in range, and only that, and the cursor picks the nearest", () => {
  const w = boot();
  arm(w);
  const [a, b] = phoneNpcs(w);
  Object.assign(pos(b), { x: pos(a).x + 30, y: pos(a).y });
  aimAt(w, a);
  const ids = hackerOf(w).candidates.map((c) => c.id);
  assert.ok(ids.includes(a.id) && ids.includes(b.id));
  assert.ok(!ids.includes(w.entityManager.world.find((e) => e.hasComponent("ItemCrateComponent")).id), "an ordinary object is not marked");
  assert.ok(ids.every((id) => w.entityManager.getEntityById(id).hasComponent("HackableComponent")));
  assert.equal(hackerOf(w).targetId, a.id);
  cursor(w, pos(b).x + 5, pos(b).y);
  assert.equal(hackerOf(w).targetId, b.id, "two close together: whichever the cursor is nearer");
});

test("a target with one hack is used by clicking it; one with several shows a list and waits for a choice", () => {
  const w = boot();
  arm(w);
  const calls = [];
  for (const id of ["multi_a", "multi_b"]) registerHack({ id, name: id, description: id, cooldown: 1, execute: () => (calls.push(id), true) });
  const cam = spawn("npc", { Position: { x: pos(w.player).x + 40, y: pos(w.player).y }, HackableComponent: { hacks: ["multi_a", "multi_b"], label: "CAMERA" } });
  aimAt(w, cam);
  assert.deepEqual(names(w), ["multi_a", "multi_b"]);
  click(w);
  assert.deepEqual(calls, [], "clicking the target itself does not guess");
  assert.equal(hackerOf(w).active, true);
  use(w, 1);
  assert.deepEqual(calls, ["multi_b"]);
  assert.equal(hackerOf(w).active, false);
});

test("clicking a single hack on its target uses it", () => {
  const w = boot();
  arm(w);
  aimAt(w, box(w));
  assert.equal(hackerOf(w).hoverOption, 0);
  click(w);
  assert.equal(powerGroup(GROUP).enabled, false);
  assert.equal(hackerOf(w).active, false);
});

test("an unavailable hack shows why, cannot be used, and keeps the mode open", () => {
  const w = boot();
  arm(w);
  const [a, b] = phoneNpcs(w);
  Object.assign(pos(b), { x: pos(a).x + 18, y: pos(a).y });
  aimAt(w, a);
  use(w, 0);
  aimAt(w, b);
  assert.match(hackerOf(w).options[0].reason, /^COOLDOWN \d+s$/);
  use(w, 0);
  assert.equal(hackerOf(w).active, true, "the mode stays so another target can be tried");
  assert.equal(hackerOf(w).feedback, hackerOf(w).options[0].reason);
  assert.equal(alive(b), true);
  // a hack on cooldown does not disable the mode for the rest
  aimAt(w, box(w));
  assert.equal(hackerOf(w).options[0].available, true);
});

test("movement is untouched in Hack Mode, and it cannot be started in a car or while dead", () => {
  const w = boot();
  arm(w);
  const move = w.player.getComponent("MoveComponent");
  move.intentX = 1;
  enter(w);
  w.systems.hacking.update();
  assert.equal(move.intentX, 1, "still moving");
  enter(w);
  w.player.getComponent("PlayerComponent").inVehicle = "car";
  enter(w);
  assert.equal(hackerOf(w).active, false);
  w.player.getComponent("PlayerComponent").inVehicle = null;
  enter(w);
  assert.equal(hackerOf(w).active, true);
  w.player.getComponent("BodyComponent").dead = true;
  w.systems.hacking.update();
  assert.equal(hackerOf(w).active, false, "dying leaves the mode");
  assert.equal(w.clock.scale, 1);
});

test("Hack Mode and precision mode are exclusive, and precision cannot slow time under it", () => {
  const w = boot();
  arm(w);
  const prec = w.player.getComponent("PrecisionComponent");
  prec.active = true;
  enter(w);
  assert.equal(prec.active, false);
  assert.equal(w.clock.scale, hacking.timeScale);
});

test("the action list is wide and tall enough for what it shows", () => {
  const row = panelLayout({ x: 0, y: 0 }, 1).rows[0];
  const chars = { name: 7.2, small: 5.4 }; // monospace: 12px and 9px text
  const reasons = ["COOLDOWN 120s", "NO LINE OF SIGHT", "POWER DISABLED", "WRECKED"];
  for (const id of ["disable_power", "overload_phone"]) {
    const def = hackDefOf(id);
    assert.ok(def.name.length * chars.name + 12 <= row.w, `${id} name fits`);
    assert.ok(def.description.length * chars.small + 12 <= row.w, `${id} description fits`);
  }
  for (const r of reasons) assert.ok(r.length * chars.small + 12 <= row.w, `${r} fits`);
  // 12px and 9px text boxes at ~1.3x, plus the outline, with some air above and below
  assert.ok(row.h >= (12 + 9) * 1.3 + 6 + 12, "two lines of text fit in a row with room round them");
});

test("the phone overload cooks first: they stay put, can be neither hacked again nor armed, then die unattributed", () => {
  const w = boot();
  const seen = arm(w);
  const npc = phoneNpcs(w)[0];
  const move = npc.getComponent("MoveComponent");
  aimAt(w, npc);
  use(w, 0);
  const body = npc.getComponent("BodyComponent");
  assert.equal(body.overloadUntil, w.clock.now + hacking.hacks.overload_phone.fryTime, "for the configured time");
  move.intentX = 1;
  npc.getComponent("AimComponent").wantsFire = true;
  w.systems.overload.update();
  assert.equal(move.intentX, 0, "stopped where they stand");
  assert.equal(npc.getComponent("AimComponent").wantsFire, false);
  assert.equal(alive(npc), true);
  aimAt(w, npc);
  assert.deepEqual(hackerOf(w).options, [], "nothing more to do to someone already cooking");
  press(w, "wantsCancel"); // back to normal speed
  run(w, hacking.hacks.overload_phone.fryTime / 2);
  assert.equal(alive(npc), true, "still cooking halfway");
  fry(w);
  assert.equal(body.dead, true);
  assert.equal(body.overloadUntil, null);
  assert.equal(seen.KILLED.length, 1);
  assert.equal(seen.KILLED[0].shooterId, null);
  assert.deepEqual([seen.CRIME, seen.SHOT, seen.HIT].map((a) => a.length), [0, 0, 0]);
  const at = pos(npc);
  const mine = seen.NOISE.filter((n) => n.sourceId === w.player.id || Math.hypot(n.x - at.x, n.y - at.y) < 60);
  assert.deepEqual(mine, [], "no sound from the player or from the victim (a car crash across town is not ours)");
});

test("if something else kills them mid-overload the overload simply ends, and nobody is killed twice", () => {
  const w = boot();
  const seen = arm(w);
  const npc = phoneNpcs(w)[0];
  aimAt(w, npc);
  use(w, 0);
  kill(npc, null);
  fry(w);
  assert.equal(npc.getComponent("BodyComponent").overloadUntil, null);
  assert.equal(seen.KILLED.length, 1);
});

test("the fried frame exists for every role, in both crackle variants, and the pose key matches what the sprites ask for", async () => {
  const { roleColors } = await import("../scripts/data/heist/VisualStyle.js");
  // no canvas in Node: a context that takes any call is enough to prove the painting does not throw
  const sink = () => new Proxy(function () {}, { get: (_, k) => (k === "addColorStop" ? () => {} : sink()), apply: () => sink(), set: () => true });
  const keys = [];
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => sink() }) };
  globalThis.game.cache = { addImage: (key) => keys.push(key) };
  try {
    const { registerCharacters, pawnKey } = await import("../scripts/system/utils/heist/characterArt.js");
    registerCharacters();
    for (const role of Object.keys(roleColors)) {
      for (const step of [0, 1]) assert.ok(keys.includes(pawnKey(`pawn_${role}`, "fried", step)), `${role} fried ${step}`);
    }
    assert.equal(pawnKey("pawn_customer", "fried", 0), "pawn_customer_fried");
    assert.equal(pawnKey("pawn_customer", "fried", 1), "pawn_customer_fried_a");
  } finally {
    delete globalThis.document;
    delete globalThis.game.cache;
  }
});

test("architecture guard: hacks and the tool never touch lights, power state or health directly", () => {
  const dir = fileURLToPath(new URL("../scripts/", import.meta.url));
  const files = ["system/utils/heist/hackActions.js", "system/utils/heist/hacks.js", "system/heist/HackingSystem.js"];
  const forbidden = [/setGroupPower|setEnabled|Illumination|LightSourceComponent|PowerGroupComponent|disablePowerGroup/, /\.health\b/, /applyDamage|\bkill\(/, /HeistEvents\.(NOISE|CRIME|SHOT)/];
  for (const f of files) {
    const src = readFileSync(dir + f, "utf8");
    for (const re of forbidden) assert.doesNotMatch(src.replace(/\/\/.*$/gm, ""), re, `${f} must not reference ${re}`);
  }
  // the tool does not know what any hack is
  assert.doesNotMatch(readFileSync(dir + "system/heist/HackingSystem.js", "utf8").replace(/\/\/.*$/gm, ""), /disable_power|overload_phone|PowerSwitch|phone/);
});
