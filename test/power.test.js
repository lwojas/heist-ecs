// Power groups: the state of the electrical supply, driven only by DISABLE_POWER / RESTORE_POWER events.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { PowerReason } = await import("../scripts/data/heist/Power.js");
const { disablePowerGroup, restorePowerGroup, powerGroup, isPowered } = await import("../scripts/system/utils/heist/power.js");

const DT = 1 / 30;
const boot = () => createHeistWorld({ headless: true, seed: 7, map: "prototype" });
const light = (w) => w.systems.lighting.illumination;
const bounds = (w, id) => w.entityManager.getEntityById(id).getComponent("EstablishmentComponent").bounds;
const centre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const run = (w, seconds) => {
  for (let i = 0; i < seconds / DT; i++) w.step(DT);
};

test("every light group has a power group entity, powered to begin with", () => {
  const w = boot();
  for (const g of ["street", "jewellers"]) {
    assert.equal(powerGroup(g).enabled, true, g);
    assert.equal(powerGroup(g).reason, null);
  }
});

test("disabling a group darkens its lights and records why; the lighting is not asked directly", () => {
  const w = boot();
  const inside = centre(bounds(w, "jewellers"));
  assert.ok(light(w).levelAt(inside.x, inside.y) > 0.6);
  disablePowerGroup("jewellers", 30, PowerReason.HACKED, "someone");
  const p = powerGroup("jewellers");
  assert.equal(p.enabled, false);
  assert.equal(p.reason, PowerReason.HACKED);
  assert.equal(p.sourceId, "someone");
  assert.equal(p.disabledUntil, w.clock.now + 30);
  assert.equal(isPowered("jewellers"), false);
  assert.ok(light(w).levelAt(inside.x, inside.y) < 0.05);
});

test("a timed outage ends by itself and the lights come back", () => {
  const w = boot();
  const inside = centre(bounds(w, "jewellers"));
  disablePowerGroup("jewellers", 5, PowerReason.SCRIPTED);
  run(w, 4);
  assert.equal(isPowered("jewellers"), false);
  run(w, 1.5);
  assert.equal(isPowered("jewellers"), true);
  assert.equal(powerGroup("jewellers").reason, null);
  assert.equal(powerGroup("jewellers").disabledUntil, null);
  assert.ok(light(w).levelAt(inside.x, inside.y) > 0.6);
});

test("an outage with no duration lasts until restored", () => {
  const w = boot();
  disablePowerGroup("jewellers", undefined, PowerReason.MANUAL_TOOL);
  run(w, 600);
  assert.equal(isPowered("jewellers"), false);
  restorePowerGroup("jewellers");
  assert.equal(isPowered("jewellers"), true);
});

test("overlapping outages keep the latest deadline and the newest reason; a short one never shortens a long one", () => {
  const w = boot();
  disablePowerGroup("jewellers", 20, PowerReason.HACKED);
  disablePowerGroup("jewellers", 5, PowerReason.MANUAL_TOOL);
  const p = powerGroup("jewellers");
  assert.equal(p.disabledUntil, w.clock.now + 20);
  assert.equal(p.reason, PowerReason.MANUAL_TOOL);
  disablePowerGroup("jewellers", undefined, PowerReason.SCRIPTED);
  assert.equal(p.disabledUntil, Infinity);
});

test("a zero-length outage does nothing, and an unknown group can still be cut", () => {
  const w = boot();
  disablePowerGroup("jewellers", 0, PowerReason.SCRIPTED);
  assert.equal(isPowered("jewellers"), true);
  disablePowerGroup("nowhere", 3, PowerReason.SCRIPTED);
  assert.equal(isPowered("nowhere"), false);
  run(w, 4);
  assert.equal(isPowered("nowhere"), true);
});

test("a destroyed light stays out through an outage and the restore; other lights return", () => {
  const w = boot();
  const lights = light(w).lightsInGroup("jewellers");
  assert.ok(lights.length > 1);
  const [broken, ...rest] = lights;
  light(w).destroy(broken);
  disablePowerGroup("jewellers", 2, PowerReason.SCRIPTED);
  assert.ok(lights.every((e) => !e.getComponent("LightSourceComponent").lit));
  run(w, 3);
  assert.equal(broken.getComponent("LightSourceComponent").lit, false);
  assert.ok(rest.every((e) => e.getComponent("LightSourceComponent").lit));
});

test("a light switched off by hand is not resurrected by restore", () => {
  const w = boot();
  const [off, ...rest] = light(w).lightsInGroup("jewellers");
  light(w).setEnabled(off, false);
  disablePowerGroup("jewellers", 2, PowerReason.SCRIPTED);
  run(w, 3);
  assert.equal(off.getComponent("LightSourceComponent").lit, false);
  assert.ok(rest.every((e) => e.getComponent("LightSourceComponent").lit));
});
