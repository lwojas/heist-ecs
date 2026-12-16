// The whole chain, end to end: mechanism -> DisablePowerGroup -> PowerGroup -> lights -> illumination -> vision -> NPC.
// Every mechanism must produce the same downstream result, because none of them can reach the lights.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { weapons } = await import("../scripts/data/heist/Weapons.js");
const { power, PowerReason } = await import("../scripts/data/heist/Power.js");
const { visibility } = await import("../scripts/data/heist/Visibility.js");
const { disablePowerGroup, powerGroup, isPowered } = await import("../scripts/system/utils/heist/power.js");
const { interactionActions } = await import("../scripts/system/utils/heist/interactions.js");
const { spawn } = await import("../scripts/system/utils/heist/world.js");

const DT = 1 / 30;
const GROUP = "jewellers";
const boot = () => createHeistWorld({ headless: true, seed: 7, map: "prototype" });
const illum = (w) => w.systems.lighting.illumination;
const box = (w) => w.entityManager.world.find((e) => e.hasComponent("PowerSwitchComponent"));
const lampsOf = (w) => illum(w).lightsInGroup(GROUP).map((e) => e.getComponent("LightSourceComponent"));
const run = (w, seconds) => {
  for (let i = 0; i < seconds / DT; i++) w.step(DT);
};

// A shopper standing in the middle of the store, with their sight worked out
function shopper(w) {
  const b = w.entityManager.getEntityById(GROUP).getComponent("EstablishmentComponent").bounds;
  const at = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const npc = spawn("npc", { Position: { ...at } });
  w.systems.vision.update();
  return { npc, at, sight: () => npc.getComponent("SightComponent") };
}

function shootBox(w) {
  const at = box(w).getComponent("Position");
  const pp = w.player.getComponent("Position");
  for (let i = 0; i < 12; i++) {
    pp.x = at.x - 80;
    pp.y = at.y;
    w.systems.firearm.trace(w.player, pp.x, pp.y, 0, { ...weapons.pistol, range: 400 }, w.player.getComponent("AimComponent"));
  }
}

// What the world looks like once an outage has taken hold, whatever caused it
function snapshot(w, s) {
  w.step(DT);
  return {
    powered: isPowered(GROUP),
    lit: lampsOf(w).map((l) => l.lit),
    level: +illum(w).levelAt(s.at.x, s.at.y).toFixed(4),
    blind: s.sight().blind,
    streetPowered: isPowered("street"),
  };
}

test("destroying the transformer: lights off, illumination and sight drop, NPC is blinded; then it all comes back", () => {
  const w = boot();
  const s = shopper(w);
  const lit = illum(w).levelAt(s.at.x, s.at.y);
  assert.ok(lit > 0.6);
  assert.equal(s.sight().blind, false);
  assert.ok(lampsOf(w).every((l) => l.lit));
  const multiplier = s.sight().multiplier;

  const was = power.outageSeconds.TRANSFORMER_DESTROYED;
  power.outageSeconds.TRANSFORMER_DESTROYED = 8;
  try {
    shootBox(w);
    run(w, 0.5);
    assert.equal(isPowered(GROUP), false);
    assert.ok(lampsOf(w).every((l) => !l.lit), "every light is off");
    assert.ok(illum(w).levelAt(s.at.x, s.at.y) < 0.05, "illumination collapses");
    assert.equal(s.sight().blind, true, "so does their sight");
    run(w, 1 + visibility.blindness.startleTime);
    assert.equal(s.sight().status, "blinded", "the NPC reacts");
    assert.ok(s.sight().multiplier < multiplier);

    run(w, 8);
    assert.equal(isPowered(GROUP), true, "the timer restores power");
    assert.ok(lampsOf(w).every((l) => l.lit));
    assert.ok(illum(w).levelAt(s.at.x, s.at.y) > 0.6);
    run(w, visibility.blindness.recoverDelay + 0.5);
    assert.equal(s.sight().blind, false);
    assert.equal(s.sight().status, "normal", "the NPC recovers");
  } finally {
    power.outageSeconds.TRANSFORMER_DESTROYED = was;
  }
});

