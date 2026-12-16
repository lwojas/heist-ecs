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
const { grantItem, equip } = await import("../scripts/system/utils/heist/equipment.js");
const { registerHack } = await import("../scripts/system/utils/heist/hacks.js");
const { isPowered, powerGroup } = await import("../scripts/system/utils/heist/power.js");
const { spawn } = await import("../scripts/system/utils/heist/world.js");
const { visibility } = await import("../scripts/data/heist/Visibility.js");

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

// Fills the player's tool hand and records what the world hears of it
function arm(w) {
  grantItem(w.player, "hacking_tool");
  equip(w.player, "hacking_tool");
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

// Stands the player somewhere with a clear line to the target, and points the cursor at it
function aimAt(w, target) {
  const t = pos(target);
  for (const [dx, dy] of [[-60, 0], [60, 0], [0, -60], [0, 60], [-40, 40], [40, -40]]) {
    if (w.nav.lineClear(t.x + dx, t.y + dy, t.x, t.y) && !w.nav.circleBlocked(t.x + dx, t.y + dy, 8)) {
      Object.assign(pos(w.player), { x: t.x + dx, y: t.y + dy });
      break;
    }
  }
  Object.assign(hackerOf(w), { aimX: t.x, aimY: t.y });
  w.systems.hacking.update();
}
const use = (w, i) => {
  hackerOf(w).use = i;
  w.systems.hacking.update();
};
const names = (w) => hackerOf(w).options.map((o) => o.name);

test("without the tool nothing is targeted, even aimed at a transformer in range", () => {
  const w = boot();
  grantItem(w.player, "hacking_tool"); // owned, not worn
  aimAt(w, box(w));
  assert.equal(hackerOf(w).targetId, null);
  assert.deepEqual(hackerOf(w).options, []);
  use(w, 0);
  assert.equal(isPowered(GROUP), true);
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

  const [opt] = hackerOf(w).options;
  assert.equal(opt.available, false);
  assert.match(opt.reason, /^COOLDOWN \d+s$/);
  aimAt(w, box(w));
  hackerOf(w).cooldowns = {};
  w.systems.hacking.update();
  assert.equal(hackerOf(w).options[0].available, false);
  assert.equal(hackerOf(w).options[0].reason, "POWER DISABLED", "already in the desired state");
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
  w.systems.hacking.update();
  assert.equal(hackerOf(w).targetId, null);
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
  assert.equal(body.dead, true, "dies through the ordinary death path");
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
  assert.equal(alive(a), false);

  aimAt(w, b);
  const [opt] = hackerOf(w).options;
  assert.equal(opt.available, false);
  assert.equal(opt.reason, `COOLDOWN ${hacking.hacks.overload_phone.cooldown}s`);
  use(w, 0);
  assert.equal(alive(b), true, "refused while cooling down, and a refusal costs nothing");

  w.clock.now += hacking.hacks.overload_phone.cooldown - 1;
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
  use(w, 0);
  assert.equal(calls.length, 1);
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
  assert.equal(alive(victim), false);
  run(w, 3 + visibility.blindness.startleTime);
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
