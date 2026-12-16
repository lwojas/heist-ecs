// Vision under different lighting: continuous falloff, indoor blackout, a shot-out lamp.
import "./setup.js";
import { test } from "node:test";
import assert from "node:assert/strict";

const { createHeistWorld } = await import("../scripts/heist-world.js");
const { disablePowerGroup, restorePowerGroup } = await import("../scripts/system/utils/heist/power.js");
const { PowerReason } = await import("../scripts/data/heist/Power.js");
const { visibility } = await import("../scripts/data/heist/Visibility.js");
const { lightingMultiplier } = await import("../scripts/system/utils/heist/visibility.js");
const { canSeePoint } = await import("../scripts/system/utils/heist/perception.js");
const { spawn } = await import("../scripts/system/utils/heist/world.js");

const boot = () => createHeistWorld({ headless: true, seed: 7, map: "prototype" });
const lights = (world) => world.systems.lighting.illumination;
const sightOf = (e) => e.getComponent("SightComponent");

// An observer standing at (x, y) facing `angle`, with sight state already worked out
function observer(world, x, y, angle = 0) {
  const e = spawn("npc", { Position: { x, y }, MoveComponent: { facing: angle } });
  e.getComponent("MoveComponent").facing = angle;
  world.systems.vision.update();
  return e;
}
const look = (world, e, x, y) => {
  world.systems.vision.update();
  return canSeePoint(e, x, y);
};

// An open stretch of outdoor ground at least `len` px long going east that the street lamps don't reach
function darkStretch(world, len) {
  const nav = world.nav;
  const i = lights(world);
  for (let cy = 5; cy < nav.rows - 5; cy++) {
    for (let cx = 5; cx < nav.cols - len / 20 - 5; cx++) {
      const x = nav.centerOf(cx);
      const y = nav.centerOf(cy);
      if (Math.abs(i.levelAt(x, y) - 0.1) < 1e-4 && Math.abs(i.levelAt(x + len, y) - 0.1) < 1e-4 && nav.lineClear(x, y, x + len, y)) return { x, y };
    }
  }
  throw new Error("no dark stretch");
}

test("the lighting factor is 0 in the dark, 1 in full light, and rises smoothly between", () => {
  const cfg = visibility.lighting;
  assert.equal(lightingMultiplier(0, 360), 0);
  assert.equal(lightingMultiplier(cfg.darkness, 360), 0);
  assert.equal(lightingMultiplier(1, 360), 1);
  assert.equal(lightingMultiplier(cfg.fullLight, 360), 1);
  let last = 0;
  for (let l = cfg.darkness + 0.01; l <= cfg.fullLight; l += 0.01) {
    const m = lightingMultiplier(l, 360);
    assert.ok(m >= last - 1e-9, "never gets worse as light rises");
    assert.ok(m >= cfg.minRadius / 360 - 1e-9, "never below the minimum radius while there is light");
    last = m;
  }
  assert.ok(lightingMultiplier(0.2, 360) > 0 && lightingMultiplier(0.2, 360) < 1, "dim light is in between");
});

test("in a dark street an NPC sees a short way, but in a lamp's pool they see the full range", () => {
  const world = boot();
  const dark = darkStretch(world, 300);
  const npc = observer(world, dark.x, dark.y);
  const mult = sightOf(npc).multiplier;
  assert.ok(mult > 0 && mult < 1, `dim multiplier ${mult}`);
  assert.equal(look(world, npc, dark.x + 60, dark.y), true, "close things are still seen");
  assert.equal(look(world, npc, dark.x + 300, dark.y), false, "further than the shortened range, but inside the base range");
  assert.ok(300 < sightOf(npc).range, "the base range is unchanged");

  const lamp = world.entityManager.world.find((e) => e.getComponent("LightSourceComponent")?.kind === "streetlamp").getComponent("LightSourceComponent");
  const lit = observer(world, lamp.x, lamp.y);
  assert.equal(sightOf(lit).multiplier, 1);
});

test("shooting out a lamp shrinks the sight of someone standing under it, and only theirs", () => {
  const world = boot();
  const i = lights(world);
  const lamp = world.entityManager.world.find((e) => e.getComponent("LightSourceComponent")?.kind === "streetlamp");
  const l = lamp.getComponent("LightSourceComponent");
  const under = observer(world, l.x, l.y);
  const before = sightOf(under).multiplier;
  i.destroy(lamp);
  world.systems.vision.update();
  assert.ok(sightOf(under).multiplier < before, `${before} -> ${sightOf(under).multiplier}`);
  assert.ok(sightOf(under).multiplier > 0, "dim, not blind: the street still has ambient light");
});

test("with the whole street dark an NPC in the open is not blind, because night is not zero light", () => {
  const world = boot();
  disablePowerGroup("street", undefined, PowerReason.SCRIPTED);
  const dark = darkStretch(world, 100);
  const npc = observer(world, dark.x, dark.y);
  assert.equal(sightOf(npc).blind, false);
});

test("a shop blackout blinds the people inside it, and the lights coming back restores their sight", () => {
  const world = boot();
  const b = world.entityManager.getEntityById("corner_store").getComponent("EstablishmentComponent").bounds;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const npc = observer(world, cx - 50, cy, 0);
  assert.ok(world.nav.lineClear(cx - 50, cy, cx + 50, cy), "clear line across the room");
  assert.equal(look(world, npc, cx + 50, cy), true, "lit shop: sees across the room");

  disablePowerGroup("corner_store", undefined, PowerReason.SCRIPTED);
  world.systems.vision.update();
  assert.equal(sightOf(npc).blind, true);
  assert.equal(look(world, npc, cx + 50, cy), false, "blackout: sees nothing across the room");
  assert.equal(look(world, npc, cx - 40, cy), false, "nor right beside them");

  restorePowerGroup("corner_store");
  assert.equal(look(world, npc, cx + 50, cy), true);
});

test("some of a shop's lights out dims it without blinding it", () => {
  const world = boot();
  const i = lights(world);
  const b = world.entityManager.getEntityById("corner_store").getComponent("EstablishmentComponent").bounds;
  const npc = observer(world, b.x + b.w / 2, b.y + b.h / 2);
  const full = sightOf(npc).multiplier;
  const doors = i.lightsInGroup("corner_store").filter((e) => e.getComponent("LightSourceComponent").kind !== "interior");
  for (const e of doors) i.setEnabled(e, false);
  world.systems.vision.update();
  assert.ok(sightOf(npc).multiplier <= full && !sightOf(npc).blind, "the interior light alone still lights the room");
  i.setEnabled(i.lightsInGroup("corner_store").find((e) => e.getComponent("LightSourceComponent").kind === "interior"), false);
  world.systems.vision.update();
  assert.equal(sightOf(npc).blind, true);
});