test("every mechanism leaves the same world behind: only the recorded reason differs", () => {
  const mechanisms = {
    "transformer destroyed": [PowerReason.TRANSFORMER_DESTROYED, (w) => shootBox(w)],
    "dev switch (hold E)": [PowerReason.DEV_SWITCH, (w) => interactionActions.toggle_power(w.player, box(w))],
    "electrical tool": [PowerReason.MANUAL_TOOL, (w) => disablePowerGroup(GROUP, 30, PowerReason.MANUAL_TOOL, "tool")],
    "hack": [PowerReason.HACKED, (w) => disablePowerGroup(GROUP, 30, PowerReason.HACKED, "hack")],
    "script": [PowerReason.SCRIPTED, (w) => disablePowerGroup(GROUP, 30, PowerReason.SCRIPTED)],
  };
  const results = {};
  for (const [name, [reason, act]] of Object.entries(mechanisms)) {
    const w = boot();
    const s = shopper(w);
    act(w);
    assert.equal(powerGroup(GROUP).reason, reason, name);
    results[name] = snapshot(w, s);
  }
  const [first, ...rest] = Object.entries(results);
  assert.equal(first[1].powered, false);
  assert.ok(first[1].lit.length > 0 && first[1].lit.every((l) => !l), "all lights off");
  assert.equal(first[1].blind, true);
  assert.equal(first[1].streetPowered, true, "the street is untouched");
  for (const [name, r] of rest) assert.deepEqual(r, first[1], `${name} matches ${first[0]}`);
});

test("independent light state survives an outage: a destroyed light stays out, a hand-switched one stays off", () => {
  const w = boot();
  const s = shopper(w);
  const [broken, switched, ...rest] = illum(w).lightsInGroup(GROUP);
  assert.ok(rest.length >= 1);
  illum(w).destroy(broken);
  illum(w).setEnabled(switched, false);
  const before = illum(w).levelAt(s.at.x, s.at.y);

  disablePowerGroup(GROUP, 5, PowerReason.HACKED);
  run(w, 1);
  assert.ok(lampsOf(w).every((l) => !l.lit));
  run(w, 5);
  assert.equal(isPowered(GROUP), true);
  assert.equal(broken.getComponent("LightSourceComponent").lit, false, "destroyed: still out");
  assert.equal(broken.getComponent("LightSourceComponent").destroyed, true);
  assert.equal(switched.getComponent("LightSourceComponent").lit, false, "switched off by hand: still off");
  assert.equal(switched.getComponent("LightSourceComponent").enabled, false, "the outage never rewrote its own setting");
  assert.ok(rest.every((e) => e.getComponent("LightSourceComponent").lit), "the rest return");
  assert.ok(Math.abs(illum(w).levelAt(s.at.x, s.at.y) - before) < 1e-6 || illum(w).levelAt(s.at.x, s.at.y) <= before);
});

test("an outage overlapping a wrecked transformer: the longer one wins and power returns once", () => {
  const w = boot();
  const changes = [];
  const real = illum(w).setGroupPower.bind(illum(w));
  illum(w).setGroupPower = (g, on) => (changes.push([g, on]), real(g, on));
  const was = power.outageSeconds.TRANSFORMER_DESTROYED;
  power.outageSeconds.TRANSFORMER_DESTROYED = 4;
  try {
    shootBox(w);
    disablePowerGroup(GROUP, 10, PowerReason.HACKED);
    run(w, 6);
    assert.equal(isPowered(GROUP), false, "the transformer's outage ended but the hack's has not");
    run(w, 5);
    assert.equal(isPowered(GROUP), true);
    assert.equal(box(w).getComponent("PowerSwitchComponent").destroyed, false, "the box is reset with the power");
    assert.equal(changes.filter(([g, on]) => g === GROUP && on).length, 1, "one restore, however many outages overlapped");
  } finally {
    power.outageSeconds.TRANSFORMER_DESTROYED = was;
  }
});

test("architecture guard: only PowerSystem sets a group's power, and no mechanism touches individual lights", () => {
  const files = [];
  const walk = (dir) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith(".js") && !p.includes("phaser")) files.push(p);
    }
  };
  walk(fileURLToPath(new URL("../scripts", import.meta.url)));
  const calls = (re) => files.filter((f) => re.test(readFileSync(f, "utf8"))).map((f) => f.split("/scripts/")[1]);
  assert.deepEqual(calls(/\.setGroupPower\(/), ["system/heist/PowerSystem.js"], "PowerSystem is the only caller");
  const mechanisms = ["system/utils/heist/interactions.js", "system/utils/heist/power.js"];
  assert.deepEqual(calls(/\.(setEnabled|destroy)\(/).filter((f) => mechanisms.includes(f)), [], "power mechanisms never switch lights");
});
